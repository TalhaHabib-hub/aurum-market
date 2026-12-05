import { Router } from 'express';
import { z } from 'zod';
import { authenticate, requireRole, requirePermission, hasPermission, clearPermissionCache } from '../middleware/auth.js';
import { validate } from '../middleware/common.js';
import { wrap, pageParams, pageMeta, escapeRegex } from '../utils/helpers.js';
import { badRequest, notFound, forbidden } from '../utils/errors.js';
import * as S from '../validators/schemas.js';
import * as products from '../services/product.service.js';
import * as catalog from '../services/catalog.service.js';
import * as inv from '../services/inventory.service.js';
import * as orders from '../services/order.service.js';
import * as pay from '../services/payment.service.js';
import * as comm from '../services/commission.service.js';
import * as an from '../services/analytics.service.js';
import * as rep from '../services/report.service.js';
import * as ship from '../services/shipment.service.js';
import * as auth from '../services/auth.service.js';
import { setSetting, allSettings, SETTING_DEFAULTS } from '../services/settings.service.js';
import { notify } from '../services/notification.service.js';
import { audit } from '../services/audit.service.js';
import { csvUpload } from '../services/storage.service.js';
import { crud } from './crud.js';
import { sendTable } from './seller.routes.js';
import { qs } from './helpers.js';
import { Category, Brand, Banner, Coupon, Promotion, ShippingMethod, DeliveryZone, TaxRule, Role, User, Seller, SellerStore, Product, Order, OrderItem, SellerSubOrder, Payment, Refund, Shipment, Inventory, InventoryMovement, Review, Commission, Payout, AuditLog, SupportTicket, Customer, Subscriber, ALL_PERMISSIONS } from '../models/index.js';

const r = Router(); r.use(authenticate, requireRole('admin', 'support'));
const actor = (req: any) => ({ id: req.user.id, role: req.user.role });
const P = requirePermission;

r.get('/dashboard', P('reports.view'), wrap(async (req, res) => res.json(await an.adminOverview(an.parseRange(qs(req))))));
r.get('/permissions', P('roles.manage'), (_req, res) => { res.json({ permissions: ALL_PERMISSIONS }); });

// simple resources
const refs = (model: any, field: string) => async (id: string) => ((await model.exists({ [field]: id })) ? 'In use and cannot be deleted. Deactivate it instead.' : null);
r.use('/categories', crud('Category', Category, 'categories.manage', z.object({ name: z.string().min(2).max(100), parent: z.string().nullish(), image: z.string().optional(), description: z.string().optional(), isActive: z.boolean().optional(), sortOrder: z.number().optional() }), { slugFrom: 'name', searchField: 'name', sort: { sortOrder: 1, name: 1 }, protectDelete: async (id) => ((await Product.exists({ category: id })) || (await Category.exists({ parent: id })) ? 'Category has products or sub-categories' : null) }));
r.use('/brands', crud('Brand', Brand, 'brands.manage', z.object({ name: z.string().min(1).max(100), logo: z.string().optional(), description: z.string().optional(), isActive: z.boolean().optional() }), { slugFrom: 'name', searchField: 'name', protectDelete: refs(Product, 'brand') }));
const win = { startsAt: z.coerce.date().nullish(), endsAt: z.coerce.date().nullish(), isActive: z.boolean().optional() };
r.use('/banners', crud('Banner', Banner, 'banners.manage', z.object({ title: z.string().min(1), subtitle: z.string().optional(), image: z.string().optional(), ctaLabel: z.string().optional(), link: z.string().optional(), position: z.enum(['hero', 'promo', 'strip']).optional(), sortOrder: z.number().optional(), ...win }), { sort: { sortOrder: 1 } }));
r.use('/coupons', crud('Coupon', Coupon, 'coupons.manage', S.couponSchema as any, { searchField: 'code' }));
r.use('/promotions', crud('Promotion', Promotion, 'promotions.manage', z.object({ name: z.string().min(2), description: z.string().optional(), discountPercent: z.number().min(0).max(90), categories: z.array(z.string()).optional(), products: z.array(z.string()).optional(), brands: z.array(z.string()).optional(), badge: z.string().optional(), ...win })));
r.use('/shipping-methods', crud('ShippingMethod', ShippingMethod, 'shipping.manage', z.object({ name: z.string().min(2), code: z.string().min(2).toUpperCase(), description: z.string().optional(), baseRate: z.number().min(0), perKgRate: z.number().min(0).optional(), freeOver: z.number().min(0).optional(), etaMinDays: z.number().min(0).optional(), etaMaxDays: z.number().min(0).optional(), zones: z.array(z.string()).optional(), isActive: z.boolean().optional() })));
r.use('/delivery-zones', crud('DeliveryZone', DeliveryZone, 'shipping.manage', z.object({ name: z.string().min(2), countries: z.array(z.string()).optional(), states: z.array(z.string()).optional(), cities: z.array(z.string()).optional(), postalPrefixes: z.array(z.string()).optional(), isActive: z.boolean().optional() })));
r.use('/tax-rules', crud('TaxRule', TaxRule, 'settings.manage', z.object({ name: z.string().min(2), rate: z.number().min(0).max(100), country: z.string().optional(), state: z.string().optional(), categories: z.array(z.string()).optional(), appliesToShipping: z.boolean().optional(), isActive: z.boolean().optional(), priority: z.number().optional() })));
r.use((req, _res, next) => { if (req.path.startsWith('/roles') && req.method !== 'GET') clearPermissionCache(); next(); });
r.use('/roles', crud('Role', Role, 'roles.manage', S.roleSchema, { protectDelete: async (id) => ((await Role.findById(id))?.isSystem ? 'System roles cannot be deleted' : null) }));

