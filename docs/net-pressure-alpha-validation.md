# Net Pressure V4 Alpha Validation & Backtesting Framework

## Purpose

Validate whether Net Pressure V4 signals and opportunity rankings have forward alpha using the data that currently exists in this repository, without leaking future information or overstating executable returns.

This is a research/backtest specification, not a trading recommendation. A signal is considered useful only if it beats simple baselines out-of-sample after deduplication, liquidity filters, slippage, fees, and walk-forward calibration.

## Inspected Repository Contracts

### Live Net Pressure inputs

Code paths:

- `src/features/net-pressure/components/net-pressure-intelligence.ts`
- `src/features/net-pressure/components/net-pressure-helpers.ts`
- `src/features/net-pressure/components/net-pressure-types.ts`
- `src/features/net-pressure/components/use-net-pressure-engine-v2.ts`
- `src/app/api/analysis/net-pressure/ingest/route.ts`
- `src/features/data-platform/repositories/net-pressure-read-repository.ts`
- `src/features/data-platform/repositories/net-pressure-write-repository.ts`

Important runtime facts:

- V4 UI consumes `deriveNetPressureIntelligence`, combining:
  - market regime from `stats1m`, `stats5m`, `stats15m`, `statsSession`
  - opportunities from multi-window `RankingStats`
  - signal overlay from `deriveNetPressureSignals`
- Signal keys currently emitted:
  - `MORNING_CONTINUATION`
  - `EARLY_IGNITION`
  - `MULTI_WINDOW_CONTINUATION`
  - `STEALTH_ACCUMULATION`
  - `DISTRIBUTION_WARNING`
  - `ABSORPTION`
- Opportunity fields available for research:
  - `symbol`, `score`, `bias`, `confidence`, `agreement`, `lastPrice`, `changePct`, `netValue`, `whaleNetValue`, `signal`, `windows`
- `RankingStats` includes buy/sell lot/value, buy pressure, last price, top buy/sell price, current-price buy/sell lots, and inferred whale/retail flow.

### Available storage

ClickHouse blueprint:

- `analytics.net_pressure_trade_raw`
  - `trade_date Date`
  - `observed_at DateTime('UTC')`
  - `stock_symbol`
  - `price`
  - `lot`
  - `action Enum8('BUY','SELL')`
  - `source`
  - `session_id UUID`
  - `ingested_at DateTime('UTC')`
  - engine: `MergeTree`, TTL `observed_at + 14 DAY DELETE`
  - order key: `(trade_date, observed_at, stock_symbol, action, price, lot, session_id)`

Postgres blueprint:

- `market.daily_ohlc`
  - `stock_symbol`, `trading_date`, `frequency`, `open`, `high`, `low`, `close`, `volume`, `value`, `foreign_buy`, `foreign_sell`, `net_foreign`
  - primary key: `(stock_symbol, trading_date, frequency)`

Related ClickHouse daily facts:

- `analytics.trade_flow_daily`
- `analytics.trade_flow_session_daily`
- `analytics.trade_flow_tier_daily`
- `analytics.trade_flow_zone_daily`
- broker/zone/tier variants

### Current data limitations

- `net_pressure_trade_raw` is a hot log with a 14-day TTL. It is suitable for intraday replay/research only while data remains available.
- The raw log is append-only and currently has no durable server-side trade event id.
- Browser websocket reconnects/retries can create duplicate rows.
- The raw log has no broker-level detail.
- Daily OHLC can provide next-day and multi-day labels, but not same-day minute-level high/low after the signal unless derived from raw intraday trades before TTL expires.

## Research Dataset

Build a research table/view named conceptually `net_pressure_research_events` from replayed raw trades. Do not use live React state as the source of truth for research; reproduce the feature calculations deterministically from persisted raw rows.

Minimum event schema:

