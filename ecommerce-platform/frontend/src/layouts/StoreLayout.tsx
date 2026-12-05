import { Outlet } from 'react-router-dom';
import { AnnouncementBar, StoreHeader } from '@/components/layout/StoreHeader';
import { StoreFooter } from '@/components/layout/StoreFooter';
export default function StoreLayout() {
  return <div className="flex min-h-screen flex-col"><a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:z-50 focus:bg-white focus:p-3">Skip to content</a><AnnouncementBar /><StoreHeader /><main id="main" className="flex-1"><Outlet /></main><StoreFooter /></div>;
}
