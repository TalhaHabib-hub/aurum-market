import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Controller, useFieldArray, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Download, Plus, Trash2, Upload, ImagePlus, X, Check } from 'lucide-react';
import { useFetch, useDebounced } from '@/hooks/useQuery';
import { api, del, download, errMsg, get, post, put, uploadFiles } from '@/services/api';
import type { Category, Brand, Paged, Product } from '@/types';
import { Badge, Button, Card, Confirm, Field, Input, Modal, PageHeader, Select, StatusBadge, Tabs, Textarea, Spinner, ErrorState } from '@/components/ui';
import { BulkBar, DataTable, FilterBar } from './admin';
import { ProductImage } from '@/components/product/ProductCard';
import { money, titleCase } from '@/utils/format';
import { toast } from '@/store/toast';
import { useAuth } from '@/store/auth';

const STATUSES = ['', 'active', 'pending_approval', 'draft', 'rejected', 'out_of_stock', 'archived'];
export function ProductsAdmin({ base }: { base: 'admin' | 'seller' }) {
  const nav = useNavigate(); const user = useAuth((s) => s.user)!; const isAdmin = user.role === 'admin' && (user.permissions ?? []).includes('products.manage');
  const [q, setQ] = useState(''); const dq = useDebounced(q); const [status, setStatus] = useState(''); const [page, setPage] = useState(1); const [sel, setSel] = useState<Set<string>>(new Set());
  const { data, loading, error, refetch } = useFetch<Paged<Product>>(`/${base}/products`, { q: dq || undefined, status: status || undefined, page, limit: 15 });
  const cats = useFetch<{ items?: Category[] }>(base === 'admin' ? '/admin/categories' : null, { limit: 200 });
  const [busy, setBusy] = useState(false); const [confirm, setConfirm] = useState<'delete' | null>(null); const [catModal, setCatModal] = useState(false); const [pct, setPct] = useState(false); const [reject, setReject] = useState<Product | null>(null); const [reason, setReason] = useState(''); const file = useRef<HTMLInputElement>(null);
  useEffect(() => setSel(new Set()), [status, dq, page]);
  const bulk = async (body: Record<string, unknown>, ok: string) => { setBusy(true); try { const r = await post<{ ok: string[]; failed: { id: string; reason: string }[] }>(`/${base}/products/bulk`, { ids: [...sel], ...body }); toast[r.failed.length ? 'error' : 'success'](r.failed.length ? `${r.ok.length} updated, ${r.failed.length} failed: ${r.failed[0].reason}` : ok); setSel(new Set()); refetch(); } catch (e) { toast.error(errMsg(e)); } finally { setBusy(false); setConfirm(null); setCatModal(false); setPct(false); } };
  const moderate = async (p: Product, decision: 'approve' | 'reject', why?: string) => { try { await post(`/admin/products/${p._id}/moderate`, { decision, reason: why }); toast.success(`Product ${decision}d`); setReject(null); setReason(''); refetch(); } catch (e) { toast.error(errMsg(e)); } };
  const importCsv = async (f: File) => { const fd = new FormData(); fd.append('file', f); try { const r = await api.post<{ created: number; updated: number; errors: { row: number; message: string }[] }>(`/${base}/products/import`, fd); toast[r.data.errors.length ? 'info' : 'success'](`Imported: ${r.data.created} new, ${r.data.updated} updated${r.data.errors.length ? `, ${r.data.errors.length} rows skipped (${r.data.errors[0].message})` : ''}`); refetch(); } catch (e) { toast.error(errMsg(e)); } };
  return (<>
    <PageHeader title="Products" subtitle={base === 'seller' ? 'Your catalogue — new products go through approval.' : 'Everything listed across the marketplace.'} actions={<>
      <input ref={file} type="file" accept=".csv,text/csv" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) importCsv(f); e.target.value = ''; }} />
      <Button variant="outline" onClick={() => file.current?.click()}><Upload className="h-4 w-4" />Import CSV</Button>
      <Button variant="outline" onClick={() => download(`/${base}/products/export`, 'products.csv').catch((e) => toast.error(errMsg(e)))}><Download className="h-4 w-4" />Export</Button>
      <Button variant="gold" onClick={() => nav(`/${base}/products/new`)}><Plus className="h-4 w-4" />Add product</Button></>} />
    <Tabs value={status} onChange={(v) => { setStatus(v); setPage(1); }} tabs={STATUSES.map((s) => ({ value: s, label: s ? titleCase(s) : 'All' }))} />
    <FilterBar q={q} onQ={(v) => { setQ(v); setPage(1); }} placeholder="Search by title or SKU" />
    <BulkBar count={sel.size} onClear={() => setSel(new Set())}>
      {isAdmin && base === 'admin' && <Button variant="gold" className="!py-1.5" loading={busy} onClick={() => bulk({ action: 'status', status: 'active' }, 'Products published')}><Check className="h-4 w-4" />Publish</Button>}
      <Button variant="outline" className="!border-white/30 !bg-transparent !py-1.5 !text-white hover:!bg-white/10" onClick={() => bulk({ action: 'status', status: 'archived' }, 'Products archived')}>Archive</Button>
      {base === 'admin' && <Button variant="outline" className="!border-white/30 !bg-transparent !py-1.5 !text-white hover:!bg-white/10" onClick={() => setCatModal(true)}>Move to category</Button>}
      <Button variant="outline" className="!border-white/30 !bg-transparent !py-1.5 !text-white hover:!bg-white/10" onClick={() => setPct(true)}>Adjust price %</Button>
      <Button variant="danger" className="!py-1.5" onClick={() => setConfirm('delete')}><Trash2 className="h-4 w-4" />Delete</Button>
    </BulkBar>
    <DataTable rows={data?.items} loading={loading} error={error} onRetry={refetch} selectable selected={sel} onSelect={setSel} meta={data?.meta} onPage={setPage}
      onRowClick={(p) => nav(`/${base}/products/${p._id}`)}
      columns={[
        { key: 'title', header: 'Product', render: (p) => <div className="flex items-center gap-3"><div className="h-11 w-11 shrink-0 overflow-hidden rounded-lg bg-warm-200"><ProductImage src={p.images?.[0]?.url} alt={p.title} className="h-full w-full" /></div><div className="min-w-0"><p className="truncate font-medium text-primary">{p.title}</p><p className="text-xs text-ink">{p.sku}</p></div></div> },
        { key: 'category', header: 'Category', hideOnMobile: true, render: (p) => p.category?.name ?? '—' },
        { key: 'price', header: 'Price', render: (p) => <span>{money(p.finalPrice)}{p.salePrice ? <span className="ml-1 text-xs text-ink line-through">{money(p.price)}</span> : null}</span> },
        { key: 'stock', header: 'Stock', render: (p) => <span className={p.stockTotal <= 5 ? 'font-semibold text-red-600' : ''}>{p.stockTotal}</span> },
        { key: 'status', header: 'Status', render: (p) => <StatusBadge status={p.status} /> },
        { key: 'act', header: '', render: (p) => p.status === 'pending_approval' && isAdmin ? <div className="flex gap-1" onClick={(e) => e.stopPropagation()}><Button className="!px-2.5 !py-1 text-xs" onClick={() => moderate(p, 'approve')}>Approve</Button><Button variant="outline" className="!px-2.5 !py-1 text-xs" onClick={() => setReject(p)}>Reject</Button></div> : null },
      ]} />
    <Confirm open={confirm === 'delete'} danger title={`Delete ${sel.size} product(s)?`} message="Products with order history are archived instead of deleted." confirmLabel="Delete" loading={busy} onClose={() => setConfirm(null)} onConfirm={() => bulk({ action: 'delete' }, 'Products deleted')} />
    <Modal open={catModal} onClose={() => setCatModal(false)} title="Move to category"><Select id="mv" defaultValue="" onChange={(e) => e.target.value && bulk({ action: 'category', category: e.target.value }, 'Category updated')}><option value="">Choose a category…</option>{cats.data?.items?.map((c) => <option key={c._id} value={c._id}>{c.name}</option>)}</Select></Modal>
    <PercentModal open={pct} onClose={() => setPct(false)} onApply={(percent) => bulk({ action: 'price_percent', percent }, 'Prices updated')} />
    <Modal open={!!reject} onClose={() => setReject(null)} title="Reject product" footer={<><Button variant="outline" onClick={() => setReject(null)}>Cancel</Button><Button variant="danger" disabled={reason.length < 3} onClick={() => moderate(reject!, 'reject', reason)}>Reject</Button></>}><Field label="Reason (shown to the seller)"><Textarea value={reason} onChange={(e) => setReason(e.target.value)} /></Field></Modal>
  </>);
}
function PercentModal({ open, onClose, onApply }: { open: boolean; onClose: () => void; onApply: (p: number) => void }) {
  const [v, setV] = useState('10'); return <Modal open={open} onClose={onClose} title="Adjust prices" footer={<><Button variant="outline" onClick={onClose}>Cancel</Button><Button onClick={() => onApply(Number(v))} disabled={!v || Number(v) === 0}>Apply</Button></>}><Field label="Percent change (negative to reduce)" hint="Applies to the base and sale prices of every selected product."><Input type="number" value={v} onChange={(e) => setV(e.target.value)} /></Field></Modal>;
}
// ---------------------------------------------------------------- product form
const num = z.union([z.string(), z.number()]).transform((v) => (v === '' || v == null ? undefined : Number(v)));
const schema = z.object({
  title: z.string().min(2, 'Title is required'), sku: z.string().min(2, 'SKU is required'), category: z.string().min(1, 'Choose a category'), brand: z.string().optional(), description: z.string().optional(), shortDescription: z.string().optional(),
  price: num.refine((v) => v !== undefined && v >= 0, 'Enter a price'), salePrice: num.optional(), costPrice: num.optional(), stock: num.optional(), lowStockThreshold: num.optional(), weight: num.optional(), tags: z.string().optional(),
  status: z.string().optional(), seoTitle: z.string().optional(), seoDescription: z.string().optional(),
  attributes: z.array(z.object({ name: z.string(), value: z.string() })).optional(), optionName: z.string().optional(),
  variants: z.array(z.object({ sku: z.string().min(2), option: z.string().min(1), price: num.optional(), stock: num.optional() })).optional(),
});
type FormVals = z.input<typeof schema>;
export function ProductForm({ base }: { base: 'admin' | 'seller' }) {
  const { id } = useParams(); const nav = useNavigate(); const isNew = !id || id === 'new'; const user = useAuth((s) => s.user)!; const canCost = base === 'seller' || (user.permissions ?? []).includes('cost.view'); const canPublish = base === 'admin';
  const existing = useFetch<{ product: any }>(isNew ? null : `/${base}/products/${id}`); const cats = useFetch<{ flat: Category[] }>('/categories'); const brands = useFetch<{ brands: Brand[] }>('/brands');
  const { register, handleSubmit, reset, control, formState: { errors, isSubmitting } } = useForm<FormVals>({ resolver: zodResolver(schema) as never, defaultValues: { attributes: [], variants: [], status: 'draft' } });
  const attrs = useFieldArray({ control, name: 'attributes' }); const vars = useFieldArray({ control, name: 'variants' });
  const [images, setImages] = useState<string[]>([]); const [up, setUp] = useState(false); const [del_, setDel] = useState(false); const fileRef = useRef<HTMLInputElement>(null);
  useEffect(() => { const p = existing.data?.product; if (!p) return; setImages((p.images ?? []).map((i: any) => i.url)); const on = p.optionNames?.[0]; reset({ title: p.title, sku: p.sku, category: p.category?._id ?? p.category, brand: p.brand?._id ?? p.brand ?? '', description: p.description, shortDescription: p.shortDescription, price: p.price, salePrice: p.salePrice ?? '', costPrice: p.costPrice ?? '', stock: p.hasVariants ? '' : p.available ?? p.stockTotal, weight: p.weight ?? '', tags: (p.tags ?? []).join(', '), status: p.status, seoTitle: p.seoTitle, seoDescription: p.seoDescription, attributes: p.attributes ?? [], optionName: on ?? '', variants: (p.variants ?? []).map((v: any) => ({ sku: v.sku, option: on ? v.options[on] : '', price: v.price, stock: v.available })) } as never); }, [existing.data, reset]);
  if (!isNew && existing.loading) return <Spinner />; if (existing.error) return <ErrorState message={existing.error} onRetry={existing.refetch} />;
  const p = existing.data?.product;
  const onFiles = async (files: FileList | null) => { if (!files?.length) return; setUp(true); try { setImages([...images, ...(await uploadFiles([...files]))].slice(0, 12)); } catch (e) { toast.error(errMsg(e)); } finally { setUp(false); } };
  const submit = async (raw: FormVals) => {
    const v = schema.parse(raw); const body: Record<string, unknown> = { title: v.title, sku: v.sku, category: v.category, brand: v.brand || null, description: v.description, shortDescription: v.shortDescription, price: v.price, salePrice: v.salePrice ?? null, weight: v.weight, tags: (v.tags ?? '').split(',').map((s) => s.trim()).filter(Boolean), seoTitle: v.seoTitle, seoDescription: v.seoDescription, attributes: (v.attributes ?? []).filter((a) => a.name && a.value), images: images.map((url) => ({ url })), lowStockThreshold: v.lowStockThreshold };
    if (canCost && v.costPrice !== undefined) body.costPrice = v.costPrice;
    if (v.status && (canPublish || ['draft', 'pending_approval', 'archived'].includes(v.status))) body.status = v.status;
    if (v.variants?.length && v.optionName) { body.optionNames = [v.optionName]; body.variants = v.variants.map((x) => ({ sku: x.sku, options: { [v.optionName!]: x.option }, price: x.price, stock: x.stock ?? 0 })); } else if (v.stock !== undefined) body.stock = v.stock;
    try { if (isNew) { const r = await post<{ product: { _id: string } }>(`/${base}/products`, body); toast.success('Product created'); nav(`/${base}/products/${r.product._id}`, { replace: true }); } else { await put(`/${base}/products/${id}`, body); toast.success('Product saved'); existing.refetch(); } } catch (e) { toast.error(errMsg(e)); }
  };
  return (
    <form onSubmit={handleSubmit(submit)} noValidate>
      <PageHeader title={isNew ? 'New product' : 'Edit product'} subtitle={p ? `Status: ${titleCase(p.status)}` : undefined} actions={<><Link to={`/${base}/products`} className="btn-outline">Back</Link>{!isNew && <Button type="button" variant="outline" onClick={() => setDel(true)}><Trash2 className="h-4 w-4" />Delete</Button>}<Button variant="gold" loading={isSubmitting}>Save product</Button></>} />
      {p?.status === 'rejected' && p.rejectionReason && <div role="alert" className="mb-4 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700"><b>Rejected:</b> {p.rejectionReason}. Edit and resubmit for approval.</div>}
      <div className="grid gap-5 lg:grid-cols-[1fr_340px]">
        <div className="space-y-5">
          <Card title="Basics"><div className="grid gap-4 sm:grid-cols-2"><Field label="Title" error={errors.title?.message} className="sm:col-span-2"><Input {...register('title')} /></Field><Field label="SKU" error={errors.sku?.message}><Input {...register('sku')} /></Field><Field label="Short description"><Input {...register('shortDescription')} maxLength={400} /></Field><Field label="Description" className="sm:col-span-2"><Textarea rows={6} {...register('description')} /></Field></div></Card>
          <Card title="Images" action={<><input ref={fileRef} type="file" hidden multiple accept="image/png,image/jpeg,image/webp,image/gif" onChange={(e) => onFiles(e.target.files)} /><Button type="button" variant="outline" className="!py-1.5" loading={up} onClick={() => fileRef.current?.click()}><ImagePlus className="h-4 w-4" />Upload</Button></>}>
            {images.length === 0 ? <p className="text-sm text-ink">No images yet. JPG, PNG, WebP or GIF up to 5 MB — files are verified by content, not extension.</p> : <ul className="grid grid-cols-3 gap-3 sm:grid-cols-5">{images.map((u, i) => <li key={u + i} className="group relative aspect-square overflow-hidden rounded-lg bg-warm-200"><ProductImage src={u} alt="" className="h-full w-full" />{i === 0 && <span className="absolute left-1 top-1 rounded bg-gold px-1.5 text-[10px] font-bold text-navy">MAIN</span>}<button type="button" aria-label="Remove image" onClick={() => setImages(images.filter((_, k) => k !== i))} className="absolute right-1 top-1 rounded-full bg-white p-1 opacity-0 shadow group-hover:opacity-100"><X className="h-3 w-3" /></button></li>)}</ul>}</Card>
          <Card title="Variants (optional)"><div className="grid gap-3 sm:grid-cols-3"><Field label="Option name" hint="e.g. Size, Colour, Storage"><Input {...register('optionName')} placeholder="Size" /></Field></div>
            {vars.fields.length > 0 && <div className="mt-3 space-y-2">{vars.fields.map((f, i) => <div key={f.id} className="grid grid-cols-[1fr_1fr_90px_90px_auto] items-end gap-2"><Field label={i === 0 ? 'Value' : undefined}><Input {...register(`variants.${i}.option`)} placeholder="e.g. 7" /></Field><Field label={i === 0 ? 'SKU' : undefined} error={errors.variants?.[i]?.sku?.message}><Input {...register(`variants.${i}.sku`)} /></Field><Field label={i === 0 ? 'Price' : undefined}><Input type="number" step="any" {...register(`variants.${i}.price`)} /></Field><Field label={i === 0 ? 'Stock' : undefined}><Input type="number" {...register(`variants.${i}.stock`)} /></Field><button type="button" aria-label="Remove variant" className="mb-2 rounded p-2 text-red-600 hover:bg-red-50" onClick={() => vars.remove(i)}><Trash2 className="h-4 w-4" /></button></div>)}</div>}
            <Button type="button" variant="outline" className="mt-3 !py-1.5" onClick={() => vars.append({ sku: '', option: '', price: '' as never, stock: 0 as never })}><Plus className="h-4 w-4" />Add variant</Button></Card>
          <Card title="Specifications">{attrs.fields.map((f, i) => <div key={f.id} className="mb-2 flex gap-2"><Input placeholder="Name" {...register(`attributes.${i}.name`)} /><Input placeholder="Value" {...register(`attributes.${i}.value`)} /><button type="button" aria-label="Remove" className="rounded p-2 text-red-600 hover:bg-red-50" onClick={() => attrs.remove(i)}><Trash2 className="h-4 w-4" /></button></div>)}<Button type="button" variant="outline" className="!py-1.5" onClick={() => attrs.append({ name: '', value: '' })}><Plus className="h-4 w-4" />Add specification</Button></Card>
          <Card title="SEO"><div className="grid gap-4"><Field label="SEO title"><Input {...register('seoTitle')} /></Field><Field label="Meta description"><Textarea rows={2} {...register('seoDescription')} /></Field></div></Card>
        </div>
        <div className="space-y-5">
          <Card title="Status"><Controller control={control} name="status" render={({ field }) => <Select value={field.value} onChange={field.onChange}>{(canPublish ? ['draft', 'pending_approval', 'active', 'archived'] : ['draft', 'pending_approval', 'archived']).map((s) => <option key={s} value={s}>{titleCase(s)}</option>)}</Select>} />{!canPublish && <p className="mt-2 text-xs text-ink">Submit as “Pending approval” — an admin reviews it before it goes live.</p>}</Card>
          <Card title="Pricing"><div className="space-y-3"><Field label="Price" error={errors.price?.message as string}><Input type="number" step="any" {...register('price')} /></Field><Field label="Sale price" hint="Leave empty for no discount"><Input type="number" step="any" {...register('salePrice')} /></Field>{canCost && <Field label="Cost price" hint="Visible to authorised staff only"><Input type="number" step="any" {...register('costPrice')} /></Field>}</div></Card>
          <Card title="Inventory"><div className="space-y-3"><Field label="Stock on hand" hint={vars.fields.length ? 'Managed per variant' : undefined}><Input type="number" disabled={vars.fields.length > 0} {...register('stock')} /></Field><Field label="Low-stock alert at"><Input type="number" {...register('lowStockThreshold')} /></Field><Field label="Weight (kg)"><Input type="number" step="any" {...register('weight')} /></Field></div></Card>
          <Card title="Organisation"><div className="space-y-3"><Field label="Category" error={errors.category?.message}><Select {...register('category')}><option value="">Choose…</option>{cats.data?.flat.map((c) => <option key={c._id} value={c._id}>{c.parent ? '— ' : ''}{c.name}</option>)}</Select></Field><Field label="Brand"><Select {...register('brand')}><option value="">None</option>{brands.data?.brands.map((b) => <option key={b._id} value={b._id}>{b.name}</option>)}</Select></Field><Field label="Tags" hint="Comma separated"><Input {...register('tags')} /></Field></div></Card>
        </div>
      </div>
      <Confirm open={del_} danger title="Delete product?" message="If it has order history it will be archived instead." confirmLabel="Delete" onClose={() => setDel(false)} onConfirm={async () => { try { const r = await del<{ archived?: boolean }>(`/${base}/products/${id}`); toast.success(r.archived ? 'Archived (has orders)' : 'Deleted'); nav(`/${base}/products`); } catch (e) { toast.error(errMsg(e)); } }} />
    </form>
  );
}
void Badge; void get;
