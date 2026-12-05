import { create } from 'zustand';
import { get, post, del } from '@/services/api';
import { toast } from './toast';
interface S { ids: Set<string>; load: () => Promise<void>; toggle: (id: string) => Promise<void>; clear: () => void }
export const useWishlist = create<S>((set, getS) => ({
  ids: new Set(),
  load: async () => { try { const d = await get<{ items: { _id: string }[] }>('/me/wishlist'); set({ ids: new Set(d.items.map((p) => p._id)) }); } catch { /* ignore */ } },
  toggle: async (id) => {
    const has = getS().ids.has(id); const next = new Set(getS().ids); has ? next.delete(id) : next.add(id); set({ ids: next });
    try { has ? await del(`/me/wishlist/${id}`) : await post(`/me/wishlist/${id}`); toast.success(has ? 'Removed from wishlist' : 'Saved to wishlist'); }
    catch { const back = new Set(getS().ids); has ? back.add(id) : back.delete(id); set({ ids: back }); toast.error('Could not update wishlist'); }
  },
  clear: () => set({ ids: new Set() }),
}));
