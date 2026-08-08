-- Blueprint only.
-- This file is a design draft for the initial Postgres + TimescaleDB schema.
-- It is intentionally not wired into automated migrations yet.

CREATE EXTENSION IF NOT EXISTS pgcrypto;
CREATE EXTENSION IF NOT EXISTS timescaledb;

CREATE SCHEMA IF NOT EXISTS app;
CREATE SCHEMA IF NOT EXISTS market;

CREATE TABLE IF NOT EXISTS app.stocks (
    symbol TEXT PRIMARY KEY,
    name TEXT,
    exchange TEXT NOT NULL DEFAULT 'IDX',
    sector TEXT,
    industry TEXT,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE app.stocks ADD COLUMN IF NOT EXISTS icon_url TEXT;
ALTER TABLE app.stocks ADD COLUMN IF NOT EXISTS corpaction_active BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE app.stocks ADD COLUMN IF NOT EXISTS corpaction_json JSONB NOT NULL DEFAULT '{}'::jsonb;
ALTER TABLE app.stocks ADD COLUMN IF NOT EXISTS notation_json JSONB NOT NULL DEFAULT '[]'::jsonb;
ALTER TABLE app.stocks ADD COLUMN IF NOT EXISTS country TEXT;
ALTER TABLE app.stocks ADD COLUMN IF NOT EXISTS sub_sector TEXT;
ALTER TABLE app.stocks ADD COLUMN IF NOT EXISTS status TEXT;
ALTER TABLE app.stocks ADD COLUMN IF NOT EXISTS type_company TEXT;
ALTER TABLE app.stocks ADD COLUMN IF NOT EXISTS listing_board TEXT;
ALTER TABLE app.stocks ADD COLUMN IF NOT EXISTS is_tradeable BOOLEAN NOT NULL DEFAULT TRUE;
ALTER TABLE app.stocks ADD COLUMN IF NOT EXISTS stockbit_company_id TEXT;
ALTER TABLE app.stocks ADD COLUMN IF NOT EXISTS indexes_json JSONB NOT NULL DEFAULT '[]'::jsonb;
ALTER TABLE app.stocks ADD COLUMN IF NOT EXISTS catalogs_json JSONB NOT NULL DEFAULT '[]'::jsonb;
ALTER TABLE app.stocks ADD COLUMN IF NOT EXISTS source TEXT NOT NULL DEFAULT 'stockbit';
ALTER TABLE app.stocks ADD COLUMN IF NOT EXISTS last_seen_at TIMESTAMPTZ;

CREATE TABLE IF NOT EXISTS market.security_reference_history (
    id BIGSERIAL PRIMARY KEY,
    symbol TEXT NOT NULL REFERENCES app.stocks(symbol) ON DELETE CASCADE,
    name TEXT,
    sector TEXT,
    industry TEXT,
    sub_sector TEXT,
    status TEXT,
    is_active BOOLEAN NOT NULL,
    is_tradeable BOOLEAN NOT NULL,
    source TEXT NOT NULL,
    available_at TIMESTAMPTZ NOT NULL,
    reference_hash TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE(symbol, reference_hash)
);
CREATE INDEX IF NOT EXISTS security_reference_history_symbol_available_idx ON market.security_reference_history(symbol,available_at DESC);

CREATE TABLE IF NOT EXISTS market.corporate_actions (
    event_key TEXT PRIMARY KEY,
    stock_symbol TEXT NOT NULL REFERENCES app.stocks(symbol) ON DELETE CASCADE,
    action_type TEXT NOT NULL,
    source_event_id TEXT,
    is_active BOOLEAN NOT NULL DEFAULT FALSE,
    announcement_date DATE,
    cum_date DATE,
    ex_date DATE,
    recording_date DATE,
    payment_date DATE,
    effective_date DATE,
    cash_value NUMERIC(24,8),
    currency TEXT,
    ratio_old NUMERIC(24,8),
    ratio_new NUMERIC(24,8),
    adjustment_factor NUMERIC(24,12),
    subscription_price NUMERIC(24,8),
    published_at TIMESTAMPTZ,
    source_updated_at TIMESTAMPTZ,
    available_at TIMESTAMPTZ NOT NULL,
    source TEXT NOT NULL DEFAULT 'stockbit',
    source_revision TEXT,
    raw_payload JSONB NOT NULL DEFAULT '{}'::jsonb,
    ingested_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE market.corporate_actions ADD COLUMN IF NOT EXISTS ratio_old NUMERIC(24,8);
ALTER TABLE market.corporate_actions ADD COLUMN IF NOT EXISTS ratio_new NUMERIC(24,8);
ALTER TABLE market.corporate_actions ADD COLUMN IF NOT EXISTS adjustment_factor NUMERIC(24,12);
ALTER TABLE market.corporate_actions ADD COLUMN IF NOT EXISTS subscription_price NUMERIC(24,8);

CREATE INDEX IF NOT EXISTS corporate_actions_symbol_ex_date_idx
    ON market.corporate_actions (stock_symbol, ex_date DESC);

CREATE INDEX IF NOT EXISTS corporate_actions_available_at_idx
    ON market.corporate_actions (available_at DESC);

CREATE TABLE IF NOT EXISTS market.corporate_action_collection_runs (
    run_id UUID PRIMARY KEY,
    status TEXT NOT NULL,
    requested_count INTEGER NOT NULL DEFAULT 0,
    processed_count INTEGER NOT NULL DEFAULT 0,
    imported_event_count INTEGER NOT NULL DEFAULT 0,
    failed_symbols JSONB NOT NULL DEFAULT '[]'::jsonb,
    started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    completed_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS corporate_action_collection_runs_started_at_idx
    ON market.corporate_action_collection_runs (started_at DESC);

CREATE TABLE IF NOT EXISTS app.brokers (
    code TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    permission TEXT,
    broker_group TEXT,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE app.brokers ADD COLUMN IF NOT EXISTS investor_type TEXT;
ALTER TABLE app.brokers ADD COLUMN IF NOT EXISTS top_rank INTEGER;
ALTER TABLE app.brokers ADD COLUMN IF NOT EXISTS source TEXT NOT NULL DEFAULT 'stockbit';
ALTER TABLE app.brokers ADD COLUMN IF NOT EXISTS last_seen_at TIMESTAMPTZ;

CREATE TABLE IF NOT EXISTS market.daily_ohlc (
    stock_symbol TEXT NOT NULL REFERENCES app.stocks(symbol) ON DELETE CASCADE,
    trading_date DATE NOT NULL,
    frequency INTEGER NOT NULL DEFAULT 1,
    open NUMERIC(18,4) NOT NULL,
    high NUMERIC(18,4) NOT NULL,
    low NUMERIC(18,4) NOT NULL,
    close NUMERIC(18,4) NOT NULL,
    volume BIGINT NOT NULL,
    value BIGINT NOT NULL,
    foreign_buy BIGINT NOT NULL DEFAULT 0,
    foreign_sell BIGINT NOT NULL DEFAULT 0,
    net_foreign BIGINT NOT NULL DEFAULT 0,
    source TEXT NOT NULL DEFAULT 'stockbit',
    ingested_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (stock_symbol, trading_date, frequency)
);

DO $$
BEGIN
    IF EXISTS (
        SELECT 1
        FROM information_schema.columns
        WHERE table_schema = 'market'
          AND table_name = 'daily_ohlc'
          AND column_name = 'frequency'
          AND data_type = 'smallint'
    ) THEN
        ALTER TABLE market.daily_ohlc
            ALTER COLUMN frequency TYPE INTEGER;
    END IF;
END $$;

SELECT create_hypertable('market.daily_ohlc', 'trading_date', if_not_exists => TRUE);

CREATE INDEX IF NOT EXISTS daily_ohlc_date_idx
    ON market.daily_ohlc (trading_date DESC);

CREATE INDEX IF NOT EXISTS daily_ohlc_symbol_date_idx
    ON market.daily_ohlc (stock_symbol, trading_date DESC);

DROP TABLE IF EXISTS market.fundamental_snapshots;

CREATE TABLE IF NOT EXISTS market.fundamentals_current (
    id BIGSERIAL PRIMARY KEY,
    stock_symbol TEXT NOT NULL UNIQUE REFERENCES app.stocks(symbol) ON DELETE CASCADE,
    payload JSONB NOT NULL,
    source TEXT NOT NULL DEFAULT 'stockbit',
    snapshot_date DATE,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS fundamentals_current_payload_gin_idx
    ON market.fundamentals_current USING GIN (payload);

CREATE TABLE IF NOT EXISTS market.fundamental_ratio_series (
    stock_symbol TEXT NOT NULL REFERENCES app.stocks(symbol) ON DELETE CASCADE,
    snapshot_date DATE NOT NULL,
    ratio_group_name TEXT NOT NULL,
    ratio_group_type TEXT,
    item_name TEXT NOT NULL,
    fiscal_year INTEGER NOT NULL,
    fiscal_period TEXT NOT NULL,
    value_kind TEXT NOT NULL,
    value_text TEXT,
    value_numeric NUMERIC(30,8),
    value_unit TEXT,
    is_new_update BOOLEAN NOT NULL DEFAULT FALSE,
    most_recent_quarter TEXT,
    most_recent_quarter_date TEXT,
    metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
    source TEXT NOT NULL DEFAULT 'stockbit',
    ingested_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (
        stock_symbol,
        snapshot_date,
        ratio_group_name,
        item_name,
        fiscal_year,
        fiscal_period,
        value_kind
    )
);

CREATE INDEX IF NOT EXISTS fundamental_ratio_series_symbol_date_idx
    ON market.fundamental_ratio_series (stock_symbol, snapshot_date DESC);

CREATE INDEX IF NOT EXISTS fundamental_ratio_series_group_item_idx
    ON market.fundamental_ratio_series (ratio_group_name, item_name, stock_symbol, snapshot_date DESC);

CREATE TABLE IF NOT EXISTS market.fundamental_stats_current (
    id BIGSERIAL PRIMARY KEY,
    stock_symbol TEXT NOT NULL UNIQUE REFERENCES app.stocks(symbol) ON DELETE CASCADE,
    snapshot_date DATE NOT NULL,
    stats_json JSONB NOT NULL DEFAULT '{}'::jsonb,
    dividend_group_json JSONB NOT NULL DEFAULT '{}'::jsonb,
    financial_report_currency_json JSONB NOT NULL DEFAULT '[]'::jsonb,
    source TEXT NOT NULL DEFAULT 'stockbit',
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS fundamental_stats_current_payload_gin_idx
    ON market.fundamental_stats_current USING GIN (stats_json);

CREATE TABLE IF NOT EXISTS market.fundamental_dividend_history (
    stock_symbol TEXT NOT NULL REFERENCES app.stocks(symbol) ON DELETE CASCADE,
    snapshot_date DATE NOT NULL,
    dividend_year INTEGER NOT NULL,
    dividend_event_key TEXT NOT NULL,
    dividend_text TEXT,
    dividend_numeric NUMERIC(30,8),
    ex_date_text TEXT,
    payment_date_text TEXT,
    source TEXT NOT NULL DEFAULT 'stockbit',
    ingested_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (stock_symbol, snapshot_date, dividend_year, dividend_event_key)
);

ALTER TABLE market.fundamental_dividend_history
    ADD COLUMN IF NOT EXISTS dividend_event_key TEXT;

UPDATE market.fundamental_dividend_history
SET dividend_event_key = CONCAT_WS(
    '|',
    dividend_year::text,
    COALESCE(NULLIF(TRIM(ex_date_text), ''), '-'),
    COALESCE(NULLIF(TRIM(payment_date_text), ''), '-'),
    COALESCE(NULLIF(TRIM(dividend_text), ''), '-')
)
WHERE dividend_event_key IS NULL
   OR TRIM(dividend_event_key) = '';

ALTER TABLE market.fundamental_dividend_history
    ALTER COLUMN dividend_event_key SET NOT NULL;

DO $$
DECLARE
    current_pk_columns TEXT[];
BEGIN
    SELECT ARRAY_AGG(attribute.attname ORDER BY key_column.ordinality)
    INTO current_pk_columns
    FROM pg_constraint AS constraint_row
    JOIN UNNEST(constraint_row.conkey) WITH ORDINALITY AS key_column(attnum, ordinality)
      ON TRUE
    JOIN pg_attribute AS attribute
      ON attribute.attrelid = constraint_row.conrelid
     AND attribute.attnum = key_column.attnum
    WHERE constraint_row.conrelid = 'market.fundamental_dividend_history'::regclass
      AND constraint_row.contype = 'p';

    IF current_pk_columns IS DISTINCT FROM ARRAY[
        'stock_symbol',
        'snapshot_date',
        'dividend_year',
        'dividend_event_key'
    ] THEN
        ALTER TABLE market.fundamental_dividend_history
            DROP CONSTRAINT IF EXISTS fundamental_dividend_history_pkey;

        ALTER TABLE market.fundamental_dividend_history
            ADD CONSTRAINT fundamental_dividend_history_pkey PRIMARY KEY (
                stock_symbol,
                snapshot_date,
                dividend_year,
                dividend_event_key
            );
    END IF;
END $$;

CREATE INDEX IF NOT EXISTS fundamental_dividend_history_symbol_date_idx
    ON market.fundamental_dividend_history (stock_symbol, snapshot_date DESC, dividend_year DESC);

CREATE TABLE IF NOT EXISTS market.universe_snapshots (
    snapshot_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    decision_date DATE NOT NULL,
    decision_ts TIMESTAMPTZ NOT NULL,
    universe_policy_version TEXT NOT NULL,
    summary JSONB NOT NULL,
    snapshot_checksum TEXT NOT NULL UNIQUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS market.eligibility_decisions (
    snapshot_id UUID NOT NULL REFERENCES market.universe_snapshots(snapshot_id) ON DELETE CASCADE,
    stock_symbol TEXT NOT NULL REFERENCES app.stocks(symbol) ON DELETE CASCADE,
    eligible BOOLEAN NOT NULL,
    exclusion_reasons JSONB NOT NULL DEFAULT '[]'::jsonb,
    sector TEXT,
    price_history_days INTEGER NOT NULL DEFAULT 0,
    median_daily_value NUMERIC(24,4),
    median_daily_frequency NUMERIC(24,4),
    latest_trading_date DATE,
    quality_flags JSONB NOT NULL DEFAULT '[]'::jsonb,
    PRIMARY KEY (snapshot_id, stock_symbol)
);

CREATE TABLE IF NOT EXISTS market.neuron_observations (
    observation_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    snapshot_id UUID NOT NULL REFERENCES market.universe_snapshots(snapshot_id) ON DELETE CASCADE,
    stock_symbol TEXT NOT NULL REFERENCES app.stocks(symbol) ON DELETE CASCADE,
    feature_set_version TEXT NOT NULL,
    source_max_available_at TIMESTAMPTZ,
    features JSONB NOT NULL,
    missing_mask JSONB NOT NULL DEFAULT '{}'::jsonb,
    quality_flags JSONB NOT NULL DEFAULT '[]'::jsonb,
    lineage JSONB NOT NULL DEFAULT '[]'::jsonb,
    observation_checksum TEXT NOT NULL UNIQUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (snapshot_id, stock_symbol, feature_set_version)
);

CREATE TABLE IF NOT EXISTS market.neuron_labels (
    observation_id UUID NOT NULL REFERENCES market.neuron_observations(observation_id) ON DELETE CASCADE,
    label_set_version TEXT NOT NULL,
    outcome_available_at DATE NOT NULL,
    labels JSONB NOT NULL,
    adjustment_event_keys JSONB NOT NULL DEFAULT '[]'::jsonb,
    label_checksum TEXT NOT NULL UNIQUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (observation_id, label_set_version)
);

CREATE INDEX IF NOT EXISTS universe_snapshots_decision_date_idx ON market.universe_snapshots(decision_date DESC);
CREATE INDEX IF NOT EXISTS neuron_observations_symbol_idx ON market.neuron_observations(stock_symbol, created_at DESC);
CREATE INDEX IF NOT EXISTS neuron_labels_outcome_available_idx ON market.neuron_labels(outcome_available_at DESC);

CREATE TABLE IF NOT EXISTS market.model_experiments (
    experiment_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    experiment_name TEXT NOT NULL,
    status TEXT NOT NULL,
    dataset_version TEXT NOT NULL,
    feature_set_version TEXT NOT NULL,
    label_set_version TEXT NOT NULL,
    universe_policy_version TEXT NOT NULL,
    cost_model_version TEXT,
    split_version TEXT NOT NULL,
    model_version TEXT NOT NULL,
    code_commit TEXT,
    model_config JSONB NOT NULL DEFAULT '{}'::jsonb,
    metrics JSONB NOT NULL DEFAULT '{}'::jsonb,
    artifact_refs JSONB NOT NULL DEFAULT '[]'::jsonb,
    conclusion TEXT,
    failure_notes TEXT,
    experiment_checksum TEXT NOT NULL UNIQUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS market.model_predictions (
    prediction_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    observation_id UUID NOT NULL REFERENCES market.neuron_observations(observation_id) ON DELETE CASCADE,
    predicted_at TIMESTAMPTZ NOT NULL,
    model_version TEXT NOT NULL,
    feature_set_version TEXT NOT NULL,
    universe_policy_version TEXT NOT NULL,
    raw_predictions JSONB NOT NULL,
    utility NUMERIC(18,8),
    rank INTEGER,
    display_score NUMERIC(10,4),
    prediction_checksum TEXT NOT NULL UNIQUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE(observation_id, model_version)
);

CREATE INDEX IF NOT EXISTS model_predictions_model_rank_idx ON market.model_predictions(model_version, rank);

CREATE TABLE IF NOT EXISTS market.model_registry (
    model_version TEXT PRIMARY KEY,
    experiment_id UUID NOT NULL REFERENCES market.model_experiments(experiment_id),
    promotion_status TEXT NOT NULL DEFAULT 'rejected',
    artifact_ref TEXT,
    metrics JSONB NOT NULL DEFAULT '{}'::jsonb,
    promoted_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS model_experiments_created_at_idx ON market.model_experiments(created_at DESC);

CREATE TABLE IF NOT EXISTS market.ownership_current (
    snapshot_date DATE NOT NULL,
    stock_symbol TEXT NOT NULL REFERENCES app.stocks(symbol) ON DELETE CASCADE,
    issuer_name TEXT NOT NULL,
    investor_name TEXT NOT NULL,
    investor_type TEXT NOT NULL DEFAULT 'UNKNOWN',
    local_foreign_code TEXT NOT NULL DEFAULT 'U',
    nationality TEXT NOT NULL DEFAULT '',
    domicile TEXT NOT NULL DEFAULT '',
    holdings_scripless BIGINT NOT NULL DEFAULT 0,
    holdings_scrip BIGINT NOT NULL DEFAULT 0,
    total_holding_shares BIGINT NOT NULL DEFAULT 0,
    percentage NUMERIC(12,6) NOT NULL DEFAULT 0,
    source_file_name TEXT NOT NULL,
    source_file_checksum TEXT NOT NULL,
    source TEXT NOT NULL DEFAULT 'manual_upload',
    ingested_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (stock_symbol, investor_name)
);

CREATE INDEX IF NOT EXISTS ownership_current_snapshot_date_idx
    ON market.ownership_current (snapshot_date DESC);

CREATE INDEX IF NOT EXISTS ownership_current_investor_name_idx
    ON market.ownership_current (investor_name);

CREATE TABLE IF NOT EXISTS market.ownership_changes (
    id BIGSERIAL PRIMARY KEY,
    snapshot_date DATE NOT NULL,
    stock_symbol TEXT NOT NULL REFERENCES app.stocks(symbol) ON DELETE CASCADE,
    issuer_name TEXT NOT NULL,
    investor_name TEXT NOT NULL,
    investor_type TEXT NOT NULL DEFAULT 'UNKNOWN',
    local_foreign_code TEXT NOT NULL DEFAULT 'U',
    nationality TEXT NOT NULL DEFAULT '',
    domicile TEXT NOT NULL DEFAULT '',
    change_type TEXT NOT NULL,
    previous_holdings_scripless BIGINT NOT NULL DEFAULT 0,
    new_holdings_scripless BIGINT NOT NULL DEFAULT 0,
    change_holdings_scripless BIGINT NOT NULL DEFAULT 0,
    previous_holdings_scrip BIGINT NOT NULL DEFAULT 0,
    new_holdings_scrip BIGINT NOT NULL DEFAULT 0,
    change_holdings_scrip BIGINT NOT NULL DEFAULT 0,
    previous_total_holding_shares BIGINT NOT NULL DEFAULT 0,
    new_total_holding_shares BIGINT NOT NULL DEFAULT 0,
    change_total_holding_shares BIGINT NOT NULL DEFAULT 0,
    previous_percentage NUMERIC(12,6) NOT NULL DEFAULT 0,
    new_percentage NUMERIC(12,6) NOT NULL DEFAULT 0,
    change_percentage NUMERIC(12,6) NOT NULL DEFAULT 0,
    source_file_name TEXT NOT NULL,
    source_file_checksum TEXT NOT NULL,
    source TEXT NOT NULL DEFAULT 'manual_upload',
    ingested_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT ownership_changes_snapshot_holder_unique
        UNIQUE (snapshot_date, stock_symbol, investor_name)
);

CREATE INDEX IF NOT EXISTS ownership_changes_snapshot_date_idx
    ON market.ownership_changes (snapshot_date DESC);

CREATE INDEX IF NOT EXISTS ownership_changes_symbol_date_idx
    ON market.ownership_changes (stock_symbol, snapshot_date DESC);

CREATE INDEX IF NOT EXISTS ownership_changes_change_type_idx
    ON market.ownership_changes (change_type, snapshot_date DESC);

CREATE TABLE IF NOT EXISTS market.ownership_uploads (
    id BIGSERIAL PRIMARY KEY,
    snapshot_date DATE NOT NULL,
    previous_snapshot_date DATE,
    source_file_name TEXT NOT NULL,
    source_file_checksum TEXT NOT NULL UNIQUE,
    upload_mode TEXT NOT NULL,
    parsed_count INTEGER NOT NULL DEFAULT 0,
    current_count INTEGER NOT NULL DEFAULT 0,
    change_count INTEGER NOT NULL DEFAULT 0,
    added_count INTEGER NOT NULL DEFAULT 0,
    removed_count INTEGER NOT NULL DEFAULT 0,
    increase_count INTEGER NOT NULL DEFAULT 0,
    decrease_count INTEGER NOT NULL DEFAULT 0,
    source TEXT NOT NULL DEFAULT 'manual_upload',
    uploaded_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS ownership_uploads_snapshot_date_idx
    ON market.ownership_uploads (snapshot_date DESC, uploaded_at DESC);

CREATE INDEX IF NOT EXISTS ownership_uploads_uploaded_at_idx
    ON market.ownership_uploads (uploaded_at DESC);

-- Keep keystats latest-only per stock.
-- Stockbit key stats mixes report-driven values with market-driven fields such as valuation stats,
-- so retaining daily history here tends to create storage growth with low analytical value.
DELETE FROM market.fundamental_ratio_series ratio_row
WHERE ratio_row.snapshot_date < (
    SELECT MAX(latest_row.snapshot_date)
    FROM market.fundamental_ratio_series latest_row
    WHERE latest_row.stock_symbol = ratio_row.stock_symbol
);

DELETE FROM market.fundamental_dividend_history dividend_row
WHERE dividend_row.snapshot_date < (
    SELECT MAX(latest_row.snapshot_date)
    FROM market.fundamental_dividend_history latest_row
    WHERE latest_row.stock_symbol = dividend_row.stock_symbol
);

DROP TABLE IF EXISTS app.stock_liners CASCADE;
DROP TABLE IF EXISTS market.stock_liquidity_profiles CASCADE;
DROP SCHEMA IF EXISTS ops CASCADE;
DROP SCHEMA IF EXISTS compat CASCADE;
