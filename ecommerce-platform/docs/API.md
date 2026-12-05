# API reference
Interactive Swagger UI: `GET /api/docs` (spec generated from the mounted routes: 208 operations; regenerate with `python3 backend/scripts/gen-openapi.py`).

**Auth**: `POST /api/auth/login` returns `{ accessToken, user }` and sets the `rt` refresh cookie (httpOnly, path `/api/auth`). Send `Authorization: Bearer <accessToken>`. `POST /api/auth/refresh` rotates the refresh token; reusing an old one revokes the whole token family.
**Guests**: send `X-Guest-Id` for `/api/cart`; carts merge on login.
**Errors**: `{ "message": string, "details"?: ... }` with 400 validation, 401, 403, 404, 409 conflict, 423 locked, 429 rate limited.
**Pagination**: `?page=&limit=` → `{ items, meta: { total, page, limit, pages } }`.

| Area | Base path | Who |
|---|---|---|
| Auth | `/api/auth/*` | public / any user |
| Catalog, stores, banners, settings | `/api/products`, `/categories`, `/brands`, `/stores`, `/banners` | public |
| Cart | `/api/cart/*` | guest or customer |
| Account, orders, addresses, wishlist, tickets, notifications | `/api/me/*` | customer |
| Seller | `/api/seller/*` | approved seller (profile endpoints: any seller) |
| Admin / Support | `/api/admin/*` | per-permission (`products.manage`, `orders.view`, `refunds.manage`, ...) |
| Delivery | `/api/delivery/*` | delivery staff |
| Payments | `/api/payments`, `/api/payments/webhook` | customer / gateway |
| Uploads | `/api/uploads` | authenticated (images; PDFs for sellers) |

### Webhook contract
`POST /api/payments/webhook` with header `x-signature: hex(HMAC_SHA256(WEBHOOK_SECRET, rawBody))` and JSON `{ eventId, type: "payment.succeeded"|"payment.failed", reference, providerRef?, amount, currency? }`. Missing secret or bad signature → 401 (fail closed); repeated `eventId` → 200 no-op; amount mismatch → flagged, order not marked paid.
