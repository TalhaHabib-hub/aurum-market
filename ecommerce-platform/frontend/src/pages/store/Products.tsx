import { useMemo, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { SlidersHorizontal, X } from 'lucide-react';
import { useFetch } from '@/hooks/useQuery';
import type { Brand, Category, Paged, Product } from '@/types';
import { ProductGrid } from '@/components/product/ProductCard';
import { Button, EmptyState, ErrorState, Pagination, Select } from '@/components/ui';
import { money } from '@/utils/format';

const SORTS = [['relevance', 'Relevance'], ['newest', 'Newest'], ['popular', 'Most popular'], ['rating', 'Top rated'], ['price_asc', 'Price: low to high'], ['price_desc', 'Price: high to low']];

export default function ProductsPage({ mode = 'all' }: { mode?: 'all' | 'category' | 'brand' }) {
  const { slug } = useParams(); const [sp, setSp] = useSearchParams(); const [filters, setFilters] = useState(false);
  const params = useMemo(() => { const o: Record<string, string> = Object.fromEntries(sp.entries()); if (mode === 'category' && slug) o.category = slug; if (mode === 'brand' && slug) o.brand = slug; o.limit = '12'; return o; }, [sp, mode, slug]);
  const { data, loading, error, refetch } = useFetch<Paged<Product>>('/products', params);
  const cats = useFetch<{ flat: Category[] }>('/categories'); const brands = useFetch<{ brands: Brand[] }>('/brands');
  const catInfo = useFetch<{ category: Category; children: Category[]; breadcrumbs: { name: string; slug: string }[] }>(mode === 'category' && slug ? `/categories/${slug}` : null);
  const set = (k: string, v?: string) => { const n = new URLSearchParams(sp); v ? n.set(k, v) : n.delete(k); n.delete('page'); setSp(n); };
  const active = ['q', 'category', 'brand', 'minPrice', 'maxPrice', 'minRating', 'onSale', 'inStock'].filter((k) => sp.get(k));
  const title = mode === 'category' ? catInfo.data?.category.name ?? 'Category' : mode === 'brand' ? brands.data?.brands.find((b) => b.slug === slug)?.name ?? 'Brand' : sp.get('q') ? `Results for “${sp.get('q')}”` : sp.get('onSale') ? 'Offers & deals' : 'All products';
  const panel = (
    <div className="space-y-6 text-sm">
      {mode !== 'category' && <div><h3 className="label">Category</h3><ul className="space-y-1">{cats.data?.flat.filter((c) => !c.parent).map((c) => <li key={c._id}><button onClick={() => set('category', sp.get('category') === c.slug ? undefined : c.slug)} className={`w-full rounded px-2 py-1.5 text-left hover:bg-primary-50 ${sp.get('category') === c.slug ? 'bg-gold-50 font-semibold text-gold-700' : ''}`}>{c.name} <span className="text-ink">({c.productCount})</span></button></li>)}</ul></div>}
      {mode !== 'brand' && <div><h3 className="label">Brand</h3><ul className="space-y-1">{brands.data?.brands.map((b) => <li key={b._id}><label className="flex cursor-pointer items-center gap-2 rounded px-2 py-1 hover:bg-primary-50"><input type="radio" name="brand" checked={sp.get('brand') === b.slug} onChange={() => set('brand', b.slug)} className="accent-[#D4AF37]" />{b.name}</label></li>)}</ul></div>}
      <div><h3 className="label">Price</h3><form className="flex items-center gap-2" onSubmit={(e) => { e.preventDefault(); const f = new FormData(e.currentTarget); const n = new URLSearchParams(sp); for (const k of ['minPrice', 'maxPrice']) { const v = String(f.get(k) ?? ''); v ? n.set(k, v) : n.delete(k); } n.delete('page'); setSp(n); }}><input name="minPrice" type="number" min={0} placeholder="Min" defaultValue={sp.get('minPrice') ?? ''} className="input !px-2" aria-label="Minimum price" /><span>–</span><input name="maxPrice" type="number" min={0} placeholder="Max" defaultValue={sp.get('maxPrice') ?? ''} className="input !px-2" aria-label="Maximum price" /><Button variant="outline" className="!px-3">Go</Button></form></div>
      <div><h3 className="label">Rating</h3>{[4, 3, 2].map((r) => <button key={r} onClick={() => set('minRating', sp.get('minRating') === String(r) ? undefined : String(r))} className={`block w-full rounded px-2 py-1.5 text-left hover:bg-primary-50 ${sp.get('minRating') === String(r) ? 'bg-gold-50 font-semibold' : ''}`}>{r}★ & up</button>)}</div>
      <div className="space-y-2"><label className="flex items-center gap-2"><input type="checkbox" checked={sp.get('onSale') === 'true'} onChange={(e) => set('onSale', e.target.checked ? 'true' : undefined)} className="accent-[#D4AF37]" />On sale</label><label className="flex items-center gap-2"><input type="checkbox" checked={sp.get('inStock') === 'true'} onChange={(e) => set('inStock', e.target.checked ? 'true' : undefined)} className="accent-[#D4AF37]" />In stock only</label></div>
      {active.length > 0 && <Button variant="ghost" className="w-full" onClick={() => setSp(new URLSearchParams())}><X className="h-4 w-4" />Clear all filters</Button>}
    </div>
  );
  return (
    <div className="container-x py-6">
      <nav className="mb-3 text-xs text-ink" aria-label="Breadcrumb"><Link to="/" className="hover:underline">Home</Link> / <Link to="/products" className="hover:underline">Products</Link>{catInfo.data?.breadcrumbs.map((b) => <span key={b.slug}> / <Link to={`/category/${b.slug}`} className="hover:underline">{b.name}</Link></span>)}</nav>
      <div className="mb-5 flex flex-wrap items-end justify-between gap-3"><div><h1 className="font-display text-3xl font-semibold">{title}</h1>{data && <p className="text-sm text-ink">{data.meta.total} product{data.meta.total === 1 ? '' : 's'}</p>}</div>
        <div className="flex items-center gap-2"><Button variant="outline" className="lg:hidden" onClick={() => setFilters(true)}><SlidersHorizontal className="h-4 w-4" />Filters{active.length ? ` (${active.length})` : ''}</Button><Select aria-label="Sort products" value={sp.get('sort') ?? 'relevance'} onChange={(e) => set('sort', e.target.value === 'relevance' ? undefined : e.target.value)} className="!w-auto">{SORTS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</Select></div></div>
      {catInfo.data?.children.length ? <div className="mb-5 flex flex-wrap gap-2">{catInfo.data.children.map((c) => <Link key={c._id} to={`/category/${c.slug}`} className="rounded-full bg-white px-4 py-1.5 text-sm font-medium text-primary shadow-card hover:bg-gold-50">{c.name}</Link>)}</div> : null}
      {active.length > 0 && <div className="mb-4 flex flex-wrap gap-2">{active.map((k) => <button key={k} onClick={() => set(k)} className="inline-flex items-center gap-1 rounded-full bg-primary px-3 py-1 text-xs text-white">{k === 'minPrice' ? `from ${money(Number(sp.get(k)))}` : k === 'maxPrice' ? `to ${money(Number(sp.get(k)))}` : `${k}: ${sp.get(k)}`}<X className="h-3 w-3" /></button>)}</div>}
      <div className="grid gap-8 lg:grid-cols-[230px_1fr]">
        <aside className="card hidden h-fit p-5 lg:block">{panel}</aside>
        <div>{error ? <ErrorState message={error} onRetry={refetch} /> : !loading && data?.items.length === 0 ? <EmptyState title="No products match" hint="Try removing a filter or searching for something else." action={<Button onClick={() => setSp(new URLSearchParams())}>Reset filters</Button>} /> : <ProductGrid items={data?.items} loading={loading} cols={3} />}
          <Pagination meta={data?.meta} onPage={(p) => { const n = new URLSearchParams(sp); n.set('page', String(p)); setSp(n); window.scrollTo({ top: 0, behavior: 'smooth' }); }} /></div>
      </div>
      {filters && <div className="fixed inset-0 z-50 lg:hidden"><div className="absolute inset-0 bg-navy/60" onClick={() => setFilters(false)} /><div className="absolute inset-y-0 right-0 w-80 max-w-full overflow-y-auto bg-white p-5 animate-slide-in"><div className="mb-4 flex items-center justify-between"><h2 className="text-lg font-semibold">Filters</h2><button aria-label="Close filters" onClick={() => setFilters(false)}><X className="h-5 w-5" /></button></div>{panel}<Button className="mt-6 w-full" onClick={() => setFilters(false)}>Show results</Button></div></div>}
    </div>
  );
}
