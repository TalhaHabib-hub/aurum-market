import { useEffect, useState } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { Banknote, Boxes, LayoutDashboard, Package, RotateCcw, ShoppingCart, Star, Store, TicketPercent, Wallet, Download, Clock } from 'lucide-react';
import DashboardLayout, { NavItem } from '@/layouts/DashboardLayout';
import { ProductsAdmin, ProductForm } from '@/components/shared/ProductsAdmin';
import { InventoryPage, OrderView, OrdersList } from '@/components/shared/OrdersInventory';
import { DataTable, RangePicker, RevenueChart, SimpleBars, Stat, Donut, rangeParams } from '@/components/shared/admin';
import ResourcePage from '@/components/shared/ResourcePage';
import { Badge, Button, Card, ErrorState, Field, Input, Modal, PageHeader, Skeleton, Spinner, StatusBadge, Tabs, Textarea } from '@/components/ui';
import { useFetch } from '@/hooks/useQuery';
import { del, download, errMsg, post, put } from '@/services/api';
import { dateShort, money, titleCase } from '@/utils/format';
import { toast } from '@/store/toast';

const ic = 'h-4 w-4';
const NAV: NavItem[] = [
  { to: '/seller', label: 'Dashboard', icon: <LayoutDashboard className={ic} />, end: true }, { to: '/seller/orders', label: 'Orders', icon: <ShoppingCart className={ic} /> }, { to: '/seller/products', label: 'Products', icon: <Package className={ic} /> },
  { to: '/seller/inventory', label: 'Inventory', icon: <Boxes className={ic} /> }, { to: '/seller/returns', label: 'Returns', icon: <RotateCcw className={ic} /> }, { to: '/seller/reviews', label: 'Reviews', icon: <Star className={ic} /> },
  { to: '/seller/coupons', label: 'Coupons', icon: <TicketPercent className={ic} /> }, { to: '/seller/earnings', label: 'Earnings & payouts', icon: <Wallet className={ic} /> }, { to: '/seller/store', label: 'Store & profile', icon: <Store className={ic} /> },
];

