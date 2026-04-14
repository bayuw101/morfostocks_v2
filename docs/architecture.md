# Architecture Notes

## Tujuan

Project ini menjadi basis rewrite Morfostocks, jadi struktur harus tahan terhadap:

- pertumbuhan halaman analisis
- perubahan database stack
- integrasi collectors terpisah
- caching dan async jobs

## Boundary Rules

### `components/ui`

Komponen generik dan reusable. Tidak boleh tahu domain bisnis.

### `components/layout`

Komponen shell dan navigasi. Boleh tahu struktur aplikasi, tidak boleh tahu detail data.

### `features`

Tempat domain modules tumbuh. Semua presenter, state lokal, data mappers, dan contracts per domain akan masuk ke sini.

### `config`

Single source untuk navigation, copy, seeded mock content, dan constants UI yang dipakai lintas halaman.

### `lib`

Utility murni seperti class merging, env parsing, dan helpers lintas domain.

### `app`

Route entries hanya boleh mengorkestrasi page composition, metadata, dan boundary antar-feature.
Jangan taruh business logic atau data shaping besar langsung di route file.

## UI Direction

- Outer shell navy seperti Morfostocks saat ini.
- Surface terang dan tenang untuk area kerja.
- Blue accent yang dewasa, bukan neon.
- Motion seperlunya, terutama untuk depth dan hierarchy.

## Data Rewrite Direction

Fondasi ini belum mengikat storage engine, tapi disiapkan untuk:

- Postgres + TimescaleDB sebagai primary application database
- ClickHouse opsional untuk analytics berat
- Redis untuk cache dan session-adjacent workloads

Detail local platform, pemisahan beban data, dan fase migrasi dijabarkan di `docs/database-platform.md`.

## Engineering Expectations

- Semua env yang dipakai runtime divalidasi di satu tempat.
- Route strings tidak disebar bebas, gunakan constant.
- Loading, error, dan not-found state harus ada sejak awal.
- Base system wajib punya automated checks, minimal lint, typecheck, dan unit tests untuk helper kritikal.
- Tambahan dependency baru harus punya alasan jelas, bukan convenience sesaat.
