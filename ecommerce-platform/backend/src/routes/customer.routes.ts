import { Router } from 'express';
import { authenticate, optionalAuth, requireRole } from '../middleware/auth.js';
import { validate, limiter } from '../middleware/common.js';
import { wrap, pageParams, pageMeta, nextNumber, stripTags } from '../utils/helpers.js';
import { badRequest, forbidden, notFound, AppError } from '../utils/errors.js';
import * as S from '../validators/schemas.js';
import * as cart from '../services/cart.service.js';
import * as orders from '../services/order.service.js';
import * as pay from '../services/payment.service.js';
import * as catalog from '../services/catalog.service.js';
import { analytics } from './_analytics.js';
import { Address, User, Order, OrderItem, SellerSubOrder, Payment, Refund, Shipment, Review, Notification, SupportTicket, Wishlist, Product, SearchHistory, Customer } from '../models/index.js';
import { notifyRole } from '../services/notification.service.js';
import { invoicePdf } from '../services/report.service.js';
import { getSetting } from '../services/settings.service.js';
import { ownerOf, qs } from './helpers.js';
import { audit } from '../services/audit.service.js';

// ---------------------------------------------------------------- cart (guests allowed via X-Guest-Id)
export const cartRouter = Router(); cartRouter.use(optionalAuth);
cartRouter.get('/', wrap(async (req, res) => res.json(await cart.cartView(ownerOf(req), { shippingMethodId: req.query.shippingMethodId as string | undefined }))));
cartRouter.post('/items', validate({ body: S.cartAddSchema }), wrap(async (req, res) => { const out = await cart.addItem(ownerOf(req), req.body); res.status(201).json({ ...(await cart.cartView(ownerOf(req))), notice: out.capped }); }));
cartRouter.patch('/items/:id', validate({ body: S.cartUpdateSchema }), wrap(async (req, res) => { await cart.updateItem(ownerOf(req), req.params.id, req.body); res.json(await cart.cartView(ownerOf(req))); }));
cartRouter.delete('/items/:id', wrap(async (req, res) => { await cart.removeItem(ownerOf(req), req.params.id); res.json(await cart.cartView(ownerOf(req))); }));
cartRouter.delete('/', wrap(async (req, res) => { await cart.clearCart(ownerOf(req)); res.json(await cart.cartView(ownerOf(req))); }));
cartRouter.post('/coupon', validate({ body: S.couponApplySchema }), wrap(async (req, res) => {
  await cart.setCoupon(ownerOf(req), req.body.code); const view = await cart.cartView(ownerOf(req));
  if (req.body.code && view.coupon && !view.coupon.valid) { await cart.setCoupon(ownerOf(req), undefined); throw badRequest(view.coupon.message ?? 'Invalid coupon'); }
  res.json(view);
}));
cartRouter.delete('/coupon', wrap(async (req, res) => { await cart.setCoupon(ownerOf(req), undefined); res.json(await cart.cartView(ownerOf(req))); }));

