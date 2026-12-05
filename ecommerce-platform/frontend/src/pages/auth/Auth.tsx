import { ReactNode, useState } from 'react';
import { Link, Navigate, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Eye, EyeOff } from 'lucide-react';
import { useAuth, homeFor } from '@/store/auth';
import { useCart } from '@/store/cart';
import { useWishlist } from '@/store/wishlist';
import { post, errMsg } from '@/services/api';
import { Button, Field, Input } from '@/components/ui';
import { toast } from '@/store/toast';
import { useSettings } from '@/store/settings';

function Shell({ title, subtitle, children, footer }: { title: string; subtitle?: string; children: ReactNode; footer?: ReactNode }) {
  const name = useSettings((s) => s.settings['store.name']) || 'Aurum Market';
  return (
    <div className="grid min-h-screen lg:grid-cols-2">
      <div className="relative hidden bg-navy lg:block"><div className="absolute inset-0 bg-[radial-gradient(circle_at_30%_20%,rgba(212,175,55,.25),transparent_55%)]" /><div className="relative flex h-full flex-col justify-between p-12"><Link to="/" className="font-display text-3xl font-semibold text-white">{name}</Link><div><p className="font-display text-4xl font-semibold leading-snug text-gold-200">Timeless pieces.<br />Trusted sellers.<br />Delivered with care.</p></div><p className="text-xs text-primary-300">Secure sign-in · Your data stays yours</p></div></div>
      <div className="flex items-center justify-center bg-warm-100 px-4 py-12"><div className="w-full max-w-md"><Link to="/" className="mb-6 block font-display text-2xl font-semibold text-primary lg:hidden">{name}</Link><h1 className="font-display text-3xl font-semibold">{title}</h1>{subtitle && <p className="mt-1 text-sm text-ink">{subtitle}</p>}<div className="mt-6">{children}</div>{footer && <p className="mt-6 text-center text-sm text-ink">{footer}</p>}</div></div>
    </div>
  );
}
const PasswordInput = ({ reg, invalid }: { reg: object; invalid?: boolean }) => { const [show, setShow] = useState(false); return <div className="relative"><Input type={show ? 'text' : 'password'} {...reg} invalid={invalid} autoComplete="current-password" className="pr-10" /><button type="button" aria-label={show ? 'Hide password' : 'Show password'} onClick={() => setShow(!show)} className="absolute right-3 top-1/2 -translate-y-1/2 text-ink">{show ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}</button></div>; };
const afterAuth = () => { useCart.getState().load(); useWishlist.getState().load(); };

