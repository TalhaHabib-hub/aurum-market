#!/usr/bin/env bash
# Everything that must pass before shipping. Backend tests need a MongoDB (TEST_MONGODB_URI, default mongodb://127.0.0.1:27017).
set -euo pipefail
cd "$(dirname "$0")/.."
(cd backend && npm run typecheck && npm test && npm run build)
(cd frontend && npx tsc --noEmit && npm test && npm run build)
echo "ALL CHECKS PASSED"
