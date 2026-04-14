# ADR 003: Canonical Broker Flow Fact

## Status

Accepted

## Context

Runtime broker saat ini masih memakai dua tabel ClickHouse:

- `analytics.broker_transactions_raw`
- `analytics.broker_summary_raw`

Desain ini berasal dari compatibility layer terhadap model Morfostocks lama. Sementara source contract broker yang akan dipakai selanjutnya adalah endpoint Stockbit `broker/activity` yang sudah mengembalikan aggregated broker-stock-day activity, dan kebutuhan brokerflow modern juga berpusat pada grain yang sama.

## Decision

Redesign broker analytics berikutnya akan mengkonsolidasikan broker fact menjadi satu canonical table:

- `analytics.broker_flow_daily`

Grain:

- `trade_date + broker_code + stock_symbol`

Satu row menyimpan snapshot:

- `ALL`
- `FOREIGN`

`LOCAL` akan dihitung saat query sebagai turunan:

- `local = all - foreign`

## Rationale

- selaras dengan grain source contract aktif
- lebih cocok untuk query brokerflow dan brokermology
- mengurangi redundancy antara summary dan transaction fact legacy
- membuat foreign/local toggle lebih murah dan lebih jelas
- menjaga fact storage tetap sempit dan intentional

## Consequences

### Positive

- collector broker menjadi lebih sederhana
- read path brokerflow bisa memakai satu fact table utama
- schema inventory menjadi lebih jujur terhadap source contract yang sebenarnya

### Tradeoffs

- perlu migration pass yang menyentuh collector, blueprint, repository, tests, dan docs sekaligus
- compatibility terhadap bentuk broker legacy harus dilepas

## Follow-up

- finalkan DDL `analytics.broker_flow_daily`
- refactor collector broker ke source contract baru
- hapus tabel broker legacy dari live blueprint
- update verify dan context docs
