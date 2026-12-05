import { FormEvent, useEffect, useRef, useState } from 'react';
import { Link, NavLink, useNavigate } from 'react-router-dom';
import { Search, ShoppingBag, Heart, User as UserIcon, Menu, X, ChevronDown, LogOut, Bell, LayoutDashboard } from 'lucide-react';
import { useAuth, homeFor } from '@/store/auth';
import { useCart } from '@/store/cart';
import { useSettings } from '@/store/settings';
import { useFetch, useDebounced } from '@/hooks/useQuery';
import { get } from '@/services/api';
import type { Category, Product } from '@/types';
import { money } from '@/utils/format';

export function AnnouncementBar() {
  const text = useSettings((s) => s.settings.announcement);
  if (!text) return null;
  return <div className="bg-navy px-4 py-2 text-center text-xs font-medium tracking-wide text-gold-200 sm:text-sm">{text}</div>;
}
function SearchBox({ className = '' }: { className?: string }) {
  const [q, setQ] = useState(''); const dq = useDebounced(q, 250); const nav = useNavigate(); const [open, setOpen] = useState(false); const [sugg, setSugg] = useState<{ products: Product[]; terms?: string[] } | null>(null); const box = useRef<HTMLDivElement>(null);
  useEffect(() => { if (dq.trim().length < 2) { setSugg(null); return; } let live = true; get<{ products: Product[] }>('/products/suggest', { q: dq }).then((d) => live && setSugg(d)).catch(() => undefined); return () => { live = false; }; }, [dq]);
  useEffect(() => { const h = (e: MouseEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); }; document.addEventListener('mousedown', h); return () => document.removeEventListener('mousedown', h); }, []);
  const submit = (e: FormEvent) => { e.preventDefault(); if (q.trim()) { setOpen(false); nav(`/products?q=${encodeURIComponent(q.trim())}`); } };
  return (
    <div ref={box} className={`relative ${className}`}>
      <form onSubmit={submit} role="search" className="flex overflow-hidden rounded-full border border-primary-200 bg-white focus-within:border-gold focus-within:ring-2 focus-within:ring-gold/30">
        <input value={q} onChange={(e) => { setQ(e.target.value); setOpen(true); }} onFocus={() => setOpen(true)} aria-label="Search products" placeholder="Search rings, phones, perfumes…" className="w-full bg-transparent px-5 py-2.5 text-sm outline-none placeholder:text-primary-300" />
        <button aria-label="Search" className="bg-gold px-5 text-navy hover:bg-gold-300"><Search className="h-4 w-4" /></button>
      </form>
      {open && sugg && sugg.products.length > 0 && (
        <ul className="absolute z-40 mt-2 w-full overflow-hidden rounded-xl bg-white shadow-pop">
          {sugg.products.slice(0, 6).map((p) => <li key={p._id}><Link to={`/product/${p.slug}`} onClick={() => setOpen(false)} className="flex items-center gap-3 px-4 py-2.5 text-sm hover:bg-warm-100"><img src={p.images?.[0]?.url} alt="" className="h-9 w-9 rounded object-cover bg-warm-200" onError={(e) => ((e.target as HTMLImageElement).style.visibility = 'hidden')} /><span className="line-clamp-1 flex-1">{p.title}</span><span className="font-semibold text-primary">{money(p.displayPrice ?? p.finalPrice)}</span></Link></li>)}
        </ul>
      )}
    </div>
  );
}
export function StoreHeader() {
  const { user, logout } = useAuth(); const count = useCart((s) => s.count); const [menu, setMenu] = useState(false); const [acct, setAcct] = useState(false); const nav = useNavigate();
  const { data } = useFetch<{ categories: Category[] }>('/categories'); const name = useSettings((s) => s.settings['store.name']) || 'Aurum Market';
  return (
    <header className="sticky top-0 z-30 bg-warm-100/95 shadow-sm backdrop-blur">
      <div className="container-x flex items-center gap-3 py-3 sm:gap-6">
        <button className="rounded p-2 lg:hidden" aria-label="Open menu" onClick={() => setMenu(true)}><Menu className="h-6 w-6 text-primary" /></button>
        <Link to="/" className="flex shrink-0 items-center gap-2"><span className="grid h-9 w-9 place-items-center rounded-lg bg-navy font-display text-lg font-bold text-gold">{name.slice(0, 1)}</span><span className="hidden font-display text-xl font-semibold text-primary sm:block">{name}</span></Link>
        <SearchBox className="hidden flex-1 md:block" />
        <nav className="ml-auto flex items-center gap-1 sm:gap-2" aria-label="Account">
          <NavLink to="/wishlist" aria-label="Wishlist" className="rounded-full p-2.5 text-primary hover:bg-primary-50"><Heart className="h-5 w-5" /></NavLink>
          <NavLink to="/cart" aria-label={`Cart, ${count} items`} className="relative rounded-full p-2.5 text-primary hover:bg-primary-50"><ShoppingBag className="h-5 w-5" />{count > 0 && <span className="absolute -right-0.5 -top-0.5 grid h-5 min-w-5 place-items-center rounded-full bg-gold px-1 text-[11px] font-bold text-navy">{count}</span>}</NavLink>
          {user ? (
            <div className="relative">
              <button onClick={() => setAcct(!acct)} className="flex items-center gap-1.5 rounded-full py-1.5 pl-2 pr-2.5 text-sm font-medium text-primary hover:bg-primary-50" aria-haspopup="menu" aria-expanded={acct}><span className="grid h-7 w-7 place-items-center rounded-full bg-primary text-xs font-bold text-white">{user.name.slice(0, 1)}</span><span className="hidden max-w-24 truncate sm:block">{user.name.split(' ')[0]}</span><ChevronDown className="h-3.5 w-3.5" /></button>
              {acct && (<div className="absolute right-0 mt-2 w-56 overflow-hidden rounded-xl bg-white py-1 shadow-pop" onClick={() => setAcct(false)}>
                {user.role !== 'customer' && <Link to={homeFor(user.role)} className="flex items-center gap-2 px-4 py-2.5 text-sm hover:bg-warm-100"><LayoutDashboard className="h-4 w-4" />My dashboard</Link>}
                <Link to="/account" className="flex items-center gap-2 px-4 py-2.5 text-sm hover:bg-warm-100"><UserIcon className="h-4 w-4" />My account</Link>
                <Link to="/account/orders" className="flex items-center gap-2 px-4 py-2.5 text-sm hover:bg-warm-100"><ShoppingBag className="h-4 w-4" />My orders</Link>
                <Link to="/account/notifications" className="flex items-center gap-2 px-4 py-2.5 text-sm hover:bg-warm-100"><Bell className="h-4 w-4" />Notifications</Link>
                <button onClick={async () => { await logout(); useCart.getState().reset(); nav('/'); }} className="flex w-full items-center gap-2 border-t border-primary-100 px-4 py-2.5 text-left text-sm text-red-600 hover:bg-red-50"><LogOut className="h-4 w-4" />Sign out</button>
              </div>)}
            </div>
          ) : (<><Link to="/login" className="btn-ghost hidden sm:inline-flex">Sign in</Link><Link to="/register" className="btn-primary px-4 py-2">Join</Link></>)}
        </nav>
      </div>
      <div className="container-x pb-3 md:hidden"><SearchBox /></div>
      <div className="hidden border-t border-primary-100 bg-white lg:block"><div className="container-x flex items-center gap-1 overflow-x-auto py-2 text-sm font-medium">
        <NavLink to="/products" className="rounded-full px-4 py-1.5 text-primary hover:bg-primary-50">All products</NavLink>
        {data?.categories.map((c) => <NavLink key={c._id} to={`/category/${c.slug}`} className={({ isActive }) => `whitespace-nowrap rounded-full px-4 py-1.5 hover:bg-primary-50 ${isActive ? 'bg-primary-50 text-gold-700' : 'text-primary'}`}>{c.name}</NavLink>)}
        <NavLink to="/products?onSale=true" className="ml-auto whitespace-nowrap rounded-full bg-gold-50 px-4 py-1.5 font-semibold text-gold-700">Offers</NavLink>
      </div></div>
      {menu && (<div className="fixed inset-0 z-50 lg:hidden"><div className="absolute inset-0 bg-navy/60" onClick={() => setMenu(false)} /><aside className="absolute inset-y-0 left-0 w-72 overflow-y-auto bg-white p-5 shadow-pop animate-slide-in">
        <div className="mb-4 flex items-center justify-between"><span className="font-display text-lg font-semibold">Browse</span><button aria-label="Close menu" onClick={() => setMenu(false)}><X className="h-5 w-5" /></button></div>
        <ul className="space-y-1" onClick={() => setMenu(false)}><li><Link className="block rounded-lg px-3 py-2.5 hover:bg-warm-100" to="/products">All products</Link></li>{data?.categories.map((c) => <li key={c._id}><Link className="block rounded-lg px-3 py-2.5 hover:bg-warm-100" to={`/category/${c.slug}`}>{c.name}</Link>{c.children?.length ? <ul className="ml-4 border-l border-primary-100 pl-2">{c.children.map((k) => <li key={k._id}><Link className="block rounded px-3 py-1.5 text-sm text-ink hover:bg-warm-100" to={`/category/${k.slug}`}>{k.name}</Link></li>)}</ul> : null}</li>)}<li><Link className="block rounded-lg px-3 py-2.5 font-semibold text-gold-700" to="/products?onSale=true">Offers</Link></li>{!user && <li><Link className="block rounded-lg px-3 py-2.5" to="/login">Sign in</Link></li>}</ul>
      </aside></div>)}
    </header>
  );
}
