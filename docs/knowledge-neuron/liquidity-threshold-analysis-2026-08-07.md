# Liquidity and History Threshold Analysis — 2026-08-07

Decision date: `2026-08-06`  
Source: latest 20 positive-value OHLC observations per symbol from `market.daily_ohlc`.

## Coverage

| Metric | Value |
|---|---:|
| Symbols with OHLC | 919 |
| History >= 120 sessions | 897 |
| History >= 252 sessions | 804 |
| Median value >= IDR 1B | 297 |
| Median value >= IDR 5B | 175 |
| Median value >= IDR 10B | 112 |

## Distribution

| Percentile | Median daily value | Median daily frequency |
|---|---:|---:|
| p10 | IDR 9.87M | 21 |
| p25 | IDR 48.44M | 68 |
| p50 | IDR 326.30M | 290 |
| p75 | IDR 2.37B | not measured in this run |

## Initial Research Policy

For the first broad feature and sector-rotation build:

```txt
min_price_history_days: 120
min_median_daily_value_20d: 0
min_median_daily_frequency_20d: 0
```

This preserves coverage while features are audited. It is not the final tradable universe.

For the first swing-model experiment, compare at least:

```txt
broad: median daily value >= IDR 1B
liquid: median daily value >= IDR 5B
conservative: median daily value >= IDR 10B
```

Do not freeze one threshold until walk-forward turnover, slippage, capacity, and prediction coverage are measured.
