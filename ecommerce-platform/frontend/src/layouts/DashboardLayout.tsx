import { ReactNode, useEffect, useState } from 'react';
import { NavLink, Outlet, Link, useNavigate } from 'react-router-dom';
import { Menu, X, LogOut, Bell, Store } from 'lucide-react';
import { useAuth } from '@/store/auth';
import { cn } from '@/utils/format';
import { useSettings } from '@/store/settings';
import { get } from '@/services/api';
import { onSocket } from '@/services/socket';
import { toast } from '@/store/toast';

export interface NavItem { to: string; label: string; icon: ReactNode; end?: boolean; perm?: string }
export default function DashboardLayout({ title, nav, badge }: { title: string; nav: NavItem[]; badge?: string }) {
  const { user, logout } = useAuth(); const [open, setOpen] = useState(false); const navigate = useNavigate(); const name = useSettings((s) => s.settings['store.name']) || 'Aurum Market'; const [unread, setUnread] = useState(0);
  const perms = user?.permissions ?? [];
  const items = nav.filter((n) => !n.perm || user?.role === 'admin' && perms.includes(n.perm) || perms.includes(n.perm));
  useEffect(() => { get<{ unread: number }>('/me/notifications', { limit: 1 }).then((d) => setUnread(d.unread)).catch(() => undefined); return onSocket('notification', (p) => { setUnread((n) => n + 1); toast.info((p as { title?: string })?.title ?? 'New notification'); }); }, []);
  const side = (
    <div className="flex h-full flex-col bg-navy text-primary-200">
      <div className="flex items-center gap-2 px-5 py-5"><span className="grid h-9 w-9 place-items-center rounded-lg bg-gold font-display text-lg font-bold text-navy">{name.slice(0, 1)}</span><div><p className="font-display text-lg font-semibold leading-tight text-white">{name}</p><p className="text-[11px] uppercase tracking-widest text-gold">{title}</p></div></div>
      <nav className="flex-1 space-y-0.5 overflow-y-auto px-3 pb-4" aria-label={`${title} navigation`} onClick={() => setOpen(false)}>
        {items.map((n) => <NavLink key={n.to} to={n.to} end={n.end} className={({ isActive }) => cn('flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition', isActive ? 'bg-white/10 text-white shadow-inner ring-1 ring-gold/40' : 'hover:bg-white/5 hover:text-white')}><span className="text-gold">{n.icon}</span>{n.label}</NavLink>)}
      </nav>
      <div className="border-t border-white/10 p-3"><Link to="/" className="flex items-center gap-3 rounded-lg px-3 py-2 text-sm hover:bg-white/5"><Store className="h-4 w-4 text-gold" />View storefront</Link><button onClick={async () => { await logout(); navigate('/login'); }} className="flex w-full items-center gap-3 rounded-lg px-3 py-2 text-sm hover:bg-white/5"><LogOut className="h-4 w-4 text-gold" />Sign out</button></div>
    </div>
  );
  return (
    <div className="min-h-screen bg-warm-100 lg:pl-64">
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-64 lg:block">{side}</aside>
      {open && <div className="fixed inset-0 z-40 lg:hidden"><div className="absolute inset-0 bg-navy/60" onClick={() => setOpen(false)} /><div className="absolute inset-y-0 left-0 w-72 animate-slide-in">{side}</div></div>}
      <header className="sticky top-0 z-20 flex items-center gap-3 border-b border-primary-100 bg-white/90 px-4 py-3 backdrop-blur sm:px-6">
        <button className="rounded p-2 lg:hidden" aria-label="Open navigation" onClick={() => setOpen(true)}>{open ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}</button>
        {badge && <span className="rounded-full bg-gold-50 px-3 py-1 text-xs font-semibold text-gold-700">{badge}</span>}
        <div className="ml-auto flex items-center gap-3"><Link to="/account/notifications" aria-label={`${unread} unread notifications`} className="relative rounded-full p-2 text-primary hover:bg-primary-50"><Bell className="h-5 w-5" />{unread > 0 && <span className="absolute right-0.5 top-0.5 grid h-4 min-w-4 place-items-center rounded-full bg-red-500 px-1 text-[10px] font-bold text-white">{unread}</span>}</Link>
          <div className="flex items-center gap-2"><span className="grid h-8 w-8 place-items-center rounded-full bg-primary text-sm font-bold text-white">{user?.name.slice(0, 1)}</span><div className="hidden text-sm leading-tight sm:block"><p className="font-semibold text-primary">{user?.name}</p><p className="text-xs capitalize text-ink">{user?.role}</p></div></div></div>
      </header>
      <main className="px-4 py-6 sm:px-6"><Outlet /></main>
    </div>
  );
}
