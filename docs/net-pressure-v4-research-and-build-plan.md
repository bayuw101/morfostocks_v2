# Net Pressure V4 — Research Findings and Build Plan

**Status:** Research and implementation plan  
**Project:** Morfostocks  
**Scope:** Net Pressure live engine, execution-flow inference, decision intelligence, and alpha validation  
**Updated:** 2026-07-13

> **Post-review amendment:** This plan was independently reviewed in `docs/net-pressure-v4-plan-review.md`. The formal response and revised operational sequence are recorded in `docs/net-pressure-v4-plan-review-response.md`. Where sequencing differs, the review response governs. Raw-data preservation, independent collection, timestamp provenance, and extraction of one shared pure live/replay engine now precede advanced feature work.

---

## 1. Purpose

This document records, in order:

1. what has been inspected and learned from the current Net Pressure implementation;
2. what data is actually available today;
3. what can and cannot be inferred from that data;
4. weaknesses in the current V4 implementation;
5. what will be built using only currently available data;
6. how each improvement will be validated;
7. which future improvements require additional data.

Primary goal:

> Turn Net Pressure from a live flow dashboard into a reproducible alpha-research and decision-support system without overstating what running-trade data can prove.

Net Pressure must distinguish three separate layers:

1. **Flow measurement** — what happened in running-trade prints.
2. **Participant proxy** — whether prints resemble large or small execution waves.
3. **Alpha prediction** — whether those patterns predict future returns after costs.

Current V4 covers layer 1, partially covers layer 2, and has not yet statistically proven layer 3.

The next research direction extends this trade-only foundation with realtime displayed-liquidity response and sampled order-queue structure. The canonical extension is documented in:

- `docs/net-pressure-liquidity-intelligence-plan.md`

That extension does not replace the correctness, replay, and validation requirements in this document. It adds an incremental experiment: tradebook only (`T`) versus tradebook plus realtime orderbook (`T+B`) versus tradebook, orderbook, and sufficiently fresh sampled queue context (`T+B+Q`).

---

## 2. Research Performed

Research covered these areas:

### 2.1 Live data pipeline

Inspected:

- Stockbit running-trade websocket ingestion;
- parsed trade fields;
- rolling 1-minute, 5-minute, 15-minute, and session statistics;
- live execution clustering;
- large/small flow classification;
- persistence into ClickHouse;
- setup-reference and intraday context loading.

Relevant files:

- `src/features/net-pressure/components/use-net-pressure-engine-v2.ts`
- `src/features/net-pressure/components/net-pressure-helpers.ts`
- `src/features/net-pressure/components/net-pressure-types.ts`
- `src/app/api/analysis/net-pressure/ingest/route.ts`
- `db/blueprints/clickhouse/001_analytics_facts.sql`

### 2.2 V4 intelligence logic

Inspected:

- market-regime formula;
- opportunity scoring;
- multi-window agreement;
- signal overlay;
- whale/large-flow contribution;
- confidence labels;
- current V4 decision interface.

Relevant files:

- `src/features/net-pressure/components/net-pressure-intelligence.ts`
- `src/features/net-pressure/components/net-pressure-intelligence.test.ts`
- `src/features/net-pressure/components/net-pressure-workspace-v4.tsx`
- `src/features/net-pressure/components/net-pressure-decision-board.tsx`
- `src/features/net-pressure/components/net-pressure-helpers.ts`

### 2.3 Available historical and reference data

Inspected:

- raw Net Pressure trade storage;
- daily OHLC;
- trade-flow daily facts;
- session, tier, zone, and broker-related daily facts;
- previous-close and daily setup references;
- liquidity/liner mapping.

Relevant storage includes:

- `analytics.net_pressure_trade_raw`
- `market.daily_ohlc`
- `analytics.trade_flow_daily`
- `analytics.trade_flow_session_daily`
- `analytics.trade_flow_tier_daily`
- `analytics.trade_flow_zone_daily`
- related broker/tier/zone daily tables.

### 2.4 Alpha-validation design

Designed:

- deterministic historical replay;
- event snapshots;
- signal deduplication;
- forward-return labels;
- MFE and MAE;
- transaction-cost assumptions;
- baseline comparisons;
- walk-forward evaluation;
- calibration and promotion gates.

Detailed validation specification:

- `docs/net-pressure-alpha-validation.md`

---

## 3. Data Available Today

This section is authoritative for the current build plan. No planned feature may assume fields not listed here unless explicitly marked as future work.

## 3.1 Running-trade websocket fields

The live engine currently derives these fields from each parsed event:

```ts
type LiveTrade = {
  observedAt: string;
  timeLabel: string;
  symbol: string;
  price: number;
  lot: number;
  side: "BUY" | "SELL";
  timestamp: number;
};
```

Available information:

- symbol;
- execution price;
- executed volume converted into lots;
- inferred aggressor side: BUY or SELL;
- browser-observed event timestamp;
- ordering as received by the current websocket connection.

Not currently available in the Net Pressure contract:

- exchange order ID;
- parent order ID;
- broker code per live print;
- beneficial owner identity;
- investor type;
- queue position;
- bid/offer depth at execution time;
- cancellation and replacement events;
- explicit upstream trade sequence ID;
- proof that several rows belong to one order.

