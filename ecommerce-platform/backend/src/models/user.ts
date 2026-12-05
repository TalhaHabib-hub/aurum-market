import { Schema, model, Types, InferSchemaType } from 'mongoose';
import { ROLES } from './constants.js';

const refreshSchema = new Schema({ hash: String, family: String, expiresAt: Date, userAgent: String, createdAt: { type: Date, default: Date.now } }, { _id: false });
const userSchema = new Schema({
  name: { type: String, required: true, trim: true, maxlength: 120 },
  email: { type: String, required: true, unique: true, lowercase: true, trim: true },
  passwordHash: { type: String, required: true, select: false },
  role: { type: String, enum: ROLES, default: 'customer', index: true },
  extraPermissions: { type: [String], default: [] },
  phone: { type: String, trim: true },
  avatar: String,
  status: { type: String, enum: ['active', 'suspended'], default: 'active', index: true },
  emailVerified: { type: Boolean, default: false },
  verifyTokenHash: { type: String, select: false },
  resetTokenHash: { type: String, select: false },
  resetTokenExpires: { type: Date, select: false },
  refreshTokens: { type: [refreshSchema], default: [], select: false },
  failedLogins: { type: Number, default: 0 },
  lockUntil: Date,
  lastLoginAt: Date,
  recentlyViewed: [{ type: Schema.Types.ObjectId, ref: 'Product' }],
  isDemo: { type: Boolean, default: false },
}, { timestamps: true });
export type UserDoc = InferSchemaType<typeof userSchema> & { _id: Types.ObjectId };
export const User = model('User', userSchema);

const addressSchema = new Schema({
  user: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  label: { type: String, default: 'Home' },
  fullName: { type: String, required: true }, phone: { type: String, required: true },
  line1: { type: String, required: true }, line2: String,
  city: { type: String, required: true }, state: String, postalCode: String,
  country: { type: String, required: true, default: 'PK' },
  isDefaultShipping: { type: Boolean, default: false }, isDefaultBilling: { type: Boolean, default: false },
}, { timestamps: true });
export const Address = model('Address', addressSchema);

const customerSchema = new Schema({
  user: { type: Schema.Types.ObjectId, ref: 'User', required: true, unique: true },
  ordersCount: { type: Number, default: 0 }, totalSpent: { type: Number, default: 0 },
  savedForLater: { type: Boolean, default: undefined },
}, { timestamps: true });
export const Customer = model('Customer', customerSchema);

const sellerSchema = new Schema({
  user: { type: Schema.Types.ObjectId, ref: 'User', required: true, unique: true },
  businessName: { type: String, required: true, trim: true },
  businessType: String, registrationNumber: String, taxId: String,
  contactPhone: String, businessAddress: String,
  verificationDocs: [{ name: String, url: String }],
  status: { type: String, enum: ['pending', 'approved', 'rejected', 'suspended'], default: 'pending', index: true },
  rejectionReason: String,
  commissionRate: { type: Number, min: 0, max: 100 }, // overrides platform default when set
  payoutMethod: { type: { type: String }, accountName: String, accountNumber: String, bankName: String },
  approvedAt: Date,
}, { timestamps: true });
export const Seller = model('Seller', sellerSchema);

const storeSchema = new Schema({
  seller: { type: Schema.Types.ObjectId, ref: 'Seller', required: true, unique: true },
  name: { type: String, required: true }, slug: { type: String, required: true, unique: true },
  description: String, logo: String, banner: String, themeColor: String,
  policies: { shipping: String, returns: String },
  socials: { website: String, facebook: String, instagram: String },
}, { timestamps: true });
export const SellerStore = model('SellerStore', storeSchema);

const roleSchema = new Schema({
  name: { type: String, required: true, unique: true }, description: String,
  permissions: { type: [String], default: [] }, isSystem: { type: Boolean, default: false },
}, { timestamps: true });
export const Role = model('Role', roleSchema);
