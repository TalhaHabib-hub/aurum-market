import { useState } from 'react';
import { Link, Navigate, Route, Routes, useParams } from 'react-router-dom';
import { Camera, CheckCircle2, LayoutDashboard, MapPin, Phone, Truck, XCircle } from 'lucide-react';
import DashboardLayout, { NavItem } from '@/layouts/DashboardLayout';
import { Badge, Button, Card, EmptyState, ErrorState, Field, Input, Modal, PageHeader, Skeleton, Spinner, StatusBadge, Tabs } from '@/components/ui';
import { Stat } from '@/components/shared/admin';
import { useFetch } from '@/hooks/useQuery';
import { api, errMsg, post } from '@/services/api';
import { dateTime, money, titleCase } from '@/utils/format';
import { toast } from '@/store/toast';

const NAV: NavItem[] = [{ to: '/delivery', label: 'Dashboard', icon: <LayoutDashboard className="h-4 w-4" />, end: true }, { to: '/delivery/shipments', label: 'My deliveries', icon: <Truck className="h-4 w-4" /> }];
const NEXT: Record<string, string[]> = { pending_pickup: ['picked_up', 'failed'], picked_up: ['in_transit', 'out_for_delivery', 'failed'], in_transit: ['out_for_delivery', 'delivered', 'failed'], out_for_delivery: ['delivered', 'failed'], failed: ['out_for_delivery'] };
const addr = (a: any) => a && [a.line1, a.line2, a.city, a.state, a.postalCode, a.country].filter(Boolean).join(', ');

