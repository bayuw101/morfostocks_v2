# Baseline Evaluation — Decision 2026-06-30

Dataset snapshot: `ece43c2f-9a29-495c-bf4d-df584469155e`  
Outcome horizon: 20 sessions, T+1 open to T+21 open.

## Results

| Baseline | Coverage | Labeled | Rank IC | Top-K mean sector excess |
|---|---:|---:|---:|---:|
| Momentum 20D | 892 | 887 | -0.3521 | +4.81% (K=10) |
| Sector-neutral momentum | 888 | 887 | -0.3800 | -14.44% (K=20) |
| Flow-aware swing v0 | 892 | 887 | -0.3770 | -8.77% (K=20) |

## Interpretation

All three baselines have negative cross-sectional Rank IC on this single decision date. This is evidence against assuming that recent momentum or the draft flow-aware average generalizes into the next 20 sessions.

Momentum's top 10 happened to produce positive mean sector excess, while its full-universe ordering was inversely related to outcomes. This divergence illustrates why top-K outcomes, Rank IC, turnover, and multiple dates/folds must all be evaluated.

The `flow_aware_swing_v0` formula is intentionally a weak frozen baseline, not a promoted score. It averages raw components with incompatible scales before percentile ranking. A production baseline must normalize each feature separately and document weights, but this version remains useful as a lower-bound comparison.

## Caveats

- One decision date is not sufficient for model or strategy conclusions.
- Current universe active/sector state is not fully historical point-in-time.
- Costs and turnover are not yet included.
- The initial broad universe has no frozen liquidity threshold.
- Broker flow history and availability coverage vary by symbol.

## Decision

Do not promote any baseline. Continue by building repeated historical snapshots and walk-forward evaluation.
