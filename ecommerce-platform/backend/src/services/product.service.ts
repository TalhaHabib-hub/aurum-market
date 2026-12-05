import mongoose from 'mongoose';
import { Product, ProductVariant, Inventory, Category, Brand, SellerStore, OrderItem, Review, Cart, Wishlist, Seller, InventoryMovement } from '../models/index.js';
import { badRequest, forbidden, notFound, AppError } from '../utils/errors.js';
import { randomToken, slugify, stripTags } from '../utils/helpers.js';
import * as inv from './inventory.service.js';
import { notify, notifyRole } from './notification.service.js';

export type VariantInput = { sku: string; options: Record<string, string>; price?: number; salePrice?: number | null; costPrice?: number; image?: string; stock?: number; lowStockThreshold?: number };
export type ProductInput = {
  title: string; description?: string; shortDescription?: string; sku: string; category: string; brand?: string | null; price: number; salePrice?: number | null; costPrice?: number;
  images?: { url: string; alt?: string }[]; videos?: { url: string; title?: string }[]; attributes?: { name: string; value: string }[]; weight?: number;
  dimensions?: { length?: number; width?: number; height?: number }; shipping?: { freeShipping?: boolean; handlingDays?: number; note?: string };
  seoTitle?: string; seoDescription?: string; tags?: string[]; status?: string; stock?: number; lowStockThreshold?: number; variants?: VariantInput[]; optionNames?: string[];
};
type Actor = { id: string; role: string; sellerId?: string };
const SELLER_STATUSES = ['draft', 'pending_approval', 'archived'];

