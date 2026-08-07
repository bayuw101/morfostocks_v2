# 03 — Data Layers

## Layer 1 — Raw Data

Existing Morfostocks sources:

- `app.stocks`
- OHLC/daily price data
- broker flow
- trade flow
- net pressure/orderbook signals
- fundamentals
- `market.ownership_current`
- `market.ownership_changes`
- uploaded documents/research notes in future

Raw data remains source-of-truth.

## Layer 2 — Feature Store

Create derived numeric features per stock/date/window.

Candidate tables/views:

```txt
market.stock_daily_features
market.broker_flow_features
market.net_pressure_features
market.ownership_features
market.fundamental_features
market.stock_feature_snapshots
```

### Price Features

Example fields:

```ts
{
  symbol,
  date,
  close,
  return1d,
  return5d,
  return20d,
  volumeRatio20d,
  atrPct,
  trendScore,
  breakoutScore,
  liquidityScore
}
```

### Broker Flow Features

```ts
{
  symbol,
  date,
  window,
  netBuyValue,
  netLot,
  topBuyerConcentration,
  accumulationScore,
  distributionScore,
  foreignFlowScore
}
```

### Ownership Features

Monthly, slow-moving:

```ts
{
  symbol,
  snapshotDate,
  addedCount,
  removedCount,
  increasedCount,
  decreasedCount,
  netHolderChangeScore,
  ownershipConvictionScore,
  concentrationScore,
  stalenessDays,
  stalenessPenalty
}
```

### Fundamental Features

```ts
{
  symbol,
  snapshotDate,
  qualityScore,
  valuationScore,
  growthScore,
  dividendScore,
  leverageRiskScore,
  earningsRiskScore
}
```

## Layer 3 — Signal Layer

Convert numeric features into auditable discrete signals.

Candidate table:

```txt
market.signals
```

Signal shape:

```ts
{
  id,
  symbol,
  type,
  direction,
  strength,
  confidence,
  date,
  window,
  sourceType,
  sourceTable,
  evidenceJson
}
```

## Layer 4 — Graph Layer

Sync selected signals/entities into graph DB.

## Layer 5 — Reasoning Layer

Ranking engine + AI agent retrieve:

1. candidate scores
2. supporting signals
3. contradictory signals
4. subgraph evidence
5. raw metrics when needed

## Validated Current Data Status — Sector Rotation

Validation date: 2026-08-07.

Current database has enough raw material to start a price/volume sector rotation MVP, but sector rotation is not yet computed as a dedicated feature/signal.

### Stock Sector Coverage

From `app.stocks`:

| Metric | Count |
|---|---:|
| Total stocks | 1,006 |
| With sector | 907 |
| With industry | 907 |
| With sub_sector | 907 |
| Active stocks | 1,001 |

Coverage: approximately **90.16%** have sector/industry/sub-sector metadata.

### Sector Distribution

| Sector | Stocks | Active |
|---|---:|---:|
| Barang Konsumen Non-Primer | 142 | 141 |
| Barang Konsumen Primer | 126 | 126 |
| Keuangan | 103 | 103 |
| `(missing)` | 99 | 99 |
| Barang Baku | 97 | 97 |
| Energi | 83 | 82 |
| Properti & Real Estat | 82 | 81 |
| Perindustrian | 62 | 62 |
| Infrastruktur | 58 | 57 |
| Teknologi | 41 | 41 |
| Transportasi & Logistik | 39 | 39 |
| Kesehatan | 39 | 39 |
| Others | 35 | 34 |

### Available Raw Tables

Postgres currently has:

```txt
market.daily_ohlc
app.stocks
app.brokers
```

No Postgres sector rotation feature table exists yet.

Missing currently:

```txt
market.sector_rotation_features
market.sector_signals
```

Broker flow sector rotation needs separate ClickHouse validation because broker/trade flow data does not appear as Postgres tables.

### Known Data Quality Issues

- 99 stocks have missing sector metadata.
- There is a suspicious stock symbol: `1`.
- Missing sector symbols should not silently pollute sector rotation scores.

Policy recommendation:

1. Exclude invalid symbols from sector rotation.
2. Exclude missing-sector stocks from sector-level aggregates until enriched.
3. Track excluded counts in every sector rotation run.
4. Later, enrich missing sectors via reference collector or manual mapping.

## Sector Rotation Feature MVP

Create a price/volume based sector rotation feature first, before broker-flow sector rotation.

Candidate table:

```txt
market.sector_rotation_features
```

Candidate fields:

```ts
{
  sector,
  date,
  memberCount,
  activeMemberCount,
  excludedMissingSectorCount,
  excludedInvalidSymbolCount,

  equalWeightedReturn1d,
  equalWeightedReturn5d,
  equalWeightedReturn20d,

  volumeRatio20d,
  advancingCount,
  decliningCount,
  breadthScore,

  marketReturn1d,
  marketReturn5d,
  marketReturn20d,
  relativeStrength1d,
  relativeStrength5d,
  relativeStrength20d,

  rotationScore,
  rotationRank
}
```

Initial formula:

```txt
rotation_score =
  0.35 * relative_strength_5d
+ 0.25 * relative_strength_20d
+ 0.20 * breadth_score
+ 0.20 * volume_expansion_score
```

Later add:

- broker flow sector score
- net pressure sector score
- ownership sector confirmation
- Graphify/theme context
