# Reference History Progress

A point-in-time security reference ledger now records changed stock reference states with availability timestamps and stable hashes. A reader retrieves the latest state known at an `asOf` timestamp.

This does not retroactively reconstruct history before collection began. Historical snapshots still using current `app.stocks` values remain biased. Going forward, reference sync should append ledger states so future replay becomes point-in-time safe.

Additional tooling now provides comparative feature-ablation deltas and a read API for the model experiment registry.
