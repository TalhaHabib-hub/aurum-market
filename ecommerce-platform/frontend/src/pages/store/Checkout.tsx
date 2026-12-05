import { useEffect, useMemo, useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Banknote, CreditCard, Landmark, Truck, Lock } from 'lucide-react';
import { useCart } from '@/store/cart';
import { useAuth } from '@/store/auth';
import { get, post, errMsg } from '@/services/api';
import { Button, Field, Input, Spinner, ErrorState, Textarea } from '@/components/ui';
import { Summary } from './Cart';
import { money, cn } from '@/utils/format';
import type { Address, CartView } from '@/types';
import { toast } from '@/store/toast';

const schema = z.object({ fullName: z.string().min(2, 'Enter your full name'), phone: z.string().min(7, 'Enter a valid phone'), line1: z.string().min(3, 'Enter your street address'), line2: z.string().optional(), city: z.string().min(2, 'Enter your city'), state: z.string().optional(), postalCode: z.string().optional(), country: z.string().length(2, 'Use 2-letter country code').default('PK') });
type AddrForm = z.infer<typeof schema>;
interface ShipOpt { id: string; name: string; description?: string; baseRate: number; etaMinDays?: number; etaMaxDays?: number }
interface Opts { cod: boolean; bank_transfer: boolean; gateway: boolean; wallet: boolean; bankDetails?: string }

