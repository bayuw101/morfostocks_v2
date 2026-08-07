# 06 — Roadmap

## Phase 0 — Define Profiles and Audit Criteria

Deliverables:

- scoring profiles
- minimum liquidity filters
- risk definitions
- evidence requirements

Status: planning.

## Phase 1 — Feature Store MVP

Build feature generators before graph DB.

Deliverables:

```txt
src/features/market-features/
  price-features.ts
  broker-flow-features.ts
  net-pressure-features.ts
  ownership-features.ts
  fundamental-features.ts
```

Output tables/views:

```txt
market.stock_feature_snapshots
market.broker_flow_features
market.ownership_features
```

MVP features:

- broker flow 5D/20D accumulation score
- price trend/breakout score
- liquidity score
- ownership confirmation score
- basic fundamental risk score

## Phase 2 — Signal Layer

Deliverables:

```txt
src/features/market-signals/
  signal-types.ts
  build-signals.ts
  signal-repository.ts
```

Signals:

- broker accumulation
- broker distribution
- volume expansion
- breakout attempt
- base building
- liquidity improvement
- ownership support
- ownership warning
- fundamental risk

## Phase 3 — Ranking Engine MVP

Deliverables:

```txt
src/features/stock-ranking/
  scoring-profiles.ts
  rank-stocks.ts
  explain-score.ts
```

API:

```txt
POST /api/stock-radar/rank
```

Output:

```ts
{
  symbol,
  profile,
  score,
  confidence,
  evidence,
  risks,
  missingData
}
```

## Phase 4 — Graph DB Sync

Add Neo4j/FalkorDB after signal quality is proven.

Deliverables:

```txt
src/features/knowledge-graph/
  graph-client.ts
  graph-schema.ts
  sync-stocks.ts
  sync-signals.ts
  sync-ownership.ts
```

Command:

```bash
npm run graph:sync
```

## Phase 5 — Graph Reasoning Queries

Support questions:

- Which stocks have strong fast accumulation and no ownership warning?
- Which sectors are rotating?
- Which brokers are repeatedly accumulating related stocks?
- Which stocks have signal convergence across layers?
- Which candidates have contradictory risks?

## Phase 6 — Graphify Integration

Use Graphify for:

- annual reports
- public expose
- research notes
- news/articles
- Obsidian vault notes

Deliverables:

```txt
docs/research/
docs/company-reports/
graphify-out/
obsidian/morfostocks-vault/
```

## Phase 7 — AI Reasoning Agent

API:

```txt
POST /api/ai/stock-radar
```

Input:

```json
{
  "profile": "smart_money",
  "horizon": "swing_1w",
  "limit": 20,
  "question": "saham terbaik minggu ini apa?"
}
```

Agent flow:

1. Get ranked candidates.
2. Retrieve graph subgraph.
3. Pull raw metrics.
4. Build evidence packet.
5. Generate explanation with citations.
6. Optionally write thesis note to Obsidian.

## Phase 1A — Stock Reference Cleanup

This phase must happen before sector rotation is trusted.

Validated issues:

- 99 active stocks have missing sector metadata.
- Suspicious invalid symbol `1` exists in `app.stocks`.

Deliverables:

1. Invalid symbol audit query.
2. Cleanup or quarantine policy for invalid symbols.
3. Missing-sector report.
4. Optional manual mapping file:

```txt
docs/reference/stock-sector-overrides.md
```

Acceptance criteria:

- invalid symbol count is known and excluded from feature generation
- missing-sector count is reported per run
- sector rotation builder does not silently include `(missing)` as a normal sector

## Phase 1B — Sector Rotation MVP

Build sector rotation from `market.daily_ohlc + app.stocks` first.

Do not wait for graph DB.

Deliverables:

```txt
src/features/market-features/sector-rotation-features.ts
src/features/market-features/sector-rotation-repository.ts
```

Output:

```txt
market.sector_rotation_features
```

MVP metrics:

- equal-weighted sector return 1D/5D/20D
- relative strength vs market 1D/5D/20D
- volume ratio 20D
- advancing/declining breadth
- breadth score
- rotation score
- rotation rank
- excluded missing-sector count
- excluded invalid-symbol count

Initial rotation formula:

```txt
rotation_score =
  0.35 * relative_strength_5d
+ 0.25 * relative_strength_20d
+ 0.20 * breadth_score
+ 0.20 * volume_expansion_score
```

Acceptance criteria:

- daily reproducible sector ranking
- transparent excluded symbol counts
- no dependency on ownership data
- no dependency on graph DB
- query can explain why a sector ranks high

## Phase 1C — ClickHouse Flow Validation

Broker/trade/net-pressure flow appears to live outside Postgres. Validate ClickHouse schemas before adding flow-based sector rotation.

Questions:

- Which ClickHouse tables contain broker flow?
- Which contain trade flow / net pressure?
- Is symbol mapping clean?
- What dates/windows are available?
- Can flow be aggregated by sector reliably?

Deliverable:

```txt
docs/knowledge-neuron/clickhouse-flow-validation.md
```
