# Corporate Action and Price Audit — 2026-08-07

## Verdict

Current OHLC data must be treated as **unadjusted or adjustment-unknown**. Corporate-action metadata is insufficient to repair historical return paths deterministically. Price labels and momentum features must flag/quarantine large discontinuities until a proper action ledger exists.

## Reference Metadata

From `app.stocks`:

| Metric | Count |
|---|---:|
| Stocks | 1,006 |
| `corpaction_active = true` | 50 |
| Non-empty `corpaction_json` | 912 |

The JSON is not an event ledger. For 912 stocks it generally contains generic keys:

```txt
active
text
detail
icon
```

Sample `text` is only `Perusahaan Memiliki Corporate Action`; `detail` is null for audited symbols. It does not provide event date, action type, ratio, ex-date, or adjustment factor.

## Detected Price Discontinuities

Close-to-close moves beyond approximately split-like bounds found:

| Symbol | Date | Previous close | Close | Return |
|---|---|---:|---:|---:|
| MLPT | 2026-07-16 | 20,650 | 990 | -95.21% |
| RAJA | 2026-07-16 | 4,600 | 875 | -80.98% |
| RMKE | 2026-07-16 | 2,480 | 496 | -80.00% |
| COCO | 2026-07-07 | 328 | 164 | -50.00% |

These are likely corporate-action adjustments, source discontinuities, or both. Generic current metadata cannot establish the correct historical adjustment.

## Temporary Policy

Until an authoritative event ledger exists:

1. Mark a price path as discontinuous if absolute close-to-close return exceeds a conservative threshold (initial audit threshold: 45%).
2. Exclude windows crossing a discontinuity from momentum/volatility features and supervised labels.
3. Preserve the raw OHLC unchanged.
4. Do not infer an adjustment factor automatically in production data.
5. Report affected symbols/dates per dataset snapshot.

## Required Future Ledger

```ts
{
  securityId,
  symbol,
  actionType,
  announcementDate,
  cumDate,
  exDate,
  effectiveDate,
  ratioNumerator,
  ratioDenominator,
  cashAmount,
  sourceId,
  publishedAt,
  availableAt,
  ingestedAt,
  revision
}
```

## Label Impact

The initial label builder may be implemented only as an **auditable draft** with:

- next-session entry and 20-session exit;
- `crossesPriceDiscontinuity` quality flag;
- no label emitted when the window crosses a flagged discontinuity;
- no claim that returns are corporate-action adjusted.

Production model evaluation remains blocked until the corporate-action source and adjustment policy are validated.
