-- Blueprint only.
-- This file is a design draft for the initial ClickHouse analytics schema.
-- Ingest workers must normalize action values to BUY / SELL before writing here.
-- ReplacingMergeTree is a guardrail, not a substitute for idempotent ingest logic.
-- Collector-core ClickHouse only keeps tables with active producer/consumer paths.
-- Legacy rollups and compatibility views are intentionally removed from the live blueprint.

CREATE DATABASE IF NOT EXISTS analytics;

CREATE TABLE IF NOT EXISTS analytics.broker_flow_daily
(
    trade_date Date,
    broker_code LowCardinality(String),
    stock_symbol LowCardinality(String),
    all_buy_value UInt64 DEFAULT 0,
    all_buy_lot UInt64 DEFAULT 0,
    all_buy_freq UInt32 DEFAULT 0,
    all_buy_avg_price Float64 DEFAULT 0,
    all_sell_value UInt64 DEFAULT 0,
    all_sell_lot UInt64 DEFAULT 0,
    all_sell_freq UInt32 DEFAULT 0,
    all_sell_avg_price Float64 DEFAULT 0,
    foreign_buy_value UInt64 DEFAULT 0,
    foreign_buy_lot UInt64 DEFAULT 0,
    foreign_buy_freq UInt32 DEFAULT 0,
    foreign_buy_avg_price Float64 DEFAULT 0,
    foreign_sell_value UInt64 DEFAULT 0,
    foreign_sell_lot UInt64 DEFAULT 0,
    foreign_sell_freq UInt32 DEFAULT 0,
    foreign_sell_avg_price Float64 DEFAULT 0,
    all_net_value Int64 MATERIALIZED toInt64(all_buy_value) - toInt64(all_sell_value),
    all_net_lot Int64 MATERIALIZED toInt64(all_buy_lot) - toInt64(all_sell_lot),
    all_net_freq Int32 MATERIALIZED toInt32(all_buy_freq) - toInt32(all_sell_freq),
    foreign_net_value Int64 MATERIALIZED toInt64(foreign_buy_value) - toInt64(foreign_sell_value),
    foreign_net_lot Int64 MATERIALIZED toInt64(foreign_buy_lot) - toInt64(foreign_sell_lot),
    foreign_net_freq Int32 MATERIALIZED toInt32(foreign_buy_freq) - toInt32(foreign_sell_freq),
    source String DEFAULT 'stockbit',
    run_id UUID,
    ingested_at DateTime64(3, 'UTC') DEFAULT now64(3),
    version UInt64 DEFAULT toUnixTimestamp64Milli(now64(3))
)
ENGINE = ReplacingMergeTree(version)
PARTITION BY toYYYYMM(trade_date)
ORDER BY (trade_date, broker_code, stock_symbol)
SETTINGS index_granularity = 8192;

CREATE TABLE IF NOT EXISTS analytics.trade_flow_daily
(
    trade_date Date,
    stock_symbol LowCardinality(String),
    aggressive_buy_frequency UInt32 DEFAULT 0,
    aggressive_buy_lot UInt64 DEFAULT 0,
    aggressive_buy_value UInt64 DEFAULT 0,
    aggressive_sell_frequency UInt32 DEFAULT 0,
    aggressive_sell_lot UInt64 DEFAULT 0,
    aggressive_sell_value UInt64 DEFAULT 0,
    passive_buy_frequency UInt32 DEFAULT 0,
    passive_buy_lot UInt64 DEFAULT 0,
    passive_buy_value UInt64 DEFAULT 0,
    passive_sell_frequency UInt32 DEFAULT 0,
    passive_sell_lot UInt64 DEFAULT 0,
    passive_sell_value UInt64 DEFAULT 0,
    total_net_value Int64 DEFAULT 0,
    total_net_lot Int64 DEFAULT 0,
    bigplayer_net_value Int64 DEFAULT 0,
    bigplayer_net_lot Int64 DEFAULT 0,
    retail_net_value Int64 DEFAULT 0,
    retail_net_lot Int64 DEFAULT 0,
    bigplayer_share_pct Float32 DEFAULT 0,
    retail_share_pct Float32 DEFAULT 0,
    bigplayer_vs_retail_direction Enum8('ACCUM' = 1, 'DIST' = 2, 'NEUTRAL' = 3) DEFAULT 'NEUTRAL',
    total_sequences UInt32 DEFAULT 0,
    total_buy_sequences UInt32 DEFAULT 0,
    total_sell_sequences UInt32 DEFAULT 0,
    zone_model LowCardinality(String) DEFAULT 'absolute_tier_v1',
    liquidity_band LowCardinality(String) DEFAULT 'UNCLASSIFIED',
    profile_date Nullable(Date),
    generated_at Nullable(DateTime64(3, 'UTC')),
    source String DEFAULT 'stockbit',
    run_id UUID,
    ingested_at DateTime64(3, 'UTC') DEFAULT now64(3),
    version UInt64 DEFAULT toUnixTimestamp64Milli(now64(3))
)
ENGINE = ReplacingMergeTree(version)
PARTITION BY toYYYYMM(trade_date)
ORDER BY (trade_date, stock_symbol)
SETTINGS index_granularity = 8192;

