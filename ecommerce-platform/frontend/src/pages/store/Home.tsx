import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ChevronLeft, ChevronRight, Truck, ShieldCheck, RotateCcw, Headphones } from 'lucide-react';
import { useFetch } from '@/hooks/useQuery';
import type { Banner, Brand, Category, Product } from '@/types';
import { ProductGrid, Section, ProductImage } from '@/components/product/ProductCard';
import { ErrorState, Skeleton } from '@/components/ui';
import { Newsletter } from '@/components/layout/StoreFooter';
import { dateShort } from '@/utils/format';

interface Home { banners: Banner[]; categories: Category[]; brands: Brand[]; trending: Product[]; bestSellers: Product[]; newArrivals: Product[]; offers: Product[]; recommended: Product[]; promotions: { _id: string; name: string; badge?: string; endsAt?: string }[] }

function Hero({ banners }: { banners: Banner[] }) {
  const hero = banners.filter((b) => b.position === 'hero'); const [i, setI] = useState(0);
  useEffect(() => { if (hero.length < 2) return; const t = setInterval(() => setI((x) => (x + 1) % hero.length), 6000); return () => clearInterval(t); }, [hero.length]);
  if (!hero.length) return <div className="bg-gradient-to-br from-navy to-primary py-24 text-center"><h1 className="font-display text-4xl !text-gold-200">Welcome</h1></div>;
  const b = hero[i];
  return (
    <section className="relative overflow-hidden bg-navy" aria-roledescription="carousel" aria-label="Featured collections">
      <div className="absolute inset-0 opacity-50"><ProductImage src={b.image} alt={b.title} className="h-full w-full" /></div>
      <div className="absolute inset-0 bg-gradient-to-r from-navy via-navy/80 to-transparent" />
      <div className="container-x relative flex min-h-[380px] items-center py-14 sm:min-h-[460px]">
        <div className="max-w-xl animate-slide-in" key={b._id}>
          <p className="mb-3 text-xs font-semibold uppercase tracking-[0.3em] text-gold">Curated for you</p>
          <h1 className="font-display text-4xl font-semibold leading-tight !text-white sm:text-6xl">{b.title}</h1>
          {b.subtitle && <p className="mt-4 text-base text-primary-200 sm:text-lg">{b.subtitle}</p>}
          <Link to={b.link || '/products'} className="btn-gold mt-8 px-7 py-3">{b.ctaLabel || 'Shop now'}</Link>
        </div>
        {hero.length > 1 && (<><div className="absolute bottom-5 left-1/2 flex -translate-x-1/2 gap-2">{hero.map((_, k) => <button key={k} aria-label={`Slide ${k + 1}`} onClick={() => setI(k)} className={`h-2 rounded-full transition-all ${k === i ? 'w-7 bg-gold' : 'w-2 bg-white/40'}`} />)}</div>
          <button aria-label="Previous slide" onClick={() => setI((i - 1 + hero.length) % hero.length)} className="absolute left-3 top-1/2 hidden -translate-y-1/2 rounded-full bg-white/15 p-2 text-white hover:bg-white/30 sm:block"><ChevronLeft /></button>
          <button aria-label="Next slide" onClick={() => setI((i + 1) % hero.length)} className="absolute right-3 top-1/2 hidden -translate-y-1/2 rounded-full bg-white/15 p-2 text-white hover:bg-white/30 sm:block"><ChevronRight /></button></>)}
      </div>
    </section>
  );
}
const perks = [[Truck, 'Free shipping', 'On qualifying orders'], [ShieldCheck, 'Secure payments', 'Verified & encrypted'], [RotateCcw, 'Easy returns', 'Within the return window'], [Headphones, 'Real support', 'We reply fast']] as const;

export default function HomePage() {
  const { data, loading, error, refetch } = useFetch<Home>('/home');
  if (error) return <div className="container-x py-16"><ErrorState message={error} onRetry={refetch} /></div>;
  if (loading || !data) return <div className="container-x space-y-6 py-8"><Skeleton className="h-72 w-full" /><div className="grid grid-cols-3 gap-4 sm:grid-cols-6">{Array.from({ length: 6 }).map((_, i) => <Skeleton key={i} className="h-28" />)}</div><ProductGrid loading /></div>;
  const promo = data.banners.filter((b) => b.position === 'promo');
  return (
    <>
      <Hero banners={data.banners} />
      <div className="border-b border-primary-100 bg-white"><div className="container-x grid grid-cols-2 gap-4 py-5 md:grid-cols-4">{perks.map(([Icon, t, s]) => <div key={t} className="flex items-center gap-3"><span className="rounded-full bg-gold-50 p-2.5 text-gold-600"><Icon className="h-5 w-5" /></span><div><p className="text-sm font-semibold text-primary">{t}</p><p className="text-xs text-ink">{s}</p></div></div>)}</div></div>
      <Section title="Shop by category" subtitle="Find what you love, faster">
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">{data.categories.slice(0, 10).map((c) => (
          <Link key={c._id} to={`/category/${c.slug}`} className="group relative aspect-[4/3] overflow-hidden rounded-xl bg-primary"><ProductImage src={c.image} alt={c.name} className="h-full w-full opacity-80 transition duration-500 group-hover:scale-110" /><div className="absolute inset-0 bg-gradient-to-t from-navy/90 via-navy/20 to-transparent" /><span className="absolute bottom-3 left-3 font-display text-lg font-semibold text-white">{c.name}</span></Link>))}</div>
      </Section>
      {promo.length > 0 && <div className="container-x"><div className="rounded-2xl bg-gradient-to-r from-gold-100 to-gold-50 px-6 py-5 text-center"><Link to={promo[0].link || '/products'} className="font-display text-xl font-semibold text-primary hover:underline">{promo[0].title}<span className="ml-2 text-sm font-normal text-ink">{promo[0].subtitle}</span></Link></div></div>}
      <Section title="Trending now" subtitle="What everyone is looking at" to="/products?sort=popular"><ProductGrid items={data.trending} /></Section>
      <Section title="Best sellers" subtitle="Loved, rated and re-ordered" to="/products?sort=rating"><ProductGrid items={data.bestSellers} /></Section>
      {data.offers.length > 0 && <div className="bg-warm-200"><Section title="Offers & deals" subtitle={data.promotions[0]?.endsAt ? `${data.promotions[0].name} ends ${dateShort(data.promotions[0].endsAt)}` : 'Limited-time savings'} to="/products?onSale=true"><ProductGrid items={data.offers} /></Section></div>}
      <Section title="New arrivals" subtitle="Fresh in this week" to="/products?sort=newest"><ProductGrid items={data.newArrivals} /></Section>
      {data.recommended.length > 0 && <Section title="Recommended for you" subtitle="Picked from what's popular and what you viewed"><ProductGrid items={data.recommended} /></Section>}
      <Section title="Featured brands">
        <div className="grid grid-cols-3 gap-3 sm:grid-cols-4 lg:grid-cols-7">{data.brands.map((b) => <Link key={b._id} to={`/products?brand=${b.slug}`} className="card flex h-20 items-center justify-center px-3 text-center font-display text-lg font-semibold text-primary transition hover:shadow-pop hover:text-gold-600">{b.name}</Link>)}</div>
      </Section>
      <Newsletter />
    </>
  );
}