| Column | Description |
| --- | --- |
| `event_id` | Stable hash of `trade_date, symbol, event_ts, signal_key, bias, horizon, feature_version` |
| `trade_date` | Jakarta trading date |
| `event_ts` | Decision timestamp; all features must be computed with rows `observed_at <= event_ts` only |
| `symbol` | Stock symbol |
| `signal_key` | One of the V4 signal keys, or `OPPORTUNITY_ONLY` |
| `bias` | `BULLISH`, `BEARISH`, or `NEUTRAL` |
| `score` | Opportunity/signal score at event time |
| `confidence` | `LOW`, `MEDIUM`, `HIGH` |
| `agreement` | Count of aligned windows |
| `regime_key` | Market regime key at event time |
| `regime_score` | Market regime score |
| `entry_ref_price` | Last traded price available at or before event timestamp |
| `entry_exec_price` | Price after applying spread/slippage model |
| `feature_json` | Immutable feature snapshot for audit/debug |
| `feature_version` | Version string for Net Pressure V4 feature logic |
| `label_version` | Version string for label logic |

## Event Generation

### Replay cadence

Use fixed decision times instead of every trade tick to reduce dependence between samples:

- Primary cadence: every 1 minute from regular market open to 15 minutes before close.
- Optional high-frequency study: every 30 seconds, reported separately.
- Exclude opening auction/noisy first interval unless explicitly studying opening behavior.

At each decision time:

1. Pull all deduped raw trades with `observed_at <= decision_ts` and `trade_date = current Jakarta date`.
2. Compute the same windows V4 uses: 1m, 5m, 15m, session.
3. Derive V4 signals and opportunities.
4. Keep only actionable events:
   - `bias != NEUTRAL`
   - `score >= candidate threshold`
   - `lastPrice > 0`
   - symbol passes liquidity filter.

### Liquidity filter

Before any label evaluation, require enough liquidity to make the result executable:

- `market.daily_ohlc.value` 20-day median >= configurable floor, default IDR 1B/day.
- Current session traded value until `event_ts` >= IDR 100M for intraday entries.
- Exclude symbols with fewer than 20 prior daily OHLC observations.
- Optional stricter strata: evaluate separately for `ULTRA`, `LIQUID`, `MID`, `THIN`, `ILLIQUID` if liquidity band is available.

## Event Deduplication

Duplicate prevention is mandatory at two layers.

### Raw trade deduplication

> **Superseded design:** do not deduplicate the current second-precision history with a hash of `second + symbol + side + price + lot + source`.

Empirical inspection documented in `docs/net-pressure-v4-plan-review-response.md` found 21.7%–39.4% collisions under that key, including 35.3% on a day with only one collector session. Identical valid executions commonly occur within the same second, so treating key collisions as duplicates would delete substantial legitimate flow.

For existing second-precision history:

- retain all intra-session rows unless an exact retry/replay mechanism can be proven;
- analyze possible overlap across different collector sessions separately;
- report **collision rate**, not duplicate rate;
- mark duplicate identity as unresolved rather than fabricating certainty.

For newly collected data, preserve in priority order:

```text
upstream event/trade identifier, if semantics are verified
→ upstream/channel sequence, if semantics are verified
→ connection ID + local sequence for deterministic collector ordering
→ millisecond source/receipt timestamps and raw payload metadata
```

Cross-collector reconciliation remains probabilistic when no upstream identity exists. It must report exact, fuzzy, ambiguous, and unmatched rates separately. Raw-data quality thresholds will be calibrated only after millisecond timestamps and identity metadata are available; the former unmeasured 10%/25% duplicate gates are withdrawn.

Orderbook and sampled queue feature families are optional experiments defined in `docs/net-pressure-liquidity-intelligence-plan.md`. They must be evaluated incrementally as `T`, `T+B`, and `T+B+Q`; queue snapshots may be features only when captured by a predeclared sampling rule and available at or before the event timestamp.

### Signal/event deduplication

For each `trade_date + symbol + bias + signal_family`, allow at most one active event per cooldown window.

Recommended families:

- bullish momentum: `MORNING_CONTINUATION`, `EARLY_IGNITION`, `MULTI_WINDOW_CONTINUATION`, `ABSORPTION`
- bullish accumulation: `STEALTH_ACCUMULATION`
- bearish warning: `DISTRIBUTION_WARNING`
- opportunity-only bullish/bearish

Cooldowns:

- Intraday horizons <= 60m: 15-minute cooldown.
- Daily horizons: one event per symbol per day per family.
- Primary timing analysis keeps the earliest qualifying event within the cooldown because that choice is knowable at decision time and avoids hindsight selection. Highest score within the cooldown may be retained as a separately labeled diagnostic, never as the primary event.

