# Collector Core Audit

Dokumen ini mengunci scope runtime Morfostocks V2 untuk fase sekarang: collector + schema inti saja.

## Active Collector Tables

Semua tabel di bawah ini punya producer nyata, consumer nyata, dan alasan penyimpanan yang jelas.

### Postgres

| Table | Purpose | Producer | Consumer |
| --- | --- | --- | --- |
| `app.stocks` | Master emitent universe + Stockbit emitten info penting untuk semua collector | `reference` collector | `stocks` picker, `OHLCV`, `Fundamental`, `Trade Flow` collector |
| `app.brokers` | Master broker universe | `reference` collector | broker lookup dan collector broker analytics |
| `market.daily_ohlc` | OHLCV harian + frequency yang dipakai untuk progress, ranking emitent, dan adaptive liquidity profiling | `ohlc` collector | `stocks` picker Top 300, `trade flow` progress, adaptive zone classifier |
| `market.fundamentals_current` | Raw latest key stats payload per emiten | `fundamental` collector | repository dedupe / latest-state reads |
| `market.fundamental_ratio_series` | Flattened latest ratio rows per emiten | `fundamental` collector | downstream analytics dan screening-ready storage |
| `market.fundamental_stats_current` | Latest market-driven stats JSON per emiten | `fundamental` collector | fast current-state reads |
| `market.fundamental_dividend_history` | Latest normalized dividend set per emiten | `fundamental` collector | dividend-aware reads |
| `market.ownership_current` | Latest-only state kepemilikan saham investor di atas 1% | `ownership` manual upload collector | latest ownership reads / network analysis berikutnya |
| `market.ownership_changes` | Log delta ownership `added / removed / increase / decrease` antar snapshot | `ownership` manual upload collector | ownership changes timeline dan change monitor berikutnya |
| `market.ownership_uploads` | Audit history upload PDF ownership yang pernah sukses masuk | `ownership` manual upload collector | duplicate-prevention dan audit operasional |

### ClickHouse

| Table | Purpose | Producer | Consumer |
| --- | --- | --- | --- |
| `analytics.broker_flow_daily` | Canonical broker-stock-day fact harian dengan snapshot `ALL` dan `FOREIGN` | `broker` collector | brokerflow / brokermology query layer |
| `analytics.trade_flow_daily` | Daily trade-flow summary per emiten | `trade flow` collector | existing checks / completion validation |
| `analytics.trade_flow_tier_daily` | Tier `T1-T10` facts per emiten per hari | `trade flow` collector | tier-level analytics and validation |
| `analytics.trade_flow_zone_daily` | Zone summary per emiten per hari | `trade flow` collector | zone-level analytics and validation |
| `analytics.trade_flow_tier_broker_daily` | Broker participation per tier | `trade flow` collector | broker attribution per tier |
| `analytics.trade_flow_zone_broker_daily` | Broker participation per zone | `trade flow` collector | broker attribution per whale/transition/retail zone |
| `analytics.net_pressure_trade_raw` | Hot log raw intraday trades untuk `Net Pressure` monitor | `net pressure` live monitor ingest | net pressure snapshot / replay-ready intraday reads |

## Explicitly Removed

Tabel atau schema di bawah ini sengaja dikeluarkan dari collector-core karena belum punya producer-consumer path yang aktif hari ini:

- `app.stock_liners`
- `market.stock_liquidity_profiles`
- seluruh `ops.*`
- seluruh `compat.*`
- seluruh `analytics_compat.*`
- `analytics.trade_flow_snapshot_raw`
- `analytics.broker_transactions_raw`
- `analytics.broker_summary_raw`
- `analytics.broker_symbol_day`
- `analytics.symbol_day`
- `analytics.broker_day`
- seluruh materialized view rollup broker yang belum dipakai read path aktif
- `staging` ClickHouse database

## Audit Rule

Collector-core dianggap sehat hanya jika:

1. semua tabel yang ada punya producer yang aktif di codebase
2. semua tabel yang ada punya alasan baca/consumer yang jelas
3. verify script mengecek exact inventory, bukan subset count
4. data non-reference boleh di-truncate kapan saja tanpa merusak bootstrap

Kalau tabel baru mau ditambah, tabel itu harus masuk dokumen ini beserta producer dan consumer-nya.

## Hardening Status

Hardening collector-core yang sudah aktif saat ini:

- `OHLCV` tidak lagi berhenti di estimasi page awal. Collector akan terus paging sampai gap tanggal yang diminta benar-benar ditemukan, endpoint habis, atau boundary tanggal tertua sudah dilewati.
- exhausted retry sekarang gagal keras untuk `trade flow` dan `broker`, jadi data parsial tidak lagi dipersist hanya karena salah satu page Stockbit sempat gagal berulang.
- `fundamental` sekarang memvalidasi payload sebelum replace write. Jika section penting tiba-tiba hilang dari payload `200 OK`, current-state yang bagus tidak akan dihapus.
- replace write `fundamental` sekarang berjalan dalam satu transaksi Postgres, jadi raw latest, ratio series, stats current, dan dividend history tetap konsisten per symbol.
- `reference` universe tidak lagi page-1 only untuk broker activity. Collector akan terus paging sampai payload activity kosong.
- `reference` sekarang tidak hanya menemukan symbol dari broker activity, tetapi juga memperkaya `app.stocks` lewat endpoint Stockbit `/emitten/{symbol}/info` untuk field seperti `name`, `sector`, `sub_sector`, `listing_board`, `indexes`, dan status tradeability.
- batch `trade flow` sekarang benar-benar skip window yang sudah terimport, kecuali tanggal hari ini saat market Jakarta masih berjalan.
- `ownership` sekarang live sebagai collector manual upload. Parser PDF menormalkan format KSEI yang sedikit berubah lintas file, current-state tetap latest-only, dan change log hanya dibuat saat snapshot date bergerak maju. Upload dengan snapshot date yang sama akan replace current state tanpa change log baru.

Residual risk yang masih sengaja dibiarkan di fase ini:

- `trade flow` adaptive zone masih heuristic `v1`, jadi threshold likuiditasnya sudah kontekstual tetapi belum melalui backtest lintas full universe
- `reference` discovery masih bergantung pada top broker activity, jadi universe-nya market-informed, bukan full exchange master
- collector-core masih fokus `write path + schema`; read analytics lanjutan di luar collector scope belum jadi prioritas fase ini
- broker canonical fact sudah live di `analytics.broker_flow_daily`, tetapi brokerflow read service lanjutan masih sengaja ditahan di fase berikutnya. Detail kontrak source dan desain fact ada di [broker-collector-audit.md](/home/bayw/Documents/Next/TAKSAKA/morfostocks/morfostocks_v2/docs/broker-collector-audit.md) dan [sb-broker-summary.md](/home/bayw/Documents/Next/TAKSAKA/morfostocks/morfostocks_v2/docs/sb-broker-summary.md)
- ownership read APIs lanjutan masih belum dibuka. Collector dan storage sudah live duluan agar baseline latest-state dan delta history stabil sebelum analysis UI dibangun.
