# Morfostocks Knowledge Neuron Plan

This folder defines the plan for building a market knowledge graph / neuron system for AI-assisted stock reasoning.

Goal: help AI reason about the best IDX emitents using multi-speed data, explainable evidence, and auditable signals.

## Documents

1. [Vision](./01-vision.md)
2. [Architecture](./02-architecture.md)
3. [Data Layers](./03-data-layers.md)
4. [Graph Schema](./04-graph-schema.md)
5. [Scoring Profiles](./05-scoring-profiles.md)
6. [Roadmap](./06-roadmap.md)
7. [Audit Checklist](./07-audit-checklist.md)

## Core Principle

Ownership data is monthly and must not be the primary discovery signal. The system should discover candidates from fast market behavior, then use ownership, fundamentals, and documents as confirmation/context.

```txt
Fast market data discovers candidates.
Graph connects context.
Ownership confirms conviction.
Fundamentals filter quality/risk.
Graphify enriches qualitative understanding.
Obsidian preserves thesis memory.
```