export default function Checkout() {
  const user = useAuth((s) => s.user); const nav = useNavigate(); const { cart, load, reset } = useCart();
  const [addresses, setAddresses] = useState<Address[] | null>(null); const [addrId, setAddrId] = useState<string>('new'); const [ship, setShip] = useState<ShipOpt[]>([]); const [shipId, setShipId] = useState(''); const [pay, setPay] = useState(''); const [opts, setOpts] = useState<Opts | null>(null);
  const [quote, setQuote] = useState<CartView | null>(null); const [placing, setPlacing] = useState(false); const [err, setErr] = useState<string | null>(null); const [notes, setNotes] = useState(''); const [key] = useState(() => crypto.randomUUID());
  const { register, handleSubmit, getValues, trigger, formState: { errors } } = useForm<AddrForm>({ resolver: zodResolver(schema), defaultValues: { country: 'PK' } });
  useEffect(() => { load(); get<{ addresses: Address[] }>('/me/addresses').then((d) => { setAddresses(d.addresses); setAddrId(d.addresses.find((a) => a.isDefaultShipping)?._id ?? d.addresses[0]?._id ?? 'new'); }).catch((e) => setErr(errMsg(e))); get<Opts>('/me/checkout/options').then((o) => { setOpts(o); setPay(o.cod ? 'cod' : o.gateway ? 'gateway' : o.bank_transfer ? 'bank_transfer' : ''); }).catch(() => undefined); }, [load]);
  const selected = addresses?.find((a) => a._id === addrId);
  useEffect(() => { const a = selected ?? null; get<{ options: ShipOpt[] }>('/shipping/options', { country: a?.country ?? 'PK', state: a?.state, city: a?.city, subtotal: cart?.subtotal }).then((d) => { setShip(d.options); setShipId((cur) => (d.options.some((o) => o.id === cur) ? cur : d.options[0]?.id ?? '')); }).catch(() => undefined); }, [selected, cart?.subtotal]);
  useEffect(() => { if (!shipId || !cart?.lines.length) return; const body: Record<string, unknown> = { shippingMethodId: shipId }; if (selected) body.addressId = selected._id; post<CartView>('/me/checkout/quote', body).then(setQuote).catch((e) => setErr(errMsg(e))); }, [shipId, selected, cart?.lines.length, cart?.couponCode]);
  const summary = useMemo(() => quote ?? cart, [quote, cart]);
  if (!user) return <Navigate to="/login" state={{ from: '/checkout' }} replace />;
  if (!addresses || !cart) return <Spinner />;
  if (cart.lines.length === 0) return <div className="container-x py-16 text-center"><p className="mb-4 text-lg font-semibold">Your cart is empty</p><Link to="/products" className="btn-primary">Browse products</Link></div>;
  const place = async () => {
    setErr(null);
    let body: Record<string, unknown> = { shippingMethodId: shipId, paymentMethod: pay, notes: notes || undefined, idempotencyKey: key };
    if (addrId === 'new') { if (!(await trigger())) { toast.error('Please complete the delivery address'); return; } body.address = getValues(); } else body.addressId = addrId;
    if (!shipId) { setErr('Choose a delivery method'); return; } if (!pay) { setErr('Choose a payment method'); return; }
    setPlacing(true);
    try {
      const r = await post<{ order: { _id: string }; checkoutUrl?: string }>('/me/checkout', body); reset();
      if (r.checkoutUrl) window.location.assign(r.checkoutUrl); else nav(`/order-success/${r.order._id}`, { replace: true });
    } catch (e) { setErr(errMsg(e)); load(); } finally { setPlacing(false); }
  };
  const payOpts = [{ id: 'cod', label: 'Cash on delivery', desc: 'Pay when your order arrives', icon: <Banknote className="h-5 w-5" />, on: opts?.cod }, { id: 'gateway', label: 'Card / online payment', desc: 'Secure hosted checkout — we never see your card', icon: <CreditCard className="h-5 w-5" />, on: opts?.gateway }, { id: 'bank_transfer', label: 'Bank transfer', desc: 'Transfer, then submit your reference', icon: <Landmark className="h-5 w-5" />, on: opts?.bank_transfer }].filter((o) => o.on);
  return (
    <div className="container-x py-8">
      <h1 className="mb-6 font-display text-3xl font-semibold">Checkout</h1>
      <div className="grid gap-8 lg:grid-cols-[1fr_380px]">
        <div className="space-y-6">
          <section className="card p-5"><h2 className="mb-4 text-lg font-semibold"><span className="mr-2 inline-grid h-6 w-6 place-items-center rounded-full bg-gold text-xs text-navy">1</span>Delivery address</h2>
            <div className="grid gap-3 sm:grid-cols-2">{addresses.map((a) => <label key={a._id} className={cn('cursor-pointer rounded-lg border p-3 text-sm', addrId === a._id ? 'border-gold bg-gold-50' : 'border-primary-200')}><input type="radio" className="sr-only" name="addr" checked={addrId === a._id} onChange={() => setAddrId(a._id)} /><p className="font-semibold text-primary">{a.fullName} {a.label && <span className="text-xs font-normal text-ink">· {a.label}</span>}</p><p className="text-ink">{a.line1}{a.line2 ? `, ${a.line2}` : ''}, {a.city} {a.postalCode}</p><p className="text-ink">{a.phone}</p></label>)}
              <label className={cn('cursor-pointer rounded-lg border p-3 text-sm', addrId === 'new' ? 'border-gold bg-gold-50' : 'border-dashed border-primary-300')}><input type="radio" className="sr-only" name="addr" checked={addrId === 'new'} onChange={() => setAddrId('new')} /><p className="font-semibold text-primary">+ Use a new address</p></label></div>
            {addrId === 'new' && <form className="mt-4 grid gap-3 sm:grid-cols-2" onSubmit={(e) => e.preventDefault()} noValidate>
              <Field label="Full name" error={errors.fullName?.message}><Input {...register('fullName')} autoComplete="name" /></Field><Field label="Phone" error={errors.phone?.message}><Input {...register('phone')} autoComplete="tel" /></Field>
              <Field label="Address" error={errors.line1?.message} className="sm:col-span-2"><Input {...register('line1')} autoComplete="address-line1" /></Field><Field label="Apartment / landmark (optional)" className="sm:col-span-2"><Input {...register('line2')} /></Field>
              <Field label="City" error={errors.city?.message}><Input {...register('city')} /></Field><Field label="State / province"><Input {...register('state')} /></Field><Field label="Postal code"><Input {...register('postalCode')} /></Field><Field label="Country (2-letter)" error={errors.country?.message}><Input {...register('country')} maxLength={2} /></Field></form>}</section>
          <section className="card p-5"><h2 className="mb-4 text-lg font-semibold"><span className="mr-2 inline-grid h-6 w-6 place-items-center rounded-full bg-gold text-xs text-navy">2</span>Delivery method</h2>
            {ship.length === 0 ? <p className="text-sm text-red-600">No delivery options are available for this address.</p> : <div className="space-y-2">{ship.map((s) => <label key={s.id} className={cn('flex cursor-pointer items-center gap-3 rounded-lg border p-3', shipId === s.id ? 'border-gold bg-gold-50' : 'border-primary-200')}><input type="radio" name="ship" className="accent-[#D4AF37]" checked={shipId === s.id} onChange={() => setShipId(s.id)} /><Truck className="h-5 w-5 text-gold-600" /><div className="flex-1"><p className="text-sm font-semibold text-primary">{s.name}</p><p className="text-xs text-ink">{s.description}{s.etaMinDays !== undefined ? ` · ${s.etaMinDays}–${s.etaMaxDays} days` : ''}</p></div><span className="text-sm font-semibold">{s.baseRate === 0 ? 'Free' : `from ${money(s.baseRate)}`}</span></label>)}</div>}</section>
          <section className="card p-5"><h2 className="mb-4 text-lg font-semibold"><span className="mr-2 inline-grid h-6 w-6 place-items-center rounded-full bg-gold text-xs text-navy">3</span>Payment</h2>
            {payOpts.length === 0 ? <p className="text-sm text-red-600">No payment methods are enabled.</p> : <div className="space-y-2">{payOpts.map((o) => <label key={o.id} className={cn('flex cursor-pointer items-center gap-3 rounded-lg border p-3', pay === o.id ? 'border-gold bg-gold-50' : 'border-primary-200')}><input type="radio" name="pay" className="accent-[#D4AF37]" checked={pay === o.id} onChange={() => setPay(o.id)} /><span className="text-gold-600">{o.icon}</span><div><p className="text-sm font-semibold text-primary">{o.label}</p><p className="text-xs text-ink">{o.desc}</p></div></label>)}</div>}
            {pay === 'bank_transfer' && opts?.bankDetails && <p className="mt-3 whitespace-pre-line rounded-lg bg-warm-100 p-3 text-sm text-ink">{opts.bankDetails}</p>}
            <div className="mt-4"><label className="label" htmlFor="notes">Order notes (optional)</label><Textarea id="notes" rows={2} maxLength={500} value={notes} onChange={(e) => setNotes(e.target.value)} /></div></section>
        </div>
        <div className="lg:sticky lg:top-28 lg:self-start">
          <Summary cart={summary!}>
            <ul className="mt-4 max-h-40 space-y-1 overflow-y-auto border-t border-primary-100 pt-3 text-xs text-ink">{cart.lines.map((l) => <li key={l.itemId} className="flex justify-between gap-2"><span className="truncate">{l.quantity} × {l.title}</span><span>{money(l.lineSubtotal)}</span></li>)}</ul>
            {err && <div className="mt-3"><ErrorState message={err} /></div>}
            <Button variant="gold" className="mt-4 w-full py-3" loading={placing} onClick={place} disabled={!pay || !shipId}><Lock className="h-4 w-4" />Place order · {money(summary?.total)}</Button>
            <p className="mt-2 text-center text-[11px] text-ink">Prices, stock and totals are re-verified on our server when you place the order.</p>
          </Summary>
        </div>
      </div>
    </div>
  );
}