## Labels

Use multiple labels. A signal is robust only if its effect is directionally consistent across nearby horizons.

### Intraday labels from raw Net Pressure trades

Available only while raw TTL data exists.

For an event at `t0` and symbol `S`:

- `entry_price`: last trade price at or before `t0`.
- Forward windows: 5m, 15m, 30m, 60m, and end-of-day.
- Use deduped trades for `S` where `t0 < observed_at <= horizon_end`.

Bullish labels:

- `ret_fwd_h = (exit_price_h / entry_price) - 1`
- `mfe_h = (max_price_h / entry_price) - 1`
- `mae_h = (min_price_h / entry_price) - 1`
- `hit_up_h = mfe_h >= target_threshold`
- `hit_down_h = mae_h <= -stop_threshold`
- `time_to_mfe_h`, `time_to_mae_h`

Bearish labels invert sign:

- `ret_fwd_h = (entry_price / exit_price_h) - 1`
- `mfe_h = (entry_price / min_price_h) - 1`
- `mae_h = (entry_price / max_price_h) - 1`

Primary intraday decision metric for the first bullish validation cycle:

- mean `net_ret_30m_after_costs` for pre-registered bullish events versus a matched normalized-flow baseline.

Primary bearish/risk-warning metric:

- difference in mean 30-minute forward long return between distribution-warning events and matched symbol/time/liquidity controls. More negative subsequent returns indicate useful risk discrimination.

Diagnostics, not primary promotion metrics:

- `mfe_30m`
- `mae_30m`
- avoided drawdown versus hold
- false-exit cost
- warning lead time

### Daily labels from `market.daily_ohlc`

Use for horizons beyond raw TTL and to test whether intraday pressure carries to later sessions.

For bullish events:

- `next_open_ret = next_open / entry_price - 1`
- `next_close_ret = next_close / entry_price - 1`
- `ret_1d_close = close(D+1) / entry_price - 1`
- `ret_3d_close = close(D+3) / entry_price - 1`
- `ret_5d_close = close(D+5) / entry_price - 1`
- `mfe_5d = max(high D..D+5) / entry_price - 1`
- `mae_5d = min(low D..D+5) / entry_price - 1`

For bearish events, invert return/MFE/MAE symmetrically.

Primary swing label:

- `net_ret_1d_close_after_costs`
- Secondary: `net_ret_3d_close_after_costs`, `mfe_5d`, `mae_5d`

### Classification labels

For calibration and ranking metrics:

- `win_after_costs_h = net_ret_h > 0`
- `hit_1pct_before_minus_1pct_h`
- `top_decile_forward_return_by_day_h`
- `outperform_equal_weight_market_h = symbol_ret_h - universe_equal_weight_ret_h`

## MFE/MAE Rules

MFE/MAE must be computed after entry timestamp only. Never include prices before the event.

For intraday:

- MFE high/low source: deduped raw trades after `event_ts`.
- If no trade exists after event in a horizon, label is null, not zero.

For daily:

- If event occurs on day D, daily MFE/MAE can include day D high/low only if using intraday data to prove those high/low values occurred after `event_ts`.
- Otherwise, for leakage safety, daily MFE/MAE starts from D+1.
- Primary daily evaluation should use close-to-close labels that do not require knowing intraday order of D high/low.

## Leakage Controls

Hard rules:

1. Feature cutoff: all Net Pressure features must use only rows with `observed_at <= event_ts`.
2. Daily references: previous close/daily setup may use only dates `< trade_date` unless the field is explicitly intraday-to-date and computed from raw trades up to `event_ts`.
3. Calibration: thresholds and model parameters are fit only on training windows and frozen for the following test window.
4. Survivorship: universe must come from stocks known before or on `trade_date`, not from a future active list.
5. Duplicate raw logs from overlapping sessions must be deduped before feature and label generation.
6. End-of-day labels must not use full-day summary as a feature at an earlier timestamp.
7. Do not rank events by realized return when deduplicating; choose by timestamp/score only.
8. If using `market.daily_ohlc.frequency`, ensure it was known for that trading date only after close; for intraday decisions use prior-day rolling median frequency/value.

