#!/bin/sh
set -eu

clickhouse-client \
  --host localhost \
  --user "${CLICKHOUSE_USER:-default}" \
  --password "${CLICKHOUSE_PASSWORD:-}" \
  --queries-file /bootstrap/clickhouse/001_analytics_facts.sql
