# Schema Blueprint

Dokumen ini sekarang mengunci **collector-core schema** Morfostocks V2. Scope sengaja dipersempit: hanya tabel yang benar-benar dipakai collector runtime aktif yang dipertahankan.

## Query Shapes Yang Mengarahkan Desain

Dari endpoint lama, pola utamanya seperti ini:

- `BrokerTransaction` difilter berdasarkan `date range + investorType + symbol`
- `BrokerTransaction` juga sering dipukul dengan `date range + broker + investorType`
- beberapa endpoint mengelompokkan lagi dengan `action`, lalu menghitung net buy / sell
- `OHLC` dibaca per `symbol + date range`
- `KeyStats` dipakai sebagai latest-state per emiten
- `Trade Flow` collector menghasilkan tier, zone, dan broker detail per sisi

Artinya:

- reference dan latest-state market data tetap aman di Postgres
- broker dan trade-flow facts dibaca dari ClickHouse
- collector-core hanya mempertahankan tabel yang punya producer dan consumer nyata
- key stats dari Stockbit diperlakukan sebagai `latest-state`, bukan history harian

## Postgres Blueprint

File draft: [001_core_operational.sql](/home/bayw/Documents/Next/TAKSAKA/morfostocks/morfostocks_v2/db/blueprints/postgres/001_core_operational.sql)

### `app`

- `app.stocks`
  Master stock/reference data, termasuk enrichment Stockbit `/emitten/{symbol}/info` seperti `country`, `sub_sector`, `status`, `listing_board`, `indexes`, `catalogs`, dan corp action ringkas
- `app.brokers`
  Master broker/reference data

### `market`

- `market.daily_ohlc`
  Grain: `stock_symbol + trading_date + frequency`
- `market.fundamentals_current`
  Latest-state table yang menyimpan raw payload KeyStats per `stock_symbol`
- `market.fundamental_ratio_series`
  Latest flattened key-stats rows per `stock_symbol`
- `market.fundamental_stats_current`
  Latest market stats per `stock_symbol`
- `market.fundamental_dividend_history`
  Latest normalized dividend events per `stock_symbol`
- `market.ownership_current`
  Latest-only state kepemilikan investor di atas 1% per `stock_symbol + investor_name`
- `market.ownership_changes`
  Delta log antar snapshot ownership, hanya menyimpan `added / removed / increase / decrease`
- `market.ownership_uploads`
  Audit upload history per checksum file untuk duplicate-prevention operasional

## ClickHouse Blueprint

File draft: [001_analytics_facts.sql](/home/bayw/Documents/Next/TAKSAKA/morfostocks/morfostocks_v2/db/blueprints/clickhouse/001_analytics_facts.sql)

### Raw Fact Tables

- `analytics.broker_flow_daily`
  Grain: `trade_date + broker_code + stock_symbol`, menyimpan snapshot `ALL` dan `FOREIGN` dalam satu row canonical, dengan kolom net materialized untuk query brokerflow dan brokermology
- `analytics.trade_flow_daily`
  Grain: `trade_date + stock_symbol`, berisi summary totals, net metrics, zone share, dan metadata model klasifikasi yang dipakai collector
- `analytics.trade_flow_tier_daily`
  Grain: `trade_date + stock_symbol + tier`, berisi metrik granular `T1-T10` sebagai layer dasar yang stabil lintas model
- `analytics.trade_flow_zone_daily`
  Grain: `trade_date + stock_symbol + zone`, berisi ringkasan zone hasil model aktif. Tabel ini dipertahankan karena zone adalah output klasifikasi, bukan sekadar rollup cosmetic dari tier.
- `analytics.trade_flow_tier_broker_daily`
  Grain: `trade_date + stock_symbol + tier + side_scope + action + broker_code`, untuk top broker detail per tier
- `analytics.trade_flow_zone_broker_daily`
  Grain: `trade_date + stock_symbol + zone + side_scope + action + broker_code`, untuk membaca broker mana yang dominan di zone `bigplayer / transition / retail` per hari

## Broker Flow Fact

Broker domain sekarang memakai satu canonical fact:

- `analytics.broker_flow_daily`

Alasan desain dan source contract-nya dikunci di:

- [broker-collector-audit.md](/home/bayw/Documents/Next/TAKSAKA/morfostocks/morfostocks_v2/docs/broker-collector-audit.md)
- [sb-broker-summary.md](/home/bayw/Documents/Next/TAKSAKA/morfostocks/morfostocks_v2/docs/sb-broker-summary.md)
- [003-broker-flow-canonical-fact.md](/home/bayw/Documents/Next/TAKSAKA/morfostocks/morfostocks_v2/docs/adrs/003-broker-flow-canonical-fact.md)

## Ownership Fact Note

