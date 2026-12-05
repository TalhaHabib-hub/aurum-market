import { PlatformSetting } from '../models/index.js';
import { env } from '../config/env.js';

/** Runtime business settings: admin-editable via PlatformSetting, falling back to env defaults. */
export const SETTING_DEFAULTS: Record<string, { value: unknown; group: string; description: string; isPublic?: boolean }> = {
  'store.name': { value: env.store.name, group: 'store', description: 'Store name', isPublic: true },
  'store.logo': { value: env.store.logo, group: 'store', description: 'Logo URL', isPublic: true },
  'store.description': { value: env.store.description, group: 'store', description: 'Tagline', isPublic: true },
  'store.address': { value: env.store.address, group: 'store', description: 'Address', isPublic: true },
  'store.email': { value: env.store.email, group: 'store', description: 'Contact email', isPublic: true },
  'store.phone': { value: env.store.phone, group: 'store', description: 'Contact phone', isPublic: true },
  'store.currency': { value: env.store.currency, group: 'store', description: 'ISO currency code', isPublic: true },
  'store.country': { value: env.store.country, group: 'store', description: 'Country code', isPublic: true },
  'store.timezone': { value: env.store.timezone, group: 'store', description: 'IANA timezone', isPublic: true },
  'announcement': { value: '', group: 'store', description: 'Top announcement bar text', isPublic: true },
  'rules.commissionRate': { value: env.rules.commissionRate, group: 'rules', description: 'Default seller commission %' },
  'rules.minimumOrderValue': { value: env.rules.minimumOrderValue, group: 'rules', description: 'Minimum order value (0 = none)', isPublic: true },
  'rules.freeShippingThreshold': { value: env.rules.freeShippingThreshold, group: 'rules', description: 'Free shipping above this subtotal (0 = disabled)', isPublic: true },
  'rules.returnWindowDays': { value: env.rules.returnWindowDays, group: 'rules', description: 'Days after delivery a return may be requested', isPublic: true },
  'rules.returnPolicy': { value: env.rules.returnPolicyText, group: 'rules', description: 'Return policy text', isPublic: true },
  'rules.refundPolicy': { value: env.rules.refundPolicyText, group: 'rules', description: 'Refund policy text', isPublic: true },
  'rules.reservationMinutes': { value: env.rules.reservationMinutes, group: 'rules', description: 'Minutes unpaid online orders hold stock' },
  'rules.minimumPayout': { value: env.rules.minPayout, group: 'rules', description: 'Minimum payout amount' },
  'payments.codEnabled': { value: true, group: 'payments', description: 'Cash on delivery enabled', isPublic: true },
  'payments.bankTransferEnabled': { value: true, group: 'payments', description: 'Bank transfer enabled', isPublic: true },
  'payments.gatewayEnabled': { value: Boolean(env.payment.gateway), group: 'payments', description: 'Online gateway enabled', isPublic: true },
  'payments.walletEnabled': { value: false, group: 'payments', description: 'Wallet enabled (needs compliance review)', isPublic: true },
  'payments.bankDetails': { value: env.payment.bankDetails, group: 'payments', description: 'Bank account shown to customers choosing bank transfer', isPublic: true },
};
let cache: { at: number; map: Map<string, unknown> } | null = null;
const TTL = 15_000;
async function load() {
  if (cache && Date.now() - cache.at < TTL) return cache.map;
  const rows = await PlatformSetting.find().lean();
  const map = new Map<string, unknown>();
  for (const r of rows) map.set(r.key, r.value);
  cache = { at: Date.now(), map };
  return map;
}
export const clearSettingsCache = () => { cache = null; };
export async function getSetting<T = unknown>(key: string): Promise<T> {
  const map = await load();
  if (map.has(key)) return map.get(key) as T;
  return SETTING_DEFAULTS[key]?.value as T;
}
export const getNumber = async (key: string) => Number(await getSetting(key)) || 0;
export async function setSetting(key: string, value: unknown) {
  const def = SETTING_DEFAULTS[key];
  await PlatformSetting.findOneAndUpdate({ key }, { $set: { value }, $setOnInsert: { group: def?.group ?? 'custom', description: def?.description, isPublic: def?.isPublic ?? false } }, { upsert: true });
  clearSettingsCache();
}
export async function allSettings(publicOnly = false) {
  const map = await load();
  const out: Record<string, unknown> = {};
  for (const [k, d] of Object.entries(SETTING_DEFAULTS)) if (!publicOnly || d.isPublic) out[k] = map.has(k) ? map.get(k) : d.value;
  return out;
}
