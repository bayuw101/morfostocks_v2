# 04 — Graph Schema

## Purpose and Boundary

The graph provides relational memory for retrieval, research, and optional graph-derived model features. It is a rebuildable projection of authoritative point-in-time stores.

It must not:

- become the source of truth for raw numeric market rows;
- be required for the first tabular learning baseline;
- expose a current relationship to a historical model observation unless it was available then;
- turn an AI-extracted claim into a verified fact automatically.

## Common Provenance Contract

Every temporal node or edge should carry the applicable fields:

```ts
{
  observedAt,
  availableAt,
  validFrom,
  validTo,
  sourceType: "raw" | "derived" | "inferred" | "ai_generated",
  verificationStatus: "verified" | "reviewed" | "unreviewed" | "rejected",
  confidence,
  sourceRef,
  derivationVersion,
  graphSnapshotVersion
}
```

`confidence` describes uncertainty; it does not upgrade an inference into a fact.

## Entity Nodes

### Stock

```ts
{
  label: "Stock",
  stockId,
  symbol,
  name,
  sector,
  industry,
  listingDate,
  delistingDate,
  isActive
}
```

### Broker

```ts
{
  label: "Broker",
  brokerId,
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
  investorId,
  displayName,
  normalizedKey,
  localForeignCode,
  type
}
```

### Sector and Theme

```ts
{
  label: "Sector" | "Theme",
  entityId,
  name,
  description,
  taxonomyVersion
}
```

### Document and Claim

```ts
{
  label: "Document",
  documentId,
  title,
  publishedAt,
  availableAt,
  sourceRef,
  checksum
}
```

```ts
{
  label: "Claim",
  claimId,
  text,
  extractionConfidence,
  verificationStatus,
  availableAt,
  sourceSpanRef
}
```

## Market-state Nodes

### Signal

```ts
{
  label: "Signal",
  signalId,
  symbol,
  type,
  direction,
  strength,
  asOf,
  window,
  availableAt,
  derivationVersion
}
```

Subtypes may include `MarketSignal`, `OwnershipSignal`, and `FundamentalSignal`, but they share the same provenance contract.

### Risk

```ts
{
  label: "Risk",
  riskId,
  type,
  severity,
  description,
  confidence,
  asOf,
  validUntil
}
```

### RegimeSnapshot

```ts
{
  label: "RegimeSnapshot",
  regimeId,
  asOf,
  horizon,
  marketRegime,
  volatilityState,
  breadthState,
  derivationVersion
}
```

### ObservationRef

The graph may store a lightweight reference to a model observation, but not the full dense feature vector.

```ts
{
  label: "ObservationRef",
  observationId,
  symbol,
  decisionTs,
  horizon,
  datasetVersion
}
```

### Prediction

```ts
{
  label: "Prediction",
  predictionId,
  predictedAt,
  profile,
  horizon,
  expectedExcessReturn,
  probabilityOutperform,
  expectedMaxDrawdown,
  uncertainty,
  rank,
  modelVersion
}
```

### Thesis

```ts
{
  label: "Thesis",
  thesisId,
  symbol,
  profile,
  createdAt,
  stance,
  confidence,
  summary,
  validUntil,
  authorType
}
```

## Edge Types

### Stable and Time-bounded Entity Relations

```txt
(:Stock)-[:BELONGS_TO {validFrom, validTo, taxonomyVersion}]->(:Sector)
(:Stock)-[:EXPOSED_TO {validFrom, validTo, confidence}]->(:Theme)
(:Stock)-[:SUPPLIES {validFrom, validTo, sourceRef}]->(:Stock)
(:Stock)-[:CUSTOMER_OF {validFrom, validTo, sourceRef}]->(:Stock)
(:Stock)-[:SIMILAR_TO {asOf, score, reasons, modelVersion}]->(:Stock)
```

### Market and Ownership Relations

```txt
(:Signal)-[:ABOUT]->(:Stock)
(:Signal)-[:SUPPORTED_BY]->(:Broker)
(:Signal)-[:PART_OF_CONTEXT]->(:RegimeSnapshot)
(:Broker)-[:ACCUMULATED {asOf, window, netValue, strength}]->(:Stock)
(:Broker)-[:DISTRIBUTED {asOf, window, netValue, strength}]->(:Stock)
(:Investor)-[:HOLDS {snapshotDate, availableAt, shares, percentage}]->(:Stock)
(:Investor)-[:CHANGED_POSITION {snapshotDate, availableAt, sharesDelta, direction}]->(:Stock)
```

### Evidence and Claim Relations

```txt
(:Document)-[:CONTAINS]->(:Claim)
(:Claim)-[:ABOUT]->(:Stock)
(:Claim)-[:SUPPORTS]->(:Theme)
(:Claim)-[:CONTRADICTS]->(:Claim)
(:Claim)-[:INDICATES_RISK]->(:Risk)
```

Only reviewed/verified claim edges may be treated as factual evidence. Unreviewed claims remain retrievable but visibly untrusted.

### Observation, Prediction, and Thesis Relations

```txt
(:ObservationRef)-[:ABOUT]->(:Stock)
(:ObservationRef)-[:HAS_CONTEXT]->(:RegimeSnapshot)
(:Prediction)-[:PREDICTS_FOR]->(:ObservationRef)
(:Prediction)-[:SUPPORTED_BY]->(:Signal)
(:Prediction)-[:CONTRADICTED_BY]->(:Signal)
(:Prediction)-[:SUBJECT_TO]->(:Risk)
(:Thesis)-[:ABOUT]->(:Stock)
(:Thesis)-[:BASED_ON]->(:Prediction)
(:Thesis)-[:SUPPORTED_BY]->(:Claim)
(:Thesis)-[:INVALIDATED_BY]->(:Signal)
```

Evidence edges attached to predictions describe post-hoc retrieved support/contradiction; they must not falsely imply that every cited item was a causal model feature.

## Point-in-time Graph Snapshots

For training observation at time `t`, include only nodes/edges satisfying:

```txt
availableAt <= t
AND validFrom <= t
AND (validTo IS NULL OR validTo > t)
```

Each exported training subgraph or embedding must record:

```ts
{
  observationId,
  graphSnapshotVersion,
  cutoffTime,
  neighborPolicyVersion,
  encoderVersion,
  nodeCount,
  edgeCount,
  checksum
}
```

Never build historical embeddings from the current full graph and assume they are point-in-time safe.

## Learnable Graph Representations

Use graph information progressively:

1. deterministic aggregates such as peer breadth and related-stock strength;
2. unsupervised embeddings trained on leakage-safe snapshots;
3. supervised graph encoders or temporal GNNs only after simpler features prove useful;
4. retrieval subgraphs for the LLM, independent of whether graph embeddings improve prediction.

Graph-derived features must be ablated during evaluation. If they do not improve out-of-sample ranking, the graph may remain valuable for explanation and research without being forced into the predictive path.

## Identity, Idempotency, and Deletion

- Use stable internal IDs; symbols and names are mutable aliases.
- Make sync operations idempotent by business key plus version.
- Preserve tombstones for delisted entities and withdrawn claims.
- Never merge investors or companies solely by fuzzy name without a reviewed alias decision.
- Rebuild derived graph projections from authoritative stores when consistency is uncertain.
