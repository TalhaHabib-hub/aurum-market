import { Navigate, Route, Routes } from 'react-router-dom';
import { BarChart3, Boxes, CreditCard, FileText, Image, LayoutDashboard, LifeBuoy, MapPin, Package, Percent, RotateCcw, Settings, Shield, ShoppingCart, Star, Store, Tag, Tags, Truck, Users, Wallet, Receipt, Layers, TicketPercent } from 'lucide-react';
import DashboardLayout, { NavItem } from '@/layouts/DashboardLayout';
import ResourcePage, { activeCol } from '@/components/shared/ResourcePage';
import { ProductsAdmin, ProductForm } from '@/components/shared/ProductsAdmin';
import { InventoryPage, OrderView, OrdersList } from '@/components/shared/OrdersInventory';
import { Badge } from '@/components/ui';
import { dateShort, money } from '@/utils/format';
import { useAuth } from '@/store/auth';
import { AdminDashboard, AuditPage, PaymentsPage, PayoutsPage, RefundsPage, ReportsPage, ReviewsPage, SellersPage, SettingsPage, ShipmentsPage, TicketDetail, TicketsPage, UsersPage } from './AdminPages';

const ic = 'h-4 w-4';
const NAV: NavItem[] = [
  { to: '/admin', label: 'Dashboard', icon: <LayoutDashboard className={ic} />, end: true, perm: 'reports.view' },
  { to: '/admin/orders', label: 'Orders', icon: <ShoppingCart className={ic} />, perm: 'orders.view' },
  { to: '/admin/products', label: 'Products', icon: <Package className={ic} />, perm: 'products.manage' },
  { to: '/admin/inventory', label: 'Inventory', icon: <Boxes className={ic} />, perm: 'inventory.manage' },
  { to: '/admin/categories', label: 'Categories', icon: <Layers className={ic} />, perm: 'categories.manage' },
  { to: '/admin/brands', label: 'Brands', icon: <Tag className={ic} />, perm: 'brands.manage' },
  { to: '/admin/sellers', label: 'Sellers', icon: <Store className={ic} />, perm: 'sellers.manage' },
  { to: '/admin/users', label: 'Users & staff', icon: <Users className={ic} />, perm: 'users.manage' },
  { to: '/admin/payments', label: 'Payments', icon: <CreditCard className={ic} />, perm: 'payments.manage' },
  { to: '/admin/refunds', label: 'Returns & refunds', icon: <RotateCcw className={ic} />, perm: 'refunds.assist' },
  { to: '/admin/payouts', label: 'Commissions & payouts', icon: <Wallet className={ic} />, perm: 'commissions.manage' },
  { to: '/admin/shipments', label: 'Shipments', icon: <Truck className={ic} />, perm: 'orders.manage' },
  { to: '/admin/coupons', label: 'Coupons', icon: <TicketPercent className={ic} />, perm: 'coupons.manage' },
  { to: '/admin/promotions', label: 'Promotions', icon: <Percent className={ic} />, perm: 'promotions.manage' },
  { to: '/admin/banners', label: 'Banners', icon: <Image className={ic} />, perm: 'banners.manage' },
  { to: '/admin/reviews', label: 'Reviews', icon: <Star className={ic} />, perm: 'reviews.manage' },
  { to: '/admin/tickets', label: 'Support tickets', icon: <LifeBuoy className={ic} />, perm: 'tickets.handle' },
  { to: '/admin/shipping', label: 'Shipping methods', icon: <Truck className={ic} />, perm: 'shipping.manage' },
  { to: '/admin/zones', label: 'Delivery zones', icon: <MapPin className={ic} />, perm: 'shipping.manage' },
  { to: '/admin/tax', label: 'Tax rules', icon: <Receipt className={ic} />, perm: 'settings.manage' },
  { to: '/admin/reports', label: 'Reports', icon: <BarChart3 className={ic} />, perm: 'reports.view' },
  { to: '/admin/roles', label: 'Roles & permissions', icon: <Shield className={ic} />, perm: 'roles.manage' },
  { to: '/admin/audit', label: 'Audit log', icon: <FileText className={ic} />, perm: 'audit.view' },
  { to: '/admin/settings', label: 'Settings', icon: <Settings className={ic} />, perm: 'settings.manage' },
];
const dateWin: any[] = [{ name: 'startsAt', label: 'Starts', type: 'date' }, { name: 'endsAt', label: 'Ends', type: 'date' }];
const catOpts = { optionsUrl: '/categories' };

