# ClickHouse Flow Validation — 2026-08-07

## Verdict

- **Broker flow:** usable for feature research after ReplacingMergeTree deduplication and availability rules are frozen.
- **Trade flow aggregates:** not ready for model training; only two dates and 299 symbols.
- **Net pressure raw:** not ready; symbol contamination and irregular coverage require cleanup.

## Tables

| Table | Rows | Date range | Distinct symbols | Status |
|---|---:|---|---:|---|
| `analytics.broker_flow_daily` | 1,576,745 | 2026-03-25 → 2026-08-06 | 919 | research-ready with caveats |
| `analytics.net_pressure_trade_raw` | 5,078,381 | 2026-07-06 → 2026-07-17 | 28,017 | blocked by symbol contamination |
| `analytics.trade_flow_daily` | 598 | 2026-06-19 → 2026-06-22 | 299 | insufficient history |
| `analytics.trade_flow_session_daily` | 1,794 | 2026-06-19 → 2026-06-22 | 299 | insufficient history |

Additional tier/zone tables exist, but inherit the short trade-flow history.

## Broker Flow

Latest coverage:

| Date | Rows | Symbols |
|---|---:|---:|
| 2026-08-06 | 22,135 | 861 |
| 2026-08-05 | 22,290 | 851 |
| 2026-08-04 | 21,792 | 854 |
| 2026-08-03 | 22,184 | 858 |
| 2026-07-31 | 21,924 | 851 |

All 22,135 rows on 2026-08-06 use valid IDX-like symbols. The table includes `run_id`, `ingested_at`, and `version` and uses `ReplacingMergeTree`.

Required query contract:

```sql
SELECT ...
FROM analytics.broker_flow_daily FINAL
WHERE trade_date <= asOfDate
```

or use `argMax(..., version)` explicitly. Raw row counts cannot be assumed deduplicated without this rule.

Time semantics:

- `trade_date`: economic session date;
- `ingested_at`: system availability proxy;
- `version`: revision ordering;
- `run_id`: ingestion lineage.

Before point-in-time training, freeze whether a row is available using `ingested_at <= decisionTs`, and preserve revisions rather than reading the latest version for old `asOf` timestamps.

## Net Pressure Raw

Observed coverage is irregular. On 2026-07-17:

```txt
rows: 949,250
all distinct symbols: 1,217
valid IDX-like symbols: 1,197
```

Across the table, distinct symbols are 28,017, which is impossible for IDX equities. Likely causes include protobuf/string parsing contamination or non-symbol payloads.

Blockers:

1. identify invalid symbol examples and parser source;
2. constrain persistence to reference-universe symbols;
3. deduplicate repeated websocket events if applicable;
4. validate `observed_at` ordering and timezone;
5. measure full-session completeness per date.

Do not use this table for model features yet.

## Trade Flow

`trade_flow_daily` and session/tier/zone projections contain useful derived fields such as aggressive/passive flow, big-player/retail direction, liquidity band, run ID, ingestion time, and version. However, two dates are insufficient for learning or walk-forward evaluation.

These tables may be used for UI/debug validation, not predictive model training.

## Next Actions

1. Implement broker-flow primitives using deduplicated version semantics.
2. Add a source availability ledger keyed by table/date/run/version.
3. Repair or quarantine invalid net-pressure symbols.
4. Extend trade-flow collection history before feature promotion.
5. Re-run this audit and record completeness by trading session.
