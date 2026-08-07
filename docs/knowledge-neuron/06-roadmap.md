# 06 — Roadmap

## Delivery Strategy

Build the learning loop before the full graph/agent experience:

```txt
truth contract
→ point-in-time observations and labels
→ deterministic baselines
→ learned tabular model
→ shadow inference and monitoring
→ graph/temporal enrichment
→ grounded AI research experience
```

The first milestone is not “AI recommends a stock.” It is “a historical decision can be replayed, predicted, evaluated, and explained without leakage.”

## Phase 0 — Freeze the Product and Evaluation Contract

Recommended first MVP profile: `swing_setup` with a 20-trading-day horizon.

Deliverables:

- profile, horizon, and benchmark definition;
- decision timestamp and entry/exit price policy;
- historical universe and eligibility policy;
- label definitions;
- cost and slippage assumptions;
- walk-forward split policy;
- model promotion criteria;
- output and product-boundary contract.

Primary document: [Learning and Evaluation Contract](./08-learning-evaluation-contract.md).

Acceptance criteria:

- one observation has one unambiguous `decisionTs`;
- no label is available inside an inference payload;
- “best” is defined relative to profile, horizon, and objective;
- candidate output is not presented as unconditional personalized advice.

## Phase 1 — Point-in-time Source Foundation

### Phase 1A — Stock Reference and Universe Cleanup

Validated issues:

- 99 active stocks have missing sector metadata;
- suspicious invalid symbol `1` exists in `app.stocks`.

Deliverables:

```txt
docs/reference/stock-universe-policy.md
docs/reference/stock-sector-overrides.md
src/features/market-data/build-universe-snapshot.ts
```

Acceptance criteria:

- historical listing/active status is reproducible;
- delisted names are retained for historical training;
- invalid symbol count and excluded reason are reported;
- missing-sector count is reported per run;
- `(missing)` is never silently treated as a real sector.

### Phase 1B — Availability and Revision Ledger

Deliverables:

```txt
market.source_publication_events
market.data_revisions
market.ingestion_runs
src/features/market-data/point-in-time-reader.ts
```

Acceptance criteria:

- fundamentals and ownership preserve `published_at`/`available_at`;
- revised records do not rewrite prior knowledge;
- any raw fact can be queried “as known at time T”;
- source-to-feature lineage is testable.

### Phase 1C — ClickHouse Flow Validation

Validate broker/trade/net-pressure sources before using them in a model.

Questions:

- Which tables contain broker, trade, and pressure data?
- What timestamps represent event versus availability?
- Is symbol/broker mapping historically stable?
- What dates and windows are complete?
- Can flows be replayed and aggregated by sector without future data?

Deliverable:

```txt
docs/knowledge-neuron/clickhouse-flow-validation.md
```

## Phase 2 — Feature and Observation Store

Deliverables:

```txt
src/features/market-features/
  price-features.ts
  liquidity-features.ts
  broker-flow-features.ts
  net-pressure-features.ts
  ownership-features.ts
  fundamental-features.ts
  sector-rotation-features.ts

src/features/neuron-dataset/
  build-observations.ts
  build-labels.ts
  freeze-dataset.ts
  validate-point-in-time.ts
```

Output:

```txt
market.neuron_observations
market.neuron_labels
market.universe_snapshots
market.eligibility_decisions
immutable Parquet experiment snapshots
```

### Sector Rotation MVP

Start with price/volume sector state from `market.daily_ohlc + app.stocks`. Do not wait for graph DB or monthly ownership.

Primitives:

- equal-weighted sector return 1D/5D/20D;
- market-relative strength 1D/5D/20D;
- volume ratio 20D;
- advancing/declining breadth;
- eligible, excluded, and missing member counts.

Retain the original weighted rotation formula only as a baseline derived feature. Models receive the component primitives too.

Acceptance criteria:

- historical observations replay exactly by `asOf`;
- `sourceMaxAvailableAt <= decisionTs` for every row;
- feature code is shared between training and inference;
- missingness is explicit;
- labels use a documented future entry/exit policy;
- frozen datasets have registry records and checksums.

## Phase 3 — Deterministic Baselines and Evaluation Harness

Deliverables:

```txt
src/features/stock-ranking/baselines/
  weighted-score.ts
  momentum-rank.ts
  sector-neutral-rank.ts

src/features/model-evaluation/
  walk-forward-splits.ts
  portfolio-simulator.ts
  calibration-metrics.ts
  evaluation-report.ts
```

Acceptance criteria:

- original weighted formula is fully specified, including normalization and missing values;
- walk-forward evaluation is purged/embargoed where overlapping labels require it;
- results include costs, turnover, drawdown, concentration, and coverage;
- metrics are broken down by year, regime, sector, and liquidity tier;
- baseline predictions are immutable and reproducible.

## Phase 4 — First Learnable Model

Start with a tabular learner before a GNN or LLM-based ranker.

Deliverables:

```txt
src/features/market-models/
  train-tabular-ranker.py
  predict-tabular-ranker.py
  calibrate-predictions.py
  feature-importance-report.py
```