function Dashboard() {
  const [days, setDays] = useState(30); const { data, loading, error, refetch } = useFetch<any>('/seller/dashboard', rangeParams(days), [days]);
  if (error) return <ErrorState message={error} onRetry={refetch} />;
  return (<><PageHeader title="Dashboard" subtitle="Your sales, stock and earnings" actions={<RangePicker value={days} onChange={setDays} />} />
    {loading || !data ? <div className="grid gap-4 sm:grid-cols-4">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-24" />)}</div> : <>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4"><Stat label="Revenue" value={money(data.kpis.revenue)} icon={<Banknote />} tone="gold" /><Stat label="Orders" value={data.kpis.orders} icon={<ShoppingCart />} /><Stat label="Net earnings" value={money(data.kpis.netEarnings)} icon={<Wallet />} tone="green" /><Stat label="Platform commission" value={money(data.kpis.commission)} icon={<Banknote />} /></div>
      <div className="mt-4 grid gap-4 sm:grid-cols-2 xl:grid-cols-4"><Stat label="Payable balance" value={money(data.commissions.payable)} icon={<Wallet />} tone="gold" /><Stat label="Pending (until delivery)" value={money(data.commissions.pending)} icon={<Clock />} /><Stat label="Low / out of stock" value={`${data.stock.lowStock} / ${data.stock.outOfStock}`} icon={<Boxes />} tone={data.stock.lowStock + data.stock.outOfStock ? 'red' : 'navy'} /><Stat label="Reviews to answer" value={data.unansweredReviews} icon={<Star />} /></div>
      <div className="mt-6 grid gap-5 xl:grid-cols-3"><Card title="Revenue" className="xl:col-span-2"><RevenueChart data={data.revenueSeries} /></Card><Card title="Orders by status"><Donut data={Object.entries(data.ordersByStatus).map(([name, value]) => ({ name: titleCase(name), value: value as number }))} /></Card></div>
      <Card title="Best sellers" className="mt-5"><SimpleBars data={data.bestSellers.map((b: any) => ({ name: String(b.title ?? b._id).slice(0, 18), revenue: b.revenue }))} x="name" y="revenue" currency /></Card></>}</>);
}
function Returns() {
  const { data, loading, error, refetch } = useFetch<{ items: any[] }>('/seller/returns'); const [busy, setBusy] = useState('');
  const act = async (id: string, action: string) => { setBusy(id + action); try { await post(`/seller/returns/${id}`, { action }); toast.success('Updated'); refetch(); } catch (e) { toast.error(errMsg(e)); } finally { setBusy(''); } };
  return (<><PageHeader title="Returns" subtitle="Approve or reject return requests and confirm goods received. Refund payment is handled by the marketplace." />
    <DataTable rows={data?.items} loading={loading} error={error} onRetry={refetch} columns={[{ key: 'n', header: 'Return', render: (r) => <span><b className="text-primary">{r.refundNumber}</b><span className="block text-xs text-ink">{r.order?.orderNumber}</span></span> }, { key: 'r', header: 'Reason', render: (r) => <span className="line-clamp-2 max-w-sm">{r.reason}</span> }, { key: 'a', header: 'Amount', render: (r) => money(r.amount) }, { key: 's', header: 'Status', render: (r) => <StatusBadge status={r.status} /> }, { key: 'x', header: '', render: (r) => <div className="flex gap-1">{r.status === 'requested' && <><Button className="!px-2.5 !py-1 text-xs" loading={busy === r._id + 'approve'} onClick={() => act(r._id, 'approve')}>Approve</Button><Button variant="outline" className="!px-2.5 !py-1 text-xs" onClick={() => act(r._id, 'reject')}>Reject</Button></>}{r.status === 'approved' && r.type === 'return' && <Button className="!px-2.5 !py-1 text-xs" onClick={() => act(r._id, 'receive')}>Mark received</Button>}</div> }]} /></>);
}
function Reviews() {
  const { data, loading, error, refetch } = useFetch<{ items: any[] }>('/seller/reviews'); const [sel, setSel] = useState<any>(null); const [body, setBody] = useState(''); const [busy, setBusy] = useState(false);
  return (<><PageHeader title="Customer reviews" />
    <DataTable rows={data?.items} loading={loading} error={error} onRetry={refetch} columns={[{ key: 'p', header: 'Product', render: (r) => r.product?.title }, { key: 'r', header: 'Rating', render: (r) => `${r.rating}★` }, { key: 'b', header: 'Review', render: (r) => <span className="line-clamp-2 max-w-sm">{r.body}{r.sellerReply?.body && <i className="mt-1 block text-xs text-ink">Your reply: {r.sellerReply.body}</i>}</span> }, { key: 'x', header: '', render: (r) => <Button variant="outline" className="!px-2.5 !py-1 text-xs" onClick={() => { setSel(r); setBody(r.sellerReply?.body ?? ''); }}>{r.sellerReply?.body ? 'Edit reply' : 'Reply'}</Button> }]} />
    <Modal open={!!sel} onClose={() => setSel(null)} title="Reply to review" footer={<><Button variant="outline" onClick={() => setSel(null)}>Cancel</Button><Button loading={busy} disabled={!body.trim()} onClick={async () => { setBusy(true); try { await post(`/seller/reviews/${sel._id}/reply`, { body }); toast.success('Reply published'); setSel(null); refetch(); } catch (e) { toast.error(errMsg(e)); } finally { setBusy(false); } }}>Publish reply</Button></>}>
      {sel && <><p className="mb-3 text-sm text-ink">“{sel.body}” — {sel.customer?.name}</p><Textarea rows={4} value={body} onChange={(e) => setBody(e.target.value)} aria-label="Your reply" /></>}</Modal></>);
}
function Coupons() {
  const { data, loading, error, refetch } = useFetch<{ items: any[] }>('/seller/coupons'); const [open, setOpen] = useState(false); const [f, setF] = useState<any>({ code: '', type: 'percent', value: 10, minOrderValue: 0 }); const [busy, setBusy] = useState(false);
  return (<><PageHeader title="Store coupons" subtitle="Coupons you create only apply to your own products." actions={<Button onClick={() => setOpen(true)}>New coupon</Button>} />
    <DataTable rows={data?.items} loading={loading} error={error} onRetry={refetch} columns={[{ key: 'c', header: 'Code', render: (r) => <code className="font-bold text-primary">{r.code}</code> }, { key: 'v', header: 'Discount', render: (r) => (r.type === 'percent' ? `${r.value}%` : r.type === 'fixed' ? money(r.value) : 'Free shipping') }, { key: 'u', header: 'Used', render: (r) => r.usedCount ?? 0 }, { key: 'e', header: 'Ends', hideOnMobile: true, render: (r) => (r.endsAt ? dateShort(r.endsAt) : '—') }, { key: 'x', header: '', render: (r) => <Button variant="outline" className="!px-2.5 !py-1 text-xs" onClick={async () => { try { await del(`/seller/coupons/${r._id}`); toast.success('Deleted'); refetch(); } catch (e) { toast.error(errMsg(e)); } }}>Delete</Button> }]} />
    <Modal open={open} onClose={() => setOpen(false)} title="New coupon" footer={<><Button variant="outline" onClick={() => setOpen(false)}>Cancel</Button><Button loading={busy} onClick={async () => { setBusy(true); try { await post('/seller/coupons', { ...f, value: Number(f.value), minOrderValue: Number(f.minOrderValue), endsAt: f.endsAt ? new Date(f.endsAt).toISOString() : undefined }); toast.success('Coupon created'); setOpen(false); refetch(); } catch (e) { toast.error(errMsg(e)); } finally { setBusy(false); } }}>Create</Button></>}>
      <div className="grid gap-3 sm:grid-cols-2"><Field label="Code"><Input value={f.code} onChange={(e) => setF({ ...f, code: e.target.value.toUpperCase() })} /></Field><Field label="Type"><select className="input" value={f.type} onChange={(e) => setF({ ...f, type: e.target.value })}><option value="percent">Percent off</option><option value="fixed">Fixed amount</option><option value="free_shipping">Free shipping</option></select></Field><Field label="Value"><Input type="number" value={f.value} onChange={(e) => setF({ ...f, value: e.target.value })} /></Field><Field label="Minimum order"><Input type="number" value={f.minOrderValue} onChange={(e) => setF({ ...f, minOrderValue: e.target.value })} /></Field><Field label="Expires"><Input type="date" value={f.endsAt ?? ''} onChange={(e) => setF({ ...f, endsAt: e.target.value })} /></Field></div></Modal></>);
}
function Earnings() {
  const e = useFetch<{ balance: any; commissions: any[] }>('/seller/earnings'); const p = useFetch<{ items: any[] }>('/seller/payouts'); const [amount, setAmount] = useState(''); const [busy, setBusy] = useState(false); const [days, setDays] = useState(30);
  const req = async () => { setBusy(true); try { await post('/seller/payouts', amount ? { amount: Number(amount) } : {}); toast.success('Payout requested'); setAmount(''); e.refetch(); p.refetch(); } catch (er) { toast.error(errMsg(er)); } finally { setBusy(false); } };
  const exp = (f: string) => { const r = rangeParams(days); download(`/seller/reports/sales.${f}`, `my-sales.${f}`, { from: r.from, to: r.to }).catch((x) => toast.error(errMsg(x))); };
  if (e.error) return <ErrorState message={e.error} onRetry={e.refetch} />; const b = e.data?.balance;
  return (<><PageHeader title="Earnings & payouts" actions={<><RangePicker value={days} onChange={setDays} /><Button variant="outline" onClick={() => exp('csv')}><Download className="h-4 w-4" />CSV</Button><Button variant="outline" onClick={() => exp('xlsx')}><Download className="h-4 w-4" />Excel</Button></>} />
    {!b ? <Spinner /> : <><div className="grid gap-4 sm:grid-cols-4"><Stat label="Payable now" value={money(b.payable)} icon={<Wallet />} tone="gold" /><Stat label="Pending delivery" value={money(b.pending)} icon={<Clock />} /><Stat label="Paid out" value={money(b.paid)} icon={<Banknote />} tone="green" /><Stat label="Commission paid to platform" value={money(b.platformCommission)} icon={<Banknote />} /></div>
      <Card title="Request a payout" className="mt-5"><div className="flex flex-wrap items-end gap-3"><Field label="Amount (blank = whole payable balance)"><Input type="number" value={amount} onChange={(x) => setAmount(x.target.value)} className="w-56" /></Field><Button variant="gold" loading={busy} disabled={b.payable <= 0} onClick={req}>Request payout</Button></div><p className="mt-2 text-xs text-ink">Earnings become payable after the order is delivered and the return window rules apply. Add bank details under Store &amp; profile.</p></Card></>}
    <h2 className="mb-2 mt-6 font-display text-lg font-semibold text-primary">Payout history</h2>
    <DataTable rows={p.data?.items} loading={p.loading} error={p.error} onRetry={p.refetch} columns={[{ key: 'n', header: 'Payout', render: (x) => x.payoutNumber }, { key: 'a', header: 'Amount', render: (x) => money(x.amount) }, { key: 'd', header: 'Requested', render: (x) => dateShort(x.createdAt) }, { key: 's', header: 'Status', render: (x) => <StatusBadge status={x.status} /> }]} />
    <h2 className="mb-2 mt-6 font-display text-lg font-semibold text-primary">Commission ledger</h2>
    <DataTable rows={e.data?.commissions} loading={e.loading} columns={[{ key: 'o', header: 'Sub-order', render: (x) => x.subOrder?.number }, { key: 'r', header: 'Rate', render: (x) => `${x.rate}%` }, { key: 'c', header: 'Commission', render: (x) => money(x.amount) }, { key: 'e', header: 'You earn', render: (x) => money(x.sellerEarning) }, { key: 's', header: 'Status', render: (x) => <StatusBadge status={x.status} /> }]} /></>);
}
function StorePage() {
  const { data, loading, error, refetch } = useFetch<{ seller: any; store: any }>('/seller/profile'); const [p, setP] = useState<any>({}); const [s, setS] = useState<any>({}); const [busy, setBusy] = useState('');
  useEffect(() => { if (data) { setP(data.seller); setS(data.store ?? {}); } }, [data]);
  if (error) return <ErrorState message={error} onRetry={refetch} />; if (loading) return <Spinner />;
  const saveP = async () => { setBusy('p'); try { await put('/seller/profile', { businessName: p.businessName, contactPhone: p.contactPhone || undefined, businessAddress: p.businessAddress || undefined, registrationNumber: p.registrationNumber || undefined, taxId: p.taxId || undefined, payoutMethod: p.payoutMethod }); toast.success('Profile saved'); } catch (e) { toast.error(errMsg(e)); } finally { setBusy(''); } };
  const saveS = async () => { setBusy('s'); try { await put('/seller/store', { name: s.name, description: s.description, logo: s.logo || undefined, banner: s.banner || undefined, policies: s.policies, socials: s.socials }); toast.success('Storefront saved'); } catch (e) { toast.error(errMsg(e)); } finally { setBusy(''); } };
  const pm = p.payoutMethod ?? {};
  return (<><PageHeader title="Store & profile" subtitle={data?.store?.slug ? `Public page: /store/${data.store.slug}` : undefined} />
    <div className="grid gap-5 lg:grid-cols-2">
      <Card title="Business profile"><div className="space-y-3"><Field label="Business name"><Input value={p.businessName ?? ''} onChange={(e) => setP({ ...p, businessName: e.target.value })} /></Field><Field label="Phone"><Input value={p.contactPhone ?? ''} onChange={(e) => setP({ ...p, contactPhone: e.target.value })} /></Field><Field label="Address"><Input value={p.businessAddress ?? ''} onChange={(e) => setP({ ...p, businessAddress: e.target.value })} /></Field><div className="grid gap-3 sm:grid-cols-2"><Field label="Registration #"><Input value={p.registrationNumber ?? ''} onChange={(e) => setP({ ...p, registrationNumber: e.target.value })} /></Field><Field label="Tax ID"><Input value={p.taxId ?? ''} onChange={(e) => setP({ ...p, taxId: e.target.value })} /></Field></div>
        <h3 className="pt-2 text-sm font-semibold text-primary">Payout bank account</h3><div className="grid gap-3 sm:grid-cols-2">{[['bankName', 'Bank'], ['accountName', 'Account name'], ['accountNumber', 'Account number']].map(([k, l]) => <Field key={k} label={l}><Input value={pm[k] ?? ''} onChange={(e) => setP({ ...p, payoutMethod: { ...pm, [k]: e.target.value } })} /></Field>)}</div><Button loading={busy === 'p'} onClick={saveP}>Save profile</Button></div></Card>
      <Card title="Storefront"><div className="space-y-3"><Field label="Store name"><Input value={s.name ?? ''} onChange={(e) => setS({ ...s, name: e.target.value })} /></Field><Field label="Description"><Textarea rows={3} value={s.description ?? ''} onChange={(e) => setS({ ...s, description: e.target.value })} /></Field><Field label="Logo URL"><Input value={s.logo ?? ''} onChange={(e) => setS({ ...s, logo: e.target.value })} /></Field><Field label="Banner URL"><Input value={s.banner ?? ''} onChange={(e) => setS({ ...s, banner: e.target.value })} /></Field><Field label="Shipping policy"><Textarea rows={2} value={s.policies?.shipping ?? ''} onChange={(e) => setS({ ...s, policies: { ...s.policies, shipping: e.target.value } })} /></Field><Field label="Returns policy"><Textarea rows={2} value={s.policies?.returns ?? ''} onChange={(e) => setS({ ...s, policies: { ...s.policies, returns: e.target.value } })} /></Field><Button loading={busy === 's'} onClick={saveS}>Save storefront</Button></div></Card></div></>);
}
function Gate({ children }: { children: JSX.Element }) {
  const { data, loading } = useFetch<{ seller: any }>('/seller/profile'); if (loading) return <Spinner />; const st = data?.seller?.status;
  if (st && st !== 'approved') return (<div className="mx-auto mt-10 max-w-xl text-center"><Card><Badge tone={st === 'pending' ? 'amber' : 'red'}>{titleCase(st)}</Badge><h2 className="mt-3 font-display text-2xl text-primary">{st === 'pending' ? 'Your application is under review' : st === 'rejected' ? 'Your application was not approved' : 'Your seller account is suspended'}</h2><p className="mt-2 text-sm text-ink">{data?.seller?.statusReason ?? 'You can update your business profile while you wait. Selling tools unlock once an administrator approves your account.'}</p></Card></div>);
  return children;
}
export default function SellerPortal() {
  
  return (<Routes><Route element={<DashboardLayout title="Seller Centre" nav={NAV} badge="Seller" />}>
    <Route path="store" element={<StorePage />} />
    <Route index element={<Gate><Dashboard /></Gate>} />
    <Route path="orders" element={<Gate><OrdersList base="seller" /></Gate>} /><Route path="orders/:id" element={<Gate><OrderView base="seller" /></Gate>} />
    <Route path="products" element={<Gate><ProductsAdmin base="seller" /></Gate>} /><Route path="products/new" element={<Gate><ProductForm base="seller" /></Gate>} /><Route path="products/:id" element={<Gate><ProductForm base="seller" /></Gate>} />
    <Route path="inventory" element={<Gate><InventoryPage base="seller" /></Gate>} /><Route path="returns" element={<Gate><Returns /></Gate>} /><Route path="reviews" element={<Gate><Reviews /></Gate>} />
    <Route path="coupons" element={<Gate><Coupons /></Gate>} /><Route path="earnings" element={<Gate><Earnings /></Gate>} />
    <Route path="*" element={<Navigate to="/seller" replace />} />
  </Route></Routes>);
}
void ResourcePage; void Tabs;