Therefore, live running-trade rows show executions, not original orders.

## 3.2 Per-symbol rolling statistics

`RankingStats` currently includes:

- buy lot and sell lot;
- net lot and total lot;
- buy pressure;
- last price;
- buy value and sell value;
- net value and total value;
- inferred large/whale buy and sell value;
- inferred small/retail buy and sell value;
- inferred large/whale buy and sell lot;
- inferred small/retail buy and sell lot;
- large and small HAKA/HAKI percentages;
- top buy and sell execution prices/lots;
- current-price net/buy/sell lots;
- large-player cutoff value;
- flow confidence.

These statistics are generated for:

- 1 minute;
- 5 minutes;
- 15 minutes;
- current monitoring session.

## 3.3 Daily and intraday references

Available references include:

- previous open and close;
- prior two trading-day open and close;
- previous close map;
- current intraday open, high, low, and close;
- volume shares and total lots;
- first and last observed trade timestamps;
- liquidity/liner classification.

These support:

- price change from previous close;
- morning continuation setup;
- intraday extension measurement;
- liquidity-aware thresholds;
- later liquidity filters.

## 3.4 Persisted raw Net Pressure trades

Current ClickHouse table:

```sql
analytics.net_pressure_trade_raw
```

Stored fields:

- `trade_date`;
- `observed_at`;
- `stock_symbol`;
- `price`;
- `lot`;
- `action`;
- `source`;
- `session_id`;
- `ingested_at`.

Current retention:

```text
14 days
```

Current timestamp precision:

```text
DateTime, second precision
```

This is a major limitation because live clustering operates at sub-second resolution.

## 3.5 Daily market data

`market.daily_ohlc` provides:

- open, high, low, close;
- volume and value;
- foreign buy and sell;
- net foreign;
- trading frequency.

This supports:

- prior liquidity baselines;
- next-day and multi-day labels;
- market-cap/liquidity segmentation where related reference data exists;
- historical volatility and extension proxies.

It does not prove the intraday order in which daily high and low occurred.

## 3.6 Existing daily flow facts

Existing ClickHouse facts can provide broader context such as:

- aggressive/passive daily flow;
- session flow;
- tier flow;
- zone flow;
- broker-related daily summaries.

These can enrich daily context and post-session research. They cannot be treated as live print-level broker identity unless the source table explicitly carries matching event-time information.

---

## 4. What the Current Engine Already Does

## 4.1 Running-trade aggregation

Every accepted running-trade event updates total flow immediately:

```text
BUY  → buy lot and buy value
SELL → sell lot and sell value
```

The same trade enters rolling windows:

```text
1m / 5m / 15m / session
```

## 4.2 Execution clustering already exists

Important correction to earlier assumptions: current optimized engine does not classify every row independently as whale or retail.

Current pipeline:

```text
running-trade rows
→ active execution cluster
→ large/small classification
→ flow-event aggregation
→ 1m / 5m / 15m / session statistics
```

Current cluster key:

```text
symbol + aggressor side
```

Current cluster rules:

```text
idle timeout:      900 ms
maximum duration:  6,000 ms
BUY price path:    non-decreasing
SELL price path:   non-increasing
```

Example likely to be clustered:

```text
BBCA BUY 2,500 lots @ 9,200
BBCA BUY 2,500 lots @ 9,200
BBCA BUY 2,500 lots @ 9,225
...
```

If rows arrive close enough and satisfy the price-path rule, they can become one large execution cluster.

This is an inferred execution wave. It is not proof of one parent order.

## 4.3 Adaptive large-flow classification

Current classification uses:

1. a baseline cutoff based on liquidity/liner class;
2. recent per-symbol cluster values;
3. the 90th percentile of recent cluster history;
4. the maximum of baseline and adaptive cutoff.

Conceptually:

```text
largeFlowCutoff = max(
  liquidityBandBaseCutoff,
  symbolRecentClusterP90
)
```

History requirements:

- at least eight positive historical cluster values before adaptive threshold applies;
- up to 120 recent cluster values retained in memory.

Current size confidence:

```text
cluster < cutoff       → RETAIL
1.00x–1.25x cutoff     → LOW
1.25x–2.00x cutoff     → MEDIUM
2.00x–3.00x cutoff     → HIGH
>=3.00x cutoff         → EXTREME
```

This confidence describes relative cluster size. It does not prove participant identity or parent-order reconstruction quality.

## 4.4 Current market regime

V4 calculates a market regime across 1m, 5m, 15m, and session windows.

Window weights:

```text
1m:      15%
5m:      25%
15m:     30%
session: 30%
```

Regime components:

```text
50% aggregate buy/sell pressure
25% breadth
25% large-flow alignment
```

Output labels:

- Risk On;
- Accumulation;
- Balanced;
- Distribution;
- Risk Off.

## 4.5 Current opportunity score

Current opportunity ranking combines:

- signed buy/sell pressure;
- normalized net flow;
- inferred large-flow direction;
- weighted multi-window strength;
- window agreement;
- data coverage;
- existing Net Pressure signal overlay.

