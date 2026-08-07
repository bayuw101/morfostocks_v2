# 07 — Audit Checklist

Use this checklist before implementing each phase and during review.

## Strategic Audit

- [ ] Are fast signals primary for candidate discovery?
- [ ] Is ownership treated as slow confirmation, not main signal?
- [ ] Is raw high-volume data kept outside graph DB?
- [ ] Are graph nodes/edges derived from auditable source data?
- [ ] Are scoring profiles separated by strategy?

## Data Quality Audit

- [ ] Are duplicate stock/entity keys handled?
- [ ] Are investor/broker aliases normalized?
- [ ] Are missing data cases explicit?
- [ ] Are stale signals decayed or marked stale?
- [ ] Are outliers capped or flagged?
- [ ] Are illiquid names penalized?

## Signal Audit

Every signal must have:

- [ ] source table/file
- [ ] date/window
- [ ] strength 0-100 or 0-1
- [ ] confidence
- [ ] direction: bullish/bearish/neutral
- [ ] evidence payload
- [ ] source type: raw/derived/inferred/ai_generated

## Ranking Audit

Every ranked stock must explain:

- [ ] why it ranked high
- [ ] which signals support it
- [ ] which signals contradict it
- [ ] what data is missing
- [ ] how fresh the evidence is
- [ ] what risk penalty applied

## AI Reasoning Audit

AI output must not:

- [ ] claim facts without evidence
- [ ] hide stale data
- [ ] confuse monthly ownership with current flow
- [ ] recommend illiquid stocks without warning
- [ ] treat inferred links as raw facts

AI output must include:

- [ ] score
- [ ] confidence
- [ ] evidence list
- [ ] risk list
- [ ] missing data
- [ ] suggested next check/action

## Graph Audit

- [ ] Are node labels stable?
- [ ] Are edge names explicit and directional?
- [ ] Are temporal properties present?
- [ ] Are facts and inferences separated?
- [ ] Can every edge be traced back to source data?
- [ ] Are graph writes idempotent?

## MVP Exit Criteria

MVP is acceptable only if it can answer:

> What are the top candidates for a profile, and why?

With:

- [ ] at least 3 evidence signals per top candidate where available
- [ ] visible risk/missing-data warnings
- [ ] no ownership-as-primary mistake
- [ ] reproducible scoring
- [ ] audit-friendly raw evidence references

## Sector Rotation Audit

Before sector rotation is used in ranking:

- [ ] `app.stocks` sector coverage is measured.
- [ ] Missing-sector symbols are counted.
- [ ] Invalid symbols are counted.
- [ ] Invalid symbols are excluded from aggregates.
- [ ] Missing-sector symbols are excluded or mapped intentionally.
- [ ] `(missing)` is not treated as a real sector unless explicitly requested.
- [ ] Every sector score includes member count and excluded count.
- [ ] Rotation score formula is versioned.
- [ ] Sector ranking can be reproduced for a historical date.
- [ ] Sector rotation does not depend on monthly ownership.
- [ ] Broker-flow sector rotation is only enabled after ClickHouse flow schema validation.

Minimum recommended sector coverage before production use:

```txt
with_sector / total_active_stocks >= 90%
```

If below threshold, sector rotation is allowed for exploration but must show a data-quality warning.