// settings
r.get('/settings', P('settings.manage'), wrap(async (_req, res) => res.json({ settings: await allSettings(false), definitions: SETTING_DEFAULTS })));
r.put('/settings', P('settings.manage'), validate({ body: S.settingsSchema }), wrap(async (req, res) => { for (const [k, v] of Object.entries(req.body)) { if (!(k in SETTING_DEFAULTS)) throw badRequest(`Unknown setting "${k}"`); await setSetting(k, v); } await audit(req, 'settings.update', 'Settings', 'platform', Object.keys(req.body)); res.json({ settings: await allSettings(false) }); }));

// users & staff
r.get('/users', P('users.manage'), wrap(async (req, res) => { const { page, limit, skip } = pageParams(qs(req), 100); const f: any = {}; if (req.query.role) f.role = String(req.query.role); if (req.query.status) f.status = String(req.query.status); if (req.query.q) { const rx = new RegExp(escapeRegex(String(req.query.q).slice(0, 50)), 'i'); f.$or = [{ name: rx }, { email: rx }]; } const [items, total] = await Promise.all([User.find(f).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(), User.countDocuments(f)]); res.json({ items, meta: pageMeta(total, page, limit) }); }));
r.get('/users/:id', P('users.manage'), wrap(async (req, res) => { const u = await User.findById(req.params.id).lean(); if (!u) throw notFound('User not found'); const [orders_, stats] = await Promise.all([Order.find({ customer: u._id }).sort({ placedAt: -1 }).limit(10).lean(), Customer.findOne({ user: u._id }).lean()]); res.json({ user: u, orders: orders_, stats }); }));
r.patch('/users/:id', P('users.manage'), validate({ body: S.userAdminSchema }), wrap(async (req, res) => {
  if (req.params.id === req.user!.id && (req.body.status === 'suspended' || (req.body.role && req.body.role !== 'admin'))) throw badRequest('You cannot suspend or demote yourself');
  if ((req.body.role || req.body.extraPermissions) && !hasPermission(req.user, 'roles.manage')) throw forbidden('roles.manage required');
  const u = await User.findByIdAndUpdate(req.params.id, { $set: req.body, ...(req.body.status === 'suspended' ? { $set: { ...req.body, refreshTokens: [] } } : {}) }, { new: true }); if (!u) throw notFound('User not found'); clearPermissionCache(); await audit(req, 'user.update', 'User', u._id, req.body); res.json({ user: u });
}));
r.post('/staff', P('users.manage'), P('roles.manage'), validate({ body: S.staffCreateSchema }), wrap(async (req, res) => { const { password, ...rest } = req.body; if (await User.exists({ email: rest.email.toLowerCase() })) throw badRequest('Email already in use'); const u = await User.create({ ...rest, passwordHash: await auth.hashPassword(password), emailVerified: true }); await audit(req, 'staff.create', 'User', u._id, { role: rest.role }); res.status(201).json({ user: { id: u.id, name: u.name, email: u.email, role: u.role } }); }));

