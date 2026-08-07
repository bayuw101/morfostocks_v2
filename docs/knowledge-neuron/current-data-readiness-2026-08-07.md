# Current Data Readiness Audit — 2026-08-07

This audit captures the current Morfostocks data readiness for the Knowledge Neuron Phase 0/1 planning.

## Summary

The database has enough raw data to start a **price/liquidity/sector feature MVP** and enough ownership data for slow context. It is not yet ready for leakage-safe predictive modeling because point-in-time publication/availability ledgers, universe snapshots, labels, and replay contracts are not implemented.

## Postgres Coverage

### Stock Reference

Query source: `app.stocks`.

| Metric | Count |
|---|---:|
| Total stocks | 1,006 |
| Active stocks | 1,001 |
| Valid symbol pattern | 1,005 |
| Active with sector | 902 |
| Active missing sector | 99 |

Notes:

- Sector coverage for active stocks is approximately `902 / 1001 = 90.11%`.
- One suspicious invalid symbol exists (`1` from prior audit).
- Missing-sector stocks must be excluded or explicitly mapped before sector-relative labels/scores are trusted.

### Daily OHLC

Query source: `market.daily_ohlc`.

| Metric | Value |
|---|---:|
| Min trading date | 2024-10-01 |
| Max trading date | 2026-08-06 |
| Rows | 370,052 |
| Symbols | 919 |

Recent sessions all have 919 symbols per day for the latest 10 trading dates checked.

Symbol history depth:

| Metric | Trading days |
|---|---:|
| p10 | 225 |
| p50 | 437 |
| p90 | 437 |
| min | 20 |
| max | 437 |

Implication:

- Enough history exists for 20-session swing labels for many symbols.
- Some symbols have short history and need eligibility/history-depth gating.

### Ownership

Query source: `market.ownership_uploads`.

| Metric | Value |
|---|---:|
| Min snapshot | 2026-02-27 |
| Max snapshot | 2026-07-31 |
| Uploads | 6 |

Implication:

- Ownership is usable as slow context only.
- Publication/availability timestamp policy is still missing and must be added before leakage-safe historical replay.

### Fundamental Tables

Available market tables:

```txt
market.fundamental_dividend_history
market.fundamental_ratio_series
market.fundamental_stats_current
market.fundamentals_current
```

Implication:

- Current fundamentals exist, but point-in-time publication/availability treatment is not yet validated.
- Do not use fundamentals in historical modeling until availability semantics are defined.

## Readiness by Layer

| Layer | Status | Notes |
|---|---|---|
| Raw stock reference | Partial | Good coverage, but missing sectors and invalid symbol remain. |
| Daily OHLC | Good for MVP | Enough history for price/liquidity primitives. Needs corporate-action policy. |
| Ownership | Good as context | Clean imported monthly chain, but publication/availability ledger missing. |
| Fundamentals | Unknown for PIT modeling | Tables exist; publication/availability and revisions need audit. |
| Broker/trade/net-pressure | Needs ClickHouse validation | Postgres does not expose these flow tables. |
| Sector rotation | Not built | Raw material exists; feature table does not. |
| Labels | Not built | Need next-open/next-session policy and corporate-action handling. |
| Point-in-time replay | Not built | Required before predictive modeling. |

## Immediate Phase 1 Actions

1. Create stock universe policy:
   - valid symbol rule;
   - active/listing status policy;
   - missing sector handling;
   - history-depth threshold;
   - liquidity threshold.

2. Build initial OHLC feature primitives:
   - return 1D/5D/20D;
   - volatility/ATR proxy;
   - traded value and liquidity;
   - volume ratio;
   - price trend primitives.

3. Build sector rotation MVP from OHLC + stock sectors:
   - equal-weighted eligible sector returns;
   - liquidity-weighted sector returns;
   - breadth;
   - volume expansion;
   - excluded/missing counts.

4. Validate ClickHouse flow schemas before adding broker/net-pressure features.

5. Define label generation policy:
   - recommended first label: `sector_excess_return_20d`;
   - entry: T+1 open if available, otherwise documented fallback;
   - exit: T+21 open or close depending data quality;
   - handle missing exits, suspensions, delistings, and corporate actions.

## Current Go/No-Go

| Workstream | Decision |
|---|---|
| Build OHLC/sector feature MVP | GO |
| Build ownership context features | GO, context only |
| Build graph projection | WAIT |
| Build AI explanation agent | WAIT |
| Train predictive model | WAIT until Phase 0/1 contracts and labels are frozen |

## Recommended Next Commit Scope

Implement the foundation in this order:

```txt
stock universe policy
→ OHLC feature primitives
→ sector rotation MVP
→ label policy draft
→ ClickHouse flow validation
```
