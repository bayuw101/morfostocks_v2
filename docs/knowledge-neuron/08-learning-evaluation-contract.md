# 08 — Learning and Evaluation Contract

## Status

This document is the contract that must be frozen before the first predictive model is treated as meaningful. Values marked `TBD_BY_DATA` require an empirical decision from historical distributions; they must not be silently invented in code.

Recommended first MVP:

```txt
profile: swing_setup
horizon: 20 trading days
market: IDX
decision frequency: once per completed trading session
```

## 1. Decision Event

The daily observation is created only after the chosen exchange session is complete.

```ts
{
  decisionTs: "session-close plus ingestion safety lag",
  observationSession: "T",
  earliestTradableSession: "T+1",
  timezone: "Asia/Jakarta"
}
```

The exact safety lag must be frozen after source-latency measurement. A source arriving after `decisionTs` is excluded even if its economic `event_time` occurred earlier.

## 2. Universe Contract

At each `decisionTs`, reconstruct the securities that were historically eligible under `universePolicyVersion`.

Hard eligibility categories:

```txt
listed and active as of decisionTs
not suspended under the profile policy
valid normalized symbol
sufficient price history
sufficient tradability/liquidity
required critical sources not corrupt
eligible security type
```

Required outputs:

```ts
{
  symbol,
  eligible,
  exclusionReasons,
  listingStateAsOf,
  liquidityStateAsOf,
  sourceCoverageAsOf,
  universePolicyVersion
}
```

Numeric liquidity/history thresholds are `TBD_BY_DATA`. Select them from historical coverage and implementability analysis, then freeze them before final evaluation. Report how each threshold changes coverage, turnover, costs, and outcome metrics.

Survivorship rule: delisted and later-inactive stocks remain present in historical universe reconstruction.

## 3. Feature Contract

Each observation includes only information whose `availableAt <= decisionTs`.

Required groups for the first experiment:

- price and return path;
- volume, turnover, volatility, and liquidity;
- relative strength and sector breadth;
- validated broker/trade-flow primitives where coverage permits;
- ownership staleness and deltas as slow context;
- basic fundamental quality/risk primitives with publication timestamps;
- missingness and quality flags;
- market/sector regime state.

Each feature row must identify:

```ts
{
  featureSetVersion,
  sourceMaxAvailableAt,
  lookbackStart,
  missingMask,
  qualityFlags,
  lineageIds
}
```

Normalization and imputation parameters are learned inside each training fold, never globally across history.

## 4. Entry and Exit Policy

The label must use a price that could be acted on after the decision.

Recommended initial comparison:

| Policy | Entry | Exit | Use |
|---|---|---|---|
| Close-to-close benchmark | T close | T+20 close | research comparability only; not deployable if signal uses final T data without delay |
| Next-open | T+1 open | T+21 open | simple deployable proxy |
| Next-session VWAP | T+1 VWAP | T+21 VWAP | more realistic if reliable intraday data exists |

The production primary policy must be chosen before the holdout is inspected. If only daily data is trustworthy, use next-open and model adverse gap risk explicitly.

Corporate actions, trading halts, limit conditions, delistings, and missing exit prices require versioned handling rules.

## 5. Label Set

For the recommended 20-session MVP:

```ts
{
  totalReturn20d,
  marketExcessReturn20d,
  sectorExcessReturn20d,
  maxDrawdown20d,
  maxRunup20d,
  realizedVolatility20d,
  didOutperformSector20d,
  didHitAdverseMoveThreshold,
  outcomeAvailableAt,
  labelSetVersion
}
```

Primary learning target:

```txt
sector_excess_return_20d
```

Primary classification target:

```txt
did_outperform_sector_20d
```

Primary risk target:

```txt
max_drawdown_20d
```

Sector membership is the membership known at `decisionTs`, not today’s classification. If sector is missing, the observation may use market-excess labels but must not be silently inserted into a sector-relative training target.

## 6. Split Contract

Use expanding or rolling walk-forward evaluation.

Example structure, with actual dates selected from available history:

```txt
train → validation → embargo → test
advance through time
repeat across multiple regimes
reserve one untouched final holdout
```

Requirements:

- no random row split;
- group observations by decision date for cross-sectional ranking;
- purge/embargo overlapping target windows where needed;
- fit preprocessing, feature selection, calibration, and hyperparameters within training/validation only;
- use the final holdout once for the frozen candidate model;
- report each fold separately and aggregated.

## 7. Baselines

Every experiment must compare against:

1. broad-market/sector benchmark;
2. equal-weight eligible universe;
3. simple relative-strength rank;
4. sector-neutral momentum rank;
5. fully specified original weighted Morfostocks score;
6. strong tabular learner without graph or document features.

Graph, temporal, document, and LLM-derived features require incremental ablation against the strong tabular learner, not only against the weakest baseline.

## 8. Model Outputs

The deployed candidate model returns:

```ts
{
  probabilityOutperformSector,
  expectedSectorExcessReturn,
  expectedMaxDrawdown,
  tailLossQuantile,
  uncertainty,
  outOfDistributionScore
}
```

The profile utility may rank these outputs, but the raw heads remain visible and evaluable.

## 9. Ranking and Economic Evaluation

### Cross-sectional metrics

