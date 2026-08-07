# Response to the Net Pressure V4 Plan Review

**Reviewed document:** `docs/net-pressure-v4-plan-review.md`  
**Plan being revised:** `docs/net-pressure-v4-research-and-build-plan.md`  
**Date:** 2026-07-13  
**Disposition:** Accepted with explicit qualifications

---

## 1. Overall Assessment

The review is technically strong and improves the plan materially. Its most valuable contribution is not a new signal formula; it identifies that data continuity, timestamp provenance, collection independence, and shared live/replay code must precede deeper feature engineering.

The original plan was directionally correct but underweighted operational data acquisition. A predictive research program cannot recover trading days that were never collected or were deleted. Feature engineering can be rerun; missing raw observations cannot.

Most findings are accepted. Three claims require qualification rather than unconditional acceptance:

1. extending raw retention is urgent, but a 12-month TTL is not assumed to have “almost zero” cost without measuring daily volume, compression, disk capacity, merge load, and backup implications;
2. the browser collector creates time-coverage and availability bias, but the current websocket command subscribes to `"*"`, so the present code does not appear to select symbols from a manual watchlist while active;
3. reconciliation against daily flow facts is valuable quality control, but those facts are not automatically ground truth unless source, side semantics, universe, session boundaries, and corporate-action handling are proven equivalent.

---

## 2. Decision Register

| Review finding | Decision | Plan change |
|---|---|---|
| Raw retention must precede feature work | Accept | Add Phase -1 data-preservation stop-loss and move retention to first priority |
| Browser-only collection blocks robust validation | Accept | Add headless collector and collector-health monitoring to Phase 1 |
| Current collection is attention-biased by symbol | Partially accept | Treat active-time coverage as biased; verify wildcard feed coverage before claiming symbol-selection bias |
| Receipt timestamp may be too noisy for sub-second clustering | Accept | Add timestamp-provenance audit and two-collector jitter experiment before tuning idle gaps |
| Cross-collector fingerprint cannot rely on receipt timestamp | Accept | Separate deterministic intra-connection dedup from probabilistic cross-collector reconciliation |
| Ingest silently substitutes server time | Accept | Reject invalid event timestamps for research ingestion; never silently fabricate event time |
| `trade_date` timezone handling is fragile | Accept | Derive Jakarta date from original validated instant, not a timezone-less truncated string |
| Live and replay must share one engine | Strongly accept | Pure engine extraction becomes a prerequisite, not an optional refactor |
| Daily reconciliation should be automatic | Accept with qualification | Add reconciliation as QA with tolerance and semantic compatibility checks |
| Eight weighted features cannot be calibrated on 5+5 days | Strongly accept | Pilot uses pre-registered binary/monotonic gates; continuous weights wait for sufficient history |
| One primary metric must be pre-registered | Strongly accept | Define primary bullish metric and separate bearish avoided-loss metric before running tests |
| Flow-surprise baselines need longer history | Accept | Start with pooled liquidity-band/time buckets and persist baseline aggregates |
| Persistence buckets need rate normalization | Accept | Compare normalized flow rates, not raw values from unequal-duration buckets |
| Regime is not necessarily whole-market regime | Accept | Label scope explicitly and require monitored-universe coverage evidence |
| Bearish risk intelligence needs an operational metric | Accept | Define avoided-loss and drawdown-reduction evaluation |
| IHSG should be used as an anchor | Accept where data timing supports it | Use only timestamps/data available at decision time; otherwise use it as post-session diagnostic |

---

## 3. Points Accepted Without Reservation

## 3.1 Raw data preservation is the first irreversible concern

The review is correct: every deleted or uncollected trading day permanently reduces future research power. The original ordering gave timestamp precision first place but did not give immediate retention protection enough prominence.

Revised principle:

> Preserve available raw observations before optimizing derived features.

However, the implementation must not blindly assume that twelve months of raw tick data is operationally free. Before choosing a permanent TTL:

1. measure compressed bytes per complete trading day;
2. estimate 30-day, 90-day, and 365-day storage;
3. inspect ClickHouse merge and query load;
4. define disk-alert thresholds;
5. document archive and restore behavior;
6. preserve rollback capability.

Immediate safe action should prevent deletion while sizing is performed. Candidate approaches:

