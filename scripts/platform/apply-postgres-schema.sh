#!/usr/bin/env sh
set -eu

# Apply the idempotent operational blueprint to the local Docker Postgres only.
# No remote database support is intentionally provided.
docker compose exec -T postgres \
  psql \
  -v ON_ERROR_STOP=1 \
  -U "${POSTGRES_USER:-morfostocks}" \
  -d "${POSTGRES_DB:-morfostocks_v2}" \
  -f /bootstrap/postgres/001_core_operational.sql
