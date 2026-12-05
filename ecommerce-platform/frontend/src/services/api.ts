import axios, { AxiosError, AxiosRequestConfig } from 'axios';

/** Access token lives in memory only (never localStorage) — the refresh token is an httpOnly cookie. */
let accessToken: string | null = null;
let onAuthLost: (() => void) | null = null;
export const setAccessToken = (t: string | null) => { accessToken = t; };
export const getAccessToken = () => accessToken;
export const setAuthLostHandler = (fn: () => void) => { onAuthLost = fn; };

const guestKey = 'guest_id';
export function guestId() {
  try { let g = localStorage.getItem(guestKey); if (!g) { g = crypto.randomUUID(); localStorage.setItem(guestKey, g); } return g; } catch { return 'guest-' + 'x'.repeat(16); }
}
export const api = axios.create({ baseURL: '/api', withCredentials: true, timeout: 30000 });
api.interceptors.request.use((cfg) => {
  if (accessToken) cfg.headers.Authorization = `Bearer ${accessToken}`;
  cfg.headers['X-Guest-Id'] = guestId();
  return cfg;
});
let refreshing: Promise<string | null> | null = null;
export async function refreshAccessToken(): Promise<string | null> {
  refreshing ??= axios.post('/api/auth/refresh', {}, { withCredentials: true }).then((r) => { accessToken = r.data.accessToken; return r.data as never; }).then((d: { accessToken: string }) => d.accessToken).catch(() => { accessToken = null; return null; }).finally(() => { setTimeout(() => { refreshing = null; }, 0); });
  return refreshing;
}
api.interceptors.response.use((r) => r, async (error: AxiosError) => {
  const cfg = error.config as (AxiosRequestConfig & { _retry?: boolean }) | undefined;
  const isAuthCall = cfg?.url?.startsWith('/auth/');
  if (error.response?.status === 401 && cfg && !cfg._retry && !isAuthCall && accessToken) {
    cfg._retry = true;
    const t = await refreshAccessToken();
    if (t) { cfg.headers = { ...(cfg.headers as object), Authorization: `Bearer ${t}` } as never; return api(cfg); }
    onAuthLost?.();
  }
  return Promise.reject(error);
});
export function errMsg(e: unknown, fallback = 'Something went wrong. Please try again.'): string {
  const ax = e as AxiosError<{ error?: { message?: string; details?: { path: string; message: string }[] } }>;
  const d = ax?.response?.data?.error;
  if (d?.details?.length && Array.isArray(d.details)) return `${d.message}: ${d.details.map((x) => `${x.path ? x.path + ' ' : ''}${x.message}`).slice(0, 3).join('; ')}`;
  if (d?.message) return d.message;
  if (ax?.code === 'ECONNABORTED') return 'The request timed out.';
  if (ax && !ax.response) return 'Cannot reach the server. Check your connection.';
  return fallback;
}
export const get = async <T>(url: string, params?: object) => (await api.get<T>(url, { params })).data;
export const post = async <T>(url: string, body?: unknown) => (await api.post<T>(url, body)).data;
export const put = async <T>(url: string, body?: unknown) => (await api.put<T>(url, body)).data;
export const patch = async <T>(url: string, body?: unknown) => (await api.patch<T>(url, body)).data;
export const del = async <T>(url: string) => (await api.delete<T>(url)).data;
export async function download(url: string, filename: string, params?: object) {
  const r = await api.get(url, { params, responseType: 'blob' });
  const a = document.createElement('a'); a.href = URL.createObjectURL(r.data); a.download = filename; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
export async function uploadFiles(files: File[]): Promise<string[]> {
  const fd = new FormData(); files.forEach((f) => fd.append('files', f));
  const r = await api.post<{ files: { url: string }[] }>('/uploads', fd, { headers: { 'Content-Type': 'multipart/form-data' } });
  return r.data.files.map((f) => f.url);
}
