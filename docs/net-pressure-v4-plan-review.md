# Review: Net Pressure V4 Research & Build Plan

**Dokumen yang direview:** `docs/net-pressure-v4-research-and-build-plan.md` (dan `docs/net-pressure-alpha-validation.md` sebagai pendamping)
**Tanggal review:** 2026-07-13
**Metode:** Analisis dokumen + verifikasi klaim terhadap kode aktual (`use-net-pressure-engine-v2.ts`, `net-pressure-helpers.ts`, `net-pressure-intelligence.ts`, `ingest/route.ts`, `001_analytics_facts.sql`)

---

## 1. Penilaian Umum

Dokumen ini **berkualitas tinggi dan layak dijadikan acuan build**. Kekuatan terbesarnya adalah kejujuran epistemik: pemisahan tiga lapisan (flow measurement → participant proxy → alpha prediction), daftar eksplisit klaim yang bisa dan tidak bisa dipertahankan (§5), dan penolakan menampilkan skor heuristik sebagai probabilitas. Ini jarang ditemukan di rencana sistem sinyal retail dan harus dipertahankan.

Klaim-klaim teknis dokumen sudah saya verifikasi terhadap kode dan **akurat semua**: truncation timestamp ke detik memang terjadi di `src/app/api/analysis/net-pressure/ingest/route.ts:50`, konstanta cluster 900 ms / 6.000 ms ada di `net-pressure-helpers.ts:28-29`, bobot regime 15/25/30/30 ada di `net-pressure-intelligence.ts:80-83`, dan TTL 14 hari + `DateTime('UTC')` presisi detik ada di `001_analytics_facts.sql:334-346`.

Namun ada beberapa **celah struktural yang tidak dibahas dokumen**, dan menurut saya dua di antaranya lebih mendesak daripada item #1 di urutan kerja dokumen. Detail di bawah, diurutkan berdasarkan prioritas.

---

## 2. Temuan Kritis

### 2.1 Perpanjang TTL raw data adalah langkah #0, bukan catatan kaki

**Masalah:** Promotion gate (§11.7) mensyaratkan minimal **60 hari trading**, tetapi `net_pressure_trade_raw` punya TTL **14 hari**. Setiap hari yang lewat tanpa perpanjangan TTL adalah data riset yang hilang permanen — ini satu-satunya sumber daya di seluruh rencana yang tidak bisa dibeli kembali dengan engineering. Urutan kerja dokumen (§16) menempatkan migrasi millisecond sebagai #1, tetapi perpanjangan retensi bahkan tidak masuk daftar (hanya disinggung sebagai "gap" di dokumen alpha-validation).

**Rekomendasi:** Jalankan `ALTER TABLE analytics.net_pressure_trade_raw MODIFY TTL observed_at + INTERVAL 12 MONTH` **hari ini juga**, sebelum pekerjaan lain dimulai. Biayanya hampir nol: data running-trade IDX terkompresi sangat baik di ClickHouse (kolom repetitif, rasio kompresi tick data umumnya 10–20×). Kalau khawatir ukuran, buat tabel arsip dingin dengan TTL panjang dan `TTL ... TO VOLUME`/materialized view, tapi jangan biarkan data terhapus sambil menunggu desain sempurna.

Konsekuensi turunan yang dokumen lewatkan di §9.3: rencana menyimpan execution wave 6–12 bulan sementara raw hanya 14 hari berarti **wave lama tidak akan pernah bisa dihitung ulang dengan cluster version baru**. Parameter clustering pasti berubah (§8.2 sendiri menyebutnya "research candidates"), jadi wave hasil versi lama menjadi beku dan tidak sebanding dengan versi baru. Tabel wave harus diperlakukan sebagai *cache turunan*; sumber kebenaran adalah raw — dan itu hanya berlaku kalau raw-nya masih ada.

### 2.2 Koleksi data masih bergantung pada browser tab — ini blocker validasi yang setara dengan masalah millisecond

