# ADR 005: Net Pressure Hot Log

## Status

Accepted

## Context

Halaman `Net Pressure` bersifat realtime dan sensitif terhadap latency render.

Kalau monitor langsung bergantung pada query analytics yang sedang menerima write panas, maka ada dua risiko:

- UI terasa berat saat trade masuk deras
- jalur simpan raw trades ikut mengganggu ranking live

Di sisi lain, V2 juga butuh audit trail running trades untuk:

- replay monitor
- analisis intraday berikutnya
- debugging gap antara live board dan summary harian

## Decision

Phase pertama `Net Pressure V2` memakai dua jalur terpisah:

1. monitor live tetap dihitung lokal di client dari websocket Stockbit
2. raw live trades dikirim async micro-batch ke ClickHouse sebagai hot log append-only

Canonical hot log yang disimpan:

- `analytics.net_pressure_trade_raw`

## Rationale

- monitor live tetap responsif karena ranking `1m / 5m / 15m / session` tidak menunggu database
- write path ke ClickHouse bisa di-batch tanpa memblokir render
- raw log tetap tersedia untuk audit, replay, dan read model berikutnya
- kita menghindari rollup minute yang prematur sebelum dedupe key server-side benar-benar stabil

## Consequences

### Positive

- page `Net Pressure` bisa hidup sekarang
- storage raw trades sudah siap untuk historical intraday analysis
- jalur producer/consumer awal sudah nyata

### Tradeoffs

- session ranking phase ini masih merepresentasikan sesi monitor aktif, bukan full market session headless
- raw log websocket tidak membawa broker-level running trade detail
- minute rollup dan all-day headless ingest sengaja ditahan ke phase berikutnya

## Follow-up

- tambah headless ingestor agar monitor tidak bergantung pada browser yang sedang terbuka
- tambah dedupe key server-side per trade event sebelum membangun rollup minute
- buka read model intraday `1m / 5m / 15m / session` dari raw log atau minute table saat producer sudah stabil
