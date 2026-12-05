import crypto from 'node:crypto';
import { Request, Response, NextFunction, RequestHandler } from 'express';
import mongoose from 'mongoose';

export const wrap = (fn: (req: Request, res: Response, next: NextFunction) => Promise<unknown>): RequestHandler => (req, res, next) => { fn(req, res, next).catch(next); };
export const sha256 = (s: string) => crypto.createHash('sha256').update(s).digest('hex');
export const randomToken = (bytes = 32) => crypto.randomBytes(bytes).toString('hex');
export const slugify = (s: string) => s.toLowerCase().normalize('NFKD').replace(/[^\w\s-]/g, '').trim().replace(/[\s_-]+/g, '-').replace(/^-+|-+$/g, '') || randomToken(4);
export const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;
export const oid = (v: unknown) => new mongoose.Types.ObjectId(String(v));
export const isOid = (v: unknown) => typeof v === 'string' && mongoose.isValidObjectId(v) && String(new mongoose.Types.ObjectId(v)) === v;
export const escapeRegex = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
export function pageParams(q: Record<string, unknown>, maxLimit = 100) {
  const page = Math.max(1, parseInt(String(q.page ?? '1'), 10) || 1);
  const limit = Math.min(maxLimit, Math.max(1, parseInt(String(q.limit ?? '20'), 10) || 20));
  return { page, limit, skip: (page - 1) * limit };
}
export const pageMeta = (total: number, page: number, limit: number) => ({ total, page, limit, pages: Math.max(1, Math.ceil(total / limit)) });
/** Strip any key starting with $ or containing '.' from user input (NoSQL operator injection). */
export function sanitize<T>(v: T): T {
  if (Array.isArray(v)) return v.map(sanitize) as unknown as T;
  if (v && typeof v === 'object' && !(v instanceof Date) && !(v instanceof mongoose.Types.ObjectId)) {
    const out: Record<string, unknown> = {};
    for (const [k, val] of Object.entries(v as Record<string, unknown>)) { if (k.startsWith('$') || k.includes('.')) continue; out[k] = sanitize(val); }
    return out as T;
  }
  return v;
}
/** Escape HTML metacharacters in free text (stored XSS defence in depth; React also escapes on render). */
export const stripTags = (s: string) => s.replace(/<[^>]*>/g, '').replace(/[<>]/g, '');
export function nextNumber(prefix: string) {
  const d = new Date();
  const stamp = `${d.getUTCFullYear()}${String(d.getUTCMonth() + 1).padStart(2, '0')}${String(d.getUTCDate()).padStart(2, '0')}`;
  return `${prefix}-${stamp}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
}
