# 01 — Vision

## Goal

Build a **Market Knowledge Neuron**: a point-in-time market memory that is easy for predictive models, graph models, and language models to consume and learn from.

For a declared profile and horizon, the system should:

1. construct the market state that was actually knowable at the decision time;
2. learn which combinations of signals and relationships historically preceded outperformance or unacceptable downside;
3. rank eligible IDX emitents probabilistically;
4. expose the evidence, uncertainty, contradictions, and invalidation conditions behind every result.

The system must answer more than:

> Which stocks rank highest?

It must also answer:

> For which horizon and profile? What future outcome is predicted? What evidence was available at that time? How uncertain is the prediction? What would invalidate it?

## What “Neuron” Means

The neuron is not one handcrafted score and not merely a knowledge graph. Its atomic learning unit is a versioned observation:

```txt
stock + decision time + horizon + market regime
+ point-in-time features + relationships + evidence + missingness
→ future outcome labels used only during training/evaluation
```

Many such observations form a learnable market memory. At inference time, future labels are absent; the model produces distributions over possible outcomes.

## Two AI Consumption Modes

| Mode | Purpose | Changes model weights? |
|---|---|---:|
| Context / RAG | Give an LLM current evidence, graph context, predictions, and prior theses | No |
| Training / fine-tuning | Let predictive or ranking models learn recurring historical patterns | Yes |

Morfostocks should support both. RAG alone cannot prove predictive value, and a trained model alone cannot provide sufficient evidence or current context.

## Multi-speed Market State

| Speed | Sources | Primary role |
|---|---|---|
| Fast: intraday/daily | broker flow, trade flow, net pressure, price, volume, liquidity | detect changing conditions and candidate events |
| Medium: weekly | 5D/10D/20D aggregates, relative strength, sector rotation | setup and regime context |
| Slow: monthly | ownership above reporting threshold, holder changes | conviction/risk confirmation |
| Deep: quarterly/yearly/unstructured | fundamentals, reports, public exposes, notes, news | quality, catalyst, thesis, and risk context |

Slow data may be powerful when interacting with fast data, but it must never be treated as if it were current daily flow.

## System Contract

| Layer | Required behavior |
|---|---|
| Authoritative facts | Preserve values, source, `event_time`, `available_at`, revisions, and lineage |
| Feature primitives | Compute reproducibly with a registered feature-set version |
| Learnable representation | Learn interactions across time, emitents, sectors, regimes, and relations |
| Prediction/ranking | Produce horizon-specific return, downside, and outperformance estimates |
| Risk guardrails | Exclude or flag untradable, illiquid, suspended, invalid, or corrupt observations |
| Explanation | Translate evidence and model outputs without inventing facts |

## Non-goals

- Do not replace raw market databases with a graph database.
- Do not place every candle, tick, or raw broker row in the graph.
- Do not treat ownership as the main discovery signal merely because it is semantically rich.
- Do not let an LLM calculate authoritative market facts from prose.
- Do not train on information whose `available_at` is later than the decision timestamp.
- Do not optimize a model without a frozen label, universe, cost, and evaluation contract.
- Do not present an inferred relation or generated explanation as a raw fact.
- Do not act as an autonomous execution engine or personalized portfolio adviser.

## Candidate Lifecycle

```txt
EXCLUDED → ELIGIBLE → CANDIDATE → WATCHLIST → SETUP_CONFIRMED
```

The lifecycle is conditional, not a progression that every stock must complete. Deterministic policies decide `EXCLUDED` versus `ELIGIBLE`. Models estimate outcomes and rank eligible observations. Product rules and updated evidence determine subsequent status.

## Expected Output Contract

```json
{
  "symbol": "AADI",
  "as_of": "2026-08-07T16:30:00+07:00",
  "profile": "swing_setup",
  "horizon": "20_trading_days",
  "status": "WATCHLIST",
  "predictions": {
    "probability_outperform_sector": 0.72,
    "expected_excess_return": 0.061,
    "expected_max_drawdown": -0.084,
    "uncertainty": 0.37
  },
  "rank": 4,
  "display_score": 86,
  "evidence": [
    "relative strength improved while price remained near its base",
    "volume expanded without a corresponding ownership exit",
    "sector breadth strengthened over the latest five sessions"
  ],
  "contradictions": [
    "fundamental context is incomplete"
  ],
  "risks": [
    "commodity-sensitive earnings"
  ],
  "missing_data": [
    "latest ownership history is shorter than the profile requirement"
  ],
  "entry_condition": "confirmed breakout with sufficient liquidity",
  "invalidation_condition": "relative strength and accumulation both reverse",
  "valid_until": "2026-08-10T16:30:00+07:00",
  "model_version": "swing-ranker-v1",
  "feature_set_version": "market-state-v1"
}
```

`display_score` is a presentation percentile or calibrated utility, not a claim of certainty. The raw prediction distribution, eligibility decision, evidence, and versions remain accessible.
