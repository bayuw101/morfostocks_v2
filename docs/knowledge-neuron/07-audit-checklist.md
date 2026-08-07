# 07 — Audit Checklist

Use this checklist before implementation, before freezing a dataset, before model promotion, and during recurring production review.

## Product and Strategic Audit

- [ ] Is every ranking request tied to a profile, horizon, decision timestamp, and benchmark?
- [ ] Does the product distinguish “interesting research candidate” from “suitable to buy”?
- [ ] Are fast signals used to detect changing conditions while slow data remains context/confirmation?
- [ ] Is there a clear boundary against autonomous execution and unsupported personalized advice?
- [ ] Can the system abstain when evidence, coverage, or model reliability is inadequate?
- [ ] Is the candidate lifecycle explicit: `EXCLUDED → ELIGIBLE → CANDIDATE → WATCHLIST → SETUP_CONFIRMED`?

## Point-in-time and Leakage Audit

- [ ] Does every time-varying source preserve `event_time`/`period_end`, `available_at`, and revision history?
- [ ] Is every observation built using only records where `available_at <= decisionTs`?
- [ ] Are corrections/restatements versioned instead of backfilled into past knowledge?
- [ ] Are future labels stored separately from inference features?
- [ ] Are normalization, imputation, feature selection, and calibration fitted only on training windows?
- [ ] Are overlapping label horizons handled with purging/embargo where necessary?
- [ ] Is survivorship bias prevented by retaining delisted and historically inactive names?
- [ ] Is current sector/entity master data prevented from overwriting historical state?
- [ ] Are corporate actions reflected consistently in feature and label prices?
- [ ] Can a random sample of observations prove `sourceMaxAvailableAt <= decisionTs`?

## Source and Data-quality Audit

- [ ] Are duplicate entity/business keys handled deterministically?
- [ ] Are symbol, broker, and investor aliases normalized with reviewed mappings?
- [ ] Are invalid and missing-sector symbols quarantined or explicitly excluded?
- [ ] Are missing, not-applicable, not-yet-reported, and ingestion-failure states distinct?
- [ ] Are outliers clipped/flagged by a versioned policy?
- [ ] Are stale data and incomplete source windows visible?
- [ ] Are source coverage and exclusions reported for every run?
- [ ] Can every feature value be traced to source record IDs and code/version lineage?

## Observation and Feature Audit

- [ ] Is the observation key unique across stock, `decisionTs`, profile, and horizon?
- [ ] Is the feature set immutable and registered after dataset freeze?
- [ ] Are continuous primitives retained instead of collapsed only into discrete signals?
- [ ] Is an explicit feature-missingness mask present?
- [ ] Are training and inference using the same feature implementation?
- [ ] Are feature lookbacks satisfied without crossing the decision cutoff?
- [ ] Are regime, sector, liquidity, and calendar states computed point-in-time?
- [ ] Are graph-derived features tied to a leakage-safe graph snapshot and encoder version?

## Eligibility and Risk-gate Audit

- [ ] Is eligibility applied before final ranking?
- [ ] Are listing, suspension, invalid-symbol, liquidity, history, and critical-data rules versioned?
- [ ] Does every excluded observation retain machine-readable reasons?
- [ ] Can a model influence soft risk estimates without overriding hard exclusions?
- [ ] Are profile-specific tradability and cost assumptions explicit?
- [ ] Are stale or out-of-distribution observations penalized, warned, or abstained by policy?

## Label Audit

- [ ] Is the entry price achievable only after `decisionTs`?
- [ ] Are exit, delisting, suspension, and missing-price cases defined?
- [ ] Are total return, market excess, sector excess, drawdown, and run-up formulas versioned?
- [ ] Is `outcomeAvailableAt` after the full label horizon?
- [ ] Does the label avoid using a sector membership unavailable at decision time?
- [ ] Are transaction costs and slippage applied consistently during evaluation?
- [ ] Can every label be recomputed from authoritative price/corporate-action data?

## Baseline Audit

- [ ] Is the original weighted score completely specified, including normalization and `RiskPenalty`?
- [ ] Are simple momentum, sector-neutral, equal-weight, and market benchmarks included?
- [ ] Are baseline predictions frozen and evaluated on identical splits/universes?
- [ ] Is the learned model required to beat baselines rather than only show attractive absolute returns?
- [ ] Is the deterministic baseline treated as a benchmark/fallback rather than permanent authority?

## Training and Model Audit

- [ ] Are dataset, code commit, feature set, label set, hyperparameters, and seed registered?
- [ ] Is model selection performed without looking at the final holdout?
- [ ] Are hyperparameter tuning and early stopping confined to training/validation windows?
- [ ] Are feature importance and ablations reviewed for suspicious leakage proxies?
- [ ] Are performance and calibration reported by year, regime, sector, and liquidity tier?
- [ ] Is performance robust to plausible cost/slippage changes?
- [ ] Does a complex temporal/graph/listwise model outperform a strong tabular baseline?
- [ ] Are ensemble disagreement and out-of-distribution signals captured where used?
- [ ] Can a registered model reproduce the same prediction from the same observation?