Data quarantine rules:

- Missing prior close: exclude from changePct-dependent signal analysis, but may keep for pure flow ablations.
- Clock anomalies (`observed_at` outside market hours, timezone mismatch): exclude from primary.
- Incomplete day raw coverage: exclude from intraday tests unless coverage is proven for the relevant window.

## Transaction Costs and Execution

Report gross and net results. Primary result must be net.

Default IDX-like cost model:

- Long buy fee: 0.15%
- Long sell fee: 0.25%
- Round-trip base cost: 0.40%
- Additional slippage:
  - `ULTRA/LIQUID`: 0.05% per side
  - `MID`: 0.10% per side
  - `THIN`: 0.20% per side
  - `ILLIQUID`: 0.35% per side or excluded from primary

Entry execution:

- Primary: enter at next observed trade after `event_ts`, adjusted against the trade direction by slippage.
- Conservative sensitivity: enter at worse of next trade and `entry_ref_price * (1 + side_slippage)` for long; inverse for short.
- If next trade is more than 5 minutes after event, mark event non-executable for intraday horizons.

Exit execution:

- Fixed horizon: exit at last trade at or before horizon, adjusted by exit slippage.
- Daily close: use daily close adjusted by sell/buy fee and slippage.
- Stop/target simulation must respect event-time ordering using intraday data; if only daily OHLC is available, do not infer whether stop or target happened first.

Capacity guardrails:

- Per-event notional should not exceed 2% of median daily value or 10% of observed value in the forward horizon.
- Report alpha both equal-weighted and liquidity-weighted.

## Baselines

Every V4 result must be compared against baselines computed on the same dates, universe, timestamps, liquidity filters, horizons, and cost model.

Required baselines:

1. **Random same-time same-liquidity**: randomly choose symbols from the eligible universe at each event timestamp.
2. **Random same-symbol same-day**: same symbol with random eligible timestamp on the same day.
3. **Momentum baseline**: buy symbols with positive 1m/5m raw return, sell negative return.
4. **Buy-pressure baseline**: rank by simple buy pressure only.
5. **Net-value baseline**: rank by `netValue / totalValue` only.
6. **Volume spike baseline**: rank by current interval value versus prior-day median daily value.
7. **Previous close/gap baseline**: rank by change from prior close or morning gap without Net Pressure features.
8. **Market regime baseline**: trade all eligible symbols in regime direction, no symbol-specific V4 score.
9. **No-trade baseline**: zero return, for net-profit sanity.

Optional ablations:

- V4 without whale/retail features.
- V4 without signal overlay.
- V4 signal-only without opportunity score.
- Bullish signals only vs bearish warnings only.

## Walk-Forward Evaluation

Use time-ordered splits only.

Recommended if enough history exists:

- Train/calibrate: 60 trading days
- Validation: 20 trading days
- Test: next 20 trading days
- Roll forward by 20 trading days

For current hot-log-only data, use a smaller but clearly marked pilot protocol:

- Minimum pilot: 10 complete trading days raw data.
- Calibration: first 5 days.
- Test: next 5 days.
- Treat as smoke evidence only, not production validation.

Never shuffle events across time for primary metrics. Bootstrap confidence intervals may resample at the day level, not individual event level.

## Calibration

Calibrate only simple monotonic thresholds first. Avoid training a complex model until the feature/label pipeline is stable.

Pilot calibration uses a small pre-registered set of monotonic thresholds or binary gates, not fitted continuous feature weights. Candidate gate parameters:

- minimum pooled flow surprise
- minimum large-flow participation
- minimum duration-normalized persistence
- minimum data quality
- lifecycle exclusions
- liquidity floor

Later walk-forward calibration may consider opportunity score, confidence, agreement, regime filters, cooldown, and target/stop thresholds only after sufficient history exists. The primary test fold must not be used to choose among these alternatives.

Calibration objective examples:

- maximize validation information ratio after costs
- maximize average daily net return subject to max drawdown constraint
- maximize precision@K for positive net return

Probability calibration:

- Map `score` to empirical probability of `win_after_costs_h` using isotonic regression or Platt scaling on train/validation only.
- Report calibration curve by score decile:
  - predicted win probability
  - realized win rate
  - count
  - average net return
