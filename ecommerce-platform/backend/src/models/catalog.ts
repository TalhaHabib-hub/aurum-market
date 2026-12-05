import { Schema, model } from 'mongoose';
import { PRODUCT_STATUS } from './constants.js';
const ref = (m: string, extra: object = {}) => ({ type: Schema.Types.ObjectId, ref: m, ...extra });

const categorySchema = new Schema({
  name: { type: String, required: true }, slug: { type: String, required: true, unique: true },
  parent: ref('Category', { default: null, index: true }), image: String, description: String,
  isActive: { type: Boolean, default: true }, sortOrder: { type: Number, default: 0 },
}, { timestamps: true });
export const Category = model('Category', categorySchema);

const brandSchema = new Schema({
  name: { type: String, required: true, unique: true }, slug: { type: String, required: true, unique: true },
  logo: String, description: String, isActive: { type: Boolean, default: true },
}, { timestamps: true });
export const Brand = model('Brand', brandSchema);

const productSchema = new Schema({
  seller: ref('Seller', { index: true, default: null }), store: ref('SellerStore', { default: null }),
  title: { type: String, required: true, trim: true, maxlength: 200 },
  slug: { type: String, required: true, unique: true },
  description: { type: String, default: '' }, shortDescription: { type: String, default: '', maxlength: 400 },
  sku: { type: String, required: true, unique: true, uppercase: true, trim: true },
  category: ref('Category', { required: true, index: true }), brand: ref('Brand', { index: true, default: null }),
  price: { type: Number, required: true, min: 0 }, salePrice: { type: Number, min: 0, default: null },
  costPrice: { type: Number, min: 0, select: false },
  images: [{ url: String, alt: String }], videos: [{ url: String, title: String }],
  attributes: [{ name: String, value: String }],
  optionNames: [String], // e.g. ['Color','Storage'] when the product has variants
  hasVariants: { type: Boolean, default: false },
  weight: { type: Number, default: 0 }, // kg
  dimensions: { length: Number, width: Number, height: Number },
  shipping: { freeShipping: { type: Boolean, default: false }, handlingDays: { type: Number, default: 1 }, note: String },
  status: { type: String, enum: PRODUCT_STATUS, default: 'draft', index: true }, rejectionReason: String,
  seoTitle: String, seoDescription: String, tags: [String],
  ratingAvg: { type: Number, default: 0 }, ratingCount: { type: Number, default: 0 },
  soldCount: { type: Number, default: 0, index: true }, viewCount: { type: Number, default: 0 },
  finalPrice: { type: Number, index: true }, // min(price, salePrice) maintained on save, used for sorting/filtering
  stockTotal: { type: Number, default: 0 }, // denormalised sum of available stock, maintained by inventory service
}, { timestamps: true });
productSchema.pre('validate', function (next) { const sp = this.salePrice; this.finalPrice = sp != null && sp < this.price ? sp : this.price; next(); });
productSchema.index({ title: 'text', description: 'text', tags: 'text', shortDescription: 'text' }, { weights: { title: 10, tags: 5, shortDescription: 3, description: 1 }, name: 'product_text' });
productSchema.index({ status: 1, category: 1, price: 1 });
productSchema.index({ status: 1, createdAt: -1 });
export const Product = model('Product', productSchema);

const variantSchema = new Schema({
  product: ref('Product', { required: true, index: true }),
  sku: { type: String, required: true, unique: true, uppercase: true },
  options: { type: Map, of: String }, // { Color: 'Red', Size: 'M' }
  price: { type: Number, min: 0 }, salePrice: { type: Number, min: 0, default: null }, costPrice: { type: Number, select: false },
  image: String, isActive: { type: Boolean, default: true }, weight: Number,
}, { timestamps: true });
export const ProductVariant = model('ProductVariant', variantSchema);

const inventorySchema = new Schema({
  product: ref('Product', { required: true, index: true }), variant: ref('ProductVariant', { default: null }),
  sku: { type: String, required: true, unique: true },
  seller: ref('Seller', { default: null, index: true }),
  onHand: { type: Number, default: 0, min: 0 }, reserved: { type: Number, default: 0, min: 0 },
  lowStockThreshold: { type: Number, default: 5 },
  supplier: { name: String, contact: String },
}, { timestamps: true });
inventorySchema.index({ product: 1, variant: 1 }, { unique: true });
inventorySchema.virtual('available').get(function () { return this.onHand - this.reserved; });
export const Inventory = model('Inventory', inventorySchema);

const movementSchema = new Schema({
  inventory: ref('Inventory', { required: true, index: true }), product: ref('Product', { index: true }), sku: String,
  type: { type: String, enum: ['initial', 'adjustment', 'reserve', 'release', 'sale', 'return', 'restock'], required: true },
  delta: Number, onHandAfter: Number, reservedAfter: Number, reason: String,
  user: ref('User'), order: ref('Order'),
}, { timestamps: { createdAt: true, updatedAt: false } });
export const InventoryMovement = model('InventoryMovement', movementSchema);

const reviewSchema = new Schema({
  product: ref('Product', { required: true, index: true }), customer: ref('User', { required: true }), order: ref('Order'),
  rating: { type: Number, required: true, min: 1, max: 5 }, title: { type: String, maxlength: 120 }, body: { type: String, maxlength: 3000 },
  images: [String], verifiedPurchase: { type: Boolean, default: false },
  status: { type: String, enum: ['pending', 'approved', 'rejected'], default: 'approved', index: true },
  sellerReply: { body: String, at: Date },
}, { timestamps: true });
reviewSchema.index({ product: 1, customer: 1 }, { unique: true });
export const Review = model('Review', reviewSchema);
