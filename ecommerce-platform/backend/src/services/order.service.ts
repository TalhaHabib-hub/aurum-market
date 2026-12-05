import crypto from 'node:crypto';
import mongoose from 'mongoose';
import { Cart, Order, OrderItem, SellerSubOrder, Payment, Refund, Shipment, Commission, Coupon, Address, User, Seller, Customer, Inventory, ORDER_TRANSITIONS, ORDER_STATUS } from '../models/index.js';
import { AppError, badRequest, forbidden, notFound } from '../utils/errors.js';
import { nextNumber, round2 } from '../utils/helpers.js';
import { priceCart, CartInput } from './pricing.service.js';
import * as inventory from './inventory.service.js';
import { initiateGatewayPayment, refundPayment } from './payment.service.js';
import { getNumber, getSetting } from './settings.service.js';
import { gatewayConfigured } from '../providers/payment.js';
import { notify, notifyRole } from './notification.service.js';
import { sendEmail } from './email.service.js';
import { audit } from './audit.service.js';
import { env } from '../config/env.js';

export type PlaceOrderInput = {
  addressId?: string; address?: Record<string, string>; billingAddressId?: string; billingAddress?: Record<string, string>; billingSameAsShipping?: boolean;
  shippingMethodId: string; paymentMethod: 'cod' | 'bank_transfer' | 'gateway' | 'wallet'; couponCode?: string; notes?: string; idempotencyKey?: string;
};
const snap = (a: any) => ({ fullName: a.fullName, phone: a.phone, line1: a.line1, line2: a.line2, city: a.city, state: a.state, postalCode: a.postalCode, country: a.country });

async function resolveAddress(userId: string, id?: string, inline?: Record<string, string>) {
  if (id) { const a = await Address.findOne({ _id: id, user: userId }).lean(); if (!a) throw badRequest('Address not found'); return snap(a); }
  if (inline) { for (const k of ['fullName', 'phone', 'line1', 'city', 'country']) if (!inline[k]) throw badRequest(`Address field "${k}" is required`); return snap(inline); }
  throw badRequest('A shipping address is required');
}
export async function cartItemsFor(userId: string) {
  const cart = await Cart.findOne({ user: userId }).lean();
  const items: CartInput[] = (cart?.items ?? []).filter((i) => !i.savedForLater).map((i) => ({ productId: String(i.product), variantId: i.variant ? String(i.variant) : null, quantity: i.quantity }));
  return { cart, items };
}
export async function checkoutQuote(userId: string, input: { addressId?: string; address?: Record<string, string>; shippingMethodId?: string; couponCode?: string }) {
  const { cart, items } = await cartItemsFor(userId);
  let address: any = null;
  if (input.addressId || input.address) address = await resolveAddress(userId, input.addressId, input.address);
  return priceCart(items, { userId, couponCode: input.couponCode ?? cart?.couponCode ?? undefined, address, shippingMethodId: input.shippingMethodId });
}