**Masalah:** Dokumen mengakui history adaptif bersifat browser-local (§6.6) dan merencanakan `collector_id` (§9.2), tetapi tidak menghadapi masalah yang lebih fundamental: **seluruh pipeline running-trade hanya mengumpulkan data ketika ada tab browser yang terbuka dan memonitor**. Script terjadwal yang ada (`scripts/scheduled-collect.sh`) hanya menangani batch EOD (OHLCV, broker flow, dsb.), bukan websocket running-trade.

Ini bukan sekadar masalah coverage — ini masalah **bias sampling**. Data hanya terkumpul saat pengguna sedang memperhatikan pasar, dan kemungkinan besar hanya untuk simbol yang sedang menarik perhatian. Missingness yang berkorelasi dengan atensi berarti dataset riset secara sistematis over-representasi terhadap hari/jam/simbol "menarik". Baseline "random same-time symbol" (§11.4) menjadi tidak jujur karena universe-nya sudah terfilter oleh atensi.

**Rekomendasi:**
1. Bangun **headless collector** (Node process / service terpisah yang subscribe websocket dan POST ke ingest route) sebagai bagian dari Phase 1, sejajar dengan migrasi millisecond. Tanpa ini, target "60 hari trading" tidak akan pernah tercapai dengan kualitas yang bisa dipertahankan.
2. **Dokumentasikan dan bekukan aturan pemilihan universe** (misalnya: top-300 by liquidity, ditentukan dari data hari sebelumnya). Universe harus rule-based dan tercatat per hari, bukan watchlist manual — kalau tidak, selection bias masuk di titik koleksi dan tidak bisa dikoreksi di analisis.

### 2.3 `observedAt` adalah waktu terima browser, bukan waktu bursa — grid parameter sub-detik bisa sia-sia

**Masalah:** Rencana kalibrasi idle-gap 150–900 ms (§8.2) mengasumsikan timestamp cukup akurat pada resolusi itu. Tetapi `observedAt` adalah waktu event diterima browser: mengandung jitter jaringan, batching websocket, dan delay event-loop. Jika jitter-nya ratusan milidetik, maka idle-gap 150–300 ms untuk band ultra-liquid akan lebih mencerminkan perilaku jaringan daripada struktur eksekusi pasar. Dua collector paralel juga akan menghasilkan boundary cluster yang berbeda untuk pasar yang sama — dokumen menyalahkan truncation detik untuk replay mismatch (§6.7), padahal jitter receipt-time akan tetap menyebabkan mismatch setelah millisecond dipertahankan.

**Rekomendasi:**
1. Saat menginspeksi payload websocket (§9.2), prioritaskan mencari **timestamp upstream/exchange**, bukan hanya sequence ID. Untuk keperluan clustering, timestamp upstream lebih berharga daripada ID.
2. Sebelum menjalankan sensitivity grid §8.2, lakukan **eksperimen jitter dua-collector**: jalankan dua koneksi websocket paralel selama beberapa sesi, cocokkan event yang sama, dan ukur distribusi selisih waktu terimanya. Hasilnya menentukan lantai resolusi yang realistis. Kalau σ jitter > ~200 ms, coret kandidat idle-gap di bawah itu dari grid — hemat waktu riset.

### 2.4 Dedup lintas-collector tidak akan bekerja dengan fingerprint berbasis waktu terima

**Masalah:** §9.2 merencanakan `event_fingerprint` bila upstream ID tidak tersedia, dan §2.2 di atas merekomendasikan collector redundan untuk coverage. Kedua hal ini bertabrakan: dua collector menerima event pasar yang sama pada `observedAt` yang **berbeda** (jitter), sehingga fingerprint yang memuat timestamp terima tidak akan pernah cocok lintas-collector. Dedup berbasis fingerprint hanya bekerja *di dalam* satu koneksi. Dokumen alpha-validation memakai kunci `toStartOfSecond(observed_at)` yang kebetulan lebih toleran, tapi setelah migrasi millisecond justru kunci presisi-tinggi akan memperparah kegagalan pencocokan.

