# Linear Ridge Ranker v0 — Walk-forward Evaluation

First learnable model experiment using fold-local standardization, mean imputation, and ridge regression. Universe: median daily value >= IDR 1B. Six expanding folds, 12 out-of-sample test dates.

| Metric | Result |
|---|---:|
| Mean Rank IC | -0.1517 |
| Mean Top-20 sector excess | -4.64% |
| Positive IC dates | 3/12 |
| Positive Top-20 dates | 4/12 |

## Decision

The model materially underperforms the deterministic normalized baseline (+0.0178 mean IC for the same research universe in the earlier evaluation). It is rejected and retained as a negative experiment.

Likely issues include short history, unstable feature/outcome relationships, linear functional form, current-state reference leakage, and regime sensitivity. Do not tune this model on test folds. Next model work should first persist experiment metadata and run feature ablations; a stronger tabular learner can follow only after the evaluation contract remains intact.