CREATE TABLE IF NOT EXISTS analytics.trade_flow_tier_daily
(
    trade_date Date,
    stock_symbol LowCardinality(String),
    tier UInt8,
    aggressive_buy_frequency UInt32 DEFAULT 0,
    aggressive_buy_lot UInt64 DEFAULT 0,
    aggressive_buy_value UInt64 DEFAULT 0,
    aggressive_sell_frequency UInt32 DEFAULT 0,
    aggressive_sell_lot UInt64 DEFAULT 0,
    aggressive_sell_value UInt64 DEFAULT 0,
    passive_buy_frequency UInt32 DEFAULT 0,
    passive_buy_lot UInt64 DEFAULT 0,
    passive_buy_value UInt64 DEFAULT 0,
    passive_sell_frequency UInt32 DEFAULT 0,
    passive_sell_lot UInt64 DEFAULT 0,
    passive_sell_value UInt64 DEFAULT 0,
    net_value Int64 DEFAULT 0,
    net_lot Int64 DEFAULT 0,
    net_direction Enum8('BUY' = 1, 'SELL' = 2, 'NEUTRAL' = 3) DEFAULT 'NEUTRAL',
    source String DEFAULT 'stockbit',
    run_id UUID,
    ingested_at DateTime64(3, 'UTC') DEFAULT now64(3),
    version UInt64 DEFAULT toUnixTimestamp64Milli(now64(3))
)
ENGINE = ReplacingMergeTree(version)
PARTITION BY toYYYYMM(trade_date)
ORDER BY (trade_date, stock_symbol, tier)
SETTINGS index_granularity = 8192;

CREATE TABLE IF NOT EXISTS analytics.trade_flow_zone_daily
(
    trade_date Date,
    stock_symbol LowCardinality(String),
    zone Enum8('bigplayer' = 1, 'transition' = 2, 'retail' = 3),
    aggressive_buy_frequency UInt32 DEFAULT 0,
    aggressive_buy_lot UInt64 DEFAULT 0,
    aggressive_buy_value UInt64 DEFAULT 0,
    aggressive_sell_frequency UInt32 DEFAULT 0,
    aggressive_sell_lot UInt64 DEFAULT 0,
    aggressive_sell_value UInt64 DEFAULT 0,
    passive_buy_frequency UInt32 DEFAULT 0,
    passive_buy_lot UInt64 DEFAULT 0,
    passive_buy_value UInt64 DEFAULT 0,
    passive_sell_frequency UInt32 DEFAULT 0,
    passive_sell_lot UInt64 DEFAULT 0,
    passive_sell_value UInt64 DEFAULT 0,
    net_value Int64 DEFAULT 0,
    net_lot Int64 DEFAULT 0,
    zone_model LowCardinality(String) DEFAULT 'absolute_tier_v1',
    liquidity_band LowCardinality(String) DEFAULT 'UNCLASSIFIED',
    profile_date Nullable(Date),
    source String DEFAULT 'stockbit',
    run_id UUID,
    ingested_at DateTime64(3, 'UTC') DEFAULT now64(3),
    version UInt64 DEFAULT toUnixTimestamp64Milli(now64(3))
)
ENGINE = ReplacingMergeTree(version)
PARTITION BY toYYYYMM(trade_date)
ORDER BY (trade_date, stock_symbol, zone)
SETTINGS index_granularity = 8192;

