# Configuration guide
All configuration is environment-based; see `.env.example` for every variable with comments. Many business rules (commission %, minimum order, free-shipping threshold, return window, reservation minutes, payment-method toggles, announcement text) can also be changed at runtime by an admin in **Admin → Settings**; those database overrides win over the environment defaults.

| Concern | Variables |
|---|---|
| Server | `PORT`, `CLIENT_URL` (CORS origin), `MONGODB_URI`, `NODE_ENV` |
| Auth | `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`, `JWT_EXPIRATION`, `JWT_REFRESH_EXPIRATION_DAYS`, `COOKIE_SECURE` |
| Payments | `PAYMENT_GATEWAY` (`mock` or blank), `PAYMENT_PUBLIC_KEY`, `PAYMENT_SECRET_KEY`, `WEBHOOK_SECRET`, `BANK_ACCOUNT_DETAILS` |
| Email | `SMTP_*`, `EMAIL_SENDER` (blank host → emails are only logged to the server console and held in an in-memory list; set SMTP for password-reset and order emails to actually reach users) |
| Uploads | `UPLOADS_DIR` or `CLOUDINARY_*` |
| Demo data | `SEED_DEMO_PASSWORD` (seed script only) |

Production rules enforced at boot: non-default JWT secrets and `COOKIE_SECURE=true`. The mock gateway endpoints return 404 when `NODE_ENV=production`.
Roles: `admin`, `support`, `delivery`, `seller`, `customer`. Admins can create custom roles with any permission strings under **Roles & permissions**.