Output includes:

- symbol;
- bullish, bearish, or neutral bias;
- conviction score;
- LOW, MEDIUM, or HIGH structural confidence;
- window agreement;
- price change;
- session net value;
- large-flow net value;
- evidence strings.

Current score is a heuristic conviction score. It is not a calibrated win probability.

---

## 5. What Can and Cannot Be Claimed

## 5.1 Defensible claims

With current data, the system can say:

- aggressive buy executions exceeded aggressive sell executions;
- execution rows formed a large or small inferred execution wave;
- large-wave flow aligned with or opposed total flow;
- pressure persisted or changed across rolling horizons;
- price responded strongly or weakly relative to observed flow;
- a pattern historically preceded favorable or adverse returns, after sufficient validation.

## 5.2 Claims that are not defensible

With current data, the system cannot prove:

- a cluster came from one parent order;
- a cluster came from one investor;
- an investor was institutional or retail;
- a particular broker caused a live execution wave;
- a participant had informed intent;
- inferred whale flow is smart money;
- a V4 score is a probability of profit;
- positive historical MFE guarantees executable profit.

## 5.3 Required terminology

Preferred technical terms:

```text
Large execution wave
Small execution flow
Large-flow participation
Execution-wave confidence
Large-small divergence
```

Avoid treating these as literal identities:

```text
Whale = institution
Retail = individual investor
```

UI may retain familiar labels only if explanatory tooltips state that they are execution-size proxies.

---

## 6. Research Findings and Current Weaknesses

## 6.1 Cluster key can merge unrelated executions

Using only `symbol + side` means several unrelated buyers or sellers can merge if they trade close together and follow a compatible price path.

Consequence:

- large market demand may be measured correctly as a wave;
- parent-order attribution may be overstated;
- large-flow confidence can appear stronger than reconstruction evidence supports.

## 6.2 Cluster shape is not retained

Current cluster does not retain:

- row count;
- first price;
- minimum and maximum price;
- VWAP;
- average and maximum gap;
- number of price levels;
- duration as an explicit field;
- path compactness;
- price-reversal count.

These fields are needed to distinguish:

- one large block print;
- a compact child-fill sweep;
- several unrelated trades grouped by proximity.

## 6.3 Current confidence is only a size tier

`LOW`, `MEDIUM`, `HIGH`, and `EXTREME` currently describe cluster value relative to cutoff.

Missing distinction:

```text
Size tier                 Reconstruction confidence
EXTREME                   LOW
HIGH                      HIGH
```

A wave can be very large while evidence that it represents one coherent execution remains weak.

## 6.4 Cluster parameters are fixed

A universal 900 ms idle timeout and six-second maximum duration may behave differently across:

- ultra-liquid stocks;
- liquid stocks;
- mid-liquidity stocks;
- thin stocks;
- opening session;
- midday session.

These parameters have not yet been calibrated against predictive outcomes or clustering stability.

## 6.5 Price monotonicity is too strict

One-tick interleaving can split a coherent execution wave even when the broader path remains consistent.

Current behavior:

```text
BUY requires every next price >= last price
SELL requires every next price <= last price
```

Needed behavior:

- tick-aware tolerance;
- limited reversal allowance;
- confidence penalty rather than immediate split for minor reversals.

## 6.6 Adaptive history is browser-local and resettable

Cluster history resets when monitoring restarts.

Consequences:

- classification depends on when the user starts monitoring;
- different clients may classify the same market differently;
- early-session clusters lack an adaptive symbol baseline;
- historical replay will not necessarily match live output.

## 6.7 Persisted timestamps lose milliseconds

Live clustering uses millisecond timestamps, but persisted raw trades use second precision. The ingest route also truncates ISO timestamps to seconds.

Consequences:

- exact live cluster reconstruction is impossible from stored data;
- 150–900 ms parameter research cannot be reproduced;
- event ordering can become ambiguous;
- historical replay can disagree with live behavior.

This is the largest current data-correctness blocker.

## 6.8 No durable upstream trade ID

Reconnects, retries, or multiple collectors can persist duplicate market events.

Using only symbol, second, price, lot, and side for deduplication can also collapse legitimate identical trades.

A socket sequence or upstream trade number must be preserved if available. If unavailable, duplicate handling must remain probabilistic and report its uncertainty.

## 6.9 Four windows are overlapping evidence

The windows are nested:

```text
1m inside 5m
5m inside 15m
15m inside session
```

Therefore, `4/4 agreement` is not four independent confirmations. Current confidence can overstate evidence strength.

## 6.10 Nominal flow creates liquidity bias

Large-cap and high-turnover stocks naturally dominate nominal net value. Current ranking needs stronger normalization relative to:

- each symbol's normal turnover;
- time of day;
- recent distribution;
- liquidity band.

## 6.11 Large-flow direction lacks participation context

Large net buy of IDR 2B has different meaning when total gross flow is:

```text
IDR 3B   → dominant participation
IDR 300B → minor participation
```

Current V4 uses large-flow direction but does not make participation ratio a primary scoring feature.

## 6.12 Signal lifecycle is incomplete

Current ranking lacks explicit states such as:

