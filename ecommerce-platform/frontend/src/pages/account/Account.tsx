import { useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useParams } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Package, MapPin, User as UserIcon, Bell, LifeBuoy, ShieldCheck, Heart, Download, Star, RotateCcw, XCircle, CreditCard } from 'lucide-react';
import { useFetch } from '@/hooks/useQuery';
import { get, post, put, del, patch, errMsg, download } from '@/services/api';
import { useAuth } from '@/store/auth';
import type { Address, Order, Paged } from '@/types';
import { Badge, Button, Card, Confirm, EmptyState, ErrorState, Field, Input, Modal, PageHeader, Pagination, Select, Skeleton, Spinner, StatusBadge, Tabs, Textarea } from '@/components/ui';
import { money, dateTime, dateShort, cn, titleCase } from '@/utils/format';
import { toast } from '@/store/toast';
import { ProductImage } from '@/components/product/ProductCard';
import { onSocket } from '@/services/socket';

export function AccountLayout() {
  const links = [['/account', 'Overview', UserIcon, true], ['/account/orders', 'Orders', Package], ['/account/addresses', 'Addresses', MapPin], ['/account/notifications', 'Notifications', Bell], ['/account/tickets', 'Support', LifeBuoy], ['/account/security', 'Security', ShieldCheck]] as const;
  return (
    <div className="container-x grid gap-8 py-8 lg:grid-cols-[220px_1fr]">
      <nav aria-label="Account" className="flex gap-1 overflow-x-auto lg:flex-col">{links.map(([to, label, Icon, end]) => <NavLink key={to} to={to} end={!!end} className={({ isActive }) => cn('flex items-center gap-2 whitespace-nowrap rounded-lg px-4 py-2.5 text-sm font-medium', isActive ? 'bg-primary text-white' : 'bg-white text-primary hover:bg-primary-50')}><Icon className="h-4 w-4" />{label}</NavLink>)}<NavLink to="/wishlist" className="flex items-center gap-2 whitespace-nowrap rounded-lg bg-white px-4 py-2.5 text-sm font-medium text-primary hover:bg-primary-50"><Heart className="h-4 w-4" />Wishlist</NavLink></nav>
      <div className="min-w-0"><Outlet /></div>
    </div>
  );
}
export function Overview() {
  const user = useAuth((s) => s.user)!; const { data, loading, error, refetch } = useFetch<{ orders: number; totalSpent: number; wishlistCount: number; unreadNotifications: number; recentOrders: Order[]; spendingByMonth: { _id: string; spent: number }[] }>('/me/dashboard');
  const [form, setForm] = useState(false);
  const { register, handleSubmit, formState: { isSubmitting } } = useForm({ defaultValues: { name: user.name, phone: user.phone ?? '' } });
  if (error) return <ErrorState message={error} onRetry={refetch} />;
  return (<>
    <PageHeader title={`Hello, ${user.name.split(' ')[0]}`} subtitle={user.email} actions={<Button variant="outline" onClick={() => setForm(true)}>Edit profile</Button>} />
    {loading || !data ? <Skeleton className="h-32" /> : <div className="grid gap-4 sm:grid-cols-3">{[['Orders', data.orders], ['Total spent', money(data.totalSpent)], ['Wishlist', data.wishlistCount]].map(([k, v]) => <div key={String(k)} className="card p-5"><p className="text-xs font-semibold uppercase tracking-wide text-ink">{k}</p><p className="mt-1 text-2xl font-bold text-primary">{v}</p></div>)}</div>}
    <h2 className="mb-3 mt-8 text-lg font-semibold">Recent orders</h2>
    {data?.recentOrders.length ? <div className="card divide-y divide-primary-100">{data.recentOrders.map((o) => <Link key={o._id} to={`/account/orders/${o._id}`} className="flex items-center justify-between gap-3 px-5 py-4 hover:bg-warm-100"><div><p className="font-semibold text-primary">{o.orderNumber}</p><p className="text-xs text-ink">{dateShort(o.placedAt)}</p></div><StatusBadge status={o.status} /><p className="font-semibold">{money(o.total)}</p></Link>)}</div> : !loading && <EmptyState title="No orders yet" action={<Link to="/products" className="btn-primary">Start shopping</Link>} />}
    <Modal open={form} onClose={() => setForm(false)} title="Edit profile"><form className="space-y-4" onSubmit={handleSubmit(async (v) => { try { const d = await patch<{ user: never }>('/me/profile', v); useAuth.getState().setUser({ ...user, ...(d.user as object) }); toast.success('Profile updated'); setForm(false); } catch (e) { toast.error(errMsg(e)); } })}><Field label="Name"><Input {...register('name')} /></Field><Field label="Phone"><Input {...register('phone')} /></Field><Button loading={isSubmitting}>Save</Button></form></Modal>
  </>);
}
const STATUS_TABS = ['', 'pending', 'confirmed', 'shipped', 'delivered', 'cancelled'];
export function Orders() {
  const [status, setStatus] = useState(''); const [page, setPage] = useState(1); const { data, loading, error, refetch } = useFetch<Paged<Order>>('/me/orders', { status: status || undefined, page, limit: 10 });
  return (<>
    <PageHeader title="My orders" />
    <Tabs value={status} onChange={(v) => { setStatus(v); setPage(1); }} tabs={STATUS_TABS.map((s) => ({ value: s, label: s ? titleCase(s) : 'All' }))} />
    {error ? <ErrorState message={error} onRetry={refetch} /> : loading ? <Spinner /> : !data?.items.length ? <EmptyState title="No orders here" /> : <div className="space-y-3">{data.items.map((o) => (
      <Link key={o._id} to={`/account/orders/${o._id}`} className="card block p-4 transition hover:shadow-pop"><div className="flex flex-wrap items-center justify-between gap-2"><div><p className="font-semibold text-primary">{o.orderNumber}</p><p className="text-xs text-ink">{dateTime(o.placedAt)}</p></div><div className="flex items-center gap-2"><StatusBadge status={o.status} /><Badge tone={o.paymentStatus === 'paid' ? 'green' : 'amber'}>{titleCase(o.paymentStatus)}</Badge></div><p className="font-bold">{money(o.total)}</p></div>
        <div className="mt-3 flex gap-2 overflow-x-auto">{o.items?.map((i, k) => <div key={k} className="h-14 w-14 shrink-0 overflow-hidden rounded-lg bg-warm-200"><ProductImage src={i.image} alt={i.title} className="h-full w-full" /></div>)}</div></Link>))}</div>}
    <Pagination meta={data?.meta} onPage={setPage} />
  </>);
}
const STEPS = ['pending', 'confirmed', 'processing', 'packed', 'shipped', 'out_for_delivery', 'delivered'];
export function OrderDetail() {
  const { id } = useParams(); const { data, loading, error, refetch } = useFetch<any>(`/me/orders/${id}`); const track = useFetch<any>(`/me/orders/${id}/track`);
  const [cancel, setCancel] = useState(false); const [ret, setRet] = useState<any>(null); const [busy, setBusy] = useState(false); const [reason, setReason] = useState(''); const [ref, setRef] = useState(''); const [rev, setRev] = useState<any>(null);
  useEffect(() => onSocket('shipment:update', () => { refetch(); track.refetch(); }), [refetch, track]);
  if (error) return <ErrorState message={error} onRetry={refetch} />; if (loading || !data) return <Spinner />;
  const { order, items, subOrders, payment, refunds, shipments } = data; const idx = Math.max(STEPS.indexOf(order.status), 0); const cancelled = ['cancelled', 'refunded'].includes(order.status);
  const run = async (fn: () => Promise<unknown>, ok: string) => { setBusy(true); try { await fn(); toast.success(ok); refetch(); track.refetch(); return true; } catch (e) { toast.error(errMsg(e)); return false; } finally { setBusy(false); } };
  return (<>
    <PageHeader title={`Order ${order.orderNumber}`} subtitle={`Placed ${dateTime(order.placedAt)}`} actions={<><Button variant="outline" onClick={() => download(`/me/orders/${id}/invoice`, `invoice-${order.orderNumber}.pdf`).catch((e) => toast.error(errMsg(e)))}><Download className="h-4 w-4" />Invoice</Button>{data.canCancel && <Button variant="outline" onClick={() => setCancel(true)}><XCircle className="h-4 w-4" />Cancel order</Button>}{order.paymentMethod === 'gateway' && order.paymentStatus !== 'paid' && order.status === 'pending' && <Button variant="gold" loading={busy} onClick={async () => { try { const r = await post<{ checkoutUrl: string }>(`/me/orders/${id}/pay`); window.location.assign(r.checkoutUrl); } catch (e) { toast.error(errMsg(e)); } }}><CreditCard className="h-4 w-4" />Pay now</Button>}</>} />
    <Card title="Tracking" className="mb-5">
      {cancelled ? <p className="flex items-center gap-2 font-semibold text-red-600"><XCircle className="h-5 w-5" />This order was {order.status}.</p> : <ol className="grid grid-cols-7 gap-1 text-center text-[10px] sm:text-xs">{STEPS.map((s, i) => <li key={s}><div className={cn('mx-auto mb-1 h-2 rounded-full', i <= idx ? 'bg-gold' : 'bg-primary-100')} /><span className={i <= idx ? 'font-semibold text-primary' : 'text-ink'}>{titleCase(s)}</span></li>)}</ol>}
      {track.data?.shipments?.map((s: any) => <div key={s._id} className="mt-4 rounded-lg bg-warm-100 p-3 text-sm"><p className="font-semibold">Tracking # {s.trackingNumber} <StatusBadge status={s.status} /></p><ul className="mt-2 space-y-1 text-xs text-ink">{[...s.events].reverse().map((e: any, i: number) => <li key={i}>{dateTime(e.at)} — {titleCase(e.status)}{e.location ? ` · ${e.location}` : ''}{e.note ? ` · ${e.note}` : ''}</li>)}</ul></div>)}
    </Card>
    <div className="grid gap-5 lg:grid-cols-[1fr_320px]">
      <div className="space-y-5">{subOrders.map((s: any) => (
        <Card key={s._id} title={<span>Shipment from {s.seller?.businessName ?? 'Store'} <StatusBadge status={s.status} /></span>} action={<>{s.canReturn && <Button variant="outline" className="!py-1.5 text-xs" onClick={() => setRet(s)}><RotateCcw className="h-3.5 w-3.5" />Return</Button>}</>} pad={false}>
          <ul className="divide-y divide-primary-100">{items.filter((i: any) => String(i.subOrder) === String(s._id)).map((i: any) => <li key={i._id} className="flex gap-3 p-4"><div className="h-16 w-16 shrink-0 overflow-hidden rounded-lg bg-warm-200"><ProductImage src={i.image} alt={i.title} className="h-full w-full" /></div><div className="flex-1 text-sm"><Link to={`/product/${i.product}`} className="font-medium text-primary hover:underline">{i.title}</Link>{i.options && <p className="text-xs text-ink">{Object.entries(i.options).map(([k, v]) => `${k}: ${v}`).join(', ')}</p>}<p className="text-xs text-ink">{i.quantity} × {money(i.unitPrice)}</p>{s.status === 'delivered' && <button onClick={() => setRev(i)} className="mt-1 inline-flex items-center gap-1 text-xs font-semibold text-gold-700 hover:underline"><Star className="h-3 w-3" />Write a review</button>}</div><p className="text-sm font-semibold">{money(i.lineTotal)}</p></li>)}</ul></Card>))}
        {refunds.length > 0 && <Card title="Returns & refunds">{refunds.map((r: any) => <div key={r._id} className="flex items-center justify-between border-b border-primary-100 py-2 text-sm last:border-0"><span>{r.refundNumber} · {titleCase(r.type)}</span><span className="flex items-center gap-2">{money(r.amount)}<StatusBadge status={r.status} /></span></div>)}</Card>}</div>
      <div className="space-y-5">
        <Card title="Summary"><dl className="space-y-1.5 text-sm">{[['Subtotal', order.subtotal], ['Shipping', order.shippingFee], ['Tax', order.tax]].map(([k, v]) => <div key={String(k)} className="flex justify-between"><dt className="text-ink">{k}</dt><dd>{money(v as number)}</dd></div>)}{order.couponDiscount > 0 && <div className="flex justify-between text-emerald-700"><dt>Coupon</dt><dd>−{money(order.couponDiscount)}</dd></div>}<div className="flex justify-between border-t border-primary-100 pt-2 font-bold text-primary"><dt>Total</dt><dd>{money(order.total)}</dd></div></dl></Card>
        <Card title="Payment"><p className="text-sm">{titleCase(order.paymentMethod)} · <StatusBadge status={order.paymentStatus} /></p>{order.paymentMethod === 'bank_transfer' && order.paymentStatus !== 'paid' && <div className="mt-3 space-y-2"><Input placeholder="Transfer reference" value={ref} onChange={(e) => setRef(e.target.value)} /><Button className="w-full" loading={busy} disabled={ref.length < 3} onClick={() => run(() => post(`/me/orders/${id}/bank-proof`, { reference: ref }), 'Reference submitted for verification')}>Submit reference</Button>{payment?.bankProof?.reference && <p className="text-xs text-ink">Submitted: {payment.bankProof.reference} (awaiting verification)</p>}</div>}</Card>
        <Card title="Delivery address"><address className="text-sm not-italic text-ink">{order.shippingAddress.fullName}<br />{order.shippingAddress.line1}<br />{order.shippingAddress.city} {order.shippingAddress.postalCode}<br />{order.shippingAddress.phone}</address></Card>
      </div>
    </div>
    <Confirm open={cancel} danger title="Cancel this order?" message="Items not yet shipped will be cancelled and any online payment refunded." confirmLabel="Cancel order" loading={busy} onClose={() => setCancel(false)} onConfirm={async () => { if (await run(() => post(`/me/orders/${id}/cancel`, { reason: 'Cancelled by customer' }), 'Order cancelled')) setCancel(false); }} />
    <Modal open={!!ret} onClose={() => setRet(null)} title="Request a return" footer={<><Button variant="outline" onClick={() => setRet(null)}>Close</Button><Button loading={busy} disabled={reason.length < 3} onClick={async () => { if (await run(() => post(`/me/orders/${id}/return`, { subOrderId: ret._id, reason }), 'Return requested')) { setRet(null); setReason(''); } }}>Submit</Button></>}><Field label="Why are you returning this?"><Textarea value={reason} onChange={(e) => setReason(e.target.value)} maxLength={500} /></Field></Modal>
    <ReviewModal item={rev} onClose={() => setRev(null)} />
  </>);
}
function ReviewModal({ item, onClose }: { item: any; onClose: () => void }) {
  const [rating, setRating] = useState(5); const [title, setTitle] = useState(''); const [body, setBody] = useState(''); const [busy, setBusy] = useState(false);
  return <Modal open={!!item} onClose={onClose} title={`Review: ${item?.title ?? ''}`} footer={<><Button variant="outline" onClick={onClose}>Cancel</Button><Button loading={busy} onClick={async () => { setBusy(true); try { await post(`/me/products/${item.product}/reviews`, { rating, title, body }); toast.success('Thanks for your review!'); onClose(); } catch (e) { toast.error(errMsg(e)); } finally { setBusy(false); } }}>Submit review</Button></>}>
    <div className="space-y-4"><div role="radiogroup" aria-label="Rating" className="flex gap-1">{[1, 2, 3, 4, 5].map((n) => <button key={n} role="radio" aria-checked={rating === n} aria-label={`${n} stars`} onClick={() => setRating(n)}><Star className={cn('h-8 w-8', n <= rating ? 'fill-gold text-gold' : 'text-primary-200')} /></button>)}</div><Field label="Title"><Input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={120} /></Field><Field label="Your review"><Textarea value={body} onChange={(e) => setBody(e.target.value)} maxLength={3000} /></Field></div></Modal>;
}
const addrSchema = z.object({ label: z.string().optional(), fullName: z.string().min(2), phone: z.string().min(5), line1: z.string().min(2), line2: z.string().optional(), city: z.string().min(1), state: z.string().optional(), postalCode: z.string().optional(), country: z.string().length(2), isDefaultShipping: z.boolean().optional() });
export function Addresses() {
  const { data, loading, error, refetch } = useFetch<{ addresses: Address[] }>('/me/addresses'); const [edit, setEdit] = useState<Partial<Address> | null>(null); const [rm, setRm] = useState<string | null>(null);
  const { register, handleSubmit, reset, formState: { errors, isSubmitting } } = useForm<z.infer<typeof addrSchema>>({ resolver: zodResolver(addrSchema) });
  useEffect(() => { if (edit) reset({ country: 'PK', ...edit } as never); }, [edit, reset]);
  return (<>
    <PageHeader title="Addresses" actions={<Button onClick={() => setEdit({})}>Add address</Button>} />
    {error ? <ErrorState message={error} onRetry={refetch} /> : loading ? <Spinner /> : !data?.addresses.length ? <EmptyState title="No saved addresses" /> : <div className="grid gap-4 sm:grid-cols-2">{data.addresses.map((a) => <div key={a._id} className="card p-4 text-sm"><div className="flex justify-between"><p className="font-semibold text-primary">{a.fullName}</p>{a.isDefaultShipping && <Badge tone="gold">Default</Badge>}</div><p className="mt-1 text-ink">{a.line1}{a.line2 ? `, ${a.line2}` : ''}<br />{a.city}, {a.state} {a.postalCode}, {a.country}<br />{a.phone}</p><div className="mt-3 flex gap-3 text-xs font-semibold"><button className="text-primary hover:underline" onClick={() => setEdit(a)}>Edit</button><button className="text-red-600 hover:underline" onClick={() => setRm(a._id)}>Delete</button></div></div>)}</div>}
    <Modal open={!!edit} onClose={() => setEdit(null)} title={edit?._id ? 'Edit address' : 'New address'} wide><form noValidate className="grid gap-3 sm:grid-cols-2" onSubmit={handleSubmit(async (v) => { try { edit?._id ? await put(`/me/addresses/${edit._id}`, v) : await post('/me/addresses', v); toast.success('Address saved'); setEdit(null); refetch(); } catch (e) { toast.error(errMsg(e)); } })}>
      <Field label="Label"><Input placeholder="Home / Office" {...register('label')} /></Field><Field label="Full name" error={errors.fullName?.message}><Input {...register('fullName')} /></Field><Field label="Phone" error={errors.phone?.message}><Input {...register('phone')} /></Field><Field label="Country" error={errors.country?.message}><Input maxLength={2} {...register('country')} /></Field><Field label="Address" error={errors.line1?.message} className="sm:col-span-2"><Input {...register('line1')} /></Field><Field label="Apartment (optional)" className="sm:col-span-2"><Input {...register('line2')} /></Field><Field label="City" error={errors.city?.message}><Input {...register('city')} /></Field><Field label="State"><Input {...register('state')} /></Field><Field label="Postal code"><Input {...register('postalCode')} /></Field><label className="flex items-center gap-2 text-sm sm:col-span-2"><input type="checkbox" className="accent-[#D4AF37]" {...register('isDefaultShipping')} />Make default</label><div className="sm:col-span-2"><Button loading={isSubmitting}>Save address</Button></div></form></Modal>
    <Confirm open={!!rm} danger title="Delete address?" message="This cannot be undone." confirmLabel="Delete" onClose={() => setRm(null)} onConfirm={async () => { try { await del(`/me/addresses/${rm}`); setRm(null); refetch(); } catch (e) { toast.error(errMsg(e)); } }} />
  </>);
}
export function Notifications() {
  const { data, loading, error, refetch } = useFetch<{ items: { _id: string; title: string; body?: string; createdAt: string; readAt?: string; type: string }[]; unread: number }>('/me/notifications', { limit: 50 });
  return (<><PageHeader title="Notifications" actions={data?.unread ? <Button variant="outline" onClick={async () => { await post('/me/notifications/read-all'); refetch(); }}>Mark all read</Button> : undefined} />
    {error ? <ErrorState message={error} onRetry={refetch} /> : loading ? <Spinner /> : !data?.items.length ? <EmptyState title="You're all caught up" /> : <div className="card divide-y divide-primary-100">{data.items.map((n) => <button key={n._id} onClick={async () => { await post(`/me/notifications/${n._id}/read`); refetch(); }} className={cn('flex w-full items-start gap-3 px-5 py-4 text-left hover:bg-warm-100', !n.readAt && 'bg-gold-50/50')}><span className={cn('mt-1.5 h-2 w-2 shrink-0 rounded-full', n.readAt ? 'bg-transparent' : 'bg-gold')} /><div><p className="text-sm font-semibold text-primary">{n.title}</p>{n.body && <p className="text-sm text-ink">{n.body}</p>}<p className="mt-0.5 text-xs text-primary-400">{dateTime(n.createdAt)}</p></div></button>)}</div>}</>);
}
export function Tickets() {
  const { data, loading, error, refetch } = useFetch<{ items: any[] }>('/me/tickets'); const [open, setOpen] = useState(false); const [form, setForm] = useState({ subject: '', category: 'order', message: '' }); const [busy, setBusy] = useState(false);
  return (<><PageHeader title="Help & support" actions={<Button onClick={() => setOpen(true)}>New ticket</Button>} />
    {error ? <ErrorState message={error} onRetry={refetch} /> : loading ? <Spinner /> : !data?.items.length ? <EmptyState icon={<LifeBuoy className="h-6 w-6" />} title="No tickets" hint="Questions about an order, payment or return? We're here." /> : <div className="card divide-y divide-primary-100">{data.items.map((t) => <Link key={t._id} to={`/account/tickets/${t._id}`} className="flex items-center justify-between gap-3 px-5 py-4 hover:bg-warm-100"><div><p className="font-semibold text-primary">{t.subject}</p><p className="text-xs text-ink">{t.ticketNumber} · {dateShort(t.updatedAt)}</p></div><StatusBadge status={t.status} /></Link>)}</div>}
    <Modal open={open} onClose={() => setOpen(false)} title="New support ticket" footer={<><Button variant="outline" onClick={() => setOpen(false)}>Cancel</Button><Button loading={busy} disabled={form.subject.length < 3 || form.message.length < 3} onClick={async () => { setBusy(true); try { await post('/me/tickets', form); toast.success('Ticket created'); setOpen(false); setForm({ subject: '', category: 'order', message: '' }); refetch(); } catch (e) { toast.error(errMsg(e)); } finally { setBusy(false); } }}>Submit</Button></>}>
      <div className="space-y-3"><Field label="Subject"><Input value={form.subject} onChange={(e) => setForm({ ...form, subject: e.target.value })} /></Field><Field label="Category"><Select value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })}>{['order', 'payment', 'return', 'refund', 'product', 'account', 'complaint', 'other'].map((c) => <option key={c} value={c}>{titleCase(c)}</option>)}</Select></Field><Field label="How can we help?"><Textarea value={form.message} onChange={(e) => setForm({ ...form, message: e.target.value })} /></Field></div></Modal></>);
}
export function TicketThread() {
  const { id } = useParams(); const { data, loading, error, refetch } = useFetch<{ ticket: any }>(`/me/tickets/${id}`); const [msg, setMsg] = useState(''); const [busy, setBusy] = useState(false);
  if (error) return <ErrorState message={error} onRetry={refetch} />; if (loading || !data) return <Spinner />; const t = data.ticket;
  return (<><PageHeader title={t.subject} subtitle={`${t.ticketNumber} · ${titleCase(t.category)}`} actions={<StatusBadge status={t.status} />} />
    <div className="space-y-3">{t.messages.map((m: any, i: number) => <div key={i} className={cn('max-w-[85%] rounded-2xl px-4 py-3 text-sm', m.role === 'customer' ? 'ml-auto bg-primary text-white' : 'bg-white shadow-card')}><p className="mb-1 text-[11px] opacity-70">{m.author?.name ?? titleCase(m.role)} · {dateTime(m.at ?? m.createdAt)}</p><p className="whitespace-pre-wrap">{m.body}</p></div>)}</div>
    {t.status !== 'closed' && <form className="mt-5 flex gap-2" onSubmit={async (e) => { e.preventDefault(); if (!msg.trim()) return; setBusy(true); try { await post(`/me/tickets/${id}/messages`, { body: msg }); setMsg(''); refetch(); } catch (er) { toast.error(errMsg(er)); } finally { setBusy(false); } }}><Input value={msg} onChange={(e) => setMsg(e.target.value)} placeholder="Write a reply…" aria-label="Reply" /><Button loading={busy}>Send</Button></form>}</>);
}
export function Security() {
  const { register, handleSubmit, reset, formState: { errors, isSubmitting } } = useForm<{ currentPassword: string; newPassword: string }>({ resolver: zodResolver(z.object({ currentPassword: z.string().min(1, 'Required'), newPassword: z.string().min(8, 'At least 8 characters').regex(/[A-Za-z]/, 'Include a letter').regex(/\d/, 'Include a number') })) });
  const logout = useAuth((s) => s.logout);
  return (<><PageHeader title="Security" subtitle="Changing your password signs you out everywhere." /><Card className="max-w-lg"><form noValidate className="space-y-4" onSubmit={handleSubmit(async (v) => { try { await post('/auth/change-password', v); toast.success('Password changed — please sign in again'); reset(); await logout(); } catch (e) { toast.error(errMsg(e)); } })}><Field label="Current password" error={errors.currentPassword?.message}><Input type="password" autoComplete="current-password" {...register('currentPassword')} /></Field><Field label="New password" error={errors.newPassword?.message}><Input type="password" autoComplete="new-password" {...register('newPassword')} /></Field><Button loading={isSubmitting}>Update password</Button></form></Card></>);
}
void get;
