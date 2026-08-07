# Net Pressure Liquidity Intelligence — Research and Build Plan

**Status:** Feed-contract research and first implementation
**Extends:** `docs/net-pressure-v4-research-and-build-plan.md`
**Updated:** 2026-07-14

---

## 1. Product Thesis

Net Pressure will evolve from a trade-only pressure dashboard into a **trade-to-book liquidity intelligence system**.

```text
tradebook execution pressure
→ interaction with displayed orderbook liquidity
→ sampled queue structure when fresh
→ versioned forward outcomes
```

The system is not intended to identify beneficial owners, institutions, or exact parent orders. Its primary research object is a **Liquidity Interaction Episode**: a reproducible interval in which aggressive executions interact with displayed liquidity and produce measurable depletion, sweep, refill, absorption, resilience, withdrawal, or price impact.

The four evidence layers have different roles:

| Layer | Role | What it proves |
|---|---|---|
| Running trade/tradebook | Detection | Executions occurred at observed prices, sizes, and sides |
| Realtime orderbook | Interpretation | Displayed depth and prices changed around executions |
| Order-queue REST snapshot | Sampled structural context | Queue composition returned for one side, price, and request time |
| Forward outcomes | Empirical truth | Whether an event predicted future movement after costs |

No layer alone is alpha. Alpha exists only if a pre-event pattern predicts executable future outcomes out of sample after costs and beats simpler baselines.

---

## 2. Why Combine Tradebook and Orderbook

A large liquidity-taking instruction can appear as many trade rows because it executes against multiple small resting orders or price levels. Conversely, unrelated participants can produce similar adjacent trade rows. Trade-only clustering can reconstruct a coherent execution wave but cannot prove one parent order.

Realtime orderbook context can strengthen interpretation by answering:

- how much displayed opposing depth existed before the wave;
- which price levels disappeared or changed;
- whether executions explain the observed depth reduction;
- whether best prices and spread moved;
- whether liquidity refilled and how quickly;
- whether price impact persisted or faded.

This changes the claim from:

```text
Large buyer detected
```

to a defensible statement such as:

```text
A large aggressive-buy execution wave consumed substantial displayed offer depth,
swept multiple price levels, and was followed by limited immediate refill.
```

---

## 3. Data Available Today

## 3.1 Running trade

The current wildcard websocket path provides parsed execution rows containing symbol, price, volume, aggressor side, and browser receipt time. Existing Net Pressure code aggregates these into rolling 1m/5m/15m/session statistics and inferred large/small execution waves.

Current limitations remain:

- no proven parent-order ID;
- no proven beneficial-owner identity;
- source event time and upstream sequence semantics are not yet preserved;
- persisted timestamps currently lose sub-second precision;
- browser-owned collection does not guarantee complete sessions.

## 3.2 Realtime orderbook websocket

The repository already supports Stockbit orderbook subscriptions and parses messages shaped as:

```text
#O|SYMBOL|SIDE|price;orderCount;volumeShares|...
```

The supplied BRMS BID fixture includes:

- 43 valid price levels;
- best bid `590;256;2890300`;
- 8,317 calculated orders;
- 213,484,400 calculated shares;
- a trailer whose declared order and share totals match the calculated totals;
- two timestamp-shaped protobuf fields;
- neutral numeric metadata fields whose semantics remain unknown.

Until sequential frames are studied, the decoder must not call unknown fields a sequence, snapshot version, exchange timestamp, or status.

## 3.3 Order queue

The REST endpoint returns order details for one symbol, side, price, board, and open-order status. Existing UI samples best bid and best offer queue details.

Queue data is **not a realtime event stream**. It is asynchronous and interval-censored:

- the book may change during the request;
- orders may be added, executed, moved, or cancelled between samples;
- a snapshot cannot prove spoofing or cancellation intent;
- signal-triggered samples are selection-biased unless controls are also sampled.

Queue data is therefore an optional structural modifier, never the primary source of execution truth.

---

## 4. Required Terminology

Preferred terms:

```text
Execution wave
Liquidity interaction episode
Displayed depth
Displayed-liquidity depletion
Refill / replenishment proxy
Book resiliency
Unexplained displayed-liquidity withdrawal
Queue concentration
Queue fragmentation
Display anomaly / size-age outlier
Reconstruction confidence
Data quality
```

Avoid unsupported claims:

```text
Whale = institution
Queue wall = informed participant
Large queue = smart money
Recent large order = fake order
Disappearing liquidity = proven cancellation
Refill = proven iceberg
Grouped executions = one parent order
Static queue snapshot = spoofing proof
Structural score = probability of profit
```

---

## 5. Core Research Object

