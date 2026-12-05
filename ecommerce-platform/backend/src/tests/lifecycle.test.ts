import { describe, it, expect } from 'vitest';
import { api, auth, login, useDb, seeded, addToCart, placeCod, available } from './helpers.js';
import { Product, Order, SellerSubOrder, Shipment, Commission, Refund, Payout, Seller } from '../models/index.js';
useDb();

describe('order fulfilment, delivery, returns, refunds and payouts', () => {
  it('runs the whole lifecycle end-to-end', async () => {
    const cust = await login('customer@demo.test'); const seller = await login('seller@demo.test'); const adm = await login('admin@demo.test'); const rider = await login('delivery@demo.test');
    await api().delete('/api/cart').set(auth(cust.token));
    const p = (await Product.findOne({ seller: seeded.gold._id, status: 'active', hasVariants: false, stockTotal: { $gt: 5 } }).lean())!; const onHand0 = await available(p._id);
    await addToCart(cust.token, String(p._id), 2); const placed = await placeCod(cust.token); expect(placed.status).toBe(201); const orderId = placed.body.order._id;
    const sub = (await SellerSubOrder.findOne({ order: orderId }).lean())!;
    // seller sees it, cannot skip states
    expect((await api().get('/api/seller/orders').set(auth(seller.token))).body.items.some((s: any) => s._id === String(sub._id))).toBe(true);
    expect((await api().post(`/api/seller/orders/${sub._id}/status`).set(auth(seller.token)).send({ status: 'delivered' })).status).toBe(400);
    for (const s of ['processing', 'packed', 'shipped']) expect((await api().post(`/api/seller/orders/${sub._id}/status`).set(auth(seller.token)).send({ status: s })).status).toBe(200);
    expect(await available(p._id)).toBe(onHand0 - 2); // sold units are committed
    // other seller cannot touch it
    const other = await login('seller2@demo.test'); expect((await api().post(`/api/seller/orders/${sub._id}/status`).set(auth(other.token)).send({ status: 'delivered' })).status).toBe(403);
    // admin assigns a rider; rider delivers
    const sh = (await Shipment.findOne({ subOrder: sub._id }).lean())!; expect(sh.trackingNumber).toMatch(/^TRK/);
    expect((await api().post(`/api/delivery/shipments/${sh._id}/update`).set(auth(rider.token)).send({ status: 'picked_up' })).status).toBe(403); // not assigned yet
    expect((await api().post(`/api/admin/shipments/${sh._id}/assign`).set(auth(adm.token)).send({ staffId: rider.user.id })).status).toBe(200);
    expect((await api().post(`/api/delivery/shipments/${sh._id}/update`).set(auth(rider.token)).send({ status: 'delivered' })).status).toBe(400); // pickup first
    for (const s of ['picked_up', 'out_for_delivery']) expect((await api().post(`/api/delivery/shipments/${sh._id}/update`).set(auth(rider.token)).send({ status: s })).status).toBe(200);
    const track = await api().get(`/api/me/orders/${orderId}/track`).set(auth(cust.token)); expect(track.body.shipments[0].status).toBe('out_for_delivery');
    expect((await api().post(`/api/delivery/shipments/${sh._id}/update`).set(auth(rider.token)).send({ status: 'delivered', receivedBy: 'Customer' })).status).toBe(200);
    let o = (await Order.findById(orderId).lean())!; expect(o.status).toBe('delivered'); expect(o.paymentStatus).toBe('paid'); // COD collected
    expect((await Commission.findOne({ subOrder: sub._id }).lean())!.status).toBe('payable');
    await (await import('../models/index.js')).Review.deleteMany({ product: p._id, customer: cust.user.id });
    expect((await api().post(`/api/me/products/${p._id}/reviews`).set(auth(cust.token)).send({ rating: 5, title: 'Lovely', body: 'Great' })).status).toBeLessThan(300);
    // return -> approve -> receive -> refund
    const ret = await api().post(`/api/me/orders/${orderId}/return`).set(auth(cust.token)).send({ reason: 'Not as expected' }); expect(ret.status).toBe(201);
    expect((await api().post(`/api/me/orders/${orderId}/return`).set(auth(cust.token)).send({ reason: 'again' })).status).toBeGreaterThanOrEqual(400);
    const rid = ret.body.refund._id;
    expect((await api().post(`/api/admin/refunds/${rid}`).set(auth(adm.token)).send({ action: 'pay' })).status).toBe(400); // must be approved/received first
    for (const a of ['approve', 'receive', 'pay']) expect((await api().post(`/api/admin/refunds/${rid}`).set(auth(adm.token)).send({ action: a })).status).toBe(200);
    expect((await Refund.findById(rid).lean())!.status).toBe('refunded'); expect((await SellerSubOrder.findById(sub._id).lean())!.status).toBe('refunded');
    expect(await available(p._id)).toBe(onHand0); // returned units go back on the shelf
    expect((await Commission.findOne({ subOrder: sub._id }).lean())!.status).toBe('reversed');
    expect((await api().post(`/api/admin/refunds/${rid}`).set(auth(adm.token)).send({ action: 'pay' })).status).toBe(400); // cannot refund twice
  });
  it('seller payouts claim payable commissions atomically and respect the minimum', async () => {
    const cust = await login('customer@demo.test'); const seller = await login('seller@demo.test'); const adm = await login('admin@demo.test'); const rider = await login('delivery@demo.test');
    await api().delete('/api/cart').set(auth(cust.token));
    const p = (await Product.findOne({ seller: seeded.gold._id, status: 'active', hasVariants: false, finalPrice: { $gte: 400 }, stockTotal: { $gt: 5 } }).lean())!; await addToCart(cust.token, String(p._id), 1);
    const placed = await placeCod(cust.token); const sub = (await SellerSubOrder.findOne({ order: placed.body.order._id }).lean())!;
    for (const s of ['processing', 'packed', 'shipped']) await api().post(`/api/seller/orders/${sub._id}/status`).set(auth(seller.token)).send({ status: s });
    const sh = (await Shipment.findOne({ subOrder: sub._id }).lean())!; await api().post(`/api/admin/shipments/${sh._id}/assign`).set(auth(adm.token)).send({ staffId: rider.user.id });
    for (const s of ['picked_up', 'out_for_delivery', 'delivered']) await api().post(`/api/delivery/shipments/${sh._id}/update`).set(auth(rider.token)).send({ status: s });
    const e = await api().get('/api/seller/earnings').set(auth(seller.token)); expect(e.body.balance.payable).toBeGreaterThan(50);
    const [a, b] = await Promise.all([api().post('/api/seller/payouts').set(auth(seller.token)).send({}), api().post('/api/seller/payouts').set(auth(seller.token)).send({})]);
    expect([a.status, b.status].filter((s) => s === 201)).toHaveLength(1);
    const payout = (await Payout.findOne({ seller: seeded.gold._id }).lean())!; expect((await Commission.countDocuments({ payout: payout._id }))).toBeGreaterThan(0);
    expect((await api().post(`/api/admin/payouts/${payout._id}`).set(auth(adm.token)).send({ status: 'paid', reference: 'BANK-1' })).status).toBe(200);
    expect((await Commission.findOne({ payout: payout._id }).lean())!.status).toBe('paid');
    expect((await api().post(`/api/admin/payouts/${payout._id}`).set(auth(adm.token)).send({ status: 'paid' })).status).toBe(400);
    void Seller;
  });
  it('analytics dashboards return real numbers for each portal', async () => {
    const adm = await login('admin@demo.test'); const d = await api().get('/api/admin/dashboard').set(auth(adm.token)); expect(d.status).toBe(200); expect(d.body.kpis.totalOrders).toBeGreaterThan(0); expect(Array.isArray(d.body.revenueSeries)).toBe(true);
    const s = await login('seller@demo.test'); expect((await api().get('/api/seller/dashboard').set(auth(s.token))).body.kpis.orders).toBeGreaterThan(0);
    const c = await login('customer@demo.test'); expect((await api().get('/api/me/dashboard').set(auth(c.token))).body.orders).toBeGreaterThan(0);
    const r = await login('delivery@demo.test'); expect((await api().get('/api/delivery/dashboard').set(auth(r.token))).body.delivered).toBeGreaterThan(0);
  });
  it('exports reports and invoices', async () => {
    const adm = await login('admin@demo.test'); const csv = await api().get('/api/admin/reports/sales.csv').set(auth(adm.token)); expect(csv.status).toBe(200); expect(csv.text).toContain('Sub-order');
    const x = await api().get('/api/admin/reports/sales.xlsx').set(auth(adm.token)).buffer().parse((res, cb) => { const c: Buffer[] = []; res.on('data', (d) => c.push(d)); res.on('end', () => cb(null, Buffer.concat(c))); }); expect(x.status).toBe(200); expect((x.body as Buffer).subarray(0, 2).toString()).toBe('PK');
    const o = await Order.findOne().lean(); const pdf = await api().get(`/api/admin/orders/${o!._id}/invoice`).set(auth(adm.token)).buffer().parse((res, cb) => { const c: Buffer[] = []; res.on('data', (d) => c.push(d)); res.on('end', () => cb(null, Buffer.concat(c))); }); expect((pdf.body as Buffer).subarray(0, 4).toString()).toBe('%PDF');
  });
});
