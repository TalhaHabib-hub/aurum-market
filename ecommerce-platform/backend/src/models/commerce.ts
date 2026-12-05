import { Schema, model } from 'mongoose';
import { ORDER_STATUS, PAYMENT_METHODS, PAYMENT_STATUS, SHIPMENT_STATUS } from './constants.js';
const ref = (m: string, extra: object = {}) => ({ type: Schema.Types.ObjectId, ref: m, ...extra });
const T = { timestamps: true } as const;

const cartSchema = new Schema({
  user: ref('User', { default: null }), guestId: { type: String, default: null },
  items: [{ product: ref('Product', { required: true }), variant: ref('ProductVariant', { default: null }), quantity: { type: Number, min: 1, max: 99, required: true }, savedForLater: { type: Boolean, default: false }, addedAt: { type: Date, default: Date.now } }],
  couponCode: String,
}, T);
cartSchema.index({ user: 1 }, { unique: true, partialFilterExpression: { user: { $type: 'objectId' } } });
cartSchema.index({ guestId: 1 }, { unique: true, partialFilterExpression: { guestId: { $type: 'string' } } });
cartSchema.index({ updatedAt: 1 }, { expireAfterSeconds: 60 * 60 * 24 * 60, partialFilterExpression: { user: null } }); // abandoned guest carts expire
export const Cart = model('Cart', cartSchema);

export const Wishlist = model('Wishlist', new Schema({ user: ref('User', { required: true, unique: true }), products: [ref('Product')] }, T));

const couponSchema = new Schema({
  code: { type: String, required: true, unique: true, uppercase: true, trim: true },
  description: String,
  type: { type: String, enum: ['percent', 'fixed', 'free_shipping'], required: true }, value: { type: Number, default: 0, min: 0 },
  minOrderValue: { type: Number, default: 0 }, maxDiscount: { type: Number, default: 0 }, // 0 = no cap
  startsAt: Date, endsAt: Date, usageLimit: { type: Number, default: 0 }, perUserLimit: { type: Number, default: 0 }, usedCount: { type: Number, default: 0 },
  usedBy: [{ user: ref('User'), count: Number, _id: false }],
  appliesTo: { sellers: [ref('Seller')], categories: [ref('Category')], products: [ref('Product')] },
  createdBySeller: ref('Seller', { default: null }), isActive: { type: Boolean, default: true },
}, T);
export const Coupon = model('Coupon', couponSchema);

export const Promotion = model('Promotion', new Schema({
  name: { type: String, required: true }, description: String, discountPercent: { type: Number, min: 0, max: 90, required: true },
  categories: [ref('Category')], products: [ref('Product')], brands: [ref('Brand')], startsAt: Date, endsAt: Date, isActive: { type: Boolean, default: true },
  badge: String,
}, T));
export const Banner = model('Banner', new Schema({
  title: { type: String, required: true }, subtitle: String, image: String, ctaLabel: String, link: String,
  position: { type: String, enum: ['hero', 'promo', 'strip'], default: 'hero' }, sortOrder: { type: Number, default: 0 }, isActive: { type: Boolean, default: true }, startsAt: Date, endsAt: Date,
}, T));
export const ShippingMethod = model('ShippingMethod', new Schema({
  name: { type: String, required: true }, code: { type: String, required: true, unique: true }, description: String,
  baseRate: { type: Number, default: 0 }, perKgRate: { type: Number, default: 0 }, freeOver: { type: Number, default: 0 },
  etaMinDays: { type: Number, default: 2 }, etaMaxDays: { type: Number, default: 5 }, zones: [ref('DeliveryZone')], isActive: { type: Boolean, default: true },
}, T));
export const DeliveryZone = model('DeliveryZone', new Schema({
  name: { type: String, required: true, unique: true }, countries: [String], states: [String], cities: [String], postalPrefixes: [String], isActive: { type: Boolean, default: true },
}, T));
export const TaxRule = model('TaxRule', new Schema({
  name: { type: String, required: true }, rate: { type: Number, required: true, min: 0, max: 100 }, country: String, state: String,
  categories: [ref('Category')], appliesToShipping: { type: Boolean, default: false }, isActive: { type: Boolean, default: true }, priority: { type: Number, default: 0 },
}, T));

