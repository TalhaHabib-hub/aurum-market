import { Router } from 'express';
import { authenticate, requireRole, requireApprovedSeller } from '../middleware/auth.js';
import { validate } from '../middleware/common.js';
import { wrap, pageParams, pageMeta, stripTags } from '../utils/helpers.js';
import { badRequest, notFound, forbidden } from '../utils/errors.js';
import * as S from '../validators/schemas.js';
import * as products from '../services/product.service.js';
import * as catalog from '../services/catalog.service.js';
import * as inv from '../services/inventory.service.js';
import * as orders from '../services/order.service.js';
import * as comm from '../services/commission.service.js';
import * as an from '../services/analytics.service.js';
import * as rep from '../services/report.service.js';
import { csvUpload } from '../services/storage.service.js';
import { Seller, SellerStore, Product, SellerSubOrder, OrderItem, Order, Inventory, InventoryMovement, Review, Coupon, Payout, Commission, Refund, Notification } from '../models/index.js';
import { audit } from '../services/audit.service.js';
import { qs } from './helpers.js';

const r = Router(); r.use(authenticate, requireRole('seller'));
const actor = (req: any) => ({ id: req.user.id, role: 'seller', sellerId: req.user.sellerId as string });
// profile & store are reachable even while pending, so rejected sellers can fix their details
r.get('/profile', wrap(async (req, res) => res.json({ seller: await Seller.findById(req.user!.sellerId).lean(), store: await SellerStore.findOne({ seller: req.user!.sellerId }).lean() })));
r.put('/profile', validate({ body: S.sellerProfileSchema }), wrap(async (req, res) => { const s = await Seller.findByIdAndUpdate(req.user!.sellerId, { $set: req.body }, { new: true }); await audit(req, 'seller.profile_update', 'Seller', s!._id); res.json({ seller: s }); }));
r.put('/store', validate({ body: S.storeSchema }), wrap(async (req, res) => { const st = await SellerStore.findOneAndUpdate({ seller: req.user!.sellerId }, { $set: req.body }, { new: true }); res.json({ store: st }); }));
r.use(requireApprovedSeller);

