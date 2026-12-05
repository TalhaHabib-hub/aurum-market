import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import compression from 'compression';
import morgan from 'morgan';
import path from 'node:path';
import swaggerUi from 'swagger-ui-express';
import { env } from './config/env.js';
import { noSqlSanitize, guestId, limiter, notFoundHandler, errorHandler } from './middleware/common.js';
import authRoutes from './routes/auth.routes.js';
import publicRoutes from './routes/public.routes.js';
import customerRoutes, { cartRouter } from './routes/customer.routes.js';
import sellerRoutes from './routes/seller.routes.js';
import adminRoutes from './routes/admin.routes.js';
import { deliveryRouter, uploadRouter, paymentRouter } from './routes/ops.routes.js';
import { openApiSpec } from './docs/openapi.js';
import { uploadsRoot } from './services/storage.service.js';

export function createApp() {
  const app = express();
  app.set('trust proxy', 1); app.disable('x-powered-by');
  app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' }, contentSecurityPolicy: false }));
  app.use(cors({ origin: env.clientUrl.split(',').map((s) => s.trim()), credentials: true }));
  if (!env.isTest) app.use(morgan(env.isProd ? 'combined' : 'dev'));
  app.use(compression()); app.use(cookieParser());
  // webhook needs the raw body, so it is mounted before express.json()
  app.use('/api/payments', paymentRouter);
  app.use(express.json({ limit: '1mb' }));
  app.use(noSqlSanitize); app.use(guestId);
  app.use('/api', limiter(60_000, 600));
  app.use('/uploads', express.static(uploadsRoot(), { maxAge: '7d', setHeaders: (res) => { res.setHeader('X-Content-Type-Options', 'nosniff'); res.setHeader('Content-Security-Policy', "default-src 'none'"); } }));
  app.get('/api/health', (_req, res) => res.json({ status: 'ok', time: new Date().toISOString() }));
  app.use('/api/docs', swaggerUi.serve, swaggerUi.setup(openApiSpec, { customSiteTitle: 'E-commerce API' }));
  app.get('/api/openapi.json', (_req, res) => res.json(openApiSpec));
  app.use('/api/auth', authRoutes);
  app.use('/api/cart', cartRouter);
  app.use('/api/me', customerRoutes);
  app.use('/api/seller', sellerRoutes);
  app.use('/api/admin', adminRoutes);
  app.use('/api/delivery', deliveryRouter);
  app.use('/api/uploads', uploadRouter);
  app.use('/api', publicRoutes);
  app.use(notFoundHandler); app.use(errorHandler);
  return app;
}
void path;
