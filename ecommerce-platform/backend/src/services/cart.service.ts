import { Cart, Product, ProductVariant, Inventory, Wishlist } from '../models/index.js';
import { AppError, badRequest, notFound } from '../utils/errors.js';
import { priceCart } from './pricing.service.js';

type Owner = { userId?: string; guestId?: string };
export async function getCart(o: Owner, create = true) {
  const filter = o.userId ? { user: o.userId } : o.guestId ? { guestId: o.guestId } : null;
  if (!filter) throw new AppError(400, 'Missing cart identity: sign in or send an X-Guest-Id header', 'no_cart_owner');
  let cart = await Cart.findOne(filter);
  if (!cart && create) { try { cart = await Cart.create(o.userId ? { user: o.userId, items: [] } : { guestId: o.guestId, items: [] }); } catch { cart = await Cart.findOne(filter); } }
  return cart;
}
async function availableFor(productId: string, variantId?: string | null) {
  const inv = await Inventory.findOne({ product: productId, variant: variantId || null }).lean();
  return inv ? Math.max(0, inv.onHand - inv.reserved) : 0;
}
export async function addItem(o: Owner, input: { productId: string; variantId?: string | null; quantity: number }) {
  const p = await Product.findOne({ _id: input.productId, status: { $in: ['active', 'out_of_stock'] } }).select('hasVariants status').lean();
  if (!p) throw notFound('Product not available');
  if (p.hasVariants && !input.variantId) throw badRequest('Please choose an option (size, color...)');
  if (input.variantId && !(await ProductVariant.exists({ _id: input.variantId, product: input.productId, isActive: true }))) throw badRequest('Invalid option');
  const avail = await availableFor(input.productId, input.variantId);
  const cart = (await getCart(o))!;
  const ex = cart.items.find((i) => String(i.product) === input.productId && String(i.variant ?? '') === String(input.variantId ?? ''));
  const want = (ex && !ex.savedForLater ? ex.quantity : 0) + input.quantity;
  if (avail < 1) throw new AppError(409, 'This item is out of stock', 'out_of_stock');
  const qty = Math.min(want, avail, 99);
  if (ex) { ex.quantity = qty; ex.savedForLater = false; } else cart.items.push({ product: input.productId, variant: input.variantId || null, quantity: qty, savedForLater: false } as never);
  await cart.save();
  return { cart, capped: want > qty ? `Only ${avail} available` : undefined };
}
export async function updateItem(o: Owner, itemId: string, patch: { quantity?: number; savedForLater?: boolean }) {
  const cart = (await getCart(o))!; const it = cart.items.id(itemId); if (!it) throw notFound('Cart item not found');
  if (patch.quantity !== undefined) {
    if (patch.quantity <= 0) it.deleteOne(); else { const avail = await availableFor(String(it.product), it.variant ? String(it.variant) : null); if (patch.quantity > avail) throw new AppError(409, `Only ${avail} available`, 'out_of_stock'); it.quantity = Math.min(99, patch.quantity); }
  }
  if (patch.savedForLater !== undefined && !it.$isDeleted()) it.savedForLater = patch.savedForLater;
  await cart.save(); return cart;
}
export async function removeItem(o: Owner, itemId: string) { const cart = (await getCart(o))!; const it = cart.items.id(itemId); if (!it) throw notFound('Cart item not found'); it.deleteOne(); await cart.save(); return cart; }
export async function setCoupon(o: Owner, code?: string) { const cart = (await getCart(o))!; cart.couponCode = code ? code.toUpperCase() : undefined; await cart.save(); return cart; }
export async function clearCart(o: Owner) { const cart = await getCart(o, false); if (cart) { cart.items.splice(0); cart.couponCode = undefined; await cart.save(); } }
/** Fully priced view of the cart: what the customer sees is exactly what checkout will charge. */
export async function cartView(o: Owner, opts: { shippingMethodId?: string; address?: any } = {}) {
  const cart = await getCart(o, true); const items = cart!.items;
  const toInput = (list: any[]) => list.map((i) => ({ productId: String(i.product), variantId: i.variant ? String(i.variant) : null, quantity: i.quantity }));
  const active = items.filter((i) => !i.savedForLater), saved = items.filter((i) => i.savedForLater);
  const priced = await priceCart(toInput(active), { userId: o.userId, couponCode: cart!.couponCode ?? undefined, address: opts.address, shippingMethodId: opts.shippingMethodId });
  const savedPriced = saved.length ? await priceCart(toInput(saved), {}) : null;
  const attach = (lines: typeof priced.lines, src: any[]) => lines.map((l) => ({ ...l, costPrice: undefined, itemId: String(src.find((i: any) => String(i.product) === l.productId && String(i.variant ?? '') === String(l.variantId ?? ''))?._id) }));
  return { ...priced, lines: attach(priced.lines, active), savedForLater: savedPriced ? attach(savedPriced.lines, saved) : [], couponCode: cart!.couponCode ?? null };
}
export async function wishlistOf(userId: string) { return (await Wishlist.findOneAndUpdate({ user: userId }, { $setOnInsert: { products: [] } }, { upsert: true, new: true }))!; }
