# Feature Ablation Results

Universe: median daily value >= IDR 1B. Baseline: normalized swing v1.

| Variant | Mean Rank IC | Delta | Mean Top-K | Delta |
|---|---:|---:|---:|---:|
| Without broker | +0.0222 | +0.0028 | +0.29% | +0.05% |
| Full | +0.0194 | — | +0.23% | — |
| Without volume | +0.0159 | -0.0034 | -0.11% | -0.34% |
| Without volatility | +0.0098 | -0.0095 | +0.66% | +0.43% |
| Without sector | -0.3771 | -0.3964 | -6.58% | -6.81% |
| Without price | -0.3839 | -0.4032 | -7.91% | -8.15% |

Price and sector-relative features are essential in this baseline. Volume adds modest value. Broker features add no incremental value across the full history, likely because broker data only begins in March 2026 and is missing/imputed earlier. Volatility improves rank ordering but reduces top-K return in this sample.

Do not interpret these as causal effects. The holdout policy means future tuning must use development dates only; this report spans legacy evaluated dates and remains exploratory.
