import { Types } from 'mongoose';
import { Product, ProductVariant, Inventory, Promotion, Coupon, ShippingMethod, DeliveryZone, TaxRule, Seller } from '../models/index.js';
import { badRequest } from '../utils/errors.js';
import { round2 } from '../utils/helpers.js';
import { getNumber, getSetting } from './settings.service.js';
import { env } from '../config/env.js';

export type CartInput = { productId: string; variantId?: string | null; quantity: number };
export type AddressInput = { country?: string; state?: string; city?: string; postalCode?: string } | null | undefined;
export type PriceOptions = { userId?: string; couponCode?: string; address?: AddressInput; shippingMethodId?: string };
export type PricedLine = {
  productId: string; variantId: string | null; inventoryId: string | null; sellerId: string | null; title: string; slug: string; sku: string; image?: string;
  options?: Record<string, string>; categoryId: string; listPrice: number; unitPrice: number; quantity: number; weight: number; freeShipping: boolean;
  promotionDiscount: number; couponDiscount: number; tax: number; lineSubtotal: number; lineTotal: number; available: number; costPrice?: number; issue?: string;
};

export async function activePromotions(now = new Date()) {
  return Promotion.find({ isActive: true, $and: [{ $or: [{ startsAt: null }, { startsAt: { $lte: now } }] }, { $or: [{ endsAt: null }, { endsAt: { $gte: now } }] }] }).lean();
}
export function effectivePrice(listPrice: number, salePrice: number | null | undefined, promos: any[], p: { id: string; category: string; brand?: string | null }) {
  let unit = salePrice != null && salePrice < listPrice ? salePrice : listPrice;
  let best = 0;
  for (const pr of promos) {
    const match = (pr.products?.some((x: any) => String(x) === p.id)) || (pr.categories?.some((x: any) => String(x) === p.category)) || (p.brand && pr.brands?.some((x: any) => String(x) === p.brand));
    if (match && pr.discountPercent > best) best = pr.discountPercent;
  }
  if (best) unit = Math.min(unit, round2(listPrice * (1 - best / 100)));
  return round2(unit);
}

