import { create } from 'zustand';
export interface ToastItem { id: number; type: 'success' | 'error' | 'info'; message: string }
interface S { items: ToastItem[]; push: (type: ToastItem['type'], message: string) => void; dismiss: (id: number) => void }
let n = 0;
export const useToast = create<S>((set) => ({
  items: [],
  push: (type, message) => { const id = ++n; set((s) => ({ items: [...s.items.slice(-3), { id, type, message }] })); setTimeout(() => set((s) => ({ items: s.items.filter((i) => i.id !== id) })), 4500); },
  dismiss: (id) => set((s) => ({ items: s.items.filter((i) => i.id !== id) })),
}));
export const toast = { success: (m: string) => useToast.getState().push('success', m), error: (m: string) => useToast.getState().push('error', m), info: (m: string) => useToast.getState().push('info', m) };