**Rekomendasi:** Pisahkan dua fungsi yang sekarang tercampur:
- **Dedup intra-koneksi** (reconnect/retry): pakai `local_sequence` + `connection_id` — deterministik.
- **Rekonsiliasi lintas-collector**: pakai fuzzy matching (simbol + side + price + lot dalam jendela ±N ms, N dari eksperimen jitter §2.3), dan laporkan tingkat kecocokannya sebagai metrik kualitas data. Jangan mengklaim dedup lintas-collector eksak tanpa upstream ID — dokumen sudah benar bahwa ini harus "probabilistik dan melaporkan ketidakpastiannya" (§6.8), tapi desain §9.2 perlu eksplisit soal batasan ini.

### 2.5 Bug laten di ingest route: fallback `new Date()` dan parsing `trade_date` yang rapuh

Dua hal di `ingest/route.ts` yang harus masuk scope Phase 1 tetapi tidak disebut dokumen:

1. **Fallback diam-diam ke waktu server** (`route.ts:46-48`): bila `observedAt` hilang atau tidak bisa diparse, row diberi `new Date()` (waktu terima server) tanpa penanda apa pun. Untuk dashboard live ini tidak fatal; untuk data riset ini adalah **korupsi diam-diam** — event dengan waktu palsu akan merusak clustering dan label forward-return. Rekomendasi: tolak row tersebut, atau simpan dengan flag `timestamp_source = 'server_fallback'` dan keluarkan dari riset.
2. **Reinterpretasi timezone di `trade_date`** (`route.ts:50,63`): string UTC hasil truncation (`"YYYY-MM-DD HH:MM:SS"`, tanpa penanda zona) diparse ulang oleh `new Date(...)` sebagai **waktu lokal server**, lalu diformat ke tanggal Jakarta. Hasilnya benar hanya secara kebetulan (jam bursa WIB dan padanan UTC-nya jatuh di tanggal kalender yang sama, dan/atau server kebetulan ber-timezone UTC). Ini bom waktu yang akan meledak begitu server pindah timezone atau ada event di luar jam bursa. Rekomendasi: hitung `trade_date` langsung dari ISO string asli sebelum truncation.

### 2.6 Engine live dan replay harus satu kode, bukan dua implementasi

**Masalah:** Kriteria penerimaan Phase 2 menuntut "deterministic replay returns identical waves for identical ordered input", tetapi clustering saat ini hidup **di dalam React hook** (`use-net-pressure-engine-v2.ts`, ±1.055 baris) yang bergantung pada timer browser dan lifecycle komponen. Kalau replay diimplementasikan sebagai kode terpisah yang "meniru" logika hook, Anda akan mengejar divergensi live-vs-replay selamanya — setiap perbaikan bug di satu sisi harus di-port manual ke sisi lain.

**Rekomendasi:** Jadikan **ekstraksi engine menjadi modul pure** (input: stream event terurut + jam eksplisit sebagai parameter; output: waves + stats) sebagai deliverable eksplisit Phase 2. Hook browser dan job replay sama-sama menjadi konsumen tipis dari modul yang sama. Kesamaan kode adalah satu-satunya jaminan determinisme yang benar-benar kuat; kriteria "replay matches live" otomatis terpenuhi by construction. `net-pressure-intelligence.ts` sudah pure dan teruji — pola yang sama tinggal diperluas ke lapisan clustering.

---

## 3. Masukan Metodologis

### 3.1 Sanity check murah yang belum ada: rekonsiliasi terhadap fakta harian

Seluruh sistem berdiri di atas satu asumsi yang belum pernah divalidasi: **akurasi inferensi aggressor side (BUY/SELL)** dari feed Stockbit. Ada cara murah mengujinya yang datanya sudah tersedia: agregasi harian dari `net_pressure_trade_raw` (total buy/sell value per simbol per hari) bisa direkonsiliasi dengan `analytics.trade_flow_daily` (aggressive/passive flow) dan `market.daily_ohlc.volume/value`. Selisih sistematis akan langsung mengungkap masalah coverage, dedup, atau klasifikasi side. Rekomendasi: jadikan rekonsiliasi ini laporan harian otomatis di Phase 1 — ini data-quality check dengan rasio nilai/usaha tertinggi di seluruh rencana.

