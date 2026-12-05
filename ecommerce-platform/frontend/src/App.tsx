import { lazy, Suspense, useEffect } from 'react';
import { Route, Routes, Navigate, Link } from 'react-router-dom';
import StoreLayout from '@/layouts/StoreLayout';
import { RequireAuth } from '@/components/shared/Guards';
import { Spinner, Toaster } from '@/components/ui';
import { useAuth } from '@/store/auth';
import { useCart } from '@/store/cart';
import { useWishlist } from '@/store/wishlist';
import { useSettings } from '@/store/settings';
import Home from '@/pages/store/Home';
import Products from '@/pages/store/Products';
import ProductDetail from '@/pages/store/ProductDetail';
import Cart from '@/pages/store/Cart';
import Checkout from '@/pages/store/Checkout';
import OrderSuccess from '@/pages/store/OrderSuccess';
import PayMock from '@/pages/store/PayMock';
import Wishlist from '@/pages/store/Wishlist';
import SellerStore from '@/pages/store/SellerStore';
import { Login, Register, Forgot, ResetPassword, VerifyEmail } from '@/pages/auth/Auth';
import { AccountLayout, Overview, Orders, OrderDetail, Addresses, Notifications, Tickets, TicketThread, Security } from '@/pages/account/Account';

const AdminPortal = lazy(() => import('@/pages/admin/AdminPortal'));
const SellerPortal = lazy(() => import('@/pages/seller/SellerPortal'));
const DeliveryPortal = lazy(() => import('@/pages/delivery/DeliveryPortal'));

const NotFound = () => <div className="container-x py-24 text-center"><p className="font-display text-6xl text-gold">404</p><p className="mt-2 text-ink">We couldn't find that page.</p><Link to="/" className="btn-primary mt-6">Back to home</Link></div>;

export default function App() {
  const { bootstrap, user, ready } = useAuth(); const loadSettings = useSettings((s) => s.load);
  useEffect(() => { loadSettings(); bootstrap(); }, [bootstrap, loadSettings]);
  useEffect(() => { if (ready) { useCart.getState().load(); if (user) useWishlist.getState().load(); else useWishlist.getState().clear(); } }, [ready, user?.id]);
  return (
    <>
      <Suspense fallback={<Spinner />}>
        <Routes>
          <Route path="/login" element={<Login />} /><Route path="/register" element={<Register />} /><Route path="/register-seller" element={<Register seller />} />
          <Route path="/forgot-password" element={<Forgot />} /><Route path="/reset-password" element={<ResetPassword />} /><Route path="/verify-email" element={<VerifyEmail />} />
          <Route path="/admin/*" element={<RequireAuth roles={['admin', 'support']}><AdminPortal /></RequireAuth>} />
          <Route path="/seller/*" element={<RequireAuth roles={['seller']}><SellerPortal /></RequireAuth>} />
          <Route path="/delivery/*" element={<RequireAuth roles={['delivery']}><DeliveryPortal /></RequireAuth>} />
          <Route element={<StoreLayout />}>
            <Route index element={<Home />} />
            <Route path="products" element={<Products />} /><Route path="category/:slug" element={<Products mode="category" />} /><Route path="brand/:slug" element={<Products mode="brand" />} />
            <Route path="product/:slug" element={<ProductDetail />} /><Route path="store/:slug" element={<SellerStore />} />
            <Route path="cart" element={<Cart />} /><Route path="pay/mock" element={<PayMock />} />
            <Route path="checkout" element={<RequireAuth><Checkout /></RequireAuth>} />
            <Route path="order-success/:id" element={<RequireAuth><OrderSuccess /></RequireAuth>} />
            <Route path="wishlist" element={<RequireAuth><Wishlist /></RequireAuth>} />
            <Route path="account" element={<RequireAuth><AccountLayout /></RequireAuth>}>
              <Route index element={<Overview />} /><Route path="orders" element={<Orders />} /><Route path="orders/:id" element={<OrderDetail />} /><Route path="addresses" element={<Addresses />} />
              <Route path="notifications" element={<Notifications />} /><Route path="tickets" element={<Tickets />} /><Route path="tickets/:id" element={<TicketThread />} /><Route path="security" element={<Security />} />
            </Route>
            <Route path="*" element={<NotFound />} />
          </Route>
          <Route path="/home" element={<Navigate to="/" replace />} />
        </Routes>
      </Suspense>
      <Toaster />
    </>
  );
}
