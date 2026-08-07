# 05 — Learning and Ranking Profiles

## Principle

There is no universal best stock. A candidate is attractive only relative to a decision timestamp, prediction horizon, risk objective, tradable universe, and comparison benchmark.

The main production rank should be learned from historical point-in-time observations. A weighted formula remains valuable as:

- a transparent benchmark;
- a pipeline sanity check;
- an emergency fallback if the promoted model is unavailable;
- an ablation target that a learned model must beat.

It is not the authoritative definition of “best.”

## Prediction Contract

Instead of one magic score, each profile model should expose a distribution of useful outcomes:

```ts
{
  probabilityOutperformMarket,
  probabilityOutperformSector,
  expectedTotalReturn,
  expectedExcessReturn,
  expectedMaxDrawdown,
  expectedVolatility,
  tailLossQuantile,
  uncertainty,
  calibrationBucket
}
```

Different prediction heads may share one representation. Each head, horizon, and calibration method must be versioned and evaluated independently.

## Profile-aware Ranking

A transparent utility layer can combine model outputs for a user/profile objective:

```txt
utility(profile) =
  expected_excess_return
  - lambda(profile) * abs(expected_max_drawdown)
  - gamma(profile) * uncertainty
  - cost_estimate
```

This is not a return to handcrafted signal scoring. The model learns the mapping from evidence to expected return, downside, and uncertainty; the utility layer declares the product’s risk preference explicitly.

An alternative listwise ranker may learn the ordering directly. If used, it must still expose calibrated outcome heads so the product can explain risk and compare candidates across runs.

## Display Score

The UI may display `0–100`, but the value must have a defined meaning. Recommended:

```txt
display_score = percentile rank of profile utility
within the eligible universe for the same as_of and horizon
```

Consequences:

- `82` means approximately the 82nd percentile in that run, not an 82% chance of profit;
- probability fields remain separately visible;
- scores from different profiles/horizons are not directly comparable;
- ties, universe size, and calibration/version metadata must remain available.

## Eligibility Before Ranking

Hard rules execute before model inference or final ranking:

- valid symbol and historical listing state;
- tradable/not suspended under the selected policy;
- minimum required history;
- minimum liquidity/tradability for the profile;
- no critical source corruption;
- compliance with profile mandate.

Models may estimate soft liquidity and downside risk, but cannot restore a hard-excluded stock to the ranked list.

## Missing Data Policy

Missingness is information, but it must be controlled.

1. Keep an explicit missingness mask.
2. Distinguish “not reported,” “not applicable,” “not yet available,” and ingestion failure.
3. Fit imputation parameters on the training window only.
4. Exclude an observation only when a profile-critical field is absent under a versioned policy.
5. Reduce confidence or widen uncertainty when coverage is outside the training distribution.
6. Never fill historical gaps with today’s master/reference value.

## Model Progression

### Level 0 — Deterministic Baselines

Baselines should include:

- equal-weight signal composite;
- the original weighted score;
- simple momentum/relative-strength rank;
- sector-neutral rank where relevant;
- “do nothing” and broad-market benchmarks.

Original weighted benchmark:

```txt
BaselineNeuralStockScore =
  0.35 FastFlowScore
+ 0.25 PriceActionScore
+ 0.15 LiquidityScore
+ 0.10 SectorRotationScore
+ 0.10 FundamentalQualityScore
+ 0.05 OwnershipConvictionScore
- RiskPenalty
```

Its normalization, clipping, missing-value treatment, and `RiskPenalty` must be frozen before it is used as a benchmark.

### Level 1 — Tabular Learner

Recommended first production candidate:

- LightGBM/XGBoost/CatBoost;
- continuous primitives plus missing masks;
- regime, sector, liquidity tier, and calendar context;
- separate or multi-task return/downside/outperformance heads;
- monotonic constraints only where economically justified and tested.

This level is strong, fast to train, interpretable enough for debugging, and establishes whether the dataset contains learnable signal.

### Level 2 — Temporal Representation

Add sequence models only when tabular snapshots miss meaningful path dependence:

- temporal CNN/Transformer/recurrent encoder;
- masked multi-speed sequences;
- event-time gaps and staleness as explicit inputs;
- pretraining on next-period/self-supervised market objectives if justified.

### Level 3 — Relational Representation