async function uniqueSlug(title: string, excludeId?: unknown) {
  const base = slugify(title); let slug = base;
  while (await Product.exists({ slug, ...(excludeId ? { _id: { $ne: excludeId } } : {}) })) slug = `${base}-${randomToken(2)}`;
  return slug;
}
async function checkRefs(i: Partial<ProductInput>) {
  if (i.category && !(await Category.exists({ _id: i.category }))) throw badRequest('Category does not exist');
  if (i.brand && !(await Brand.exists({ _id: i.brand }))) throw badRequest('Brand does not exist');
  if (i.salePrice != null && i.price != null && i.salePrice > i.price) throw badRequest('Sale price cannot exceed the regular price');
}
export async function createProduct(input: ProductInput, actor: Actor, canSeeCost: boolean) {
  await checkRefs(input);
  const isSeller = actor.role === 'seller';
  if (isSeller && !actor.sellerId) throw forbidden('Seller account required');
  let status = input.status ?? (isSeller ? 'pending_approval' : 'active');
  if (isSeller && !SELLER_STATUSES.includes(status)) status = 'pending_approval'; // sellers cannot self-approve
  const store = isSeller ? await SellerStore.findOne({ seller: actor.sellerId }).select('_id').lean() : null;
  const hasVariants = !!input.variants?.length;
  const product = await Product.create({
    seller: isSeller ? actor.sellerId : null, store: store?._id ?? null, title: stripTags(input.title), slug: await uniqueSlug(input.title),
    description: stripTags(input.description ?? ''), shortDescription: stripTags(input.shortDescription ?? ''), sku: input.sku.toUpperCase(), category: input.category, brand: input.brand || null,
    price: input.price, salePrice: input.salePrice ?? null, ...(canSeeCost && input.costPrice !== undefined ? { costPrice: input.costPrice } : {}),
    images: input.images ?? [], videos: input.videos ?? [], attributes: input.attributes ?? [], weight: input.weight ?? 0, dimensions: input.dimensions, shipping: input.shipping,
    seoTitle: input.seoTitle, seoDescription: input.seoDescription, tags: input.tags ?? [], status, hasVariants, optionNames: input.optionNames ?? (hasVariants ? Object.keys(input.variants![0].options) : []),
  });
  try {
    if (hasVariants) {
      for (const v of input.variants!) {
        const variant = await ProductVariant.create({ product: product._id, sku: v.sku.toUpperCase(), options: v.options, price: v.price, salePrice: v.salePrice ?? null, ...(canSeeCost && v.costPrice !== undefined ? { costPrice: v.costPrice } : {}), image: v.image });
        await inv.createInventory({ product: product._id, variant: variant._id, sku: variant.sku, seller: product.seller, onHand: v.stock ?? 0, lowStockThreshold: v.lowStockThreshold ?? input.lowStockThreshold, user: actor.id });
      }
    } else await inv.createInventory({ product: product._id, sku: product.sku, seller: product.seller, onHand: input.stock ?? 0, lowStockThreshold: input.lowStockThreshold, user: actor.id });
  } catch (e) { await Promise.all([Product.deleteOne({ _id: product._id }), ProductVariant.deleteMany({ product: product._id }), Inventory.deleteMany({ product: product._id })]); throw e; }
  if (status === 'pending_approval') await notifyRole('admin', 'product', 'Product awaiting approval', product.title, { productId: String(product._id) });
  return Product.findById(product._id);
}
export async function assertCanEdit(productId: string, actor: Actor) {
  const p = await Product.findById(productId); if (!p) throw notFound('Product not found');
  if (actor.role === 'seller' && String(p.seller) !== actor.sellerId) throw forbidden('You can only manage your own products');
  return p;
}
export async function updateProduct(productId: string, input: Partial<ProductInput>, actor: Actor, canSeeCost: boolean) {
  const p = await assertCanEdit(productId, actor);
  await checkRefs(input);
  const set: Record<string, unknown> = {};
  for (const k of ['description', 'shortDescription', 'seoTitle', 'seoDescription'] as const) if (input[k] !== undefined) set[k] = stripTags(input[k] as string);
  for (const k of ['category', 'price', 'images', 'videos', 'attributes', 'weight', 'dimensions', 'shipping', 'tags'] as const) if (input[k] !== undefined) set[k] = input[k];
  if (input.title !== undefined) { set.title = stripTags(input.title); if (input.title !== p.title) set.slug = await uniqueSlug(input.title, p._id); }
  if (input.brand !== undefined) set.brand = input.brand || null;
  if (input.salePrice !== undefined) set.salePrice = input.salePrice;
  if (input.sku !== undefined) set.sku = input.sku.toUpperCase();
  if (canSeeCost && input.costPrice !== undefined) set.costPrice = input.costPrice;
  if (input.status !== undefined) {
    if (actor.role === 'seller') { if (!SELLER_STATUSES.includes(input.status) && !(['active', 'out_of_stock'].includes(input.status) && ['active', 'out_of_stock'].includes(p.status))) throw forbidden('Sellers cannot set this status'); }
    set.status = input.status;
  }
  if (actor.role === 'seller' && p.status === 'rejected') set.status = 'pending_approval'; // resubmission
  const finalPrice = (set.salePrice !== undefined ? set.salePrice : p.salePrice) as number | null; const price = (set.price ?? p.price) as number;
  if (finalPrice != null && finalPrice > price) throw badRequest('Sale price cannot exceed the regular price');
  Object.assign(p, set); await p.save();
  if (input.stock !== undefined && !p.hasVariants) { const i = await Inventory.findOne({ product: p._id, variant: null }); if (i) await inv.adjust(String(i._id), { set: input.stock, reason: 'Product edit' }, actor.id); }
  if (input.variants) await syncVariants(p, input.variants, actor, canSeeCost);
  return Product.findById(p._id);
}
async function syncVariants(p: any, variants: VariantInput[], actor: Actor, canSeeCost: boolean) {
  for (const v of variants) {
    const ex = await ProductVariant.findOne({ product: p._id, sku: v.sku.toUpperCase() });
    if (ex) {
      Object.assign(ex, { options: v.options, price: v.price, salePrice: v.salePrice ?? null, image: v.image, isActive: true, ...(canSeeCost && v.costPrice !== undefined ? { costPrice: v.costPrice } : {}) }); await ex.save();
      if (v.stock !== undefined) { const i = await Inventory.findOne({ product: p._id, variant: ex._id }); if (i) await inv.adjust(String(i._id), { set: v.stock, reason: 'Variant edit' }, actor.id); }
    } else {
      const nv = await ProductVariant.create({ product: p._id, sku: v.sku.toUpperCase(), options: v.options, price: v.price, salePrice: v.salePrice ?? null, image: v.image, ...(canSeeCost && v.costPrice !== undefined ? { costPrice: v.costPrice } : {}) });
      await inv.createInventory({ product: p._id, variant: nv._id, sku: nv.sku, seller: p.seller, onHand: v.stock ?? 0, user: actor.id });
    }
  }
  if (variants.length && !p.hasVariants) await Product.updateOne({ _id: p._id }, { $set: { hasVariants: true, optionNames: Object.keys(variants[0].options) } });
  await inv.refreshProductStock(p._id);
}
export async function deleteProduct(productId: string, actor: Actor) {
  const p = await assertCanEdit(productId, actor);
  if (await OrderItem.exists({ product: p._id })) { p.status = 'archived'; await p.save(); return { archived: true }; } // keep history intact
  await Promise.all([ProductVariant.deleteMany({ product: p._id }), Inventory.deleteMany({ product: p._id }), InventoryMovement.deleteMany({ product: p._id }), Review.deleteMany({ product: p._id }), Product.deleteOne({ _id: p._id }), Cart.updateMany({}, { $pull: { items: { product: p._id } } }), Wishlist.updateMany({}, { $pull: { products: p._id } })]);
  return { archived: false };
}
export async function moderate(productId: string, decision: 'approve' | 'reject', reason: string | undefined, adminId: string) {
  const p = await Product.findById(productId); if (!p) throw notFound('Product not found');
  if (decision === 'reject' && !reason) throw badRequest('A rejection reason is required');
  p.status = decision === 'approve' ? ((p.stockTotal ?? 0) > 0 ? 'active' : 'out_of_stock') : 'rejected'; p.rejectionReason = decision === 'reject' ? reason : undefined; await p.save();
  if (p.seller) { const s = await Seller.findById(p.seller).select('user').lean(); if (s) await notify(s.user, 'product', decision === 'approve' ? 'Product approved' : 'Product rejected', decision === 'approve' ? p.title : `${p.title}: ${reason}`, { productId: String(p._id) }, { email: true }); }
  return p;
}
export async function bulkOperation(ids: string[], op: { action: 'status' | 'delete' | 'category' | 'price_percent'; status?: string; category?: string; percent?: number }, actor: Actor) {
  const result = { ok: [] as string[], failed: [] as { id: string; error: string }[] };
  for (const id of ids.slice(0, 500)) {
    try {
      if (op.action === 'delete') await deleteProduct(id, actor);
      else {
        const p = await assertCanEdit(id, actor);
        if (op.action === 'status') await updateProduct(id, { status: op.status }, actor, false);
        else if (op.action === 'category') await updateProduct(id, { category: op.category }, actor, false);
        else if (op.action === 'price_percent') { const f = 1 + (op.percent ?? 0) / 100; if (f <= 0) throw badRequest('Invalid percentage'); await updateProduct(id, { price: Math.round(p.price * f * 100) / 100, salePrice: p.salePrice != null ? Math.round(p.salePrice * f * 100) / 100 : null }, actor, false); }
      }
      result.ok.push(id);
    } catch (e) { result.failed.push({ id, error: (e as Error).message }); }
  }
  return result;
}
// ------------------------------------------------------------------ CSV
export function parseCsv(text: string): string[][] {
  const rows: string[][] = []; let row: string[] = []; let cur = ''; let q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"') { if (text[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += c; }
    else if (c === '"') q = true; else if (c === ',') { row.push(cur); cur = ''; }
    else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; row.push(cur); cur = ''; if (row.some((x) => x !== '')) rows.push(row); row = []; }
    else cur += c;
  }
  row.push(cur); if (row.some((x) => x !== '')) rows.push(row);
  return rows;
}
export const toCsv = (rows: (string | number | null | undefined)[][]) => rows.map((r) => r.map((v) => { let s = v == null ? '' : String(v); if (/^[=+\-@]/.test(s)) s = "'" + s; /* CSV formula injection guard */ return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; }).join(',')).join('\n');
export const CSV_HEADERS = ['sku', 'title', 'description', 'category_slug', 'brand_slug', 'price', 'sale_price', 'cost_price', 'stock', 'weight', 'status', 'images'];
export async function importCsv(text: string, actor: Actor, canSeeCost: boolean) {
  const rows = parseCsv(text); if (rows.length < 2) throw badRequest('CSV is empty');
  const head = rows[0].map((h) => h.trim().toLowerCase());
  for (const h of ['sku', 'title', 'category_slug', 'price']) if (!head.includes(h)) throw badRequest(`Missing required column: ${h}`);
  const col = (r: string[], k: string) => (r[head.indexOf(k)] ?? '').trim();
  const out = { created: 0, updated: 0, errors: [] as { row: number; error: string }[] };
  for (let i = 1; i < rows.length; i++) {
    const r = rows[i];
    try {
      const cat = await Category.findOne({ slug: col(r, 'category_slug') }).select('_id'); if (!cat) throw badRequest(`Unknown category "${col(r, 'category_slug')}"`);
      const brand = col(r, 'brand_slug') ? await Brand.findOne({ slug: col(r, 'brand_slug') }).select('_id') : null;
      const price = Number(col(r, 'price')); if (!(price >= 0)) throw badRequest('Invalid price');
      const data: ProductInput = { sku: col(r, 'sku'), title: col(r, 'title'), description: col(r, 'description'), category: String(cat._id), brand: brand ? String(brand._id) : null, price, salePrice: col(r, 'sale_price') ? Number(col(r, 'sale_price')) : null, costPrice: col(r, 'cost_price') ? Number(col(r, 'cost_price')) : undefined, stock: col(r, 'stock') ? Number(col(r, 'stock')) : 0, weight: col(r, 'weight') ? Number(col(r, 'weight')) : 0, status: col(r, 'status') || undefined, images: col(r, 'images') ? col(r, 'images').split('|').filter((u) => /^https?:\/\//.test(u) || u.startsWith('/uploads/')).map((url) => ({ url })) : [] };
      const ex = await Product.findOne({ sku: data.sku.toUpperCase() });
      if (ex) { await updateProduct(String(ex._id), data, actor, canSeeCost); out.updated++; } else { await createProduct(data, actor, canSeeCost); out.created++; }
    } catch (e) { out.errors.push({ row: i + 1, error: (e as AppError).message }); }
  }
  return out;
}
export async function exportCsv(sellerId?: string, canSeeCost = false) {
  const f = sellerId ? { seller: new mongoose.Types.ObjectId(sellerId) } : {};
  const ps = await Product.find(f).select(canSeeCost ? '+costPrice' : '').populate('category', 'slug').populate('brand', 'slug').lean();
  const head = canSeeCost ? CSV_HEADERS : CSV_HEADERS.filter((h) => h !== 'cost_price');
  return toCsv([head, ...ps.map((p: any) => head.map((h) => ({ sku: p.sku, title: p.title, description: p.description, category_slug: p.category?.slug, brand_slug: p.brand?.slug, price: p.price, sale_price: p.salePrice, cost_price: p.costPrice, stock: p.stockTotal, weight: p.weight, status: p.status, images: (p.images ?? []).map((i: any) => i.url).join('|') } as any)[h]))]);
}
