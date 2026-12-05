import { Request, Response } from 'express';
import { env } from '../config/env.js';
export const REFRESH_COOKIE = 'rt';
export const setRefreshCookie = (res: Response, token: string) => res.cookie(REFRESH_COOKIE, token, { httpOnly: true, secure: env.cookieSecure, sameSite: 'lax', path: '/api/auth', maxAge: env.refreshExpirationDays * 864e5 });
export const clearRefreshCookie = (res: Response) => res.clearCookie(REFRESH_COOKIE, { path: '/api/auth' });
export const publicUser = (u: any) => ({ id: String(u._id ?? u.id), name: u.name, email: u.email, role: u.role, phone: u.phone, avatar: u.avatar, emailVerified: u.emailVerified, status: u.status });
export const ownerOf = (req: Request) => ({ userId: req.user?.id, guestId: req.user ? undefined : req.guestId });
export const qs = (req: Request) => req.query as Record<string, unknown>;