export async function placeOrder(userId: string, input: PlaceOrderInput) {
  if (input.idempotencyKey) { const ex = await Order.findOne({ customer: userId, idempotencyKey: input.idempotencyKey }); if (ex) return { order: ex, duplicate: true as const }; }
  const user = await User.findById(userId).lean(); if (!user) throw notFound('User not found');
  const enabled: Record<string, boolean> = { cod: Boolean(await getSetting('payments.codEnabled')), bank_transfer: Boolean(await getSetting('payments.bankTransferEnabled')), gateway: Boolean(await getSetting('payments.gatewayEnabled')) && gatewayConfigured(), wallet: Boolean(await getSetting('payments.walletEnabled')) };
  if (!enabled[input.paymentMethod]) throw badRequest(`Payment method "${input.paymentMethod}" is not available`);
  if (input.paymentMethod === 'wallet') throw new AppError(501, 'Wallet payments are not implemented in this build', 'not_implemented');
  const shippingAddress = await resolveAddress(userId, input.addressId, input.address);
  const billingAddress = input.billingSameAsShipping === false ? await resolveAddress(userId, input.billingAddressId, input.billingAddress) : shippingAddress;
  const { cart, items } = await cartItemsFor(userId);
  if (!items.length) throw badRequest('Your cart is empty');
  const priced = await priceCart(items, { userId, couponCode: input.couponCode ?? cart?.couponCode ?? undefined, address: shippingAddress, shippingMethodId: input.shippingMethodId });
  if (priced.issues.length) throw new AppError(409, priced.issues[0], 'cart_issues', priced.issues);
  if (input.couponCode && priced.coupon && !priced.coupon.valid) throw badRequest(priced.coupon.message ?? 'Invalid coupon');
  const minOrder = await getNumber('rules.minimumOrderValue');
  if (minOrder > 0 && priced.subtotal < minOrder) throw badRequest(`Minimum order value is ${minOrder} ${priced.currency}`);

  const orderId = new mongoose.Types.ObjectId();
  const orderNumber = nextNumber('ORD');
  const units = priced.lines.map((l) => ({ inventory: l.inventoryId!, quantity: l.quantity }));
  await inventory.reserve(units, orderId); // atomic; throws 409 and rolls back on the first short item
  const created = { order: false, payment: null as any };
  try {
    // coupon usage is claimed atomically so the global and per-user limits can never be exceeded
    if (priced.coupon?.valid) {
      const c = await Coupon.findOne({ code: priced.coupon.code }).lean();
      if (c) {
        const claim = await Coupon.updateOne({ _id: c._id, isActive: true, ...(c.usageLimit ? { usedCount: { $lt: c.usageLimit } } : {}) }, { $inc: { usedCount: 1 } });
        if (!claim.modifiedCount) throw badRequest('Coupon usage limit reached');
        if (c.perUserLimit) {
          const bumped = await Coupon.updateOne({ _id: c._id, usedBy: { $elemMatch: { user: userId, count: { $lt: c.perUserLimit } } } }, { $inc: { 'usedBy.$.count': 1 } });
          if (!bumped.modifiedCount) {
            const pushed = await Coupon.updateOne({ _id: c._id, 'usedBy.user': { $ne: userId } }, { $push: { usedBy: { user: userId, count: 1 } } });
            if (!pushed.modifiedCount) { await Coupon.updateOne({ _id: c._id }, { $inc: { usedCount: -1 } }); throw badRequest('You have already used this coupon'); }
          }
        }
      }
    }
    const method = priced.shippingMethod;
    const isOnline = input.paymentMethod === 'gateway' || input.paymentMethod === 'bank_transfer';
    const minutes = Number(await getSetting('rules.reservationMinutes')) || 30;
    const order = await Order.create({
      _id: orderId, orderNumber, customer: userId, email: user.email, shippingAddress, billingAddress,
      shippingMethod: { id: method?._id, name: method?.name, code: method?.code }, couponCode: priced.coupon?.valid ? priced.coupon.code : undefined, currency: priced.currency,
      subtotal: priced.subtotal, promotionDiscount: priced.promotionSavings, couponDiscount: priced.couponDiscount, shippingFee: priced.shippingFee, tax: priced.tax, total: priced.total,
      status: isOnline ? 'pending' : 'confirmed', paymentMethod: input.paymentMethod, paymentStatus: 'pending', notes: input.notes, idempotencyKey: input.idempotencyKey,
      reservationExpiresAt: isOnline ? new Date(Date.now() + minutes * 60000) : undefined, history: [{ status: isOnline ? 'pending' : 'confirmed', note: 'Order placed', by: userId }],
    });
    created.order = true;
    // ---- split into seller sub-orders
    const defaultRate = await getNumber('rules.commissionRate');
    const sellerIds = [...new Set(priced.lines.map((l) => l.sellerId).filter(Boolean))] as string[];
    const sellers = await Seller.find({ _id: { $in: sellerIds } }).select('user commissionRate').lean();
    const groups = new Map<string, typeof priced.lines>();
    for (const l of priced.lines) { const k = l.sellerId ?? 'platform'; groups.set(k, [...(groups.get(k) ?? []), l]); }
    let n = 0; const sellerUsers: string[] = [];
    for (const [k, ls] of groups) {
      n += 1; const seller = sellers.find((s) => String(s._id) === k);
      const sub = ls.reduce((s, l) => s + l.lineSubtotal, 0); const disc = ls.reduce((s, l) => s + l.couponDiscount, 0); const tax = ls.reduce((s, l) => s + l.tax, 0);
      const ship = priced.groupFees[k] ?? 0; const base = round2(sub - disc);
      const rate = seller ? (seller.commissionRate ?? defaultRate) : 0; const commission = round2(base * rate / 100);
      const subOrder = await SellerSubOrder.create({ order: order._id, seller: seller?._id ?? null, number: `${orderNumber}-S${n}`, status: order.status, subtotal: round2(sub), discount: round2(disc), shippingFee: ship, tax: round2(tax), total: round2(base + ship + tax), commissionRate: rate, commissionAmount: commission, sellerEarning: round2(base - commission), history: [{ status: order.status, note: 'Order placed' }] });
      await OrderItem.insertMany(ls.map((l) => ({ order: order._id, subOrder: subOrder._id, product: l.productId, variant: l.variantId, seller: seller?._id ?? null, title: l.title, sku: l.sku, image: l.image, options: l.options, unitPrice: l.unitPrice, quantity: l.quantity, promotionDiscount: l.promotionDiscount, couponDiscount: l.couponDiscount, tax: l.tax, lineTotal: l.lineTotal, costPrice: l.costPrice })));
      if (seller) { await Commission.create({ subOrder: subOrder._id, order: order._id, seller: seller._id, base, rate, amount: commission, sellerEarning: round2(base - commission), status: 'pending' }); sellerUsers.push(String(seller.user)); }
    }
    // ---- payment record
    let payInit: any = {};
    if (input.paymentMethod === 'gateway') payInit = await initiateGatewayPayment(order, user.email);
    const pay = await Payment.create({ order: order._id, customer: userId, method: input.paymentMethod, provider: payInit.provider, amount: order.total, currency: order.currency, status: 'pending', transactionRef: payInit.reference, providerRef: payInit.providerRef, checkoutUrl: payInit.checkoutUrl, idempotencyKey: input.idempotencyKey ? `${userId}:${input.idempotencyKey}` : undefined });
    created.payment = pay;
    await Order.updateOne({ _id: order._id }, { $set: { payment: pay._id } });
    // ---- clean up cart (only the purchased lines; "save for later" stays)
    await Cart.updateOne({ user: userId }, { $pull: { items: { savedForLater: false } }, $unset: { couponCode: 1 } });
    await Customer.updateOne({ user: userId }, { $inc: { ordersCount: 1 } }, { upsert: true });
    // ---- notifications
    await notify(userId, 'order', `Order ${orderNumber} placed`, `Total ${order.total} ${order.currency}. We will keep you posted.`, { orderId: String(order._id) });
    await sendEmail(user.email, `Order ${orderNumber} confirmation`, `Thanks for your order!\nOrder: ${orderNumber}\nTotal: ${order.total} ${order.currency}\nPayment: ${input.paymentMethod}`);
    await Promise.all(sellerUsers.map((u) => notify(u, 'seller_order', 'New order received', `Order ${orderNumber} contains your products.`, { orderId: String(order._id) })));
    await notifyRole('admin', 'order', 'New order', `${orderNumber} (${order.total} ${order.currency})`, { orderId: String(order._id) });
    await audit(null, 'order.placed', 'Order', order._id, { total: order.total, method: input.paymentMethod }, { id: userId, role: 'customer' });
    return { order: (await Order.findById(order._id))!, payment: pay, checkoutUrl: payInit.checkoutUrl as string | undefined, duplicate: false as const };
  } catch (e) {
    // compensate: free the stock and remove the half-built order
    await inventory.release(units, orderId, 'Order creation failed').catch(() => undefined);
    if (created.order) { await Promise.all([Order.deleteOne({ _id: orderId }), OrderItem.deleteMany({ order: orderId }), SellerSubOrder.deleteMany({ order: orderId }), Commission.deleteMany({ order: orderId }), Payment.deleteMany({ order: orderId })]); }
    throw e;
  }
}

