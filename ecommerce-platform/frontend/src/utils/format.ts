let currency = 'USD';
export const setCurrency = (c?: string) => { if (c) currency = c; };
export const getCurrency = () => currency;
export function money(n: number | null | undefined, cur?: string) {
  const v = Number(n ?? 0);
  try { return new Intl.NumberFormat(undefined, { style: 'currency', currency: cur || currency, maximumFractionDigits: 2 }).format(v); } catch { return `${cur || currency} ${v.toFixed(2)}`; }
}
export const dateShort = (d?: string | Date | null) => (d ? new Date(d).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' }) : '—');
export const dateTime = (d?: string | Date | null) => (d ? new Date(d).toLocaleString(undefined, { year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : '—');
export const cn = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(' ');
export const titleCase = (s?: string) => (s ?? '').replace(/_/g, ' ').replace(/\b\w/g, (m) => m.toUpperCase());
export const img = (u?: string) => (!u ? '' : u.startsWith('/uploads') ? u : u);
export const debounce = <T extends (...a: never[]) => void>(fn: T, ms = 300) => { let t: ReturnType<typeof setTimeout>; return (...a: Parameters<T>) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; };