- Reject score as calibrated if deciles are not monotonic within confidence intervals.

Threshold selection:

- Choose thresholds on validation windows only.
- Freeze thresholds for the next test fold.
- Report all tried thresholds to avoid hidden multiple-comparison bias.

## Metrics

Primary metrics:

- mean net return per event
- median net return per event
- win rate after costs
- profit factor
- average MFE / average MAE
- MFE-to-MAE ratio
- information ratio of daily aggregated returns
- max drawdown of daily aggregated strategy equity
- precision@K per day (`K = 3, 5, 10`)
- lift versus each baseline

Distribution diagnostics:

- results by signal key
- results by bias
- results by confidence
- results by score decile
- results by liquidity band
- results by market regime
- results by time of day
- results by day-of-week
- event count per fold/day/symbol

Statistical controls:

- day-level bootstrap 95% confidence interval
- Newey-West or clustered standard errors by trading day for mean return
- multiple-hypothesis correction when comparing many signal families/horizons

## Minimum Sample Requirements

Do not promote a signal from alpha to production candidate unless all are met out-of-sample:

### Coverage minimums

- Overall: at least 60 trading days or 1,000 deduped actionable events.
- Per primary signal family: at least 200 events and 20 active trading days.
- Per individual signal key: at least 100 events and 15 active trading days.
- Per score decile calibration bucket: at least 50 events; otherwise merge adjacent buckets.
- Per liquidity band result: at least 100 events; otherwise mark exploratory.
- At least 30 distinct symbols overall.

### Effect minimums

- Net mean return > 0 after costs in at least 70% of walk-forward test folds.
- Lower bound of day-level bootstrap CI for primary metric is not materially negative.
- Lift over random same-time baseline is positive after costs.
- MFE/MAE ratio > 1.2 for bullish opportunity entries, unless the strategy is explicitly mean-reversion with tight exits.
- No single symbol contributes more than 20% of total net profit.
- No single day contributes more than 25% of total net profit.

### Pilot status

If only the 14-day hot log exists, classify findings as **pilot only**. The output may justify more data retention/headless collection, but not production alpha claims.

## Recommended Implementation Phases

### Phase 1 — Research extract and data QA

- Create a script/notebook to export deduped `net_pressure_trade_raw` by date.
- Compute raw duplicate rates by day and symbol.
- Verify market-hours coverage and observed timezone.
- Join prior `market.daily_ohlc` for previous close and liquidity filters.

### Phase 2 — Deterministic replay

- Implement a pure replay function that takes deduped trades up to `event_ts` and returns V4-compatible `RankingStats` windows.
- Reuse existing public logic where possible:
  - `deriveNetPressureSignals`
  - `deriveNetPressureIntelligence`
- Persist immutable event snapshots with feature/label versions.

### Phase 3 — Labels and costs

- Generate intraday labels from raw trades.
- Generate daily labels from `market.daily_ohlc`.
- Apply transaction-cost and slippage assumptions.
- Store null labels explicitly when no executable future price exists.

### Phase 4 — Baselines and walk-forward

- Build baseline event sets using identical timestamps and liquidity filters.
- Run walk-forward calibration and test folds.
- Produce fold-level and aggregate reports.

### Phase 5 — Decision gate

Promote only if sample minimums and effect minimums pass. Otherwise identify whether failure is due to:

- insufficient data retention,
- weak signal after costs,
- poor calibration,
- duplicate/noisy hot-log data,
- liquidity/capacity constraints,
- or feature leakage discovered during replay.

## Open Data/Contract Gaps to Close Before Production Validation

1. Add a durable server-side raw trade event id or upstream sequence id if available.
2. Extend retention or create a deduped research archive; 14-day TTL is too short for robust validation.
3. Persist minute-level or event-level replayable features if raw retention remains short.
4. Document market session calendar and half-day handling.
5. Add explicit timezone contract: `observed_at` is currently stored as UTC while `trade_date` is Jakarta-derived.
6. Store or derive liquidity band consistently for cost and stratified reporting.
7. Define whether bearish `DISTRIBUTION_WARNING` is evaluated as a short/avoid signal. If shorting is not executable, measure avoided loss and sell/exit timing instead of short P&L.