// ---------------------------------------------------------------- status machine
const FLOW = ['pending', 'confirmed', 'processing', 'packed', 'shipped', 'out_for_delivery', 'delivered'];
export function rollupStatus(statuses: string[]): string {
  const live = statuses.filter((s) => s !== 'cancelled');
  if (!live.length) return 'cancelled';
  for (const s of ['return_requested']) if (live.includes(s)) return s;
  if (live.every((s) => s === 'refunded')) return 'refunded';
  if (live.every((s) => ['returned', 'refunded'].includes(s))) return live.includes('refunded') ? 'refunded' : 'returned';
  const idx = live.map((s) => FLOW.indexOf(s)).filter((i) => i >= 0);
  return idx.length ? FLOW[Math.min(...idx)] : live[0];
}
async function unitsOf(subId: unknown) {
  const items = await OrderItem.find({ subOrder: subId }).lean();
  const invs = await Inventory.find({ product: { $in: items.map((i) => i.product) } }).lean();
  return items.map((i) => ({ inventory: String(invs.find((v) => String(v.product) === String(i.product) && String(v.variant ?? '') === String(i.variant ?? ''))?._id), quantity: i.quantity ?? 0 })).filter((u) => u.inventory !== 'undefined');
}
export async function syncOrderStatus(orderId: unknown, note?: string) {
  const subs = await SellerSubOrder.find({ order: orderId }).select('status').lean();
  const status = rollupStatus(subs.map((s) => s.status));
  const order = await Order.findById(orderId); if (!order) return;
  if (order.status !== status) { order.status = status as never; order.history.push({ status, note } as never); await order.save(); }
  // COD is collected on delivery: when every live sub-order is delivered, the payment is settled
  if (status === 'delivered' && order.paymentMethod === 'cod' && order.paymentStatus !== 'paid') {
    await Payment.updateOne({ _id: order.payment, status: 'pending' }, { $set: { status: 'paid', paidAt: new Date() } });
    await Order.updateOne({ _id: order._id }, { $set: { paymentStatus: 'paid' } });
  }
  return order;
}
export type Actor = { id: string; role: string; sellerId?: string };

