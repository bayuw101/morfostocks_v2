#!/bin/sh
set -eu

psql \
  --username "${POSTGRES_USER}" \
  --dbname "${POSTGRES_DB}" \
  --file /bootstrap/postgres/001_core_operational.sql