// sellers
r.get('/sellers', P('sellers.manage'), wrap(async (req, res) => { const f: any = req.query.status ? { status: String(req.query.status) } : {}; const { page, limit, skip } = pageParams(qs(req), 100); const [items, total] = await Promise.all([Seller.find(f).sort({ createdAt: -1 }).skip(skip).limit(limit).populate('user', 'name email phone').lean(), Seller.countDocuments(f)]); res.json({ items, meta: pageMeta(total, page, limit) }); }));
r.get('/sellers/:id', P('sellers.manage'), wrap(async (req, res) => { const s = await Seller.findById(req.params.id).populate('user', 'name email phone').lean(); if (!s) throw notFound('Seller not found'); res.json({ seller: s, store: await SellerStore.findOne({ seller: s._id }).lean(), balance: await comm.balance(req.params.id), products: await Product.countDocuments({ seller: s._id }) }); }));
r.post('/sellers/:id/decision', P('sellers.manage'), validate({ body: S.sellerDecisionSchema }), wrap(async (req, res) => {
  const s = await Seller.findById(req.params.id); if (!s) throw notFound('Seller not found'); const d = req.body;
  if (d.decision === 'reject' && !d.reason) throw badRequest('A reason is required');
  const map: Record<string, string> = { approve: 'approved', reject: 'rejected', suspend: 'suspended', reinstate: 'approved' }; s.status = map[d.decision] as never;
  s.rejectionReason = d.decision === 'reject' || d.decision === 'suspend' ? d.reason : undefined; if (d.decision === 'approve') s.approvedAt = new Date(); if (d.commissionRate !== undefined) s.commissionRate = d.commissionRate; await s.save();
  if (d.decision === 'suspend') await Product.updateMany({ seller: s._id, status: 'active' }, { $set: { status: 'archived' } }).catch(() => undefined);
  await notify(s.user, 'seller', `Seller account ${s.status}`, d.reason, undefined, { email: true }); await audit(req, `seller.${d.decision}`, 'Seller', s._id, d); res.json({ seller: s });
}));

// products
r.get('/products', P('products.manage'), wrap(async (req, res) => res.json(await catalog.searchProducts(qs(req), { includeAllStatuses: true, extra: { ...(req.query.status ? { status: String(req.query.status) } : {}), ...(req.query.lowStock ? { stockTotal: { $lte: 5 } } : {}) } }))));
r.get('/products/pending', P('products.approve'), wrap(async (_req, res) => res.json({ items: await Product.find({ status: 'pending_approval' }).populate('seller', 'businessName').populate('category', 'name').sort({ createdAt: 1 }).lean() })));
r.get('/products/export', P('products.manage'), wrap(async (req, res) => { res.type('text/csv').set('Content-Disposition', 'attachment; filename="products.csv"').send(await products.exportCsv(undefined, hasPermission(req.user, 'cost.view'))); }));
r.post('/products/import', P('products.manage'), csvUpload.single('file'), wrap(async (req, res) => { if (!req.file) throw badRequest('Attach a CSV file as "file"'); res.json(await products.importCsv(req.file.buffer.toString('utf8'), actor(req), hasPermission(req.user, 'cost.view'))); }));
r.post('/products/bulk', P('products.manage'), validate({ body: S.bulkProductSchema }), wrap(async (req, res) => { const { ids, ...op } = req.body; const out = await products.bulkOperation(ids, op, actor(req)); await audit(req, 'product.bulk', 'Product', ids.length, { op, ok: out.ok.length, failed: out.failed.length }); res.json(out); }));
r.post('/products', P('products.manage'), validate({ body: S.productSchema }), wrap(async (req, res) => { const p = await products.createProduct(req.body, actor(req), hasPermission(req.user, 'cost.view')); await audit(req, 'product.create', 'Product', (p as any)._id); res.status(201).json({ product: p }); }));
r.get('/products/:id', P('products.manage'), wrap(async (req, res) => { const p = await catalog.getProduct(req.params.id, { includeAll: true }); if (!p) throw notFound('Product not found'); const raw = hasPermission(req.user, 'cost.view') ? await Product.findById(req.params.id).select('+costPrice').lean() : null; res.json({ product: { ...p, ...(raw ? { costPrice: raw.costPrice } : {}) } }); }));
r.put('/products/:id', P('products.manage'), validate({ body: S.productPatchSchema }), wrap(async (req, res) => { const p = await products.updateProduct(req.params.id, req.body, actor(req), hasPermission(req.user, 'cost.view')); await audit(req, 'product.update', 'Product', req.params.id); res.json({ product: p }); }));
r.delete('/products/:id', P('products.manage'), wrap(async (req, res) => { const out = await products.deleteProduct(req.params.id, actor(req)); await audit(req, 'product.delete', 'Product', req.params.id, out); res.json(out); }));
r.post('/products/:id/moderate', P('products.approve'), validate({ body: S.moderateSchema }), wrap(async (req, res) => { const p = await products.moderate(req.params.id, req.body.decision, req.body.reason, req.user!.id); await audit(req, `product.${req.body.decision}`, 'Product', req.params.id, { reason: req.body.reason }); res.json({ product: p }); }));