- temporarily suspend or extend TTL with explicit capacity monitoring;
- copy partitions at risk of expiry into a cold archive table;
- export raw partitions to durable object/file storage;
- retain a deduplicated raw archive while keeping a shorter hot table.

Raw events remain the research source of truth. Execution-wave and feature tables are versioned derivatives that must be rebuildable while raw retention permits.

## 3.2 A browser tab is not an acceptable production collector

Accepted. A browser-owned collector has failure modes that invalidate completeness assumptions:

- closed tab;
- suspended background tab;
- browser crash;
- expired authentication;
- network change;
- laptop sleep;
- UI deployment/reload;
- user starting and stopping monitoring;
- silent websocket gaps.

A supervised headless collector must be built before claiming complete-day coverage.

Qualification: current code sends a wildcard running-trade subscription:

```text
encodeRunningTrade(userId, "*", websocketKey, accessToken)
```

Therefore, while active, the collector appears intended to receive all symbols, not only manually watched symbols. The real biases known today are active-time coverage, connection availability, feed behavior, and possible source-side filtering. Symbol-selection bias must be tested from captured symbol coverage rather than assumed.

Required daily coverage record:

```text
collector ID
collector session ID
connection start/end
feed gap intervals
reconnect count
authentication failures
first/last event time
events per minute
symbols observed per minute
expected market-session minutes
coverage percentage
```

## 3.3 Receipt time and market event time must be separated

Accepted. The current browser timestamp is not proven to be exchange event time. It may contain:

- network latency;
- websocket batching;
- client event-loop delay;
- parser scheduling delay;
- clock skew;
- reconnect replay behavior.

The schema must distinguish:

```text
source_event_time      // if supplied upstream
collector_received_at // local collector receipt instant
server_ingested_at    // server acceptance instant
```

Clustering should prefer source event time when its semantics are verified. Receipt time is a fallback with explicitly lower timestamp quality.

Before selecting 100–1,500 ms cluster gaps, run two simultaneous collectors and probabilistically match events. Measure:

- receipt-time difference distribution;
- median, P90, P95, P99 difference;
- event order disagreement rate;
- unmatched-event rate;
- duplicate/replay behavior around reconnects.

No candidate clustering gap below the demonstrated timing noise floor should be promoted.

## 3.4 Intra-connection dedup and cross-collector reconciliation are different problems

Accepted.

### Intra-connection/reconnect handling

Use deterministic metadata where available:

```text
connection ID
local sequence
upstream sequence/trade ID, if present
raw payload identity, if safe and stable
```

### Cross-collector reconciliation

Without upstream event identity, use probabilistic matching:

```text
same symbol
same side
same price
same lot
receipt/source times within calibrated tolerance
compatible local ordering
```

Report:

- exact match rate;
- fuzzy match rate;
- ambiguity rate;
- unmatched rate;
- estimated duplicate rate.

Do not silently convert fuzzy matching into a claim of exact exchange-event identity.

## 3.5 Invalid timestamps must not be silently replaced

Accepted. Replacing invalid or missing `observedAt` with `new Date()` creates plausible-looking but false event time. Research ingestion must reject invalid rows or quarantine them with explicit timestamp-quality status.

Preferred policy:

```text
Valid source event timestamp:
  accept

No source event timestamp, valid collector receipt timestamp:
  accept only as receipt-timed event with lower quality

No valid event or receipt timestamp:
  reject/quarantine
```

`trade_date` must be derived from the original validated instant using `Asia/Jakarta`, never from a timezone-less truncated string.

## 3.6 Live and replay must use one pure engine

Strongly accepted. This is now an architectural requirement.

Target:

```text
Pure Net Pressure engine
  input:
    ordered events
    explicit clock/watermark
    versioned configuration
    reference data

  output:
    finalized execution waves
    rolling statistics
    signals
    opportunities
    diagnostics
```

Consumers:

```text
Browser hook → adapter around pure engine
Headless collector/research worker → same pure engine
Historical replay → same pure engine
```

Timers must be represented by an explicit clock or watermark event so replay does not depend on browser scheduling.

Code reuse alone is not sufficient if live execution still relies on implicit wall-clock behavior. Identical ordered inputs, clock advances, reference data, and configuration must produce identical outputs.

---

## 4. Qualified Agreements

## 4.1 Retention duration must be measured, not guessed

