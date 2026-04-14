# ADR 004: Ownership Manual Upload With Latest Plus Delta

## Status

Accepted

## Context

Morfostocks lama punya dua jalur ingest ownership:

- fetch dari IDX
- manual upload PDF

Untuk runtime v2 saat ini, kebutuhan yang benar-benar dipakai hanya manual upload PDF KSEI. Sementara itu, ownership analysis berikutnya tetap butuh dua bentuk data:

- latest state yang ringan untuk dibaca
- delta log untuk perubahan antar snapshot

## Decision

Ownership collector v2 hanya memakai manual upload PDF dan menyimpan data ke dua tabel Postgres:

- `market.ownership_current`
- `market.ownership_changes`
- `market.ownership_uploads`

Aturan runtime:

- `ownership_current` selalu latest-only
- `ownership_changes` hanya menyimpan `added / removed / increase / decrease`
- `ownership_uploads` menyimpan checksum file yang pernah sukses diupload
- file dengan checksum yang sudah pernah masuk akan ditolak
- upload dengan `snapshot_date` yang sama tetap dihitung diff terhadap latest state aktif, lalu latest state diganti dengan PDF terbaru
- upload dengan `snapshot_date` lebih lama ditolak

## Rationale

- sejalan dengan kebutuhan user saat ini: manual upload saja
- menjaga schema tetap sempit dan jujur terhadap read shape yang akan dipakai
- menghindari biaya snapshot archive penuh sebelum benar-benar dibutuhkan
- tetap mempertahankan histori material lewat delta log

## Consequences

### Positive

- ingest ownership lebih sederhana
- latest-state read untuk ownership bisa murah
- perubahan kepemilikan tetap bisa dianalisis tanpa menyimpan semua snapshot historis

### Tradeoffs

- tidak ada replay penuh dari semua snapshot lama di table current
- revisi file pada `snapshot_date` yang sama akan meng-overwrite delta untuk holder yang sama pada tanggal itu
- automated IDX fetch sengaja belum tersedia di fase ini

## Follow-up

- buka read API ownership latest
- buka read API ownership changes
- baru evaluasi apakah snapshot archive penuh memang benar-benar dibutuhkan