- emerging;
- confirmed;
- accelerating;
- mature;
- decaying;
- invalidated.

A stale signal can remain visually strong without clearly communicating that flow has stopped.

## 6.13 Current confidence is not empirical confidence

Current HIGH confidence means strong heuristic alignment and coverage. It does not mean historically high probability of profit.

These must become separate concepts:

```text
Structural confidence
Empirical confidence
```

---

## 7. Target System Using Current Data

Target pipeline:

```text
Stockbit running-trade socket
        ↓
Raw event normalization
        ↓
Event identity / deduplication metadata
        ↓
Execution Wave Engine V2
        ↓
Large/small flow decomposition
        ↓
Rolling and non-overlapping flow features
        ↓
Price-flow response features
        ↓
Market regime and opportunity lifecycle
        ↓
Immutable research event snapshots
        ↓
Forward outcomes, MFE, MAE, and costs
        ↓
Calibrated decision intelligence
```

The target uses current live trades, daily OHLC, liquidity classification, setup references, and existing daily flow facts. It does not require order IDs or broker identity to deliver the initial improvement phases.

---

## 8. Features to Build from Existing Data

## 8.1 Execution Wave Engine V2

Extend each finalized cluster into an execution-wave record:

```ts
type ExecutionWave = {
  symbol: string;
  side: "BUY" | "SELL";

  startedAt: number;
  endedAt: number;
  durationMs: number;

  rowCount: number;
  totalLots: number;
  totalValue: number;

  firstPrice: number;
  lastPrice: number;
  minPrice: number;
  maxPrice: number;
  vwap: number;

  maxGapMs: number;
  averageGapMs: number;
  priceLevelCount: number;
  reversalCount: number;

  cutoffValue: number;
  relativeSize: number;
  sizeTier: "SMALL" | "LARGE" | "VERY_LARGE" | "EXTREME";
  reconstructionConfidence: "LOW" | "MEDIUM" | "HIGH";
};
```

All listed fields can be derived from current running-trade rows.

### Reconstruction-confidence components

```text
Time compactness
Gap consistency
Price-path consistency
Row continuity
Child-row count
Duration penalty
Price-reversal penalty
```

This confidence measures coherence of the wave, not participant identity.

## 8.2 Liquidity-aware clustering

Initial parameter families to test:

| Liquidity band | Idle-gap candidates | Max-duration candidates |
|---|---:|---:|
| Ultra-liquid | 150–300 ms | 1–2 s |
| Liquid | 300–500 ms | 2–3 s |
| Mid | 500–900 ms | 3–5 s |
| Thin | 900–1,500 ms | 5–8 s |

These are research candidates, not production constants.

Sensitivity grid:

```text
idle gap:    100 / 250 / 500 / 900 / 1,500 ms
max duration: 1 / 2 / 4 / 6 / 10 seconds
```

Select parameters using:

- cluster stability;
- replay consistency;
- signal stability;
- predictive lift out of sample;
- fragmentation and over-merging rates.

## 8.3 Tick-aware price path

Replace absolute monotonicity with controlled tolerance:

```text
BUY:
  allow up to one adverse tick before applying a confidence penalty

SELL:
  allow up to one adverse tick before applying a confidence penalty

More than allowed reversal:
  finalize current wave
```

Tick size must follow the applicable IDX price increment logic already available or be added as a pure helper.

## 8.4 Large/small flow decomposition

For every symbol and analytical window, derive:

```text
totalBuyValue
totalSellValue
largeBuyValue
largeSellValue
smallBuyValue
smallSellValue
largeNetValue
smallNetValue
largeBuyPressure
smallBuyPressure
largeParticipation
largeDirectionalIntensity
smallDirectionalIntensity
largeSmallDivergence
```

Core formulas:

```text
largeParticipation =
  (largeBuyValue + largeSellValue)
  / (totalBuyValue + totalSellValue)
```

```text
largeDirectionalIntensity =
  (largeBuyValue - largeSellValue)
  / (largeBuyValue + largeSellValue)
```

```text
smallDirectionalIntensity =
  (smallBuyValue - smallSellValue)
  / (smallBuyValue + smallSellValue)
```

```text
largeSmallDivergence =
  largeDirectionalIntensity
  - smallDirectionalIntensity
```

## 8.5 Market-microstructure state classifier

Classify explainable states from current flow and price data.

### Broad accumulation

```text
large net positive
small net positive
large participation meaningful
price response positive but not excessively extended
```

### Large absorption

```text
large net positive
small net negative
large participation high
price flat or mildly negative
```

### Small-flow chase

```text
small net positive
large net neutral or negative
price already extended upward
```

### Large distribution

```text
large net negative
small net positive
price flat or still green
```

### Broad distribution

```text
large net negative
small net negative
breadth negative
```

### Exhaustion

```text
price still moving in prior direction
flow acceleration weakening
large participation declining
```

Each state must expose reasons and raw component values.

## 8.6 Flow surprise

Normalize current flow relative to each symbol's own history and time-of-day behavior.

Preferred robust formula:

```text
robustZ =
  (currentValue - historicalMedian)
  / (1.4826 × historicalMAD)
```

Baseline dimensions:

- symbol;
- liquidity band;
- time-of-day bucket;
- window length;
- day of week where enough samples exist.

Fallback hierarchy when symbol history is insufficient:

```text
symbol + time bucket
→ liquidity band + time bucket
→ liquidity band
→ no surprise score, marked insufficient data
```

## 8.7 Persistence, acceleration, and decay

Keep the user-facing 1m/5m/15m/session windows, but add non-overlapping internal buckets:

```text
0–1m
1–5m
5–15m
15m–session
```

Derive:

```text
persistence:
  consecutive directional buckets

acceleration:
  current normalized flow minus previous normalized flow

decay:
  peak normalized flow minus current normalized flow

reversal:
  short-term direction opposing established session direction
```

This reduces false confidence from nested-window overlap.

## 8.8 Price-flow response and divergence

Using current price and flow data, derive:

```text
priceChangeFromWaveStart
priceChangeFromPreviousClose
priceChangePerNormalizedFlow
largeFlowWithFlatPrice
largeSellWithGreenPrice
smallFlowChaseWithExtendedPrice
```

Conceptual response efficiency:

```text
priceResponseEfficiency =
  signed price move
  / normalized signed flow
```

Interpretation:

- large flow with weak price response: possible absorption or hidden opposing liquidity;
- small flow with large price response: thin-book move or chase;
- large flow with strong aligned response: confirmed momentum.

This remains a trade-response proxy because current data lacks orderbook depth.

## 8.9 Improved market regime

Build three parallel views:

### Value-weighted regime

Answers:

> Where is nominal money flowing?

### Equal-symbol regime

Answers:

> Is direction broad across symbols?

### Liquidity-normalized regime

Answers:

> Is flow abnormal relative to each symbol's normal activity?

Final regime should combine:

- value-weighted pressure;
- equal-weight breadth;
- normalized flow surprise;
- large-execution participation;
- large-small divergence;
- cross-sectional data quality.

It should also expose internal disagreement, for example:

```text
Mega-cap risk on
Broad market balanced
Mid/small distribution
```

## 8.10 Opportunity lifecycle

Every opportunity should track:

```ts
type OpportunityLifecycle = {
  firstSeenAt: number;
  confirmedAt: number | null;
  peakScore: number;
  peakScoreAt: number;
  currentScore: number;
  scoreVelocity: number;
  ageSeconds: number;
  state:
    | "EMERGING"
    | "CONFIRMED"
    | "ACCELERATING"
    | "MATURE"
    | "DECAYING"
    | "INVALIDATED";
  invalidationReason: string | null;
};
```

Example state logic:

```text
EMERGING:
  abnormal 1m flow; broader confirmation incomplete

CONFIRMED:
  persistence and large participation satisfy thresholds

ACCELERATING:
  normalized pressure and score velocity rise

MATURE:
  strong flow but price becomes extended or signal ages

DECAYING:
  flow falls from peak without full reversal

INVALIDATED:
  directional reversal, large-flow reversal, or price invalidation
```

## 8.11 Data-quality score

Every regime and opportunity should carry a quality score based on:

- active-symbol coverage;
- window completeness;
- raw duplicate rate;
- event timestamp quality;
- warm-up history size;
- reconnect gaps;
- stale-feed detection;
- liquidity-reference availability.

Final opportunity score should be gated by:

```text
Raw model score
× data quality
× freshness
× executability
```

A high raw score with low data quality must not display HIGH confidence.

---

## 9. Data Infrastructure to Build First

## 9.1 Preserve millisecond timestamps

Change persisted fields to:

```sql
observed_at DateTime64(3, 'UTC')
ingested_at DateTime64(3, 'UTC')
```

Ingest must retain ISO milliseconds. Do not truncate to seconds.

Acceptance criteria:

- persisted timestamp differs from live timestamp by no more than serialization precision;
- two events in the same second retain ordering where source timestamps differ;
- deterministic replay can reproduce live cluster boundaries.

## 9.2 Capture event identity metadata

First inspect the parsed websocket/protobuf payload for:

- trade number;
- sequence number;
- message sequence;
- upstream timestamp;
- channel sequence.

If available, persist them.

If unavailable, add:

```text
event_fingerprint
collector_id
connection_id
received_at
source_event_time
local_sequence
```

Fingerprint must support duplicate analysis but must not be presented as guaranteed exchange identity.

## 9.3 Create finalized execution-wave storage

Proposed logical table:

```text
analytics.net_pressure_execution_wave
```

Store:

- wave ID;
- feature/cluster version;
- all execution-wave shape fields;
- cutoff and relative size;
- size tier;
- reconstruction confidence;
- source event count;
- collector/session metadata;
- finalized timestamp.

Retention should exceed raw hot-log retention. Initial target:

```text
6–12 months
```

## 9.4 Create immutable opportunity-event storage

Proposed logical table:

```text
analytics.net_pressure_opportunity_event
```

Store one immutable snapshot when an actionable event is created or materially changes state:

- event ID;
- feature version;
- cluster version;
- symbol and event timestamp;
- bias and lifecycle state;
- score and structural confidence;
- market regime;
- all component features;
- reference price;
- data-quality score;
- reason list.