CREATE TABLE IF NOT EXISTS analytics.trade_flow_zone_broker_daily
(
    trade_date Date,
    stock_symbol LowCardinality(String),
    zone Enum8('bigplayer' = 1, 'transition' = 2, 'retail' = 3),
    side_scope Enum8('aggressive' = 1, 'passive' = 2),
    action Enum8('BUY' = 1, 'SELL' = 2),
    broker_code LowCardinality(String),
    frequency UInt32 DEFAULT 0,
    lot UInt64 DEFAULT 0,
    value UInt64 DEFAULT 0,
    share_pct Float32 DEFAULT 0,
    zone_model LowCardinality(String) DEFAULT 'absolute_tier_v1',
    liquidity_band LowCardinality(String) DEFAULT 'UNCLASSIFIED',
    profile_date Nullable(Date),
    source String DEFAULT 'stockbit',
    run_id UUID,
    ingested_at DateTime64(3, 'UTC') DEFAULT now64(3),
    version UInt64 DEFAULT toUnixTimestamp64Milli(now64(3))
)
ENGINE = ReplacingMergeTree(version)
PARTITION BY toYYYYMM(trade_date)
ORDER BY (trade_date, stock_symbol, zone, side_scope, action, broker_code)
SETTINGS index_granularity = 8192;

CREATE TABLE IF NOT EXISTS analytics.trade_flow_session_daily
(
    trade_date Date,
    stock_symbol LowCardinality(String),
    session_scope LowCardinality(String),
    aggressive_buy_frequency UInt32 DEFAULT 0,
    aggressive_buy_lot UInt64 DEFAULT 0,
    aggressive_buy_value UInt64 DEFAULT 0,
    aggressive_sell_frequency UInt32 DEFAULT 0,
    aggressive_sell_lot UInt64 DEFAULT 0,
    aggressive_sell_value UInt64 DEFAULT 0,
    passive_buy_frequency UInt32 DEFAULT 0,
    passive_buy_lot UInt64 DEFAULT 0,
    passive_buy_value UInt64 DEFAULT 0,
    passive_sell_frequency UInt32 DEFAULT 0,
    passive_sell_lot UInt64 DEFAULT 0,
    passive_sell_value UInt64 DEFAULT 0,
    total_net_value Int64 DEFAULT 0,
    total_net_lot Int64 DEFAULT 0,
    bigplayer_net_value Int64 DEFAULT 0,
    bigplayer_net_lot Int64 DEFAULT 0,
    retail_net_value Int64 DEFAULT 0,
    retail_net_lot Int64 DEFAULT 0,
    bigplayer_share_pct Float32 DEFAULT 0,
    retail_share_pct Float32 DEFAULT 0,
    bigplayer_vs_retail_direction Enum8('ACCUM' = 1, 'DIST' = 2, 'NEUTRAL' = 3) DEFAULT 'NEUTRAL',
    total_sequences UInt32 DEFAULT 0,
    total_buy_sequences UInt32 DEFAULT 0,
    total_sell_sequences UInt32 DEFAULT 0,
    zone_model LowCardinality(String) DEFAULT 'absolute_tier_v1',
    liquidity_band LowCardinality(String) DEFAULT 'UNCLASSIFIED',
    profile_date Nullable(Date),
    generated_at Nullable(DateTime64(3, 'UTC')),
    source String DEFAULT 'stockbit',
    run_id UUID,
    ingested_at DateTime64(3, 'UTC') DEFAULT now64(3),
    version UInt64 DEFAULT toUnixTimestamp64Milli(now64(3))
)
ENGINE = ReplacingMergeTree(version)
PARTITION BY toYYYYMM(trade_date)
ORDER BY (trade_date, stock_symbol, session_scope)
SETTINGS index_granularity = 8192;

