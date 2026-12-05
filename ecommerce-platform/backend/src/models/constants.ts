export const ROLES = ['customer', 'admin', 'seller', 'delivery', 'support'] as const;
export type RoleName = (typeof ROLES)[number];
export const PRODUCT_STATUS = ['draft', 'pending_approval', 'active', 'rejected', 'out_of_stock', 'archived'] as const;
export const ORDER_STATUS = ['pending', 'confirmed', 'processing', 'packed', 'shipped', 'out_for_delivery', 'delivered', 'cancelled', 'return_requested', 'returned', 'refunded'] as const;
export type OrderStatus = (typeof ORDER_STATUS)[number];
export const PAYMENT_METHODS = ['cod', 'bank_transfer', 'gateway', 'wallet'] as const;
export const PAYMENT_STATUS = ['pending', 'authorized', 'paid', 'failed', 'refunded', 'partially_refunded'] as const;
export const SHIPMENT_STATUS = ['pending_pickup', 'picked_up', 'in_transit', 'out_for_delivery', 'delivered', 'failed', 'returned'] as const;
/** Allowed seller/admin driven transitions for a seller sub-order. */
export const ORDER_TRANSITIONS: Record<string, string[]> = {
  pending: ['confirmed', 'cancelled'],
  confirmed: ['processing', 'cancelled'],
  processing: ['packed', 'cancelled'],
  packed: ['shipped', 'cancelled'],
  shipped: ['out_for_delivery', 'delivered'],
  out_for_delivery: ['delivered'],
  delivered: ['return_requested'],
  return_requested: ['returned', 'delivered'],
  returned: ['refunded'],
  cancelled: [],
  refunded: [],
};
/** Every permission string used by requirePermission(). 'admin' holds '*'. */
export const ALL_PERMISSIONS = [
  'users.manage', 'sellers.manage', 'products.manage', 'products.approve', 'categories.manage', 'brands.manage', 'inventory.manage',
  'orders.manage', 'payments.manage', 'refunds.manage', 'coupons.manage', 'promotions.manage', 'banners.manage', 'shipping.manage',
  'commissions.manage', 'reviews.manage', 'tickets.manage', 'settings.manage', 'roles.manage', 'reports.view', 'audit.view', 'cost.view',
  'tickets.handle', 'refunds.assist',
] as const;
export const DEFAULT_ROLE_PERMISSIONS: Record<string, string[]> = {
  admin: ['*'],
  seller: [],
  customer: [],
  delivery: [],
  support: ['tickets.handle', 'refunds.assist', 'orders.view'],
};
