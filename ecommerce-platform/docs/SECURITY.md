# Security notes
- Passwords: bcrypt (cost 12), lockout after 5 failures (423). Password-reset and verification tokens are hashed at rest.
- Sessions: 15-minute access JWT kept in memory only; refresh token in an httpOnly `SameSite=Lax` cookie, rotated on use; reuse of a rotated token revokes the family.
- Authorization: server-side RBAC on every route; sellers can only touch their own products/orders/returns; customers only their own orders/tickets.
- Input: Zod validation on all bodies; `$`-prefixed and dotted keys stripped (NoSQL injection); HTML tags stripped from free text; CSV exports neutralise formula cells.
- Money: totals are recomputed on the server; the place-order schema is strict and rejects any client-supplied price/total/discount fields.
- Payments: no card data stored; webhook HMAC over raw body, constant-time compare, idempotent event ids, amount verification.
- Uploads: type detected by magic bytes (not the extension/MIME header), size-limited, served with `nosniff` and a locked-down CSP.
- Transport/headers: Helmet, CORS allow-list from `CLIENT_URL`, global and per-route rate limits, secure cookies in production.
- Audit: sensitive admin/seller/payment actions are written to the audit log with actor, IP and entity.
Recommended before go-live: independent penetration test, dependency audit (`npm audit`), WAF/CDN, log shipping, MongoDB auth + network isolation.
