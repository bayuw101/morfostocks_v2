# Stock Sector Overrides

Status: draft placeholder.

Purpose: manually document sector mappings only when the automated reference source is missing or wrong.

Rules:

1. Overrides must be point-in-time aware.
2. Each override needs a source and effective date.
3. Overrides must not be used to silently fix historical data without versioning.
4. If the source is uncertain, mark `reviewStatus: needs_review`.

## Format

```yaml
- symbol: EXAMPLE
  sector: Energi
  industry: Oil, Gas & Coal
  subSector: Coal
  effectiveFrom: 2026-01-01
  effectiveTo: null
  source: manual_review
  sourceUrl: null
  reviewStatus: needs_review
  notes: "Example only"
```

## Known Missing Sector Symbols

As of 2026-08-07, 99 active stocks have missing sector metadata. Generate this list from `app.stocks` during Phase 1A and fill only after source review.
