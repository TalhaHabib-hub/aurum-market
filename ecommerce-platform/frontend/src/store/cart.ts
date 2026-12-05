import { create } from 'zustand';
import { get, post, patch, del, errMsg } from '@/services/api';
import type { CartView } from '@/types';
import { toast } from './toast';

interface CartState {
  cart: CartView | null; loading: boolean; count: number;
  load: () => Promise<void>;
  add: (productId: string, quantity?: number, variantId?: string | null) => Promise<boolean>;
  setQty: (itemId: string, quantity: number) => Promise<void>;
  save: (itemId: string, saved: boolean) => Promise<void>;
  remove: (itemId: string) => Promise<void>;
  coupon: (code?: string) => Promise<boolean>;
  reset: () => void;
}
const countOf = (c: CartView | null) => (c?.lines ?? []).reduce((s, l) => s + l.quantity, 0);
export const useCart = create<CartState>((set, getS) => {
  const apply = (c: CartView) => set({ cart: c, count: countOf(c) });
  const wrap = async (fn: () => Promise<CartView>, okMsg?: string) => { try { const c = await fn(); apply(c); if (c.notice) toast.info(c.notice); else if (okMsg) toast.success(okMsg); return true; } catch (e) { toast.error(errMsg(e)); return false; } };
  return {
    cart: null, loading: false, count: 0,
    load: async () => { set({ loading: true }); try { apply(await get<CartView>('/cart')); } catch { /* keep old */ } set({ loading: false }); },
    add: (productId, quantity = 1, variantId) => wrap(() => post<CartView>('/cart/items', { productId, quantity, variantId: variantId ?? null }), 'Added to cart'),
    setQty: async (itemId, quantity) => { await wrap(() => patch<CartView>(`/cart/items/${itemId}`, { quantity })); },
    save: async (itemId, saved) => { await wrap(() => patch<CartView>(`/cart/items/${itemId}`, { savedForLater: saved })); },
    remove: async (itemId) => { await wrap(() => del<CartView>(`/cart/items/${itemId}`)); },
    coupon: (code) => wrap(() => (code ? post<CartView>('/cart/coupon', { code }) : del<CartView>('/cart/coupon')), code ? 'Coupon applied' : 'Coupon removed'),
    reset: () => set({ cart: null, count: 0 }),
  };
});
void ((): void => { /* keep getS referenced for devtools */ })();