The review recommends immediately changing TTL to twelve months and describes cost as almost zero. Urgency is correct; cost certainty is not established by repository evidence.

Decision:

- protect expiring data immediately;
- measure daily compressed storage and operational load;
- choose hot and archive retention from measured capacity;
- target rebuildability, not an arbitrary TTL number.

Likely design:

```text
Hot raw table: fast operational queries, shorter TTL
Cold raw archive: durable, lower-cost retention
Execution-wave table: long-lived derived cache
Feature/outcome tables: durable and versioned
```

## 4.2 Daily facts are QA anchors, not automatic truth

Reconciliation against `trade_flow_daily` and `daily_ohlc` is high-value and accepted.

But discrepancies may arise from legitimate semantic differences:

- different source feeds;
- market-session boundaries;
- auction inclusion;
- aggressive/passive classification method;
- corrections and late events;
- universe filtering;
- duplicate handling;
- lot/share conversion;
- corporate actions;
- data vendor revisions.

The reconciliation job must first document comparable semantics. It should produce diagnostics, not blindly overwrite one source from another.

Initial checks:

```text
captured total value / daily OHLC value
captured total volume / daily OHLC volume
captured symbol count / expected symbol count
captured aggressive buy-sell balance / comparable daily flow facts
coverage by minute and market session
```

## 4.3 Market regime scope must be explicit

Accepted. Until complete wildcard-feed coverage is demonstrated, use:

```text
Monitored-universe regime
```

Only use “market regime” after documenting:

- expected universe;
- observed universe;
- liquidity coverage;
- event coverage across the full session;
- missing-symbol policy.

IHSG can serve as an anchor only when its value is known at the event timestamp. End-of-day IHSG values cannot become intraday features. They remain valid post-session diagnostics and excess-return labels.

---

## 5. Methodology Revisions

## 5.1 Pilot models use gates, not fitted continuous weights

The original eight-family weighted score is a research hypothesis, not a pilot calibration target.

Pilot decision rule should be interpretable and low-dimensional, for example:

```text
flowSurprise >= threshold
AND largeParticipation >= threshold
AND persistenceBuckets >= 2
AND dataQuality >= threshold
AND lifecycle not in {MATURE, DECAYING, INVALIDATED}
```

Candidate thresholds are calibrated monotonically on the calibration period and frozen before test evaluation.

Continuous weighting or machine-learned ranking is deferred until sufficient days and independent events exist.

## 5.2 Primary metrics are pre-registered

### Bullish primary metric

```text
Mean net 30-minute return after fees and liquidity-adjusted slippage
```

Primary event family for the first validation cycle:

```text
Bullish momentum/accumulation opportunities that pass the pre-registered pilot gate
```

Primary comparator:

```text
Matched simple normalized-flow baseline at the same decision times and liquidity strata
```

Primary promotion decision reads this metric only. Other horizons and MFE/MAE are diagnostics unless a later research version pre-registers a different objective.

### Bearish/risk primary metric

Because executable shorting is not assumed, bearish events are evaluated as risk warnings.

Primary avoided-loss metric:

```text
Difference in mean 30-minute forward return between distribution-warning events and matched symbol/time/liquidity control observations
```

A useful warning should identify materially worse future long returns than matched controls.

Secondary risk metrics:

- reduction in 30-minute MAE if an existing long exits on warning;
- avoided drawdown versus hold;
- warning lead time before adverse move;
- false-exit cost when price recovers.

## 5.3 Flow-surprise history begins pooled

Initial baseline hierarchy:

```text
liquidity band + time-of-day bucket
→ liquidity band
→ unavailable
```

Per-symbol baselines activate only after a pre-registered minimum, initially at least 30 complete comparable observations per bucket or an equivalent robust sample rule.

Persist daily aggregate baseline statistics so learning survives raw hot-table TTL:

```text
count
median
MAD
quantiles
coverage
baseline version
```

## 5.4 Unequal-duration buckets use rates or normalized surprise

For buckets such as 0–1m, 1–5m, 5–15m, and 15m–session, acceleration and decay must not compare raw value.

Use one of:

```text
flow value per minute
flow value per observed second
normalized flow surprise
participation-adjusted directional intensity
```

Direction persistence can remain categorical, but magnitude comparisons require duration normalization.