r.get('/dashboard', wrap(async (req, res) => res.json(await an.sellerOverview(req.user!.sellerId!, an.parseRange(qs(req))))));
// products ----------------------------------------------------
r.get('/products', wrap(async (req, res) => res.json(await catalog.searchProducts({ ...qs(req), seller: req.user!.sellerId }, { includeAllStatuses: true, extra: req.query.status ? { status: String(req.query.status) } : {} }))));
r.post('/products', validate({ body: S.productSchema }), wrap(async (req, res) => { const p = await products.createProduct(req.body, actor(req), true); await audit(req, 'product.create', 'Product', (p as any)._id); res.status(201).json({ product: p }); }));
r.get('/products/export', wrap(async (req, res) => { res.type('text/csv').set('Content-Disposition', 'attachment; filename="products.csv"').send(await products.exportCsv(req.user!.sellerId, true)); }));
r.post('/products/import', csvUpload.single('file'), wrap(async (req, res) => { if (!req.file) throw badRequest('Attach a CSV file as "file"'); res.json(await products.importCsv(req.file.buffer.toString('utf8'), actor(req), true)); }));
r.post('/products/bulk', validate({ body: S.bulkProductSchema }), wrap(async (req, res) => { const { ids, ...op } = req.body; res.json(await products.bulkOperation(ids, op, actor(req))); }));
r.get('/products/:id', wrap(async (req, res) => { await products.assertCanEdit(req.params.id, actor(req)); const p = await catalog.getProduct(req.params.id, { includeAll: true }); const raw = await Product.findById(req.params.id).select('+costPrice').lean(); res.json({ product: { ...(p as object), costPrice: raw?.costPrice } }); }));
r.put('/products/:id', validate({ body: S.productPatchSchema }), wrap(async (req, res) => { const p = await products.updateProduct(req.params.id, req.body, actor(req), true); await audit(req, 'product.update', 'Product', req.params.id); res.json({ product: p }); }));
r.delete('/products/:id', wrap(async (req, res) => { const out = await products.deleteProduct(req.params.id, actor(req)); await audit(req, 'product.delete', 'Product', req.params.id, out); res.json(out); }));
// inventory ---------------------------------------------------
r.get('/inventory', wrap(async (req, res) => { const { page, limit, skip } = pageParams(qs(req), 100); const f: any = { seller: req.user!.sellerId }; const [items, total] = await Promise.all([Inventory.find(f).populate('product', 'title images status').skip(skip).limit(limit).sort({ updatedAt: -1 }).lean(), Inventory.countDocuments(f)]); res.json({ items: items.map((i) => ({ ...i, available: i.onHand - i.reserved })), meta: pageMeta(total, page, limit) }); }));
r.get('/inventory/low-stock', wrap(async (req, res) => res.json({ items: await inv.lowStockList(req.user!.sellerId) })));
r.post('/inventory/:id/adjust', validate({ body: S.inventoryAdjustSchema }), wrap(async (req, res) => { const row = await Inventory.findOne({ _id: req.params.id, seller: req.user!.sellerId }); if (!row) throw notFound('Inventory not found'); res.json({ inventory: await inv.adjust(req.params.id, req.body, req.user!.id) }); }));
r.get('/inventory/:id/history', wrap(async (req, res) => { const row = await Inventory.findOne({ _id: req.params.id, seller: req.user!.sellerId }); if (!row) throw notFound('Inventory not found'); res.json({ items: await InventoryMovement.find({ inventory: row._id }).sort({ createdAt: -1 }).limit(100).populate('user', 'name').lean() }); }));
// orders ------------------------------------------------------
r.get('/orders', wrap(async (req, res) => {
  const { page, limit, skip } = pageParams(qs(req), 100); const f: any = { seller: req.user!.sellerId }; if (req.query.status) f.status = String(req.query.status);
  const [items, total] = await Promise.all([SellerSubOrder.find(f).sort({ createdAt: -1 }).skip(skip).limit(limit).populate('order', 'orderNumber placedAt paymentMethod paymentStatus shippingAddress').lean(), SellerSubOrder.countDocuments(f)]);
  res.json({ items, meta: pageMeta(total, page, limit) });
}));
r.get('/orders/:id', wrap(async (req, res) => { const s = await SellerSubOrder.findOne({ _id: req.params.id, seller: req.user!.sellerId }).populate('order', 'orderNumber placedAt paymentMethod paymentStatus shippingAddress notes').lean(); if (!s) throw notFound('Order not found'); res.json({ subOrder: s, items: await OrderItem.find({ subOrder: s._id }).select('-costPrice').lean() }); }));
r.post('/orders/:id/status', validate({ body: S.statusSchema }), wrap(async (req, res) => res.json({ subOrder: await orders.updateSubOrderStatus(req.params.id, req.body.status, actor(req), req.body.note) })));
r.get('/orders/:id/invoice', wrap(async (req, res) => { const s = await SellerSubOrder.findOne({ _id: req.params.id, seller: req.user!.sellerId }); if (!s) throw notFound('Order not found'); res.type('application/pdf').send(await rep.invoicePdf(String(s.order), req.user!.sellerId)); }));
// returns -----------------------------------------------------
r.get('/returns', wrap(async (req, res) => { const subs = await SellerSubOrder.find({ seller: req.user!.sellerId }).distinct('_id'); res.json({ items: await Refund.find({ subOrder: { $in: subs } }).sort({ createdAt: -1 }).populate('order', 'orderNumber').lean() }); }));
r.post('/returns/:id', validate({ body: S.refundActionSchema }), wrap(async (req, res) => { if (!['approve', 'reject', 'receive'].includes(req.body.action)) throw forbidden('Only approve/reject/receive are available to sellers'); res.json({ refund: await orders.decideRefund(req.params.id, req.body.action, actor(req), req.body.note) }); }));
// reviews -----------------------------------------------------
r.get('/reviews', wrap(async (req, res) => { const ids = await Product.find({ seller: req.user!.sellerId }).distinct('_id'); res.json({ items: await Review.find({ product: { $in: ids } }).sort({ createdAt: -1 }).limit(100).populate('product', 'title slug').populate('customer', 'name').lean() }); }));
r.post('/reviews/:id/reply', validate({ body: S.ticketMessageSchema.pick({ body: true }) }), wrap(async (req, res) => { const ids = await Product.find({ seller: req.user!.sellerId }).distinct('_id'); const rv = await Review.findOneAndUpdate({ _id: req.params.id, product: { $in: ids } }, { $set: { sellerReply: { body: stripTags(req.body.body), at: new Date() } } }, { new: true }); if (!rv) throw notFound('Review not found'); res.json({ review: rv }); }));
// coupons (seller scoped) -------------------------------------
r.get('/coupons', wrap(async (req, res) => res.json({ items: await Coupon.find({ createdBySeller: req.user!.sellerId }).sort({ createdAt: -1 }).lean() })));
r.post('/coupons', validate({ body: S.couponSchema }), wrap(async (req, res) => { const c = await Coupon.create({ ...req.body, code: req.body.code.toUpperCase(), createdBySeller: req.user!.sellerId, appliesTo: { sellers: [req.user!.sellerId], categories: req.body.appliesTo?.categories ?? [], products: req.body.appliesTo?.products ?? [] } }); res.status(201).json({ coupon: c }); }));
r.delete('/coupons/:id', wrap(async (req, res) => { const d = await Coupon.deleteOne({ _id: req.params.id, createdBySeller: req.user!.sellerId }); if (!d.deletedCount) throw notFound('Coupon not found'); res.json({ ok: true }); }));
// earnings / payouts ------------------------------------------
r.get('/earnings', wrap(async (req, res) => res.json({ balance: await comm.balance(req.user!.sellerId!), commissions: await Commission.find({ seller: req.user!.sellerId }).sort({ createdAt: -1 }).limit(100).populate('subOrder', 'number total').lean() })));
r.get('/payouts', wrap(async (req, res) => res.json({ items: await Payout.find({ seller: req.user!.sellerId }).sort({ createdAt: -1 }).lean() })));
r.post('/payouts', validate({ body: S.payoutRequestSchema }), wrap(async (req, res) => res.status(201).json({ payout: await comm.requestPayout(req.user!.sellerId!, req.body.amount) })));
// reports -----------------------------------------------------
r.get('/reports/sales.:format', wrap(async (req, res) => { const rg = an.parseRange(qs(req)); const t = await rep.salesTable(rg.from!, rg.to!, req.user!.sellerId); await sendTable(res, t, req.params.format); }));
r.get('/notifications/unread-count', wrap(async (req, res) => res.json({ count: await Notification.countDocuments({ user: req.user!.id, readAt: null }) })));
void Order;
export async function sendTable(res: any, t: rep.Table, format: string) {
  if (format === 'csv') return res.type('text/csv').set('Content-Disposition', 'attachment; filename="report.csv"').send(rep.tableCsv(t));
  if (format === 'xlsx') return res.type('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet').set('Content-Disposition', 'attachment; filename="report.xlsx"').send(await rep.tableXlsx(t));
  if (format === 'pdf') return res.type('application/pdf').set('Content-Disposition', 'attachment; filename="report.pdf"').send(await rep.tablePdf(t));
  throw badRequest('Format must be csv, xlsx or pdf');
}
export default r;
