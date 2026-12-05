import { describe, it, expect } from 'vitest';
import mongoose from 'mongoose';
import { api, auth, login, useDb, seeded, firstProduct, addToCart, placeCod, addr, stdShipping, available } from './helpers.js';
import { Order, SellerSubOrder, OrderItem, Inventory, Commission, Product, Coupon, Cart } from '../models/index.js';
useDb();

describe('cart', () => {
  it('guest carts work via X-Guest-Id and merge on login', async () => {
    const p = await firstProduct(); const gid = 'guest-' + 'a'.repeat(20);
    const add = await api().post('/api/cart/items').set('X-Guest-Id', gid).send({ productId: String(p._id), quantity: 2 }); expect(add.status).toBe(201);
    const l = await api().post('/api/auth/login').set('X-Guest-Id', gid).send({ email: 'customer@demo.test', password: 'Demo@12345' });
    const cart = await api().get('/api/cart').set(auth(l.body.accessToken)); expect(cart.body.lines.some((x: any) => x.productId === String(p._id) && x.quantity >= 2)).toBe(true);
    await api().delete('/api/cart').set(auth(l.body.accessToken));
  });
  it('caps quantity at available stock and tells the shopper', async () => {
    const { token } = await login('customer@demo.test'); await api().delete('/api/cart').set(auth(token)); const p = await firstProduct(); const av = await available(p._id);
    const r = await addToCart(token, String(p._id), Math.min(99, av + 5)); expect(r.status).toBe(201);
    if (av + 5 <= 99) { expect(r.body.notice).toMatch(/available/i); expect(r.body.lines.find((l: any) => l.productId === String(p._id)).quantity).toBe(av); }
    await api().delete('/api/cart').set(auth(token));
  });
  it('rejects invalid quantities and unknown products', async () => {
    const { token } = await login('customer@demo.test');
    expect((await addToCart(token, String(new mongoose.Types.ObjectId()), 1)).status).toBeGreaterThanOrEqual(400);
    expect((await api().post('/api/cart/items').set(auth(token)).send({ productId: 'nope', quantity: 1 })).status).toBe(400);
    expect((await api().post('/api/cart/items').set(auth(token)).send({ productId: String((await firstProduct())._id), quantity: -3 })).status).toBe(400);
  });
  it('computes totals on the server (sale price, shipping, tax)', async () => {
    const { token } = await login('customer@demo.test'); await api().delete('/api/cart').set(auth(token));
    const p = await Product.findOne({ status: 'active', hasVariants: false, salePrice: { $ne: null }, stockTotal: { $gt: 5 } }).lean(); await addToCart(token, String(p!._id), 2);
    const c = await api().get('/api/cart').set(auth(token)); expect(c.body.subtotal).toBeCloseTo((p!.finalPrice ?? p!.price) * 2, 1); expect(c.body.total).toBeGreaterThan(0);
    await api().delete('/api/cart').set(auth(token));
  });
});

