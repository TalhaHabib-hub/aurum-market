# Aurum Market — multi-vendor e-commerce platform (MERN + TypeScript)

Express + Mongoose (MongoDB) API, React + Tailwind frontend. Five role-based portals in one app:
**Customer storefront, Admin, Seller, Delivery, Support.** Palette: Primary `#102A43`, Deep Navy `#0B1F33`, Gold `#D4AF37`, Warm Gray `#F4F1EA`, Text Gray `#52606D`.

```
backend/   Express API, Mongoose models, services, jobs, seed, OpenAPI, 78 tests (vitest + supertest, real MongoDB)
frontend/  React 18 + Vite + Tailwind, zustand, React Router, RHF + Zod, Recharts, 9 component tests
docker/    Dockerfiles + nginx.conf      scripts/  setup.sh, check-all.sh      docs/  detailed guides
```

## Quick start (local)
Requires Node 20+, MongoDB 6+ running locally (or `docker compose up -d mongo`).
```bash
./scripts/setup.sh                 # installs deps, writes backend/.env with fresh secrets, seeds demo data
(cd backend && npm run dev)        # API  http://localhost:4000   docs: http://localhost:4000/api/docs
(cd frontend && npm run dev)       # App  http://localhost:5173   (Vite proxies /api, /uploads, /socket.io)
```
Docker: `cp .env.example .env`, set `JWT_ACCESS_SECRET` / `JWT_REFRESH_SECRET`, then `docker compose up --build` (app on http://localhost:8080) and seed with `docker compose exec backend npx tsx src/scripts/seed.ts --reset`.

## Demo accounts (development only)
Created by the seed script; password = `SEED_DEMO_PASSWORD` (default `Demo@12345`). **Never seed or use these in production.**

| Portal | Email | URL |
|---|---|---|
| Admin | admin@demo.test | /admin |
| Seller (Gold House, 10%) | seller@demo.test | /seller |
| Seller (Tech Hub, 8%) | seller2@demo.test | /seller |
| Customer | customer@demo.test | / |
| Delivery rider | delivery@demo.test | /delivery |
| Support | support@demo.test | /admin (tickets only, by permission) |

Coupons: `WELCOME10`, `SAVE20`, `FREESHIP`. Online payment in dev uses the built-in **mock gateway** (a sandbox page at /pay/mock).

## Verify everything
`./scripts/check-all.sh` runs backend typecheck + tests + build and frontend typecheck + tests + build (needs MongoDB; `TEST_MONGODB_URI` overrides the test DB, default `ecommerce_test`).

## What is implemented
- **Catalog**: categories (tree), brands, products with variants, statuses (draft → pending approval → active / rejected / out of stock / archived), seller submissions need admin approval, CSV import/export, bulk actions, reviews with seller replies and moderation, wishlist, search with filters/sorting.
- **Cart & checkout**: guest carts merged on login, save-for-later, coupons, shipping methods, tax rules, address book. **All prices are computed server-side** (`priceCart`); client-sent money fields are rejected.
- **Multi-vendor orders**: one customer order → per-seller sub-orders with a compare-and-set state machine, shipments, tracking, invoices (PDF), cancellations, returns & refunds.
- **Payments**: COD, bank transfer (admin verification), gateway abstraction with signed webhooks (HMAC-SHA256 over the raw body, idempotent, amount-checked, duplicate-charge detection). No card data is ever stored.
- **Inventory**: onHand/reserved with atomic conditional updates (no overselling under concurrency — tested), reservation expiry job, low-stock alerts, adjustment history.
- **Money**: seller commissions (pending → payable on delivery → paid / reversed on refund), payout requests claimed atomically.
- **Portals**: admin (dashboard with live charts, orders, products, inventory, sellers, users/staff, roles & permissions, payments, refunds, payouts, shipments, coupons, promotions, banners, reviews, tickets, shipping/zones/tax, reports CSV/XLSX/PDF, audit log, settings), seller (dashboard, products, orders, inventory, returns, reviews, coupons, earnings/payouts, store profile, approval gating), delivery (assigned shipments, status updates, COD amount, proof photo), support (ticket desk with internal notes), customer (account, orders, returns, addresses, tickets, notifications, security).
- **Realtime** notifications over Socket.IO; **audit logs**; email via SMTP (without SMTP, emails are only logged to the console).
- **Security**: bcrypt, RBAC with dynamic permissions, 15-min access JWT + rotating httpOnly refresh cookie with reuse detection, account lockout, rate limiting, Helmet, CORS allow-list, NoSQL-operator stripping, XSS tag stripping, CSV-formula guard, upload magic-byte sniffing, order-ownership checks, secrets only via environment (server refuses to boot in production with default secrets).

See `docs/` for: [API](docs/API.md), [Configuration](docs/CONFIGURATION.md), [Deployment](docs/DEPLOYMENT.md), [Testing](docs/TESTING.md), [Security](docs/SECURITY.md), [Known limitations](docs/KNOWN_LIMITATIONS.md).

## Known limitations (honest summary)
Wallet payments are **not implemented**; no real payment-gateway adapter (Stripe, etc.) is bundled — only the mock sandbox and the signed-webhook contract; product images in seed data are picsum placeholders; background jobs run in-process (single instance); a standalone MongoDB has no multi-document transactions, so atomicity uses conditional updates with compensation. Details in `docs/KNOWN_LIMITATIONS.md`.
