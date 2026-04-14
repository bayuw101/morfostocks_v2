#!/usr/bin/env sh
set -eu

run_clickhouse_query() {
  docker compose exec -T clickhouse \
    clickhouse-client \
    --user "${CLICKHOUSE_USER:-default}" \
    --password "${CLICKHOUSE_PASSWORD:-morfostocks}" \
    --query "$1"
}

rename_trade_flow_table_if_needed() {
  old_table="$1"
  new_table="$2"

  old_exists="$(run_clickhouse_query "EXISTS TABLE ${old_table}")"
  new_exists="$(run_clickhouse_query "EXISTS TABLE ${new_table}")"

  if [ "${old_exists}" = "1" ] && [ "${new_exists}" = "0" ]; then
    run_clickhouse_query "RENAME TABLE ${old_table} TO ${new_table}"
  fi
}

rename_trade_flow_table_if_needed analytics.bid_offer_daily analytics.trade_flow_daily
rename_trade_flow_table_if_needed analytics.bid_offer_tier_daily analytics.trade_flow_tier_daily
rename_trade_flow_table_if_needed analytics.bid_offer_zone_daily analytics.trade_flow_zone_daily
rename_trade_flow_table_if_needed analytics.bid_offer_tier_broker_daily analytics.trade_flow_tier_broker_daily
rename_trade_flow_table_if_needed analytics.bid_offer_zone_broker_daily analytics.trade_flow_zone_broker_daily

run_clickhouse_query "DROP TABLE IF EXISTS analytics.bid_offer_daily SYNC"
run_clickhouse_query "DROP TABLE IF EXISTS analytics.bid_offer_tier_daily SYNC"
run_clickhouse_query "DROP TABLE IF EXISTS analytics.bid_offer_zone_daily SYNC"
run_clickhouse_query "DROP TABLE IF EXISTS analytics.bid_offer_tier_broker_daily SYNC"
run_clickhouse_query "DROP TABLE IF EXISTS analytics.bid_offer_zone_broker_daily SYNC"
run_clickhouse_query "DROP TABLE IF EXISTS analytics.trade_flow_snapshot_raw SYNC"
run_clickhouse_query "DROP TABLE IF EXISTS analytics.bid_offer_snapshot_raw SYNC"
run_clickhouse_query "DROP TABLE IF EXISTS analytics.broker_transactions_raw SYNC"
run_clickhouse_query "DROP TABLE IF EXISTS analytics.broker_summary_raw SYNC"
run_clickhouse_query "DROP TABLE IF EXISTS analytics.broker_symbol_day SYNC"
run_clickhouse_query "DROP TABLE IF EXISTS analytics.symbol_day SYNC"
run_clickhouse_query "DROP TABLE IF EXISTS analytics.broker_day SYNC"
run_clickhouse_query "DROP TABLE IF EXISTS analytics.mv_broker_symbol_day SYNC"
run_clickhouse_query "DROP TABLE IF EXISTS analytics.mv_symbol_day SYNC"
run_clickhouse_query "DROP TABLE IF EXISTS analytics.mv_broker_day SYNC"
run_clickhouse_query "DROP DATABASE IF EXISTS analytics_compat SYNC"
run_clickhouse_query "DROP DATABASE IF EXISTS staging SYNC"

docker compose exec -T clickhouse \
  clickhouse-client \
  --user "${CLICKHOUSE_USER:-default}" \
  --password "${CLICKHOUSE_PASSWORD:-morfostocks}" \
  --queries-file /bootstrap/clickhouse/001_analytics_facts.sql
