export type Role = 'customer' | 'admin' | 'seller' | 'delivery' | 'support';
export interface User { id: string; name: string; email: string; role: Role; phone?: string; avatar?: string; emailVerified?: boolean; permissions?: string[]; seller?: { id: string; status: string; businessName: string; rejectionReason?: string; storeSlug?: string } }
export interface Money { currency?: string }
export interface Product {
  _id: string; title: string; slug: string; sku: string; description?: string; shortDescription?: string; price: number; salePrice?: number | null; finalPrice: number; displayPrice: number; onSale: boolean; discountPercent: number;
  images: { url: string; alt?: string }[]; status: string; stockTotal: number; inStock: boolean; ratingAvg: number; ratingCount: number; soldCount: number; hasVariants: boolean; optionNames?: string[];
  category?: { _id: string; name: string; slug: string }; brand?: { _id: string; name: string; slug: string; logo?: string } | null; store?: { name: string; slug: string; logo?: string } | null; seller?: string | null;
  attributes?: { name: string; value: string }[]; tags?: string[]; variants?: Variant[]; available?: number; weight?: number; costPrice?: number; rejectionReason?: string; createdAt?: string;
}
export interface Variant { id: string; sku: string; options: Record<string, string>; price: number; displayPrice: number; image?: string; available: number }
export interface Meta { total: number; page: number; limit: number; pages: number }
export interface Paged<T> { items: T[]; meta: Meta }
export interface CartLine { slug?: string; issue?: string; listPrice?: number; lineTotal?: number; productId: string; variantId?: string | null; itemId: string; title: string; image?: string; sku: string; quantity: number; unitPrice: number; lineSubtotal: number; options?: Record<string, string>; available?: number; sellerId?: string | null; storeName?: string }
export interface CartView {
  lines: CartLine[]; savedForLater: CartLine[]; subtotal: number; promotionSavings: number; couponDiscount: number; shippingFee: number; tax: number; total: number; currency: string; issues: string[];
  coupon?: { code?: string; valid?: boolean; message?: string; discount?: number } | null; couponCode: string | null; notice?: string; freeShippingRemaining?: number;
}
export interface Address { _id: string; label?: string; fullName: string; phone: string; line1: string; line2?: string; city: string; state?: string; postalCode?: string; country: string; isDefaultShipping?: boolean }
export interface Order {
  _id: string; orderNumber: string; status: string; paymentMethod: string; paymentStatus: string; subtotal: number; shippingFee: number; tax: number; total: number; couponDiscount: number; promotionDiscount: number; currency: string; placedAt: string;
  shippingAddress?: Address; history?: { status: string; note?: string; at: string }[]; items?: { title: string; image?: string; quantity: number }[]; email?: string; customer?: { name: string; email: string; phone?: string } | string;
}
export interface Category { _id: string; id?: string; name: string; slug: string; image?: string; parent?: string | null; productCount?: number; children?: Category[]; description?: string }
export interface Brand { _id: string; name: string; slug: string; logo?: string }
export interface Banner { _id: string; title: string; subtitle?: string; image?: string; ctaLabel?: string; link?: string; position: string }