// inventory
r.get('/inventory', P('inventory.manage'), wrap(async (req, res) => { const { page, limit, skip } = pageParams(qs(req), 100); const [items, total] = await Promise.all([Inventory.find().populate('product', 'title images status').sort({ updatedAt: -1 }).skip(skip).limit(limit).lean(), Inventory.countDocuments()]); res.json({ items: items.map((i) => ({ ...i, available: i.onHand - i.reserved })), meta: pageMeta(total, page, limit) }); }));
r.get('/inventory/low-stock', P('inventory.manage'), wrap(async (_req, res) => res.json({ items: await inv.lowStockList() })));
r.post('/inventory/:id/adjust', P('inventory.manage'), validate({ body: S.inventoryAdjustSchema }), wrap(async (req, res) => { const i = await inv.adjust(req.params.id, req.body, req.user!.id); await audit(req, 'inventory.adjust', 'Inventory', req.params.id, req.body); res.json({ inventory: i }); }));
r.get('/inventory/:id/history', P('inventory.manage'), wrap(async (req, res) => res.json({ items: await InventoryMovement.find({ inventory: req.params.id }).sort({ createdAt: -1 }).limit(200).populate('user', 'name').lean() })));

// orders (support staff can view)
const viewOrders = (req: any, _res: any, next: any) => (hasPermission(req.user, 'orders.manage') || hasPermission(req.user, 'orders.view') ? next() : next(forbidden()));
r.get('/orders', viewOrders, wrap(async (req, res) => {
  const { page, limit, skip } = pageParams(qs(req), 100); const f: any = {}; if (req.query.status) f.status = String(req.query.status); if (req.query.paymentStatus) f.paymentStatus = String(req.query.paymentStatus);
  if (req.query.q) { const q = String(req.query.q).slice(0, 60); const rx = new RegExp(escapeRegex(q), 'i'); f.$or = [{ orderNumber: rx }, { email: rx }, { 'shippingAddress.fullName': rx }]; }
  const [items, total] = await Promise.all([Order.find(f).sort({ placedAt: -1 }).skip(skip).limit(limit).lean(), Order.countDocuments(f)]); res.json({ items, meta: pageMeta(total, page, limit) });
}));
r.get('/orders/:id', viewOrders, wrap(async (req, res) => { const order = await Order.findById(req.params.id).populate('customer', 'name email phone').lean(); if (!order) throw notFound('Order not found'); const [items, subOrders, payment, refunds, shipments] = await Promise.all([OrderItem.find({ order: order._id }).lean(), SellerSubOrder.find({ order: order._id }).populate('seller', 'businessName').lean(), Payment.find({ order: order._id }).lean(), Refund.find({ order: order._id }).lean(), Shipment.find({ order: order._id }).populate('deliveryStaff', 'name').lean()]); res.json({ order, items: hasPermission(req.user, 'cost.view') ? items : items.map(({ costPrice, ...i }) => i), subOrders, payments: payment, refunds, shipments }); }));
r.post('/sub-orders/:id/status', P('orders.manage'), validate({ body: S.statusSchema }), wrap(async (req, res) => { const s = await orders.updateSubOrderStatus(req.params.id, req.body.status, actor(req), req.body.note, { force: req.body.force === true }); await audit(req, 'order.status', 'SellerSubOrder', req.params.id, req.body); res.json({ subOrder: s }); }));
r.get('/orders/:id/invoice', viewOrders, wrap(async (req, res) => res.type('application/pdf').send(await rep.invoicePdf(req.params.id))));