CREATE TABLE IF NOT EXISTS analytics.trade_flow_session_tier_daily
(
    trade_date Date,
    stock_symbol LowCardinality(String),
    session_scope LowCardinality(String),
    tier UInt8,
    aggressive_buy_frequency UInt32 DEFAULT 0,
    aggressive_buy_lot UInt64 DEFAULT 0,
    aggressive_buy_value UInt64 DEFAULT 0,
    aggressive_sell_frequency UInt32 DEFAULT 0,
    aggressive_sell_lot UInt64 DEFAULT 0,
    aggressive_sell_value UInt64 DEFAULT 0,
    passive_buy_frequency UInt32 DEFAULT 0,
    passive_buy_lot UInt64 DEFAULT 0,
    passive_buy_value UInt64 DEFAULT 0,
    passive_sell_frequency UInt32 DEFAULT 0,
    passive_sell_lot UInt64 DEFAULT 0,
    passive_sell_value UInt64 DEFAULT 0,
    net_value Int64 DEFAULT 0,
    net_lot Int64 DEFAULT 0,
    net_direction Enum8('BUY' = 1, 'SELL' = 2, 'NEUTRAL' = 3) DEFAULT 'NEUTRAL',
    source String DEFAULT 'stockbit',
    run_id UUID,
    ingested_at DateTime64(3, 'UTC') DEFAULT now64(3),
    version UInt64 DEFAULT toUnixTimestamp64Milli(now64(3))
)
ENGINE = ReplacingMergeTree(version)
PARTITION BY toYYYYMM(trade_date)
ORDER BY (trade_date, stock_symbol, session_scope, tier)
SETTINGS index_granularity = 8192;

CREATE TABLE IF NOT EXISTS analytics.trade_flow_session_zone_daily
(
    trade_date Date,
    stock_symbol LowCardinality(String),
    session_scope LowCardinality(String),
    zone Enum8('bigplayer' = 1, 'transition' = 2, 'retail' = 3),
    aggressive_buy_frequency UInt32 DEFAULT 0,
    aggressive_buy_lot UInt64 DEFAULT 0,
    aggressive_buy_value UInt64 DEFAULT 0,
    aggressive_sell_frequency UInt32 DEFAULT 0,
    aggressive_sell_lot UInt64 DEFAULT 0,
    aggressive_sell_value UInt64 DEFAULT 0,
    passive_buy_frequency UInt32 DEFAULT 0,
    passive_buy_lot UInt64 DEFAULT 0,
    passive_buy_value UInt64 DEFAULT 0,
    passive_sell_frequency UInt32 DEFAULT 0,
    passive_sell_lot UInt64 DEFAULT 0,
    passive_sell_value UInt64 DEFAULT 0,
    net_value Int64 DEFAULT 0,
    net_lot Int64 DEFAULT 0,
    zone_model LowCardinality(String) DEFAULT 'absolute_tier_v1',
    liquidity_band LowCardinality(String) DEFAULT 'UNCLASSIFIED',
    profile_date Nullable(Date),
    source String DEFAULT 'stockbit',
    run_id UUID,
    ingested_at DateTime64(3, 'UTC') DEFAULT now64(3),
    version UInt64 DEFAULT toUnixTimestamp64Milli(now64(3))
)
ENGINE = ReplacingMergeTree(version)
PARTITION BY toYYYYMM(trade_date)
ORDER BY (trade_date, stock_symbol, session_scope, zone)
SETTINGS index_granularity = 8192;

CREATE TABLE IF NOT EXISTS analytics.trade_flow_session_tier_broker_daily
(
    trade_date Date,
    stock_symbol LowCardinality(String),
    session_scope LowCardinality(String),
    tier UInt8,
    side_scope Enum8('aggressive' = 1, 'passive' = 2),
    action Enum8('BUY' = 1, 'SELL' = 2),
    broker_code LowCardinality(String),
    frequency UInt32 DEFAULT 0,
    lot UInt64 DEFAULT 0,
    value UInt64 DEFAULT 0,
    source String DEFAULT 'stockbit',
    run_id UUID,
    ingested_at DateTime64(3, 'UTC') DEFAULT now64(3),
    version UInt64 DEFAULT toUnixTimestamp64Milli(now64(3))
)
ENGINE = ReplacingMergeTree(version)
PARTITION BY toYYYYMM(trade_date)
ORDER BY (trade_date, stock_symbol, session_scope, tier, side_scope, action, broker_code)
SETTINGS index_granularity = 8192;

