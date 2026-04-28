#!/usr/bin/env sh
set -eu

postgres_schema_count=$(
  docker compose exec -T postgres \
    psql \
    -U "${POSTGRES_USER:-morfostocks}" \
    -d "${POSTGRES_DB:-morfostocks_v2}" \
    -tA \
    -c "SELECT count(*) FROM information_schema.schemata WHERE schema_name IN ('app', 'market');" |
    tr -d '[:space:]'
)

if [ "$postgres_schema_count" != "2" ]; then
  echo "Postgres verification failed: expected 2 Morfostocks schemas, found $postgres_schema_count."
  exit 1
fi

postgres_legacy_schema_count=$(
  docker compose exec -T postgres \
    psql \
    -U "${POSTGRES_USER:-morfostocks}" \
    -d "${POSTGRES_DB:-morfostocks_v2}" \
    -tA \
    -c "SELECT count(*) FROM information_schema.schemata WHERE schema_name IN ('ops', 'compat');" |
    tr -d '[:space:]'
)

if [ "$postgres_legacy_schema_count" != "0" ]; then
  echo "Postgres verification failed: legacy schemas still exist ($postgres_legacy_schema_count found)."
  exit 1
fi

postgres_core_table_count=$(
  docker compose exec -T postgres \
    psql \
    -U "${POSTGRES_USER:-morfostocks}" \
    -d "${POSTGRES_DB:-morfostocks_v2}" \
    -tA \
    -c "SELECT count(*) FROM information_schema.tables WHERE table_type = 'BASE TABLE' AND table_schema IN ('app', 'market');" |
    tr -d '[:space:]'
)

if [ "$postgres_core_table_count" != "10" ]; then
  echo "Postgres verification failed: expected exactly 10 collector-core tables, found $postgres_core_table_count."
  exit 1
fi

postgres_expected_table_count=$(
  docker compose exec -T postgres \
    psql \
    -U "${POSTGRES_USER:-morfostocks}" \
    -d "${POSTGRES_DB:-morfostocks_v2}" \
    -tA \
    -c "SELECT count(*) FROM information_schema.tables WHERE table_type = 'BASE TABLE' AND ((table_schema = 'app' AND table_name IN ('stocks', 'brokers')) OR (table_schema = 'market' AND table_name IN ('daily_ohlc', 'fundamentals_current', 'fundamental_ratio_series', 'fundamental_stats_current', 'fundamental_dividend_history', 'ownership_current', 'ownership_changes', 'ownership_uploads')));" |
    tr -d '[:space:]'
)

if [ "$postgres_expected_table_count" != "10" ]; then
  echo "Postgres verification failed: collector-core table inventory mismatch ($postgres_expected_table_count of 10 found)."
  exit 1
fi

clickhouse_analytics_count=$(
  docker compose exec -T clickhouse \
    clickhouse-client \
    --user "${CLICKHOUSE_USER:-default}" \
    --password "${CLICKHOUSE_PASSWORD:-morfostocks}" \
    --query "SELECT count() FROM system.tables WHERE database = 'analytics';" |
    tr -d '[:space:]'
)

if [ "$clickhouse_analytics_count" != "12" ]; then
  echo "ClickHouse verification failed: expected exactly 12 analytics tables, found $clickhouse_analytics_count."
  exit 1
fi

clickhouse_expected_count=$(
  docker compose exec -T clickhouse \
    clickhouse-client \
    --user "${CLICKHOUSE_USER:-default}" \
    --password "${CLICKHOUSE_PASSWORD:-morfostocks}" \
    --query "SELECT count() FROM system.tables WHERE database = 'analytics' AND name IN ('broker_flow_daily', 'trade_flow_daily', 'trade_flow_tier_daily', 'trade_flow_zone_daily', 'trade_flow_tier_broker_daily', 'trade_flow_zone_broker_daily', 'trade_flow_session_daily', 'trade_flow_session_tier_daily', 'trade_flow_session_zone_daily', 'trade_flow_session_tier_broker_daily', 'trade_flow_session_zone_broker_daily', 'net_pressure_trade_raw');" |
    tr -d '[:space:]'
)

if [ "$clickhouse_expected_count" != "12" ]; then
  echo "ClickHouse verification failed: analytics table inventory mismatch ($clickhouse_expected_count of 12 found)."
  exit 1
fi