Do not rely on React state as research source of truth.

## 9.5 Create outcome storage

Proposed logical table:

```text
analytics.net_pressure_opportunity_outcome
```

Store labels for:

- 5m;
- 15m;
- 30m;
- 60m;
- end of day;
- next open;
- next close;
- three-day close;
- five-day close.

Per horizon:

- gross forward return;
- net forward return after costs;
- MFE;
- MAE;
- time to MFE;
- time to MAE;
- executable status;
- missing-label reason.

---

## 10. Deterministic Replay Design

Historical research must reproduce the live feature pipeline from persisted events.

Required stages:

```text
Load raw events by trading day
→ normalize and validate
→ deduplicate with reported uncertainty
→ sort by event timestamp and stable tie-breaker
→ reconstruct execution waves
→ update rolling statistics
→ derive signals and V4 intelligence at fixed decision times
→ persist immutable events
→ attach future labels after horizons complete
```

Decision cadence:

```text
Primary: every 1 minute
Optional sensitivity: every 30 seconds
```

Avoid one sample per trade tick because adjacent samples would be heavily dependent.

Feature cutoff rule:

```text
Every feature at event time T may use only information with timestamp <= T.
```

Version every stage:

```text
raw schema version
cluster version
feature version
signal version
label version
cost version
```

---

## 11. Alpha Validation Plan

## 11.1 Event deduplication

For each:

```text
trading date + symbol + bias + signal family
```

apply a cooldown, initially 15 minutes.

During cooldown:

- keep earliest qualifying event for timing studies;
- optionally track highest score as a separate diagnostic;
- never choose an event based on future realized return.

## 11.2 Forward labels

For bullish events:

```text
forward return = exit / entry - 1
MFE = maximum future price / entry - 1
MAE = minimum future price / entry - 1
```

For bearish/risk events, invert direction for analytical comparison. In production UI, bearish signals should primarily be treated as risk or exit warnings unless an executable short mechanism exists.

Intraday horizons:

- 5m;
- 15m;
- 30m;
- 60m;
- end of day.

Daily horizons:

- next open;
- next close;
- three-day close;
- five-day close.

## 11.3 Transaction costs and executability

Report gross and net outcomes.

Model:

- configurable buy fee;
- configurable sell fee;
- slippage by liquidity band;
- next observable execution after signal;
- maximum entry delay;
- capacity limit as percentage of normal or observed value.

Primary research result must use net return after costs.

## 11.4 Required baselines

V4 must beat simple alternatives evaluated on identical dates, timestamps, symbols, liquidity filters, and costs:

1. random same-time symbol;
2. random same-symbol timestamp;
3. price momentum only;
4. buy pressure only;
5. normalized net flow only;
6. volume spike only;
7. previous-close/gap only;
8. market regime only;
9. no-trade baseline.

## 11.5 Required ablations

Run V4 with components removed:

```text
without execution-wave features
without large/small divergence
without price-flow divergence
without regime
without signal overlay
without flow surprise
without lifecycle filters
```

A component is valuable only if it adds stable out-of-sample lift.

## 11.6 Walk-forward evaluation

Preferred protocol when enough data exists:

```text
60 trading days training/calibration
20 trading days validation
20 trading days test
roll forward by 20 trading days
```

Pilot protocol while history is limited:

```text
first 5 complete days: calibration
next 5 complete days: test
```

Pilot results are not proof of alpha.

## 11.7 Promotion gates

Do not call a signal a production alpha candidate until it meets all applicable gates:

- at least 60 trading days or 1,000 deduplicated actionable events;
- at least 200 events per primary signal family;
- at least 30 distinct symbols overall;
- positive mean net return after costs;
- positive lift over simple baselines;
- positive performance in at least 70% of test folds;
- no one symbol contributes more than 20% of total profit;
- no one day contributes more than 25% of total profit;
- stable result across reasonable clustering parameters;
- no evidence of future-data leakage;
- documented capacity and liquidity limits.

---

## 12. V4 Scoring Evolution

Current score should remain labeled:

```text
Structural conviction score
```

It must not be shown as win probability.

### Pilot scoring policy

The pilot must not fit a multi-weight model from a small sample. It will use a low-dimensional, pre-registered monotonic gate, for example:

```text
flowSurprise >= threshold
AND largeParticipation >= threshold
AND persistenceBuckets >= 2
AND dataQuality >= threshold
AND lifecycle not in {MATURE, DECAYING, INVALIDATED}
```

Thresholds are selected on calibration data, frozen, and then evaluated on untouched test data.

### Later scoring research

After sufficient history exists, candidate feature families may include:

```text
flow surprise
execution-wave intensity
large participation
persistence
acceleration
price-flow divergence
regime compatibility
signal confirmation
```

Any later weighted score must be evaluated through walk-forward ablations. No numerical weight is a production constant until it demonstrates stable incremental out-of-sample lift.

Every score remains gated by:

```text
Final score =
  raw structural score
  × data quality
  × freshness
  × executability
```

After enough outcome history exists, add empirical calibration:

```text
Structural conviction: 78/100
Observed 30m win rate after costs: 61%
Sample: 428 events
95% confidence interval: 56–66%
```

