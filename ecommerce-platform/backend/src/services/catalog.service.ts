import { FilterQuery, Types } from 'mongoose';
import { Product, Category, Brand, SellerStore, Seller, SearchHistory, User, Review, Inventory } from '../models/index.js';
import { escapeRegex, isOid, pageMeta, pageParams } from '../utils/helpers.js';
import { activePromotions, effectivePrice } from './pricing.service.js';

export async function categoryDescendants(id: string) {
  const all = await Category.find({ isActive: true }).select('_id parent').lean();
  const out = new Set<string>([id]); let grew = true;
  while (grew) { grew = false; for (const c of all) if (c.parent && out.has(String(c.parent)) && !out.has(String(c._id))) { out.add(String(c._id)); grew = true; } }
  return [...out].map((x) => new Types.ObjectId(x));
}
async function visibleSellerFilter() {
  // products of non-approved sellers are hidden from the storefront
  const bad = await Seller.find({ status: { $ne: 'approved' } }).select('_id').lean();
  return bad.length ? { seller: { $nin: bad.map((b) => b._id) } } : {};
}
export type Query = Record<string, unknown>;
const list = (v: unknown) => (v === undefined || v === '' ? [] : Array.isArray(v) ? v.map(String) : String(v).split(','));
export async function searchProducts(q: Query, opts: { userId?: string; includeAllStatuses?: boolean; extra?: FilterQuery<any> } = {}) {
  const { page, limit, skip } = pageParams(q, 60);
  const f: FilterQuery<any> = { ...(opts.extra ?? {}) };
  if (!opts.includeAllStatuses) { f.status = { $in: ['active', 'out_of_stock'] }; Object.assign(f, await visibleSellerFilter()); }
  const term = typeof q.q === 'string' ? q.q.trim().slice(0, 100) : '';
  let useText = false;
  if (term) { f.$text = { $search: term }; useText = true; }
  const cats = list(q.category);
  if (cats.length) {
    const ids: Types.ObjectId[] = [];
    for (const c of cats) { const cat = isOid(c) ? await Category.findById(c).select('_id') : await Category.findOne({ slug: c }).select('_id'); if (cat) ids.push(...(await categoryDescendants(String(cat._id)))); }
    f.category = { $in: ids };
  }
  const brands = list(q.brand);
  if (brands.length) { const bs = await Brand.find({ $or: [{ slug: { $in: brands } }, { _id: { $in: brands.filter(isOid) } }] }).select('_id').lean(); f.brand = { $in: bs.map((b) => b._id) }; }
  if (q.store) { const st = await SellerStore.findOne({ slug: String(q.store) }).select('seller').lean(); f.seller = st?.seller ?? new Types.ObjectId(); }
  if (q.seller && isOid(q.seller)) f.seller = new Types.ObjectId(String(q.seller));
  const min = Number(q.minPrice), max = Number(q.maxPrice);
  if (!Number.isNaN(min) && q.minPrice !== undefined && q.minPrice !== '') f.finalPrice = { ...(f.finalPrice ?? {}), $gte: min };
  if (!Number.isNaN(max) && q.maxPrice !== undefined && q.maxPrice !== '') f.finalPrice = { ...(f.finalPrice ?? {}), $lte: max };
  if (q.minRating) f.ratingAvg = { $gte: Number(q.minRating) };
  if (q.inStock === 'true' || q.inStock === true) f.stockTotal = { $gt: 0 };
  if (q.onSale === 'true') f.$expr = { $lt: ['$finalPrice', '$price'] };
  const sorts: Record<string, any> = { price_asc: { finalPrice: 1 }, price_desc: { finalPrice: -1 }, popular: { soldCount: -1, viewCount: -1 }, newest: { createdAt: -1 }, rating: { ratingAvg: -1, ratingCount: -1 } };
  let sort = sorts[String(q.sort)] ?? (useText ? undefined : { createdAt: -1 });
  const cursor = Product.find(f, useText && !sort ? { score: { $meta: 'textScore' } } : undefined);
  if (useText && !sort) cursor.sort({ score: { $meta: 'textScore' } }); else cursor.sort(sort ?? { createdAt: -1 });
  const [rows, total] = await Promise.all([cursor.skip(skip).limit(limit).populate('category', 'name slug').populate('brand', 'name slug').populate({ path: 'store', select: 'name slug' }).lean(), Product.countDocuments(f)]);
  if (term && opts.userId) await recordSearch(opts.userId, term);
  return { items: await decorate(rows), meta: pageMeta(total, page, limit) };
}
export async function decorate(rows: any[]) {
  const promos = await activePromotions();
  return rows.map((p) => {
    const finalPrice = effectivePrice(p.price, p.salePrice, promos, { id: String(p._id), category: String(p.category?._id ?? p.category), brand: p.brand ? String(p.brand?._id ?? p.brand) : null });
    const { costPrice, ...rest } = p;
    return { ...rest, displayPrice: finalPrice, onSale: finalPrice < p.price, discountPercent: finalPrice < p.price ? Math.round((1 - finalPrice / p.price) * 100) : 0, inStock: (p.stockTotal ?? 0) > 0 };
  });
}
export async function suggest(term: string) {
  const t = term.trim().slice(0, 60); if (t.length < 2) return { products: [], categories: [], brands: [] };
  const rx = new RegExp('(^|\\s)' + escapeRegex(t), 'i');
  const vis = await visibleSellerFilter();
  const [products, categories, brands] = await Promise.all([
    Product.find({ status: 'active', title: rx, ...vis }).select('title slug images finalPrice').limit(6).lean(),
    Category.find({ isActive: true, name: rx }).select('name slug').limit(3).lean(),
    Brand.find({ isActive: true, name: rx }).select('name slug').limit(3).lean(),
  ]);
  return { products, categories, brands };
}
export async function recordSearch(userId: string, term: string) {
  const t = term.toLowerCase().slice(0, 80);
  await SearchHistory.updateOne({ user: userId, term: t }, { $inc: { count: 1 }, $set: { updatedAt: new Date() } }, { upsert: true });
}
export async function getProduct(idOrSlug: string, opts: { includeAll?: boolean } = {}) {
  const f: FilterQuery<any> = isOid(idOrSlug) ? { _id: idOrSlug } : { slug: idOrSlug };
  if (!opts.includeAll) f.status = { $in: ['active', 'out_of_stock'] };
  const p = await Product.findOne(f).populate('category', 'name slug parent').populate('brand', 'name slug logo').populate('store', 'name slug logo').lean();
  if (!p) return null;
  const [variants, invs] = await Promise.all([
    (await import('../models/index.js')).ProductVariant.find({ product: p._id, isActive: true }).lean(),
    Inventory.find({ product: p._id }).lean(),
  ]);
  const promos = await activePromotions();
  const dec = (await decorate([p]))[0];
  const vs = variants.map((v) => {
    const inv = invs.find((i) => String(i.variant ?? '') === String(v._id));
    const list = v.price ?? p.price; const sale = v.salePrice ?? p.salePrice;
    const price = effectivePrice(list, sale, promos, { id: String(p._id), category: String(p.category?._id), brand: p.brand ? String((p.brand as any)._id) : null });
    return { id: String(v._id), sku: v.sku, options: v.options ? Object.fromEntries(Object.entries(v.options as any)) : {}, price: list, displayPrice: price, image: v.image, available: inv ? Math.max(0, inv.onHand - inv.reserved) : 0 };
  });
  const baseInv = invs.find((i) => !i.variant);
  return { ...dec, variants: vs, available: p.hasVariants ? vs.reduce((s, v) => s + v.available, 0) : baseInv ? Math.max(0, baseInv.onHand - baseInv.reserved) : 0 };
}
export async function relatedProducts(productId: string, limit = 8) {
  const p = await Product.findById(productId).select('category brand').lean(); if (!p) return [];
  const rows = await Product.find({ _id: { $ne: p._id }, status: 'active', $or: [{ category: p.category }, ...(p.brand ? [{ brand: p.brand }] : [])], ...(await visibleSellerFilter()) }).sort({ soldCount: -1, ratingAvg: -1 }).limit(limit).populate('category', 'name slug').lean();
  return decorate(rows);
}
/** Recommendations: category affinity from recent views + search history, falling back to best sellers. */
export async function recommendations(userId?: string, limit = 12) {
  const vis = await visibleSellerFilter();
  let cats: Types.ObjectId[] = []; let exclude: Types.ObjectId[] = [];
  if (userId) {
    const u = await User.findById(userId).select('recentlyViewed').lean();
    const viewed = await Product.find({ _id: { $in: u?.recentlyViewed ?? [] } }).select('category').lean();
    cats = viewed.map((v) => v.category as Types.ObjectId); exclude = (u?.recentlyViewed ?? []) as Types.ObjectId[];
  }
  const f: FilterQuery<any> = { status: 'active', ...vis, ...(exclude.length ? { _id: { $nin: exclude } } : {}), ...(cats.length ? { category: { $in: cats } } : {}) };
  let rows = await Product.find(f).sort({ ratingAvg: -1, soldCount: -1 }).limit(limit).populate('category', 'name slug').lean();
  if (rows.length < limit) { const more = await Product.find({ status: 'active', ...vis, _id: { $nin: [...exclude, ...rows.map((r) => r._id)] } }).sort({ soldCount: -1 }).limit(limit - rows.length).populate('category', 'name slug').lean(); rows = [...rows, ...more]; }
  return decorate(rows);
}
export async function recalcRating(productId: unknown) {
  const agg = await Review.aggregate([{ $match: { product: new Types.ObjectId(String(productId)), status: 'approved' } }, { $group: { _id: null, avg: { $avg: '$rating' }, n: { $sum: 1 } } }]);
  await Product.updateOne({ _id: productId }, { $set: { ratingAvg: agg[0] ? Math.round(agg[0].avg * 10) / 10 : 0, ratingCount: agg[0]?.n ?? 0 } });
}
