import crypto from 'node:crypto';
import { Order, SellerSubOrder, Payment, Refund } from '../models/index.js';
import { AppError, badRequest, notFound } from '../utils/errors.js';
import { round2 } from '../utils/helpers.js';
import { getProvider, WebhookEvent } from '../providers/payment.js';
import { env } from '../config/env.js';
import { notify } from './notification.service.js';
import { audit } from './audit.service.js';
import { getSetting } from './settings.service.js';

export async function initiateGatewayPayment(order: any, customerEmail?: string) {
  const provider = getProvider();
  const reference = `PAY-${order.orderNumber}-${crypto.randomBytes(3).toString('hex')}`;
  const r = await provider.initiate({ reference, amount: order.total, currency: order.currency, returnUrl: `${env.clientUrl}/orders/${order._id}`, customerEmail });
  return { reference, ...r, provider: provider.name };
}
/** Marks a payment paid exactly once; returns false if it was already paid (duplicate protection). */
export async function markPaid(paymentId: unknown, providerRef?: string, eventId?: string, type = 'payment.succeeded') {
  const upd = await Payment.findOneAndUpdate({ _id: paymentId, status: { $in: ['pending', 'authorized', 'failed'] } },
    { $set: { status: 'paid', paidAt: new Date(), ...(providerRef ? { providerRef } : {}) }, $push: { events: { eventId, type } } }, { new: true });
  if (!upd) return null;
  const order = await Order.findByIdAndUpdate(upd.order, { $set: { paymentStatus: 'paid' }, $unset: { reservationExpiresAt: 1 } }, { new: true });
  if (order) {
    await SellerSubOrder.updateMany({ order: order._id, status: 'pending' }, { $set: { status: 'confirmed' }, $push: { history: { status: 'confirmed', note: 'Payment received' } } });
    await Order.updateOne({ _id: order._id, status: 'pending' }, { $set: { status: 'confirmed' }, $push: { history: { status: 'confirmed', note: 'Payment received' } } });
    await notify(order.customer, 'payment', 'Payment confirmed', `We received payment for order ${order.orderNumber}.`, { orderId: String(order._id) }, { email: true });
  }
  return upd;
}
export async function handleWebhook(ev: WebhookEvent) {
  const pay = await Payment.findOne({ transactionRef: ev.reference });
  if (!pay) throw notFound('Unknown payment reference');
  if (pay.events.some((e) => e.eventId === ev.eventId)) return { status: 'duplicate_event' as const };
  if (Math.abs(round2(ev.amount) - round2(pay.amount)) > 0.001 || (ev.currency && pay.currency && ev.currency !== pay.currency)) {
    await audit(null, 'payment.amount_mismatch', 'Payment', pay._id, { expected: pay.amount, got: ev.amount }, { id: '', role: 'system' });
    throw badRequest('Amount mismatch');
  }
  if (ev.type === 'payment.succeeded') {
    if (pay.status === 'paid') {
      // A second successful charge for an already-paid order must be refunded, never double-applied.
      await Payment.updateOne({ _id: pay._id }, { $push: { events: { eventId: ev.eventId, type: 'duplicate_charge' } } });
      await audit(null, 'payment.duplicate_charge', 'Payment', pay._id, { providerRef: ev.providerRef }, { id: '', role: 'system' });
      return { status: 'duplicate_charge' as const };
    }
    const done = await markPaid(pay._id, ev.providerRef, ev.eventId);
    return { status: done ? ('paid' as const) : ('ignored' as const) };
  }
  const upd = await Payment.findOneAndUpdate({ _id: pay._id, status: { $in: ['pending', 'authorized'] } }, { $set: { status: 'failed', failureReason: 'Declined by gateway' }, $push: { events: { eventId: ev.eventId, type: ev.type } } }, { new: true });
  if (upd) { const o = await Order.findByIdAndUpdate(upd.order, { $set: { paymentStatus: 'failed' } }); if (o) await notify(o.customer, 'payment', 'Payment failed', `Payment for order ${o.orderNumber} failed. You can retry from your orders page.`, { orderId: String(o._id) }); }
  return { status: 'failed' as const };
}
export async function retryGatewayPayment(orderId: string, userId: string) {
  const order = await Order.findOne({ _id: orderId, customer: userId });
  if (!order) throw notFound('Order not found');
  if (order.paymentMethod !== 'gateway' || order.status === 'cancelled') throw badRequest('This order cannot be paid online');
  const old = await Payment.findById(order.payment);
  if (old?.status === 'paid') throw new AppError(409, 'Order is already paid', 'already_paid');
  const init = await initiateGatewayPayment(order);
  const pay = await Payment.create({ order: order._id, customer: userId, method: 'gateway', provider: init.provider, amount: order.total, currency: order.currency, transactionRef: init.reference, providerRef: init.providerRef, checkoutUrl: init.checkoutUrl });
  const minutes = Number(await getSetting('rules.reservationMinutes')) || 30;
  await Order.updateOne({ _id: order._id }, { $set: { payment: pay._id, paymentStatus: 'pending', reservationExpiresAt: new Date(Date.now() + minutes * 60000) } });
  return pay;
}
export async function submitBankProof(orderId: string, userId: string, reference: string, note?: string) {
  const order = await Order.findOne({ _id: orderId, customer: userId, paymentMethod: 'bank_transfer' });
  if (!order) throw notFound('Order not found');
  await Payment.updateOne({ _id: order.payment }, { $set: { 'bankProof.reference': reference, 'bankProof.note': note, 'bankProof.submittedAt': new Date(), status: 'authorized' } });
}
export async function verifyBankTransfer(paymentId: string, approve: boolean, userId: string) {
  const p = await Payment.findById(paymentId);
  if (!p || p.method !== 'bank_transfer') throw notFound('Bank transfer payment not found');
  if (approve) { await Payment.updateOne({ _id: p._id }, { $set: { 'bankProof.verifiedBy': userId } }); return markPaid(p._id, undefined, `bank-${Date.now()}`, 'bank_transfer.verified'); }
  await Payment.updateOne({ _id: p._id }, { $set: { status: 'failed', failureReason: 'Bank transfer could not be verified' } });
  await Order.updateOne({ _id: p.order }, { $set: { paymentStatus: 'failed' } });
  return p;
}
/** Issue the money back. Gateway payments go through the provider; COD/bank refunds are recorded manually. */
export async function refundPayment(refundId: string, actorId: string) {
  const r = await Refund.findById(refundId);
  if (!r) throw notFound('Refund not found');
  if (r.status === 'refunded') throw new AppError(409, 'Already refunded', 'already_refunded');
  if (!['approved', 'received'].includes(r.status)) throw badRequest('Refund must be approved before it is paid out');
  const pay = await Payment.findById(r.payment);
  if (!pay) throw notFound('Payment not found');
  const refundable = round2(pay.amount - pay.refundedAmount);
  if (r.amount > refundable + 0.001) throw badRequest(`Refund exceeds refundable amount (${refundable})`);
  if (pay.status !== 'paid' && pay.status !== 'partially_refunded') {
    // nothing was collected (e.g. cancelled COD order) => close out without moving money
    await Refund.updateOne({ _id: r._id }, { $set: { status: 'refunded', processedAt: new Date(), decisionNote: 'No payment was collected' } });
    return r;
  }
  let gatewayRef: string | undefined;
  if (pay.method === 'gateway') gatewayRef = (await getProvider().refund({ providerRef: pay.providerRef ?? undefined, reference: pay.transactionRef ?? '', amount: r.amount, currency: pay.currency ?? '' })).refundRef;
  const refundedAmount = round2(pay.refundedAmount + r.amount);
  await Payment.updateOne({ _id: pay._id }, { $set: { refundedAmount, status: refundedAmount >= pay.amount - 0.001 ? 'refunded' : 'partially_refunded' } });
  await Refund.updateOne({ _id: r._id }, { $set: { status: 'refunded', processedAt: new Date(), gatewayRef, ...(actorId ? { decidedBy: actorId } : {}) } });
  return Refund.findById(r._id);
}
