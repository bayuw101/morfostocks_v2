# Liquidity and Cost Scenario Evaluation

Baseline: `normalized_swing_v1`, four monthly snapshots, Top K = 20.

| Scenario | Avg coverage | Mean Rank IC | Gross Top-20 | Net base cost | Net conservative |
|---|---:|---:|---:|---:|---:|
| >= IDR 1B median value | 333.0 | -0.0919 | -5.67% | -6.45% | -6.88% |
| >= IDR 5B median value | 176.0 | -0.0905 | -6.56% | -7.24% | -7.56% |
| >= IDR 10B median value | 123.8 | -0.1656 | -6.27% | -6.92% | -7.22% |

Cost models are explicit sensitivity assumptions, not broker-confirmed final costs:

- `cost_model_base_v0`
- `cost_model_conservative_v0`

## Decision

Liquidity filtering improves implementability but does not rescue the normalized baseline. All scenarios remain negative before and after estimated costs. No threshold or baseline is promoted.

The IDR 1B universe currently provides the broadest useful experiment coverage. It should be retained as one research universe, not frozen as production policy.