## 5.5 Multiple-comparison control begins with research discipline

The first validation cycle freezes:

- one primary bullish event family;
- one primary bullish horizon;
- one primary metric;
- one primary comparator;
- one primary cost model;
- one pilot gate definition;
- one cluster version.

All other combinations are exploratory. Exploratory findings must be confirmed in a later untouched period before promotion.

---

## 6. Revised Work Order

## Phase -1 — Immediate data-preservation stop-loss

1. Measure current oldest/newest raw partitions and daily compressed size.
2. Identify raw partitions approaching TTL deletion.
3. Protect expiring partitions through a reviewed TTL extension or cold archive.
4. Add disk-capacity and ClickHouse health monitoring.
5. Record retention decision and rollback procedure.

No feature work has higher priority than preventing irreversible data loss.

## Phase 0 — Ingest correctness

1. Preserve millisecond timestamps using `DateTime64(3, 'UTC')`.
2. Remove silent `new Date()` event-time substitution.
3. Derive Jakarta trading date from the validated original instant.
4. Separate source, receipt, and ingestion timestamps.
5. Rename ambiguous collector `session_id` semantics where migration permits.
6. Add timestamp-quality and rejection metrics.

## Phase 1 — Independent collection and coverage

1. Inspect websocket payload for upstream timestamp, event/trade ID, and sequence.
2. Build supervised headless wildcard collector.
3. Persist collector session, connection, sequence, and health metadata.
4. Define expected daily universe from a rule known before the session.
5. Record actual symbol/time coverage.
6. Add operator-visible collector health and feed-gap alerts.
7. Run dual-collector jitter and reconciliation experiment.
8. Run daily reconciliation against OHLC and compatible flow facts.

## Phase 2 — Shared pure engine

1. Extract clustering and rolling-flow logic from React hook.
2. Represent time advancement explicitly.
3. Make browser hook a thin adapter.
4. Make replay and collector use the same engine.
5. Add deterministic equivalence and conservation tests.

## Phase 3 — Execution Wave Engine V2

1. Add wave shape fields.
2. Separate size tier and reconstruction confidence.
3. Add tick-aware path tolerance.
4. Calibrate candidate timing ranges above observed jitter floor.
5. Persist versioned finalized waves.

## Phase 4 — Low-dimensional feature layer

1. Large/small decomposition.
2. Large participation.
3. Large-small divergence.
4. Duration-normalized persistence and acceleration.
5. Pooled flow surprise.
6. Price-flow divergence.
7. Data-quality and freshness gates.

## Phase 5 — Early event and outcome accumulation

Start this phase as soon as Phase 1 provides reliable collection, even before every advanced feature is complete.

1. Persist immutable baseline feature snapshots.
2. Persist lifecycle changes.
3. Generate 5m/15m/30m/60m/EOD outcomes.
4. Generate MFE/MAE and executability flags.
5. Version every snapshot and label.
6. Recompute richer features later from retained raw data.

## Phase 6 — Lifecycle, regime, and decision UI

1. Add explicit lifecycle state.
2. Label regime by verified universe scope.
3. Expose collector/data quality.
4. Show large participation and reconstruction confidence.
5. Keep structural conviction separate from empirical evidence.

## Phase 7 — Pre-registered pilot validation

1. Freeze one pilot gate.
2. Freeze cluster and feature versions.
3. Freeze primary bullish and bearish metrics.
4. Evaluate against primary matched baseline.
5. Report exploratory metrics separately.
6. Do not fit eight continuous weights.

## Phase 8 — Walk-forward calibration

Proceed only after minimum history and event counts are met.

1. Evaluate ablations.
2. Run time-ordered folds.
3. Calibrate monotonic score mapping.
4. Add continuous weighting only if it provides stable incremental lift.
5. Publish empirical statistics only above sample gates.

---

## 7. Additional Acceptance Criteria

### Collection

- collector runs independently of UI;
- full expected session coverage is measured, not assumed;
- feed gaps and reconnects are durable records;
- wildcard subscription coverage is verified against expected universe;
- operator can see collector health immediately.

### Time quality

- source, receipt, and ingestion time are distinguishable;
- missing event time never becomes fabricated event time silently;
- sub-second cluster parameters remain above measured timing-noise floor;
- timezone conversion has deterministic tests around UTC/Jakarta day boundaries.

