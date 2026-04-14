# Stockbit Broker Summary Contract

Dokumen ini mengunci kontrak source untuk redesign collector `Broker Summary / Broker Flow`.

## Required Endpoint Pair

Untuk satu `broker_code + trade_date`, collector harus selalu mengambil dua snapshot:

- `INVESTOR_TYPE_ALL`
- `INVESTOR_TYPE_FOREIGN`

Contoh shape request:

- `GET /order-trade/broker/activity?...&investor_type=INVESTOR_TYPE_ALL`
- `GET /order-trade/broker/activity?...&investor_type=INVESTOR_TYPE_FOREIGN`

Kedua response ini bukan alternatif. Keduanya adalah pasangan data yang harus digabungkan menjadi satu fact harian broker.

## Response Shape

Payload aktif yang diaudit pada `2026-04-03` berbentuk:

```json
{
  "message": "Successfully loaded Broker Activity data",
  "data": {
    "broker_activity_transaction": {
      "brokers_buy": [],
      "brokers_sell": []
    },
    "from": "2026-04-02",
    "to": "2026-04-02",
    "broker_code": "AK",
    "broker_name": "UBS Sekuritas Indonesia"
  }
}
```

Row penting di `brokers_buy[]` dan `brokers_sell[]`:

- `stock_code`
- `broker_code`
- `type`
- `date`
- `value`
- `lot`
- `avg_price`
- `freq`
- `company_detail`

## Normalization Rules

Collector tidak boleh menganggap payload ini sebagai raw transaction-by-transaction. Ini sudah merupakan aggregated broker-stock-day activity.

Aturan normalisasi yang direkomendasikan:

1. Gunakan `trade_date + broker_code + stock_code` sebagai grain canonical.
2. Simpan metrik `BUY` dan `SELL` sebagai angka absolut per sisi.
3. Jangan menyimpan `SELL` sebagai nilai negatif di kolom sell fact. Nilai bertanda harus dihitung dari `buy - sell`.
4. Jangan mengandalkan sign dari payload untuk menentukan sisi. Sisi ditentukan oleh array asal:
   - `brokers_buy[]` -> sisi buy
   - `brokers_sell[]` -> sisi sell
5. `freq` perlu dinormalisasi ke absolut juga, karena sample source menunjukkan nilai negatif bisa muncul bahkan pada payload side tertentu.
6. `type` bukan sumber kebenaran utama untuk segmentasi investor collector ini, karena segmentasi utama datang dari endpoint pair:
   - `INVESTOR_TYPE_ALL`
   - `INVESTOR_TYPE_FOREIGN`
7. `LOCAL/DOMESTIC` tidak perlu disimpan sebagai snapshot ketiga. Ia adalah turunan:
   - `local = all - foreign`

## What Is Fact Data vs Reference Data

Layak masuk fact broker flow:

- `value`
- `lot`
- `freq`
- `avg_price`
- `trade_date`
- `broker_code`
- `stock_code`
- `investor_type snapshot`

Tidak layak masuk fact broker flow:

- `company_detail.icon_url`
- `company_detail.corpaction`
- `company_detail.notation`
- decorative response metadata lain

Metadata company seperti itu harus diperlakukan sebagai reference enrichment, bukan sebagai bagian dari fact table analytics.

## Collector Alignment

Collector aktif sekarang sudah mengikuti kontrak ini. Implementasi live ada di [sync-broker.ts](/home/bayw/Documents/Next/TAKSAKA/morfostocks/morfostocks_v2/src/features/collectors/broker/sync-broker.ts), dan hasilnya ditulis ke canonical fact:

- `analytics.broker_flow_daily`

Audit desain lengkap ada di [broker-collector-audit.md](/home/bayw/Documents/Next/TAKSAKA/morfostocks/morfostocks_v2/docs/broker-collector-audit.md).