function Dashboard() {
  const { data, loading, error, refetch } = useFetch<any>('/delivery/dashboard');
  if (error) return <ErrorState message={error} onRetry={refetch} />;
  return (<><PageHeader title="Delivery dashboard" />{loading || !data ? <Skeleton className="h-24" /> : <>
    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4"><Stat label="Delivered" value={data.delivered} icon={<CheckCircle2 />} tone="green" /><Stat label="Failed attempts" value={data.failed} icon={<XCircle />} tone={data.failed ? 'red' : 'navy'} /><Stat label="Success rate" value={`${data.successRate}%`} icon={<Truck />} tone="gold" /><Stat label="Avg. delivery time" value={`${data.avgDeliveryHours} h`} icon={<Truck />} /></div>
    <Card title="Current workload" className="mt-5"><div className="flex flex-wrap gap-3">{Object.entries(data.byStatus).map(([k, v]) => <div key={k} className="rounded-lg bg-primary-50 px-4 py-3 text-center"><p className="text-xl font-bold text-primary">{v as number}</p><p className="text-xs text-ink">{titleCase(k)}</p></div>)}{!Object.keys(data.byStatus).length && <p className="text-sm text-ink">No shipments assigned yet.</p>}</div><Link to="/delivery/shipments" className="btn-gold mt-4 inline-flex">Open my deliveries</Link></Card></>}</>);
}
function List() {
  const [tab, setTab] = useState('active'); const { data, loading, error, refetch } = useFetch<{ items: any[] }>('/delivery/shipments', tab === 'active' ? { active: 1 } : { status: tab }, [tab]);
  return (<><PageHeader title="My deliveries" /><Tabs value={tab} onChange={setTab} tabs={[{ value: 'active', label: 'Active' }, { value: 'delivered', label: 'Delivered' }, { value: 'failed', label: 'Failed' }]} />
    {error ? <ErrorState message={error} onRetry={refetch} /> : loading ? <div className="space-y-3">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-24" />)}</div> : !data?.items.length ? <EmptyState title="No deliveries here" hint="New assignments appear here in real time." />
      : <div className="grid gap-3 lg:grid-cols-2">{data.items.map((s) => <Link key={s._id} to={`/delivery/shipments/${s._id}`} className="card block p-4 transition hover:shadow-lift"><div className="flex items-start justify-between"><div><p className="font-mono text-xs font-semibold text-primary">{s.trackingNumber}</p><p className="text-xs text-ink">Order {s.order?.orderNumber}</p></div><StatusBadge status={s.status} /></div><p className="mt-2 flex gap-2 text-sm"><MapPin className="mt-0.5 h-4 w-4 shrink-0 text-gold" />{s.address?.fullName} — {addr(s.address)}</p>{s.codAmount > 0 && <Badge tone="amber" className="mt-2">Collect {money(s.codAmount)} cash</Badge>}</Link>)}</div>}</>);
}
function Detail() {
  const { id } = useParams(); const { data, loading, error, refetch } = useFetch<{ shipment: any }>(`/delivery/shipments/${id}`); const [next, setNext] = useState<string | null>(null); const [f, setF] = useState({ note: '', location: '', receivedBy: '', failedReason: '' }); const [photo, setPhoto] = useState<File | null>(null); const [busy, setBusy] = useState(false);
  if (error) return <ErrorState message={error} onRetry={refetch} />; if (loading || !data) return <Spinner />; const s = data.shipment; const options = NEXT[s.status] ?? [];
  const submit = async () => {
    setBusy(true);
    try {
      if (photo) { const fd = new FormData(); fd.append('photo', photo); await api.post(`/delivery/shipments/${id}/proof`, fd, { headers: { 'Content-Type': 'multipart/form-data' } }); }
      await post(`/delivery/shipments/${id}/update`, { status: next, note: f.note || undefined, location: f.location || undefined, receivedBy: f.receivedBy || undefined, failedReason: f.failedReason || undefined });
      toast.success('Shipment updated'); setNext(null); setPhoto(null); setF({ note: '', location: '', receivedBy: '', failedReason: '' }); refetch();
    } catch (e) { toast.error(errMsg(e)); } finally { setBusy(false); }
  };
  return (<><PageHeader title={s.trackingNumber} subtitle={`Order ${s.order?.orderNumber} · ${titleCase(s.order?.paymentMethod ?? '')}`} actions={<Link to="/delivery/shipments" className="btn-outline">Back</Link>} />
    <div className="grid gap-5 lg:grid-cols-[1fr_340px]"><div className="space-y-5">
      <Card title="Deliver to"><p className="font-semibold">{s.address?.fullName}</p><p className="text-sm text-ink">{addr(s.address)}</p>{s.address?.phone && <a href={`tel:${s.address.phone}`} className="mt-2 inline-flex items-center gap-2 text-sm font-medium text-primary"><Phone className="h-4 w-4" />{s.address.phone}</a>}{s.codAmount > 0 && <p className="mt-3 rounded-lg bg-gold-50 p-3 text-sm font-semibold text-gold-700">Collect cash on delivery: {money(s.codAmount)}</p>}</Card>
      <Card title="Update status">{options.length ? <div className="flex flex-wrap gap-2">{options.map((o) => <Button key={o} variant={o === 'failed' ? 'danger' : o === 'delivered' ? 'gold' : 'outline'} onClick={() => setNext(o)}>{titleCase(o)}</Button>)}</div> : <p className="text-sm text-ink">This shipment is {titleCase(s.status)} — no further updates.</p>}</Card>
      <Card title="Timeline"><ol className="space-y-3 border-l-2 border-primary-100 pl-4">{[...s.events].reverse().map((e: any, i: number) => <li key={i} className="relative text-sm"><span className="absolute -left-[22px] top-1.5 h-2.5 w-2.5 rounded-full bg-gold" /><p className="font-medium">{titleCase(e.status)}</p><p className="text-xs text-ink">{dateTime(e.at)}{e.location ? ` · ${e.location}` : ''}{e.note ? ` · ${e.note}` : ''}</p></li>)}</ol></Card></div>
      {s.proof?.receivedBy || s.proof?.photoUrl ? <Card title="Proof of delivery">{s.proof.receivedBy && <p className="text-sm">Received by <b>{s.proof.receivedBy}</b></p>}{s.proof.photoUrl && <img src={s.proof.photoUrl} alt="Proof of delivery" className="mt-3 rounded-lg" />}</Card> : <div />}</div>
    <Modal open={!!next} onClose={() => setNext(null)} title={`Mark as ${titleCase(next ?? '')}`} footer={<><Button variant="outline" onClick={() => setNext(null)}>Cancel</Button><Button loading={busy} disabled={(next === 'delivered' && !f.receivedBy.trim()) || (next === 'failed' && !f.failedReason.trim())} onClick={submit}>Confirm</Button></>}>
      <div className="space-y-3">{next === 'delivered' && <Field label="Received by (required)"><Input value={f.receivedBy} onChange={(e) => setF({ ...f, receivedBy: e.target.value })} /></Field>}{next === 'failed' && <Field label="Reason (required)"><Input value={f.failedReason} onChange={(e) => setF({ ...f, failedReason: e.target.value })} /></Field>}<Field label="Current location (optional)"><Input value={f.location} onChange={(e) => setF({ ...f, location: e.target.value })} /></Field><Field label="Note (optional)"><Input value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} /></Field>
        {next === 'delivered' && <Field label="Proof photo (JPG/PNG, optional)"><label className="flex cursor-pointer items-center gap-2 rounded-lg border border-dashed border-primary-200 p-3 text-sm"><Camera className="h-4 w-4" />{photo ? photo.name : 'Choose photo'}<input type="file" accept="image/jpeg,image/png,image/webp" capture="environment" className="sr-only" onChange={(e) => setPhoto(e.target.files?.[0] ?? null)} /></label></Field>}</div></Modal></>);
}
export default function DeliveryPortal() {
  return (<Routes><Route element={<DashboardLayout title="Delivery" nav={NAV} badge="Rider" />}><Route index element={<Dashboard />} /><Route path="shipments" element={<List />} /><Route path="shipments/:id" element={<Detail />} /><Route path="*" element={<Navigate to="/delivery" replace />} /></Route></Routes>);
}