/** The single source of truth for prices. The server never trusts any client-submitted amount. */
export async function priceCart(items: CartInput[], opt: PriceOptions = {}) {
  const issues: string[] = [];
  const productIds = [...new Set(items.map((i) => i.productId))];
  const [products, variants, invs, promos] = await Promise.all([
    Product.find({ _id: { $in: productIds } }).select('+costPrice').lean(),
    ProductVariant.find({ product: { $in: productIds } }).select('+costPrice').lean(),
    Inventory.find({ product: { $in: productIds } }).lean(),
    activePromotions(),
  ]);
  const sellerIds = [...new Set(products.map((p) => String(p.seller ?? '')).filter(Boolean))];
  const approved = new Set((await Seller.find({ _id: { $in: sellerIds }, status: 'approved' }).select('_id').lean()).map((s) => String(s._id)));
  const lines: PricedLine[] = [];
  for (const it of items) {
    const p = products.find((x) => String(x._id) === it.productId);
    if (!p) { issues.push('An item is no longer available'); continue; }
    const v = it.variantId ? variants.find((x) => String(x._id) === it.variantId && String(x.product) === it.productId) : undefined;
    const sellable = ['active'].includes(p.status) && (!p.seller || approved.has(String(p.seller)));
    if (it.variantId && !v) { issues.push(`${p.title}: selected option no longer exists`); continue; }
    if (p.hasVariants && !v) { issues.push(`${p.title}: choose an option`); continue; }
    const inv = invs.find((x) => String(x.product) === it.productId && String(x.variant ?? '') === String(v?._id ?? ''));
    const available = inv ? Math.max(0, inv.onHand - inv.reserved) : 0;
    const list = v?.price ?? p.price;
    const sale = v ? (v.salePrice ?? p.salePrice) : p.salePrice;
    const unit = effectivePrice(list, sale, promos, { id: it.productId, category: String(p.category), brand: p.brand ? String(p.brand) : null });
    const line: PricedLine = {
      productId: it.productId, variantId: v ? String(v._id) : null, inventoryId: inv ? String(inv._id) : null, sellerId: p.seller ? String(p.seller) : null,
      title: p.title, slug: p.slug, sku: v?.sku ?? p.sku, image: v?.image ?? p.images?.[0]?.url ?? undefined, options: v?.options ? Object.fromEntries(Object.entries(v.options as any)) as Record<string, string> : undefined,
      categoryId: String(p.category), listPrice: list, unitPrice: unit, quantity: it.quantity, weight: (v?.weight ?? p.weight ?? 0), freeShipping: !!p.shipping?.freeShipping,
      promotionDiscount: round2((list - unit) * it.quantity), couponDiscount: 0, tax: 0, lineSubtotal: round2(unit * it.quantity), lineTotal: 0, available, costPrice: v?.costPrice ?? p.costPrice ?? undefined,
    };
    if (!sellable) line.issue = 'No longer available';
    else if (available < it.quantity) line.issue = available === 0 ? 'Out of stock' : `Only ${available} left`;
    if (line.issue) issues.push(`${p.title}: ${line.issue}`);
    lines.push(line);
  }
  const subtotal = round2(lines.reduce((s, l) => s + l.lineSubtotal, 0));

  // ----- coupon
  let coupon: { code: string; valid: boolean; message?: string; type?: string; discount: number; freeShipping: boolean } | null = null;
  if (opt.couponCode) {
    coupon = { code: opt.couponCode.toUpperCase(), valid: false, discount: 0, freeShipping: false };
    const c = await Coupon.findOne({ code: coupon.code, isActive: true }).lean();
    const now = new Date();
    const fail = (m: string) => { coupon!.message = m; };
    if (!c) fail('Coupon not found');
    else if (c.startsAt && c.startsAt > now) fail('Coupon is not active yet');
    else if (c.endsAt && c.endsAt < now) fail('Coupon has expired');
    else if (c.usageLimit && c.usedCount >= c.usageLimit) fail('Coupon usage limit reached');
    else {
      const used = opt.userId ? c.usedBy?.find((u) => String(u.user) === opt.userId)?.count ?? 0 : 0;
      const ap = c.appliesTo ?? {} as any;
      const restricted = (ap.sellers?.length || ap.categories?.length || ap.products?.length);
      const eligible = lines.filter((l) => !restricted || ap.products?.some((x: any) => String(x) === l.productId) || ap.categories?.some((x: any) => String(x) === l.categoryId) || ap.sellers?.some((x: any) => String(x) === l.sellerId));
      const eligibleSubtotal = round2(eligible.reduce((s, l) => s + l.lineSubtotal, 0));
      if (c.perUserLimit && used >= c.perUserLimit) fail('You have already used this coupon');
      else if (!eligible.length) fail('Coupon does not apply to the items in your cart');
      else if (eligibleSubtotal < (c.minOrderValue ?? 0)) fail(`Spend at least ${c.minOrderValue} on eligible items to use this coupon`);
      else {
        coupon.valid = true; coupon.type = c.type;
        let d = 0;
        if (c.type === 'percent') d = eligibleSubtotal * (c.value / 100); else if (c.type === 'fixed') d = c.value; else coupon.freeShipping = true;
        if (c.maxDiscount && d > c.maxDiscount) d = c.maxDiscount;
        d = Math.min(round2(d), eligibleSubtotal);
        coupon.discount = d;
        // distribute across eligible lines proportionally; the last line absorbs rounding
        let left = d;
        eligible.forEach((l, i) => { const share = i === eligible.length - 1 ? left : round2(d * (l.lineSubtotal / (eligibleSubtotal || 1))); l.couponDiscount = Math.min(share, l.lineSubtotal); left = round2(left - l.couponDiscount); });
      }
    }
  }
  const couponDiscount = coupon?.valid ? coupon.discount : 0;

  // ----- shipping (per seller group)
  const groups = new Map<string, PricedLine[]>();
  for (const l of lines) { const k = l.sellerId ?? 'platform'; groups.set(k, [...(groups.get(k) ?? []), l]); }
  let shippingMethod: any = null; let shippingFee = 0; const groupFees = new Map<string, number>();
  if (opt.shippingMethodId) {
    shippingMethod = await ShippingMethod.findOne({ _id: opt.shippingMethodId, isActive: true }).lean();
    if (!shippingMethod) throw badRequest('Selected shipping method is not available');
    if (shippingMethod.zones?.length && opt.address) {
      const zones = await DeliveryZone.find({ _id: { $in: shippingMethod.zones }, isActive: true }).lean();
      const a = opt.address; const ok = zones.some((z) => (!z.countries?.length || z.countries.includes(a.country ?? '')) && (!z.states?.length || z.states.includes(a.state ?? '')) && (!z.cities?.length || z.cities.some((c) => c.toLowerCase() === (a.city ?? '').toLowerCase())) && (!z.postalPrefixes?.length || z.postalPrefixes.some((pp) => (a.postalCode ?? '').startsWith(pp))));
      if (!ok) throw badRequest('This shipping method does not deliver to your address');
    }
    const threshold = await getNumber('rules.freeShippingThreshold');
    const free = coupon?.freeShipping || (threshold > 0 && subtotal - couponDiscount >= threshold) || (shippingMethod.freeOver > 0 && subtotal - couponDiscount >= shippingMethod.freeOver);
    for (const [k, ls] of groups) {
      const allFree = ls.every((l) => l.freeShipping);
      const w = ls.reduce((s, l) => s + l.weight * l.quantity, 0);
      const fee = free || allFree ? 0 : round2(shippingMethod.baseRate + shippingMethod.perKgRate * w);
      groupFees.set(k, fee); shippingFee += fee;
    }
    shippingFee = round2(shippingFee);
  }

  // ----- tax (configurable rules; none configured => 0)
  const rules = await TaxRule.find({ isActive: true }).sort({ priority: -1 }).lean();
  let tax = 0;
  const matches = (r: any, l?: PricedLine) => (!r.country || r.country === opt.address?.country) && (!r.state || r.state === opt.address?.state) && (!l || !r.categories?.length || r.categories.some((c: any) => String(c) === l.categoryId));
  for (const l of lines) {
    const r = rules.find((x) => matches(x, l));
    l.tax = r ? round2((l.lineSubtotal - l.couponDiscount) * r.rate / 100) : 0;
    l.lineTotal = round2(l.lineSubtotal - l.couponDiscount + l.tax); tax += l.tax;
  }
  const shipRule = rules.find((x) => x.appliesToShipping && matches(x));
  if (shipRule) tax += round2(shippingFee * shipRule.rate / 100);
  tax = round2(tax);
  const promotionSavings = round2(lines.reduce((s, l) => s + l.promotionDiscount, 0));
  const total = round2(subtotal - couponDiscount + shippingFee + tax);
  const currency = String(await getSetting('store.currency') || env.store.currency);
  return { currency, lines, subtotal, promotionSavings, couponDiscount, coupon, shippingFee, groupFees: Object.fromEntries(groupFees), shippingMethod, tax, total, issues, itemCount: lines.reduce((s, l) => s + l.quantity, 0) };
}
export type Priced = Awaited<ReturnType<typeof priceCart>>;
export async function listShippingOptions(address: AddressInput, subtotal = 0) {
  const methods = await ShippingMethod.find({ isActive: true }).populate('zones').lean();
  return methods.filter((m: any) => {
    if (!m.zones?.length || !address) return true;
    return m.zones.some((z: any) => z.isActive && (!z.countries?.length || z.countries.includes(address.country ?? '')) && (!z.states?.length || z.states.includes(address.state ?? '')) && (!z.cities?.length || z.cities.some((c: string) => c.toLowerCase() === (address.city ?? '').toLowerCase())));
  }).map((m: any) => ({ id: String(m._id), name: m.name, code: m.code, description: m.description, baseRate: m.baseRate, perKgRate: m.perKgRate, freeOver: m.freeOver, etaMinDays: m.etaMinDays, etaMaxDays: m.etaMaxDays, subtotal }));
}
export const toObjectIds = (a: string[]) => a.map((x) => new Types.ObjectId(x));
