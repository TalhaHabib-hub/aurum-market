import jwt from 'jsonwebtoken';
import { RequestHandler } from 'express';
import { env } from '../config/env.js';
import { User, Role, Seller, DEFAULT_ROLE_PERMISSIONS } from '../models/index.js';
import { forbidden, unauthorized } from '../utils/errors.js';

const permCache = new Map<string, { at: number; perms: string[] }>();
export const clearPermissionCache = () => permCache.clear();
async function rolePermissions(role: string) {
  const hit = permCache.get(role);
  if (hit && Date.now() - hit.at < 20_000) return hit.perms;
  const doc = await Role.findOne({ name: role }).lean();
  const perms = doc?.permissions ?? DEFAULT_ROLE_PERMISSIONS[role] ?? [];
  permCache.set(role, { at: Date.now(), perms });
  return perms;
}
export function signAccessToken(u: { id: string; role: string }) {
  return jwt.sign({ sub: u.id, role: u.role }, env.jwtAccessSecret, { expiresIn: env.jwtExpiration as jwt.SignOptions['expiresIn'], issuer: 'ecommerce-api' });
}
async function resolve(token: string) {
  const p = jwt.verify(token, env.jwtAccessSecret, { issuer: 'ecommerce-api' }) as { sub: string };
  const user = await User.findById(p.sub).select('name email role status extraPermissions').lean();
  if (!user || user.status !== 'active') throw unauthorized('Account unavailable');
  const perms = [...(await rolePermissions(user.role)), ...(user.extraPermissions ?? [])];
  const au: Express.AuthUser = { id: String(user._id), role: user.role, email: user.email, name: user.name, permissions: perms };
  if (user.role === 'seller') {
    const s = await Seller.findOne({ user: user._id }).select('status').lean();
    if (s) { au.sellerId = String(s._id); au.sellerStatus = s.status; }
  }
  return au;
}
const bearer = (h?: string) => (h?.startsWith('Bearer ') ? h.slice(7) : '');
export const authenticate: RequestHandler = async (req, _res, next) => {
  try {
    const t = bearer(req.headers.authorization);
    if (!t) throw unauthorized();
    req.user = await resolve(t); next();
  } catch (e) { next((e as { name?: string }).name === 'JsonWebTokenError' || (e as { name?: string }).name === 'TokenExpiredError' ? unauthorized('Invalid or expired token') : e); }
};
/** Attaches req.user when a valid token is present, but never fails (guest browsing). */
export const optionalAuth: RequestHandler = async (req, _res, next) => {
  try { const t = bearer(req.headers.authorization); if (t) req.user = await resolve(t); } catch { /* guest */ }
  next();
};
export const requireRole = (...roles: string[]): RequestHandler => (req, _res, next) => {
  if (!req.user) return next(unauthorized());
  if (!roles.includes(req.user.role)) return next(forbidden());
  next();
};
export const hasPermission = (u: Express.AuthUser | undefined, perm: string) => !!u && (u.permissions.includes('*') || u.permissions.includes(perm));
export const requirePermission = (...perms: string[]): RequestHandler => (req, _res, next) => {
  if (!req.user) return next(unauthorized());
  if (!perms.some((p) => hasPermission(req.user, p))) return next(forbidden());
  next();
};
/** Seller routes need an approved seller account. */
export const requireApprovedSeller: RequestHandler = (req, _res, next) => {
  if (!req.user?.sellerId) return next(forbidden('Seller account required'));
  if (req.user.sellerStatus !== 'approved') return next(forbidden(`Seller account is ${req.user.sellerStatus}`));
  next();
};