Conceptual schema:

```ts
type LiquidityInteractionEpisode = {
  episodeId: string;
  symbol: string;
  side: "BUY" | "SELL";
  startedAt: number;
  endedAt: number;

  tradeWave: {
    rowCount: number;
    totalLots: number;
    totalValue: number;
    vwap: number;
    durationMs: number;
    priceLevelCount: number;
    reversalCount: number;
    relativeSize: number | null;
    reconstructionConfidence: "LOW" | "MEDIUM" | "HIGH";
  };

  bookBefore: {
    bestBid: number;
    bestOffer: number;
    spreadTicks: number;
    bidDepthTop1: number;
    offerDepthTop1: number;
    bidDepthTop3: number;
    offerDepthTop3: number;
    imbalanceTop1: number | null;
    imbalanceTop3: number | null;
    sourceAgeMs: number;
  };

  bookResponse: {
    opposingDepthReductionLots: number | null;
    executedToDepthRatio: number | null;
    levelsSwept: number;
    bestPriceMovedTicks: number;
    spreadChangeTicks: number;
    refillRatio1s: number | null;
    refillRatio5s: number | null;
    refillRatio15s: number | null;
    refillLatencyMs: number | null;
    midpointResponseBps: number | null;
    unexplainedWithdrawalLots: number | null;
  };

  queueContext: {
    available: boolean;
    snapshotAgeMs: number | null;
    rowCount: number | null;
    largestOrderShare: number | null;
    top3OrderShare: number | null;
    concentrationHhi: number | null;
    fragmentation: number | null;
    aggregateConsistency: number | null;
  };

  state:
    | "SUCCESSFUL_TAKING"
    | "ABSORBED"
    | "RESILIENT_BOOK"
    | "LIQUIDITY_VACUUM"
    | "UNEXPLAINED_WITHDRAWAL"
    | "EXHAUSTING"
    | "INCONCLUSIVE";

  dataQuality: number;
  featureVersion: string;
  tradeClusterVersion: string;
  bookDecoderVersion: string;
  queueFeatureVersion: string | null;
};
```

This is a target research contract, not the first implementation payload.

---

## 6. Primary Alpha Hypotheses

## 6.1 Successful liquidity taking

```text
abnormal aggressive flow
+ high executed volume relative to opposing displayed depth
+ multiple opposing levels depleted or swept
+ best prices move in the flow direction
+ limited immediate refill
+ aligned midpoint/microprice response
```

Hypothesis: successful removal of displayed liquidity predicts short-horizon continuation better than trade flow alone.

## 6.2 Absorbed aggression

```text
large aggressive flow
+ weak price response
+ repeated opposing-side refill
+ stable best price/spread
+ weak or opposing midpoint response
```

Hypothesis: strong execution flow that fails to alter liquidity state filters failed continuation and may provide exit/risk intelligence.

## 6.3 Liquidity vacuum

```text
modest execution size
+ shallow opposing depth
+ multiple levels swept
+ disproportionate price impact
+ slow depth recovery
```

Hypothesis: relative flow-to-depth and book resiliency explain movement better than nominal flow alone.

## 6.4 Unexplained displayed-liquidity withdrawal

```text
displayed opposing depth falls
- executions that can explain the reduction
= unexplained withdrawal proxy
```

This may reflect cancellation, order movement, missing frames, or timing mismatch. It is usable only with strong timestamp, ordering, and coverage quality and must never be labeled proven cancellation.

## 6.5 Queue structure as modifier

Hypothesis: concentrated and fragmented queues with equal displayed volume respond differently to execution pressure. Candidate features include row count, largest-order share, top-three share, size dispersion, HHI concentration, age distribution, snapshot freshness, and consistency with aggregate book depth.

---

## 7. Research Feature Sets and Ablation

### T — Tradebook only

- execution-wave size and coherence;
- flow surprise;
- large participation;
- persistence and acceleration;
- execution price path;
- price-response efficiency.

### T+B — Tradebook plus realtime book

Add:

- spread and depth imbalance;
- pre-wave opposing depth;
- executed-to-depth ratio;
- displayed-depth reduction;
- levels swept;
- best-price shift;
- refill and latency;
- book resiliency;
- midpoint/microprice response;
- unexplained withdrawal proxy.

### T+B+Q — Tradebook, book, and queue

Add only for sufficiently fresh, complete queue snapshots:

- concentration;
- fragmentation;
- largest/top-three order share;
- order-size and age distribution;
- queue/book aggregate consistency.

Primary research questions:

```text
Does T+B produce stable out-of-sample lift over T after costs?
Does T+B+Q add stable lift over T+B?
```