### Deduplication

- deterministic intra-connection dedup is tested separately;
- cross-collector matching reports ambiguity;
- no probabilistic match is represented as exact identity;
- raw and deduplicated counts are both retained for audit.

### Engine architecture

- identical ordered input, clock advances, references, and config produce identical output;
- browser and replay adapters contain no duplicate clustering formula;
- every source row contributes to total flow exactly once;
- every finalized wave conserves source lot and value.

### Research

- pilot gate and primary metric are frozen before test labels are inspected;
- unequal-duration bucket magnitudes are rate-normalized;
- per-symbol flow surprise remains unavailable until sample threshold is met;
- daily reconciliation failures quarantine affected periods from primary analysis;
- bearish value is measured as avoided loss, not hypothetical short profit.

---

## 8. Final Position

The review changes execution priority more than research direction.

The central alpha hypothesis remains:

```text
abnormal execution flow
+ meaningful large-wave participation
+ persistence
+ large-small divergence
+ delayed/asymmetric price response
+ compatible regime
+ sufficient data quality and liquidity
```

But this hypothesis is not worth optimizing until the system can answer four foundational questions:

1. Did it collect the whole intended session and universe?
2. Which timestamp represents market event time, and how noisy is it?
3. Can live output be reproduced from retained raw events?
4. Does the pattern outperform simple matched baselines after costs?

Revised priority:

```text
preserve data
→ collect independently
→ establish time and identity quality
→ share one pure live/replay engine
→ improve execution-wave inference
→ build low-dimensional features
→ accumulate outcomes early
→ validate with pre-registered metrics
→ calibrate only after sufficient evidence
```

This revision is stricter, more operationally realistic, and less likely to produce a sophisticated model on an irreproducible dataset.

The product direction has since been extended—without weakening these foundation requirements—to combine executed trade flow with realtime displayed-liquidity response and optional sampled order-queue structure. The canonical extension and its `T` vs `T+B` vs `T+B+Q` ablation design are recorded in `docs/net-pressure-liquidity-intelligence-plan.md`. Queue data remains sampled structural evidence, not proof of spoofing, cancellation intent, participant identity, or parent-order identity.

---
---

# Bagian II — Balasan Reviewer (Claude), dengan Pengukuran Empiris

**Menanggapi:** Bagian I di atas (respons terhadap `net-pressure-v4-plan-review.md`)
**Tanggal:** 2026-07-13
**Metode:** Ketiga kualifikasi di Bagian I §1 tidak saya perdebatkan secara retoris — saya **ukur langsung** dari ClickHouse (`analytics.net_pressure_trade_raw`), Postgres (`market.daily_ohlc`), dan kode yang berjalan. Semua angka di bawah adalah hasil query hari ini dan bisa direproduksi.

---

## 1. Posisi Umum

Respons di Bagian I berkualitas tinggi dan dalam beberapa hal **memperbaiki review saya sendiri**. Tiga kontribusinya yang menurut saya lebih baik dari formulasi asli saya:

1. **Phase -1 sebagai "data-preservation stop-loss"** — framing yang lebih tepat daripada "langkah #0" saya, karena memisahkan *mencegah kehilangan* (darurat) dari *memilih retensi permanen* (keputusan terukur).
2. **Watermark/clock eksplisit pada pure engine (§3.6)** — benar bahwa berbagi kode saja tidak cukup; formulasi saya ("satu modul pure") belum menutup lubang wall-clock implisit. Timer flush 16 detik dan idle-check di hook saat ini memang bergantung pada scheduling browser; representasi waktu sebagai input eksplisit adalah syarat determinisme yang sesungguhnya.
3. **Metrik avoided-loss yang operasional (§5.2)** — definisi "selisih mean forward return 30 menit vs kontrol yang dipadankan" lebih konkret dari usulan saya.

Ketiga kualifikasi terhadap review saya (§1 poin 1–3) sebagian **benar dan saya terima**, sebagian **terjawab oleh pengukuran**. Rinciannya di bawah — dan pengukuran itu sendiri menghasilkan dua temuan baru yang tidak ada di dokumen mana pun, salah satunya membatalkan sebagian desain dedup di `net-pressure-alpha-validation.md`.

---

## 2. Verifikasi Empiris atas Tiga Kualifikasi