// ---------------------------------------------------------------- authenticated customer area
const r = Router(); r.use(authenticate);
r.get('/dashboard', wrap(async (req, res) => {
  const [overview, recent, unread] = await Promise.all([analytics.customerOverview(req.user!.id), Order.find({ customer: req.user!.id }).sort({ placedAt: -1 }).limit(5).lean(), Notification.countDocuments({ user: req.user!.id, readAt: null })]);
  res.json({ ...overview, recentOrders: recent, unreadNotifications: unread });
}));
r.patch('/profile', validate({ body: S.profileSchema }), wrap(async (req, res) => { const u = await User.findByIdAndUpdate(req.user!.id, { $set: { ...(req.body.name ? { name: stripTags(req.body.name) } : {}), ...(req.body.phone !== undefined ? { phone: req.body.phone } : {}), ...(req.body.avatar !== undefined ? { avatar: req.body.avatar } : {}) } }, { new: true }); res.json({ user: { id: u!.id, name: u!.name, email: u!.email, phone: u!.phone, avatar: u!.avatar, role: u!.role } }); }));
// addresses
r.get('/addresses', wrap(async (req, res) => res.json({ addresses: await Address.find({ user: req.user!.id }).sort({ isDefaultShipping: -1, createdAt: -1 }).lean() })));
const unsetDefaults = async (uid: string, b: any, keep?: string) => { if (b.isDefaultShipping) await Address.updateMany({ user: uid, _id: { $ne: keep } }, { $set: { isDefaultShipping: false } }); if (b.isDefaultBilling) await Address.updateMany({ user: uid, _id: { $ne: keep } }, { $set: { isDefaultBilling: false } }); };
r.post('/addresses', validate({ body: S.addressSchema }), wrap(async (req, res) => { if ((await Address.countDocuments({ user: req.user!.id })) >= 15) throw badRequest('Address limit reached'); const first = !(await Address.exists({ user: req.user!.id })); const a = await Address.create({ ...req.body, user: req.user!.id, ...(first ? { isDefaultShipping: true, isDefaultBilling: true } : {}) }); await unsetDefaults(req.user!.id, a, String(a._id)); res.status(201).json({ address: a }); }));
r.put('/addresses/:id', validate({ body: S.addressSchema }), wrap(async (req, res) => { const a = await Address.findOneAndUpdate({ _id: req.params.id, user: req.user!.id }, { $set: req.body }, { new: true }); if (!a) throw notFound('Address not found'); await unsetDefaults(req.user!.id, a, String(a._id)); res.json({ address: a }); }));
r.delete('/addresses/:id', wrap(async (req, res) => { const d = await Address.deleteOne({ _id: req.params.id, user: req.user!.id }); if (!d.deletedCount) throw notFound('Address not found'); res.json({ ok: true }); }));
// wishlist
r.get('/wishlist', wrap(async (req, res) => { const w = await cart.wishlistOf(req.user!.id); const items = await Product.find({ _id: { $in: w.products }, status: { $in: ['active', 'out_of_stock'] } }).populate('category', 'name slug').populate('brand', 'name slug').lean(); res.json({ items: await catalog.decorate(items) }); }));
r.post('/wishlist/:productId', wrap(async (req, res) => { if (!(await Product.exists({ _id: req.params.productId }))) throw notFound('Product not found'); await Wishlist.updateOne({ user: req.user!.id }, { $addToSet: { products: req.params.productId } }, { upsert: true }); res.status(201).json({ ok: true }); }));
r.delete('/wishlist/:productId', wrap(async (req, res) => { await Wishlist.updateOne({ user: req.user!.id }, { $pull: { products: req.params.productId } }); res.json({ ok: true }); }));
r.post('/wishlist/:productId/move-to-cart', wrap(async (req, res) => { await cart.addItem({ userId: req.user!.id }, { productId: req.params.productId, quantity: 1 }); await Wishlist.updateOne({ user: req.user!.id }, { $pull: { products: req.params.productId } }); res.json({ ok: true }); }));
r.get('/recently-viewed', wrap(async (req, res) => { const u = await User.findById(req.user!.id).select('recentlyViewed').lean(); const ids = (u?.recentlyViewed ?? []).map(String); const rows = await Product.find({ _id: { $in: ids }, status: 'active' }).lean(); rows.sort((a, b) => ids.indexOf(String(a._id)) - ids.indexOf(String(b._id))); res.json({ items: await catalog.decorate(rows) }); }));
r.get('/search-history', wrap(async (req, res) => res.json({ terms: (await SearchHistory.find({ user: req.user!.id }).sort({ updatedAt: -1 }).limit(10).lean()).map((s) => s.term) })));
r.delete('/search-history', wrap(async (req, res) => { await SearchHistory.deleteMany({ user: req.user!.id }); res.json({ ok: true }); }));
// checkout
r.post('/checkout/quote', validate({ body: S.quoteSchema }), wrap(async (req, res) => res.json(await orders.checkoutQuote(req.user!.id, req.body))));
r.get('/checkout/options', wrap(async (_req, res) => res.json({ cod: await getSetting('payments.codEnabled'), bank_transfer: await getSetting('payments.bankTransferEnabled'), gateway: await getSetting('payments.gatewayEnabled'), wallet: await getSetting('payments.walletEnabled'), bankDetails: await getSetting('payments.bankDetails') })));
r.post('/checkout', limiter(60_000, 20), validate({ body: S.placeOrderSchema }), wrap(async (req, res) => {
  const out = await orders.placeOrder(req.user!.id, req.body);
  res.status(out.duplicate ? 200 : 201).json({ order: out.order, payment: (out as any).payment ?? null, checkoutUrl: (out as any).checkoutUrl, duplicate: out.duplicate });
}));
// orders
const scope = (id: string) => ({ customer: id });
r.get('/orders', wrap(async (req, res) => {
  const { page, limit, skip } = pageParams(qs(req), 50); const f: any = scope(req.user!.id); if (req.query.status) f.status = String(req.query.status);
  const [items, total] = await Promise.all([Order.find(f).sort({ placedAt: -1 }).skip(skip).limit(limit).lean(), Order.countDocuments(f)]);
  const firstItems = await OrderItem.find({ order: { $in: items.map((o) => o._id) } }).select('order title image quantity').lean();
  res.json({ items: items.map((o) => ({ ...o, items: firstItems.filter((i) => String(i.order) === String(o._id)).slice(0, 4) })), meta: pageMeta(total, page, limit) });
}));
r.get('/orders/:id', wrap(async (req, res) => {
  const order = await Order.findOne({ _id: req.params.id, ...scope(req.user!.id) }).lean(); if (!order) throw notFound('Order not found');
  const [items, subOrders, payment, refunds, shipments] = await Promise.all([OrderItem.find({ order: order._id }).lean(), SellerSubOrder.find({ order: order._id }).populate('seller', 'businessName').lean(), Payment.findById(order.payment).select('-events').lean(), Refund.find({ order: order._id }).lean(), Shipment.find({ order: order._id }).select('-proof.signatureUrl').lean()]);
  const days = Number(await getSetting('rules.returnWindowDays')) || 0;
  res.json({ order, items, subOrders: subOrders.map((s) => ({ ...s, canReturn: s.status === 'delivered' && days > 0 && !!s.deliveredAt && Date.now() < +s.deliveredAt + days * 864e5 && !refunds.some((r) => String(r.subOrder) === String(s._id) && r.type === 'return' && r.status !== 'rejected') })), payment, refunds, shipments, canCancel: subOrders.some((s) => ['pending', 'confirmed', 'processing', 'packed'].includes(s.status)) });
}));
r.get('/orders/:id/track', wrap(async (req, res) => {
  const order = await Order.findOne({ _id: req.params.id, ...scope(req.user!.id) }).select('orderNumber status history placedAt').lean(); if (!order) throw notFound('Order not found');
  res.json({ order, shipments: await Shipment.find({ order: order._id }).select('trackingNumber carrier status events pickedUpAt deliveredAt').lean() });
}));
r.post('/orders/:id/cancel', validate({ body: S.reasonSchema }), wrap(async (req, res) => { const o = await orders.cancelOrderByCustomer(req.params.id, req.user!.id, req.body.reason); res.json({ order: o }); }));
r.post('/orders/:id/return', validate({ body: S.returnSchema }), wrap(async (req, res) => res.status(201).json({ refund: await orders.requestReturn(req.params.id, req.user!.id, req.body) })));
r.get('/orders/:id/invoice', wrap(async (req, res) => { const o = await Order.findOne({ _id: req.params.id, ...scope(req.user!.id) }).select('orderNumber'); if (!o) throw notFound('Order not found'); const pdf = await invoicePdf(req.params.id); res.type('application/pdf').set('Content-Disposition', `attachment; filename="invoice-${o.orderNumber}.pdf"`).send(pdf); }));
r.post('/orders/:id/pay', limiter(60_000, 10), wrap(async (req, res) => { const p = await pay.retryGatewayPayment(req.params.id, req.user!.id); res.json({ payment: p, checkoutUrl: p.checkoutUrl }); }));
r.post('/orders/:id/bank-proof', validate({ body: S.bankProofSchema }), wrap(async (req, res) => { await pay.submitBankProof(req.params.id, req.user!.id, req.body.reference, req.body.note); res.json({ ok: true }); }));
r.get('/refunds', wrap(async (req, res) => res.json({ items: await Refund.find({ customer: req.user!.id }).sort({ createdAt: -1 }).populate('order', 'orderNumber').lean() })));
// reviews (verified purchasers only)
r.post('/products/:id/reviews', validate({ body: S.reviewSchema }), wrap(async (req, res) => {
  const delivered = await OrderItem.aggregate([{ $match: { product: new (await import('mongoose')).default.Types.ObjectId(req.params.id) } }, { $lookup: { from: 'sellersuborders', localField: 'subOrder', foreignField: '_id', as: 's' } }, { $unwind: '$s' }, { $lookup: { from: 'orders', localField: 'order', foreignField: '_id', as: 'o' } }, { $unwind: '$o' }, { $match: { 'o.customer': new (await import('mongoose')).default.Types.ObjectId(req.user!.id), 's.status': { $in: ['delivered', 'return_requested'] } } }, { $limit: 1 }]);
  if (!delivered.length) throw forbidden('Only customers who received this product can review it');
  try { const rv = await Review.create({ product: req.params.id, customer: req.user!.id, order: delivered[0].order, verifiedPurchase: true, rating: req.body.rating, title: stripTags(req.body.title ?? ''), body: stripTags(req.body.body ?? ''), images: req.body.images }); await catalog.recalcRating(req.params.id); res.status(201).json({ review: rv }); }
  catch (e: any) { if (e?.code === 11000) throw new AppError(409, 'You have already reviewed this product', 'conflict'); throw e; }
}));
r.delete('/reviews/:id', wrap(async (req, res) => { const rv = await Review.findOneAndDelete({ _id: req.params.id, customer: req.user!.id }); if (!rv) throw notFound('Review not found'); await catalog.recalcRating(rv.product); res.json({ ok: true }); }));
// notifications
r.get('/notifications', wrap(async (req, res) => { const { page, limit, skip } = pageParams(qs(req), 50); const f = { user: req.user!.id }; const [items, total, unread] = await Promise.all([Notification.find(f).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(), Notification.countDocuments(f), Notification.countDocuments({ ...f, readAt: null })]); res.json({ items, unread, meta: pageMeta(total, page, limit) }); }));
r.post('/notifications/read-all', wrap(async (req, res) => { await Notification.updateMany({ user: req.user!.id, readAt: null }, { $set: { readAt: new Date() } }); res.json({ ok: true }); }));
r.post('/notifications/:id/read', wrap(async (req, res) => { await Notification.updateOne({ _id: req.params.id, user: req.user!.id }, { $set: { readAt: new Date() } }); res.json({ ok: true }); }));
// support tickets
r.get('/tickets', wrap(async (req, res) => res.json({ items: await SupportTicket.find({ customer: req.user!.id }).sort({ updatedAt: -1 }).select('-messages.internal').lean() })));
r.post('/tickets', limiter(60_000, 10), validate({ body: S.ticketCreateSchema }), wrap(async (req, res) => {
  if (req.body.orderId && !(await Order.exists({ _id: req.body.orderId, customer: req.user!.id }))) throw notFound('Order not found');
  const t = await SupportTicket.create({ ticketNumber: nextNumber('TKT'), customer: req.user!.id, order: req.body.orderId, subject: stripTags(req.body.subject), category: req.body.category, messages: [{ author: req.user!.id, role: 'customer', body: stripTags(req.body.message) }] });
  await notifyRole('support', 'ticket', 'New support ticket', t.subject, { ticketId: String(t._id) }); res.status(201).json({ ticket: t });
}));
r.get('/tickets/:id', wrap(async (req, res) => { const t = await SupportTicket.findOne({ _id: req.params.id, customer: req.user!.id }).populate('messages.author', 'name role').lean(); if (!t) throw notFound("Ticket not found"); res.json({ ticket: { ...t, messages: t.messages.filter((m) => !m.internal) } }); }));
r.post('/tickets/:id/messages', validate({ body: S.ticketMessageSchema }), wrap(async (req, res) => {
  const t = await SupportTicket.findOneAndUpdate({ _id: req.params.id, customer: req.user!.id, status: { $ne: 'closed' } }, { $push: { messages: { author: req.user!.id, role: 'customer', body: stripTags(req.body.body) } }, $set: { status: 'open' } }, { new: true });
  if (!t) throw notFound('Ticket not found or closed'); res.status(201).json({ ticket: t });
}));
void Customer; void audit; void requireRole;
export default r;
