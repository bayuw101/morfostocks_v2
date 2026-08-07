# Stock Universe Policy

Status: draft for Knowledge Neuron Phase 1A.

Purpose: define which IDX securities are eligible for feature generation, sector rotation, labels, and ranking at a given `decisionTs`.

## Core Rule

Universe membership must be reconstructed point-in-time.

```txt
A security is eligible only if it was known and tradable under the policy as of decisionTs.
```

The current `app.stocks.is_active` value is not sufficient for historical backtests because it can introduce survivorship bias.

## Identity

Current MVP uses `symbol` because the existing schema is symbol-centric.

Target identity model:

```ts
{
  issuerId,
  securityId,
  symbol,
  effectiveFrom,
  effectiveTo,
  listingState,
  sourceId
}
```

Until stable `issuerId/securityId` exists, every feature/label output must preserve `symbol` and `decisionTs`, and symbol changes/corporate actions must be treated as data-quality risks.

## Valid Symbol Rule

MVP valid symbol regex:

```regex
^[A-Z][A-Z0-9]{1,9}$
```

Known current issue:

```txt
symbol = "1"
```

Policy:

- invalid symbols are excluded from feature generation;
- invalid symbols are reported per run;
- invalid symbols must not be silently mapped to `Others` or `(missing)`.

## Eligibility Gates

A security is eligible for a profile only if all required gates pass.

### Required MVP Gates

| Gate | Rule | Missing behavior |
|---|---|---|
| valid_symbol | symbol matches regex | exclude |
| active_reference | active/listed as of `decisionTs` | exclude or mark unknown until PIT listing exists |
| price_history | minimum bars before `decisionTs` | exclude |
| liquidity | minimum median traded value/frequency | exclude |
| non_corrupt_ohlc | OHLC values are usable | exclude |
| label_possible | future label can be computed for evaluation | exclude from training labels, but keep inference row if applicable |

### Conditional Gates

| Gate | Required when | Missing behavior |
|---|---|---|
| sector_available | sector-relative labels, sector rotation, sector-aware profiles | exclude from sector-relative training; can remain market-relative candidate with warning |
| broker_flow_available | flow-aware profile | keep with missingness flag or exclude depending experiment |
| ownership_available | ownership context | keep with stale/missing context flag |
| fundamentals_available | quality/dividend profiles | profile-specific exclude or missingness flag |

## Initial Thresholds

Exact thresholds are `TBD_BY_DATA` and must be selected from historical coverage/cost analysis before model evaluation.

Candidate starting points for analysis only:

```txt
min_price_history_days: 120 or 252
min_median_daily_value_20d: TBD_BY_DATA
min_trading_frequency_20d: TBD_BY_DATA
min_sector_member_count: TBD_BY_DATA
```

Do not freeze these values without reporting coverage, turnover, and net-of-cost effect.

## Sector Policy

Validated current state on 2026-08-07:

```txt
total stocks: 1,006
active stocks: 1,001
active with sector: 902
active missing sector: 99
```

Policy:

1. `(missing)` is not a real sector.
2. Missing-sector stocks are excluded from sector rotation aggregates.
3. Missing-sector stocks are excluded from sector-relative labels unless manually mapped point-in-time.
4. Sector feature outputs must report missing/excluded member counts.
5. Sector taxonomy needs versioning before production modeling.

## Output Contract

Every universe snapshot row should eventually look like:

```ts
{
  decisionTs,
  symbol,
  eligible,
  exclusionReasons,
  validSymbol,
  activeAsOf,
  sectorAsOf,
  priceHistoryDays,
  liquidityState,
  sourceCoverage,
  universePolicyVersion
}
```

## Versioning

Current draft version:

```txt
universePolicyVersion: universe_policy_v0_draft_2026_08_07
```

Any change to eligibility gates, thresholds, or sector handling must create a new policy version.

## Acceptance Criteria for Phase 1A

- [ ] invalid symbols are counted and excluded;
- [ ] missing-sector stocks are counted and not treated as a sector;
- [ ] OHLC history depth is computed per symbol at `decisionTs`;
- [ ] liquidity gates are selected from data coverage analysis;
- [ ] universe snapshot output is reproducible for historical dates;
- [ ] delisted/inactive stocks are not lost from historical replay once PIT listing data exists.
