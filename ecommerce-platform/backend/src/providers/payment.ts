import crypto from 'node:crypto';
import { env } from '../config/env.js';
import { AppError } from '../utils/errors.js';

/** Payment gateway abstraction. Add a provider by implementing PaymentProvider and registering it below.
 *  PAYMENT_GATEWAY=mock enables the bundled sandbox provider; real gateways (Stripe, PayFast, JazzCash...) are NOT bundled. */
export interface PaymentProvider {
  name: string;
  initiate(p: { reference: string; amount: number; currency: string; returnUrl: string; customerEmail?: string }): Promise<{ providerRef?: string; checkoutUrl: string }>;
  refund(p: { providerRef?: string; reference: string; amount: number; currency: string }): Promise<{ refundRef: string }>;
}
export type WebhookEvent = { eventId: string; type: 'payment.succeeded' | 'payment.failed'; reference: string; providerRef?: string; amount: number; currency?: string };

const mock: PaymentProvider = {
  name: 'mock',
  async initiate(p) { return { providerRef: `mock_${crypto.randomBytes(6).toString('hex')}`, checkoutUrl: `${env.clientUrl}/pay/mock?ref=${encodeURIComponent(p.reference)}&amount=${p.amount}` }; },
  async refund(p) { return { refundRef: `mock_refund_${crypto.randomBytes(5).toString('hex')}` }; },
};
const registry: Record<string, PaymentProvider> = { mock };
export function getProvider(): PaymentProvider {
  const name = env.payment.gateway.toLowerCase();
  if (!name) throw new AppError(503, 'Online payments are not configured yet (set PAYMENT_GATEWAY and keys)', 'gateway_unconfigured');
  const p = registry[name];
  if (!p) throw new AppError(501, `Payment gateway "${name}" has no provider implementation. See docs/PAYMENTS.md to add one.`, 'gateway_not_implemented');
  return p;
}
export const gatewayConfigured = () => Boolean(env.payment.gateway && registry[env.payment.gateway.toLowerCase()]);

export const signPayload = (raw: Buffer | string, secret = env.payment.webhookSecret) => crypto.createHmac('sha256', secret).update(raw).digest('hex');
/** Constant-time signature check. Fails closed when WEBHOOK_SECRET is blank. */
export function verifySignature(raw: Buffer, signature: string | undefined) {
  if (!env.payment.webhookSecret || !signature) return false;
  const a = Buffer.from(signPayload(raw), 'hex'); let b: Buffer;
  try { b = Buffer.from(signature, 'hex'); } catch { return false; }
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}
