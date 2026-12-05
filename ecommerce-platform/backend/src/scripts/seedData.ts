import mongoose from 'mongoose';
import { env } from '../config/env.js';
import { hashPassword } from '../services/auth.service.js';
import * as products from '../services/product.service.js';
import { ensureSystemRoles } from './bootstrap.js';
import { User, Customer, Seller, SellerStore, Category, Brand, Banner, Coupon, Promotion, ShippingMethod, DeliveryZone, TaxRule, Product, Review, Address, PlatformSetting } from '../models/index.js';
import { setSetting } from '../services/settings.service.js';
import { slugify } from '../utils/helpers.js';
import { recalcRating } from '../services/catalog.service.js';

export const DEMO_PASSWORD = process.env.SEED_DEMO_PASSWORD || 'Demo@12345';
export const DEMO_ACCOUNTS = [
  { role: 'admin', name: 'Demo Admin', email: 'admin@demo.test' },
  { role: 'seller', name: 'Demo Seller (Gold House)', email: 'seller@demo.test' },
  { role: 'seller', name: 'Demo Seller (Tech Hub)', email: 'seller2@demo.test' },
  { role: 'customer', name: 'Demo Customer', email: 'customer@demo.test' },
  { role: 'delivery', name: 'Demo Rider', email: 'delivery@demo.test' },
  { role: 'support', name: 'Demo Support Agent', email: 'support@demo.test' },
] as const;
const img = (seed: string, n = 3) => Array.from({ length: n }, (_, i) => ({ url: `https://picsum.photos/seed/${seed}-${i}/800/800`, alt: seed }));