export async function updateSubOrderStatus(subId: string, to: string, actor: Actor, note?: string, opts: { force?: boolean } = {}) {
  if (!(ORDER_STATUS as readonly string[]).includes(to)) throw badRequest('Unknown status');
  const sub = await SellerSubOrder.findById(subId); if (!sub) throw notFound('Sub-order not found');
  if (actor.role === 'seller' && String(sub.seller) !== actor.sellerId) throw forbidden('Not your order');
  if (actor.role === 'customer') throw forbidden();
  if (!(ORDER_TRANSITIONS[sub.status] ?? []).includes(to)) throw badRequest(`Cannot move an order from "${sub.status}" to "${to}"`);
  // customer-facing return/refund states are driven by the refund workflow, not by sellers
  if (['return_requested', 'refunded'].includes(to) && !opts.force) throw forbidden('Handled through the return/refund workflow');
  const from = sub.status;
  const units = await unitsOf(sub._id);
  const order = await Order.findById(sub.order); if (!order) throw notFound();
  if (order.paymentMethod !== 'cod' && order.paymentStatus !== 'paid' && ['processing', 'packed', 'shipped'].includes(to) && to !== 'cancelled') throw badRequest('Order is awaiting payment');
  // atomic compare-and-set so two concurrent requests cannot both apply the same transition
  const upd = await SellerSubOrder.findOneAndUpdate({ _id: sub._id, status: from }, { $set: { status: to }, $push: { history: { status: to, note, by: actor.id || undefined } } }, { new: true });
  if (!upd) throw new AppError(409, 'Order status changed meanwhile, reload and retry', 'conflict');
  if (to === 'shipped') {
    await inventory.commitSale(units, order._id);
    let sh = await Shipment.findOne({ subOrder: sub._id });
    if (!sh) {
      sh = await Shipment.create({ order: order._id, subOrder: sub._id, seller: sub.seller, trackingNumber: nextNumber('TRK'), address: order.shippingAddress, codAmount: order.paymentMethod === 'cod' ? sub.total : 0, events: [{ status: 'pending_pickup', note: 'Shipment created', by: actor.id || undefined }] });
      await SellerSubOrder.updateOne({ _id: sub._id }, { $set: { shipment: sh._id, trackingNumber: sh.trackingNumber, carrier: sh.carrier } });
      await notifyRole('admin', 'shipment', 'Shipment ready for assignment', sh.trackingNumber, { shipmentId: String(sh._id) });
    }
  }
  if (to === 'cancelled') {
    if (['shipped', 'out_for_delivery', 'delivered'].includes(from)) throw badRequest('Cannot cancel after shipping');
    await inventory.release(units, order._id, 'Order cancelled');
    await SellerSubOrder.updateOne({ _id: sub._id }, { $set: { cancelReason: note } });
    await Commission.updateOne({ subOrder: sub._id }, { $set: { status: 'reversed' } });
    await autoRefundForCancellation(order, upd, actor.id);
  }
  if (to === 'delivered') {
    await SellerSubOrder.updateOne({ _id: sub._id }, { $set: { deliveredAt: new Date() } });
    await Commission.updateOne({ subOrder: sub._id, status: 'pending' }, { $set: { status: 'payable' } });
    await Customer.updateOne({ user: order.customer }, { $inc: { totalSpent: sub.total } });
    await Shipment.updateOne({ subOrder: sub._id, status: { $ne: 'delivered' } }, { $set: { status: 'delivered', deliveredAt: new Date() } });
  }
  if (to === 'returned') {
    await inventory.restock(units, order._id);
    await Commission.updateOne({ subOrder: sub._id }, { $set: { status: 'reversed' } });
  }
  await syncOrderStatus(order._id, `${sub.number}: ${to}`);
  await notify(order.customer, 'order_status', `Order ${order.orderNumber} is now ${to.replace(/_/g, ' ')}`, note, { orderId: String(order._id), status: to }, { email: ['shipped', 'delivered', 'cancelled'].includes(to) });
  return SellerSubOrder.findById(sub._id);
}
async function autoRefundForCancellation(order: any, sub: any, actorId: string) {
  const pay = await Payment.findById(order.payment);
  const refund = await Refund.create({ refundNumber: nextNumber('RFD'), type: 'cancellation', order: order._id, subOrder: sub._id, payment: pay?._id, customer: order.customer, amount: sub.total, reason: sub.cancelReason ?? 'Order cancelled', status: 'approved', decidedBy: actorId || undefined });
  await refundPayment(String(refund._id), actorId).catch((e) => console.error('[refund] auto refund failed', e.message));
}