### 2.1 Kualifikasi #1 (biaya retensi "harus diukur, bukan ditebak") — prosedurnya benar, dan pengukurannya sekarang sudah ada

Bagian I benar menegur klaim saya "biaya hampir nol" karena tidak disertai bukti. Jadi saya ukur:

```text
analytics.net_pressure_trade_raw (hari ini):
  rows:           3.622.040  (4 hari trading: 07-06, 07-07, 07-09, 07-13)
  compressed:     15,77 MiB
  uncompressed:   131,35 MiB
  rasio kompresi: 8,3×
  → ± 4 MiB/hari terkompresi (dengan coverage sesi pagi saja)

Konteks kapasitas:
  total seluruh ClickHouse (semua tabel, semua part aktif): 3,22 GiB
  disk host: 146 GB, terpakai 57 GB, bebas 82 GB
```

Proyeksi konservatif: dengan coverage sesi penuh (≈2× baris) dan universe penuh, ±8–10 MiB/hari → **±2–2,5 GB terkompresi untuk 245 hari trading (12 bulan)** — sekitar 3% dari ruang disk yang tersisa, lebih kecil dari footprint ClickHouse yang ada sekarang.

**Kesimpulan:** langkah 1–2 dari checklist sizing Bagian I §4.1 sudah selesai dengan angka di atas. Tidak ada lagi alasan menunda: TTL bisa diperpanjang **hari ini** dengan satu `ALTER`, dan sisa checklist (monitoring disk, prosedur arsip/restore) dikerjakan menyusul tanpa menahan keputusan. Arsitektur hot/cold di §4.1 tetap desain akhir yang baik, tapi jangan sampai menjadi prasyarat — pada laju 4 MiB/hari, risiko "TTL 12 bulan langsung" secara operasional nol, sedangkan risiko menunggu adalah kehilangan data yang tidak bisa dibeli kembali.

### 2.2 Kualifikasi #2 (wildcard subscription) — **saya koreksi klaim saya**, tapi pengukuran menunjukkan masalah coverage yang lebih parah dari dugaan kedua dokumen

Bagian I benar: `use-net-pressure-engine-v2.ts:456` memang mengirim `encodeRunningTrade(userId, "*", ...)`, dan data mengonfirmasi wildcard-nya bekerja — **1.198–1.238 simbol unik per hari terkoleksi** (1.368 unik total). Klaim saya bahwa universe terfilter watchlist **salah**, dan bagian itu saya tarik.

Namun pengukuran coverage waktu memvalidasi kekhawatiran inti dengan angka yang lebih buruk dari perkiraan siapa pun:

```text
trade_date   first_evt (UTC)   last_evt (UTC)   span     WIB          sesi sore?
2026-07-06   02:02:16          05:00:00         3,0 jam  09:02–12:00  TIDAK
2026-07-07   02:23:41          06:35:38         4,2 jam  09:23–13:35  ±5 menit
2026-07-09   02:02:07          05:00:00         3,0 jam  09:02–12:00  TIDAK
2026-07-13   02:03:17          05:00:00         2,9 jam  09:03–12:00  TIDAK

Hari trading tanpa data sama sekali: 2026-07-08 (Rab), 2026-07-10 (Jum)
```

Tiga fakta terukur:

1. **Sesi sore (13:30–16:00 WIB) belum pernah terkoleksi.** Semua data yang ada adalah sesi pagi.
2. **2 dari 6 hari trading terakhir hilang total.**
3. **Koleksi selalu mulai ±2 menit setelah open** — opening auction dan menit-menit pertama (yang paling padat dan paling relevan untuk sinyal MORNING_CONTINUATION/EARLY_IGNITION) tidak tertangkap.

Ada indikasi masalah keempat. Rekonsiliasi nilai tertangkap vs nilai harian `market.daily_ohlc` untuk 2026-07-09:

```text
simbol   tertangkap (09:02–12:00)   nilai harian   rasio
BBCA     Rp 445,5 M                 Rp 1.113,9 M   40,0%
BBRI     Rp 255,5 M                 Rp   675,7 M   37,8%
BMRI     Rp 163,7 M                 Rp   436,8 M   37,5%
TLKM     Rp  52,6 M                 Rp   171,1 M   30,8%
```

