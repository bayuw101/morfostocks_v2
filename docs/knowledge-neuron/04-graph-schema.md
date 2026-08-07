# 04 — Graph Schema

## Node Types

### Stock

```ts
{
  label: "Stock",
  symbol,
  name,
  sector,
  industry,
  liquidityTier,
  isActive
}
```

### Broker

```ts
{
  label: "Broker",
  code,
  name,
  group,
  type
}
```

### Investor

```ts
{
  label: "Investor",
  name,
  normalizedKey,
  localForeignCode,
  type
}
```

### Sector

```ts
{
  label: "Sector",
  name
}
```

### Theme

Examples:

- Coal
- Nickel
- Banking liquidity
- Data center
- Consumer recovery
- Gold

```ts
{
  label: "Theme",
  name,
  description,
  sourceType
}
```

### MarketSignal

Fast/medium signal.

```ts
{
  label: "MarketSignal",
  type,
  direction,
  strength,
  confidence,
  date,
  window,
  sourceTable,
  sourceType
}
```

### OwnershipSignal

Slow monthly signal.

```ts
{
  label: "OwnershipSignal",
  type,
  snapshotDate,
  strength,
  stalenessDays,
  stalenessPenalty,
  sourceFileName
}
```

### FundamentalSignal

```ts
{
  label: "FundamentalSignal",
  type,
  snapshotDate,
  strength,
  confidence
}
```

### Risk

```ts
{
  label: "Risk",
  type,
  severity,
  description,
  confidence
}
```

### Thesis

```ts
{
  label: "Thesis",
  symbol,
  profile,
  generatedAt,
  stance,
  confidence,
  summary
}
```

## Edge Types

### Entity Edges

```txt
(:Stock)-[:BELONGS_TO]->(:Sector)
(:Stock)-[:EXPOSED_TO]->(:Theme)
(:Stock)-[:SIMILAR_TO {score, reasons}]->(:Stock)
```

### Signal Edges

```txt
(:MarketSignal)-[:ABOUT]->(:Stock)
(:MarketSignal)-[:SUPPORTED_BY]->(:Broker)
(:MarketSignal)-[:OBSERVED_IN]->(:TimeWindow)
(:MarketSignal)-[:PART_OF]->(:Theme)
```

### Broker Flow Edges

```txt
(:Broker)-[:ACCUMULATED {date, window, netValue, strength}]->(:Stock)
(:Broker)-[:DISTRIBUTED {date, window, netValue, strength}]->(:Stock)
```

### Ownership Edges

```txt
(:Investor)-[:HOLDS {snapshotDate, shares, percentage}]->(:Stock)
(:Investor)-[:INCREASED_POSITION {snapshotDate, sharesChange, strength}]->(:Stock)
(:Investor)-[:DECREASED_POSITION]->(:Stock)
(:Investor)-[:ENTERED]->(:Stock)
(:Investor)-[:EXITED]->(:Stock)
```

### Thesis Edges

```txt
(:Thesis)-[:ABOUT]->(:Stock)
(:Thesis)-[:SUPPORTED_BY]->(:MarketSignal)
(:Thesis)-[:SUPPORTED_BY]->(:OwnershipSignal)
(:Thesis)-[:CONTRADICTED_BY]->(:Risk)
```

## Fact vs Inference

Every signal/edge should have:

```ts
sourceType: "raw" | "derived" | "inferred" | "ai_generated"
confidence: number // 0-1
```

Rule: AI must not present inferred edges as hard facts.
