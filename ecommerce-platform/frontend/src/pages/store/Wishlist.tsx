import { Heart } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useFetch } from '@/hooks/useQuery';
import type { Product } from '@/types';
import { ProductGrid } from '@/components/product/ProductCard';
import { EmptyState, ErrorState } from '@/components/ui';
import { useWishlist } from '@/store/wishlist';

export default function Wishlist() {
  const { data, loading, error, refetch } = useFetch<{ items: Product[] }>('/me/wishlist'); const ids = useWishlist((s) => s.ids);
  const items = data?.items.filter((p) => ids.has(p._id));
  return <div className="container-x py-8"><h1 className="mb-6 font-display text-3xl font-semibold">My wishlist</h1>{error ? <ErrorState message={error} onRetry={refetch} /> : !loading && !items?.length ? <EmptyState icon={<Heart className="h-6 w-6" />} title="Nothing saved yet" hint="Tap the heart on any product to keep it here." action={<Link to="/products" className="btn-primary">Discover products</Link>} /> : <ProductGrid items={items} loading={loading} />}</div>;
}