If queue features fail to add lift, queue remains an explanatory inspector and is excluded from the production scoring path.

---

## 8. Coverage and Sampling Design

## 8.1 Tradebook

Collect the broad wildcard feed independently of the UI with complete-session coverage metrics.

## 8.2 Orderbook

Begin with a fixed research panel declared before market open and stratified by liquidity. Fixed pre-event coverage is required because subscribing only after a signal loses the pre-wave state and introduces selection bias.

A dynamic candidate panel may later support product monitoring, but primary research must distinguish it from the fixed panel.

## 8.3 Queue

Use controlled sampling with an explicit capture reason:

```text
PERIODIC_RESEARCH
SIGNAL_TRIGGERED
MATCHED_CONTROL
MANUAL_INSPECTION
```

Each sample must record request/response time, related book time, target price/side, pagination/completeness, aggregate consistency, and snapshot age. Signal-triggered queue samples must not be compared to periodic controls as though they were sampled identically.

---

## 9. Labels and Alpha Standard

## 9.1 Microstructure labels

Use 5s, 15s, 30s, 60s, and 5m horizons to test whether the episode reads immediate market response correctly:

- midpoint return;
- microprice change where available;
- best bid/offer movement;
- spread-adjusted movement;
- favorable/adverse midpoint excursion;
- depth and spread recovery time.

## 9.2 Executable alpha label

Primary decision label remains:

```text
30-minute net return after fees and liquidity-adjusted slippage
```

Microstructure correctness is not sufficient if the move cannot cover transaction costs. Results must also be compared with matched controls and simple baselines at the same symbol/time/liquidity conditions.

## 9.3 Promotion gates

No feature family is promoted until it has:

- complete and quality-gated source intervals;
- immutable versioned features and labels;
- time-ordered out-of-sample testing;
- net positive results after costs;
- positive lift over simpler models;
- stable results across folds and reasonable parameters;
- no concentration in one symbol or day;
- enough distinct events, days, and symbols;
- documented capacity and latency constraints.

---

## 10. Build Phases

### Phase 0 — Feed contracts and honest terminology

- preserve orderbook protobuf metadata with neutral field names;
- parse and verify orderbook aggregate trailers;
- add real payload fixtures;
- add bounded sequential diagnostics to the existing orderbook page;
- rename sampled queue claims away from fake/spoofing/smart-money terminology.

### Phase 1 — Replayable data foundation

- extend raw trade retention;
- preserve millisecond source/receipt/ingest times;
- build supervised collectors and coverage ledgers;
- determine orderbook snapshot/delta and reconnect semantics;
- size raw depth storage before finalizing its schema.

### Phase 2 — Deterministic multi-stream engine

- use one explicit event-time/watermark engine for live and replay;
- reconstruct trade waves and per-side book state;
- quality-gate stale, incomplete, or sequence-gap intervals.

### Phase 3 — T baseline

- complete Execution Wave V2;
- persist immutable trade-only events and outcomes;
- establish the trade-only benchmark.

### Phase 4 — T+B liquidity interaction

- construct pre/post book states;
- derive depletion, sweep, refill, resiliency, and impact features;
- persist versioned liquidity episodes.

### Phase 5 — T+B+Q queue ablation

- add controlled queue snapshots and structural features;
- exclude stale/inconsistent samples;
- evaluate incremental lift separately.

### Phase 6 — Empirical decision interface

- show structural state, raw evidence, freshness, and data quality;
- expose empirical expectancy only above sample gates;
- keep structural conviction separate from observed probability.

---

## 11. Immediate First Build

The first implementation slice is deliberately diagnostic:

1. decode and retain neutral protobuf envelope metadata;
2. parse the orderbook trailer and validate aggregates;
3. turn the supplied BRMS frame into a regression fixture;
4. add a query-gated bounded diagnostic inspector to the existing orderbook page;
5. replace overclaiming order-queue terminology;
6. capture enough sequential evidence to determine source timestamp, snapshot/delta, identifier, and reconnect semantics.

No new alpha score or raw orderbook persistence table is finalized in this slice. Trustworthy data contracts precede feature engineering.

---

## 12. Final Position

The system's intended advantage is not access to secret data. It is reading accessible market data more rigorously:

```text
Tradebook detects executed pressure.
Realtime orderbook shows how displayed liquidity responds.
Sampled queue explains how one displayed level is structured.
Outcomes determine whether the interpretation is alpha.
```

The strongest candidate hypothesis is that **successful liquidity taking and failed/absorbed aggression contain more predictive information than nominal trade flow or static orderbook imbalance alone**. That remains a hypothesis until the T vs T+B vs T+B+Q experiment proves incremental, executable, out-of-sample lift.
