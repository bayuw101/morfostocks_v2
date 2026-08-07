# 01 — Vision

## Goal

Build a **Market Knowledge Neuron**: a multi-layer knowledge system that helps AI reason about IDX emitents and identify the best candidates for a given investment/trading profile.

The system must answer not only:

> Which stocks rank highest?

But also:

> Why? What evidence supports it? What contradicts it? What is stale? What is missing?

## Non-goals

- Do not replace raw market databases with a graph database.
- Do not put every candle, tick, or raw broker row into the graph.
- Do not make ownership the main discovery signal because ownership is monthly.
- Do not let AI make unsupported claims without evidence references.

## Multi-speed Reasoning

Market data moves at different speeds. The neuron must model that explicitly.

| Speed | Sources | Role |
|---|---|---|
| Fast: intraday/daily | broker flow, trade flow, net pressure, price, volume, liquidity | candidate discovery |
| Medium: weekly | 5D/10D/20D aggregates, trend, sector rotation | setup confirmation |
| Slow: monthly | ownership >1%, holder changes | conviction/risk confirmation |
| Deep: quarterly/yearly/unstructured | fundamentals, reports, public expose, notes, news | thesis/context |

## Reasoning Philosophy

The best emitent is where:

```txt
fast signal is strong
+ medium trend confirms
+ liquidity is sufficient
+ risk is acceptable
+ fundamentals are not broken
+ ownership/context supports or at least does not contradict
```

## Expected AI Output

Example:

```txt
Top candidate: AADI
Profile: smart_money
Score: 82
Confidence: 0.73

Evidence:
1. Broker accumulation 5D is strong.
2. Net pressure is positive while price remains near base.
3. Latest ownership has no major holder exit.
4. Sector peers show improving flow.

Risks:
1. Commodity exposure.
2. Price needs breakout confirmation.
3. Fundamental context incomplete.

Verdict:
Watchlist. Prefer entry on confirmed breakout.
```
