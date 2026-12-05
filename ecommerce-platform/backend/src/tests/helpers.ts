import request from 'supertest';
import mongoose from 'mongoose';
import { beforeAll, afterAll } from 'vitest';
import { connectDb, disconnectDb } from '../config/db.js';
import { createApp } from '../app.js';
import { seedDatabase, DEMO_PASSWORD } from '../scripts/seedData.js';
import { Product, ShippingMethod, Inventory } from '../models/index.js';
import { env } from '../config/env.js';
import { signPayload } from '../providers/payment.js';

export const app = createApp();
export let seeded: Awaited<ReturnType<typeof seedDatabase>>;
export function useDb() {
  beforeAll(async () => { await connectDb(env.mongoUri); seeded = await seedDatabase({ reset: true }); });
  afterAll(async () => { await disconnectDb(); });
}
export const api = () => request(app);
export async function login(email: string, password = DEMO_PASSWORD) {
  const r = await api().post('/api/auth/login').send({ email, password });
  if (r.status !== 200) throw new Error(`login ${email} failed: ${r.status} ${JSON.stringify(r.body)}`);
  return { token: r.body.accessToken as string, user: r.body.user, cookies: r.headers['set-cookie'] as unknown as string[] };
}
export const auth = (t: string) => ({ Authorization: `Bearer ${t}` });
export async function firstProduct(filter: Record<string, unknown> = {}) { return (await Product.findOne({ status: 'active', hasVariants: false, stockTotal: { $gt: 5 }, ...filter }).lean())!; }
export const stdShipping = async () => String((await ShippingMethod.findOne({ code: 'STANDARD' }).lean())!._id);
export const addr = { fullName: 'Test Buyer', phone: '+923001112223', line1: '1 Test Street', city: 'Chitral', state: 'KPK', postalCode: '17200', country: 'PK' };
export const sign = (body: object) => { const raw = JSON.stringify(body); return { raw, sig: signPayload(raw) }; };
export async function available(productId: unknown) { const i = await Inventory.findOne({ product: productId, variant: null }).lean(); return i ? i.onHand - i.reserved : 0; }
export async function addToCart(token: string, productId: string, quantity = 1, variantId?: string) { return api().post('/api/cart/items').set(auth(token)).send({ productId, quantity, variantId }); }
export async function placeCod(token: string, extra: object = {}) { return api().post('/api/me/checkout').set(auth(token)).send({ address: addr, shippingMethodId: await stdShipping(), paymentMethod: 'cod', ...extra }); }
void mongoose;
