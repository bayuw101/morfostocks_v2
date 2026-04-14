CREATE EXTENSION IF NOT EXISTS timescaledb;

CREATE SCHEMA IF NOT EXISTS app;
CREATE SCHEMA IF NOT EXISTS market;

COMMENT ON SCHEMA app IS 'Application-facing relational data, auth-adjacent metadata, and reference entities.';
COMMENT ON SCHEMA market IS 'Time-series market data that still benefits from relational and Timescale primitives.';
