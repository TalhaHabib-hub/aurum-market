import { Link } from 'react-router-dom';
import { Heart, ShoppingBag } from 'lucide-react';
import type { Product } from '@/types';
import { money, cn } from '@/utils/format';
import { Stars, Badge } from '@/components/ui';
import { useCart } from '@/store/cart';
import { useWishlist } from '@/store/wishlist';
import { useAuth } from '@/store/auth';
import { toast } from '@/store/toast';
import { useNavigate } from 'react-router-dom';
import { useState } from 'react';

export function ProductImage({ src, alt, className }: { src?: string; alt: string; className?: string }) {
  const [bad, setBad] = useState(false);
  if (!src || bad) return <div className={cn('flex items-center justify-center bg-gradient-to-br from-warm-300 to-gold-100 text-3xl font-display text-gold-600', className)} aria-label={alt}>{alt.slice(0, 1)}</div>;
  return <img src={src} alt={alt} loading="lazy" onError={() => setBad(true)} className={cn('object-cover', className)} />;
}
export function ProductCard({ p }: { p: Product }) {
  const add = useCart((s) => s.add); const { ids, toggle } = useWishlist(); const user = useAuth((s) => s.user); const nav = useNavigate();
  const liked = ids.has(p._id);
  const onWish = (e: React.MouseEvent) => { e.preventDefault(); if (!user) { toast.info('Sign in to save items'); nav('/login', { state: { from: location.pathname } }); return; } toggle(p._id); };
  return (
    <article className="group card overflow-hidden transition hover:shadow-pop">
      <Link to={`/product/${p.slug}`} className="relative block aspect-square overflow-hidden bg-warm-200">
        <ProductImage src={p.images?.[0]?.url} alt={p.title} className="h-full w-full transition duration-500 group-hover:scale-105" />
        <div className="absolute left-2 top-2 flex flex-col gap-1">{p.onSale && <Badge tone="gold" className="bg-gold text-navy ring-0">-{p.discountPercent}%</Badge>}{!p.inStock && <Badge tone="red">Sold out</Badge>}</div>
        <button onClick={onWish} aria-label={liked ? 'Remove from wishlist' : 'Add to wishlist'} aria-pressed={liked} className="absolute right-2 top-2 rounded-full bg-white/90 p-2 shadow hover:bg-white"><Heart className={cn('h-4 w-4', liked ? 'fill-red-500 text-red-500' : 'text-primary')} /></button>
      </Link>
      <div className="p-3.5">
        {p.brand && <p className="text-[11px] font-semibold uppercase tracking-wider text-gold-600">{p.brand.name}</p>}
        <Link to={`/product/${p.slug}`} className="mt-0.5 line-clamp-2 min-h-[2.5rem] text-sm font-medium text-primary hover:underline">{p.title}</Link>
        <div className="mt-1"><Stars value={p.ratingAvg} count={p.ratingCount} /></div>
        <div className="mt-2 flex items-end justify-between gap-2">
          <div><span className="text-base font-bold text-primary">{money(p.displayPrice ?? p.finalPrice)}</span>{p.onSale && <span className="ml-2 text-xs text-ink line-through">{money(p.price)}</span>}</div>
          <button disabled={!p.inStock} onClick={() => (p.hasVariants ? nav(`/product/${p.slug}`) : add(p._id, 1))} aria-label={`Add ${p.title} to cart`} className="rounded-full bg-primary p-2 text-white transition hover:bg-gold hover:text-navy disabled:opacity-40"><ShoppingBag className="h-4 w-4" /></button>
        </div>
      </div>
    </article>
  );
}
export function ProductGrid({ items, loading, cols = 4 }: { items?: Product[]; loading?: boolean; cols?: 3 | 4 | 5 }) {
  const c = cols === 5 ? 'lg:grid-cols-5' : cols === 3 ? 'lg:grid-cols-3' : 'lg:grid-cols-4';
  if (loading) return <div className={`grid grid-cols-2 gap-3 sm:gap-5 md:grid-cols-3 ${c}`}>{Array.from({ length: 8 }).map((_, i) => <div key={i} className="card overflow-hidden"><div className="skeleton aspect-square" /><div className="space-y-2 p-3"><div className="skeleton h-3 w-1/3" /><div className="skeleton h-4 w-full" /><div className="skeleton h-4 w-1/2" /></div></div>)}</div>;
  return <div className={`grid grid-cols-2 gap-3 sm:gap-5 md:grid-cols-3 ${c}`}>{items?.map((p) => <ProductCard key={p._id} p={p} />)}</div>;
}
export function Section({ title, subtitle, to, children }: { title: string; subtitle?: string; to?: string; children: React.ReactNode }) {
  return <section className="container-x py-8 sm:py-10"><div className="mb-5 flex items-end justify-between gap-3"><div><h2 className="font-display text-2xl font-semibold sm:text-3xl">{title}</h2>{subtitle && <p className="mt-1 text-sm text-ink">{subtitle}</p>}</div>{to && <Link to={to} className="shrink-0 text-sm font-semibold text-gold-600 hover:underline">View all →</Link>}</div>{children}</section>;
}