Sesi pagi IDX normalnya menyumbang porsi nilai harian yang jauh lebih besar dari 31–40%. Sebagian selisih dijelaskan oleh opening auction yang terlewat, tapi angka serendah ini membuka kemungkinan **feed gap atau throttling di sisi sumber saat subscribe wildcard** — persis "possible source-side filtering" yang Bagian I §3.2 sebutkan sebagai hipotesis. Ini sekarang punya bukti awal dan harus masuk daftar uji collector headless (Phase 1 butir 5: "record actual symbol/time coverage" perlu diperluas menjadi *value-coverage vs OHLC*, bukan hanya cacah simbol/menit).

**Kesimpulan:** revisi Bagian I ("active-time coverage bias, bukan symbol-selection bias") diterima dan sekarang terkuantifikasi. Konsekuensi praktisnya lebih tajam dari yang ditulis kedua dokumen: dengan data yang ada, **tidak satu pun hari memenuhi syarat "complete-day coverage"**, sehingga headless collector bukan sekadar prioritas Phase 1 — ia adalah gerbang bagi semua label EOD, next-open, dan next-close di rencana validasi.

### 2.3 Kualifikasi #3 (daily facts bukan ground truth otomatis) — diterima tanpa keberatan

Formulasi Bagian I §4.2 lebih hati-hati dari review saya dan saya adopsi penuh: rekonsiliasi adalah *diagnostik dengan semantik terdokumentasi*, bukan pembanding kebenaran. Tabel rekonsiliasi di §2.2 di atas adalah contoh nyata kegunaannya sekaligus batasnya — rasio 31–40% baru bermakna setelah kita tahu jendela koleksi hanya 3 jam; tanpa konteks itu angkanya menyesatkan. Checklist "initial checks" di §4.2 sudah tepat; usulan tambahan kecil: jalankan per-menit, bukan hanya per-hari, supaya feed gap intra-sesi kelihatan.

---

## 3. Temuan Baru dari Pengukuran: Desain Dedup Kunci-Detik di Alpha-Validation Tidak Layak Pakai

Ini temuan paling penting dari riset hari ini, dan tidak ada di ketiga dokumen sebelumnya.

`net-pressure-alpha-validation.md` mendefinisikan dedup raw dengan kunci `hash(trade_date, toStartOfSecond(observed_at), symbol, action, price, lot, source)` dan gate kualitas *"raw duplicate rate ≤ 10% per hari, atau hari dikarantina"*. Saya ukur tingkat tabrakan kunci itu pada data nyata:

```text
trade_date   baris        baris "berlebih" pada kunci-detik   tingkat tabrakan
2026-07-06     807.981    175.629                             21,7%   (3 sesi collector)
2026-07-07     501.887    130.602                             26,0%   (2 sesi)
2026-07-09   1.173.013    414.272                             35,3%   (1 sesi)
2026-07-13   1.139.159    449.200                             39,4%   (2 sesi)
```

Dua implikasi:

1. **Gate "≤10% atau karantina" akan mengarantina 100% hari yang ada.** Gate itu dikalibrasi tanpa melihat data.
2. **Mayoritas tabrakan ini kemungkinan besar bukan duplikat.** Bukti kuncinya: 2026-07-09 hanya punya **satu** sesi collector, sehingga duplikasi lintas-sesi mustahil — tapi tabrakannya justru 35,3%, *seluruhnya di dalam satu koneksi*. Penjelasan yang paling konsisten: pada saham likuid, banyak trade sah yang identik (simbol, sisi, harga, lot yang sama) terjadi dalam satu detik yang sama, dan truncation ke detik meleburkan mereka. Rekonsiliasi §2.2 mendukung: kalau 35% baris dibuang sebagai "duplikat", nilai tertangkap sesi pagi BBCA jatuh ke ±25% dari nilai harian — makin tidak masuk akal, bukan makin akurat.

Yang **tidak bisa** dibedakan pada presisi detik: trade sah yang identik vs retransmit upstream dalam satu koneksi. Inilah bentuk paling konkret dari argumen millisecond + `local_sequence`: bukan hanya untuk clustering, tapi karena **dedup yang benar tidak mungkin dilakukan pada data yang ada sekarang**.

**Rekomendasi revisi untuk dokumen alpha-validation:**

