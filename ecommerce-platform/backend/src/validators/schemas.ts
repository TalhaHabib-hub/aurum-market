import { z } from 'zod';
const id = z.string().regex(/^[a-f\d]{24}$/i, 'Invalid id');
const money = z.coerce.number().min(0).max(1e9);
const str = (max = 200) => z.string().trim().max(max);
export const idParam = z.object({ id });
export const password = z.string().min(8, 'Min 8 characters').max(128).regex(/[A-Za-z]/, 'Must contain a letter').regex(/\d/, 'Must contain a number');
export const registerSchema = z.object({ name: str(120).min(2), email: z.string().trim().email().max(200), password, phone: str(30).optional() });
export const sellerRegisterSchema = registerSchema.extend({ businessName: str(150).min(2), contactPhone: str(30).optional(), businessAddress: str(300).optional(), registrationNumber: str(80).optional(), taxId: str(80).optional() });
export const loginSchema = z.object({ email: z.string().trim().email(), password: z.string().min(1).max(128) });
export const forgotSchema = z.object({ email: z.string().trim().email() });
export const resetSchema = z.object({ token: z.string().min(10), password });
export const changePasswordSchema = z.object({ currentPassword: z.string().min(1), newPassword: password });
export const profileSchema = z.object({ name: str(120).min(2).optional(), phone: str(30).optional(), avatar: str(500).optional() });
export const addressSchema = z.object({ label: str(40).optional(), fullName: str(120).min(2), phone: str(30).min(5), line1: str(200).min(2), line2: str(200).optional(), city: str(80).min(1), state: str(80).optional(), postalCode: str(20).optional(), country: str(2).default('PK'), isDefaultShipping: z.boolean().optional(), isDefaultBilling: z.boolean().optional() });
export const cartAddSchema = z.object({ productId: id, variantId: id.nullish(), quantity: z.coerce.number().int().min(1).max(99).default(1) });
export const cartUpdateSchema = z.object({ quantity: z.coerce.number().int().min(1).max(99).optional(), savedForLater: z.boolean().optional() });
export const couponApplySchema = z.object({ code: str(40).optional() });
export const quoteSchema = z.object({ addressId: id.optional(), address: addressSchema.partial().optional(), shippingMethodId: id.optional(), couponCode: str(40).optional() });
export const placeOrderSchema = z.object({ addressId: id.optional(), address: addressSchema.partial().optional(), billingAddressId: id.optional(), billingAddress: addressSchema.partial().optional(), billingSameAsShipping: z.boolean().optional(), shippingMethodId: id, paymentMethod: z.enum(['cod', 'bank_transfer', 'gateway', 'wallet']), couponCode: str(40).optional(), notes: str(500).optional(), idempotencyKey: str(80).optional() }).strict();
export const reasonSchema = z.object({ reason: str(500).optional() });
export const returnSchema = z.object({ subOrderId: id.optional(), reason: str(500).min(3), note: str(1000).optional() });
export const reviewSchema = z.object({ rating: z.coerce.number().int().min(1).max(5), title: str(120).optional(), body: str(3000).optional(), images: z.array(str(500)).max(5).optional() });
export const bankProofSchema = z.object({ reference: str(100).min(3), note: str(500).optional() });
export const ticketCreateSchema = z.object({ subject: str(200).min(3), category: z.enum(['order', 'payment', 'return', 'refund', 'product', 'account', 'complaint', 'other']).default('other'), orderId: id.optional(), message: str(4000).min(3) });
export const ticketMessageSchema = z.object({ body: str(4000).min(1), internal: z.boolean().optional() });
export const ticketUpdateSchema = z.object({ status: z.enum(['open', 'in_progress', 'waiting_customer', 'resolved', 'closed']).optional(), priority: z.enum(['low', 'normal', 'high', 'urgent']).optional(), assignedTo: id.nullable().optional(), resolution: str(2000).optional() });
export const productSchema = z.object({
  title: str(200).min(2), description: z.string().max(20000).optional(), shortDescription: str(400).optional(), sku: str(60).min(2), category: id, brand: id.nullish(),
  price: money, salePrice: money.nullish(), costPrice: money.optional(),
  images: z.array(z.object({ url: str(600), alt: str(200).optional() })).max(12).optional(), videos: z.array(z.object({ url: str(600), title: str(150).optional() })).max(3).optional(),
  attributes: z.array(z.object({ name: str(80), value: str(200) })).max(40).optional(), weight: money.optional(),
  dimensions: z.object({ length: money.optional(), width: money.optional(), height: money.optional() }).optional(),
  shipping: z.object({ freeShipping: z.boolean().optional(), handlingDays: z.coerce.number().int().min(0).max(60).optional(), note: str(300).optional() }).optional(),
  seoTitle: str(200).optional(), seoDescription: str(400).optional(), tags: z.array(str(40)).max(20).optional(),
  status: z.enum(['draft', 'pending_approval', 'active', 'rejected', 'out_of_stock', 'archived']).optional(),
  stock: z.coerce.number().int().min(0).max(1e7).optional(), lowStockThreshold: z.coerce.number().int().min(0).max(1e5).optional(), optionNames: z.array(str(40)).max(4).optional(),
  variants: z.array(z.object({ sku: str(60).min(2), options: z.record(str(80)), price: money.optional(), salePrice: money.nullish(), costPrice: money.optional(), image: str(600).optional(), stock: z.coerce.number().int().min(0).optional(), lowStockThreshold: z.coerce.number().int().min(0).optional() })).max(100).optional(),
}).strict();
export const productPatchSchema = productSchema.partial();
export const bulkProductSchema = z.object({ ids: z.array(id).min(1).max(500), action: z.enum(['status', 'delete', 'category', 'price_percent']), status: z.string().optional(), category: id.optional(), percent: z.coerce.number().min(-90).max(500).optional() });
export const moderateSchema = z.object({ decision: z.enum(['approve', 'reject']), reason: str(500).optional() });
export const inventoryAdjustSchema = z.object({ delta: z.coerce.number().int().optional(), set: z.coerce.number().int().min(0).optional(), reason: str(300).optional() }).refine((v) => v.delta !== undefined || v.set !== undefined, 'delta or set required');
export const statusSchema = z.object({ status: z.string(), note: str(500).optional() });
export const refundActionSchema = z.object({ action: z.enum(['approve', 'reject', 'receive', 'pay']), note: str(500).optional() });
export const sellerProfileSchema = z.object({ businessName: str(150).optional(), contactPhone: str(30).optional(), businessAddress: str(300).optional(), registrationNumber: str(80).optional(), taxId: str(80).optional(), payoutMethod: z.object({ type: str(40).optional(), accountName: str(120).optional(), accountNumber: str(60).optional(), bankName: str(100).optional() }).optional() });
export const storeSchema = z.object({ name: str(150).optional(), description: str(2000).optional(), logo: str(600).optional(), banner: str(600).optional(), themeColor: str(20).optional(), policies: z.object({ shipping: str(2000).optional(), returns: str(2000).optional() }).optional(), socials: z.object({ website: str(300).optional(), facebook: str(300).optional(), instagram: str(300).optional() }).optional() });
export const payoutRequestSchema = z.object({ amount: money.optional() });
export const sellerDecisionSchema = z.object({ decision: z.enum(['approve', 'reject', 'suspend', 'reinstate']), reason: str(500).optional(), commissionRate: z.coerce.number().min(0).max(100).optional() });
export const userAdminSchema = z.object({ status: z.enum(['active', 'suspended']).optional(), role: z.enum(['customer', 'admin', 'seller', 'delivery', 'support']).optional(), extraPermissions: z.array(str(60)).optional(), name: str(120).optional() });
export const staffCreateSchema = z.object({ name: str(120).min(2), email: z.string().email(), password, role: z.enum(['admin', 'delivery', 'support']), phone: str(30).optional() });
export const assignSchema = z.object({ staffId: id });
export const deliveryUpdateSchema = z.object({ status: z.enum(['picked_up', 'in_transit', 'out_for_delivery', 'delivered', 'failed']), note: str(300).optional(), location: str(200).optional(), receivedBy: str(120).optional(), failedReason: str(300).optional() });
export const webhookSchema = z.object({ eventId: z.string().min(3), type: z.enum(['payment.succeeded', 'payment.failed']), reference: z.string().min(3), providerRef: z.string().optional(), amount: z.coerce.number(), currency: z.string().optional() });
export const mockPaySchema = z.object({ reference: z.string().min(3), outcome: z.enum(['success', 'failure']) });
export const settingsSchema = z.record(z.union([z.string(), z.number(), z.boolean()]));
export const newsletterSchema = z.object({ email: z.string().trim().email() });
export const couponSchema = z.object({ code: str(40).min(3), description: str(300).optional(), type: z.enum(['percent', 'fixed', 'free_shipping']), value: money.default(0), minOrderValue: money.default(0), maxDiscount: money.default(0), startsAt: z.coerce.date().nullish(), endsAt: z.coerce.date().nullish(), usageLimit: z.coerce.number().int().min(0).default(0), perUserLimit: z.coerce.number().int().min(0).default(0), isActive: z.boolean().default(true), appliesTo: z.object({ categories: z.array(id).optional(), products: z.array(id).optional() }).optional() }).refine((v) => v.type !== 'percent' || v.value <= 100, 'Percent cannot exceed 100');
export const roleSchema = z.object({ name: str(40).min(2), description: str(200).optional(), permissions: z.array(str(60)) });
