# Morfostocks Market Knowledge Neuron

This folder defines the product, data, learning, graph, evaluation, and delivery contracts for an AI-assisted IDX research system.

The goal is not to encode a universal formula for the “best stock.” The goal is to build a point-in-time market memory that models can learn from, use to rank research candidates for a specific profile and horizon, and explain with traceable evidence.

## Documents

1. [Vision](./01-vision.md)
2. [Architecture](./02-architecture.md)
3. [Data Layers](./03-data-layers.md)
4. [Graph Schema](./04-graph-schema.md)
5. [Learning and Ranking Profiles](./05-scoring-profiles.md)
6. [Roadmap](./06-roadmap.md)
7. [Audit Checklist](./07-audit-checklist.md)
8. [Learning and Evaluation Contract](./08-learning-evaluation-contract.md)

## Core Principle

> **Deterministic truth, learnable representation, probabilistic prediction, explainable evidence, deterministic guardrails.**

| Layer | Contract |
|---|---|
| Facts, timestamps, provenance | Deterministic and reproducible |
| Feature primitives | Deterministic and versioned |
| Representation and ranking | Learnable from historical observations |
| Prediction | Probabilistic, calibrated, and horizon-specific |
| Eligibility and risk limits | Deterministic and versioned |
| Explanation | Generative, but grounded only in retrieved evidence |

Ownership data is monthly and must not be the primary discovery signal. Fast market behavior discovers changing conditions; ownership, fundamentals, documents, sectors, and relationships provide confirmation or contradiction.

```txt
Fast data detects change.
Point-in-time evidence protects truth.
Models learn context and non-linear interactions.
Graph adds relational memory.
Risk gates constrain the candidate universe.
AI explains predictions, uncertainty, and invalidation conditions.
```

## Product Boundary

Morfostocks produces ranked research candidates, watchlists, and conditional setups. It does not autonomously execute trades, guarantee returns, or issue an unconditional `BUY` decision independent of horizon, risk profile, liquidity, and portfolio context.
