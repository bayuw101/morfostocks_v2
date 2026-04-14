# Redis Cache Strategy

Redis di Morfostocks V2 bukan source of truth. Semua data di Redis harus bisa dibuang kapan saja tanpa merusak sistem.

## Prinsip

- semua key wajib punya TTL
- tidak ada persistent business data di Redis
- cache key harus versioned supaya invalidation tidak jadi perang manual
- lock dan idempotency key harus sempit, tidak global

## Namespace

### Query Cache

- `cache:analysis:brokermology:v1:{hash}`
- `cache:analysis:brokermology-detail:v1:{symbol}:{type}:{days}`
- `cache:analysis:brokerflow-stats:v1:{broker}:{days}:{maxSymbols}`
- `cache:analysis:technical-list:v1`
- `cache:analysis:technical-detail:v1:{symbol}:{type}`
- `cache:analysis:ownership-latest:v1:{groupBy}:{sort}:{dir}:{hash}`
- `cache:lookup:brokers:v1`
- `cache:lookup:stocks:v1`

### Coordination

- `lock:ingest:{pipeline}:{scope}`
- `idempotency:ingest:{pipeline}:{scope}:{fingerprint}`
- `ws:stockbit:{username}`

## TTL Recommendation

- broker and technical analytics: `5-15 minutes`
- latest ownership views: `10 minutes`
- lookup tables seperti broker list dan stock list: `6-24 hours`
- ingest locks: `1-10 minutes`, tergantung job
- idempotency keys: `24 hours`

## Invalidation Rules

### Setelah ingest broker transactions selesai

Hapus atau bump version untuk:

- `cache:analysis:brokermology:*`
- `cache:analysis:brokermology-detail:*`
- `cache:analysis:brokerflow-stats:*`
- `cache:analysis:technical-detail:*`

### Setelah ingest OHLC selesai

Hapus atau bump version untuk:

- `cache:analysis:technical-list:*`
- `cache:analysis:technical-detail:*`
- symbol/list screens yang memakai latest OHLC

### Setelah ingest ownership selesai

Hapus atau bump version untuk:

- `cache:analysis:ownership-latest:*`
- ownership network screens

## Recommended Access Pattern

1. coba baca dari Redis
2. jika miss, query Postgres atau ClickHouse
3. simpan hasil final response, bukan potongan data mentah
4. pakai TTL pendek untuk endpoint yang sangat dinamis

## Jangan Dilakukan

- jangan cache row raw `BrokerTransaction` di Redis
- jangan simpan token/source credential sebagai cache convenience
- jangan pakai Redis sebagai queue permanen untuk job penting tanpa durability layer yang jelas