function Home() {
  const user = useAuth((s) => s.user)!; const p = user.permissions ?? [];
  const first = NAV.find((n) => !n.perm || p.includes(n.perm));
  return p.includes('reports.view') ? <AdminDashboard /> : <Navigate to={first?.to ?? '/account'} replace />;
}
export default function AdminPortal() {
  const role = useAuth((s) => s.user?.role);
  return (
    <Routes><Route element={<DashboardLayout title={role === 'support' ? 'Support' : 'Admin'} nav={NAV} badge={role === 'support' ? 'Support desk' : 'Administrator'} />}>
      <Route index element={<Home />} />
      <Route path="orders" element={<OrdersList base="admin" />} /><Route path="orders/:id" element={<OrderView base="admin" />} />
      <Route path="products" element={<ProductsAdmin base="admin" />} /><Route path="products/new" element={<ProductForm base="admin" />} /><Route path="products/:id" element={<ProductForm base="admin" />} />
      <Route path="inventory" element={<InventoryPage base="admin" />} />
      <Route path="categories" element={<ResourcePage title="Categories" endpoint="/admin/categories" columns={[{ key: 'n', header: 'Name', render: (r) => <b className="text-primary">{r.name}</b> }, { key: 's', header: 'Slug', hideOnMobile: true, render: (r) => r.slug }, activeCol]} fields={[{ name: 'name', label: 'Name', required: true }, { name: 'parent', label: 'Parent category ID', hint: 'Optional. Paste a category id to make this a sub-category' }, { name: 'image', label: 'Image URL' }, { name: 'sortOrder', label: 'Sort order', type: 'number' }, { name: 'description', label: 'Description', type: 'textarea' }, { name: 'isActive', label: 'Active', type: 'checkbox' }]} defaults={{ isActive: true }} />} />
      <Route path="brands" element={<ResourcePage title="Brands" endpoint="/admin/brands" columns={[{ key: 'n', header: 'Name', render: (r) => <b className="text-primary">{r.name}</b> }, activeCol]} fields={[{ name: 'name', label: 'Name', required: true }, { name: 'logo', label: 'Logo URL' }, { name: 'description', label: 'Description', type: 'textarea' }, { name: 'isActive', label: 'Active', type: 'checkbox' }]} defaults={{ isActive: true }} />} />
      <Route path="sellers" element={<SellersPage />} /><Route path="users" element={<UsersPage />} />
      <Route path="payments" element={<PaymentsPage />} /><Route path="refunds" element={<RefundsPage />} /><Route path="payouts" element={<PayoutsPage />} /><Route path="shipments" element={<ShipmentsPage />} />
      <Route path="coupons" element={<ResourcePage title="Coupons" endpoint="/admin/coupons" columns={[{ key: 'c', header: 'Code', render: (r) => <code className="font-bold text-primary">{r.code}</code> }, { key: 't', header: 'Discount', render: (r) => (r.type === 'percent' ? `${r.value}%` : r.type === 'fixed' ? money(r.value) : 'Free shipping') }, { key: 'u', header: 'Used', hideOnMobile: true, render: (r) => `${r.usedCount ?? 0}${r.usageLimit ? ` / ${r.usageLimit}` : ''}` }, { key: 'e', header: 'Ends', hideOnMobile: true, render: (r) => (r.endsAt ? dateShort(r.endsAt) : '—') }, { key: 'a', header: 'Status', render: (r) => <Badge tone={r.isActive ? 'green' : 'gray'}>{r.isActive ? 'Active' : 'Off'}</Badge> }]} fields={[{ name: 'code', label: 'Code', required: true }, { name: 'type', label: 'Type', type: 'select', required: true, options: [{ value: 'percent', label: 'Percent off' }, { value: 'fixed', label: 'Fixed amount' }, { value: 'free_shipping', label: 'Free shipping' }] }, { name: 'value', label: 'Value' , type: 'number' }, { name: 'minOrderValue', label: 'Minimum order', type: 'number' }, { name: 'maxDiscount', label: 'Max discount (0 = none)', type: 'number' }, { name: 'usageLimit', label: 'Total usage limit (0 = unlimited)', type: 'number' }, { name: 'perUserLimit', label: 'Per-customer limit (0 = unlimited)', type: 'number' }, ...dateWin, { name: 'description', label: 'Description', type: 'textarea' }, { name: 'isActive', label: 'Active', type: 'checkbox' }]} defaults={{ type: 'percent', isActive: true, value: 0, minOrderValue: 0, maxDiscount: 0, usageLimit: 0, perUserLimit: 0 }} />} />
      <Route path="promotions" element={<ResourcePage title="Promotions" endpoint="/admin/promotions" columns={[{ key: 'n', header: 'Name', render: (r) => <b className="text-primary">{r.name}</b> }, { key: 'd', header: 'Discount', render: (r) => `${r.discountPercent}%` }, { key: 'e', header: 'Ends', hideOnMobile: true, render: (r) => (r.endsAt ? dateShort(r.endsAt) : '—') }]} fields={[{ name: 'name', label: 'Name', required: true }, { name: 'discountPercent', label: 'Discount %', type: 'number', required: true }, { name: 'badge', label: 'Badge text (e.g. Flash sale)' }, ...dateWin, { name: 'categories', label: 'Categories (leave empty for all)', type: 'multiselect', ...catOpts }, { name: 'brands', label: 'Brands', type: 'multiselect', optionsUrl: '/admin/brands' }, { name: 'description', label: 'Description', type: 'textarea' }]} />} />
      <Route path="banners" element={<ResourcePage title="Banners" endpoint="/admin/banners" columns={[{ key: 't', header: 'Title', render: (r) => <b className="text-primary">{r.title}</b> }, { key: 'p', header: 'Position', render: (r) => r.position }, { key: 'o', header: 'Order', hideOnMobile: true, render: (r) => r.sortOrder }]} fields={[{ name: 'title', label: 'Title', required: true }, { name: 'subtitle', label: 'Subtitle' }, { name: 'image', label: 'Image URL' }, { name: 'ctaLabel', label: 'Button label' }, { name: 'link', label: 'Link (e.g. /products?onSale=true)' }, { name: 'position', label: 'Position', type: 'select', options: [{ value: 'hero', label: 'Hero' }, { value: 'promo', label: 'Promo tile' }, { value: 'strip', label: 'Strip' }] }, { name: 'sortOrder', label: 'Sort order', type: 'number' }, ...dateWin]} defaults={{ position: 'hero', sortOrder: 0 }} />} />
      <Route path="reviews" element={<ReviewsPage />} />
      <Route path="tickets" element={<TicketsPage />} /><Route path="tickets/:id" element={<TicketDetail />} />
      <Route path="shipping" element={<ResourcePage title="Shipping methods" endpoint="/admin/shipping-methods" columns={[{ key: 'n', header: 'Method', render: (r) => <span><b className="text-primary">{r.name}</b> <code className="text-xs">{r.code}</code></span> }, { key: 'r', header: 'Base rate', render: (r) => money(r.baseRate) }, { key: 'f', header: 'Free over', hideOnMobile: true, render: (r) => (r.freeOver ? money(r.freeOver) : '—') }, { key: 'e', header: 'ETA', hideOnMobile: true, render: (r) => `${r.etaMinDays ?? '?'}–${r.etaMaxDays ?? '?'} days` }, activeCol]} fields={[{ name: 'name', label: 'Name', required: true }, { name: 'code', label: 'Code', required: true }, { name: 'baseRate', label: 'Base rate', type: 'number', required: true }, { name: 'perKgRate', label: 'Per-kg rate', type: 'number' }, { name: 'freeOver', label: 'Free over subtotal', type: 'number' }, { name: 'etaMinDays', label: 'ETA min days', type: 'number' }, { name: 'etaMaxDays', label: 'ETA max days', type: 'number' }, { name: 'description', label: 'Description', type: 'textarea' }, { name: 'isActive', label: 'Active', type: 'checkbox' }]} defaults={{ isActive: true, baseRate: 0 }} />} />
      <Route path="zones" element={<ResourcePage title="Delivery zones" endpoint="/admin/delivery-zones" columns={[{ key: 'n', header: 'Zone', render: (r) => <b className="text-primary">{r.name}</b> }, { key: 'c', header: 'Coverage', render: (r) => [...(r.countries ?? []), ...(r.states ?? []), ...(r.cities ?? [])].join(', ') || 'Everywhere' }, activeCol]} fields={[{ name: 'name', label: 'Name', required: true }, { name: 'countries', label: 'Countries (comma separated)', type: 'csv' }, { name: 'states', label: 'States / provinces', type: 'csv' }, { name: 'cities', label: 'Cities', type: 'csv' }, { name: 'postalPrefixes', label: 'Postal prefixes', type: 'csv' }, { name: 'isActive', label: 'Active', type: 'checkbox' }]} defaults={{ isActive: true }} />} />
      <Route path="tax" element={<ResourcePage title="Tax rules" endpoint="/admin/tax-rules" columns={[{ key: 'n', header: 'Rule', render: (r) => <b className="text-primary">{r.name}</b> }, { key: 'r', header: 'Rate', render: (r) => `${r.rate}%` }, { key: 'c', header: 'Country', hideOnMobile: true, render: (r) => r.country || 'All' }, activeCol]} fields={[{ name: 'name', label: 'Name', required: true }, { name: 'rate', label: 'Rate %', type: 'number', required: true }, { name: 'country', label: 'Country' }, { name: 'state', label: 'State / province' }, { name: 'priority', label: 'Priority', type: 'number' }, { name: 'appliesToShipping', label: 'Applies to shipping', type: 'checkbox' }, { name: 'isActive', label: 'Active', type: 'checkbox' }]} defaults={{ isActive: true }} />} />
      <Route path="roles" element={<ResourcePage title="Roles & permissions" subtitle="Custom roles for staff. System roles cannot be deleted." endpoint="/admin/roles" columns={[{ key: 'n', header: 'Role', render: (r) => <b className="text-primary">{r.name}</b> }, { key: 'p', header: 'Permissions', render: (r) => <span className="line-clamp-2 max-w-md text-xs text-ink">{(r.permissions ?? []).join(', ')}</span> }, { key: 's', header: 'Type', render: (r) => (r.isSystem ? <Badge tone="blue">System</Badge> : <Badge>Custom</Badge>) }]} fields={[{ name: 'name', label: 'Name', required: true }, { name: 'description', label: 'Description' }, { name: 'permissions', label: 'Permissions (comma separated, e.g. orders.view, tickets.handle)', type: 'csv', span: 2 }]} />} />
      <Route path="reports" element={<ReportsPage />} /><Route path="audit" element={<AuditPage />} /><Route path="settings" element={<SettingsPage />} />
      <Route path="*" element={<Navigate to="/admin" replace />} />
    </Route></Routes>
  );
}
void Tags;
