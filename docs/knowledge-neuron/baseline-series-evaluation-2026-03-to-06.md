# Baseline Series Evaluation — March to June 2026

Four monthly decision snapshots were built: 2026-03-31, 2026-04-30, 2026-05-29, and 2026-06-30. Each uses next-session entry and a 20-session outcome.

## Aggregate Results (Top K = 20)

| Baseline | Mean Rank IC | Positive IC dates | Mean Top-20 sector excess | Positive Top-20 dates | Avg turnover |
|---|---:|---:|---:|---:|---:|
| Momentum 20D | -0.1522 | 1/4 | -5.28% | 0/4 | 91.67% |
| Sector-neutral momentum | -0.0558 | 2/4 | -10.21% | 1/4 | 91.67% |
| Flow-aware swing v0 | -0.1421 | 1/4 | -7.59% | 0/4 | 93.33% |

## Momentum by Date

| Decision date | Rank IC | Top-20 sector excess |
|---|---:|---:|
| 2026-03-31 | -0.2441 | -1.23% |
| 2026-04-30 | -0.1258 | -10.99% |
| 2026-05-29 | +0.1133 | -8.01% |
| 2026-06-30 | -0.3521 | -0.90% |

## Decision

No deterministic baseline is eligible for promotion. High turnover and negative aggregate outcomes reinforce the need for:

1. independently normalized feature components;
2. liquidity thresholds and cost modeling;
3. more decision dates across regimes;
4. walk-forward folds rather than four isolated monthly points;
5. abstention/risk gates before top-K construction.

This negative result is retained as the frozen lower-bound benchmark for future models.
