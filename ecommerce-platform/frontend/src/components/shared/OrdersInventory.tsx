import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Download, History, Plus } from 'lucide-react';
import { useFetch, useDebounced } from '@/hooks/useQuery';
import { download, errMsg, post } from '@/services/api';
import type { Meta, Paged } from '@/types';
import { Badge, Button, Card, ErrorState, Field, Input, Modal, PageHeader, Select, Spinner, StatusBadge, Tabs, Textarea } from '@/components/ui';
import { DataTable, FilterBar } from './admin';
import { ProductImage } from '@/components/product/ProductCard';
import { dateTime, money, titleCase } from '@/utils/format';
import { toast } from '@/store/toast';
import { useAuth } from '@/store/auth';

const NEXT: Record<string, string[]> = { pending: ['confirmed', 'cancelled'], confirmed: ['processing', 'cancelled'], processing: ['packed', 'cancelled'], packed: ['shipped', 'cancelled'], shipped: ['out_for_delivery', 'delivered'], out_for_delivery: ['delivered'], delivered: [] };
const TABS = ['', 'pending', 'confirmed', 'processing', 'packed', 'shipped', 'delivered', 'cancelled'];

export function OrdersList({ base }: { base: 'admin' | 'seller' }) {
  const nav = useNavigate(); const [status, setStatus] = useState(''); const [q, setQ] = useState(''); const dq = useDebounced(q); const [page, setPage] = useState(1);
  const { data, loading, error, refetch } = useFetch<{ items: any[]; meta: Meta }>(`/${base}/orders`, { status: status || undefined, q: dq || undefined, page, limit: 15 });
  return (<>
    <PageHeader title="Orders" subtitle={base === 'seller' ? 'Orders containing your products.' : 'All customer orders.'} />
    <Tabs value={status} onChange={(v) => { setStatus(v); setPage(1); }} tabs={TABS.map((s) => ({ value: s, label: s ? titleCase(s) : 'All' }))} />
    {base === 'admin' && <FilterBar q={q} onQ={(v) => { setQ(v); setPage(1); }} placeholder="Order #, email or name" />}
    <DataTable rows={data?.items} loading={loading} error={error} onRetry={refetch} meta={data?.meta} onPage={setPage} onRowClick={(o) => nav(`/${base}/orders/${o._id}`)}
      columns={base === 'seller' ? [
        { key: 'number', header: 'Sub-order', render: (s) => <b className="text-primary">{s.number}</b> }, { key: 'order', header: 'Order', hideOnMobile: true, render: (s) => s.order?.orderNumber }, { key: 'date', header: 'Date', hideOnMobile: true, render: (s) => dateTime(s.createdAt) },
        { key: 'pay', header: 'Payment', render: (s) => <Badge tone={s.order?.paymentStatus === 'paid' ? 'green' : 'amber'}>{titleCase(s.order?.paymentMethod)}</Badge> }, { key: 'status', header: 'Status', render: (s) => <StatusBadge status={s.status} /> }, { key: 'total', header: 'Total', render: (s) => money(s.total) }]
        : [{ key: 'orderNumber', header: 'Order', render: (o) => <b className="text-primary">{o.orderNumber}</b> }, { key: 'who', header: 'Customer', hideOnMobile: true, render: (o) => o.shippingAddress?.fullName ?? o.email }, { key: 'date', header: 'Date', hideOnMobile: true, render: (o) => dateTime(o.placedAt) },
        { key: 'pay', header: 'Payment', render: (o) => <span className="flex items-center gap-1"><span className="text-xs">{titleCase(o.paymentMethod)}</span><StatusBadge status={o.paymentStatus} /></span> }, { key: 'status', header: 'Status', render: (o) => <StatusBadge status={o.status} /> }, { key: 'total', header: 'Total', render: (o) => money(o.total) }]} />
  </>);
}
export function OrderView({ base }: { base: 'admin' | 'seller' }) {
  const { id } = useParams(); const user = useAuth((s) => s.user)!; const canManage = base === 'seller' || (user.permissions ?? []).includes('orders.manage');
  const { data, loading, error, refetch } = useFetch<any>(`/${base}/orders/${id}`); const staff = useFetch<{ items: any[] }>(base === 'admin' && canManage ? '/admin/delivery-staff' : null);
  const [busy, setBusy] = useState(''); const [note, setNote] = useState('');
  if (error) return <ErrorState message={error} onRetry={refetch} />; if (loading || !data) return <Spinner />;
  const o = base === 'admin' ? data.order : data.subOrder; const parent = base === 'admin' ? data.order : data.subOrder.order; const subs: any[] = base === 'admin' ? data.subOrders : [data.subOrder];
  const act = async (key: string, fn: () => Promise<unknown>, ok: string) => { setBusy(key); try { await fn(); toast.success(ok); refetch(); } catch (e) { toast.error(errMsg(e)); } finally { setBusy(''); } };
  const setStatus = (subId: string, status: string) => act(subId + status, () => post(base === 'admin' ? `/admin/sub-orders/${subId}/status` : `/seller/orders/${subId}/status`, { status, note: note || undefined }), `Marked ${titleCase(status)}`);
  return (<>
    <PageHeader title={base === 'admin' ? `Order ${o.orderNumber}` : `Sub-order ${o.number}`} subtitle={dateTime(base === 'admin' ? o.placedAt : o.createdAt)} actions={<><Link to={`/${base}/orders`} className="btn-outline">Back</Link><Button variant="outline" onClick={() => download(base === 'admin' ? `/admin/orders/${id}/invoice` : `/seller/orders/${id}/invoice`, 'invoice.pdf').catch((e) => toast.error(errMsg(e)))}><Download className="h-4 w-4" />Invoice</Button></>} />
    <div className="grid gap-5 lg:grid-cols-[1fr_320px]">
      <div className="space-y-5">
        {subs.map((s) => (
          <Card key={s._id} title={<span>{s.number} <span className="font-normal text-ink">{s.seller?.businessName ? `· ${s.seller.businessName}` : ''}</span> <StatusBadge status={s.status} /></span>} pad={false}>
            <ul className="divide-y divide-primary-100">{data.items.filter((i: any) => String(i.subOrder) === String(s._id)).map((i: any) => <li key={i._id} className="flex gap-3 p-4"><div className="h-14 w-14 shrink-0 overflow-hidden rounded-lg bg-warm-200"><ProductImage src={i.image} alt={i.title} className="h-full w-full" /></div><div className="flex-1 text-sm"><p className="font-medium text-primary">{i.title}</p><p className="text-xs text-ink">{i.sku} · {i.quantity} × {money(i.unitPrice)}</p></div><p className="text-sm font-semibold">{money(i.lineTotal)}</p></li>)}</ul>
            {canManage && NEXT[s.status]?.length ? <div className="flex flex-wrap items-center gap-2 border-t border-primary-100 bg-warm-100 p-3">{base === 'admin' && <span className="text-xs text-ink">Update status:</span>}{NEXT[s.status].map((n) => <Button key={n} variant={n === 'cancelled' ? 'outline' : 'primary'} className="!py-1.5 text-xs" loading={busy === s._id + n} onClick={() => setStatus(s._id, n)}>{n === 'cancelled' ? 'Cancel' : `Mark ${titleCase(n)}`}</Button>)}</div> : null}
          </Card>))}
        {base === 'admin' && data.shipments?.length > 0 && <Card title="Shipments">{data.shipments.map((sh: any) => <div key={sh._id} className="flex flex-wrap items-center justify-between gap-2 border-b border-primary-100 py-2 text-sm last:border-0"><span><b>{sh.trackingNumber}</b> <StatusBadge status={sh.status} /></span><span className="flex items-center gap-2 text-xs text-ink">{sh.deliveryStaff?.name ? `Rider: ${sh.deliveryStaff.name}` : 'Unassigned'}{canManage && sh.status !== 'delivered' && <Select aria-label="Assign rider" className="!w-40 !py-1.5 text-xs" value="" onChange={(e) => e.target.value && act('as' + sh._id, () => post(`/admin/shipments/${sh._id}/assign`, { staffId: e.target.value }), 'Rider assigned')}><option value="">Assign rider…</option>{staff.data?.items.map((u) => <option key={u._id} value={u._id}>{u.name}</option>)}</Select>}</span></div>)}</Card>}
        {canManage && <Card title="Status note (optional)"><Textarea rows={2} placeholder="Visible in the order history" value={note} onChange={(e) => setNote(e.target.value)} /></Card>}
      </div>
      <div className="space-y-5">
        <Card title="Totals"><dl className="space-y-1.5 text-sm">{[['Subtotal', o.subtotal], ['Discount', -(o.discount ?? o.couponDiscount ?? 0)], ['Shipping', o.shippingFee], ['Tax', o.tax]].map(([k, v]) => <div key={String(k)} className="flex justify-between"><dt className="text-ink">{k}</dt><dd>{money(v as number)}</dd></div>)}<div className="flex justify-between border-t border-primary-100 pt-2 font-bold text-primary"><dt>Total</dt><dd>{money(o.total)}</dd></div>{base === 'seller' && <><div className="flex justify-between text-xs text-ink"><dt>Commission ({o.commissionRate}%)</dt><dd>−{money(o.commissionAmount)}</dd></div><div className="flex justify-between font-semibold text-emerald-700"><dt>Your earning</dt><dd>{money(o.sellerEarning)}</dd></div></>}</dl></Card>
        <Card title="Payment"><p className="text-sm">{titleCase(parent.paymentMethod)} · <StatusBadge status={parent.paymentStatus} /></p>{data.payments?.map((p: any) => <p key={p._id} className="mt-1 text-xs text-ink">{p.transactionRef} · {titleCase(p.status)} · {money(p.amount)}</p>)}</Card>
        <Card title="Ship to"><address className="text-sm not-italic text-ink">{parent.shippingAddress?.fullName}<br />{parent.shippingAddress?.line1}<br />{parent.shippingAddress?.city} {parent.shippingAddress?.postalCode}<br />{parent.shippingAddress?.phone}</address>{data.order?.customer && typeof data.order.customer === 'object' && <p className="mt-2 text-xs text-ink">{data.order.customer.email}</p>}</Card>
        {data.refunds?.length > 0 && <Card title="Refunds">{data.refunds.map((r: any) => <p key={r._id} className="flex justify-between text-sm"><span>{r.refundNumber}</span><StatusBadge status={r.status} /></p>)}</Card>}
      </div>
    </div></>);
}
export function InventoryPage({ base }: { base: 'admin' | 'seller' }) {
  const [page, setPage] = useState(1); const [low, setLow] = useState(false);
  const all = useFetch<{ items: any[]; meta: Meta }>(low ? null : `/${base}/inventory`, { page, limit: 20 }); const lowL = useFetch<{ items: any[] }>(low ? `/${base}/inventory/low-stock` : null);
  const d = low ? { items: lowL.data?.items, meta: undefined as Meta | undefined, loading: lowL.loading, error: lowL.error, refetch: lowL.refetch } : { items: all.data?.items, meta: all.data?.meta, loading: all.loading, error: all.error, refetch: all.refetch };
  const [adj, setAdj] = useState<any>(null); const [delta, setDelta] = useState('0'); const [reason, setReason] = useState(''); const [hist, setHist] = useState<any>(null); const history = useFetch<{ items: any[] }>(hist ? `/${base}/inventory/${hist._id}/history` : null); const [busy, setBusy] = useState(false);
  return (<>
    <PageHeader title="Inventory" subtitle="Available = on hand − reserved by open orders." />
    <Tabs value={low ? 'low' : 'all'} onChange={(v) => { setLow(v === 'low'); setPage(1); }} tabs={[{ value: 'all', label: 'All stock' }, { value: 'low', label: 'Low / out of stock' }]} />
    <DataTable rows={d.items} loading={d.loading} error={d.error} onRetry={d.refetch} meta={d.meta} onPage={setPage}
      columns={[{ key: 'p', header: 'Product', render: (i) => <span className="font-medium text-primary">{i.product?.title ?? i.title ?? '—'}{i.sku ? <span className="block text-xs font-normal text-ink">{i.sku}</span> : null}</span> }, { key: 'onHand', header: 'On hand' }, { key: 'reserved', header: 'Reserved', hideOnMobile: true }, { key: 'available', header: 'Available', render: (i) => { const a = i.available ?? i.onHand - i.reserved; return <span className={a <= (i.lowStockThreshold ?? 5) ? 'font-bold text-red-600' : ''}>{a}</span>; } },
        { key: 'a', header: '', className: 'text-right', render: (i) => <div className="flex justify-end gap-1"><Button variant="outline" className="!px-2.5 !py-1 text-xs" onClick={() => { setAdj(i); setDelta('0'); setReason(''); }}><Plus className="h-3.5 w-3.5" />Adjust</Button><button aria-label="History" className="rounded p-1.5 hover:bg-primary-50" onClick={() => setHist(i)}><History className="h-4 w-4" /></button></div> }]} />
    <Modal open={!!adj} onClose={() => setAdj(null)} title="Adjust stock" footer={<><Button variant="outline" onClick={() => setAdj(null)}>Cancel</Button><Button loading={busy} disabled={!Number(delta)} onClick={async () => { setBusy(true); try { await post(`/${base}/inventory/${adj._id}/adjust`, { delta: Number(delta), reason: reason || undefined }); toast.success('Stock updated'); setAdj(null); d.refetch(); } catch (e) { toast.error(errMsg(e)); } finally { setBusy(false); } }}>Apply</Button></>}>
      <p className="mb-3 text-sm text-ink">On hand: <b>{adj?.onHand}</b> · reserved: <b>{adj?.reserved}</b></p><Field label="Change (+ to add, − to remove)"><Input type="number" value={delta} onChange={(e) => setDelta(e.target.value)} /></Field><Field label="Reason" className="mt-3"><Input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Recount, damaged goods, restock…" /></Field></Modal>
    <Modal open={!!hist} onClose={() => setHist(null)} title="Stock history" wide>{history.loading ? <Spinner /> : <ul className="divide-y divide-primary-100 text-sm">{history.data?.items.map((m: any) => <li key={m._id} className="flex items-center justify-between py-2"><span>{titleCase(m.type)}{m.reason ? ` — ${m.reason}` : ''}<span className="block text-xs text-ink">{dateTime(m.createdAt)} {m.user?.name ? `· ${m.user.name}` : ''}</span></span><b className={m.delta < 0 ? 'text-red-600' : 'text-emerald-700'}>{m.delta > 0 ? '+' : ''}{m.delta}</b></li>)}{!history.data?.items.length && <li className="py-6 text-center text-ink">No movements yet</li>}</ul>}</Modal>
  </>);
}
void (null as unknown as Paged<unknown>);