Until then:

```text
Empirical probability: unavailable
Model status: unvalidated / pilot
```

---

## 13. User Interface Changes

## 13.1 Regime panel

Add:

- value-weighted regime;
- equal-symbol breadth;
- liquidity-normalized regime;
- large participation;
- data-quality indicator;
- disagreement warning when market segments diverge.

## 13.2 Opportunity radar

Add columns or compact indicators for:

- lifecycle state;
- flow surprise;
- large participation;
- large-small divergence;
- reconstruction confidence;
- freshness/age;
- data quality;
- price-flow divergence.

Avoid adding all raw numbers at once. Show compact evidence, then expose details in inspector.

## 13.3 Opportunity inspector

Show:

- total flow decomposition;
- large and small directional pressure;
- execution-wave summary;
- wave size versus cutoff;
- row count and duration;
- reconstruction confidence;
- persistence and acceleration;
- price response;
- invalidation conditions;
- empirical outcome statistics when available.

## 13.4 Research status disclosure

Every score family should display status:

```text
Heuristic
Pilot validated
Out-of-sample validated
Deprecated
```

This prevents false confidence and preserves research traceability.

---

## 14. Implementation Phases

## Phase 0 — Correctness and terminology

### Build

- rename internal concepts toward large/small execution terminology;
- separate size tier from reconstruction confidence;
- expose large participation;
- document inference limits in UI;
- ensure V4 never labels score as probability.

### Acceptance

- no code path claims beneficial-owner identity;
- size and reconstruction confidence are separate fields;
- all existing Net Pressure tests remain green;
- new pure tests cover terminology and participation calculations.

---

## Phase 1 — Replayable raw data

### Build

- migrate timestamps to `DateTime64(3)`;
- preserve milliseconds in ingest;
- inspect and persist upstream sequence/trade identifier where available;
- add collector and connection metadata;
- add duplicate-rate reporting;
- establish retention/archive policy.

### Acceptance

- millisecond ordering survives persistence;
- live and replay inputs match on sampled sessions;
- duplicate rate is visible by day and symbol;
- migration has documented rollback plan;
- no raw data loss during migration.

---

## Phase 2 — Execution Wave Engine V2

### Build

- capture wave shape fields;
- calculate VWAP, duration, gaps, row count, and price levels;
- add liquidity-aware gap candidates;
- add tick-aware reversal tolerance;
- derive reconstruction confidence;
- persist finalized waves;
- implement pure clustering/replay tests.

### Acceptance

- every source event belongs to at most one finalized wave;
- no flow value is double counted;
- wave totals equal source-row totals;
- deterministic replay returns identical waves for identical ordered input;
- parameter changes are versioned;
- boundary tests cover interleaved side, timeout, max duration, and minor price reversal.

---

## Phase 3 — Flow feature layer

### Build

- large/small decomposition;
- participation ratio;
- divergence;
- non-overlapping persistence buckets;
- acceleration and decay;
- flow surprise;
- price-response features;
- data-quality score.

### Acceptance

- all formulas are pure and unit tested;
- missing history produces explicit unavailable state, not fabricated zero;
- extreme or malformed values remain finite;
- liquidity normalization reduces nominal-value ranking bias;
- nested windows no longer count as independent evidence in confidence logic.

---

## Phase 4 — Opportunity lifecycle and regime V2

### Build

- lifecycle state machine;
- score freshness and decay;
- invalidation rules;
- parallel regime views;
- structural confidence rewrite;
- reason-generation rewrite.

### Acceptance

- lifecycle transitions are deterministic and tested;
- stale opportunities decay or invalidate;
- HIGH structural confidence requires sufficient data quality;
- regime exposes broad-market versus value-weighted disagreement;
- V3 remains available as fallback until V4 passes live smoke testing.

---

## Phase 5 — Research event and outcome tracker

### Build

- immutable opportunity snapshots;
- forward labels;
- MFE and MAE;
- transaction costs;
- execution delay and capacity checks;
- daily research reports.

### Acceptance

- no feature uses data after event timestamp;
- no MFE/MAE includes pre-event prices;
- missing future trades create null labels;
- labels and costs are versioned;
- sampled events can be manually reconstructed from raw trades.

---

## Phase 6 — Backtest and calibration lab

### Build

- baselines;
- ablations;
- walk-forward folds;
- score calibration;
- day-level confidence intervals;
- performance breakdown by regime, liquidity, time, signal, and lifecycle.

### Acceptance

- no shuffled-time primary evaluation;
- all threshold choices occur on calibration/validation data only;
- test-fold results remain untouched until final evaluation;
- gross and net results are both reported;
- underperforming components can be disabled by versioned configuration.

---

## Phase 7 — Empirical decision UI

### Build

- historical expectancy;
- empirical win rate;
- MFE/MAE profile;
- sample count;
- confidence interval;
- recent fold stability;
- model/version status.

### Acceptance

- empirical statistics appear only above minimum sample gates;
- small samples show `insufficient evidence`;
- heuristic score and probability are visually distinct;
- outcome data is linked to exact feature version.

---

## 15. What Will Not Be Built Yet