Ownership di v2 sekarang sengaja tidak dibuat sebagai multi-snapshot archive table. Runtime collector yang aktif hanya membutuhkan:

- `market.ownership_current`
- `market.ownership_changes`

Kontraknya:

- source hanya `manual PDF upload`
- `ownership_current` selalu berisi latest snapshot yang aktif
- `ownership_changes` hanya menyimpan delta saat snapshot date bergerak maju
- upload dengan snapshot date yang sama diperlakukan sebagai `replace current state`, bukan snapshot baru

Rujukan desain:

- [ownership-collector-audit.md](/home/bayw/Documents/Next/TAKSAKA/morfostocks/morfostocks_v2/docs/ownership-collector-audit.md)
- [004-ownership-manual-upload-latest-plus-delta.md](/home/bayw/Documents/Next/TAKSAKA/morfostocks/morfostocks_v2/docs/adrs/004-ownership-manual-upload-latest-plus-delta.md)

## Deliberately Removed

Scope yang dulu sempat ada tapi sekarang sengaja tidak dipertahankan di collector-core:

- `compat.*`
- `analytics_compat.*`
- `trade_flow_snapshot_raw`
- `broker_transactions_raw`
- `broker_summary_raw`
- `stock_liners`
- seluruh `ops.*`
- broker rollup tables/materialized views yang belum punya consumer aktif

## Naming Shift

Mulai v2, domain ini sebaiknya dipahami sebagai `Trade Flow`, bukan `BidOffer`.

Naming lama `BidOffer` sekarang hanya relevan sebagai konteks historis Morfostocks v1. Storage aktif v2 berpusat pada tabel `trade_flow_*`. Detail arah naming dan adaptive zone model ada di [trade-flow-model.md](/home/bayw/Documents/Next/TAKSAKA/morfostocks/morfostocks_v2/docs/trade-flow-model.md).

## Apa Itu BidOffer Di Morfostocks

Istilah `BidOffer` di Morfostocks lama mudah disalahpahami.

Secara nama, orang bisa mengira ini adalah snapshot order book klasik berisi level bid dan offer seperti yang tampil di layar trading. Tetapi implementasi collector lama sebenarnya lebih dekat ke **derived flow dataset** daripada sekadar raw order book snapshot.

Sumber datanya bukan tabel kedalaman order book, melainkan endpoint `running_trade` Stockbit yang mengembalikan trade-by-trade intraday. Dari raw trade ini, Morfostocks lama membangun satu ringkasan harian yang berisi:

- distribusi aktivitas per ukuran transaksi atau sequence
- pemisahan sisi agresif dan pasif
- pemetaan broker dominan pada setiap kelompok ukuran
- ringkasan `bigplayer`, `transition`, dan `retail`
- metrik harian seperti total net value, total net lot, dan arah dominasi

Jadi secara konsep:

- `BidOffer` di Morfostocks bukan sekadar "berapa lot di bid level 1-10"
- `BidOffer` adalah hasil **parsing dan pengelompokan running trade** untuk membaca perilaku akumulasi/distribusi di berbagai ukuran pelaku pasar

Kalau disederhanakan, satu row `BidOffer` lama berusaha menjawab:

- pada tanggal ini, di saham ini, transaksi besar lebih dominan buy atau sell?
- broker mana yang paling dominan pada tier tertentu?
- aliran besar ada di kelompok `bigplayer` atau justru retail?
- apakah ada indikasi `ACCUM`, `DIST`, atau `NEUTRAL`?

Karena itulah JSON lama berisi lebih dari satu lapis informasi sekaligus:

- `tiers`
- `zones`
- `summary`
- `meta`
- broker `details[]` per sisi

Secara analitik itu kaya, tetapi secara database sangat tidak nyaman karena semuanya dibungkus di satu blob.

## Apa Itu Tier Flow Analysis

`Tier flow analysis` adalah metode yang dipakai Morfostocks untuk mengubah raw running trade menjadi struktur yang bisa dibaca sebagai perilaku pelaku pasar.

Pipeline logiknya di collector lama kurang lebih seperti ini:

1. Ambil raw running trades untuk satu `symbol + date`.
2. Filter hanya transaksi papan reguler (`RG`) dan jam market yang relevan.
3. Bentuk **sequence** dari trade yang berurutan.
4. Hitung value sequence, lalu masukkan sequence itu ke bucket ukuran `T1-T10`.
5. Agregasikan hasilnya menjadi metrik per tier.
6. Gabungkan beberapa tier menjadi zone `bigplayer`, `transition`, dan `retail`.
7. Hitung summary harian untuk UI dan analisis.

### Raw running trade

Raw event dari Stockbit berisi item seperti:

- `time`
- `code`
- `action`
- `price`
- `lot`
- `buyer`
- `seller`
- `trade_number`
- `market_board`