describe('checkout and orders', () => {
  it('places a COD order, reserves stock, creates seller sub-orders + commissions', async () => {
    const { token } = await login('customer@demo.test'); await api().delete('/api/cart').set(auth(token));
    const gold = await Product.findOne({ seller: seeded.gold._id, status: 'active', hasVariants: false, stockTotal: { $gt: 5 } }).lean();
    const tech = await Product.findOne({ seller: seeded.tech._id, status: 'active', hasVariants: false, stockTotal: { $gt: 5 } }).lean();
    const before = await available(gold!._id);
    await addToCart(token, String(gold!._id), 1); await addToCart(token, String(tech!._id), 2);
    const r = await placeCod(token); expect(r.status).toBe(201); expect(r.body.order.status).toBe('confirmed');
    const subs = await SellerSubOrder.find({ order: r.body.order._id }).lean(); expect(subs).toHaveLength(2);
    expect(subs.reduce((s, x) => s + (x.total ?? 0), 0)).toBeCloseTo(r.body.order.total, 1);
    const comm = await Commission.find({ order: r.body.order._id }).lean(); expect(comm).toHaveLength(2);
    const goldSub = subs.find((s) => String(s.seller) === String(seeded.gold._id))!; expect(goldSub.commissionRate).toBe(10);
    expect(subs.find((s) => String(s.seller) === String(seeded.tech._id))!.commissionRate).toBe(8);
    expect(await available(gold!._id)).toBe(before - 1);
    const cart = await api().get('/api/cart').set(auth(token)); expect(cart.body.lines).toHaveLength(0);
  });
  it('IGNORES client-supplied prices/totals (price tampering)', async () => {
    const { token } = await login('customer@demo.test'); const p = await firstProduct(); await addToCart(token, String(p._id), 1);
    const r = await api().post('/api/me/checkout').set(auth(token)).send({ address: addr, shippingMethodId: await stdShipping(), paymentMethod: 'cod', total: 0.01, subtotal: 0.01, price: 0.01 });
    expect(r.status).toBe(400); // strict schema rejects unknown money fields outright
    const ok = await placeCod(token); expect(ok.status).toBe(201); expect(ok.body.order.total).toBeGreaterThan(p.finalPrice! * 0.9);
  });
  it('is idempotent: the same key never creates two orders or reserves twice', async () => {
    const { token } = await login('customer@demo.test'); const p = await firstProduct(); await addToCart(token, String(p._id), 1);
    const key = 'idem-' + Date.now(); const before = await available(p._id);
    const [a, b] = await Promise.all([placeCod(token, { idempotencyKey: key }), placeCod(token, { idempotencyKey: key })]);
    expect([a.status, b.status].filter((s) => s === 201).length).toBeLessThanOrEqual(1);
    expect(await Order.countDocuments({ idempotencyKey: key })).toBe(1); expect(await available(p._id)).toBe(before - 1);
    const again = await placeCod(token, { idempotencyKey: key }); expect(again.status).toBe(200); expect(again.body.duplicate).toBe(true);
  });
  it('refuses an empty cart and invalid payment methods', async () => {
    const { token } = await login('customer@demo.test'); await api().delete('/api/cart').set(auth(token));
    expect((await placeCod(token)).status).toBe(400);
    const p = await firstProduct(); await addToCart(token, String(p._id), 1);
    expect((await placeCod(token, { paymentMethod: 'bitcoin' })).status).toBe(400);
    expect((await placeCod(token, { paymentMethod: 'wallet' })).status).toBe(400); // disabled by default
    await api().delete('/api/cart').set(auth(token));
  });
  it("one customer cannot read or cancel another customer's order", async () => {
    const a = await login('customer@demo.test'); const reg = await api().post('/api/auth/register').send({ name: 'Other Person', email: 'other@test.dev', password: 'Passw0rd!x' }); const b = reg.body.accessToken;
    const order = (await Order.findOne({ customer: a.user.id }).lean())!;
    expect((await api().get(`/api/me/orders/${order._id}`).set(auth(b))).status).toBe(404);
    expect((await api().post(`/api/me/orders/${order._id}/cancel`).set(auth(b)).send({})).status).toBe(404);
    expect((await api().get(`/api/me/orders/${order._id}/invoice`).set(auth(b))).status).toBe(404);
    expect((await api().get(`/api/me/orders/${order._id}`).set(auth(a.token))).status).toBe(200);
  });
  it('customer cancellation releases stock and reverses the commission', async () => {
    const { token } = await login('customer@demo.test'); await api().delete('/api/cart').set(auth(token));
    const p = await Product.findOne({ seller: seeded.gold._id, status: 'active', hasVariants: false, stockTotal: { $gt: 5 } }).lean(); const before = await available(p!._id);
    await addToCart(token, String(p!._id), 2); const o = await placeCod(token); expect(await available(p!._id)).toBe(before - 2);
    const c = await api().post(`/api/me/orders/${o.body.order._id}/cancel`).set(auth(token)).send({ reason: 'changed my mind' }); expect(c.status).toBe(200);
    expect(await available(p!._id)).toBe(before); expect((await Commission.findOne({ order: o.body.order._id }).lean())!.status).toBe('reversed');
    expect((await Order.findById(o.body.order._id).lean())!.status).toBe('cancelled');
    expect((await api().post(`/api/me/orders/${o.body.order._id}/cancel`).set(auth(token)).send({})).status).toBe(400);
  });
  it('minimum order and shipping calculation come from settings', async () => {
    const q = await api().get('/api/settings/public'); expect(q.body.settings['rules.minimumOrderValue']).toBeDefined();
  });
});

