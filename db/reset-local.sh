#!/usr/bin/env bash
# Recria o banco local do zero: migrations + seed de origem + ingestão.
set -euo pipefail
cd "$(dirname "$0")/.."
URL="${DATABASE_URL:-postgres://postgres:postgres@localhost:5432/auditoria}"
psql "$URL" -v ON_ERROR_STOP=1 -q -c "drop schema if exists auditoria cascade; drop schema if exists origem cascade;"
for f in db/migrations/*.sql db/seed/*.sql; do echo "-> $f"; psql "$URL" -v ON_ERROR_STOP=1 -q -f "$f"; done
(cd apps/api && npm run -s ingest -- --aprovar-seed > /dev/null && echo "-> ingestão concluída")
