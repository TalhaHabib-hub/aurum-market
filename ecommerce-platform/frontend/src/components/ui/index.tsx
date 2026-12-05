import { ButtonHTMLAttributes, forwardRef, InputHTMLAttributes, ReactNode, SelectHTMLAttributes, TextareaHTMLAttributes, createContext, useContext, useEffect, useId } from 'react';
import { AlertTriangle, CheckCircle2, Info, Inbox, Loader2, Star, X, ChevronLeft, ChevronRight } from 'lucide-react';
import { cn, titleCase } from '@/utils/format';
import { useToast } from '@/store/toast';
import type { Meta } from '@/types';

export function Button({ variant = 'primary', loading, className, children, ...p }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: 'primary' | 'gold' | 'outline' | 'ghost' | 'danger'; loading?: boolean }) {
  return <button {...p} disabled={p.disabled || loading} className={cn(`btn-${variant}`, className)}>{loading && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}{children}</button>;
}
const FieldId = createContext<string | undefined>(undefined);
export const Field = ({ label, error, hint, children, className }: { label?: string; error?: string; hint?: string; children: ReactNode; className?: string }) => { const id = useId(); return (
  <FieldId.Provider value={id}><div className={className}>{label && <label htmlFor={id} className="label">{label}</label>}{children}{hint && !error && <p className="mt-1 text-xs text-ink">{hint}</p>}{error && <p role="alert" className="mt-1 text-xs font-medium text-red-600">{error}</p>}</div></FieldId.Provider>
); };
export const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement> & { invalid?: boolean }>(({ className, invalid, ...p }, ref) => <input ref={ref} id={useContext(FieldId)} aria-invalid={invalid} {...p} className={cn('input', invalid && 'border-red-400', className)} />);
export const Textarea = forwardRef<HTMLTextAreaElement, TextareaHTMLAttributes<HTMLTextAreaElement>>(({ className, ...p }, ref) => <textarea ref={ref} id={useContext(FieldId)} rows={4} {...p} className={cn('input', className)} />);
export const Select = forwardRef<HTMLSelectElement, SelectHTMLAttributes<HTMLSelectElement>>(({ className, children, ...p }, ref) => <select ref={ref} id={useContext(FieldId)} {...p} className={cn('input pr-8', className)}>{children}</select>);

const tones: Record<string, string> = {
  green: 'bg-emerald-50 text-emerald-700 ring-emerald-200', red: 'bg-red-50 text-red-700 ring-red-200', amber: 'bg-amber-50 text-amber-800 ring-amber-200', blue: 'bg-sky-50 text-sky-700 ring-sky-200', gray: 'bg-primary-50 text-primary-700 ring-primary-200', gold: 'bg-gold-50 text-gold-700 ring-gold-200', violet: 'bg-violet-50 text-violet-700 ring-violet-200',
};
export const Badge = ({ tone = 'gray', children, className }: { tone?: keyof typeof tones; children: ReactNode; className?: string }) => <span className={cn('inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold ring-1 ring-inset', tones[tone], className)}>{children}</span>;
const statusTone: Record<string, keyof typeof tones> = {
  active: 'green', approved: 'green', paid: 'green', delivered: 'green', refunded: 'blue', resolved: 'green', confirmed: 'blue', processing: 'blue', packed: 'blue', shipped: 'violet', out_for_delivery: 'violet', in_transit: 'violet', picked_up: 'violet', received: 'blue',
  pending: 'amber', pending_approval: 'amber', draft: 'gray', requested: 'amber', open: 'amber', in_progress: 'blue', waiting_customer: 'gray', authorized: 'amber', payable: 'green', pending_pickup: 'amber', partially_refunded: 'blue', processing_: 'blue',
  cancelled: 'red', rejected: 'red', failed: 'red', suspended: 'red', out_of_stock: 'red', returned: 'gray', return_requested: 'amber', archived: 'gray', closed: 'gray', reversed: 'red', low: 'amber',
};
export const StatusBadge = ({ status }: { status?: string }) => <Badge tone={statusTone[status ?? ''] ?? 'gray'}>{titleCase(status)}</Badge>;