clickhouse_broker_flow_columns=$(
  docker compose exec -T clickhouse \
    clickhouse-client \
    --user "${CLICKHOUSE_USER:-default}" \
    --password "${CLICKHOUSE_PASSWORD:-morfostocks}" \
    --query "SELECT count() FROM system.columns WHERE database = 'analytics' AND table = 'broker_flow_daily' AND name IN ('all_buy_value', 'all_buy_lot', 'all_buy_freq', 'all_buy_avg_price', 'all_sell_value', 'all_sell_lot', 'all_sell_freq', 'all_sell_avg_price', 'foreign_buy_value', 'foreign_buy_lot', 'foreign_buy_freq', 'foreign_buy_avg_price', 'foreign_sell_value', 'foreign_sell_lot', 'foreign_sell_freq', 'foreign_sell_avg_price', 'all_net_value', 'all_net_lot', 'all_net_freq', 'foreign_net_value', 'foreign_net_lot', 'foreign_net_freq');" |
    tr -d '[:space:]'
)

if [ "$clickhouse_broker_flow_columns" != "22" ]; then
  echo "ClickHouse verification failed: expected 22 canonical broker_flow_daily columns, found $clickhouse_broker_flow_columns."
  exit 1
fi

clickhouse_trade_flow_daily_columns=$(
  docker compose exec -T clickhouse \
    clickhouse-client \
    --user "${CLICKHOUSE_USER:-default}" \
    --password "${CLICKHOUSE_PASSWORD:-morfostocks}" \
    --query "SELECT count() FROM system.columns WHERE database = 'analytics' AND table = 'trade_flow_daily' AND name IN ('aggressive_buy_frequency', 'aggressive_sell_frequency', 'passive_buy_frequency', 'passive_sell_frequency', 'total_net_value', 'total_net_lot', 'bigplayer_net_value', 'bigplayer_net_lot', 'retail_net_value', 'retail_net_lot', 'bigplayer_share_pct', 'retail_share_pct', 'bigplayer_vs_retail_direction', 'total_sequences', 'total_buy_sequences', 'total_sell_sequences', 'generated_at', 'zone_model', 'liquidity_band', 'profile_date');" |
    tr -d '[:space:]'
)

if [ "$clickhouse_trade_flow_daily_columns" != "20" ]; then
  echo "ClickHouse verification failed: expected 20 normalized trade_flow_daily columns, found $clickhouse_trade_flow_daily_columns."
  exit 1
fi

clickhouse_trade_flow_tier_columns=$(
  docker compose exec -T clickhouse \
    clickhouse-client \
    --user "${CLICKHOUSE_USER:-default}" \
    --password "${CLICKHOUSE_PASSWORD:-morfostocks}" \
    --query "SELECT count() FROM system.columns WHERE database = 'analytics' AND table = 'trade_flow_tier_daily' AND name IN ('aggressive_buy_frequency', 'aggressive_sell_frequency', 'passive_buy_frequency', 'passive_sell_frequency', 'net_value', 'net_lot', 'net_direction');" |
    tr -d '[:space:]'
)

if [ "$clickhouse_trade_flow_tier_columns" != "7" ]; then
  echo "ClickHouse verification failed: expected 7 normalized trade_flow_tier_daily columns, found $clickhouse_trade_flow_tier_columns."
  exit 1
fi

clickhouse_trade_flow_session_daily_columns=$(
  docker compose exec -T clickhouse \
    clickhouse-client \
    --user "${CLICKHOUSE_USER:-default}" \
    --password "${CLICKHOUSE_PASSWORD:-morfostocks}" \
    --query "SELECT count() FROM system.columns WHERE database = 'analytics' AND table = 'trade_flow_session_daily' AND name IN ('session_scope', 'total_net_value', 'bigplayer_net_value', 'retail_net_value', 'zone_model', 'liquidity_band', 'profile_date');" |
    tr -d '[:space:]'
)

if [ "$clickhouse_trade_flow_session_daily_columns" != "7" ]; then
  echo "ClickHouse verification failed: expected 7 session trade_flow_session_daily columns, found $clickhouse_trade_flow_session_daily_columns."
  exit 1
fi

clickhouse_legacy_database_count=$(
  docker compose exec -T clickhouse \
    clickhouse-client \
    --user "${CLICKHOUSE_USER:-default}" \
    --password "${CLICKHOUSE_PASSWORD:-morfostocks}" \
    --query "SELECT count() FROM system.databases WHERE name IN ('analytics_compat', 'staging');" |
    tr -d '[:space:]'
)

if [ "$clickhouse_legacy_database_count" != "0" ]; then
  echo "ClickHouse verification failed: legacy databases still exist ($clickhouse_legacy_database_count found)."
  exit 1
fi

redis_ping=$(docker compose exec -T redis redis-cli ping | tr -d '\r\n')

if [ "$redis_ping" != "PONG" ]; then
  echo "Redis verification failed: expected PONG, got $redis_ping."
  exit 1
fi

echo "Platform verification passed."
