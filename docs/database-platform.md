# Database Platform

## Tujuan

Base platform v2 sekarang dikunci ke scope collector-core. Tujuannya sederhana: dependency platform lokal harus cukup untuk reference sync, OHLCV, Fundamental, Broker, Trade Flow, dan ownership manual upload tanpa membawa baggage schema yang belum benar-benar dipakai.

## Local Runtime

Local development memakai Docker untuk dependency platform, bukan untuk app shell.

- `Postgres + TimescaleDB`
  Dipakai untuk reference dan latest-state market data yang masih butuh integritas relasional kuat.
- `ClickHouse`
  Dipakai untuk fact table analytics collector yang append-heavy.
- `Redis`
  Dipakai untuk cache, job coordination ringan, locks singkat, dan idempotency helpers.

App `Next.js` tetap jalan di host machine supaya iterasi App Router, Turbopack, dan frontend debugging tetap cepat.

## Target Data Split

### Postgres + TimescaleDB

Tetap di Postgres karena relasi, mutability, dan latest-state semantics lebih penting daripada columnar analytics:

- `app.stocks`
  Menyimpan universe emitent plus stock info penting dari Stockbit `/emitten/{symbol}/info`
- `app.brokers`
- `market.daily_ohlc`
- `market.fundamentals_current`
- `market.fundamental_ratio_series`
- `market.fundamental_stats_current`
- `market.fundamental_dividend_history`
- `market.ownership_current`
- `market.ownership_changes`
- `market.ownership_uploads`

### ClickHouse

Masuk ke ClickHouse karena pola aksesnya dominan append-heavy, scan-heavy, dan aggregation-heavy:

- `analytics.broker_flow_daily`
- `analytics.trade_flow_daily`
- `analytics.trade_flow_tier_daily`
- `analytics.trade_flow_zone_daily`
- `analytics.trade_flow_tier_broker_daily`
- `analytics.trade_flow_zone_broker_daily`

### Redis

Tidak menjadi source of truth. Redis hanya untuk:

- response cache
- query result cache
- websocket/session-adjacent ephemeral state
- ingest coordination ringan

## Mapping Dari Schema Lama Yang Masih Dipertahankan

| Tabel Lama | Target Utama | Catatan |
| --- | --- | --- |
| `Stock` | Postgres `app` | Reference master data |
| `Broker` | Postgres `app` | Reference master data |
| `OHLC` | Postgres `market` | Kandidat hypertable by `date` |
| `Fundamental` | Postgres `market` | Latest-state raw + normalized slices |
| `Ownership` | Postgres `market` | Latest-only state + delta log manual upload |
| `BrokerTransaction` | ClickHouse `analytics.broker_flow_daily` | Digabung ke canonical broker stock-day fact |
| `BrokerSummary` | ClickHouse `analytics.broker_flow_daily` | Digabung ke canonical broker stock-day fact |
| `BidOffer` | ClickHouse `analytics` | Sudah direframe menjadi `Trade Flow` dan disimpan sebagai tabel `trade_flow_*` |

## Ownership Note

Ownership collector aktif sekarang hanya memakai manual upload PDF KSEI investor di atas 1%.

Boundary yang sengaja dipilih:

- tidak ada automated IDX fetch di runtime v2 saat ini
- `market.ownership_current` hanya menyimpan snapshot latest
- `market.ownership_changes` hanya menyimpan perubahan saat snapshot date maju
- upload dengan snapshot date yang sama dipakai untuk replace current state jika file sebelumnya perlu dikoreksi

Rujukan konteks:

- [ownership-collector-audit.md](/home/bayw/Documents/Next/TAKSAKA/morfostocks/morfostocks_v2/docs/ownership-collector-audit.md)
- [004-ownership-manual-upload-latest-plus-delta.md](/home/bayw/Documents/Next/TAKSAKA/morfostocks/morfostocks_v2/docs/adrs/004-ownership-manual-upload-latest-plus-delta.md)

## Broker Note

Broker analytics sekarang live di satu canonical fact:

- `analytics.broker_flow_daily`

Tabel ini menyimpan snapshot `ALL` dan `FOREIGN` per `trade_date + broker_code + stock_symbol`. `LOCAL` sengaja tidak dipersist karena dihitung sebagai turunan saat query.

Rujukan konteks:

- [broker-collector-audit.md](/home/bayw/Documents/Next/TAKSAKA/morfostocks/morfostocks_v2/docs/broker-collector-audit.md)
- [sb-broker-summary.md](/home/bayw/Documents/Next/TAKSAKA/morfostocks/morfostocks_v2/docs/sb-broker-summary.md)
- [003-broker-flow-canonical-fact.md](/home/bayw/Documents/Next/TAKSAKA/morfostocks/morfostocks_v2/docs/adrs/003-broker-flow-canonical-fact.md)

## Kenapa Tidak Memaksa Satu Database

Karena workload lama sudah menunjukkan dua karakter yang sangat berbeda:

- aplikasi butuh data yang transactional dan relational
- halaman analisis butuh scan dan aggregate dalam volume besar

Satu engine bisa dipaksa melakukan keduanya, tapi itu biasanya membuat schema, index, dan query strategy saling bertabrakan. Morfostocks V2 lebih sehat kalau boundary ini dipisah dari awal.

## Current Rule

Platform dianggap sehat hanya jika:

- semua tabel aktif punya producer collector yang nyata
- semua tabel aktif punya consumer atau alasan baca yang jelas
- bootstrap script membersihkan artefak lama
- verify script memeriksa exact inventory, bukan hanya subset count

Dokumen yang melengkapi boundary collector-core ini:

- [schema-blueprint.md](/home/bayw/Documents/Next/TAKSAKA/morfostocks/morfostocks_v2/docs/schema-blueprint.md)
- [collector-core-audit.md](/home/bayw/Documents/Next/TAKSAKA/morfostocks/morfostocks_v2/docs/collector-core-audit.md)
- [redis-cache-strategy.md](/home/bayw/Documents/Next/TAKSAKA/morfostocks/morfostocks_v2/docs/redis-cache-strategy.md)
- [001_core_operational.sql](/home/bayw/Documents/Next/TAKSAKA/morfostocks/morfostocks_v2/db/blueprints/postgres/001_core_operational.sql)
- [001_analytics_facts.sql](/home/bayw/Documents/Next/TAKSAKA/morfostocks/morfostocks_v2/db/blueprints/clickhouse/001_analytics_facts.sql)