Ini masih terlalu granular untuk dibaca langsung oleh UI analisis.

### Sequence

Collector lama tidak langsung menilai tiap trade satu per satu. Ia membentuk **trade sequence**.

Tujuannya:

- beberapa eksekusi kecil yang sebenarnya merupakan satu niat transaksi besar bisa dibaca sebagai satu kelompok
- noise intraday berkurang
- ukuran transaksi yang dianalisis menjadi lebih representatif

Ada dua cara melihat sequence:

- `AGGRESSIVE`
  sequence dikelompokkan berdasarkan broker agresor, yaitu broker yang memukul sisi lawan
- `PASSIVE`
  sequence dikelompokkan berdasarkan broker penyerap, yaitu broker yang menerima tekanan lawan

Hasilnya, satu sequence punya makna seperti:

- ada serangkaian pembelian agresif dari broker tertentu
- ada serangkaian penyerapan jual oleh broker tertentu

Ini penting karena tier flow analysis bukan cuma membaca arah transaksi, tapi juga **siapa yang mendominasi tekanan dan siapa yang menyerap**.

### Tier

Setelah sequence terbentuk, setiap sequence dimasukkan ke salah satu bucket `T1-T10` berdasarkan besar `sequenceValue`.

Tier definitions di collector lama:

- `T1`
  `>= 5B`
- `T2`
  `2B - <5B`
- `T3`
  `1B - <2B`
- `T4`
  `500M - <1B`
- `T5`
  `200M - <500M`
- `T6`
  `100M - <200M`
- `T7`
  `50M - <100M`
- `T8`
  `10M - <50M`
- `T9`
  `1M - <10M`
- `T10`
  `< 1M`

Secara praktis:

- `T1-T4` mewakili ukuran yang biasanya diasosiasikan dengan pemain besar atau institusi
- `T5-T6` adalah area transisi
- `T7-T10` lebih dekat ke ukuran retail

Per tier, Morfostocks menghitung:

- `aggressive_buy`
- `aggressive_sell`
- `passive_buy`
- `passive_sell`
- `net_value`
- `net_lot`
- `net_direction`

Setiap sisi juga punya:

- `frequency`
- `value`
- `lot`
- `brokers`
- `details[]`

Jadi `tier` adalah level analisis yang paling granular tetapi tetap sudah teragregasi.

### Zone

Zone adalah level ringkasan di atas tier:

- `bigplayer` = `T1-T4`
- `transition` = `T5-T6`
- `retail` = `T7-T10`

Zone dibuat karena UI dan analisis tidak selalu butuh detail `T1` sampai `T10`.

Dengan zone, kita bisa cepat menjawab:

- apakah yang dominan justru `bigplayer`?
- apakah retail sedang melawan arah bigplayer?
- apakah flow masih berada di area transisi?

Per zone, metrik yang disimpan:

- `aggressive_buy_value`
- `aggressive_sell_value`
- `passive_buy_value`
- `passive_sell_value`
- `aggressive_buy_lot`
- `aggressive_sell_lot`
- `passive_buy_lot`
- `passive_sell_lot`
- `net_value`
- `net_lot`

### Summary

Summary adalah layer paling siap-pakai untuk UI ringkas atau screener.

Di sini collector lama menghitung:

- total aggressive buy/sell
- total passive buy/sell
- `total_net_value`
- `total_net_lot`
- `bigplayer_net_value`
- `bigplayer_net_lot`
- `retail_net_value`
- `retail_net_lot`
- `bigplayer_share_pct`
- `retail_share_pct`
- `bigplayer_vs_retail_direction`

`bigplayer_vs_retail_direction` punya arti:

- `ACCUM`
  bigplayer net buy, retail net sell
- `DIST`
  bigplayer net sell, retail net buy
- `NEUTRAL`
  tidak ada kontras yang cukup jelas

### Meta

Layer `meta` menyimpan konteks proses collector, misalnya:

- `total_sequences`
- `total_buy_sequences`
- `total_sell_sequences`
- `generated_at`

Ini penting untuk debugging, audit, dan data quality checks.

## Kenapa JSON Lama Buruk Untuk Analytics

JSON lama nyaman untuk prototyping, tapi buruk untuk pekerjaan analitik sehari-hari:

- sulit memfilter saham yang `bigplayer_net_value > 0`
- sulit mencari broker dominan pada `T1 aggressive_buy`
- sulit export data zone dan tier ke CSV atau BI tool
- sulit membuat leaderboard lintas saham per tanggal
- sulit menguji parity dan kualitas data secara sistematis

Secara praktis, JSON memaksa kita:

- parse object besar berulang-ulang
- kehilangan indexing yang benar
- menulis application logic berat hanya untuk membaca angka yang sebenarnya sudah diketahui collector

## Kenapa V2 Memecah BidOffer Menjadi Beberapa Tabel