### 3.2 Delapan bobot fitur + pilot 5+5 hari = tidak bisa dikalibrasi

§12 mengusulkan 8 famili fitur berbobot (20/15/15/15/10/10/10/5). Dokumen sudah benar menyebutnya "hypotheses", tapi realistisnya: dengan pilot 5 hari kalibrasi + 5 hari test, mengkalibrasi 8 bobot kontinu adalah overfitting yang dijamin. Rekomendasi: mulai dengan **gerbang biner, bukan bobot** — misalnya `surprise > ambang AND largeParticipation > ambang AND persistence ≥ 2 bucket`. Gerbang biner punya derajat kebebasan jauh lebih sedikit, hasil ablasinya (§11.5) jauh lebih mudah dibaca, dan transisi ke bobot kontinu bisa dilakukan setelah ≥60 hari data terkumpul. Dokumen alpha-validation sebenarnya sudah searah ("calibrate only simple monotonic thresholds first") — plan utama perlu menyelaraskan §12 dengan prinsip itu.

### 3.3 Deklarasikan satu metrik primer di muka

Kombinasi 9 baseline × 7 ablasi × 9 horizon × beberapa famili sinyal adalah permukaan multiple-comparison yang sangat besar. Dokumen alpha-validation menyebut koreksi multiple-hypothesis, tapi pertahanan terbaik adalah **pre-registration sederhana**: tetapkan di dokumen plan (bukan hanya di alpha-validation) bahwa metrik keputusan tunggal adalah, misalnya, `net_ret_30m_after_costs` untuk famili bullish-momentum, dan semua metrik lain berstatus diagnostik. Keputusan promote/kill hanya boleh membaca metrik primer.

### 3.4 Baseline flow-surprise butuh lebih banyak sejarah daripada yang tersedia

Robust-z per (simbol × time bucket × window) di §8.6 dengan retensi 14 hari berarti ≤14 sampel per bucket — MAD dari ~10 sampel sangat bising. Hierarki fallback sudah bagus; saran tambahan: (a) mulai dari level pool `liquidity band × time bucket` dan baru turun ke per-simbol setelah ≥30 hari-simbol; (b) **persist statistik baseline harian teragregasi** ke tabel kecil sehingga baseline selamat dari TTL raw dan tidak perlu dihitung ulang dari tick.

### 3.5 Bucket persistence perlu normalisasi per satuan waktu

Bucket non-overlapping 0–1m / 1–5m / 5–15m / 15m–sesi (§8.7) panjangnya sangat berbeda (1, 4, 10, ~n menit). "Consecutive directional buckets" masih valid untuk arah, tetapi **acceleration/decay harus membandingkan flow per menit** (atau flow ternormalisasi baseline), bukan nilai mentah antar-bucket — kalau tidak, bucket panjang selalu tampak lebih besar dan acceleration selalu tampak negatif.

### 3.6 Regime dari universe termonitor ≠ regime pasar

Regime (§8.9) dihitung dari simbol yang sedang dipantau. Selama universe belum rule-based dan luas (lihat §2.2), labelnya sebaiknya jujur: "watchlist regime" atau "monitored-universe regime". Tambahan murah: `market.daily_ohlc` menyimpan data IHSG (script koleksi sudah mengambilnya) — pakai return IHSG intraday-proxy/harian sebagai sanity anchor, dan ukur outcome event sebagai **excess return vs universe equal-weight** (sudah ada di alpha-validation §Classification labels; angkat menjadi metrik yang selalu dilaporkan).

### 3.7 Definisi operasional sinyal bearish

§15.5 sudah benar bahwa bearish = risk/exit intelligence. Satu langkah lagi agar bisa diukur: definisikan **metrik avoided-loss** secara konkret — misalnya, distribusi forward return bersyarat setelah `DISTRIBUTION_WARNING` dibandingkan distribusi tanpa syarat pada simbol/waktu/likuiditas yang sepadan. Tanpa definisi ini, "risk intelligence" tidak punya kriteria sukses dan tidak akan pernah lulus/gagal validasi.

---

## 4. Usulan Revisi Urutan Kerja (§16)

