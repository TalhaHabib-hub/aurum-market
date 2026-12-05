import { FormEvent, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Minus, Plus, Trash2, Tag, Bookmark, ShoppingBag, AlertCircle } from 'lucide-react';
import { useCart } from '@/store/cart';
import { Button, EmptyState, Spinner, Input } from '@/components/ui';
import { ProductImage } from '@/components/product/ProductCard';
import { money } from '@/utils/format';
import type { CartLine, CartView } from '@/types';

export function Summary({ cart, children }: { cart: CartView; children?: React.ReactNode }) {
  return (
    <div className="card p-5">
      <h2 className="mb-4 text-lg font-semibold">Order summary</h2>
      <dl className="space-y-2 text-sm">
        <div className="flex justify-between"><dt className="text-ink">Subtotal</dt><dd>{money(cart.subtotal)}</dd></div>
        {cart.promotionSavings > 0 && <div className="flex justify-between text-emerald-700"><dt>Promotions</dt><dd>−{money(cart.promotionSavings)}</dd></div>}
        {cart.couponDiscount > 0 && <div className="flex justify-between text-emerald-700"><dt>Coupon {cart.couponCode && `(${cart.couponCode})`}</dt><dd>−{money(cart.couponDiscount)}</dd></div>}
        <div className="flex justify-between"><dt className="text-ink">Shipping</dt><dd>{cart.shippingFee > 0 ? money(cart.shippingFee) : 'Calculated at checkout'}</dd></div>
        <div className="flex justify-between"><dt className="text-ink">Tax</dt><dd>{money(cart.tax)}</dd></div>
        <div className="flex justify-between border-t border-primary-100 pt-3 text-base font-bold text-primary"><dt>Total</dt><dd>{money(cart.total)}</dd></div>
      </dl>{children}
    </div>
  );
}
function Line({ l, saved }: { l: CartLine; saved?: boolean }) {
  const { setQty, remove, save } = useCart();
  return (
    <li className="flex gap-4 py-4">
      <Link to={`/product/${l.slug ?? l.productId}`} className="h-24 w-24 shrink-0 overflow-hidden rounded-lg bg-warm-200"><ProductImage src={l.image} alt={l.title} className="h-full w-full" /></Link>
      <div className="flex min-w-0 flex-1 flex-col">
        <div className="flex justify-between gap-3"><Link to={`/product/${l.slug ?? l.productId}`} className="line-clamp-2 font-medium text-primary hover:underline">{l.title}</Link><p className="font-semibold">{money(l.lineSubtotal)}</p></div>
        {l.options && <p className="text-xs text-ink">{Object.entries(l.options).map(([k, v]) => `${k}: ${v}`).join(' · ')}</p>}
        <p className="text-xs text-ink">{money(l.unitPrice)} each{l.storeName ? ` · ${l.storeName}` : ''}</p>
        {l.issue && <p className="mt-1 flex items-center gap-1 text-xs font-medium text-red-600"><AlertCircle className="h-3.5 w-3.5" />{l.issue}</p>}
        <div className="mt-auto flex flex-wrap items-center gap-3 pt-2">
          {!saved && <div className="flex items-center rounded-lg border border-primary-200"><button aria-label="Decrease quantity" className="p-2 disabled:opacity-40" disabled={l.quantity <= 1} onClick={() => setQty(l.itemId, l.quantity - 1)}><Minus className="h-3.5 w-3.5" /></button><span className="w-8 text-center text-sm font-semibold">{l.quantity}</span><button aria-label="Increase quantity" className="p-2" onClick={() => setQty(l.itemId, l.quantity + 1)}><Plus className="h-3.5 w-3.5" /></button></div>}
          <button onClick={() => save(l.itemId, !saved)} className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline"><Bookmark className="h-3.5 w-3.5" />{saved ? 'Move to cart' : 'Save for later'}</button>
          <button onClick={() => remove(l.itemId)} className="inline-flex items-center gap-1 text-xs font-medium text-red-600 hover:underline"><Trash2 className="h-3.5 w-3.5" />Remove</button>
        </div>
      </div>
    </li>
  );
}
export default function CartPage() {
  const { cart, load, loading, coupon } = useCart(); const [code, setCode] = useState(''); const [busy, setBusy] = useState(false);
  useEffect(() => { load(); }, [load]);
  const apply = async (e: FormEvent) => { e.preventDefault(); if (!code.trim()) return; setBusy(true); if (await coupon(code.trim())) setCode(''); setBusy(false); };
  if (!cart && loading) return <Spinner />;
  const empty = !cart || (cart.lines.length === 0 && cart.savedForLater.length === 0);
  return (
    <div className="container-x py-8">
      <h1 className="mb-6 font-display text-3xl font-semibold">Shopping cart</h1>
      {empty ? <EmptyState icon={<ShoppingBag className="h-6 w-6" />} title="Your cart is empty" hint="Browse our collections and add something you love." action={<Link to="/products" className="btn-primary">Start shopping</Link>} /> : (
        <div className="grid gap-8 lg:grid-cols-[1fr_380px]">
          <div className="space-y-6">
            {cart!.lines.length > 0 && <div className="card px-5"><ul className="divide-y divide-primary-100">{cart!.lines.map((l) => <Line key={l.itemId} l={l} />)}</ul></div>}
            {cart!.issues.length > 0 && <div role="alert" className="rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800"><p className="font-semibold">Please review your cart</p><ul className="ml-4 mt-1 list-disc">{cart!.issues.map((i) => <li key={i}>{i}</li>)}</ul></div>}
            {cart!.savedForLater.length > 0 && <div><h2 className="mb-2 text-lg font-semibold">Saved for later ({cart!.savedForLater.length})</h2><div className="card px-5"><ul className="divide-y divide-primary-100">{cart!.savedForLater.map((l) => <Line key={l.itemId} l={l} saved />)}</ul></div></div>}
          </div>
          <div className="space-y-4 lg:sticky lg:top-28 lg:self-start">
            <form onSubmit={apply} className="card p-5"><label htmlFor="coupon" className="label flex items-center gap-1"><Tag className="h-3.5 w-3.5" />Promo code</label>
              {cart!.couponCode ? <div className="flex items-center justify-between rounded-lg bg-emerald-50 px-3 py-2 text-sm"><span className="font-semibold text-emerald-700">{cart!.couponCode} applied</span><button type="button" className="text-xs text-red-600 hover:underline" onClick={() => coupon(undefined)}>Remove</button></div>
                : <div className="flex gap-2"><Input id="coupon" value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} placeholder="WELCOME10" maxLength={40} /><Button variant="outline" loading={busy}>Apply</Button></div>}</form>
            <Summary cart={cart!}>
              {cart!.freeShippingRemaining ? <p className="mt-3 rounded-lg bg-gold-50 p-2.5 text-center text-xs text-gold-700">Add {money(cart!.freeShippingRemaining)} more for free shipping</p> : null}
              <Link to="/checkout" aria-disabled={cart!.lines.length === 0} className={`btn-gold mt-4 w-full py-3 ${cart!.lines.length === 0 ? 'pointer-events-none opacity-50' : ''}`}>Proceed to checkout</Link>
              <Link to="/products" className="mt-2 block text-center text-sm text-primary hover:underline">Continue shopping</Link>
            </Summary>
          </div>
        </div>)}
    </div>
  );
}
