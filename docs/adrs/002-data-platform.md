# ADR 002: Local Data Platform Foundation

## Status

Accepted

## Context

Schema Morfostocks lama menaruh reference data, time-series history, dan analytics-heavy broker workloads di database yang sama. Itu membuat query path berat seperti `BrokerTransaction`, `BrokerSummary`, dan `BidOffer` ikut mempengaruhi desain index untuk seluruh aplikasi.

V2 membutuhkan fondasi yang:

- jelas boundary workload-nya
- mudah dijalankan lokal oleh tim
- siap untuk backfill dari schema lama
- tidak memaksa UI development menunggu infra complexity yang tidak perlu

## Decision

Untuk local foundation dan fase rewrite awal:

- gunakan Docker Compose untuk dependency platform
- gunakan `Postgres + TimescaleDB` sebagai primary operational database
- gunakan `ClickHouse` untuk analytics fact tables
- gunakan `Redis` untuk cache dan ephemeral coordination
- jalankan app `Next.js` di host machine, bukan container, selama fase product iteration awal

## Consequences

### Positive

- data platform dapat dinyalakan konsisten oleh semua developer
- relational dan analytics workload tidak saling mengganggu sejak awal
- schema design berikutnya punya runway yang lebih sehat
- app tetap cepat dikembangkan tanpa friction dev-container

### Tradeoffs

- arsitektur menjadi multi-store sejak awal
- ingest pipeline harus sadar target storage yang berbeda
- tim perlu disiplin menjaga data contracts dan ownership boundary

## Follow-up

- definisikan schema Postgres pertama
- definisikan ClickHouse fact dan rollup tables
- tambahkan worker ingest
- siapkan backfill plan dari MySQL lama