- rank information coefficient;
- NDCG@k;
- precision/hit-rate@k;
- mean and median target value by prediction decile;
- monotonicity across prediction buckets;
- rank stability and turnover.

### Economic metrics

- gross and net excess return;
- maximum drawdown;
- volatility and downside deviation;
- turnover and estimated cost;
- capacity/liquidity utilization;
- sector and single-name concentration;
- win/loss distribution and tail outcomes.

### Probabilistic metrics

- Brier score and/or log loss;
- calibration curve and expected calibration error;
- coverage versus accuracy under abstention;
- interval/quantile coverage where predicted.

### Robustness breakdowns

- walk-forward fold and calendar year;
- bullish/bearish and high/low-volatility regimes;
- sector;
- liquidity tier and market-cap tier where available;
- source-coverage/missingness bucket;
- model confidence and out-of-distribution bucket.

Report confidence intervals or block/bootstrap uncertainty appropriate for time-series and cross-sectional dependence.

## 10. Cost and Execution Assumptions

Create `costModelVersion` containing:

```ts
{
  brokerage,
  exchangeAndTaxCosts,
  bidAskSpreadEstimate,
  slippageByLiquidityTier,
  marketImpactPolicy,
  unfilledOrderPolicy,
  positionSizeAssumption
}
```

Exact values are `TBD_BY_DATA_AND_BROKER`. Evaluation must include a base case and conservative sensitivity case. A model that only wins before costs does not pass promotion.

## 11. Calibration and Uncertainty

Calibration is fitted on a validation/calibration window after the predictive model is trained. It is never fitted on the final test window.

Uncertainty should reflect at least:

- model/ensemble disagreement;
- out-of-distribution distance;
- missing and stale features;
- regime transition risk;
- historical error in comparable observations.

Product confidence labels must be empirically mapped to realized calibration. Do not derive confidence only from the number of bullish evidence items.

## 12. Model Selection and Promotion

A model is eligible for shadow deployment only when:

- all point-in-time and leakage checks pass;
- it improves the declared primary metric over frozen baselines across multiple folds;
- net-of-cost results remain positive under the declared objective;
- downside and concentration remain within the frozen profile policy;
- probability claims have acceptable calibration or are not shown as calibrated;
- the result is not dominated by one year, regime, sector, or illiquid subset;
- dataset, code, features, labels, calibration, and artifacts are reproducible.

Final numeric promotion thresholds are `TBD_AFTER_BASELINE`, then frozen before evaluating the candidate on the untouched holdout.

Production promotion additionally requires:

- a completed shadow period;
- no material training-serving skew;
- stable feature freshness and coverage;
- reviewed explanation quality;
- tested rollback and deterministic fallback.

## 13. Shadow Prediction Contract

Persist before outcomes are available:

```ts
{
  predictionId,
  observationId,
  predictedAt,
  modelVersion,
  featureSetVersion,
  universePolicyVersion,
  rawPredictions,
  utility,
  rank,
  displayScore,
  eligibilityDecisionId
}
```

The record is immutable. Monitoring later joins labels and realized costs without rewriting the original prediction.

## 14. Drift, Retraining, and Challenger Policy

Monitor:

- feature availability and distribution drift;
- universe and sector coverage;
- prediction and rank distribution;
- calibration and realized residuals;
- turnover, concentration, costs, and downside;
- performance by regime and liquidity tier.

Retraining cadence is `TBD_AFTER_SHADOW`. Prefer a scheduled evaluation with explicit promotion over automatic replacement. Run challenger models against the same immutable live observation stream.

## 15. Evidence and Explanation Evaluation

The predictive model does not need to be fully interpretable, but every product output must be inspectable.

Evaluate:

- factual citation precision;
- evidence availability at `decisionTs`;
- coverage of supporting and contradictory evidence;
- unsupported-claim rate;
- correct separation of fact, inference, attribution, and interpretation;
- visibility of missingness, staleness, and uncertainty;
- abstention when evidence or reliability is insufficient.

The LLM may explain correlations and model attributions as hypotheses. It may not describe them as proven causal mechanisms.

## 16. Experiment Record

Every experiment must persist:

```ts
{
  experimentId,
  researchQuestion,
  datasetVersion,
  featureSetVersion,
  labelSetVersion,
  universePolicyVersion,
  costModelVersion,
  splitVersion,
  modelConfig,
  codeCommit,
  randomSeeds,
  foldMetrics,
  aggregateMetrics,
  artifactRefs,
  conclusion,
  failureNotes
}
```

Negative results are retained. This reduces repeated failed work and selection bias from reporting only successful experiments.

## 17. Freeze Checklist

Before first official training run:

- [ ] decision timestamp and source safety lag frozen;
- [ ] entry/exit policy frozen;
- [ ] universe and eligibility policy frozen;
- [ ] feature set and missingness policy frozen;
- [ ] labels and corporate-action handling frozen;
- [ ] walk-forward split and final holdout frozen;
- [ ] baselines frozen;
- [ ] cost model frozen;
- [ ] primary, secondary, and risk metrics frozen;
- [ ] model promotion and abstention rules frozen;
- [ ] registry/checksum/reproduction workflow tested.

Only after this checklist passes should architecture experiments be interpreted as evidence that a model has learned a useful market pattern.