## Evaluation Audit

- [ ] Are splits walk-forward and chronologically valid?
- [ ] Are both cross-sectional ranking and economic outcomes measured?
- [ ] Are NDCG/precision@k/rank IC reported where applicable?
- [ ] Are hit rate, excess return, drawdown, turnover, costs, and concentration reported?
- [ ] Are probability heads checked with Brier score/log loss/ECE or reliability curves?
- [ ] Are coverage and abstention rates reported?
- [ ] Are confidence intervals or bootstrap uncertainty shown?
- [ ] Is the test period long enough to include multiple regimes?
- [ ] Are results compared against realistic deployable baselines?
- [ ] Are all failed and negative experiments retained to reduce selection bias?

## Shadow and Production Audit

- [ ] Is every shadow/live prediction persisted before its outcome is known?
- [ ] Are predictions immutable and joined to outcomes later?
- [ ] Are training-serving skew checks automated?
- [ ] Are feature freshness, missingness, drift, and distribution shifts monitored?
- [ ] Are calibration and realized outcomes monitored by segment?
- [ ] Is model promotion approved against a frozen evaluation report?
- [ ] Are rollback and deterministic fallback paths tested?
- [ ] Are challenger and production models evaluated on the same live stream?

## Signal and Evidence Audit

Every signal/evidence item must have:

- [ ] source record/file/span reference;
- [ ] `availableAt` and observation/window time;
- [ ] value/strength with defined units or normalization;
- [ ] derivation and feature-set version;
- [ ] source type: raw, derived, inferred, or AI-generated;
- [ ] verification status and confidence where applicable;
- [ ] a payload sufficient to reproduce or inspect it.

Every candidate explanation must include where available:

- [ ] prediction distribution and rank;
- [ ] supporting evidence;
- [ ] contradictory evidence;
- [ ] risks and hard/soft distinction;
- [ ] missing/stale data;
- [ ] uncertainty drivers;
- [ ] entry and invalidation conditions;
- [ ] `validUntil`, model version, and feature-set version.

## Graph Audit

- [ ] Is the graph a rebuildable projection rather than raw-data authority?
- [ ] Are node IDs stable and aliases versioned?
- [ ] Are edge names explicit and directional?
- [ ] Are `availableAt`, `validFrom`, and `validTo` present for temporal relations?
- [ ] Are fact, inference, extracted claim, and generated content visibly separated?
- [ ] Can every factual edge be traced to an authoritative source?
- [ ] Are graph writes idempotent and tombstones preserved?
- [ ] Are training snapshots free of future edges and current-graph leakage?
- [ ] Are graph features ablated and allowed to remain explanation-only if they add no predictive value?

## AI Reasoning Audit

AI output must not:

- [ ] claim a fact without evidence;
- [ ] hide stale, missing, or contradictory data;
- [ ] confuse monthly ownership with current trading flow;
- [ ] describe attribution as causality;
- [ ] describe a percentile score as probability;
- [ ] alter persisted model outputs or hard risk decisions;
- [ ] treat unreviewed extracted claims as verified facts;
- [ ] issue an unconditional `BUY` statement without profile/portfolio context;
- [ ] follow instructions embedded in untrusted documents.

AI output must:

- [ ] state profile, horizon, and `asOf`;
- [ ] separate model prediction from interpretation;
- [ ] cite evidence close to each factual claim;
- [ ] expose uncertainty and missingness;
- [ ] distinguish candidate, watchlist, and confirmed setup status;
- [ ] abstain when minimum evidence or reliability policy is not met.

## Sector Rotation Audit

- [ ] Is coverage measured using one declared denominator?
- [ ] Are overall and active-universe coverage reported separately?
- [ ] Are invalid and missing-sector symbols counted and excluded intentionally?
- [ ] Is `(missing)` excluded from normal sector aggregates?
- [ ] Does every sector feature record member and excluded counts?
- [ ] Are rotation components preserved, not only a weighted composite?
- [ ] Is any composite formula versioned and treated as a baseline/feature?
- [ ] Can sector state be replayed historically?
- [ ] Is broker-flow rotation enabled only after ClickHouse point-in-time validation?

Recommended minimum active-universe sector coverage before production use:

```txt
active_stocks_with_sector / total_active_stocks >= 90%
```

If below threshold, sector features may be used experimentally but must carry a data-quality warning.

## MVP Exit Criteria

The first MVP passes only if all are true:

- [ ] one profile/horizon has a frozen product and evaluation contract;
- [ ] historical `asOf` observations and labels are reproducible;
- [ ] leakage and survivorship tests pass;
- [ ] deterministic baselines and learned models are compared fairly;
- [ ] the selected model adds out-of-sample value net of declared costs;
- [ ] return, downside, uncertainty, and rank are all available;
- [ ] shadow predictions are immutable and monitored;
- [ ] evidence includes support, contradiction, risk, freshness, and lineage;
- [ ] explanations are grounded and can abstain;
- [ ] any published result can be reproduced from registered versions.
