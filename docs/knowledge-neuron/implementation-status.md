# Knowledge Neuron Implementation Status

## Implemented

- point-in-time universe and eligibility policy
- price/liquidity, sector, broker-flow, ownership context primitives
- corporate-action ledger, backfill, and OHLC adjustment
- immutable observations and labels
- 21 valid monthly datasets (Oct 2024–Jun 2026)
- deterministic, normalized, liquidity/cost, and walk-forward baselines
- first rejected learnable linear model
- experiment/model registry
- feature ablation framework
- immutable shadow prediction storage
- dataset quality monitoring API

## Current gates

No model is promoted. The normalized baseline has weak positive mean Rank IC in the IDR 1B walk-forward universe but 90% turnover. The linear learner is rejected.

## Next

1. Run ablations across walk-forward folds.
2. Register completed experiments and negative results.
3. Add a stronger tree-based tabular challenger in Python.
4. Freeze final holdout and avoid further test-driven tuning.
5. Repair historical reference/sector point-in-time history.
6. Only then begin graph projection and document/Obsidian memory.