- jangan jalankan dedup kunci-detik pada data historis yang ada — itu akan menghapus ±sepertiga volume riil; untuk data pra-migrasi, dedup hanya boleh lintas-sesi-collector (kunci + `session_id` berbeda), bukan intra-sesi;
- setelah migrasi millisecond + `local_sequence`, ukur ulang tingkat tabrakan pada presisi ms — jika sisa tabrakannya mendekati nol, hipotesis "trade sah dalam detik yang sama" terkonfirmasi dan gate kualitas bisa dikalibrasi dari distribusi nyata;
- gate "≤10%" diganti: ditetapkan ulang dari data setelah presisi ms tersedia, dengan pemisahan eksplisit antara *collision rate* (kunci lebur) dan *duplicate rate* (event pasar ganda).

Satu catatan tambahan dari data universe: 1.368 simbol unik melebihi jumlah saham tercatat IDX — feed wildcard mencakup waran (akhiran -W), rights, dan instrumen terstruktur. Aturan universe harian (Bagian I Phase 1 butir 4) harus eksplisit mendefinisikan kelas instrumen yang masuk riset, bukan hanya daftar simbol.

---

## 4. Butir yang Saya Pertahankan, Dipersempit, atau Serahkan

| Butir | Posisi akhir saya |
|---|---|
| TTL diperpanjang hari ini | **Dipertahankan, kini dengan angka.** Sizing yang diminta Bagian I §4.1 sudah selesai (±4 MiB/hari; proyeksi 12 bulan ±2,5 GB; disk bebas 82 GB). Phase -1 bisa dieksekusi hari ini juga. |
| Bias pemilihan simbol oleh watchlist | **Ditarik.** Wildcard terkonfirmasi di kode dan di data (±1.200 simbol/hari). |
| Bias coverage waktu | **Dipertahankan dan diperkuat.** Terukur: hanya sesi pagi, 2/6 hari hilang, opening auction selalu terlewat, dan value-coverage 31–40% mengindikasikan kemungkinan gap dalam jendela koleksi. |
| Rekonsiliasi harian otomatis | **Dipertahankan dengan kualifikasi Bagian I §4.2 diadopsi**, plus granularitas per-menit. |
| Desain dedup alpha-validation | **Temuan baru:** kunci-detik tidak layak; gate 10% harus dikalibrasi ulang; dedup intra-sesi ditunda sampai presisi ms + sequence tersedia (lihat §3). |
| Pure engine + clock eksplisit | **Formulasi Bagian I §3.6 lebih baik dari milik saya — diadopsi.** |
| Gerbang biner untuk pilot, pre-registration metrik | **Selaras penuh**; §5.1–5.2 Bagian I adalah versi final yang saya dukung. |

---

## 5. Posisi Akhir

Urutan kerja revisi di Bagian I §6 (Phase -1 → 8) saya setujui tanpa perubahan struktural. Dengan pengukuran hari ini, tiga aksi pertamanya menjadi eksekutabel sekarang juga, bukan setelah studi:

1. **Hari ini:** `ALTER TABLE analytics.net_pressure_trade_raw MODIFY TTL observed_at + INTERVAL 12 MONTH` — justifikasi kapasitas sudah terukur, partisi tertua (2026-07-06) berumur 7 hari dan mulai terancam TTL 14 hari minggu ini.
2. **Minggu ini:** headless collector — data membuktikan tidak ada satu pun hari dengan coverage sesi penuh, dan dua hari trading sudah hilang permanen dalam seminggu terakhir.
3. **Bersamaan dengan Phase 0:** jangan implementasikan dedup kunci-detik dari dokumen alpha-validation; tandai bagian itu sebagai superseded oleh temuan §3 di atas.

Ketidaksepakatan substantif antara review saya dan Bagian I, setelah diukur, praktis tinggal nol: satu kualifikasi terbukti benar dan saya tarik klaimnya (wildcard), satu terjawab oleh data sehingga kehati-hatiannya tidak lagi menunda aksi (biaya retensi), dan satu saya adopsi penuh (semantik rekonsiliasi). Sisanya adalah konvergensi — dan datanya sendiri, begitu diperiksa, ternyata berbicara lebih keras daripada kedua dokumen: *sistem ini belum pernah melihat satu hari trading yang utuh.* Itu kalimat yang harus menggerakkan minggu ini.
