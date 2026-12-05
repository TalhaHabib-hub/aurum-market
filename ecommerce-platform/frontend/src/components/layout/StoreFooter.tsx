import { FormEvent, useState } from 'react';
import { Link } from 'react-router-dom';
import { post, errMsg } from '@/services/api';
import { toast } from '@/store/toast';
import { useSettings } from '@/store/settings';
import { Button } from '@/components/ui';
import { Mail, Phone, MapPin } from 'lucide-react';

export function Newsletter() {
  const [email, setEmail] = useState(''); const [busy, setBusy] = useState(false);
  const submit = async (e: FormEvent) => { e.preventDefault(); setBusy(true); try { await post('/newsletter', { email }); toast.success('Subscribed — welcome!'); setEmail(''); } catch (er) { toast.error(errMsg(er)); } finally { setBusy(false); } };
  return (
    <section className="bg-primary"><div className="container-x flex flex-col items-center gap-5 py-12 text-center md:flex-row md:justify-between md:text-left">
      <div><h2 className="font-display text-2xl font-semibold !text-white sm:text-3xl">Join the inner circle</h2><p className="mt-1 text-sm text-primary-200">New arrivals, private offers and styling notes — no spam.</p></div>
      <form onSubmit={submit} className="flex w-full max-w-md gap-2"><input required type="email" value={email} onChange={(e) => setEmail(e.target.value)} aria-label="Email address" placeholder="you@example.com" className="input flex-1 !rounded-full" /><Button variant="gold" loading={busy} className="!rounded-full px-6">Subscribe</Button></form>
    </div></section>
  );
}
export function StoreFooter() {
  const s = useSettings((x) => x.settings); const name = s['store.name'] || 'Aurum Market';
  const col = (title: string, links: [string, string][]) => <div><h4 className="mb-3 text-sm font-semibold uppercase tracking-wider text-gold">{title}</h4><ul className="space-y-2 text-sm text-primary-200">{links.map(([t, to]) => <li key={t}><Link className="hover:text-white" to={to}>{t}</Link></li>)}</ul></div>;
  return (
    <footer className="bg-navy text-primary-200">
      <div className="container-x grid gap-10 py-12 sm:grid-cols-2 lg:grid-cols-5">
        <div className="lg:col-span-2"><p className="font-display text-2xl font-semibold text-white">{name}</p><p className="mt-3 max-w-sm text-sm">A multi-vendor marketplace for jewellery, technology and everyday luxuries — delivered with care.</p>
          <ul className="mt-5 space-y-2 text-sm"><li className="flex items-center gap-2"><Mail className="h-4 w-4 text-gold" />{s['store.email'] || 'support@example.com'}</li><li className="flex items-center gap-2"><Phone className="h-4 w-4 text-gold" />{s['store.phone'] || '+92 300 0000000'}</li><li className="flex items-center gap-2"><MapPin className="h-4 w-4 text-gold" />{s['store.address'] || 'Chitral, Pakistan'}</li></ul></div>
        {col('Shop', [['All products', '/products'], ['Offers', '/products?onSale=true'], ['New arrivals', '/products?sort=newest'], ['Best sellers', '/products?sort=popular']])}
        {col('Account', [['My account', '/account'], ['My orders', '/account/orders'], ['Wishlist', '/wishlist'], ['Support', '/account/tickets']])}
        {col('Sell with us', [['Become a seller', '/register-seller'], ['Seller sign in', '/login'], ['Help centre', '/account/tickets']])}
      </div>
      <div className="border-t border-white/10 py-5 text-center text-xs">© {new Date().getFullYear()} {name}. All rights reserved. · Secure checkout · Easy returns</div>
    </footer>
  );
}