export async function seedDatabase(opts: { reset?: boolean; log?: (m: string) => void } = {}) {
  const log = opts.log ?? (() => undefined);
  if (env.isProd && !process.env.SEED_DEMO_PASSWORD) throw new Error('Refusing to seed demo accounts in production without an explicit SEED_DEMO_PASSWORD');
  if (opts.reset) await mongoose.connection.dropDatabase();
  await Promise.all(Object.values(mongoose.models).map((m) => m.syncIndexes()));
  await ensureSystemRoles();

  // ---- accounts
  const pw = await hashPassword(DEMO_PASSWORD); const U: Record<string, any> = {};
  for (const a of DEMO_ACCOUNTS) U[a.email] = await User.create({ name: a.name, email: a.email, role: a.role, passwordHash: pw, emailVerified: true, isDemo: true, phone: '+92300000000' });
  await Customer.create({ user: U['customer@demo.test']._id });
  const mkSeller = async (email: string, businessName: string, rate?: number) => { const s = await Seller.create({ user: U[email]._id, businessName, status: 'approved', approvedAt: new Date(), contactPhone: '+92300000000', commissionRate: rate, payoutMethod: { type: 'bank', accountName: businessName, accountNumber: 'DEMO-000000', bankName: 'Demo Bank' } }); await SellerStore.create({ seller: s._id, name: businessName, slug: slugify(businessName), description: `${businessName} — official storefront (demo data).`, themeColor: '#D4AF37' }); return s; };
  const gold = await mkSeller('seller@demo.test', 'Gold House'); const tech = await mkSeller('seller2@demo.test', 'Tech Hub', 8);
  await Address.create({ user: U['customer@demo.test']._id, label: 'Home', fullName: 'Demo Customer', phone: '+923001234567', line1: 'House 12, Main Bazaar', city: 'Chitral', state: 'KPK', postalCode: '17200', country: 'PK', isDefaultShipping: true, isDefaultBilling: true });

  // ---- catalogue structure
  const cat: Record<string, any> = {};
  const addCat = async (name: string, parent?: string, order = 0) => (cat[name] = await Category.create({ name, slug: slugify(name), parent: parent ? cat[parent]._id : null, sortOrder: order, image: `https://picsum.photos/seed/cat-${slugify(name)}/600/400`, description: `Shop ${name}` }));
  let o = 0; for (const n of ['Jewellery', 'Electronics', 'Fashion', 'Home & Living', 'Beauty']) await addCat(n, undefined, o++);
  for (const n of ['Rings', 'Necklaces', 'Earrings', 'Bracelets']) await addCat(n, 'Jewellery', o++);
  for (const n of ['Smartphones', 'Audio', 'Wearables']) await addCat(n, 'Electronics', o++);
  for (const n of ['Watches', 'Bags']) await addCat(n, 'Fashion', o++);
  for (const n of ['Decor', 'Kitchen']) await addCat(n, 'Home & Living', o++);
  for (const n of ['Skincare', 'Fragrance']) await addCat(n, 'Beauty', o++);
  const brand: Record<string, any> = {}; for (const n of ['Aurum', 'Lumina', 'Zenith', 'Nova', 'Heritage', 'Pure', 'Orbit']) brand[n] = await Brand.create({ name: n, slug: slugify(n), description: `${n} — demo brand`, logo: `https://picsum.photos/seed/brand-${n}/200/200` });

  // ---- products: [title, category, brand, price, sale|null, cost, stock, seller, tags, variantOptions?]
  type P = [string, string, string, number, number | null, number, number, 'gold' | 'tech' | 'platform', string[], string?];
  const catalogue: P[] = [
    ['Solitaire Diamond Ring 18K', 'Rings', 'Aurum', 1250, 1099, 700, 8, 'gold', ['diamond', 'ring', 'wedding'], 'Size:6,7,8'],
    ['Eternity Gold Band', 'Rings', 'Heritage', 480, null, 260, 20, 'gold', ['gold', 'ring']],
    ['Emerald Cut Cocktail Ring', 'Rings', 'Lumina', 890, 790, 450, 6, 'gold', ['emerald', 'ring']],
    ['Pearl Strand Necklace', 'Necklaces', 'Aurum', 560, 499, 280, 14, 'gold', ['pearl', 'necklace']],
    ['Layered Gold Chain Necklace', 'Necklaces', 'Heritage', 320, null, 160, 30, 'gold', ['gold', 'chain']],
    ['Sapphire Pendant', 'Necklaces', 'Lumina', 740, 650, 380, 9, 'gold', ['sapphire', 'pendant']],
    ['Diamond Stud Earrings', 'Earrings', 'Aurum', 640, null, 330, 18, 'gold', ['diamond', 'earrings']],
    ['Gold Hoop Earrings', 'Earrings', 'Heritage', 210, 179, 100, 40, 'gold', ['hoops', 'gold']],
    ['Pearl Drop Earrings', 'Earrings', 'Lumina', 260, null, 120, 25, 'gold', ['pearl', 'earrings']],
    ['Tennis Bracelet', 'Bracelets', 'Aurum', 980, 880, 520, 7, 'gold', ['tennis', 'bracelet']],
    ['Charm Bracelet Rose Gold', 'Bracelets', 'Heritage', 290, null, 140, 22, 'gold', ['charm', 'rose gold']],
    ['Bangle Set (Pair)', 'Bracelets', 'Lumina', 350, 310, 170, 16, 'gold', ['bangle']],
    ['Flagship Smartphone X Pro', 'Smartphones', 'Nova', 999, 949, 700, 25, 'tech', ['phone', '5g'], 'Storage:128GB,256GB'],
    ['Smartphone Lite 5G', 'Smartphones', 'Nova', 399, null, 280, 60, 'tech', ['phone', '5g']],
    ['Wireless Noise-Cancelling Headphones', 'Audio', 'Zenith', 249, 199, 120, 45, 'tech', ['headphones', 'wireless']],
    ['True Wireless Earbuds', 'Audio', 'Orbit', 89, 69, 40, 120, 'tech', ['earbuds']],
    ['Portable Bluetooth Speaker', 'Audio', 'Orbit', 79, null, 38, 70, 'tech', ['speaker']],
    ['Fitness Smartwatch Series 4', 'Wearables', 'Zenith', 199, 169, 100, 50, 'tech', ['smartwatch', 'fitness'], 'Color:Black,Silver'],
    ['Activity Tracker Band', 'Wearables', 'Orbit', 49, null, 22, 90, 'tech', ['tracker']],
    ['Classic Automatic Watch', 'Watches', 'Heritage', 420, 369, 210, 12, 'gold', ['watch', 'automatic']],
    ['Minimalist Quartz Watch', 'Watches', 'Zenith', 150, null, 70, 35, 'platform', ['watch', 'minimal']],
    ['Leather Tote Bag', 'Bags', 'Heritage', 180, 149, 80, 28, 'platform', ['bag', 'leather'], 'Color:Tan,Black'],
    ['Crossbody Evening Bag', 'Bags', 'Lumina', 120, null, 55, 33, 'platform', ['bag']],
    ['Ceramic Vase Set', 'Decor', 'Pure', 65, 55, 25, 50, 'platform', ['vase', 'decor']],
    ['Scented Soy Candle Trio', 'Decor', 'Pure', 38, null, 14, 100, 'platform', ['candle']],
    ['Stainless Cookware Set 8pc', 'Kitchen', 'Nova', 220, 189, 110, 20, 'platform', ['cookware']],
    ['Pour-over Coffee Maker', 'Kitchen', 'Pure', 45, null, 18, 60, 'platform', ['coffee']],
    ['Vitamin C Brightening Serum', 'Skincare', 'Pure', 34, 29, 11, 150, 'platform', ['serum', 'skincare']],
    ['Hydrating Night Cream', 'Skincare', 'Pure', 42, null, 15, 110, 'platform', ['cream']],
    ['Oud & Amber Eau de Parfum', 'Fragrance', 'Aurum', 130, 110, 48, 40, 'platform', ['perfume', 'oud']],
    ['Citrus Bloom Eau de Toilette', 'Fragrance', 'Lumina', 75, null, 28, 55, 'platform', ['perfume']],
  ];
  const ids: string[] = [];
  for (const [i, [title, c, b, price, sale, cost, stock, who, tags, opt]] of catalogue.entries()) {
    const seller = who === 'gold' ? gold : who === 'tech' ? tech : null;
    const actor = seller ? { id: String(seller.user), role: 'seller', sellerId: String(seller._id) } : { id: String(U['admin@demo.test']._id), role: 'admin' };
    const sku = `SKU-${String(i + 1).padStart(4, '0')}`;
    const variants = opt ? opt.split(':')[1].split(',').map((v, k) => ({ sku: `${sku}-${k + 1}`, options: { [opt.split(':')[0]]: v }, stock: Math.ceil(stock / 2), price: price + k * (price > 500 ? 40 : 10) })) : undefined;
    const p = await products.createProduct({ title, description: `${title}. Crafted with care and backed by our quality guarantee. Demo catalogue entry — replace with your own products.`, shortDescription: `${title} from ${b}`, sku, category: String(cat[c]._id), brand: String(brand[b]._id), price, salePrice: sale, costPrice: cost, stock: variants ? undefined : stock, variants, images: img(slugify(title)), tags, weight: 0.3, attributes: [{ name: 'Brand', value: b }, { name: 'Warranty', value: '12 months' }], shipping: { handlingDays: 1 }, status: 'active' }, seller ? { ...actor, role: 'seller' } : actor, true);
    if (seller) await Product.updateOne({ _id: (p as any)._id }, { $set: { status: 'active', ...(variants ? {} : {}) } }); // demo catalogue is pre-approved
    ids.push(String((p as any)._id));
  }
  await Product.updateMany({ stockTotal: { $gt: 0 }, status: 'out_of_stock' }, { $set: { status: 'active' } });
  // one pending + one draft product to demo moderation queue
  const tp = { id: String(tech.user), role: 'seller', sellerId: String(tech._id) };
  await products.createProduct({ title: 'Gaming Mouse RGB (awaiting approval)', sku: 'SKU-PEND-1', category: String(cat['Audio']._id), brand: String(brand['Orbit']._id), price: 59, stock: 40, images: img('gaming-mouse') }, tp, true);
  await products.createProduct({ title: 'Prototype Keyboard (draft)', sku: 'SKU-DRAFT-1', category: String(cat['Audio']._id), price: 99, stock: 5, status: 'draft', images: img('keyboard') }, tp, true);

  // ---- reviews
  const reviewers = [U['customer@demo.test']];
  for (const [k, id] of ids.slice(0, 8).entries()) { await Review.create({ product: id, customer: reviewers[0]._id, rating: 4 + (k % 2), title: k % 2 ? 'Absolutely love it' : 'Great quality', body: 'Arrived on time and exactly as described. (demo review)', verifiedPurchase: true, status: 'approved' }); await recalcRating(id); }

  // ---- shipping, tax, promos, coupons, banners
  const zone = await DeliveryZone.create({ name: 'Pakistan (domestic)', countries: ['PK'] });
  await ShippingMethod.create({ name: 'Standard Delivery', code: 'STANDARD', description: '3–5 business days', baseRate: 5, perKgRate: 1, freeOver: 150, etaMinDays: 3, etaMaxDays: 5, zones: [zone._id] });
  await ShippingMethod.create({ name: 'Express Delivery', code: 'EXPRESS', description: '1–2 business days', baseRate: 15, perKgRate: 2, etaMinDays: 1, etaMaxDays: 2, zones: [zone._id] });
  await TaxRule.create({ name: 'Sales tax (demo 5%)', rate: 5, country: 'PK', priority: 1 });
  await Promotion.create({ name: 'Jewellery Weekend', description: 'Extra 10% off selected jewellery', discountPercent: 10, categories: [cat['Earrings']._id], badge: '-10%', endsAt: new Date(Date.now() + 30 * 864e5) });
  await Coupon.create({ code: 'WELCOME10', description: '10% off your order', type: 'percent', value: 10, minOrderValue: 50, maxDiscount: 100, perUserLimit: 1, usageLimit: 1000 });
  await Coupon.create({ code: 'SAVE20', description: 'Flat 20 off orders over 200', type: 'fixed', value: 20, minOrderValue: 200 });
  await Coupon.create({ code: 'FREESHIP', description: 'Free shipping', type: 'free_shipping', minOrderValue: 30 });
  const bn = [['Timeless Gold Collection', 'Handcrafted jewellery for every moment', 'Shop jewellery', '/products?category=jewellery', 'hero'], ['New Season Electronics', 'Up to 25% off audio & wearables', 'Shop tech', '/products?category=electronics', 'hero'], ['Beauty Essentials', 'Skincare & fragrance favourites', 'Explore', '/products?category=beauty', 'hero'], ['Free shipping over 150', 'On all standard deliveries', 'Details', '/products', 'promo']];
  for (const [i, b] of bn.entries()) await Banner.create({ title: b[0], subtitle: b[1], ctaLabel: b[2], link: b[3], position: b[4], sortOrder: i, image: `https://picsum.photos/seed/banner-${i}/1600/700` });
  await setSetting('announcement', 'Free standard shipping on orders over 150 · Use code WELCOME10 for 10% off');
  await setSetting('payments.gatewayEnabled', Boolean(env.payment.gateway));
  log(`seeded: ${ids.length + 2} products, ${DEMO_ACCOUNTS.length} demo accounts`);
  return { U, ids, cat, brand, gold, tech, zone };
}
void PlatformSetting;
