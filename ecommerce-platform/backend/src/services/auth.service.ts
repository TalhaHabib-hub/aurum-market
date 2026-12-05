import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import crypto from 'node:crypto';
import { env } from '../config/env.js';
import { User, Customer, Seller, SellerStore, Cart } from '../models/index.js';
import { AppError, badRequest, unauthorized } from '../utils/errors.js';
import { randomToken, sha256, slugify } from '../utils/helpers.js';
import { signAccessToken } from '../middleware/auth.js';
import { sendEmail } from './email.service.js';
import { getSetting } from './settings.service.js';

const MAX_FAILED = 5, LOCK_MIN = 15;
export const hashPassword = (p: string) => bcrypt.hash(p, 12);

export async function register(input: { name: string; email: string; password: string; phone?: string }, role: 'customer' | 'seller' = 'customer', seller?: { businessName: string; contactPhone?: string; businessAddress?: string; registrationNumber?: string; taxId?: string }) {
  const email = input.email.toLowerCase();
  if (await User.exists({ email })) throw new AppError(409, 'An account with this email already exists', 'email_taken');
  const verifyToken = randomToken(24);
  const user = await User.create({ name: input.name, email, phone: input.phone, passwordHash: await hashPassword(input.password), role, verifyTokenHash: sha256(verifyToken) });
  if (role === 'customer') await Customer.create({ user: user._id });
  if (role === 'seller' && seller) {
    const s = await Seller.create({ user: user._id, ...seller, status: 'pending' });
    let slug = slugify(seller.businessName); if (await SellerStore.exists({ slug })) slug += '-' + randomToken(2);
    await SellerStore.create({ seller: s._id, name: seller.businessName, slug });
  }
  await sendEmail(email, `Verify your ${await getSetting('store.name')} account`, `Hi ${input.name},\n\nVerify your email: ${env.clientUrl}/verify-email?token=${verifyToken}\n`);
  return { user, verifyToken };
}

async function issueSession(userId: string, role: string, family: string, userAgent?: string) {
  const jti = randomToken(24);
  const refreshToken = jwt.sign({ sub: userId, jti, fam: family }, env.jwtRefreshSecret, { expiresIn: `${env.refreshExpirationDays}d` });
  await User.updateOne({ _id: userId }, { $push: { refreshTokens: { $each: [{ hash: sha256(jti), family, userAgent, expiresAt: new Date(Date.now() + env.refreshExpirationDays * 864e5) }], $slice: -10 } } });
  return { accessToken: signAccessToken({ id: userId, role }), refreshToken };
}

export async function login(email: string, password: string, userAgent?: string) {
  const user = await User.findOne({ email: email.toLowerCase() }).select('+passwordHash');
  const fail = () => unauthorized('Invalid email or password');
  if (!user) { await bcrypt.compare(password, '$2a$12$invalidinvalidinvalidinvalidinvalidinvalidinvalidinvalidin'); throw fail(); }
  if (user.lockUntil && user.lockUntil > new Date()) throw new AppError(423, 'Account temporarily locked after repeated failures. Try again later.', 'locked');
  if (user.status !== 'active') throw new AppError(403, 'Account is suspended', 'suspended');
  if (!(await bcrypt.compare(password, user.passwordHash))) {
    const failed = (user.failedLogins ?? 0) + 1;
    await User.updateOne({ _id: user._id }, failed >= MAX_FAILED ? { $set: { failedLogins: 0, lockUntil: new Date(Date.now() + LOCK_MIN * 60000) } } : { $set: { failedLogins: failed } });
    throw fail();
  }
  await User.updateOne({ _id: user._id }, { $set: { failedLogins: 0, lastLoginAt: new Date() }, $unset: { lockUntil: 1 } });
  return { user, ...(await issueSession(String(user._id), user.role, crypto.randomUUID(), userAgent)) };
}

