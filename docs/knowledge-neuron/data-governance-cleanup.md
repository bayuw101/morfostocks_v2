# Dataset Governance Cleanup

The dataset monitor found four zero-label snapshots created from calendar month-end dates that were not trading sessions. New batch generation must derive actual month-end dates from OHLC.

Invalid snapshots:

```txt
2024-12-31
2025-03-31
2025-05-30
2025-12-31
```

Utilities now exist to list actual month-end trading dates and delete snapshots without labels. Official development evaluation must exclude the frozen final holdout beginning 2026-05-01. Experiment manifests checksum dataset versions, code commit, split/model contracts, and seeds.
