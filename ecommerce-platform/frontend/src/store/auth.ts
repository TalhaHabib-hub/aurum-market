import { create } from 'zustand';
import { api, get, post, setAccessToken, refreshAccessToken, setAuthLostHandler } from '@/services/api';
import type { User } from '@/types';
import { connectSocket, disconnectSocket } from '@/services/socket';

interface AuthState {
  user: User | null; ready: boolean;
  bootstrap: () => Promise<void>;
  login: (email: string, password: string) => Promise<User>;
  register: (body: Record<string, unknown>, seller?: boolean) => Promise<User>;
  logout: () => Promise<void>;
  setUser: (u: User) => void;
}
export const useAuth = create<AuthState>((set) => ({
  user: null, ready: false,
  bootstrap: async () => {
    try {
      const t = await refreshAccessToken();
      if (t) { const { user } = await get<{ user: User }>('/auth/me'); set({ user }); connectSocket(t); }
    } catch { setAccessToken(null); }
    set({ ready: true });
  },
  login: async (email, password) => { const d = await post<{ accessToken: string; user: User }>('/auth/login', { email, password }); setAccessToken(d.accessToken); set({ user: d.user }); connectSocket(d.accessToken); return d.user; },
  register: async (body, seller) => { const d = await post<{ accessToken: string; user: User }>(seller ? '/auth/register-seller' : '/auth/register', body); setAccessToken(d.accessToken); set({ user: d.user }); connectSocket(d.accessToken); return d.user; },
  logout: async () => { try { await post('/auth/logout'); } catch { /* ignore */ } setAccessToken(null); disconnectSocket(); set({ user: null }); },
  setUser: (user) => set({ user }),
}));
setAuthLostHandler(() => { setAccessToken(null); disconnectSocket(); useAuth.setState({ user: null }); });
void api;
export const homeFor = (role?: string) => ({ admin: '/admin', support: '/admin/tickets', seller: '/seller', delivery: '/delivery', customer: '/account' } as Record<string, string>)[role ?? ''] ?? '/';