/** Rotating refresh tokens. Presenting an already-used token revokes the whole token family (theft detection). */
export async function refresh(token: string | undefined, userAgent?: string) {
  if (!token) throw unauthorized('No refresh token');
  let p: { sub: string; jti: string; fam: string };
  try { p = jwt.verify(token, env.jwtRefreshSecret) as typeof p; } catch { throw unauthorized('Invalid refresh token'); }
  const user = await User.findById(p.sub).select('+refreshTokens role status');
  if (!user || user.status !== 'active') throw unauthorized('Account unavailable');
  const h = sha256(p.jti);
  const known = user.refreshTokens.find((t) => t.hash === h);
  if (!known) {
    await User.updateOne({ _id: user._id }, { $pull: { refreshTokens: { family: p.fam } } });
    throw unauthorized('Refresh token reuse detected; please sign in again');
  }
  // atomically consume this token; only one concurrent refresh can win
  const res = await User.updateOne({ _id: user._id, 'refreshTokens.hash': h }, { $pull: { refreshTokens: { hash: h } } });
  if (res.modifiedCount !== 1) throw unauthorized('Refresh token already used');
  return { user, ...(await issueSession(String(user._id), user.role, p.fam, userAgent)) };
}
export async function logout(token: string | undefined) {
  if (!token) return;
  try {
    const p = jwt.verify(token, env.jwtRefreshSecret, { ignoreExpiration: true }) as { sub: string; fam: string };
    await User.updateOne({ _id: p.sub }, { $pull: { refreshTokens: { family: p.fam } } });
  } catch { /* nothing to revoke */ }
}
export async function verifyEmail(token: string) {
  const u = await User.findOneAndUpdate({ verifyTokenHash: sha256(token) }, { $set: { emailVerified: true }, $unset: { verifyTokenHash: 1 } }, { new: true });
  if (!u) throw badRequest('Invalid or already used verification link');
  return u;
}
export async function resendVerification(email: string) {
  const u = await User.findOne({ email: email.toLowerCase(), emailVerified: false });
  if (!u) return; // do not reveal account existence
  const t = randomToken(24); await User.updateOne({ _id: u._id }, { $set: { verifyTokenHash: sha256(t) } });
  await sendEmail(u.email, 'Verify your email', `Verify: ${env.clientUrl}/verify-email?token=${t}`);
}
export async function forgotPassword(email: string) {
  const u = await User.findOne({ email: email.toLowerCase() });
  if (!u) return;
  const t = randomToken(24);
  await User.updateOne({ _id: u._id }, { $set: { resetTokenHash: sha256(t), resetTokenExpires: new Date(Date.now() + 3600_000) } });
  await sendEmail(u.email, 'Reset your password', `Reset your password (valid 1 hour): ${env.clientUrl}/reset-password?token=${t}`);
}
export async function resetPassword(token: string, password: string) {
  const u = await User.findOne({ resetTokenHash: sha256(token), resetTokenExpires: { $gt: new Date() } });
  if (!u) throw badRequest('Reset link is invalid or has expired');
  await User.updateOne({ _id: u._id }, { $set: { passwordHash: await hashPassword(password), refreshTokens: [], failedLogins: 0 }, $unset: { resetTokenHash: 1, resetTokenExpires: 1, lockUntil: 1 } });
}
export async function changePassword(userId: string, current: string, next: string) {
  const u = await User.findById(userId).select('+passwordHash');
  if (!u || !(await bcrypt.compare(current, u.passwordHash))) throw unauthorized('Current password is incorrect');
  await User.updateOne({ _id: u._id }, { $set: { passwordHash: await hashPassword(next), refreshTokens: [] } });
}
/** Merge a guest cart into the user's cart after login. */
export async function mergeGuestCart(userId: string, guestId?: string) {
  if (!guestId) return;
  const guest = await Cart.findOne({ guestId });
  if (!guest) return;
  let cart = await Cart.findOne({ user: userId });
  if (!cart) { guest.user = userId as never; guest.guestId = null; await guest.save(); return; }
  for (const gi of guest.items) {
    const ex = cart.items.find((i) => String(i.product) === String(gi.product) && String(i.variant ?? '') === String(gi.variant ?? ''));
    if (ex) ex.quantity = Math.min(99, ex.quantity + gi.quantity); else cart.items.push(gi);
  }
  await cart.save(); await Cart.deleteOne({ _id: guest._id });
}