export const Spinner = ({ label = 'Loading…' }: { label?: string }) => <div role="status" className="flex items-center justify-center gap-2 py-16 text-ink"><Loader2 className="h-5 w-5 animate-spin text-gold" aria-hidden /><span className="text-sm">{label}</span></div>;
export const Skeleton = ({ className }: { className?: string }) => <div className={cn('skeleton', className)} aria-hidden />;
export const EmptyState = ({ title, hint, action, icon }: { title: string; hint?: string; action?: ReactNode; icon?: ReactNode }) => (
  <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-primary-200 bg-white/60 px-6 py-14 text-center">
    <div className="mb-3 rounded-full bg-primary-50 p-3 text-primary-400">{icon ?? <Inbox className="h-6 w-6" />}</div><p className="font-semibold text-primary">{title}</p>{hint && <p className="mt-1 max-w-sm text-sm text-ink">{hint}</p>}{action && <div className="mt-4">{action}</div>}
  </div>
);
export const ErrorState = ({ message, onRetry }: { message: string; onRetry?: () => void }) => (
  <div role="alert" className="flex flex-col items-center rounded-xl border border-red-200 bg-red-50 px-6 py-10 text-center"><AlertTriangle className="mb-2 h-6 w-6 text-red-500" /><p className="text-sm font-medium text-red-700">{message}</p>{onRetry && <Button variant="outline" className="mt-4" onClick={onRetry}>Try again</Button>}</div>
);
export const Stars = ({ value, size = 14, count }: { value: number; size?: number; count?: number }) => (
  <span className="inline-flex items-center gap-1" aria-label={`${value} out of 5 stars`}>
    <span className="inline-flex">{[1, 2, 3, 4, 5].map((i) => <Star key={i} style={{ width: size, height: size }} className={i <= Math.round(value) ? 'fill-gold text-gold' : 'text-primary-200'} aria-hidden />)}</span>{count !== undefined && <span className="text-xs text-ink">({count})</span>}
  </span>
);
export function Modal({ open, onClose, title, children, wide, footer }: { open: boolean; onClose: () => void; title: string; children: ReactNode; wide?: boolean; footer?: ReactNode }) {
  useEffect(() => { if (!open) return; const h = (e: KeyboardEvent) => e.key === 'Escape' && onClose(); document.addEventListener('keydown', h); document.body.style.overflow = 'hidden'; return () => { document.removeEventListener('keydown', h); document.body.style.overflow = ''; }; }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center" role="dialog" aria-modal="true" aria-label={title}>
      <div className="absolute inset-0 bg-navy/60 backdrop-blur-[2px]" onClick={onClose} />
      <div className={cn('relative z-10 flex max-h-[92vh] w-full flex-col rounded-t-2xl bg-white shadow-pop animate-slide-in sm:rounded-2xl', wide ? 'sm:max-w-3xl' : 'sm:max-w-lg')}>
        <div className="flex items-center justify-between border-b border-primary-100 px-5 py-4"><h2 className="text-lg font-semibold">{title}</h2><button onClick={onClose} aria-label="Close" className="rounded p-1 text-ink hover:bg-primary-50"><X className="h-5 w-5" /></button></div>
        <div className="overflow-y-auto px-5 py-4">{children}</div>
        {footer && <div className="flex justify-end gap-2 border-t border-primary-100 px-5 py-3">{footer}</div>}
      </div>
    </div>
  );
}
export function Confirm({ open, title, message, confirmLabel = 'Confirm', danger, onConfirm, onClose, loading }: { open: boolean; title: string; message: string; confirmLabel?: string; danger?: boolean; onConfirm: () => void; onClose: () => void; loading?: boolean }) {
  return <Modal open={open} onClose={onClose} title={title} footer={<><Button variant="outline" onClick={onClose}>Cancel</Button><Button variant={danger ? 'danger' : 'primary'} loading={loading} onClick={onConfirm}>{confirmLabel}</Button></>}><p className="text-sm text-ink">{message}</p></Modal>;
}
export function Pagination({ meta, onPage }: { meta?: Meta; onPage: (p: number) => void }) {
  if (!meta || meta.pages <= 1) return null;
  const pages: (number | '…')[] = []; for (let i = 1; i <= meta.pages; i++) if (i === 1 || i === meta.pages || Math.abs(i - meta.page) <= 1) pages.push(i); else if (pages[pages.length - 1] !== '…') pages.push('…');
  return (
    <nav className="mt-6 flex items-center justify-center gap-1" aria-label="Pagination">
      <button className="btn-ghost px-2" disabled={meta.page <= 1} onClick={() => onPage(meta.page - 1)} aria-label="Previous page"><ChevronLeft className="h-4 w-4" /></button>
      {pages.map((p, i) => p === '…' ? <span key={i} className="px-2 text-ink">…</span> : <button key={i} onClick={() => onPage(p)} aria-current={p === meta.page ? 'page' : undefined} className={cn('h-9 min-w-9 rounded-lg px-2 text-sm font-medium', p === meta.page ? 'bg-primary text-white' : 'text-primary hover:bg-primary-50')}>{p}</button>)}
      <button className="btn-ghost px-2" disabled={meta.page >= meta.pages} onClick={() => onPage(meta.page + 1)} aria-label="Next page"><ChevronRight className="h-4 w-4" /></button>
    </nav>
  );
}
export function Toaster() {
  const { items, dismiss } = useToast();
  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-4 z-[60] flex flex-col items-center gap-2 px-4" aria-live="polite">
      {items.map((t) => (
        <div key={t.id} className={cn('pointer-events-auto flex max-w-md items-start gap-2 rounded-lg px-4 py-3 text-sm font-medium text-white shadow-pop animate-slide-in', t.type === 'error' ? 'bg-red-600' : t.type === 'success' ? 'bg-emerald-700' : 'bg-navy')}>
          {t.type === 'error' ? <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" /> : t.type === 'success' ? <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" /> : <Info className="mt-0.5 h-4 w-4 shrink-0" />}
          <span>{t.message}</span><button onClick={() => dismiss(t.id)} aria-label="Dismiss" className="ml-2 opacity-70 hover:opacity-100"><X className="h-4 w-4" /></button>
        </div>
      ))}
    </div>
  );
}
export const Card = ({ title, action, children, className, pad = true }: { title?: ReactNode; action?: ReactNode; children: ReactNode; className?: string; pad?: boolean }) => (
  <section className={cn('card', className)}>{(title || action) && <header className="flex items-center justify-between gap-3 border-b border-primary-100 px-5 py-3.5"><h3 className="text-sm font-semibold text-primary">{title}</h3>{action}</header>}<div className={pad ? 'p-5' : ''}>{children}</div></section>
);
export const PageHeader = ({ title, subtitle, actions }: { title: string; subtitle?: string; actions?: ReactNode }) => (
  <div className="mb-6 flex flex-wrap items-end justify-between gap-3"><div><h1 className="text-2xl font-bold">{title}</h1>{subtitle && <p className="mt-1 text-sm text-ink">{subtitle}</p>}</div>{actions && <div className="flex flex-wrap gap-2">{actions}</div>}</div>
);
export const Tabs = ({ tabs, value, onChange }: { tabs: { value: string; label: string; count?: number }[]; value: string; onChange: (v: string) => void }) => (
  <div className="-mx-1 mb-4 flex gap-1 overflow-x-auto px-1" role="tablist">{tabs.map((t) => <button key={t.value} role="tab" aria-selected={value === t.value} onClick={() => onChange(t.value)} className={cn('whitespace-nowrap rounded-full px-4 py-1.5 text-sm font-medium transition', value === t.value ? 'bg-primary text-white' : 'bg-white text-primary hover:bg-primary-50')}>{t.label}{t.count !== undefined && <span className="ml-1.5 opacity-70">{t.count}</span>}</button>)}</div>
);