Urutan dokumen sudah masuk akal; revisi saya hanya di bagian paling depan, digerakkan oleh satu prinsip: **hari kalender dengan data lengkap adalah sumber daya yang paling langka dan tidak bisa dipulihkan** — feature engineering bisa diulang kapan saja dari raw, tapi data yang tidak terkumpul/terhapus hilang selamanya.

```text
0a. Perpanjang TTL net_pressure_trade_raw (satu ALTER, hari ini)        ← baru
0b. Perbaiki fallback timestamp & trade_date di ingest route            ← baru
1.  Migrasi DateTime64(3) + preserve millisecond                        (tetap #1)
2.  Inspeksi payload: upstream timestamp DAN sequence ID                (perluas #2)
2b. Headless collector + universe rule-based                            ← baru, paralel
2c. Eksperimen jitter dua-collector                                     ← baru, murah
3.  Rekonsiliasi harian vs trade_flow_daily / daily_ohlc                ← baru (dari §3.1)
4.  Ekstraksi engine menjadi modul pure (prasyarat wave engine V2)      ← dieksplisitkan
5+. Sisanya mengikuti urutan dokumen (wave engine → dekomposisi →
    surprise/persistence → lifecycle → snapshot/outcome → pilot → kalibrasi)
```

Catatan tambahan untuk Phase 5 (snapshot & outcome): begitu headless collector dan retensi beres, snapshot/outcome bisa mulai dicicil **lebih awal dengan fitur seadanya**, karena akumulasi sampel bersifat time-gated sementara fitur bisa dihitung ulang via replay. Jangan menunggu fitur "selesai" untuk mulai menabung event.

---

## 5. Catatan Kecil

- **§8.3 tick-aware tolerance:** logika tick IDX perlu memperhitungkan perubahan fraksi harga saat harga menyeberang batas band (mis. 200/500/2.000/5.000) di tengah wave — kasus tepi yang layak masuk boundary test Phase 2.
- **§9.2 penamaan:** `session_id` saat ini berarti sesi collector (UUID browser), sedangkan tabel fakta lain memakai "session" untuk sesi pasar. Saat menambah metadata collector, sekalian disambiguasi (mis. `collector_session_id`) sebelum istilahnya mengeras.
- **§11.1 vs alpha-validation dedup:** plan bilang "keep earliest qualifying event", alpha-validation bilang "keep the highest score; if tied, keep earliest". Kontradiksi kecil — samakan (saran: earliest untuk metrik primer karena bebas bias pemilihan, highest-score sebagai diagnostik sekunder, persis seperti §11.1 plan).
- **§13 UI:** tambahkan indikator status koleksi (collector hidup/mati, gap terakhir, duplicate rate hari ini) di panel data-quality — operator harus tahu saat data sedang tidak terkumpul, bukan menemukannya seminggu kemudian.
- **Estetika dokumen:** §14 Phase 0–7 sangat baik karena tiap fase punya acceptance criteria yang bisa diuji. Pertahankan disiplin ini saat implementasi: PR yang menutup satu fase harus mengutip kriteria fase itu satu per satu.

---

## 6. Kesimpulan

Rencana ini sudah 80% benar, dan 20% sisanya bukan soal isi melainkan **urutan dan titik buta operasional**: (1) retensi raw harus diperpanjang hari ini karena semua target validasi 60-hari mustahil tanpa itu; (2) koleksi berbasis browser adalah sumber bias sampling yang tidak bisa dikoreksi di hilir dan butuh headless collector; (3) presisi millisecond hanya berguna sejauh jitter receipt-time mengizinkan — ukur jitternya dulu sebelum berinvestasi di grid parameter sub-detik; (4) determinisme replay paling murah dicapai dengan satu engine pure yang dipakai bersama live dan replay, bukan dua implementasi yang dijaga agar sinkron.

Kalau empat hal itu diamankan di depan, sisa rencana — wave engine V2, dekomposisi large/small, flow surprise, lifecycle, dan kerangka validasi alpha — sudah dirancang dengan standar riset yang layak dan tinggal dieksekusi sesuai fase.