const loginSchema = z.object({ email: z.string().email('Enter a valid email'), password: z.string().min(1, 'Enter your password') });
export function Login() {
  const { login, user } = useAuth(); const nav = useNavigate(); const loc = useLocation(); const [err, setErr] = useState<string | null>(null);
  const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm<z.infer<typeof loginSchema>>({ resolver: zodResolver(loginSchema) });
  const from = (loc.state as { from?: string } | null)?.from;
  if (user) return <Navigate to={from ?? homeFor(user.role)} replace />;
  const demo = import.meta.env.DEV;
  return (
    <Shell title="Welcome back" subtitle="Sign in to your account" footer={<>New here? <Link to="/register" className="font-semibold text-gold-700 hover:underline">Create an account</Link></>}>
      <form onSubmit={handleSubmit(async (v) => { setErr(null); try { const u = await login(v.email, v.password); afterAuth(); nav(from ?? homeFor(u.role), { replace: true }); } catch (e) { setErr(errMsg(e)); } })} className="space-y-4" noValidate>
        {err && <div role="alert" className="rounded-lg bg-red-50 p-3 text-sm font-medium text-red-700">{err}</div>}
        <Field label="Email" error={errors.email?.message}><Input type="email" autoComplete="email" {...register('email')} invalid={!!errors.email} /></Field>
        <Field label="Password" error={errors.password?.message}><PasswordInput reg={register('password')} invalid={!!errors.password} /></Field>
        <div className="text-right"><Link to="/forgot-password" className="text-sm text-gold-700 hover:underline">Forgot password?</Link></div>
        <Button className="w-full py-3" loading={isSubmitting}>Sign in</Button>
      </form>
      {demo && <div className="mt-6 rounded-lg border border-dashed border-gold bg-gold-50 p-3 text-xs text-ink"><p className="mb-1 font-semibold text-gold-700">Demo accounts (development only)</p>{['admin', 'seller', 'seller2', 'customer', 'delivery', 'support'].map((r) => <p key={r}><code>{r}@demo.test</code></p>)}<p className="mt-1">Password is set by SEED_DEMO_PASSWORD (default in README).</p></div>}
    </Shell>
  );
}
const pw = z.string().min(8, 'At least 8 characters').regex(/[A-Za-z]/, 'Include a letter').regex(/\d/, 'Include a number');
const regSchema = z.object({ name: z.string().min(2, 'Enter your name'), email: z.string().email('Enter a valid email'), phone: z.string().optional(), password: pw, confirm: z.string() }).refine((v) => v.password === v.confirm, { path: ['confirm'], message: 'Passwords do not match' });
export function Register({ seller = false }: { seller?: boolean }) {
  const { register: signup, user } = useAuth(); const nav = useNavigate(); const [err, setErr] = useState<string | null>(null);
  const schema = seller ? regSchema.and(z.object({ businessName: z.string().min(2, 'Enter your business name'), businessAddress: z.string().optional(), taxId: z.string().optional() })) : regSchema;
  const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm<any>({ resolver: zodResolver(schema) });
  if (user) return <Navigate to={homeFor(user.role)} replace />;
  return (
    <Shell title={seller ? 'Open your store' : 'Create your account'} subtitle={seller ? 'Apply to sell — we review every seller before going live.' : 'Join to track orders and save favourites'} footer={<>Already registered? <Link to="/login" className="font-semibold text-gold-700 hover:underline">Sign in</Link></>}>
      <form noValidate className="space-y-4" onSubmit={handleSubmit(async (v) => { setErr(null); try { const { confirm, ...body } = v; const u = await signup(body, seller); afterAuth(); toast.success(seller ? 'Application submitted — pending approval' : 'Welcome aboard!'); nav(homeFor(u.role), { replace: true }); } catch (e) { setErr(errMsg(e)); } })}>
        {err && <div role="alert" className="rounded-lg bg-red-50 p-3 text-sm font-medium text-red-700">{err}</div>}
        {seller && <Field label="Business name" error={errors.businessName?.message as string}><Input {...register('businessName')} /></Field>}
        <Field label="Your name" error={errors.name?.message as string}><Input autoComplete="name" {...register('name')} /></Field>
        <Field label="Email" error={errors.email?.message as string}><Input type="email" autoComplete="email" {...register('email')} /></Field>
        <Field label="Phone (optional)"><Input type="tel" autoComplete="tel" {...register('phone')} /></Field>
        {seller && <Field label="Business address (optional)"><Input {...register('businessAddress')} /></Field>}
        <Field label="Password" error={errors.password?.message as string} hint="8+ characters with a letter and a number"><PasswordInput reg={register('password')} invalid={!!errors.password} /></Field>
        <Field label="Confirm password" error={errors.confirm?.message as string}><Input type="password" autoComplete="new-password" {...register('confirm')} /></Field>
        <Button className="w-full py-3" loading={isSubmitting}>{seller ? 'Submit application' : 'Create account'}</Button>
      </form>
    </Shell>
  );
}
export function Forgot() {
  const [sent, setSent] = useState(false); const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm<{ email: string }>({ resolver: zodResolver(z.object({ email: z.string().email('Enter a valid email') })) });
  return (<Shell title="Reset your password" subtitle="We'll email you a reset link" footer={<Link to="/login" className="font-semibold text-gold-700 hover:underline">Back to sign in</Link>}>
    {sent ? <div className="rounded-lg bg-emerald-50 p-4 text-sm text-emerald-800">If an account exists for that email, a reset link is on its way. The link expires in one hour.</div> :
      <form noValidate className="space-y-4" onSubmit={handleSubmit(async (v) => { try { await post('/auth/forgot-password', v); setSent(true); } catch (e) { toast.error(errMsg(e)); } })}><Field label="Email" error={errors.email?.message}><Input type="email" {...register('email')} /></Field><Button className="w-full py-3" loading={isSubmitting}>Send reset link</Button></form>}</Shell>);
}
export function ResetPassword() {
  const [sp] = useSearchParams(); const nav = useNavigate(); const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm<{ password: string; confirm: string }>({ resolver: zodResolver(z.object({ password: pw, confirm: z.string() }).refine((v) => v.password === v.confirm, { path: ['confirm'], message: 'Passwords do not match' })) });
  return (<Shell title="Choose a new password"><form noValidate className="space-y-4" onSubmit={handleSubmit(async (v) => { try { await post('/auth/reset-password', { token: sp.get('token'), password: v.password }); toast.success('Password updated — please sign in'); nav('/login'); } catch (e) { toast.error(errMsg(e)); } })}>
    <Field label="New password" error={errors.password?.message}><PasswordInput reg={register('password')} /></Field><Field label="Confirm password" error={errors.confirm?.message}><Input type="password" {...register('confirm')} /></Field><Button className="w-full py-3" loading={isSubmitting}>Update password</Button></form></Shell>);
}
export function VerifyEmail() {
  const [sp] = useSearchParams(); const [state, setState] = useState<'idle' | 'ok' | 'bad'>('idle'); const [busy, setBusy] = useState(false);
  const run = async () => { setBusy(true); try { await post('/auth/verify-email', { token: sp.get('token') }); setState('ok'); } catch { setState('bad'); } finally { setBusy(false); } };
  return <Shell title="Verify your email">{state === 'ok' ? <p className="rounded-lg bg-emerald-50 p-4 text-emerald-800">Email verified. <Link to="/login" className="font-semibold underline">Sign in</Link></p> : <><p className="mb-4 text-sm text-ink">Confirm that this email address belongs to you.</p>{state === 'bad' && <p role="alert" className="mb-3 text-sm text-red-600">That link is invalid or has expired.</p>}<Button onClick={run} loading={busy} className="w-full py-3">Verify email</Button></>}</Shell>;
}