CREATE TABLE IF NOT EXISTS analytics.trade_flow_session_zone_broker_daily
(
    trade_date Date,
    stock_symbol LowCardinality(String),
    session_scope LowCardinality(String),
    zone Enum8('bigplayer' = 1, 'transition' = 2, 'retail' = 3),
    side_scope Enum8('aggressive' = 1, 'passive' = 2),
    action Enum8('BUY' = 1, 'SELL' = 2),
    broker_code LowCardinality(String),
    frequency UInt32 DEFAULT 0,
    lot UInt64 DEFAULT 0,
    value UInt64 DEFAULT 0,
    share_pct Float32 DEFAULT 0,
    zone_model LowCardinality(String) DEFAULT 'absolute_tier_v1',
    liquidity_band LowCardinality(String) DEFAULT 'UNCLASSIFIED',
    profile_date Nullable(Date),
    source String DEFAULT 'stockbit',
    run_id UUID,
    ingested_at DateTime64(3, 'UTC') DEFAULT now64(3),
    version UInt64 DEFAULT toUnixTimestamp64Milli(now64(3))
)
ENGINE = ReplacingMergeTree(version)
PARTITION BY toYYYYMM(trade_date)
ORDER BY (trade_date, stock_symbol, session_scope, zone, side_scope, action, broker_code)
SETTINGS index_granularity = 8192;

CREATE TABLE IF NOT EXISTS analytics.net_pressure_trade_raw
(
    trade_date Date,
    observed_at DateTime('UTC'),
    stock_symbol LowCardinality(String),
    price UInt32 DEFAULT 0,
    lot UInt32 DEFAULT 0,
    action Enum8('BUY' = 1, 'SELL' = 2),
    source LowCardinality(String) DEFAULT 'stockbit_ws',
    session_id UUID,
    ingested_at DateTime('UTC') DEFAULT now()
)
ENGINE = MergeTree
PARTITION BY toYYYYMMDD(trade_date)
ORDER BY (trade_date, observed_at, stock_symbol, action, price, lot, session_id)
TTL observed_at + INTERVAL 14 DAY DELETE
SETTINGS index_granularity = 8192;

CREATE TABLE IF NOT EXISTS analytics.trade_flow_tier_broker_daily
(
    trade_date Date,
    stock_symbol LowCardinality(String),
    tier UInt8,
    side_scope Enum8('aggressive' = 1, 'passive' = 2),
    action Enum8('BUY' = 1, 'SELL' = 2),
    broker_code LowCardinality(String),
    frequency UInt32 DEFAULT 0,
    lot UInt64 DEFAULT 0,
    value UInt64 DEFAULT 0,
    source String DEFAULT 'stockbit',
    run_id UUID,
    ingested_at DateTime64(3, 'UTC') DEFAULT now64(3),
    version UInt64 DEFAULT toUnixTimestamp64Milli(now64(3))
)
ENGINE = ReplacingMergeTree(version)
PARTITION BY toYYYYMM(trade_date)
ORDER BY (trade_date, stock_symbol, tier, side_scope, action, broker_code)
SETTINGS index_granularity = 8192;

ALTER TABLE analytics.trade_flow_daily
    ADD COLUMN IF NOT EXISTS zone_model LowCardinality(String) DEFAULT 'absolute_tier_v1';
ALTER TABLE analytics.trade_flow_daily
    ADD COLUMN IF NOT EXISTS liquidity_band LowCardinality(String) DEFAULT 'UNCLASSIFIED';
ALTER TABLE analytics.trade_flow_daily
    ADD COLUMN IF NOT EXISTS profile_date Nullable(Date);
ALTER TABLE analytics.trade_flow_daily
    DROP COLUMN IF EXISTS raw_entry_json;

ALTER TABLE analytics.trade_flow_zone_daily
    ADD COLUMN IF NOT EXISTS aggressive_buy_frequency UInt32 DEFAULT 0;
ALTER TABLE analytics.trade_flow_zone_daily
    ADD COLUMN IF NOT EXISTS aggressive_sell_frequency UInt32 DEFAULT 0;
ALTER TABLE analytics.trade_flow_zone_daily
    ADD COLUMN IF NOT EXISTS passive_buy_frequency UInt32 DEFAULT 0;
ALTER TABLE analytics.trade_flow_zone_daily
    ADD COLUMN IF NOT EXISTS passive_sell_frequency UInt32 DEFAULT 0;
ALTER TABLE analytics.trade_flow_zone_daily
    ADD COLUMN IF NOT EXISTS zone_model LowCardinality(String) DEFAULT 'absolute_tier_v1';
ALTER TABLE analytics.trade_flow_zone_daily
    ADD COLUMN IF NOT EXISTS liquidity_band LowCardinality(String) DEFAULT 'UNCLASSIFIED';
ALTER TABLE analytics.trade_flow_zone_daily
    ADD COLUMN IF NOT EXISTS profile_date Nullable(Date);