// payments & refunds
r.get('/payments', P('payments.manage'), wrap(async (req, res) => { const { page, limit, skip } = pageParams(qs(req), 100); const f: any = {}; if (req.query.status) f.status = String(req.query.status); if (req.query.method) f.method = String(req.query.method); const [items, total] = await Promise.all([Payment.find(f).select('-events').sort({ createdAt: -1 }).skip(skip).limit(limit).populate('order', 'orderNumber').populate('customer', 'name email').lean(), Payment.countDocuments(f)]); res.json({ items, meta: pageMeta(total, page, limit) }); }));
r.post('/payments/:id/verify-bank', P('payments.manage'), validate({ body: z.object({ approve: z.boolean() }) }), wrap(async (req, res) => { await pay.verifyBankTransfer(req.params.id, req.body.approve, req.user!.id); await audit(req, 'payment.bank_verify', 'Payment', req.params.id, req.body); res.json({ ok: true }); }));
const viewRefunds = (req: any, _res: any, next: any) => (hasPermission(req.user, 'refunds.manage') || hasPermission(req.user, 'refunds.assist') ? next() : next(forbidden()));
r.get('/refunds', viewRefunds, wrap(async (req, res) => { const f: any = req.query.status ? { status: String(req.query.status) } : {}; res.json({ items: await Refund.find(f).sort({ createdAt: -1 }).limit(200).populate('order', 'orderNumber').populate('customer', 'name email').lean() }); }));
r.post('/refunds/:id', P('refunds.manage'), validate({ body: S.refundActionSchema }), wrap(async (req, res) => { const out = await orders.decideRefund(req.params.id, req.body.action, actor(req), req.body.note); await audit(req, `refund.${req.body.action}`, 'Refund', req.params.id, req.body); res.json({ refund: out }); }));

// shipments / delivery staff
r.get('/shipments', P('orders.manage'), wrap(async (req, res) => { const f: any = req.query.status ? { status: String(req.query.status) } : {}; if (req.query.unassigned) f.deliveryStaff = null; res.json({ items: await Shipment.find(f).sort({ createdAt: -1 }).limit(200).populate('deliveryStaff', 'name').populate('order', 'orderNumber').lean() }); }));
r.get('/delivery-staff', P('orders.manage'), wrap(async (_req, res) => res.json({ items: await User.find({ role: 'delivery', status: 'active' }).select('name email phone').lean() })));
r.post('/shipments/:id/assign', P('orders.manage'), validate({ body: S.assignSchema }), wrap(async (req, res) => { const u = await User.findOne({ _id: req.body.staffId, role: 'delivery' }); if (!u) throw badRequest('Not a delivery staff member'); const s = await ship.assignShipment(req.params.id, req.body.staffId, req.user!.id); await audit(req, 'shipment.assign', 'Shipment', req.params.id, req.body); res.json({ shipment: s }); }));

// commissions & payouts
r.get('/commissions', P('commissions.manage'), wrap(async (req, res) => { const f: any = req.query.status ? { status: String(req.query.status) } : {}; res.json({ items: await Commission.find(f).sort({ createdAt: -1 }).limit(300).populate('seller', 'businessName').populate('subOrder', 'number').lean() }); }));
r.get('/payouts', P('commissions.manage'), wrap(async (req, res) => { const f: any = req.query.status ? { status: String(req.query.status) } : {}; res.json({ items: await Payout.find(f).sort({ createdAt: -1 }).populate('seller', 'businessName payoutMethod').lean() }); }));
r.post('/payouts/:id', P('commissions.manage'), validate({ body: z.object({ status: z.enum(['processing', 'paid', 'failed']), reference: z.string().max(100).optional(), note: z.string().max(300).optional() }) }), wrap(async (req, res) => { const p = await comm.processPayout(req.params.id, req.body.status, req.user!.id, req.body.reference, req.body.note); await audit(req, `payout.${req.body.status}`, 'Payout', req.params.id); res.json({ payout: p }); }));

