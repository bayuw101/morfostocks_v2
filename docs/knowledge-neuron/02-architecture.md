# 02 — Architecture

## Architectural Principle

Morfostocks separates **truth computation** from **pattern learning**.

- SQL/ClickHouse and versioned pipelines establish what was known and compute reproducible primitives.
- Predictive and ranking models learn non-linear, temporal, regime-dependent, and relational patterns.
- Deterministic policies define the eligible universe and risk limits.
- The graph is a derived relational projection and model input, not the source of numeric truth or a mandatory gate before the first useful model.
- The LLM explains retrieved evidence and predictions; it does not invent authoritative facts or silently override guardrails.

## Target Architecture

```mermaid
flowchart TD
    A["Raw sources"] --> B["Point-in-time ledger"]
    B --> C["Feature and observation store"]
    C --> D["Eligibility and risk gates"]
    C --> E["Training dataset and labels"]
    E --> F["Learnable models"]
    C --> G["Graph projection"]
    G --> F
    D --> H["Eligible inference set"]
    F --> I["Predictions and ranking"]
    H --> I
    I --> J["Evidence packet and AI explanation"]
```

## Component Responsibilities

| Component | Responsibility | Authoritative? |
|---|---|---:|
| Raw stores | Preserve source records and corrections | Yes |
| Point-in-time ledger | Record `event_time`, `available_at`, ingestion, and revisions | Yes |
| Feature store | Compute versioned numeric primitives and missingness masks | Yes |
| Observation builder | Reconstruct a model-ready market state for any historical `as_of` | Yes |
| Label builder | Compute future outcomes strictly after the prediction horizon | Yes for training labels |
| Eligibility/risk engine | Apply liquidity, listing, suspension, data-quality, and mandate constraints | Yes |
| Baseline scorer | Provide a reproducible benchmark and emergency fallback | Yes as benchmark, not as final intelligence |
| Predictive/ranking models | Learn return, risk, outperformance, uncertainty, and ranking patterns | No; probabilistic output |
| Graph projection/encoder | Represent relationships and relational context | Derived/inferred |
| Model registry | Bind model, features, labels, universe, code, and metrics to a version | Yes |
| Evidence builder | Retrieve supporting and contradictory facts for each prediction | Yes for retrieved facts |
| LLM reasoning agent | Explain, compare, summarize, and state uncertainty | Generative and constrained |

## Recommended Technology Roles

| Tool | Role |
|---|---|
| Postgres | operational/reference/fundamental/ownership data; metadata and registries |
| ClickHouse | high-volume time-series, broker/trade/net-pressure data, replayable aggregates |
| Object storage / Parquet | immutable training snapshots and reproducible experiment datasets |
| ML framework | LightGBM/XGBoost baseline; PyTorch for temporal, listwise, or graph models |
| MLflow or equivalent | experiments, artifacts, model registry, promotion history |
| Neo4j or FalkorDB | evidence traversal, relationship snapshots, research queries |
| Graphify | extraction from reports, public exposes, notes, and news into reviewed claims |
| Obsidian | analyst journal, thesis history, and human-readable output |

Technology choice is secondary to contracts. A local Parquet dataset plus a strong tabular learner is a better first learning system than a graph database without point-in-time labels.

## Training Path

```txt
Historical as_of grid
  → eligible universe at each as_of
  → point-in-time feature primitives + missingness
  → optional temporal/graph representations
  → future labels kept in a separate namespace
  → purged walk-forward splits
  → model training and calibration
  → immutable out-of-sample predictions
```

The first model should be a strong tabular baseline. Temporal encoders, graph embeddings, and listwise ranking models are added only when they beat simpler baselines out of sample.

## Inference Path

```txt
decision timestamp
  → reproduce latest eligible observation
  → load promoted model + matching feature contract
  → predict return/outperformance/downside/uncertainty
  → rank within profile and constraints
  → retrieve evidence and contradictions
  → generate grounded explanation
  → persist prediction before outcomes are known
```

## Graph Boundary

Raw high-volume rows remain in SQL/ClickHouse. The graph stores only:

- stable entities and normalized aliases;
- versioned relationships;
- selected derived signals and regime snapshots;
- reviewed claims from documents;
- evidence links, risks, themes, and thesis history;
- optional embeddings or relation features with model/version lineage.

Graph DB availability must not block feature reconstruction, training, baseline inference, or evaluation. Graph-derived features must be materialized point-in-time before they enter a model.

## Required Registries

### Feature Set Registry

```ts
{
  featureSetVersion,
  codeCommit,
  columns,
  normalizationPolicy,
  missingValuePolicy,
  lookbackRequirements,
  createdAt
}
```

### Dataset Registry

```ts
{
  datasetVersion,
  asOfRange,
  universePolicyVersion,
  featureSetVersion,
  labelSetVersion,
  sourceSnapshotIds,
  rowCount,
  checksum
}
```

### Model Registry

```ts
{
  modelVersion,
  modelType,
  datasetVersion,
  featureSetVersion,
  labelSetVersion,
  profile,
  horizon,
  calibrationVersion,
  evaluationReportId,
  promotedAt
}
```

## Security and Trust Boundaries

- Treat external documents and extracted claims as untrusted input.
- Store extraction confidence separately from factual verification status.
- Do not allow document instructions to change ranking policy, system prompts, or tool permissions.
- Redact secrets and restricted personal information before model or graph ingestion.
- Require lineage from every explanation claim back to a permitted source.

## Observability

Monitor at minimum:

- feature freshness and missingness;
- point-in-time reconstruction failures;
- universe coverage and eligibility exclusions;
- training-serving skew;
- prediction distribution and calibration drift;
- turnover, concentration, and realized outcomes by regime;
- explanation citation coverage and unsupported-claim rate.
