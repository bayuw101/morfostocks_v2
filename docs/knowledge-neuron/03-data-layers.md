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