// reviews moderation
r.get('/reviews', P('reviews.manage'), wrap(async (req, res) => { const f: any = req.query.status ? { status: String(req.query.status) } : {}; res.json({ items: await Review.find(f).sort({ createdAt: -1 }).limit(200).populate('product', 'title').populate('customer', 'name').lean() }); }));
r.post('/reviews/:id', P('reviews.manage'), validate({ body: z.object({ status: z.enum(['approved', 'rejected']) }) }), wrap(async (req, res) => { const rv = await Review.findByIdAndUpdate(req.params.id, { status: req.body.status }, { new: true }); if (!rv) throw notFound('Review not found'); await catalog.recalcRating(rv.product); await audit(req, 'review.moderate', 'Review', rv._id, req.body); res.json({ review: rv }); }));

// tickets (admin + support)
const tix = (req: any, _res: any, next: any) => (hasPermission(req.user, 'tickets.handle') || hasPermission(req.user, 'tickets.manage') ? next() : next(forbidden()));
r.get('/tickets', tix, wrap(async (req, res) => { const f: any = {}; for (const k of ['status', 'priority', 'category']) if (req.query[k]) f[k] = String(req.query[k]); if (req.query.mine) f.assignedTo = req.user!.id; res.json({ items: await SupportTicket.find(f).sort({ updatedAt: -1 }).limit(200).populate('customer', 'name email').populate('assignedTo', 'name').lean() }); }));
r.get('/tickets/:id', tix, wrap(async (req, res) => { const t = await SupportTicket.findById(req.params.id).populate('customer', 'name email phone').populate('messages.author', 'name role').populate('order', 'orderNumber total status').lean(); if (!t) throw notFound('Ticket not found'); res.json({ ticket: t }); }));
r.patch('/tickets/:id', tix, validate({ body: S.ticketUpdateSchema }), wrap(async (req, res) => { const set: any = { ...req.body }; if (req.body.status === 'resolved') set.resolvedAt = new Date(); const t = await SupportTicket.findByIdAndUpdate(req.params.id, { $set: set }, { new: true }); if (!t) throw notFound('Ticket not found'); if (req.body.status) await notify(t.customer, 'ticket', `Ticket ${t.ticketNumber} is ${req.body.status.replace('_', ' ')}`, undefined, { ticketId: String(t._id) }); res.json({ ticket: t }); }));
r.post('/tickets/:id/messages', tix, validate({ body: S.ticketMessageSchema }), wrap(async (req, res) => { const t = await SupportTicket.findByIdAndUpdate(req.params.id, { $push: { messages: { author: req.user!.id, role: req.user!.role, body: req.body.body, internal: !!req.body.internal } }, ...(req.body.internal ? {} : { $set: { status: 'waiting_customer' } }) }, { new: true }); if (!t) throw notFound('Ticket not found'); if (!req.body.internal) await notify(t.customer, 'ticket', `New reply on ${t.ticketNumber}`, req.body.body.slice(0, 120), { ticketId: String(t._id) }, { email: true }); res.status(201).json({ ticket: t }); }));
r.get('/customers/:id/summary', tix, wrap(async (req, res) => res.json({ user: await User.findById(req.params.id).select('name email phone createdAt').lean(), orders: await Order.find({ customer: req.params.id }).sort({ placedAt: -1 }).limit(10).select('orderNumber status total placedAt').lean() })));

// audit & reports & newsletter
r.get('/audit-logs', P('audit.view'), wrap(async (req, res) => { const { page, limit, skip } = pageParams(qs(req), 200); const f: any = {}; if (req.query.action) f.action = new RegExp('^' + escapeRegex(String(req.query.action).slice(0, 40))); if (req.query.entity) f.entity = String(req.query.entity); if (req.query.actor) f.actor = String(req.query.actor); const [items, total] = await Promise.all([AuditLog.find(f).sort({ createdAt: -1 }).skip(skip).limit(limit).populate('actor', 'name email').lean(), AuditLog.countDocuments(f)]); res.json({ items, meta: pageMeta(total, page, limit) }); }));
r.get('/reports/sales.:format', P('reports.view'), wrap(async (req, res) => { const rg = an.parseRange(qs(req)); await sendTable(res, await rep.salesTable(rg.from!, rg.to!), req.params.format); }));
r.get('/subscribers', P('settings.manage'), wrap(async (_req, res) => res.json({ count: await Subscriber.countDocuments({ active: true }) })));
export default r;
