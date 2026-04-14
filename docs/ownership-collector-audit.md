# Ownership Collector Audit

Dokumen ini mengunci contract collector untuk data kepemilikan investor di atas 1%.

## Active Source

Runtime v2 saat ini hanya memakai:

- `manual PDF upload`

Source file yang diharapkan adalah PDF KSEI laporan kepemilikan saham investor di atas 1%.

Sample format yang dipakai untuk validasi parser ada di:

- [1.pdf](/home/bayw/Documents/Next/TAKSAKA/morfostocks/morfostocks_v2/public/ownership/1.pdf)
- [2.pdf](/home/bayw/Documents/Next/TAKSAKA/morfostocks/morfostocks_v2/public/ownership/2.pdf)
- [3.pdf](/home/bayw/Documents/Next/TAKSAKA/morfostocks/morfostocks_v2/public/ownership/3.pdf)

## Runtime Tables

### `market.ownership_current`

Latest-only state table.

Grain:

- `stock_symbol + investor_name`

Karakter:

- selalu berisi snapshot terbaru yang aktif
- menyimpan metadata snapshot seperti `snapshot_date`, `source_file_name`, dan checksum file
- upload dengan `snapshot_date` yang sama tetap membandingkan isi PDF lama vs baru, lalu replace latest state

### `market.ownership_changes`

Delta log table.

Grain:

- `snapshot_date + stock_symbol + investor_name`

Hanya menyimpan perubahan yang materially mengubah kepemilikan:

- `added`
- `removed`
- `increase`
- `decrease`

### `market.ownership_uploads`

Audit table untuk semua file PDF ownership yang pernah sukses diupload.

Fungsi utama:

- duplicate-prevention berbasis checksum file
- audit trail operasional
- memberi konteks file mana yang membentuk current state saat ini

## Parsing Rules

Collector menormalkan beberapa variasi layout PDF:

- cover letter dan disclaimer pages di-skip
- row multi-line digabung berdasarkan koordinat PDF
- `LOCAL_FOREIGN` dari source dinormalkan ke:
  - `D` untuk domestic/local
  - `F` untuk foreign
  - `U` untuk unknown
- duplicate holder rows dalam satu PDF di-aggregate sebelum diff

## Chronology Rules

- jika belum ada snapshot current, upload pertama menjadi seed latest state
- jika checksum file sudah pernah sukses diupload sebelumnya, upload langsung ditolak
- jika `snapshot_date` sama dengan latest current, upload diperlakukan sebagai revisi snapshot:
  - collector tetap menghitung delta vs current
  - change log boleh tercatat pada tanggal yang sama jika isi PDF memang berubah
  - latest state kemudian diganti dengan versi PDF terbaru
- jika `snapshot_date` lebih baru, collector akan menghitung delta vs current lalu:
  - insert change log
  - replace latest current state
- jika `snapshot_date` lebih lama, upload ditolak

## Deliberately Excluded

Yang sengaja tidak dibawa ke runtime ownership v2 saat ini:

- fetch otomatis dari IDX / announcement crawl
- snapshot archive penuh per tanggal
- ownership network / analysis API
- cache invalidation flow ownership analytics

Collector ownership saat ini fokus pada ingest yang stabil dulu: parse PDF, replace current state, dan catat delta yang benar.
