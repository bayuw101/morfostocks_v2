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
