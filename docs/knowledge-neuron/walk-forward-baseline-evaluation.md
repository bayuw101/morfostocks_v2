# Walk-forward Baseline Evaluation

Contract: expanding training history, 2 validation months, 1-month embargo, 2 test months, Top K = 20. Six folds produced 12 out-of-sample test dates.

Baseline: `normalized_swing_v1`.

| Universe | Mean test Rank IC | Mean test Top-20 sector excess | Positive IC dates | Positive Top-20 dates | Turnover |
|---|---:|---:|---:|---:|---:|
| No liquidity floor | -0.0071 | +4.84% | 8/12 | 7/12 | 92.50% |
| >= IDR 1B | +0.0178 | +0.74% | 8/12 | 7/12 | 90.00% |
| >= IDR 5B | +0.0045 | -3.64% | 8/12 | 3/12 | 85.00% |

## Interpretation

The expanded test history is materially less negative than the earlier four-date report. The IDR 1B universe has slightly positive mean Rank IC, but economic Top-20 excess is small before costs and turnover remains 90%. The broad universe shows stronger gross Top-20 returns but is less implementable and has no liquidity floor.

No promotion is allowed yet because:

- results exclude transaction costs in this walk-forward report;
- turnover is extremely high;
- historical active/sector reference is still current-state biased;
- the baseline does not learn from train/validation windows, so folds currently test evaluation infrastructure rather than model fitting;
- no untouched final holdout has been frozen.

The result establishes a more credible lower bound and confirms IDR 1B as the primary research universe for the first learnable model experiment.
