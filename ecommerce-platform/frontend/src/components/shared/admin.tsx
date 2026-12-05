import { ReactNode, useEffect, useState } from 'react';
import { Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { ArrowDownRight, ArrowUpRight, Search } from 'lucide-react';
import { Button, EmptyState, ErrorState, Input, Skeleton, Pagination } from '@/components/ui';
import { cn, money } from '@/utils/format';
import type { Meta } from '@/types';

export interface Column<T> { key: string; header: string; render?: (row: T) => ReactNode; className?: string; hideOnMobile?: boolean }
export function DataTable<T extends { _id?: string }>({ rows, columns, loading, error, onRetry, selectable, selected, onSelect, empty, onRowClick, meta, onPage }: {
  rows?: T[]; columns: Column<T>[]; loading?: boolean; error?: string | null; onRetry?: () => void; selectable?: boolean; selected?: Set<string>; onSelect?: (s: Set<string>) => void; empty?: ReactNode; onRowClick?: (r: T) => void; meta?: Meta; onPage?: (p: number) => void;
}) {
  if (error) return <ErrorState message={error} onRetry={onRetry} />;
  const all = !!rows?.length && rows.every((r) => selected?.has(String(r._id)));
  const toggle = (id: string) => { const n = new Set(selected); n.has(id) ? n.delete(id) : n.add(id); onSelect?.(n); };
  return (
    <div className="card overflow-hidden">
      <div className="overflow-x-auto">
        <table className="w-full min-w-[640px] text-left">
          <thead className="border-b border-primary-100 bg-warm-100"><tr>
            {selectable && <th className="w-10 px-4"><input type="checkbox" aria-label="Select all rows" checked={all} onChange={() => onSelect?.(all ? new Set() : new Set(rows!.map((r) => String(r._id))))} className="h-4 w-4 accent-[#102A43]" /></th>}
            {columns.map((c) => <th key={c.key} className={cn('th', c.hideOnMobile && 'hidden md:table-cell', c.className)}>{c.header}</th>)}
          </tr></thead>
          <tbody className="divide-y divide-primary-100">
            {loading ? Array.from({ length: 6 }).map((_, i) => <tr key={i}>{selectable && <td className="px-4" />}{columns.map((c) => <td key={c.key} className="td"><Skeleton className="h-4 w-full" /></td>)}</tr>)
              : rows?.map((r, i) => (
                <tr key={r._id ?? i} onClick={() => onRowClick?.(r)} className={cn('transition hover:bg-warm-100', onRowClick && 'cursor-pointer', selected?.has(String(r._id)) && 'bg-gold-50/60')}>
                  {selectable && <td className="px-4" onClick={(e) => e.stopPropagation()}><input type="checkbox" aria-label="Select row" checked={!!selected?.has(String(r._id))} onChange={() => toggle(String(r._id))} className="h-4 w-4 accent-[#102A43]" /></td>}
                  {columns.map((c) => <td key={c.key} className={cn('td', c.hideOnMobile && 'hidden md:table-cell', c.className)}>{c.render ? c.render(r) : String((r as Record<string, unknown>)[c.key] ?? '—')}</td>)}
                </tr>))}
          </tbody>
        </table>
      </div>
      {!loading && !rows?.length && <div className="p-6">{empty ?? <EmptyState title="Nothing here yet" />}</div>}
      {meta && onPage && <div className="border-t border-primary-100 px-4 pb-4"><Pagination meta={meta} onPage={onPage} /><p className="mt-2 text-center text-xs text-ink">{meta.total} total</p></div>}
    </div>
  );
}
/** Dark action bar that appears when rows are selected (bulk operations). */
export function BulkBar({ count, onClear, children }: { count: number; onClear: () => void; children: ReactNode }) {
  if (!count) return null;
  return <div role="region" aria-label="Bulk actions" className="mb-3 flex flex-wrap items-center gap-2 rounded-xl bg-navy px-4 py-2.5 text-sm text-white shadow-pop"><span className="font-semibold">{count} selected</span><span className="mx-1 h-5 w-px bg-white/20" />{children}<button onClick={onClear} className="ml-auto text-xs text-primary-200 hover:text-white">Clear</button></div>;
}
export const FilterBar = ({ q, onQ, placeholder = 'Search…', children }: { q: string; onQ: (v: string) => void; placeholder?: string; children?: ReactNode }) => (
  <div className="mb-4 flex flex-wrap items-center gap-2"><div className="relative min-w-52 flex-1 sm:max-w-sm"><Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-primary-300" /><Input value={q} onChange={(e) => onQ(e.target.value)} placeholder={placeholder} aria-label={placeholder} className="!pl-9" /></div>{children}</div>
);
export function Stat({ label, value, delta, icon, tone = 'navy' }: { label: string; value: ReactNode; delta?: number | null; icon?: ReactNode; tone?: 'navy' | 'gold' | 'green' | 'red' }) {
  const tones = { navy: 'bg-primary text-white', gold: 'bg-gold text-navy', green: 'bg-emerald-600 text-white', red: 'bg-red-500 text-white' };
  return (
    <div className="card flex items-center gap-4 p-5"><div className={cn('grid h-12 w-12 shrink-0 place-items-center rounded-xl', tones[tone])}>{icon}</div>
      <div className="min-w-0"><p className="truncate text-xs font-semibold uppercase tracking-wide text-ink">{label}</p><p className="truncate text-2xl font-bold text-primary">{value}</p>{delta !== undefined && delta !== null && <p className={cn('flex items-center text-xs font-medium', delta >= 0 ? 'text-emerald-600' : 'text-red-600')}>{delta >= 0 ? <ArrowUpRight className="h-3 w-3" /> : <ArrowDownRight className="h-3 w-3" />}{Math.abs(delta)}%</p>}</div></div>
  );
}
const NAVY = '#102A43', GOLD = '#D4AF37', PALETTE = ['#102A43', '#D4AF37', '#486581', '#B8962B', '#829AB1', '#725A1A', '#9FB3C8', '#334E68'];
export function RevenueChart({ data, height = 280 }: { data: { _id: string; revenue: number; orders: number }[]; height?: number }) {
  if (!data?.length) return <EmptyState title="No sales in this period" />;
  return (
    <div role="img" aria-label="Revenue over time"><ResponsiveContainer width="100%" height={height}><AreaChart data={data} margin={{ left: -10, right: 8, top: 8 }}>
      <defs><linearGradient id="rev" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor={GOLD} stopOpacity={0.45} /><stop offset="100%" stopColor={GOLD} stopOpacity={0} /></linearGradient></defs>
      <CartesianGrid strokeDasharray="3 3" stroke="#E9E4D8" vertical={false} /><XAxis dataKey="_id" tick={{ fontSize: 11, fill: '#52606D' }} tickLine={false} axisLine={false} /><YAxis tick={{ fontSize: 11, fill: '#52606D' }} tickLine={false} axisLine={false} width={50} />
      <Tooltip formatter={(v: number, n: string) => (n === 'revenue' ? money(v) : v)} contentStyle={{ borderRadius: 10, border: 'none', boxShadow: '0 8px 24px rgba(11,31,51,.15)' }} />
      <Area type="monotone" dataKey="revenue" stroke={NAVY} strokeWidth={2.5} fill="url(#rev)" /></AreaChart></ResponsiveContainer></div>
  );
}
export function SimpleBars({ data, x, y, height = 240, currency }: { data: Record<string, unknown>[]; x: string; y: string; height?: number; currency?: boolean }) {
  if (!data?.length) return <EmptyState title="No data yet" />;
  return <div role="img" aria-label={`${y} by ${x}`}><ResponsiveContainer width="100%" height={height}><BarChart data={data} margin={{ left: -10, right: 8 }}><CartesianGrid strokeDasharray="3 3" stroke="#E9E4D8" vertical={false} /><XAxis dataKey={x} tick={{ fontSize: 11, fill: '#52606D' }} tickLine={false} axisLine={false} /><YAxis tick={{ fontSize: 11, fill: '#52606D' }} tickLine={false} axisLine={false} width={50} /><Tooltip formatter={(v: number) => (currency ? money(v) : v)} contentStyle={{ borderRadius: 10, border: 'none' }} /><Bar dataKey={y} fill={NAVY} radius={[6, 6, 0, 0]} /></BarChart></ResponsiveContainer></div>;
}
export function Donut({ data, height = 220 }: { data: { name: string; value: number }[]; height?: number }) {
  if (!data?.length) return <EmptyState title="No data yet" />;
  return (<div><div role="img" aria-label="Distribution"><ResponsiveContainer width="100%" height={height}><PieChart><Pie data={data} dataKey="value" nameKey="name" innerRadius={55} outerRadius={85} paddingAngle={2}>{data.map((_, i) => <Cell key={i} fill={PALETTE[i % PALETTE.length]} />)}</Pie><Tooltip /></PieChart></ResponsiveContainer></div>
    <ul className="mt-2 grid grid-cols-2 gap-x-4 gap-y-1 text-xs">{data.map((d, i) => <li key={d.name} className="flex items-center gap-2"><span className="h-2.5 w-2.5 rounded-full" style={{ background: PALETTE[i % PALETTE.length] }} /><span className="truncate">{d.name}</span><span className="ml-auto font-semibold">{d.value}</span></li>)}</ul></div>);
}
export function RangePicker({ value, onChange }: { value: number; onChange: (d: number) => void }) {
  return <div className="inline-flex rounded-lg bg-white p-1 shadow-card" role="group" aria-label="Date range">{[[7, '7d'], [30, '30d'], [90, '90d'], [365, '1y']].map(([d, l]) => <button key={d} onClick={() => onChange(d as number)} aria-pressed={value === d} className={cn('rounded-md px-3 py-1.5 text-xs font-semibold', value === d ? 'bg-primary text-white' : 'text-primary hover:bg-primary-50')}>{l}</button>)}</div>;
}
export const rangeParams = (days: number) => ({ from: new Date(Date.now() - days * 864e5).toISOString(), to: new Date().toISOString(), granularity: days > 120 ? 'month' : 'day' });
export function useDebouncedValue<T>(v: T, ms = 350) { const [s, setS] = useState(v); useEffect(() => { const t = setTimeout(() => setS(v), ms); return () => clearTimeout(t); }, [v, ms]); return s; }
void Button;
