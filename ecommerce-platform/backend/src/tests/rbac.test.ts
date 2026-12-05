import { describe, it, expect } from 'vitest';
import { api, auth, login, useDb, seeded } from './helpers.js';
import { Product } from '../models/index.js';
useDb();

describe('role-based access control', () => {
  const cases: [string, string, string, number][] = [
    ['customer', 'get', '/api/admin/dashboard', 403], ['customer', 'get', '/api/seller/dashboard', 403], ['customer', 'get', '/api/delivery/dashboard', 403],
    ['seller', 'get', '/api/admin/users', 403], ['seller', 'get', '/api/delivery/shipments', 403], ['seller', 'get', '/api/me/dashboard', 200],
    ['delivery', 'get', '/api/admin/orders', 403], ['delivery', 'get', '/api/seller/products', 403], ['delivery', 'get', '/api/delivery/dashboard', 200],
    ['support', 'get', '/api/admin/users', 403], ['support', 'get', '/api/admin/settings', 403], ['support', 'get', '/api/admin/dashboard', 403], ['support', 'get', '/api/admin/tickets', 200], ['support', 'get', '/api/admin/orders', 200],
    ['admin', 'get', '/api/admin/dashboard', 200], ['admin', 'get', '/api/admin/users', 200], ['admin', 'get', '/api/admin/audit-logs', 200],
  ];
  const emails: Record<string, string> = { customer: 'customer@demo.test', seller: 'seller@demo.test', delivery: 'delivery@demo.test', support: 'support@demo.test', admin: 'admin@demo.test' };
  for (const [role, m, path, status] of cases) it(`${role} ${m.toUpperCase()} ${path} -> ${status}`, async () => {
    const { token } = await login(emails[role]); expect((await (api() as any)[m](path).set(auth(token))).status).toBe(status);
  });
  it('anonymous users are rejected from every protected area', async () => {
    for (const p of ['/api/admin/dashboard', '/api/seller/dashboard', '/api/delivery/dashboard', '/api/me/orders', '/api/me/addresses']) expect((await api().get(p)).status).toBe(401);
  });
  it('a seller cannot edit or read another seller\'s product', async () => {
    const other = await Product.findOne({ seller: seeded.tech._id, status: 'active' }).lean(); const { token } = await login('seller@demo.test');
    expect((await api().put(`/api/seller/products/${other!._id}`).set(auth(token)).send({ title: 'Hijacked' })).status).toBe(403);
    expect((await api().delete(`/api/seller/products/${other!._id}`).set(auth(token))).status).toBe(403);
    expect((await api().get(`/api/seller/products/${other!._id}`).set(auth(token))).status).toBe(403);
    expect((await Product.findById(other!._id).lean())!.title).not.toBe('Hijacked');
  });
  it('a seller cannot self-approve products', async () => {
    const { token } = await login('seller@demo.test'); const cat = seeded.cat.Rings;
    const r = await api().post('/api/seller/products').set(auth(token)).send({ title: 'Sneaky Ring', sku: 'SNEAKY-1', category: String(cat._id), price: 10, stock: 5, status: 'active' });
    expect(r.status).toBe(201); expect(r.body.product.status).toBe('pending_approval');
    const pub = await api().get('/api/products?q=Sneaky'); expect(pub.body.items.find((p: any) => p.sku === 'SNEAKY-1')).toBeUndefined();
  });
  it('admin approval publishes a pending product; support cannot approve', async () => {
    const pend = (await Product.findOne({ status: 'pending_approval' }).lean())!;
    const sup = await login('support@demo.test'); expect((await api().post(`/api/admin/products/${pend._id}/moderate`).set(auth(sup.token)).send({ decision: 'approve' })).status).toBe(403);
    const adm = await login('admin@demo.test'); expect((await api().post(`/api/admin/products/${pend._id}/moderate`).set(auth(adm.token)).send({ decision: 'reject' })).status).toBe(400); // reason required
    expect((await api().post(`/api/admin/products/${pend._id}/moderate`).set(auth(adm.token)).send({ decision: 'approve' })).status).toBe(200);
    expect((await Product.findById(pend._id).lean())!.status).toMatch(/active|out_of_stock/);
  });
  it('cost price is hidden from customers and support', async () => {
    const list = await api().get('/api/products?limit=5'); expect(JSON.stringify(list.body)).not.toContain('costPrice');
    const sup = await login('support@demo.test'); const p = await Product.findOne({ status: 'active' }).lean();
    const r = await api().get(`/api/admin/products/${p!._id}`).set(auth(sup.token)); expect(r.status).toBe(403);
  });
  it('admin cannot demote or suspend themselves', async () => {
    const adm = await login('admin@demo.test'); const r = await api().patch(`/api/admin/users/${adm.user.id}`).set(auth(adm.token)).send({ status: 'suspended' }); expect(r.status).toBe(400);
  });
  it('rejects NoSQL operator injection in login and filters', async () => {
    const r = await api().post('/api/auth/login').send({ email: { $ne: null }, password: { $ne: null } }); expect(r.status).toBe(400);
    const s = await api().get('/api/products').query({ 'category[$ne]': 'x', 'q[$gt]': '' }); expect(s.status).toBeLessThan(500);
  });
});
