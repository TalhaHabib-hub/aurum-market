import { create } from 'zustand';
import { get } from '@/services/api';
import { setCurrency } from '@/utils/format';
interface S { settings: Record<string, any>; gatewayConfigured: boolean; loaded: boolean; load: () => Promise<void> }
export const useSettings = create<S>((set) => ({
  settings: {}, gatewayConfigured: false, loaded: false,
  load: async () => { try { const d = await get<{ settings: Record<string, any>; gatewayConfigured: boolean }>('/settings/public'); setCurrency(d.settings['store.currency']); set({ settings: d.settings, gatewayConfigured: d.gatewayConfigured, loaded: true }); } catch { set({ loaded: true }); } },
}));
export const storeName = () => useSettings.getState().settings['store.name'] || 'Aurum Market';