V2 memecah `BidOffer` menjadi beberapa grain karena setiap lapisan punya kebutuhan query yang berbeda.

### `analytics.trade_flow_daily`

Ini tabel untuk pertanyaan tingkat saham-harian, misalnya:

- saham mana yang punya `bigplayer_share_pct` tertinggi?
- saham mana yang hari ini `ACCUM`?
- bagaimana series `total_net_value` satu emiten selama 3 bulan?

### `analytics.trade_flow_tier_daily`

Ini tabel untuk analisis granular:

- di tanggal tertentu, tier mana yang paling dominan?
- apakah `T1` net buy tapi `T8-T10` net sell?
- bagaimana distribusi size participation dari waktu ke waktu?

### `analytics.trade_flow_zone_daily`

Ini tabel untuk UI dan screening yang ingin cepat:

- zone mana yang dominan?
- bagaimana bigplayer vs retail per hari?
- apakah zona transisi berubah arah?

### `analytics.trade_flow_tier_broker_daily`

Ini tabel untuk pertanyaan broker-centric:

- siapa top aggressive buyer di `T1`?
- broker mana yang paling aktif di `retail` tiers?
- apakah broker tertentu dominan sebagai absorber atau aggressor?

## Query Yang Jadi Mudah Dengan Desain Baru

Contoh query yang sekarang mudah:

- cari semua saham hari ini dengan `bigplayer_vs_retail_direction = 'ACCUM'`
- ranking saham berdasarkan `bigplayer_net_value`
- ambil tier breakdown lengkap untuk satu saham pada satu tanggal
- lihat top broker pada `T1 aggressive_buy`
- export zone series ke dashboard atau notebook

Contoh query yang sebelumnya menyebalkan kalau data tetap blob:

- filter lintas saham berdasarkan `retail_net_value < 0`
- agregasi lintas hari pada `zone = bigplayer`
- ranking broker dominan per tier

## Prinsip Desain Yang Dikunci Untuk BidOffer

- grain analitik harus dipisah sesuai pertanyaan query
- angka besar harus bisa diambil tanpa parse JSON
- extract ke CSV, Parquet, notebook, atau downstream job harus langsung mungkin dari tabel

## Bid Offer Design Rule

`BidOffer` di v2 tidak boleh lagi dianggap satu blob JSON utama.

Yang jadi source of truth analytics:

- `trade_flow_daily`
- `trade_flow_tier_daily`
- `trade_flow_zone_daily`
- `trade_flow_tier_broker_daily`
- `trade_flow_zone_broker_daily`

Dengan pola ini:

- extract ke CSV/Parquet lebih mudah
- query UI tidak perlu parse JSON
- ad hoc analytics bisa langsung filter `tier`, `zone`, atau `broker`
- compatibility collector tetap aman karena payload lama langsung dipetakan ke tabel normalized

Kenapa `trade_flow_zone_daily` tetap dipertahankan:

- zone adalah output model klasifikasi, bukan sekadar cosmetic alias dari tier
- saat adaptive liquidity model aktif, definisi whale/transition/retail bisa berubah antar saham
- summary zone harian tetap dibutuhkan untuk scan cepat tanpa re-aggregate detail broker

Kenapa `trade_flow_zone_broker_daily` wajib ada:

- kita ingin tahu whale flow pada emitent tertentu lewat broker apa saja
- broker dominance di zone tidak selalu nyaman dihitung ulang dari tier broker saat query
- collector sudah punya semua bahan untuk menuliskannya sekali, sehingga storage ini benar-benar planned dan akan dipakai
- hitung signed value dari `BUY/SELL`
- ulangi setiap request

Di v2, signed metrics harus sudah tersedia dari storage design:

- `signed_value`
- `signed_volume`
- rollup per hari

Dengan begitu UI cukup baca hasil agregasi yang sudah dekat dengan shape responsenya.

## Redis Strategy

Rencana cache dan invalidation ada di [redis-cache-strategy.md](/home/bayw/Documents/Next/TAKSAKA/morfostocks/morfostocks_v2/docs/redis-cache-strategy.md).

## Legacy Compatibility

Supaya collector dan feature lama bisa dipindah tanpa memutus contract, blueprint ini juga punya compatibility layer. Detailnya ada di [legacy-compatibility.md](/home/bayw/Documents/Next/TAKSAKA/morfostocks/morfostocks_v2/docs/legacy-compatibility.md).

## Yang Sengaja Belum Dikunci

- ORM atau migration runtime untuk Postgres
- mekanisme final ingest ke ClickHouse, apakah worker menulis raw saja atau raw + rollup refresh orchestration
- retention, compression, dan tiered storage policy

Hal-hal ini sengaja ditahan sampai kita finalkan domain pertama yang benar-benar diport.
