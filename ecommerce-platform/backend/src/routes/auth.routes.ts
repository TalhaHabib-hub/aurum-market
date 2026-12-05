import { Router } from 'express';
import jwtLib from 'jsonwebtoken';
import { authenticate, signAccessToken } from '../middleware/auth.js';
import { validate, limiter } from '../middleware/common.js';
import { wrap } from '../utils/helpers.js';
import * as auth from '../services/auth.service.js';
import { Seller, SellerStore, User } from '../models/index.js';
import { audit } from '../services/audit.service.js';
import * as S from '../validators/schemas.js';
import { clearRefreshCookie, publicUser, REFRESH_COOKIE, setRefreshCookie } from './helpers.js';

const r = Router();
const strict = limiter(15 * 60_000, 30, 'Too many attempts, try again later');
const session = async (res: any, u: any, accessToken: string, refreshToken: string) => {
  setRefreshCookie(res, refreshToken);
  const seller = u.role === 'seller' ? await Seller.findOne({ user: u._id }).select('status businessName').lean() : null;
  res.json({ accessToken, user: { ...publicUser(u), seller: seller ? { id: String(seller._id), status: seller.status, businessName: seller.businessName } : undefined } });
};
r.post('/register', strict, validate({ body: S.registerSchema }), wrap(async (req, res) => {
  const { user } = await auth.register(req.body, 'customer');
  await auth.mergeGuestCart(String(user._id), req.guestId);
  const s = await auth.login(req.body.email, req.body.password, req.headers['user-agent']);
  res.status(201); await session(res, s.user, s.accessToken, s.refreshToken);
}));
r.post('/register-seller', strict, validate({ body: S.sellerRegisterSchema }), wrap(async (req, res) => {
  const { name, email, password, phone, ...biz } = req.body;
  await auth.register({ name, email, password, phone }, 'seller', biz);
  const s = await auth.login(email, password, req.headers['user-agent']);
  res.status(201); await session(res, s.user, s.accessToken, s.refreshToken);
}));
r.post('/login', strict, validate({ body: S.loginSchema }), wrap(async (req, res) => {
  const s = await auth.login(req.body.email, req.body.password, req.headers['user-agent']);
  await auth.mergeGuestCart(String(s.user._id), req.guestId);
  await audit(req, 'auth.login', 'User', s.user._id, undefined, { id: String(s.user._id), role: s.user.role });
  await session(res, s.user, s.accessToken, s.refreshToken);
}));
r.post('/refresh', wrap(async (req, res) => {
  const s = await auth.refresh(req.cookies?.[REFRESH_COOKIE] ?? req.body?.refreshToken, req.headers['user-agent']).catch((e) => { clearRefreshCookie(res); throw e; });
  await session(res, s.user, s.accessToken, s.refreshToken);
}));
r.post('/logout', wrap(async (req, res) => { await auth.logout(req.cookies?.[REFRESH_COOKIE]); clearRefreshCookie(res); res.json({ ok: true }); }));
r.post('/verify-email', validate({ body: S.resetSchema.pick({ token: true }) }), wrap(async (req, res) => { await auth.verifyEmail(req.body.token); res.json({ ok: true }); }));
r.post('/resend-verification', strict, validate({ body: S.forgotSchema }), wrap(async (req, res) => { await auth.resendVerification(req.body.email); res.json({ ok: true }); }));
r.post('/forgot-password', strict, validate({ body: S.forgotSchema }), wrap(async (req, res) => { await auth.forgotPassword(req.body.email); res.json({ ok: true, message: 'If that email exists, a reset link has been sent.' }); }));
r.post('/reset-password', strict, validate({ body: S.resetSchema }), wrap(async (req, res) => { await auth.resetPassword(req.body.token, req.body.password); clearRefreshCookie(res); res.json({ ok: true }); }));
r.post('/change-password', authenticate, strict, validate({ body: S.changePasswordSchema }), wrap(async (req, res) => { await auth.changePassword(req.user!.id, req.body.currentPassword, req.body.newPassword); clearRefreshCookie(res); res.json({ ok: true, message: 'Password changed. Please sign in again.' }); }));
r.get('/me', authenticate, wrap(async (req, res) => {
  const u = await User.findById(req.user!.id).lean(); const seller = req.user!.sellerId ? await Seller.findById(req.user!.sellerId).lean() : null;
  const store = seller ? await SellerStore.findOne({ seller: seller._id }).lean() : null;
  res.json({ user: { ...publicUser(u), permissions: req.user!.permissions, seller: seller ? { id: String(seller._id), status: seller.status, businessName: seller.businessName, rejectionReason: seller.rejectionReason, storeSlug: store?.slug } : undefined } });
}));
void jwtLib; void signAccessToken;
export default r;