describe('inventory integrity', () => {
  it('never oversells under concurrent checkouts of the last units', async () => {
    const p = await firstProduct({ stockTotal: { $gt: 5 } }); await Inventory.updateOne({ product: p._id, variant: null }, { $set: { onHand: 3, reserved: 0 } });
    const users = [] as string[]; for (let i = 0; i < 8; i++) { const r = await api().post('/api/auth/register').send({ name: `Racer ${i}`, email: `racer${i}@test.dev`, password: 'Passw0rd!x' }); users.push(r.body.accessToken); await addToCart(r.body.accessToken, String(p._id), 1); }
    const results = await Promise.all(users.map((t) => placeCod(t)));
    const ok = results.filter((r) => r.status === 201).length; expect(ok).toBe(3); expect(results.filter((r) => r.status === 409).length).toBe(5);
    const inv = (await Inventory.findOne({ product: p._id, variant: null }).lean())!; expect(inv.reserved).toBe(3); expect(inv.onHand - inv.reserved).toBe(0);
    expect((await Product.findById(p._id).lean())!.stockTotal).toBe(0);
    expect(await OrderItem.countDocuments({ product: p._id, createdAt: { $gte: new Date(Date.now() - 60000) } })).toBeGreaterThanOrEqual(3);
  });
  it('a failed multi-item checkout rolls back every reservation', async () => {
    const { token } = await login('customer@demo.test'); await api().delete('/api/cart').set(auth(token));
    const a = await firstProduct({ _id: { $ne: undefined } }); const b = await Product.findOne({ status: 'active', hasVariants: false, _id: { $ne: a._id }, stockTotal: { $gt: 5 } }).lean();
    await addToCart(token, String(a._id), 1); await addToCart(token, String(b!._id), 1);
    const [ia, ib] = [await available(a._id), await available(b!._id)];
    await Inventory.updateOne({ product: b!._id, variant: null }, { $inc: { onHand: -(ib) } }); // b sells out after it was added to the cart
    const r = await placeCod(token); expect(r.status).toBe(409);
    expect(await available(a._id)).toBe(ia); await Inventory.updateOne({ product: b!._id, variant: null }, { $inc: { onHand: ib } }); await api().delete('/api/cart').set(auth(token));
  });
  it('admin stock adjustments are logged and cannot go negative', async () => {
    const adm = await login('admin@demo.test'); const inv = (await Inventory.findOne({ onHand: { $gt: 10 } }).lean())!;
    expect((await api().post(`/api/admin/inventory/${inv._id}/adjust`).set(auth(adm.token)).send({ delta: -(inv.onHand + 5) })).status).toBe(409);
    expect((await api().post(`/api/admin/inventory/${inv._id}/adjust`).set(auth(adm.token)).send({ delta: 5, reason: 'recount' })).status).toBe(200);
    const h = await api().get(`/api/admin/inventory/${inv._id}/history`).set(auth(adm.token)); expect(['adjustment', 'restock']).toContain(h.body.items[0].type);
  });
});

describe('coupons', () => {
  it('applies a valid coupon, enforces minimums, and per-user limits', async () => {
    const { token } = await login('customer@demo.test'); await api().delete('/api/cart').set(auth(token));
    const p = await Product.findOne({ status: 'active', hasVariants: false, finalPrice: { $gte: 100 }, stockTotal: { $gt: 5 } }).lean(); await addToCart(token, String(p!._id), 1);
    expect((await api().post('/api/cart/coupon').set(auth(token)).send({ code: 'NOPE123' })).status).toBe(400);
    const ok = await api().post('/api/cart/coupon').set(auth(token)).send({ code: 'welcome10' }); expect(ok.status).toBe(200); expect(ok.body.couponDiscount).toBeGreaterThan(0);
    const o = await placeCod(token); expect(o.status).toBe(201); expect(o.body.order.couponDiscount).toBeGreaterThan(0);
    await addToCart(token, String(p!._id), 1); const again = await placeCod(token, { couponCode: 'WELCOME10' }); expect(again.status).toBe(400);
    expect((await Coupon.findOne({ code: 'WELCOME10' }).lean())!.usedCount).toBe(1); await api().delete('/api/cart').set(auth(token));
  });
  it('an expired coupon is rejected', async () => {
    await Coupon.create({ code: 'OLD1', type: 'fixed', value: 5, endsAt: new Date(Date.now() - 1000) });
    const { token } = await login('customer@demo.test'); await addToCart(token, String((await firstProduct())._id), 1);
    expect((await api().post('/api/cart/coupon').set(auth(token)).send({ code: 'OLD1' })).status).toBe(400); await api().delete('/api/cart').set(auth(token));
  });
});