The following require data not currently proven available and must remain future work:

## 15.1 True parent-order reconstruction

Requires at least one of:

- parent order ID;
- exchange order ID;
- reliable upstream sequence semantics;
- order-level feed.

Current system can only infer execution waves.

## 15.2 Live broker attribution per execution

Requires print-level broker identity aligned to each running-trade event. Daily broker summaries cannot prove broker identity for an individual live print.

## 15.3 Queue and liquidity-removal analysis

Requires orderbook depth and event sequencing for:

- queue depletion;
- resting-order cancellation;
- refill/replenishment;
- hidden-liquidity estimation;
- sweep depth;
- spread at execution.

## 15.4 Beneficial-owner or investor-type classification

Requires participant identity data not present in current running-trade feed.

## 15.5 Guaranteed executable short alpha

Requires a real short-selling mechanism, borrow availability, costs, and execution constraints. Until then, bearish signals are primarily risk/exit intelligence.

---

## 16. Recommended Immediate Work Order

Strict order, revised after independent review:

1. **Protect raw data from irreversible expiry.**  
   Measure compressed daily volume and immediately preserve partitions at risk through a reviewed TTL extension or cold archive. Do not assume a twelve-month hot-table cost without capacity evidence.

2. **Correct timestamp ingestion.**  
   Preserve milliseconds, remove silent server-time substitution, derive Jakarta trading date from the validated original instant, and separate source, collector-receipt, and server-ingest time.

3. **Inspect socket payload for upstream event time and identity.**  
   Prioritize upstream timestamp, trade/event ID, and sequence semantics before inventing fingerprints.

4. **Build a supervised headless wildcard collector.**  
   Remove browser-tab dependency, persist collector health, and record expected versus observed time/symbol coverage.

5. **Measure timing jitter and reconciliation quality.**  
   Run two collectors concurrently and quantify receipt-time differences, event-order disagreement, fuzzy-match ambiguity, and realistic clustering resolution.

6. **Add daily data-quality reconciliation.**  
   Compare captured volume/value and compatible aggressive-flow aggregates with OHLC and daily flow facts after documenting semantic differences.

7. **Extract one pure live/replay engine.**  
   Browser, headless collection, and historical replay must consume the same clustering and rolling-stat implementation with explicit clock advancement.

8. **Build and persist Execution Wave Engine V2 outputs.**  
   Add wave shape, size tier, reconstruction confidence, conservation tests, and versioning.

9. **Build low-dimensional flow features.**  
   Add large/small decomposition, participation, pooled flow surprise, duration-normalized persistence, acceleration, and price-flow divergence.

10. **Start immutable event and outcome accumulation early.**  
    Once collection is reliable, persist baseline snapshots and labels before every advanced feature is complete; retained raw data allows later replay.

11. **Add lifecycle, scoped regime, and data-quality gating.**  
    Prevent stale, partial, or low-quality signals from appearing authoritative.

12. **Run a pre-registered pilot.**  
    Freeze one monotonic pilot gate, one primary bullish metric, one bearish avoided-loss metric, one cost model, and one matched baseline.

13. **Calibrate richer scoring only after sufficient samples.**  
    Do not fit continuous multi-feature weights from a 5+5-day pilot.

---

## 17. Initial Success Criteria

The next version is materially better than current V4 when:

### Data correctness

- milliseconds survive persistence;
- duplicate rates are observable;
- live and replayed wave output can be matched;
- execution-wave history survives browser restart.

### Signal quality

- large flow includes participation and reconstruction confidence;
- opportunities have explicit age and lifecycle;
- flow is normalized relative to symbol/liquidity context;
- nested windows do not create false independent confirmation;
- price-flow divergence is explicit.

### Research quality

- every opportunity can be replayed;
- every evaluated event has versioned features and labels;
- results include costs, MFE, and MAE;
- V4 is compared with simple baselines;
- out-of-sample performance is separated from calibration performance.

### Product honesty

- whale/retail remains clearly labeled as proxy;
- heuristic conviction is not displayed as probability;
- insufficient evidence is shown explicitly;
- bearish signals are not presented as executable shorts without support.

---

## 18. Final Research Position

Current Net Pressure V4 is a strong live hypothesis engine because it already combines:

- running-trade aggressor flow;
- inferred execution clustering;
- liquidity-aware adaptive cutoffs;
- rolling windows;
- large/small flow statistics;
- setup references;
- signal generation;
- market regime;
- cross-window opportunity ranking.

Its main weakness is not lack of visual information. Its main weakness is the distance between:

```text
observed execution pattern
```

and:

```text
reproducible, calibrated alpha after costs
```

Most promising alpha hypothesis using current data:

```text
abnormal large-execution flow
+ high large participation
+ persistent direction
+ favorable large-small divergence
+ delayed or asymmetric price response
+ compatible market regime
+ adequate liquidity and data quality
```

Build priority must therefore be:

```text
replayable data
→ better execution-wave inference
→ normalized flow features
→ lifecycle and divergence
→ outcome tracking
→ out-of-sample validation
```

This path creates a defensible research system from data already available while keeping all participant-level claims appropriately probabilistic.