// ---------------------------------------------------------------- customer actions
export async function cancelOrderByCustomer(orderId: string, userId: string, reason?: string) {
  const order = await Order.findOne({ _id: orderId, customer: userId }); if (!order) throw notFound('Order not found');
  const subs = await SellerSubOrder.find({ order: order._id });
  const cancellable = subs.filter((s) => ['pending', 'confirmed', 'processing', 'packed'].includes(s.status));
  if (!cancellable.length) throw badRequest('This order can no longer be cancelled. If it has been delivered, request a return instead.');
  for (const s of cancellable) await updateSubOrderStatus(String(s._id), 'cancelled', { id: userId, role: 'system' }, reason ?? 'Cancelled by customer');
  return Order.findById(order._id);
}
export async function requestReturn(orderId: string, userId: string, input: { subOrderId?: string; reason: string; note?: string }) {
  const order = await Order.findOne({ _id: orderId, customer: userId }); if (!order) throw notFound('Order not found');
  const sub = await SellerSubOrder.findOne({ order: order._id, ...(input.subOrderId ? { _id: input.subOrderId } : {}), status: 'delivered' });
  if (!sub) throw badRequest('Only delivered items can be returned');
  const days = await getNumber('rules.returnWindowDays');
  const limit = new Date((sub.deliveredAt ?? new Date()).getTime() + days * 864e5);
  if (days <= 0 || new Date() > limit) throw badRequest(`The return window (${days} days after delivery) has closed`);
  if (await Refund.exists({ subOrder: sub._id, type: 'return', status: { $ne: 'rejected' } })) throw new AppError(409, 'A return is already in progress for this item', 'conflict');
  await updateSubOrderStatus(String(sub._id), 'return_requested', { id: userId, role: 'system' }, input.reason, { force: true });
  await SellerSubOrder.updateOne({ _id: sub._id }, { $set: { returnReason: input.reason, returnRequestedAt: new Date() } });
  const items = await OrderItem.find({ subOrder: sub._id }).lean();
  const refund = await Refund.create({ refundNumber: nextNumber('RFD'), type: 'return', order: order._id, subOrder: sub._id, payment: order.payment, customer: userId, items: items.map((i) => ({ orderItem: i._id, quantity: i.quantity })), amount: round2((sub.subtotal ?? 0) - (sub.discount ?? 0) + (sub.tax ?? 0)), reason: input.reason, customerNote: input.note });
  await notifyRole('admin', 'refund', 'Return requested', `${sub.number}: ${input.reason}`, { refundId: String(refund._id) });
  if (sub.seller) { const s = await Seller.findById(sub.seller).select('user').lean(); if (s) await notify(s.user, 'refund', 'Return requested', `${sub.number}: ${input.reason}`, { refundId: String(refund._id) }); }
  return refund;
}
/** approve | reject | receive | pay. Called by admin/support (or seller for their own returns). */
export async function decideRefund(refundId: string, action: 'approve' | 'reject' | 'receive' | 'pay', actor: Actor, note?: string) {
  const r = await Refund.findById(refundId); if (!r) throw notFound('Refund not found');
  if (actor.role === 'seller') { const sub = r.subOrder ? await SellerSubOrder.findById(r.subOrder) : null; if (!sub || String(sub.seller) !== actor.sellerId) throw forbidden('Not your return'); if (action === 'pay') throw forbidden('Only the platform can issue refunds'); }
  const stay = (allowed: string[]) => { if (!allowed.includes(r.status)) throw badRequest(`Refund is "${r.status}"; cannot ${action}`); };
  if (action === 'approve') { stay(['requested']); r.status = 'approved'; r.decidedBy = actor.id as never; r.decisionNote = note; await r.save(); await notify(r.customer, 'refund', 'Return approved', 'Please send the item back; we will refund once it arrives.', { refundId: String(r._id) }, { email: true }); }
  else if (action === 'reject') {
    stay(['requested']); r.status = 'rejected'; r.decidedBy = actor.id as never; r.decisionNote = note; await r.save();
    if (r.subOrder) { await SellerSubOrder.updateOne({ _id: r.subOrder, status: 'return_requested' }, { $set: { status: 'delivered' }, $push: { history: { status: 'delivered', note: 'Return rejected' } } }); await syncOrderStatus(r.order); }
    await notify(r.customer, 'refund', 'Return declined', note, { refundId: String(r._id) }, { email: true });
  } else if (action === 'receive') {
    stay(['approved']); r.status = 'received'; await r.save();
    if (r.subOrder) await updateSubOrderStatus(String(r.subOrder), 'returned', { id: actor.id, role: 'admin' }, 'Returned item received', { force: true });
  } else {
    stay(['approved', 'received']);
    if (r.type === 'return' && r.status === 'approved') throw badRequest('Mark the returned item as received first');
    await refundPayment(String(r._id), actor.id);
    if (r.subOrder) { await SellerSubOrder.updateOne({ _id: r.subOrder, status: { $in: ['returned', 'cancelled'] } }, { $set: { status: r.type === 'cancellation' ? 'cancelled' : 'refunded' }, $push: { history: { status: 'refunded', note: 'Refund issued' } } }); await syncOrderStatus(r.order); }
    await notify(r.customer, 'refund', 'Refund issued', `${r.amount} has been refunded.`, { refundId: String(r._id) }, { email: true });
  }
  return Refund.findById(r._id);
}
/** Cancels unpaid online orders whose stock hold has expired (run by the job scheduler). */
export async function expireUnpaidOrders(now = new Date()) {
  const stale = await Order.find({ status: 'pending', paymentStatus: { $in: ['pending', 'failed'] }, reservationExpiresAt: { $lt: now } }).select('_id').lean();
  for (const o of stale) {
    const subs = await SellerSubOrder.find({ order: o._id, status: 'pending' }).select('_id').lean();
    for (const s of subs) await updateSubOrderStatus(String(s._id), 'cancelled', { id: '', role: 'system' }, 'Payment not received in time').catch((e) => console.error('[expire] failed', s._id, e.message));
  }
  return stale.length;
}
export const isOwnerOrStaff = (order: { customer: unknown }, u: Express.AuthUser) => String(order.customer) === u.id || u.permissions.includes('*') || u.permissions.includes('orders.manage') || u.permissions.includes('orders.view');
export { env };
