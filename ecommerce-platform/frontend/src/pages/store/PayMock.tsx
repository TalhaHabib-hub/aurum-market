import { useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { ShieldCheck } from 'lucide-react';
import { useFetch } from '@/hooks/useQuery';
import { post, errMsg } from '@/services/api';
import { Button, ErrorState, Spinner } from '@/components/ui';
import { money } from '@/utils/format';

/** Sandbox gateway page — only exists when PAYMENT_GATEWAY=mock. Real gateways redirect to their own hosted page. */
export default function PayMock() {
  const [sp] = useSearchParams(); const ref = sp.get('ref') ?? ''; const nav = useNavigate(); const [busy, setBusy] = useState(''); const [err, setErr] = useState<string | null>(null);
  const { data, loading, error } = useFetch<{ amount: number; currency: string; orderNumber: string; orderId: string; status: string }>(ref ? '/payments/mock/info' : null, { ref });
  if (loading) return <Spinner />; if (error || !data) return <div className="container-x py-16"><ErrorState message={error ?? 'Unknown payment'} /></div>;
  const go = async (outcome: 'success' | 'failure') => { setBusy(outcome); try { await post('/payments/mock/complete', { reference: ref, outcome }); nav(outcome === 'success' ? `/order-success/${data.orderId}` : `/account/orders/${data.orderId}`, { replace: true }); } catch (e) { setErr(errMsg(e)); } finally { setBusy(''); } };
  return (
    <div className="container-x max-w-md py-14"><div className="card p-6 text-center"><ShieldCheck className="mx-auto h-10 w-10 text-gold-600" /><h1 className="mt-3 text-xl font-semibold">Sandbox payment</h1><p className="mt-1 text-sm text-ink">Test gateway — no real money moves. Order {data.orderNumber}</p><p className="my-4 text-3xl font-bold text-primary">{money(data.amount, data.currency)}</p>
      {err && <ErrorState message={err} />}<div className="mt-4 grid gap-2"><Button variant="gold" loading={busy === 'success'} onClick={() => go('success')}>Simulate successful payment</Button><Button variant="outline" loading={busy === 'failure'} onClick={() => go('failure')}>Simulate failed payment</Button></div></div></div>
  );
}
