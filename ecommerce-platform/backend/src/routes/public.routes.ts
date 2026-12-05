import { Router } from 'express';
import { Types } from 'mongoose';
import { optionalAuth } from '../middleware/auth.js';
import { validate, limiter } from '../middleware/common.js';
import { wrap, pageParams, pageMeta, isOid, escapeRegex } from '../utils/helpers.js';
import { notFound } from '../utils/errors.js';
import * as catalog from '../services/catalog.service.js';
import { Category, Brand, Banner, Product, Review, SellerStore, Seller, Subscriber, Promotion, User, ShippingMethod } from '../models/index.js';
import { allSettings } from '../services/settings.service.js';
import { listShippingOptions } from '../services/pricing.service.js';
import { gatewayConfigured } from '../providers/payment.js';
import { newsletterSchema } from '../validators/schemas.js';
import { qs } from './helpers.js';
import { env } from '../config/env.js';

const r = Router(); r.use(optionalAuth);
const now = () => new Date();
const activeWindow = () => ({ isActive: true, $and: [{ $or: [{ startsAt: null }, { startsAt: { $lte: now() } }] }, { $or: [{ endsAt: null }, { endsAt: { $gte: now() } }] }] });

r.get('/settings/public', wrap(async (_req, res) => res.json({ settings: await allSettings(true), gatewayConfigured: gatewayConfigured(), currency: env.store.currency })));
r.get('/categories', wrap(async (_req, res) => {
  const cats = await Category.find({ isActive: true }).sort({ sortOrder: 1, name: 1 }).lean();
  const counts = await Product.aggregate([{ $match: { status: 'active' } }, { $group: { _id: '$category', n: { $sum: 1 } } }]);
  const cm = new Map(counts.map((c) => [String(c._id), c.n]));
  const nodes = cats.map((c) => ({ ...c, id: String(c._id), productCount: cm.get(String(c._id)) ?? 0, children: [] as any[] })); const byId = new Map(nodes.map((n) => [n.id, n]));
  const roots: any[] = []; for (const n of nodes) { const p = n.parent ? byId.get(String(n.parent)) : null; (p ? p.children : roots).push(n); }
  const roll = (n: any): number => { n.productCount += n.children.reduce((s: number, c: any) => s + roll(c), 0); return n.productCount; }; roots.forEach(roll);
  res.json({ categories: roots, flat: nodes.map(({ children, ...n }) => n) });
}));
r.get('/categories/:slug', wrap(async (req, res) => {
  const c = await Category.findOne({ slug: req.params.slug, isActive: true }).lean(); if (!c) throw notFound('Category not found');
  const children = await Category.find({ parent: c._id, isActive: true }).sort({ sortOrder: 1 }).lean();
  const crumbs: any[] = []; let cur: any = c; while (cur) { crumbs.unshift({ name: cur.name, slug: cur.slug }); cur = cur.parent ? await Category.findById(cur.parent).lean() : null; }
  res.json({ category: c, children, breadcrumbs: crumbs });
}));
r.get('/brands', wrap(async (_req, res) => res.json({ brands: await Brand.find({ isActive: true }).sort({ name: 1 }).lean() })));
r.get('/brands/:slug', wrap(async (req, res) => { const b = await Brand.findOne({ slug: req.params.slug, isActive: true }).lean(); if (!b) throw notFound('Brand not found'); res.json({ brand: b }); }));
r.get('/banners', wrap(async (req, res) => res.json({ banners: await Banner.find({ ...activeWindow(), ...(req.query.position ? { position: String(req.query.position) } : {}) }).sort({ sortOrder: 1 }).lean() })));
r.get('/promotions', wrap(async (_req, res) => res.json({ promotions: await Promotion.find(activeWindow()).select('name description discountPercent badge endsAt').lean() })));
r.get('/home', wrap(async (req, res) => {
  const vis = { };
  const [banners, categories, brands, trending, best, fresh, deals, recs, promos] = await Promise.all([
    Banner.find(activeWindow()).sort({ sortOrder: 1 }).lean(),
    Category.find({ isActive: true, parent: null }).sort({ sortOrder: 1 }).limit(12).lean(),
    Brand.find({ isActive: true }).sort({ name: 1 }).limit(16).lean(),
    catalog.searchProducts({ sort: 'popular', limit: 8 }),
    catalog.searchProducts({ sort: 'rating', limit: 8, minRating: 4 }),
    catalog.searchProducts({ sort: 'newest', limit: 8 }),
    catalog.searchProducts({ sort: 'popular', onSale: 'true', limit: 8 }),
    catalog.recommendations(req.user?.id, 8),
    Promotion.find(activeWindow()).select('name discountPercent badge endsAt').lean(),
  ]);
  void vis;
  res.json({ banners, categories, brands, trending: trending.items, bestSellers: best.items, newArrivals: fresh.items, offers: deals.items, recommended: recs, promotions: promos, settings: await allSettings(true) });
}));
r.get('/products', wrap(async (req, res) => res.json(await catalog.searchProducts(qs(req), { userId: req.user?.id }))));
r.get('/products/suggest', limiter(60_000, 120), wrap(async (req, res) => res.json(await catalog.suggest(String(req.query.q ?? '')))));
r.get('/products/recommended', wrap(async (req, res) => res.json({ items: await catalog.recommendations(req.user?.id, 12) })));
r.get('/products/compare', wrap(async (req, res) => {
  const ids = String(req.query.ids ?? '').split(',').filter(isOid).slice(0, 4); const out = [];
  for (const id of ids) { const p = await catalog.getProduct(id); if (p) out.push(p); }
  res.json({ products: out });
}));
r.get('/products/:idOrSlug', wrap(async (req, res) => {
  const p = await catalog.getProduct(req.params.idOrSlug); if (!p) throw notFound('Product not found');
  await Product.updateOne({ _id: p._id }, { $inc: { viewCount: 1 } });
  if (req.user) await User.updateOne({ _id: req.user.id }, [{ $set: { recentlyViewed: { $slice: [{ $concatArrays: [[p._id], { $filter: { input: { $ifNull: ['$recentlyViewed', []] }, cond: { $ne: ['$$this', p._id] } } }] }, 20] } } }]);
  const store = p.seller ? await SellerStore.findOne({ seller: p.seller }).select('name slug logo').lean() : null;
  res.json({ product: p, store });
}));
r.get('/products/:id/related', wrap(async (req, res) => res.json({ items: await catalog.relatedProducts(req.params.id) })));
r.get('/products/:id/reviews', wrap(async (req, res) => {
  const { page, limit, skip } = pageParams(qs(req), 50); const f = { product: new Types.ObjectId(req.params.id), status: 'approved' };
  const [items, total, dist] = await Promise.all([Review.find(f).sort({ createdAt: -1 }).skip(skip).limit(limit).populate('customer', 'name avatar').lean(), Review.countDocuments(f), Review.aggregate([{ $match: f }, { $group: { _id: '$rating', n: { $sum: 1 } } }])]);
  res.json({ items, meta: pageMeta(total, page, limit), distribution: Object.fromEntries(dist.map((d) => [d._id, d.n])) });
}));
r.get('/stores/:slug', wrap(async (req, res) => {
  const store = await SellerStore.findOne({ slug: req.params.slug }).lean(); if (!store) throw notFound('Store not found');
  const seller = await Seller.findById(store.seller).select('status createdAt').lean(); if (seller?.status !== 'approved') throw notFound('Store not available');
  const [count, rating] = await Promise.all([Product.countDocuments({ seller: store.seller, status: 'active' }), Product.aggregate([{ $match: { seller: store.seller, ratingCount: { $gt: 0 } } }, { $group: { _id: null, avg: { $avg: '$ratingAvg' }, n: { $sum: '$ratingCount' } } }])]);
  res.json({ store, stats: { products: count, rating: rating[0] ? Math.round(rating[0].avg * 10) / 10 : 0, reviews: rating[0]?.n ?? 0, since: seller.createdAt } });
}));
r.get('/stores', wrap(async (_req, res) => { const ok = await Seller.find({ status: 'approved' }).select('_id').lean(); res.json({ stores: await SellerStore.find({ seller: { $in: ok.map((s) => s._id) } }).select('name slug logo description').limit(60).lean() }); }));
r.get('/shipping/options', wrap(async (req, res) => res.json({ options: await listShippingOptions({ country: String(req.query.country ?? ''), state: String(req.query.state ?? ''), city: String(req.query.city ?? ''), postalCode: String(req.query.postalCode ?? '') }, Number(req.query.subtotal) || 0) })));
r.get('/shipping/methods', wrap(async (_req, res) => res.json({ methods: await ShippingMethod.find({ isActive: true }).lean() })));
r.post('/newsletter', limiter(60_000, 10), validate({ body: newsletterSchema }), wrap(async (req, res) => { await Subscriber.updateOne({ email: req.body.email.toLowerCase() }, { $set: { active: true } }, { upsert: true }); res.status(201).json({ ok: true }); }));
void escapeRegex;
export default r;
