# Known limitations
1. **Wallet** payments are not implemented (API returns 400 when disabled).
2. **No real payment gateway adapter** is bundled. The `mock` sandbox and the signed-webhook contract are provided; integrate your provider (see DEPLOYMENT.md §6).
3. **Seed images** are remote placeholders (picsum.photos); seed data is for development only.
4. **Jobs are in-process** (single instance only); Socket.IO is single-node.
5. **Standalone MongoDB** has no multi-document transactions: stock reservation/commit and payout claiming use atomic conditional updates with compensating actions. Run on a replica set if you want to add transactions.
6. **Email**: without SMTP configured, emails (verification, password reset, order updates) are only logged to the server console, not delivered or persisted.
7. **Category parent** and a few relation fields in admin forms take an ID/CSV rather than a picker.
8. **No browser E2E suite**; admin/seller/delivery UI pages are verified by typecheck, build and an API smoke test, not component tests.
9. **Not implemented / out of scope**: multi-currency conversion, multi-language UI, live carrier APIs (shipments are managed in-house), SMS/push notifications, advanced recommendation engine (the "recommended" rail uses category/popularity heuristics).
