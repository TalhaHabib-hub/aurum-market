import { ReactNode, useEffect, useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { Pencil, Plus, Trash2 } from 'lucide-react';
import { useFetch } from '@/hooks/useQuery';
import { post, put, del, errMsg } from '@/services/api';
import { Button, Confirm, Field, Input, Modal, PageHeader, Select, StatusBadge, Textarea } from '@/components/ui';
import { DataTable, Column } from './admin';
import { toast } from '@/store/toast';
import type { Meta } from '@/types';

export interface FieldDef { name: string; label: string; type?: 'text' | 'number' | 'textarea' | 'checkbox' | 'select' | 'date' | 'csv' | 'multiselect'; options?: { value: string; label: string }[]; required?: boolean; hint?: string; span?: 2; optionsUrl?: string; optionLabel?: string }
/** Config-driven CRUD page used for categories, brands, banners, coupons, promotions, shipping, tax and roles. */
export default function ResourcePage({ title, subtitle, endpoint, columns, fields, defaults = {}, canDelete = true, extraActions, transform }: {
  title: string; subtitle?: string; endpoint: string; columns: Column<any>[]; fields: FieldDef[]; defaults?: Record<string, unknown>; canDelete?: boolean; extraActions?: ReactNode; transform?: (v: any) => any;
}) {
  const [page, setPage] = useState(1); const { data, loading, error, refetch } = useFetch<{ items: any[]; meta: Meta }>(endpoint, { page, limit: 20 });
  const [edit, setEdit] = useState<any | null>(null); const [rm, setRm] = useState<any | null>(null); const [busy, setBusy] = useState(false);
  const { register, handleSubmit, reset, control } = useForm<any>();
  const toForm = (row: any) => Object.fromEntries(fields.map((f) => { let v = row?.[f.name] ?? defaults[f.name]; if (f.type === 'csv') v = Array.isArray(v) ? v.join(', ') : v ?? ''; if (f.type === 'date') v = v ? String(v).slice(0, 10) : ''; return [f.name, v]; }));
  useEffect(() => { if (edit) reset(toForm(edit)); /* eslint-disable-next-line */ }, [edit]);
  const submit = async (v: any) => {
    const body: any = {};
    for (const f of fields) { let x = v[f.name]; if (f.type === 'number') x = x === '' || x == null ? undefined : Number(x); else if (f.type === 'csv') x = String(x ?? '').split(',').map((s) => s.trim()).filter(Boolean); else if (f.type === 'date') x = x ? new Date(x).toISOString() : null; else if (f.type === 'checkbox') x = !!x; else if (x === '') x = f.required ? x : undefined; body[f.name] = x; }
    setBusy(true);
    try { const b = transform ? transform(body) : body; edit._id ? await put(`${endpoint}/${edit._id}`, b) : await post(endpoint, b); toast.success('Saved'); setEdit(null); refetch(); } catch (e) { toast.error(errMsg(e)); } finally { setBusy(false); }
  };
  const cols: Column<any>[] = [...columns, { key: '_actions', header: '', className: 'w-24 text-right', render: (r) => <div className="flex justify-end gap-1"><button aria-label="Edit" onClick={() => setEdit(r)} className="rounded p-1.5 text-primary hover:bg-primary-50"><Pencil className="h-4 w-4" /></button>{canDelete && <button aria-label="Delete" onClick={() => setRm(r)} className="rounded p-1.5 text-red-600 hover:bg-red-50"><Trash2 className="h-4 w-4" /></button>}</div> }];
  return (<>
    <PageHeader title={title} subtitle={subtitle} actions={<>{extraActions}<Button onClick={() => setEdit({})}><Plus className="h-4 w-4" />Add new</Button></>} />
    <DataTable rows={data?.items} columns={cols} loading={loading} error={error} onRetry={refetch} meta={data?.meta} onPage={setPage} />
    <Modal open={!!edit} onClose={() => setEdit(null)} wide title={edit?._id ? `Edit ${title.toLowerCase()}` : `New ${title.toLowerCase()}`}>
      <form onSubmit={handleSubmit(submit)} className="grid gap-4 sm:grid-cols-2">
        {fields.map((f) => <Field key={f.name} label={f.label} hint={f.hint} className={f.span === 2 || f.type === 'textarea' || f.type === 'multiselect' ? 'sm:col-span-2' : ''}>
          {f.type === 'textarea' ? <Textarea {...register(f.name)} /> : f.type === 'checkbox' ? <label className="flex items-center gap-2 text-sm"><input type="checkbox" className="h-4 w-4 accent-[#D4AF37]" {...register(f.name)} />Enabled</label>
            : f.type === 'select' ? <Select {...register(f.name)}>{f.optionsUrl ? null : <option value="">—</option>}{f.options?.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</Select>
            : f.type === 'multiselect' ? <Controller control={control} name={f.name} render={({ field }) => <MultiSelect url={f.optionsUrl!} label={f.optionLabel ?? 'name'} value={field.value ?? []} onChange={field.onChange} />} />
            : <Input type={f.type === 'number' ? 'number' : f.type === 'date' ? 'date' : 'text'} step={f.type === 'number' ? 'any' : undefined} {...register(f.name)} />}</Field>)}
        <div className="flex justify-end gap-2 sm:col-span-2"><Button type="button" variant="outline" onClick={() => setEdit(null)}>Cancel</Button><Button loading={busy}>Save</Button></div>
      </form></Modal>
    <Confirm open={!!rm} danger title="Delete this item?" message="This cannot be undone. Items that are in use cannot be deleted." confirmLabel="Delete" onClose={() => setRm(null)} onConfirm={async () => { try { await del(`${endpoint}/${rm._id}`); toast.success('Deleted'); setRm(null); refetch(); } catch (e) { toast.error(errMsg(e)); } }} />
  </>);
}
function MultiSelect({ url, label, value, onChange }: { url: string; label: string; value: string[]; onChange: (v: string[]) => void }) {
  const { data } = useFetch<{ items?: any[]; flat?: any[]; brands?: any[] }>(url, { limit: 200 }); const list = data?.items ?? data?.flat ?? data?.brands ?? [];
  return <div className="flex max-h-40 flex-wrap gap-2 overflow-y-auto rounded-lg border border-primary-200 p-2">{list.map((o: any) => { const on = value.includes(o._id); return <button type="button" key={o._id} aria-pressed={on} onClick={() => onChange(on ? value.filter((x) => x !== o._id) : [...value, o._id])} className={`rounded-full px-3 py-1 text-xs font-medium ${on ? 'bg-primary text-white' : 'bg-primary-50 text-primary hover:bg-primary-100'}`}>{o[label]}</button>; })}{!list.length && <span className="text-xs text-ink">Nothing to choose from yet</span>}</div>;
}
export const activeCol: Column<any> = { key: 'isActive', header: 'Status', render: (r) => <StatusBadge status={r.isActive === false ? 'archived' : 'active'} /> };
