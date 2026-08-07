# 02 — Architecture

## Recommended Architecture

```txt
Postgres / ClickHouse raw data
        ↓
Feature Store
        ↓
Signal Builder
        ↓
Knowledge Graph DB
        ↓
Ranking Engine + GraphRAG Retriever
        ↓
AI Reasoning Agent
        ↓
Dashboard / Obsidian / Reports
```

## Recommended Tools

| Tool | Role |
|---|---|
| Postgres | operational/reference/fundamental/ownership data |
| ClickHouse | heavy time-series, broker/trade/net-pressure data |
| Neo4j or FalkorDB | graph relationships, traversal, evidence subgraphs |
| Graphify | unstructured documents, reports, notes, news |
| Obsidian | human-readable thesis memory and analyst journal |

## Why Not Obsidian as Core

Obsidian is useful for notes, but weak as a numeric market graph engine:

- not designed for thousands of dynamic market signals
- limited weighted graph querying
- weak time-series integration
- mostly markdown links, not typed evidence edges

Use Obsidian as an output/journal layer.

## Why Not Graphify as Core

Graphify is excellent for extracting semantic relationships from files, but market data is structured, high-volume, temporal, and quantitative.

Use Graphify for:

- annual reports
- public exposes
- research notes
- news/articles
- Obsidian notes

Do not use it as the primary database for raw market rows.

## Recommended First Backend

Start with **Neo4j local Docker** for exploration.

Later evaluate FalkorDB if production needs a lighter graph engine.

## Boundary Rule

Raw rows stay in SQL/ClickHouse. Graph stores only:

- entities
- relationships
- derived signals
- inferred links
- risks
- thesis/evidence nodes
