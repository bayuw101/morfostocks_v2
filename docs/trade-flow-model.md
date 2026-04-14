# Trade Flow Model

## Naming Shift

Secara domain, istilah `BidOffer` di Morfostocks lama kurang tepat.

Data yang sebenarnya kita simpan dan analisis bukan snapshot order book level bid/offer, melainkan hasil parsing `running_trade` Stockbit menjadi:

- trade sequence
- tier buckets
- zone summaries
- broker participation per side
- daily flow summary

Karena itu, naming domain yang lebih tepat untuk v2 adalah:

- logical domain: `Trade Flow`
- storage/runtime naming v2: `trade_flow_*`

Artinya:

- storage lama tidak lagi jadi nama utama
- secara desain, semua pengembangan baru menganggap dataset ini sebagai `trade flow dataset`

## Adaptive Zone Direction

Zone statis `bigplayer / transition / retail` dengan threshold yang diratakan ke semua saham akan bias ke saham likuid.

Masalah utamanya:

- di saham sangat likuid, threshold statis terlalu longgar
- di saham sangat tidak likuid, threshold statis terlalu berat
- hasilnya flow meaningful di saham kecil bisa jatuh ke `retail`, padahal secara konteks saham itu sudah merupakan flow besar

## Prinsip V2

V2 akan memisahkan dua hal:

1. `static tier`
   Tetap disimpan untuk parity dengan Morfostocks lama.

2. `adaptive liquidity zone`
   Dibangun dari profil likuiditas saham, agar pembacaan zone lebih adil lintas saham.

## Liquidity Profile

Adaptive zone membutuhkan profil likuiditas per `stock + date`.

Input minimal yang dipakai:

- median `daily traded value`
- median `daily frequency`
- window rolling, default `60` hari bursa

Collector-core sengaja **tidak** menyimpan liquidity profile sebagai tabel terpisah. Profil likuiditas aktif dihitung langsung dari `market.daily_ohlc` agar schema tetap lean dan setiap tabel yang ada benar-benar punya jalur producer-consumer yang nyata.

Kolom profile aktif:

- `median_daily_value`
- `median_daily_frequency`
- `liquidity_band`
- `zone_model`
- `profile_date`

## Adaptive Heuristic V1

Heuristic aktif saat ini:

- pakai `median_daily_value` sebagai anchor utama
- pakai `median_daily_frequency` sebagai sanity check
- tentukan `liquidity_band` dari median `daily traded value`
- gunakan threshold zone yang relatif terhadap band likuiditas emiten

Konfigurasi v1:

- `ILLIQUID`: whale `1.5%` ADV median, transition `0.35%`
- `THIN`: whale `2.0%`, transition `0.45%`
- `MID`: whale `2.5%`, transition `0.55%`
- `LIQUID`: whale `3.25%`, transition `0.75%`
- `ULTRA`: whale `4.0%`, transition `1.0%`

Guardrail tambahan:

- threshold whale punya floor `25M`
- threshold transition punya floor `5M`
- median frequency dipakai sebagai adjustment ringan, bukan penentu utama

Dengan model ini:

- `tier` tetap absolut dan stabil lintas saham
- `zone` menjadi kontekstual per emiten
- saham illiquid bisa mengangkat flow `T8/T9` menjadi `bigplayer` jika relatif besar terhadap ADV-nya
- saham ultra-likuid butuh nilai flow yang jauh lebih besar untuk masuk zone whale

## Validity Guardrail

Adaptive zone tidak boleh mengganti data mentah.

Yang disimpan harus tetap jelas:

- static tier output
- adaptive zone output

Dengan begitu:

- parity terhadap model lama tetap bisa dicek
- perubahan model tidak merusak auditability
- screener baru bisa dibandingkan langsung terhadap static model