Add leakage-safe sector, broker, ownership, supply-chain, similarity, and theme context through deterministic graph aggregates, embeddings, or a temporal graph encoder.

### Level 4 — Listwise or Multi-objective Ranker

Optimize ordering within each decision date while preserving calibrated risk/return heads. Compare against pointwise models using NDCG, top-k outcomes, turnover, and net-of-cost utility.

Complexity is promoted only when out-of-sample evidence supports it.

## Profiles

Each profile defines its universe, horizon, labels, costs, and utility parameters. Feature weights below are hypotheses for baselines or priors—not fixed production truth.

### Swing Setup — Recommended First MVP

```ts
{
  profile: "swing_setup",
  horizon: "20_trading_days",
  primaryLabel: "sector_excess_return_20d",
  secondaryLabels: [
    "max_drawdown_20d",
    "probability_outperform_sector_20d"
  ],
  baselineHypothesis: [
    "price action",
    "broker flow",
    "volume expansion",
    "sector relative strength",
    "liquidity and volatility"
  ]
}
```

Best for conditional 1–20 trading-day research setups. This profile is recommended first because it can be tested with relatively dense daily labels and fast/medium features.

### Flow Accumulation / Smart Money

```ts
{
  profile: "flow_accumulation",
  horizon: "5_to_20_trading_days",
  primaryLabel: "future_excess_return_after_accumulation",
  secondaryLabels: ["max_drawdown", "flow_persistence"],
  baselineHypothesis: [
    "broker persistence",
    "net pressure",
    "price impact",
    "volume",
    "ownership context",
    "liquidity"
  ]
}
```

Ownership is context, not proof of live accumulation. The model should learn when its interaction with current flow matters.

### Momentum

```ts
{
  profile: "momentum",
  horizon: "5_to_20_trading_days",
  primaryLabel: "market_or_sector_excess_return",
  secondaryLabels: ["reversal_risk", "max_drawdown"],
  baselineHypothesis: [
    "relative strength",
    "breakout state",
    "volume",
    "liquidity",
    "sector breadth"
  ]
}
```

### Quality Compounder

```ts
{
  profile: "quality_compounder",
  horizon: "1_to_4_quarters",
  primaryLabel: "risk_adjusted_sector_excess_return",
  secondaryLabels: ["fundamental_deterioration", "drawdown"],
  baselineHypothesis: [
    "quality",
    "growth durability",
    "cash conversion",
    "valuation",
    "ownership stability",
    "longer-term trend"
  ]
}
```

This profile requires stricter financial-report availability timestamps and corporate-action-adjusted labels.

### Dividend

```ts
{
  profile: "dividend",
  horizon: "1_to_4_quarters",
  primaryLabel: "total_return_including_distributions",
  secondaryLabels: ["dividend_cut", "drawdown"],
  baselineHypothesis: [
    "dividend sustainability",
    "cash flow",
    "leverage",
    "valuation",
    "ownership stability",
    "liquidity"
  ]
}
```

## Confidence and Uncertainty

Confidence is not another synonym for score.

It should combine measurable quantities such as:

- predictive calibration on comparable historical observations;
- ensemble disagreement or posterior variance;
- distance from the training distribution;
- feature freshness and coverage;
- graph/relation coverage where used;
- regime stability.

Confidence should fall when data is stale, coverage is sparse, models disagree, the regime is changing, or the observation is out of distribution. Narrative agreement across several correlated features is not independent confirmation.

## Explanation Contract

The explanation engine receives:

- immutable model predictions;
- the profile objective and rank;
- supporting and contradictory evidence selected from point-in-time facts;
- uncertainty drivers and missingness;
- hard and soft risk flags;
- model/feature/data versions.

Feature attribution may help debugging, but it must not be described as proof of causality. The explanation must distinguish:

```txt
model input
model attribution
retrieved supporting evidence
analyst/LLM interpretation
verified fact
```

## Promotion Rule

A learned model becomes production-authoritative only if it:

1. beats frozen deterministic baselines out of sample and net of costs;
2. remains calibrated enough for its displayed probability claims;
3. does not rely on leakage or unstable universe construction;
4. passes regime, sector, liquidity, and time-period breakdowns;
5. produces reproducible predictions from registered artifacts;
6. runs in shadow mode before affecting user-facing ranking.