const addrSnap = { fullName: String, phone: String, line1: String, line2: String, city: String, state: String, postalCode: String, country: String };
const historySchema = new Schema({ status: String, note: String, by: ref('User'), at: { type: Date, default: Date.now } }, { _id: false });
const orderSchema = new Schema({
  orderNumber: { type: String, required: true, unique: true },
  customer: ref('User', { required: true, index: true }),
  email: String,
  shippingAddress: addrSnap, billingAddress: addrSnap,
  shippingMethod: { id: ref('ShippingMethod'), name: String, code: String },
  couponCode: String,
  currency: String,
  subtotal: Number, promotionDiscount: { type: Number, default: 0 }, couponDiscount: { type: Number, default: 0 }, shippingFee: Number, tax: Number, total: Number,
  status: { type: String, enum: ORDER_STATUS, default: 'pending', index: true },
  paymentMethod: { type: String, enum: PAYMENT_METHODS }, paymentStatus: { type: String, enum: PAYMENT_STATUS, default: 'pending' },
  payment: ref('Payment'),
  notes: String, history: [historySchema], idempotencyKey: { type: String, index: true, sparse: true },
  reservationExpiresAt: Date, placedAt: { type: Date, default: Date.now },
}, T);
orderSchema.index({ customer: 1, idempotencyKey: 1 }, { unique: true, partialFilterExpression: { idempotencyKey: { $type: 'string' } } });
export const Order = model('Order', orderSchema);

export const OrderItem = model('OrderItem', new Schema({
  order: ref('Order', { required: true, index: true }), subOrder: ref('SellerSubOrder', { required: true, index: true }),
  product: ref('Product', { required: true }), variant: ref('ProductVariant', { default: null }), seller: ref('Seller', { default: null, index: true }),
  title: String, sku: String, image: String, options: { type: Map, of: String },
  unitPrice: Number, quantity: Number, promotionDiscount: { type: Number, default: 0 }, couponDiscount: { type: Number, default: 0 }, tax: { type: Number, default: 0 }, lineTotal: Number,
  costPrice: Number, reviewed: { type: Boolean, default: false },
}, T));

export const SellerSubOrder = model('SellerSubOrder', new Schema({
  order: ref('Order', { required: true, index: true }), seller: ref('Seller', { default: null, index: true }),
  number: { type: String, required: true, unique: true },
  status: { type: String, enum: ORDER_STATUS, default: 'pending', index: true },
  subtotal: Number, discount: { type: Number, default: 0 }, shippingFee: { type: Number, default: 0 }, tax: { type: Number, default: 0 }, total: Number,
  commissionRate: Number, commissionAmount: Number, sellerEarning: Number,
  trackingNumber: String, carrier: String, shipment: ref('Shipment'),
  history: [historySchema], deliveredAt: Date, cancelReason: String, returnReason: String, returnRequestedAt: Date,
}, T));

export const Payment = model('Payment', new Schema({
  order: ref('Order', { required: true, index: true }), customer: ref('User', { index: true }),
  method: { type: String, enum: PAYMENT_METHODS, required: true }, provider: String,
  amount: { type: Number, required: true }, currency: String, refundedAmount: { type: Number, default: 0 },
  status: { type: String, enum: PAYMENT_STATUS, default: 'pending', index: true },
  transactionRef: { type: String, unique: true, sparse: true }, // our reference sent to the gateway
  providerRef: { type: String, unique: true, sparse: true }, // gateway-side id
  idempotencyKey: { type: String, unique: true, sparse: true },
  checkoutUrl: String, failureReason: String, paidAt: Date,
  bankProof: { reference: String, note: String, submittedAt: Date, verifiedBy: ref('User') },
  events: [{ eventId: String, type: { type: String }, at: { type: Date, default: Date.now }, _id: false }],
}, T));

export const Refund = model('Refund', new Schema({
  refundNumber: { type: String, required: true, unique: true },
  type: { type: String, enum: ['cancellation', 'return', 'goodwill'], default: 'return' },
  order: ref('Order', { required: true, index: true }), subOrder: ref('SellerSubOrder'), payment: ref('Payment'), customer: ref('User', { index: true }),
  items: [{ orderItem: ref('OrderItem'), quantity: Number, _id: false }],
  amount: { type: Number, required: true }, reason: String, customerNote: String,
  status: { type: String, enum: ['requested', 'approved', 'rejected', 'received', 'refunded'], default: 'requested', index: true },
  decidedBy: ref('User'), decisionNote: String, processedAt: Date, gatewayRef: String,
}, T));

