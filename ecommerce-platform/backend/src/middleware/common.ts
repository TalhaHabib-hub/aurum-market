import { ErrorRequestHandler, RequestHandler } from 'express';
import rateLimit from 'express-rate-limit';
import { ZodError, ZodTypeAny } from 'zod';
import crypto from 'node:crypto';
import { AppError } from '../utils/errors.js';
import { sanitize } from '../utils/helpers.js';
import { env } from '../config/env.js';

export const validate = (schemas: { body?: ZodTypeAny; query?: ZodTypeAny; params?: ZodTypeAny }): RequestHandler => (req, _res, next) => {
  try {
    if (schemas.body) req.body = schemas.body.parse(req.body);
    if (schemas.query) (req as unknown as { validatedQuery: unknown }).validatedQuery = schemas.query.parse(req.query);
    if (schemas.params) schemas.params.parse(req.params);
    next();
  } catch (e) { next(e); }
};
/** Removes $-operators and dotted keys from body/query/params before they reach any query. */
export const noSqlSanitize: RequestHandler = (req, _res, next) => {
  req.body = sanitize(req.body);
  for (const k of Object.keys(req.query)) (req.query as Record<string, unknown>)[k] = sanitize(req.query[k]);
  next();
};
export const guestId: RequestHandler = (req, res, next) => {
  const hdr = String(req.headers['x-guest-id'] ?? '');
  req.guestId = /^[a-zA-Z0-9-]{16,64}$/.test(hdr) ? hdr : undefined;
  next();
};
export const newGuestId = () => crypto.randomUUID();
export const limiter = (windowMs: number, max: number, message = 'Too many requests, please slow down') =>
  rateLimit({ windowMs, max: env.isTest ? 100000 : max, standardHeaders: true, legacyHeaders: false, message: { error: { code: 'rate_limited', message } } });
export const notFoundHandler: RequestHandler = (req, _res, next) => next(new AppError(404, `Route not found: ${req.method} ${req.path}`, 'not_found'));
export const errorHandler: ErrorRequestHandler = (err, _req, res, _next) => {
  if (err instanceof ZodError) return res.status(400).json({ error: { code: 'validation_error', message: 'Validation failed', details: err.issues.map((i) => ({ path: i.path.join('.'), message: i.message })) } });
  if (err instanceof AppError) return res.status(err.status).json({ error: { code: err.code, message: err.message, details: err.details } });
  if (err?.name === 'ValidationError') return res.status(400).json({ error: { code: 'validation_error', message: err.message } });
  if (err?.name === 'CastError') return res.status(400).json({ error: { code: 'bad_id', message: 'Invalid identifier' } });
  if (err?.code === 11000) return res.status(409).json({ error: { code: 'duplicate', message: `Duplicate value for ${Object.keys(err.keyPattern ?? {}).join(', ')}` } });
  if (err?.type === 'entity.too.large') return res.status(413).json({ error: { code: 'too_large', message: 'Payload too large' } });
  if (err?.name === 'MulterError') return res.status(400).json({ error: { code: 'upload_error', message: err.message } });
  if (!env.isTest) console.error(err);
  res.status(500).json({ error: { code: 'internal', message: env.isProd ? 'Internal server error' : String(err?.message ?? err) } });
};
