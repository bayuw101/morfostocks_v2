# Legacy Compatibility

Collector-core v2 tidak lagi mempertahankan schema compatibility views sebagai runtime aktif.

## Current Boundary

Yang masih dipertahankan dari layer legacy hanya:

- mapper payload lama di repository boundary
- field naming yang dibutuhkan collector saat migrasi dari Morfostocks lama
- latest-state semantics untuk `KeyStats`

Yang **sudah tidak dipertahankan** sebagai live schema:

- `compat.*`
- `analytics_compat.*`
- tabel transisi yang hanya ada untuk parity jangka pendek

## Why

Untuk fase sekarang, user meminta collector + schema yang lean dan terencana. Menyisakan compatibility views yang tidak dipakai hanya menambah surface area dan membuat audit schema terlihat lebih besar dari runtime yang benar-benar hidup.

## What Still Matters

Mapper payload lama tetap ada di:

- [legacy-payloads.ts](/home/bayw/Documents/Next/TAKSAKA/morfostocks/morfostocks_v2/src/features/data-platform/contracts/legacy-payloads.ts)
- [legacy-mappers.ts](/home/bayw/Documents/Next/TAKSAKA/morfostocks/morfostocks_v2/src/features/data-platform/contracts/legacy-mappers.ts)

Jadi transisi contract lama masih bisa dilayani di boundary code, tanpa memaksa live database menyimpan compatibility schema tambahan.