export const Shipment = model('Shipment', new Schema({
  order: ref('Order', { required: true, index: true }), subOrder: ref('SellerSubOrder', { required: true, unique: true }), seller: ref('Seller', { default: null }),
  carrier: { type: String, default: 'In-house delivery' }, trackingNumber: { type: String, required: true, unique: true },
  deliveryStaff: ref('User', { default: null, index: true }),
  status: { type: String, enum: SHIPMENT_STATUS, default: 'pending_pickup', index: true },
  address: addrSnap, codAmount: { type: Number, default: 0 }, attempts: { type: Number, default: 0 }, failedReason: String,
  events: [{ status: String, note: String, location: String, at: { type: Date, default: Date.now }, by: ref('User'), _id: false }],
  proof: { receivedBy: String, note: String, photoUrl: String, signatureUrl: String, at: Date },
  pickedUpAt: Date, deliveredAt: Date,
}, T));

export const Notification = model('Notification', new Schema({
  user: ref('User', { required: true, index: true }), type: { type: String, required: true }, title: { type: String, required: true }, body: String,
  data: Schema.Types.Mixed, readAt: { type: Date, default: null },
}, T));
(Notification.schema as Schema).index({ user: 1, readAt: 1, createdAt: -1 });

export const SupportTicket = model('SupportTicket', new Schema({
  ticketNumber: { type: String, required: true, unique: true }, customer: ref('User', { required: true, index: true }), seller: ref('Seller', { default: null }), order: ref('Order'),
  subject: { type: String, required: true, maxlength: 200 }, category: { type: String, enum: ['order', 'payment', 'return', 'refund', 'product', 'account', 'complaint', 'other'], default: 'other' },
  priority: { type: String, enum: ['low', 'normal', 'high', 'urgent'], default: 'normal', index: true },
  status: { type: String, enum: ['open', 'in_progress', 'waiting_customer', 'resolved', 'closed'], default: 'open', index: true },
  assignedTo: ref('User', { default: null, index: true }),
  messages: [{ author: ref('User'), role: String, body: String, internal: { type: Boolean, default: false }, at: { type: Date, default: Date.now } }],
  resolution: String, resolvedAt: Date,
}, T));

export const Commission = model('Commission', new Schema({
  subOrder: ref('SellerSubOrder', { required: true, unique: true }), order: ref('Order'), seller: ref('Seller', { required: true, index: true }),
  base: Number, rate: Number, amount: Number, sellerEarning: Number,
  status: { type: String, enum: ['pending', 'payable', 'paid', 'reversed'], default: 'pending', index: true }, payout: ref('Payout'),
}, T));
export const Payout = model('Payout', new Schema({
  payoutNumber: { type: String, required: true, unique: true }, seller: ref('Seller', { required: true, index: true }),
  amount: Number, commissions: [ref('Commission')], status: { type: String, enum: ['requested', 'processing', 'paid', 'failed'], default: 'requested', index: true },
  method: String, reference: String, note: String, requestedAt: { type: Date, default: Date.now }, paidAt: Date, processedBy: ref('User'),
}, T));
export const AuditLog = model('AuditLog', new Schema({
  actor: ref('User', { index: true }), actorRole: String, action: { type: String, index: true }, entity: String, entityId: String, meta: Schema.Types.Mixed, ip: String,
}, { timestamps: { createdAt: true, updatedAt: false } }));
export const PlatformSetting = model('PlatformSetting', new Schema({
  key: { type: String, required: true, unique: true }, value: Schema.Types.Mixed, group: { type: String, default: 'general' }, description: String, isPublic: { type: Boolean, default: false },
}, T));
export const Subscriber = model('Subscriber', new Schema({ email: { type: String, required: true, unique: true, lowercase: true }, active: { type: Boolean, default: true } }, T));
export const SearchHistory = model('SearchHistory', new Schema({ user: ref('User', { required: true, index: true }), term: { type: String, required: true }, count: { type: Number, default: 1 } }, T));