Prediction heads:

- probability of sector outperformance;
- expected sector excess return;
- expected maximum drawdown;
- uncertainty/out-of-distribution indicator.

Acceptance criteria:

- model beats frozen baselines on declared primary and risk metrics out of sample;
- performance is not concentrated in one short period or tiny liquidity segment;
- probability outputs are calibrated or clearly labeled uncalibrated;
- ablations show which data layers add incremental value;
- training run, dataset, code, feature set, and model artifacts are registered.

## Phase 5 — Model Registry, Inference, and Shadow Mode

Deliverables:

```txt
market.model_registry
market.model_predictions
market.ranking_runs

POST /api/stock-radar/rank
```

Example output:

```ts
{
  symbol,
  asOf,
  profile,
  horizon,
  predictions,
  rank,
  displayScore,
  uncertainty,
  evidence,
  contradictions,
  risks,
  missingData,
  modelVersion,
  featureSetVersion
}
```

Acceptance criteria:

- every live prediction is written before its outcome is known;
- training-serving skew checks pass;
- model fallback is defined;
- drift and data-freshness alerts exist;
- model runs in shadow mode for a declared period before promotion;
- promotion and rollback preserve version history.

## Phase 6 — Signal and Evidence Layer

Deliverables:

```txt
src/features/market-signals/
  signal-types.ts
  build-signals.ts
  signal-repository.ts

src/features/evidence/
  build-evidence-packet.ts
  retrieve-contradictions.ts
  validate-citations.ts
```

Evidence packet requirements:

- point-in-time supporting facts;
- contradictory facts;
- stale and missing-data flags;
- source and derivation lineage;
- model output and uncertainty drivers;
- no future outcomes.

## Phase 7 — Graph Projection and Relational Learning

Add Neo4j/FalkorDB after point-in-time features, labels, and baseline model quality are proven.

Deliverables:

```txt
src/features/knowledge-graph/
  graph-client.ts
  graph-schema.ts
  sync-entities.ts
  sync-relations.ts
  sync-evidence.ts
  export-point-in-time-subgraph.ts
```

Progression:

1. research and evidence traversal;
2. deterministic peer/neighbor aggregates;
3. leakage-safe graph embeddings;
4. temporal GNN/listwise ranker only after ablation evidence.

Acceptance criteria:

- graph is rebuildable and writes are idempotent;
- temporal edges have availability and validity bounds;
- historical subgraphs exclude future relationships;
- graph features improve out-of-sample metrics or remain explanation-only;
- graph outage does not block core tabular inference.

## Phase 8 — Document Intelligence and Thesis Memory

Use Graphify or equivalent extraction for:

- annual reports;
- public exposes;
- research notes;
- news/articles;
- Obsidian thesis history.

Deliverables:

```txt
docs/research/
docs/company-reports/
graphify-out/
obsidian/morfostocks-vault/
```

Acceptance criteria:

- document publication and availability times are preserved;
- claim extraction and factual verification are distinct states;
- untrusted documents cannot alter policy or prompts;
- source spans remain traceable;
- revised/withdrawn claims remain historically auditable.

## Phase 9 — Grounded AI Reasoning Agent

API:

```txt
POST /api/ai/stock-radar
```

Input:

```json
{
  "profile": "swing_setup",
  "horizon": "20_trading_days",
  "limit": 20,
  "question": "Emiten mana yang paling menarik untuk diteliti minggu ini?"
}
```

Agent flow:

1. resolve profile, horizon, and decision time;
2. retrieve eligible persisted predictions;
3. retrieve evidence, contradictions, and relational context;
4. compare candidates and state uncertainty;
5. generate a cited research answer;
6. optionally write a versioned thesis note.

Acceptance criteria:

- no unsupported factual claims;
- prediction and explanation versions are visible;
- “interesting candidate” is distinguished from “suitable to buy”;
- entry/invalidation conditions are conditional and evidence-based;
- the agent cannot bypass eligibility or risk policy;
- abstention occurs when evidence or model coverage is inadequate.

## Phase 10 — Additional Profiles and Production Scaling

Only after one profile passes the learning/evaluation contract:

- add flow accumulation, momentum, quality, and dividend profiles;
- add profile-specific datasets and labels instead of reusing one score blindly;
- evaluate temporal/listwise/graph architectures;
- add online feature serving if latency requires it;
- formalize retraining cadence, challenger models, and drift response;
- evaluate portfolio-aware ranking separately from single-stock research ranking.

## Definition of Done for the First MVP

The MVP is complete only when it can:

1. replay any supported historical `asOf` without future data;
2. produce an eligible universe, feature observation, and label from registered contracts;
3. compare deterministic and learned models with purged walk-forward evaluation;
4. persist shadow predictions and later join realized outcomes;
5. rank candidates with return, downside, and uncertainty estimates;
6. explain a candidate using traceable supporting and contradictory evidence;
7. abstain or warn when the observation is stale, missing, or out of distribution;
8. reproduce a published result from dataset/model/version identifiers.
