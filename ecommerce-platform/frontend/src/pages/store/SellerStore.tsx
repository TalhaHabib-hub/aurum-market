import { useParams } from 'react-router-dom';
import { Star, Package, Store } from 'lucide-react';
import { useFetch } from '@/hooks/useQuery';
import type { Paged, Product } from '@/types';
import { ProductGrid } from '@/components/product/ProductCard';
import { EmptyState, ErrorState, Pagination, Spinner } from '@/components/ui';
import { useState } from 'react';
import { dateShort } from '@/utils/format';

export default function SellerStore() {
  const { slug } = useParams(); const [page, setPage] = useState(1);
  const st = useFetch<{ store: { name: string; description?: string; logo?: string; banner?: string; themeColor?: string; policies?: { shipping?: string; returns?: string } }; stats: { products: number; rating: number; reviews: number; since: string } }>(`/stores/${slug}`);
  const prods = useFetch<Paged<Product>>('/products', { store: slug, page, limit: 12 });
  if (st.loading) return <Spinner />; if (st.error || !st.data) return <div className="container-x py-16"><ErrorState message={st.error ?? 'Store not found'} /></div>;
  const { store, stats } = st.data;
  return (
    <>
      <div className="bg-navy"><div className="container-x flex flex-col items-center gap-5 py-12 text-center sm:flex-row sm:text-left"><span className="grid h-24 w-24 place-items-center rounded-2xl bg-gold text-4xl font-display font-bold text-navy">{store.logo ? <img src={store.logo} alt="" className="h-full w-full rounded-2xl object-cover" /> : store.name.slice(0, 1)}</span>
        <div><h1 className="font-display text-3xl font-semibold !text-white">{store.name}</h1><p className="mt-1 max-w-xl text-sm text-primary-200">{store.description}</p><div className="mt-3 flex flex-wrap justify-center gap-4 text-sm text-gold-200 sm:justify-start"><span className="inline-flex items-center gap-1"><Package className="h-4 w-4" />{stats.products} products</span><span className="inline-flex items-center gap-1"><Star className="h-4 w-4" />{stats.rating || '—'} ({stats.reviews} reviews)</span><span className="inline-flex items-center gap-1"><Store className="h-4 w-4" />Since {dateShort(stats.since)}</span></div></div></div></div>
      <div className="container-x py-8">{!prods.loading && !prods.data?.items.length ? <EmptyState title="No products yet" /> : <ProductGrid items={prods.data?.items} loading={prods.loading} />}<Pagination meta={prods.data?.meta} onPage={setPage} />
        {(store.policies?.shipping || store.policies?.returns) && <div className="mt-10 grid gap-4 md:grid-cols-2">{store.policies?.shipping && <div className="card p-5"><h2 className="font-semibold">Shipping policy</h2><p className="mt-1 text-sm text-ink">{store.policies.shipping}</p></div>}{store.policies?.returns && <div className="card p-5"><h2 className="font-semibold">Returns policy</h2><p className="mt-1 text-sm text-ink">{store.policies.returns}</p></div>}</div>}</div>
    </>
  );
}
