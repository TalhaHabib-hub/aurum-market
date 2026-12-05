import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Heart, Minus, Plus, ShoppingBag, Store, Truck, ShieldCheck, RotateCcw, BadgeCheck } from 'lucide-react';
import { useFetch } from '@/hooks/useQuery';
import type { Paged, Product } from '@/types';
import { Badge, Button, ErrorState, Skeleton, Stars, Tabs, EmptyState } from '@/components/ui';
import { ProductGrid, Section, ProductImage } from '@/components/product/ProductCard';
import { useCart } from '@/store/cart';
import { useAuth } from '@/store/auth';
import { useWishlist } from '@/store/wishlist';
import { money, dateShort, cn } from '@/utils/format';
import { toast } from '@/store/toast';

interface Review { _id: string; rating: number; title?: string; body?: string; createdAt: string; verifiedPurchase: boolean; customer?: { name: string }; sellerReply?: { body: string } }

export default function ProductDetail() {
  const { slug } = useParams(); const nav = useNavigate();
  const { data, loading, error, refetch } = useFetch<{ product: Product; store?: { name: string; slug: string } | null }>(slug ? `/products/${slug}` : null);
  const p = data?.product;
  const related = useFetch<{ items: Product[] }>(p ? `/products/${p._id}/related` : null);
  const reviews = useFetch<{ items: Review[]; distribution: Record<string, number>; meta: { total: number } }>(p ? `/products/${p._id}/reviews` : null);
  const [img, setImg] = useState(0); const [qty, setQty] = useState(1); const [sel, setSel] = useState<Record<string, string>>({}); const [tab, setTab] = useState('description'); const [busy, setBusy] = useState(false);
  const add = useCart((s) => s.add); const user = useAuth((s) => s.user); const { ids, toggle } = useWishlist();
  useEffect(() => { setImg(0); setQty(1); setSel({}); window.scrollTo(0, 0); }, [slug]);
  const optionNames = useMemo(() => p?.optionNames?.length ? p.optionNames : Array.from(new Set((p?.variants ?? []).flatMap((v) => Object.keys(v.options)))), [p]);
  const variant = useMemo(() => p?.variants?.find((v) => optionNames.every((n) => v.options[n] === sel[n])), [p, sel, optionNames]);
  if (error) return <div className="container-x py-16"><ErrorState message={error} onRetry={refetch} /></div>;
  if (loading || !p) return <div className="container-x grid gap-8 py-8 md:grid-cols-2"><Skeleton className="aspect-square" /><div className="space-y-4"><Skeleton className="h-8 w-2/3" /><Skeleton className="h-6 w-1/3" /><Skeleton className="h-32" /></div></div>;
  const price = variant?.displayPrice ?? p.displayPrice; const list = variant?.price ?? p.price; const avail = p.hasVariants ? variant?.available ?? 0 : p.available ?? p.stockTotal;
  const needsChoice = p.hasVariants && !variant; const imgs = [...(variant?.image ? [{ url: variant.image }] : []), ...p.images];
  const addToCart = async (buyNow = false) => { if (needsChoice) { toast.error(`Please choose ${optionNames.join(' & ').toLowerCase()}`); return; } setBusy(true); const ok = await add(p._id, qty, variant?.id); setBusy(false); if (ok && buyNow) nav('/checkout'); };
  const liked = ids.has(p._id);
  return (
    <>
      <div className="container-x py-6">
        <nav className="mb-4 text-xs text-ink" aria-label="Breadcrumb"><Link to="/" className="hover:underline">Home</Link> / {p.category && <><Link to={`/category/${p.category.slug}`} className="hover:underline">{p.category.name}</Link> / </>}<span className="text-primary">{p.title}</span></nav>
        <div className="grid gap-8 lg:grid-cols-2">
          <div><div className="card aspect-square overflow-hidden"><ProductImage src={imgs[img]?.url} alt={p.title} className="h-full w-full" /></div>
            {imgs.length > 1 && <div className="mt-3 flex gap-2 overflow-x-auto">{imgs.map((im, i) => <button key={i} onClick={() => setImg(i)} aria-label={`Image ${i + 1}`} className={cn('h-20 w-20 shrink-0 overflow-hidden rounded-lg border-2', i === img ? 'border-gold' : 'border-transparent')}><ProductImage src={im.url} alt="" className="h-full w-full" /></button>)}</div>}</div>
          <div>
            {p.brand && <Link to={`/brand/${p.brand.slug}`} className="text-xs font-semibold uppercase tracking-widest text-gold-600 hover:underline">{p.brand.name}</Link>}
            <h1 className="mt-1 font-display text-3xl font-semibold">{p.title}</h1>
            <div className="mt-2 flex items-center gap-3"><Stars value={p.ratingAvg} count={p.ratingCount} size={16} /><span className="text-sm text-ink">{p.soldCount > 0 && `${p.soldCount} sold`}</span></div>
            <div className="mt-4 flex items-baseline gap-3"><span className="text-3xl font-bold text-primary">{money(price)}</span>{price < list && <><span className="text-lg text-ink line-through">{money(list)}</span><Badge tone="gold">Save {Math.round((1 - price / list) * 100)}%</Badge></>}</div>
            {p.shortDescription && <p className="mt-3 text-ink">{p.shortDescription}</p>}
            {optionNames.map((n) => { const values = Array.from(new Set(p.variants?.map((v) => v.options[n]).filter(Boolean))); return (
              <div key={n} className="mt-5"><p className="label">{n}{sel[n] && <span className="ml-2 normal-case text-primary">{sel[n]}</span>}</p><div className="flex flex-wrap gap-2">{values.map((v) => { const ok = p.variants?.some((x) => x.options[n] === v && x.available > 0); return <button key={v} onClick={() => setSel({ ...sel, [n]: v })} aria-pressed={sel[n] === v} className={cn('rounded-lg border px-4 py-2 text-sm font-medium', sel[n] === v ? 'border-gold bg-gold-50 text-primary' : 'border-primary-200 hover:border-primary', !ok && 'opacity-50 line-through')}>{v}</button>; })}</div></div>); })}
            <p className={cn('mt-4 text-sm font-medium', avail > 0 ? (avail <= 5 ? 'text-amber-700' : 'text-emerald-700') : 'text-red-600')}>{needsChoice ? 'Select options to see availability' : avail > 5 ? 'In stock' : avail > 0 ? `Only ${avail} left` : 'Out of stock'}</p>
            <div className="mt-5 flex flex-wrap items-center gap-3">
              <div className="flex items-center rounded-lg border border-primary-200 bg-white"><button aria-label="Decrease quantity" className="p-3" onClick={() => setQty(Math.max(1, qty - 1))}><Minus className="h-4 w-4" /></button><span className="w-10 text-center font-semibold" aria-live="polite">{qty}</span><button aria-label="Increase quantity" className="p-3" onClick={() => setQty(Math.min(Math.max(avail, 1), qty + 1, 99))}><Plus className="h-4 w-4" /></button></div>
              <Button className="flex-1 sm:flex-none sm:px-8" disabled={avail < 1 && !needsChoice} loading={busy} onClick={() => addToCart(false)}><ShoppingBag className="h-4 w-4" />Add to cart</Button>
              <Button variant="gold" disabled={avail < 1 && !needsChoice} onClick={() => addToCart(true)}>Buy now</Button>
              <button aria-label={liked ? 'Remove from wishlist' : 'Add to wishlist'} aria-pressed={liked} onClick={() => (user ? toggle(p._id) : nav('/login'))} className="rounded-lg border border-primary-200 bg-white p-3 hover:bg-primary-50"><Heart className={cn('h-5 w-5', liked && 'fill-red-500 text-red-500')} /></button>
            </div>
            <ul className="mt-6 grid gap-3 rounded-xl bg-white p-4 text-sm shadow-card sm:grid-cols-3"><li className="flex items-center gap-2"><Truck className="h-4 w-4 text-gold-600" />Fast delivery</li><li className="flex items-center gap-2"><ShieldCheck className="h-4 w-4 text-gold-600" />Secure checkout</li><li className="flex items-center gap-2"><RotateCcw className="h-4 w-4 text-gold-600" />Easy returns</li></ul>
            {data?.store && <Link to={`/store/${data.store.slug}`} className="mt-4 flex items-center gap-3 rounded-xl border border-primary-100 bg-white p-3 hover:border-gold"><span className="grid h-10 w-10 place-items-center rounded-full bg-primary text-gold"><Store className="h-5 w-5" /></span><div><p className="text-xs text-ink">Sold by</p><p className="font-semibold text-primary">{data.store.name}</p></div></Link>}
            <p className="mt-3 text-xs text-ink">SKU: {variant?.sku ?? p.sku}</p>
          </div>
        </div>
        <div className="mt-12"><Tabs value={tab} onChange={setTab} tabs={[{ value: 'description', label: 'Description' }, { value: 'specs', label: 'Specifications' }, { value: 'reviews', label: 'Reviews', count: p.ratingCount }]} />
          <div className="card p-6">
            {tab === 'description' && <div className="prose max-w-none whitespace-pre-line text-ink">{p.description || 'No description provided.'}</div>}
            {tab === 'specs' && (p.attributes?.length ? <dl className="grid gap-x-8 gap-y-2 sm:grid-cols-2">{p.attributes.map((a, i) => <div key={i} className="flex justify-between border-b border-primary-100 py-2 text-sm"><dt className="text-ink">{a.name}</dt><dd className="font-medium text-primary">{a.value}</dd></div>)}</dl> : <p className="text-ink">No specifications listed.</p>)}
            {tab === 'reviews' && (reviews.loading ? <Skeleton className="h-24" /> : reviews.data?.items.length ? <ul className="divide-y divide-primary-100">{reviews.data.items.map((r) => <li key={r._id} className="py-4"><div className="flex items-center gap-2"><Stars value={r.rating} />{r.verifiedPurchase && <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700"><BadgeCheck className="h-3.5 w-3.5" />Verified purchase</span>}</div>{r.title && <p className="mt-1 font-semibold text-primary">{r.title}</p>}{r.body && <p className="mt-1 text-sm text-ink">{r.body}</p>}<p className="mt-1 text-xs text-primary-400">{r.customer?.name ?? 'Customer'} · {dateShort(r.createdAt)}</p>{r.sellerReply && <p className="mt-2 rounded-lg bg-warm-100 p-3 text-sm"><b>Seller reply:</b> {r.sellerReply.body}</p>}</li>)}</ul> : <EmptyState title="No reviews yet" hint="Only customers who received this product can review it." />)}
          </div></div>
      </div>
      {(related.data?.items.length ?? 0) > 0 && <Section title="You may also like"><ProductGrid items={related.data!.items} /></Section>}
    </>
  );
}
void (null as unknown as Paged<Product>);
