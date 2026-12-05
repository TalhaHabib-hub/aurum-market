# Aurum Market

![Stack](https://img.shields.io/badge/MERN-TypeScript-102A43?style=flat-square)
![Tailwind](https://img.shields.io/badge/Tailwind-CSS-D4AF37?style=flat-square)
![Tests](https://img.shields.io/badge/tests-87%20passing-2e8b57?style=flat-square)

A multi-vendor e-commerce marketplace built with **MongoDB, Express, React and Tailwind CSS** (TypeScript).
Five portals in one app: **Customer, Seller, Admin, Delivery and Support**.

## Features
- 🛍️ Storefront: search, filters, product pages, cart, checkout, wishlist, order tracking
- 🏪 Multi-vendor: one order is split into one sub-order per seller
- 📦 Inventory: stock reservation with no overselling, low-stock alerts
- 💳 Payments: cash on delivery, bank transfer, gateway with signed webhooks (mock sandbox included)
- 💰 Seller commissions and payouts, returns and refunds
- 📊 Admin dashboard with live charts, reports (CSV, Excel, PDF), audit log
- 🔐 Security: JWT with refresh rotation, role permissions, validation, rate limiting

## How it works
```mermaid
flowchart LR
  C[Customer] -->|places order| O[Order]
  O --> S1[Sub-order: Seller A]
  O --> S2[Sub-order: Seller B]
  S1 --> D[Rider delivers]
  S2 --> D
  D --> M[Commission paid to seller]
```

## Quick start
```bash
# 1. Start MongoDB (local or Atlas)
# 2. Backend
cd backend
cp ../.env.example .env        # set JWT_ACCESS_SECRET and JWT_REFRESH_SECRET to long random text
npm install
npx tsx src/scripts/seed.ts --reset
npm run dev                    # http://localhost:4000  (API docs: /api/docs)

# 3. Frontend (new terminal)
cd frontend
npm install
npm run dev                    # http://localhost:5173
```

## Demo accounts (development only)
Password: `Demo@12345`

| Role | Email |
|---|---|
| Admin | admin@demo.test |
| Seller | seller@demo.test |
| Customer | customer@demo.test |
| Delivery | delivery@demo.test |
| Support | support@demo.test |

## Tech
React 18, Vite, Tailwind, Zustand, React Hook Form, Zod, Recharts · Node, Express, Mongoose, Socket.IO, JWT · Vitest, Docker

## Tests
```bash
cd backend && npm test      # needs MongoDB running
cd frontend && npm test
```

## Limitations
Wallet payments are not implemented. No real payment gateway is bundled (only the mock sandbox). Emails are only logged unless SMTP is configured.
