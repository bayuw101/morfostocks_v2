# Broker Collector Audit

Audit broker dimulai pada `2026-04-03` sebelum redesign, lalu dieksekusi dalam pass yang sama.

## Current Runtime

### Collector

Implementasi aktif:

- [sync-broker.ts](/home/bayw/Documents/Next/TAKSAKA/morfostocks/morfostocks_v2/src/features/collectors/broker/sync-broker.ts)
- [sync-broker.test.ts](/home/bayw/Documents/Next/TAKSAKA/morfostocks/morfostocks_v2/src/features/collectors/broker/sync-broker.test.ts)

Collector sekarang:

- fetch pasangan endpoint `INVESTOR_TYPE_ALL` dan `INVESTOR_TYPE_FOREIGN`
- paging sampai payload kosong
- merge keduanya ke grain canonical `trade_date + broker_code + stock_symbol`
- menulis hasilnya ke satu fact `analytics.broker_flow_daily`

### Storage

Tabel ClickHouse aktif:

- `analytics.broker_flow_daily`

Write path aktif:

- [broker-flow-write-repository.ts](/home/bayw/Documents/Next/TAKSAKA/morfostocks/morfostocks_v2/src/features/data-platform/repositories/broker-flow-write-repository.ts)
- [001_analytics_facts.sql](/home/bayw/Documents/Next/TAKSAKA/morfostocks/morfostocks_v2/db/blueprints/clickhouse/001_analytics_facts.sql)

## Audit Findings That Drove The Redesign

Temuan audit awal yang sekarang sudah diselesaikan:

1. Collector broker lama masih membaca kontrak payload lama, bukan `broker_activity_transaction`.
2. Schema broker lama terpecah menjadi `summary` dan `transaction` fact padahal source aktif sudah aggregated per broker-stock-day.
3. Query shape brokerflow dan brokermology lebih cocok dengan satu canonical fact daripada dua tabel legacy-compatible.
4. Metadata seperti `company_detail`, `corpaction`, dan `notation` tidak layak masuk fact analytics broker.

## Canonical Design

### Table

- `analytics.broker_flow_daily`

Grain:

- `trade_date + broker_code + stock_symbol`

### Stored Snapshots

Satu row menyimpan dua snapshot:

- `ALL`
- `FOREIGN`

Kolom inti:

- `all_buy_value`
- `all_buy_lot`
- `all_buy_freq`
- `all_buy_avg_price`
- `all_sell_value`
- `all_sell_lot`
- `all_sell_freq`
- `all_sell_avg_price`
- `foreign_buy_value`
- `foreign_buy_lot`
- `foreign_buy_freq`
- `foreign_buy_avg_price`
- `foreign_sell_value`
- `foreign_sell_lot`
- `foreign_sell_freq`
- `foreign_sell_avg_price`

Kolom net:

- `all_net_value`
- `all_net_lot`
- `all_net_freq`
- `foreign_net_value`
- `foreign_net_lot`
- `foreign_net_freq`

### Deliberately Not Stored

Tidak disimpan:

- raw JSON snapshot
- `LOCAL` sebagai snapshot fisik
- `company_detail.*`
- `bandar_detector_json`
- tabel terpisah `broker_summary_raw`
- tabel terpisah `broker_transactions_raw`

## Collector Rules

Aturan collector aktif sekarang:

1. Fetch `ALL` dan `FOREIGN` selalu berpasangan untuk setiap broker-date.
2. Window hanya ditulis kalau kedua snapshot selesai penuh.
3. Replace write berjalan per `broker_code + trade_date`.
4. Side ditentukan dari array asal `brokers_buy` atau `brokers_sell`, bukan dari sign source.
5. Metric `SELL` disimpan absolut.
6. `LOCAL` dihitung saat query sebagai `ALL - FOREIGN`.
7. Kalau pagination melebihi batas aman tanpa payload kosong, collector gagal keras.

## Result

Broker domain sekarang lebih jujur terhadap source contract dan lebih cocok untuk target brokerflow seperti di Fortuna:

- broker-centric reads
- stock-centric reads
- matrix `broker x emitent x date`
- toggle `ALL / FOREIGN / LOCAL`

ADR final untuk keputusan ini ada di [003-broker-flow-canonical-fact.md](/home/bayw/Documents/Next/TAKSAKA/morfostocks/morfostocks_v2/docs/adrs/003-broker-flow-canonical-fact.md).
