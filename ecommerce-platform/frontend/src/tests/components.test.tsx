import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { Pagination, StatusBadge } from '@/components/ui';
import { ProductCard } from '@/components/product/ProductCard';
import { RequireAuth } from '@/components/shared/Guards';
import { Login } from '@/pages/auth/Auth';
import { useAuth } from '@/store/auth';
import { money, titleCase } from '@/utils/format';

const product: any = { _id: 'p1', title: 'Gold Ring', slug: 'gold-ring', price: 100, displayPrice: 80, onSale: true, discountPercent: 20, inStock: true, images: [], ratingAvg: 4.5, ratingCount: 3 };
const wrap = (ui: React.ReactNode, path = '/') => render(<MemoryRouter initialEntries={[path]}>{ui}</MemoryRouter>);

describe('format utils', () => {
  it('formats money and titles', () => { expect(money(1234.5)).toMatch(/1,234\.50/); expect(titleCase('out_for_delivery')).toBe('Out For Delivery'); });
});
describe('StatusBadge', () => {
  it('renders a human label', () => { render(<StatusBadge status="pending_approval" />); expect(screen.getByText(/pending approval/i)).toBeInTheDocument(); });
});
describe('Pagination', () => {
  it('hides for a single page and pages on click', () => {
    const { container, rerender } = render(<Pagination meta={{ total: 5, page: 1, limit: 20, pages: 1 }} onPage={() => undefined} />); expect(container).toBeEmptyDOMElement();
    const fn = vi.fn(); rerender(<Pagination meta={{ total: 100, page: 1, limit: 20, pages: 5 }} onPage={fn} />);
    fireEvent.click(screen.getByText('2')); expect(fn).toHaveBeenCalledWith(2);
  });
});
describe('ProductCard', () => {
  it('shows title, sale price and links to the product', () => {
    wrap(<ProductCard p={product} />); expect(screen.getByText('Gold Ring')).toBeInTheDocument(); expect(screen.getByText(/80\.00/)).toBeInTheDocument();
    expect(screen.getAllByRole('link').some((a) => a.getAttribute('href')?.includes('gold-ring'))).toBe(true);
  });
});
describe('RequireAuth', () => {
  const app = (roles?: any) => <Routes><Route path="/login" element={<p>login page</p>} /><Route path="/admin" element={<RequireAuth roles={roles}><p>secret</p></RequireAuth>} /><Route path="/account" element={<p>account home</p>} /></Routes>;
  it('redirects anonymous users to login', () => { useAuth.setState({ user: null, ready: true } as any); wrap(app(['admin']), '/admin'); expect(screen.getByText('login page')).toBeInTheDocument(); });
  it('redirects the wrong role away', () => { useAuth.setState({ user: { id: '1', role: 'customer', name: 'C', permissions: [] }, ready: true } as any); wrap(app(['admin']), '/admin'); expect(screen.queryByText('secret')).not.toBeInTheDocument(); });
  it('lets the right role in', () => { useAuth.setState({ user: { id: '1', role: 'admin', name: 'A', permissions: [] }, ready: true } as any); wrap(app(['admin']), '/admin'); expect(screen.getByText('secret')).toBeInTheDocument(); });
});
describe('Login form', () => {
  it('validates before calling the API', async () => {
    const login = vi.fn(); useAuth.setState({ user: null, ready: true, login } as any); wrap(<Login />);
    fireEvent.click(screen.getByRole('button', { name: /sign in/i }));
    await waitFor(() => expect(screen.getAllByText(/required|valid|invalid|at least/i).length).toBeGreaterThan(0)); expect(login).not.toHaveBeenCalled();
  });
  it('submits valid credentials', async () => {
    const login = vi.fn().mockResolvedValue({ role: 'customer' }); useAuth.setState({ user: null, ready: true, login } as any); wrap(<Login />);
    fireEvent.change(screen.getByLabelText(/email/i), { target: { value: 'a@b.co' } }); fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'Secret123' } });
    fireEvent.click(screen.getByRole('button', { name: /sign in/i })); await waitFor(() => expect(login).toHaveBeenCalledWith('a@b.co', 'Secret123'));
  });
});
