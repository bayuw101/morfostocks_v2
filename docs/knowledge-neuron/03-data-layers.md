# 03 — Data Layers

## Design Goal

The data layer must make every historical model input reconstructable exactly as it was knowable at a chosen decision timestamp. It serves both live inference and offline learning without allowing future information to leak into the past.

## Time Semantics

Every time-varying fact must preserve these timestamps where applicable:

| Field | Meaning |
|---|---|
| `event_time` | When the economic or market event occurred |
| `period_end` | End of the reported accounting/ownership period |
| `published_at` | When the source publicly released the information |
| `available_at` | Earliest timestamp Morfostocks could legally and technically use it |
| `ingested_at` | When Morfostocks stored the record |
| `superseded_at` | When a correction/revision replaced the version |

The point-in-time inclusion rule is:

```txt
available_at <= decision_ts
AND (superseded_at IS NULL OR superseded_at > decision_ts)
```

`period_end` or `snapshot_date` alone must never be used as the availability timestamp.

## Layer 0 — Raw and Publication Ledger

Existing sources include:

- `app.stocks`
- `market.daily_ohlc`
- broker flow
- trade flow
- net pressure/order-book signals
- fundamentals
- `market.ownership_current`
- `market.ownership_changes`
- uploaded documents/research notes in future

Raw data remains source-of-truth and should be append-only where practical. Corrections create new versions; they do not rewrite historical knowledge silently.

Candidate metadata tables:

```txt
market.source_records
market.source_publication_events
market.data_revisions
market.ingestion_runs
```

Each usable record needs source identity, availability time, revision identity, and a stable business key.

## Layer 1 — Deterministic Feature Primitives

Compute versioned numeric primitives per stock and decision timestamp. These are model inputs, not investment conclusions.

Candidate tables/views:

```txt
market.stock_daily_features
market.broker_flow_features
market.net_pressure_features
market.ownership_features
market.fundamental_features
market.sector_rotation_features
market.relationship_features
```

Every row should include:

```ts
{
  symbol,
  asOf,
  featureSetVersion,
  sourceMaxAvailableAt,
  values,
  missingMask,
  qualityFlags,
  lineageIds
}
```

### Price and Liquidity Primitives

```ts
{
  close,
  return1d,
  return5d,
  return20d,
  relativeStrength5d,
  relativeStrength20d,
  volumeRatio20d,
  atrPct,
  turnoverValue20d,
  spreadProxy,
  distanceFromHigh,
  breakoutDistance
}
```

### Broker and Trade-flow Primitives

```ts
{
  window,
  netBuyValue,
  netLot,
  topBuyerConcentration,
  buyerPersistence,
  sellerPersistence,
  foreignNetFlow,
  pressureImbalance,
  priceImpactPerNetValue
}
```

### Ownership Primitives

Monthly and slow-moving:

```ts
{
  snapshotDate,
  availableAt,
  addedCount,
  removedCount,
  increasedCount,
  decreasedCount,
  concentration,
  largestHolderDelta,
  stalenessDays,
  historyLength
}
```

Do not encode “bullish” directly into every primitive. Preserve enough raw structure for a model to learn when an ownership change confirms, contradicts, or has no predictive meaning.

### Fundamental Primitives

```ts
{
  reportPeriod,
  availableAt,
  revenueGrowth,
  earningsGrowth,
  marginLevel,
  marginChange,
  leverage,
  interestCoverage,
  cashConversion,
  valuationMultiples,
  estimateRevision,
  restatementFlag
}
```

## Layer 2 — Point-in-time Neuron Observations

The main learning table is an observation store, not a table of final handcrafted scores.

Candidate table:

```txt
market.neuron_observations
```

Logical schema:

```ts
{
  observationId,
  symbol,
  decisionTs,
  exchangeSessionDate,
  horizon,
  profile,
  universePolicyVersion,
  featureSetVersion,

  marketRegime,
  sectorState,
  featureVector,
  featureMissingMask,
  relationFeatureVector,
  relationRefs,

  eligible,
  exclusionReasons,
  evidenceRefs,
  sourceMaxAvailableAt
}
```

Required invariants:

1. `sourceMaxAvailableAt <= decisionTs`.
2. One observation is immutable after its dataset version is frozen.
3. Missing values remain explicit through a missingness mask.
4. Features are normalized using parameters fitted only on the training window.
5. The same feature code and version are used for training and inference.
6. Universe membership is reconstructed historically, including delisted names.

## Layer 3 — Future Labels

Labels live in a separate table/namespace so they cannot accidentally enter inference payloads.

Candidate table:

```txt
market.neuron_labels
```

```ts
{
  observationId,
  labelSetVersion,
  entryPricePolicy,
  exitPricePolicy,
  returnHorizon,
  totalReturn,
  marketExcessReturn,
  sectorExcessReturn,
  maxDrawdown,
  maxRunup,
  realizedVolatility,
  didOutperformSector,
  outcomeAvailableAt
}
```

At inference time this object is absent. Training joins it only after `outcomeAvailableAt` and only inside an approved experiment dataset.

## Layer 4 — Deterministic Eligibility and Risk Gates

Eligibility is evaluated before ranking. A versioned policy should cover:

- active/listed status as of `decisionTs`;
- suspension and special-status rules;
- invalid or unmapped symbols;
- minimum history requirements;
- minimum tradability/liquidity requirements;
- stale or corrupt critical sources;
- profile-specific mandates.

Candidate tables:

```txt
market.universe_snapshots
market.eligibility_decisions
market.risk_flags
```

A model may predict risk, but it cannot override a hard exclusion rule. Soft risk estimates remain model inputs/outputs and influence profile utility.

## Layer 5 — Predictions, Ranking, and Shadow History

Persist every live or shadow prediction before its outcome is known.

```txt
market.model_predictions
market.ranking_runs
market.calibration_snapshots
```

```ts
{
  predictionId,
  observationId,
  predictedAt,
  modelVersion,
  probabilityOutperformSector,
  expectedExcessReturn,
  expectedMaxDrawdown,
  uncertainty,
  rawUtility,
  displayScore,
  rank,
  evidencePacketId
}
```

Predictions are immutable. Later outcomes are joined for monitoring; the original value is never overwritten.

## Layer 6 — Evidence and Discrete Signals

Discrete signals are useful for retrieval and explanation, but they should not discard the continuous primitives used for training.

Candidate table:

```txt
market.signals
market.evidence_items
market.evidence_packets
```

```ts
{
  id,
  symbol,
  asOf,
  type,
  direction,
  strength,
  confidence,
  sourceType,
  sourceRef,
  availableAt,
  derivationVersion,
  evidenceJson
}
```

An evidence packet must include supporting facts, contradictory facts, risks, missing data, freshness, and lineage. It must not expose future labels.

## Layer 7 — Graph Projection

Selected entities, reviewed relationships, time-bounded relation snapshots, evidence, risks, and theses are synchronized to the graph. The graph is derived from authoritative stores and can be rebuilt.

Graph-derived model features must be materialized with:

- `asOf`;
- graph snapshot/version;
- encoder/model version;
- leakage-safe neighbor construction;
- missing relation indicators.

## Layer 8 — Reasoning and Product Output

The reasoning layer retrieves:

1. eligible candidates and model predictions;
2. supporting and contradictory evidence;
3. comparable peers and relational context;
4. raw primitives when required;
5. prior thesis state and invalidation conditions.

The LLM may compare, summarize, and ask for follow-up checks. It may not alter facts, hide uncertainty, or present a prediction as guaranteed.

## Validated Current Data Status — Sector Rotation

Validation date: 2026-08-07.

Current data has enough raw material for a price/volume sector-rotation MVP, but sector rotation is not yet computed as a dedicated point-in-time feature.

### Stock Sector Coverage

From `app.stocks`:

| Metric | Count |
|---|---:|
| Total stocks | 1,006 |
| With sector | 907 |
| With industry | 907 |
| With sub-sector | 907 |
| Active stocks | 1,001 |
| Active stocks with sector (implied by current counts) | 902 |

Two denominators must not be mixed:

```txt
overall coverage = 907 / 1,006 = 90.16%
active coverage  = 902 / 1,001 = 90.11%
```

The active coverage value is inferred from the validated counts and must be replaced by one authoritative query before becoming a production metric.

### Known Data-quality Issues

- 99 active stocks have missing sector metadata.
- A suspicious symbol `1` exists in `app.stocks`.
- Missing-sector and invalid symbols must not silently enter sector aggregates.

Policy:

1. Exclude invalid symbols from feature generation.
2. Exclude missing-sector stocks from sector aggregates until enriched.
3. Track all excluded counts in every run.
4. Maintain a versioned override/mapping table where manual enrichment is required.

### Sector Rotation Feature MVP

Candidate table:

```txt
market.sector_rotation_features
```

Candidate primitives:

```ts
{
  sector,
  asOf,
  memberCount,
  eligibleMemberCount,
  excludedMissingSectorCount,
  excludedInvalidSymbolCount,
  equalWeightedReturn1d,
  equalWeightedReturn5d,
  equalWeightedReturn20d,
  volumeRatio20d,
  advancingCount,
  decliningCount,
  breadth,
  marketRelativeStrength1d,
  marketRelativeStrength5d,
  marketRelativeStrength20d
}
```

The previous weighted `rotation_score` remains useful only as a versioned baseline feature. Models should also receive its individual components so they can learn regime-dependent interactions. Later additions may include broker-flow, net-pressure, ownership confirmation, theme context, and graph relations after their point-in-time contracts are validated.

Frozen baseline formula:

```txt
BaselineSectorRotationScore =
  0.35 * normalized_relative_strength_5d
+ 0.25 * normalized_relative_strength_20d
+ 0.20 * normalized_breadth
+ 0.20 * normalized_volume_expansion
```

The normalization method, cross-sectional universe, clipping, and missing-member policy are part of the baseline version; without them, the formula is not reproducible.

## Storage and Partitioning

- Partition high-volume features and observations by session date.
- Store frozen experiment datasets as immutable Parquet snapshots with checksums.
- Keep JSON evidence for retrieval, but keep model features in typed columns/tensors.
- Use stable IDs for stocks, brokers, investors, sources, observations, datasets, and models.
- Never use current master data to overwrite historical entity or universe state.
