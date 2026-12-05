import { Link, useParams } from 'react-router-dom';
import { CheckCircle2 } from 'lucide-react';
import { useFetch } from '@/hooks/useQuery';
import type { Order } from '@/types';
import { ErrorState, Spinner } from '@/components/ui';
import { money } from '@/utils/format';

export default function OrderSuccess() {
  const { id } = useParams(); const { data, loading, error, refetch } = useFetch<{ order: Order }>(`/me/orders/${id}`);
  if (loading) return <Spinner />; if (error || !data) return <div className="container-x py-16"><ErrorState message={error ?? 'Order not found'} onRetry={refetch} /></div>;
  const o = data.order;
  return (
    <div className="container-x max-w-2xl py-14 text-center">
      <CheckCircle2 className="mx-auto h-16 w-16 text-emerald-600" />
      <h1 className="mt-4 font-display text-3xl font-semibold">Thank you — order placed!</h1>
      <p className="mt-2 text-ink">Order <b className="text-primary">{o.orderNumber}</b> · {money(o.total)}</p>
      <div className="card mx-auto mt-6 p-5 text-left text-sm"><p><b>Payment:</b> {o.paymentMethod.replace('_', ' ')} ({o.paymentStatus})</p>{o.paymentMethod === 'cod' && <p className="mt-1 text-ink">Please keep the exact amount ready for the rider.</p>}{o.paymentMethod === 'bank_transfer' && o.paymentStatus !== 'paid' && <p className="mt-1 text-ink">Transfer the amount and submit your reference from the order page so we can verify it.</p>}<p className="mt-1"><b>Ship to:</b> {o.shippingAddress?.fullName}, {o.shippingAddress?.line1}, {o.shippingAddress?.city}</p><p className="mt-1 text-ink">A confirmation email has been sent to you.</p></div>
      <div className="mt-6 flex flex-wrap justify-center gap-3"><Link to={`/account/orders/${o._id}`} className="btn-primary">Track order</Link><Link to="/products" className="btn-outline">Continue shopping</Link></div>
    </div>
  );
}
