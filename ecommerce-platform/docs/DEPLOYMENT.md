# Deployment
1. **MongoDB**: use a managed replica set (Atlas) or your own; set `MONGODB_URI`. Back it up.
2. **Secrets**: generate `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`, `WEBHOOK_SECRET` (48+ random bytes). Set `NODE_ENV=production`, `COOKIE_SECURE=true`, `CLIENT_URL=https://your-domain`.
3. **Build**: `docker compose up -d --build` (nginx serves the SPA and proxies `/api`, `/uploads`, `/socket.io` to the backend) or build manually: `cd backend && npm ci && npm run build && node dist/server.js` and `cd frontend && npm ci && npm run build` (serve `dist/` behind any web server with SPA fallback and the same proxy rules as `docker/nginx.conf`).
4. **TLS**: terminate HTTPS in front (load balancer / Caddy / nginx). The refresh cookie is `Secure` in production, so HTTPS is mandatory.
5. **First admin**: do NOT run the demo seed in production. Create the first admin with a one-off script or insert via mongosh using a bcrypt hash (cost 12) with `role: "admin"`; then manage staff from the Admin portal. System roles are created automatically at boot.
6. **Payments**: implement a provider adapter in `backend/src/services/payment.service.ts` (create session, map the provider's webhook to the signed event contract in `docs/API.md`), set `PAYMENT_GATEWAY`, keys and `WEBHOOK_SECRET`. Register `https://your-domain/api/payments/webhook` with the provider.
7. **Scaling**: the job scheduler (reservation expiry, low-stock alerts) runs in-process; run **one** backend instance, or move jobs to a dedicated worker before scaling horizontally. Socket.IO needs a Redis adapter for multiple instances.
8. **Uploads**: local disk is for single-node setups; use Cloudinary (or mount shared storage) otherwise.
