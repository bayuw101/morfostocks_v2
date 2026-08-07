# Normalized Swing Baseline v1 Evaluation

The v1 baseline independently percentile-normalizes each available feature before weighting.

## Weights

```txt
momentum 5D             15%
momentum 20D            15%
volume expansion        10%
broker net/gross 5D     15%
broker net/gross 20D    15%
sector strength 5D      15%
log liquidity           10%
volatility penalty       5%
```

At least 60% of component weight must be available for a prediction.

## March–June 2026 Result

| Metric | Result |
|---|---:|
| Mean Rank IC | -0.0871 |
| Positive IC dates | 2/4 |
| Mean Top-20 sector excess | -7.05% |
| Positive Top-20 dates | 1/4 |
| Average turnover | 95.00% |

By date:

| Date | Rank IC | Top-20 sector excess |
|---|---:|---:|
| 2026-03-31 | -0.1105 | +1.07% |
| 2026-04-30 | +0.0616 | -11.74% |
| 2026-05-29 | +0.0455 | -7.62% |
| 2026-06-30 | -0.3450 | -9.90% |

## Decision

Independent normalization improves mean Rank IC relative to raw flow-aware v0 (-0.1421 → -0.0871), but the result remains negative, economically weak, and unstable. Turnover increases to 95%.

No promotion. Next experiments must introduce liquidity gates, component ablations, and cost-aware portfolio evaluation rather than tuning weights against these four dates.
