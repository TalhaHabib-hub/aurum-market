#!/usr/bin/env bash
# One-shot local setup: install deps, create .env with fresh secrets, seed demo data.
set -euo pipefail
cd "$(dirname "$0")/.."
[ -f backend/.env ] || {
  cp .env.example backend/.env
  A=$(node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"); R=$(node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"); W=$(node -e "console.log(require('crypto').randomBytes(32).toString('hex'))")
  sed -i "s/^JWT_ACCESS_SECRET=.*/JWT_ACCESS_SECRET=$A/; s/^JWT_REFRESH_SECRET=.*/JWT_REFRESH_SECRET=$R/; s/^WEBHOOK_SECRET=.*/WEBHOOK_SECRET=$W/" backend/.env
  echo "Created backend/.env with freshly generated secrets."
}
(cd backend && npm install)
(cd frontend && npm install)
echo "Seeding demo data (needs MongoDB running at MONGODB_URI)..."
(cd backend && npx tsx src/scripts/seed.ts --reset)
echo "Done. Start with:  (cd backend && npm run dev)   and   (cd frontend && npm run dev)"
