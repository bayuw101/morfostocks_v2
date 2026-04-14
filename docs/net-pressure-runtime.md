# Net Pressure Runtime

## Goal

Replikasi `Net Pressure` dari Morfostocks lama, tapi dengan fondasi storage yang lebih aman untuk V2.

## Phase 1 Runtime

Komponen live:

- websocket Stockbit di browser
- ranking `1m / 5m / 15m / session` dihitung lokal
- running trades list juga dihitung lokal

Komponen storage:

- browser buffer trade panas
- flush async micro-batch ke `POST /api/analysis/net-pressure/ingest`
- server menulis ke `analytics.net_pressure_trade_raw`

## Kenapa Tidak Langsung Rollup Minute

Minute rollup kelihatan menarik, tapi untuk live websocket ada risiko duplicate amplification:

- reconnect browser
- retry ingest batch
- batch yang overlap sebagian

Kalau raw log langsung dipasangkan ke materialized view agregat, duplicate itu akan ikut terakumulasi di read model.

Karena itu phase pertama memilih:

- raw append-only dulu
- read-side snapshot ringan boleh query dari raw
- rollup minute ditunda sampai dedupe key server-side matang

## Smooth Write Strategy

Guardrail yang aktif sekarang:

- ranking live tidak membaca ClickHouse
- write dilakukan micro-batch async dari queue
- queue flush tidak memblokir render
- hot log pakai `MergeTree` append-only dengan TTL 14 hari
- ClickHouse client runtime memakai `async_insert=1`

## Target Phase 2

Saat kita siap menuju mode production penuh, jalur idealnya:

1. headless websocket ingestor
2. Redis stream atau durable queue kecil
3. ClickHouse raw hot log
4. deduped minute read model
5. page bisa memilih live browser mode atau server-fed mode
