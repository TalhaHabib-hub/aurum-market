import { Router } from 'express';
import express from 'express';
import { authenticate, requireRole } from '../middleware/auth.js';
import { validate, limiter } from '../middleware/common.js';
import { wrap, pageParams } from '../utils/helpers.js';
import { badRequest, notFound, unauthorized, AppError } from '../utils/errors.js';
import * as S from '../validators/schemas.js';
import * as ship from '../services/shipment.service.js';
import * as pay from '../services/payment.service.js';
import * as an from '../services/analytics.service.js';
import { verifySignature, signPayload, gatewayConfigured } from '../providers/payment.js';
import { upload, storeFile } from '../services/storage.service.js';
import { Shipment, Payment, Order } from '../models/index.js';
import { audit } from '../services/audit.service.js';
import { env } from '../config/env.js';
import { qs } from './helpers.js';

// ---------------------------------------------------------------- delivery portal
export const deliveryRouter = Router(); deliveryRouter.use(authenticate, requireRole('delivery'));
deliveryRouter.get('/dashboard', wrap(async (req, res) => res.json(await an.deliveryOverview(req.user!.id))));
deliveryRouter.get('/shipments', wrap(async (req, res) => { const f: any = { deliveryStaff: req.user!.id }; if (req.query.status) f.status = String(req.query.status); else if (req.query.active) f.status = { $nin: ['delivered', 'returned'] }; res.json({ items: await Shipment.find(f).sort({ updatedAt: -1 }).limit(200).populate('order', 'orderNumber paymentMethod paymentStatus').lean() }); }));
deliveryRouter.get('/shipments/:id', wrap(async (req, res) => { const s = await Shipment.findOne({ _id: req.params.id, deliveryStaff: req.user!.id }).populate('order', 'orderNumber paymentMethod paymentStatus total').lean(); if (!s) throw notFound('Shipment not found'); res.json({ shipment: s }); }));
deliveryRouter.post('/shipments/:id/update', validate({ body: S.deliveryUpdateSchema }), wrap(async (req, res) => res.json({ shipment: await ship.updateDelivery(req.params.id, req.user!.id, req.body) })));
deliveryRouter.post('/shipments/:id/proof', upload.single('photo'), wrap(async (req, res) => { const s = await Shipment.findOne({ _id: req.params.id, deliveryStaff: req.user!.id }); if (!s) throw notFound('Shipment not found'); if (!req.file) throw badRequest('Attach a photo as "photo"'); const f = await storeFile(req.file, 'proof'); await Shipment.updateOne({ _id: s._id }, { $set: { 'proof.photoUrl': f.url } }); res.json({ url: f.url }); }));

// ---------------------------------------------------------------- uploads
export const uploadRouter = Router(); uploadRouter.use(authenticate, limiter(60_000, 60));
uploadRouter.post('/', upload.array('files', 8), wrap(async (req, res) => {
  const files = (req.files as Express.Multer.File[]) ?? []; if (!files.length) throw badRequest('No files received (field name: "files")');
  const folder = req.user!.role === 'customer' ? 'reviews' : 'products';
  const out = []; for (const f of files) out.push(await storeFile(f, folder, req.user!.role === 'seller'));
  res.status(201).json({ files: out });
}));

// ---------------------------------------------------------------- payment webhook + sandbox
export const paymentRouter = Router();
/** Raw body is required for signature verification: mounted with express.raw BEFORE the JSON parser (see app.ts). */
paymentRouter.post('/webhook', express.raw({ type: '*/*', limit: '100kb' }), wrap(async (req, res) => {
  const raw: Buffer = Buffer.isBuffer(req.body) ? req.body : Buffer.from(JSON.stringify(req.body ?? {}));
  if (!verifySignature(raw, req.headers['x-signature'] as string | undefined)) { await audit(req, 'payment.webhook_rejected', 'Webhook', 'signature'); throw unauthorized('Invalid webhook signature'); }
  let json: unknown; try { json = JSON.parse(raw.toString('utf8')); } catch { throw badRequest('Invalid JSON'); }
  const ev = S.webhookSchema.parse(json);
  res.json(await pay.handleWebhook(ev));
}));
/** Sandbox-only: lets the mock checkout page complete a payment by sending a *signed* event to our own webhook logic. */
paymentRouter.post('/mock/complete', express.json(), limiter(60_000, 30), wrap(async (req, res) => {
  if (env.payment.gateway.toLowerCase() !== 'mock' || env.isProd) throw new AppError(404, 'Not found', 'not_found');
  const b = S.mockPaySchema.parse(req.body); const p = await Payment.findOne({ transactionRef: b.reference }); if (!p) throw notFound('Unknown payment');
  const ev = { eventId: `mock_evt_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`, type: b.outcome === 'success' ? 'payment.succeeded' as const : 'payment.failed' as const, reference: b.reference, providerRef: p.providerRef ?? undefined, amount: p.amount, currency: p.currency ?? undefined };
  void signPayload; res.json(await pay.handleWebhook(ev));
}));
paymentRouter.get('/mock/info', wrap(async (req, res) => { if (env.payment.gateway.toLowerCase() !== 'mock' || env.isProd) throw new AppError(404, 'Not found', 'not_found'); const p = await Payment.findOne({ transactionRef: String(req.query.ref ?? '') }).lean(); if (!p) throw notFound('Unknown payment'); const o = await Order.findById(p.order).select('orderNumber').lean(); res.json({ reference: p.transactionRef, amount: p.amount, currency: p.currency, status: p.status, orderNumber: o?.orderNumber, orderId: String(p.order) }); }));
paymentRouter.get('/config', (_req, res) => { res.json({ gatewayConfigured: gatewayConfigured(), gateway: gatewayConfigured() ? env.payment.gateway : null, publicKey: env.payment.publicKey || null }); });
void pageParams; void qs;
