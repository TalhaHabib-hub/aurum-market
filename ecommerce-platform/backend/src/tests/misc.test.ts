import { describe, it, expect } from 'vitest';
import { api, auth, login, useDb, seeded } from './helpers.js';
import { ORDER_TRANSITIONS } from '../models/constants.js';
import { rollupStatus } from '../services/order.service.js';
import { effectivePrice } from '../services/pricing.service.js';
import { parseCsv, toCsv } from '../services/product.service.js';
import { verifySignature, signPayload } from '../providers/payment.js';
import { stripTags, sanitize } from '../utils/helpers.js';
import { SupportTicket, Product } from '../models/index.js';
useDb();

describe('unit: business rules', () => {
  it('order state machine has no way out of terminal states', () => { expect(ORDER_TRANSITIONS.cancelled).toEqual([]); expect(ORDER_TRANSITIONS.refunded).toEqual([]); expect(ORDER_TRANSITIONS.pending).not.toContain('delivered'); });
  it('rollup status follows the least-advanced active sub-order', () => { expect(rollupStatus(['delivered', 'shipped'])).toBe('shipped'); expect(rollupStatus(['cancelled', 'cancelled'])).toBe('cancelled'); expect(rollupStatus(['delivered', 'cancelled'])).toBe('delivered'); });
  it('promotion applies the best matching percentage and never exceeds the sale price', () => {
    const promo = [{ discountPercent: 20, categories: ['c1'] }, { discountPercent: 10, categories: ['c1'] }];
    expect(effectivePrice(100, null, promo, { id: 'p', category: 'c1' })).toBe(80); expect(effectivePrice(100, 70, promo, { id: 'p', category: 'c1' })).toBe(70); expect(effectivePrice(100, null, promo, { id: 'p', category: 'zz' })).toBe(100);
  });
  it('CSV round-trips and neutralises spreadsheet formula injection', () => {
    expect(parseCsv('a,b\n"x,1",2')).toEqual([['a', 'b'], ['x,1', '2']]); expect(toCsv([['=cmd|calc', 'ok']])).toContain("'=cmd"); });
  it('webhook signature check is constant-time and fails closed', () => {
    const raw = Buffer.from('{"a":1}'); expect(verifySignature(raw, signPayload(raw))).toBe(true); expect(verifySignature(raw, 'abcd')).toBe(false); expect(verifySignature(raw, undefined)).toBe(false); expect(verifySignature(raw, 'zz')).toBe(false); });
  it('sanitizers strip HTML and operator keys', () => { expect(stripTags('<script>alert(1)</script>hi')).not.toContain('<'); expect(sanitize({ a: { $ne: 1 }, 'b.c': 2, ok: 3 })).toEqual({ a: {}, ok: 3 }); });
});
describe('catalog API', () => {
  it('searches, filters, sorts and paginates', async () => {
    const q = await api().get('/api/products').query({ q: 'ring', sort: 'price_asc', limit: 5 }); expect(q.status).toBe(200); expect(q.body.items.length).toBeGreaterThan(0); expect(q.body.meta.limit).toBe(5);
    const prices = q.body.items.map((p: any) => p.finalPrice); expect([...prices].sort((a, b) => a - b)).toEqual(prices);
    const c = await api().get('/api/products').query({ category: 'jewellery', minPrice: 300, maxPrice: 700 }); expect(c.body.items.every((p: any) => p.finalPrice >= 300 && p.finalPrice <= 700)).toBe(true); expect(c.body.items.length).toBeGreaterThan(0);
    expect((await api().get('/api/products').query({ onSale: 'true' })).body.items.every((p: any) => p.onSale)).toBe(true);
  });
  it('hides drafts, pending and rejected products from the storefront', async () => {
    const all = await api().get('/api/products?limit=60'); expect(all.body.items.every((p: any) => ['active', 'out_of_stock'].includes(p.status))).toBe(true);
    const draft = await Product.findOne({ status: 'draft' }).lean(); expect((await api().get(`/api/products/${draft!.slug}`)).status).toBe(404);
  });
  it('serves home, categories tree, suggestions, related and compare', async () => {
    const h = await api().get('/api/home'); for (const k of ['banners', 'categories', 'brands', 'trending', 'bestSellers', 'newArrivals', 'offers', 'recommended']) expect(h.body[k]).toBeDefined(); expect(h.body.trending.length).toBeGreaterThan(0);
    const t = await api().get('/api/categories'); expect(t.body.categories.find((c: any) => c.slug === 'jewellery').children.length).toBeGreaterThan(0);
    expect((await api().get('/api/products/suggest?q=diam')).body.products.length).toBeGreaterThan(0);
    const p = (await api().get('/api/products?limit=3')).body.items; expect((await api().get(`/api/products/${p[0]._id}/related`)).status).toBe(200);
    expect((await api().get(`/api/products/compare?ids=${p.map((x: any) => x._id).join(',')}`)).body.products).toHaveLength(3);
  });
  it('seller store page exposes only approved sellers', async () => {
    const r = await api().get('/api/stores/gold-house'); expect(r.status).toBe(200); expect(r.body.stats.products).toBeGreaterThan(0); expect((await api().get('/api/stores/nope')).status).toBe(404);
  });
  it('newsletter validates email and is idempotent', async () => { expect((await api().post('/api/newsletter').send({ email: 'bad' })).status).toBe(400); expect((await api().post('/api/newsletter').send({ email: 'a@b.co' })).status).toBe(201); expect((await api().post('/api/newsletter').send({ email: 'a@b.co' })).status).toBe(201); });
});
describe('support tickets', () => {
  it('customer opens a ticket, support replies (with internal note hidden), customer sees reply', async () => {
    const c = await login('customer@demo.test'); const s = await login('support@demo.test');
    const t = await api().post('/api/me/tickets').set(auth(c.token)).send({ subject: 'Where is my order?', category: 'order', message: 'Please help' }); expect(t.status).toBe(201); const id = t.body.ticket._id;
    expect((await api().post(`/api/admin/tickets/${id}/messages`).set(auth(s.token)).send({ body: 'Customer seems upset', internal: true })).status).toBe(201);
    expect((await api().post(`/api/admin/tickets/${id}/messages`).set(auth(s.token)).send({ body: 'We are checking.' })).status).toBe(201);
    const view = await api().get(`/api/me/tickets/${id}`).set(auth(c.token)); expect(view.body.ticket.messages.map((m: any) => m.body)).toEqual(['Please help', 'We are checking.']);
    expect((await api().patch(`/api/admin/tickets/${id}`).set(auth(s.token)).send({ status: 'resolved', resolution: 'Shipped' })).status).toBe(200);
    expect((await SupportTicket.findById(id).lean())!.resolvedAt).toBeTruthy();
    const other = await api().post('/api/auth/register').send({ name: 'Nosy Person', email: 'nosy@test.dev', password: 'Passw0rd!x' }); expect((await api().get(`/api/me/tickets/${id}`).set(auth(other.body.accessToken))).status).toBe(404);
  });
});
describe('uploads & security headers', () => {
  const png = Buffer.from('89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d49444154789c6360000002000001e221bc330000000049454e44ae426082', 'hex');
  it('accepts real images and rejects disguised files', async () => {
    const c = await login('customer@demo.test');
    const ok = await api().post('/api/uploads').set(auth(c.token)).attach('files', png, 'x.png'); expect(ok.status).toBe(201); expect(ok.body.files[0].url).toMatch(/^\/uploads\/reviews\/[a-f0-9]+\.png$/);
    expect((await api().get(ok.body.files[0].url)).status).toBe(200);
    expect((await api().post('/api/uploads').set(auth(c.token)).attach('files', Buffer.from('<?php system($_GET[0]); ?>'), { filename: 'shell.png', contentType: 'image/png' })).status).toBe(400);
    expect((await api().post('/api/uploads').attach('files', png, 'x.png')).status).toBe(401);
  });
  it('sets security headers and hides the framework', async () => { const r = await api().get('/api/health'); expect(r.headers['x-powered-by']).toBeUndefined(); expect(r.headers['x-content-type-options']).toBe('nosniff'); expect(r.headers['x-frame-options']).toBeTruthy(); });
  it('serves OpenAPI docs', async () => { const r = await api().get('/api/openapi.json'); expect(Object.keys(r.body.paths).length).toBeGreaterThan(100); });
  it('admin settings are validated and audited', async () => {
    const a = await login('admin@demo.test'); expect((await api().put('/api/admin/settings').set(auth(a.token)).send({ 'bogus_key': 1 })).status).toBe(400);
    expect((await api().put('/api/admin/settings').set(auth(a.token)).send({ 'rules.minimumOrderValue': 10 })).status).toBe(200);
    expect((await api().get('/api/admin/audit-logs?action=settings').set(auth(a.token))).body.items.length).toBeGreaterThan(0);
    await api().put('/api/admin/settings').set(auth(a.token)).send({ 'rules.minimumOrderValue': 0 });
  });
  void seeded;
});
