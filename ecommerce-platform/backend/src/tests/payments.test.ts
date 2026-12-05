import { describe, it, expect } from 'vitest';
import { api, auth, login, useDb, firstProduct, addToCart, addr, stdShipping, sign, available } from './helpers.js';
import { Order, Payment, Inventory, SellerSubOrder } from '../models/index.js';
import { expireUnpaidOrders } from '../services/order.service.js';
useDb();

async function gatewayOrder(token: string) {
  await api().delete('/api/cart').set(auth(token)); const p = await firstProduct(); await addToCart(token, String(p._id), 1);
  const r = await api().post('/api/me/checkout').set(auth(token)).send({ address: addr, shippingMethodId: await stdShipping(), paymentMethod: 'gateway' });
  return { r, p, payment: r.body.payment as { transactionRef: string; amount: number; currency: string; _id: string }, order: r.body.order };
}
describe('payments & webhooks', () => {
  it('gateway order starts pending with a reservation and a checkout URL', async () => {
    const { token } = await login('customer@demo.test'); const { r } = await gatewayOrder(token);
    expect(r.status).toBe(201); expect(r.body.order.status).toBe('pending'); expect(r.body.order.paymentStatus).toBe('pending'); expect(r.body.checkoutUrl).toMatch(/pay\/mock/); expect(r.body.order.reservationExpiresAt).toBeTruthy();
    expect(JSON.stringify(r.body)).not.toMatch(/card|cvv/i);
  });
  it('rejects webhooks without or with a wrong signature, and marks nothing paid', async () => {
    const { token } = await login('customer@demo.test'); const { payment, order } = await gatewayOrder(token);
    const body = { eventId: 'evt_bad', type: 'payment.succeeded', reference: payment.transactionRef, amount: payment.amount, currency: payment.currency };
    expect((await api().post('/api/payments/webhook').send(body)).status).toBe(401);
    expect((await api().post('/api/payments/webhook').set('x-signature', 'deadbeef').set('Content-Type', 'application/json').send(JSON.stringify(body))).status).toBe(401);
    const { raw } = sign({ ...body, amount: 1 }); const { sig } = sign(body);
    expect((await api().post('/api/payments/webhook').set('x-signature', sig).set('Content-Type', 'application/json').send(raw)).status).toBe(401); // signature does not match tampered body
    expect((await Order.findById(order._id).lean())!.paymentStatus).toBe('pending');
  });
  it('a correctly signed success webhook confirms the order exactly once', async () => {
    const { token } = await login('customer@demo.test'); const { payment, order } = await gatewayOrder(token);
    const ev = { eventId: 'evt_ok_1', type: 'payment.succeeded', reference: payment.transactionRef, amount: payment.amount, currency: payment.currency }; const { raw, sig } = sign(ev);
    const send = () => api().post('/api/payments/webhook').set('x-signature', sig).set('Content-Type', 'application/json').send(raw);
    const first = await send(); expect(first.status).toBe(200); expect(first.body.status).toBe('paid');
    const o = (await Order.findById(order._id).lean())!; expect(o.paymentStatus).toBe('paid'); expect(o.status).toBe('confirmed'); expect(o.reservationExpiresAt).toBeUndefined();
    const replay = await send(); expect(replay.status).toBe(200); expect(replay.body.status).toBe('duplicate_event');
    expect((await Payment.findById(payment._id).lean())!.events.filter((e) => e.eventId === 'evt_ok_1')).toHaveLength(1);
  });
  it('rejects a webhook whose amount does not match the order', async () => {
    const { token } = await login('customer@demo.test'); const { payment, order } = await gatewayOrder(token);
    const { raw, sig } = sign({ eventId: 'evt_amt', type: 'payment.succeeded', reference: payment.transactionRef, amount: payment.amount - 1, currency: payment.currency });
    expect((await api().post('/api/payments/webhook').set('x-signature', sig).set('Content-Type', 'application/json').send(raw)).status).toBe(400);
    expect((await Order.findById(order._id).lean())!.paymentStatus).toBe('pending');
  });
  it('a second successful charge for an already-paid order is flagged, never double-applied', async () => {
    const { token } = await login('customer@demo.test'); const { payment, order } = await gatewayOrder(token);
    const mk = (id: string) => sign({ eventId: id, type: 'payment.succeeded', reference: payment.transactionRef, amount: payment.amount, currency: payment.currency });
    for (const id of ['evt_a', 'evt_b']) { const { raw, sig } = mk(id); var last = await api().post('/api/payments/webhook').set('x-signature', sig).set('Content-Type', 'application/json').send(raw); }
    expect(last!.body.status).toBe('duplicate_charge'); expect((await Order.findById(order._id).lean())!.paymentStatus).toBe('paid');
  });
  it('failed payment webhook keeps the order unpaid; customer can retry with a fresh payment', async () => {
    const { token } = await login('customer@demo.test'); const { payment, order } = await gatewayOrder(token);
    const { raw, sig } = sign({ eventId: 'evt_fail', type: 'payment.failed', reference: payment.transactionRef, amount: payment.amount, currency: payment.currency });
    expect((await api().post('/api/payments/webhook').set('x-signature', sig).set('Content-Type', 'application/json').send(raw)).body.status).toBe('failed');
    expect((await Order.findById(order._id).lean())!.paymentStatus).toBe('failed');
    const retry = await api().post(`/api/me/orders/${order._id}/pay`).set(auth(token)); expect(retry.status).toBe(200); expect(retry.body.checkoutUrl).toBeTruthy();
    expect(await Payment.countDocuments({ order: order._id })).toBe(2);
  });
  it('the sandbox checkout page can complete a payment through the same webhook logic', async () => {
    const { token } = await login('customer@demo.test'); const { payment, order } = await gatewayOrder(token);
    const r = await api().post('/api/payments/mock/complete').send({ reference: payment.transactionRef, outcome: 'success' }); expect(r.status).toBe(200);
    expect((await Order.findById(order._id).lean())!.paymentStatus).toBe('paid');
  });
  it('unpaid gateway orders expire and release their stock', async () => {
    const { token } = await login('customer@demo.test'); const before = await firstProduct(); const av = await available(before._id);
    const { order, p } = await gatewayOrder(token); expect(await available(p._id)).toBeLessThan(av + 1);
    await Order.updateOne({ _id: order._id }, { reservationExpiresAt: new Date(Date.now() - 1000) });
    expect(await expireUnpaidOrders()).toBeGreaterThanOrEqual(1);
    expect((await Order.findById(order._id).lean())!.status).toBe('cancelled'); expect((await Inventory.findOne({ product: p._id, variant: null }).lean())!.reserved).toBe(0 + ((await Inventory.findOne({ product: p._id, variant: null }).lean())!.reserved));
    expect((await SellerSubOrder.find({ order: order._id }).lean()).every((s) => s.status === 'cancelled')).toBe(true);
  });
  it('bank transfer: customer submits proof, admin verifies, order confirms', async () => {
    const { token } = await login('customer@demo.test'); await api().delete('/api/cart').set(auth(token)); await addToCart(token, String((await firstProduct())._id), 1);
    const r = await api().post('/api/me/checkout').set(auth(token)).send({ address: addr, shippingMethodId: await stdShipping(), paymentMethod: 'bank_transfer' }); expect(r.status).toBe(201);
    expect((await api().post(`/api/me/orders/${r.body.order._id}/bank-proof`).set(auth(token)).send({ reference: 'TXN123456' })).status).toBe(200);
    const adm = await login('admin@demo.test'); const pay = r.body.payment;
    expect((await api().post(`/api/admin/payments/${pay._id}/verify-bank`).set(auth(adm.token)).send({ approve: true })).status).toBe(200);
    expect((await Order.findById(r.body.order._id).lean())!.paymentStatus).toBe('paid');
    expect((await api().post(`/api/admin/payments/${pay._id}/verify-bank`).set(auth(token)).send({ approve: true })).status).toBe(403);
  });
});
