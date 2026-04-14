# Morfostocks V2

Fondasi rewrite untuk Morfostocks dengan arsitektur yang lebih ketat, UI yang tetap satu keluarga dengan app lama, dan batasan komponen yang jelas supaya pertumbuhan fitur tidak berujung duplicate code.

## Prinsip

- Satu sumber kebenaran untuk design tokens dan shared primitives.
- Feature modules tumbuh di atas fondasi yang stabil, bukan copy-paste page.
- UI tetap terasa Morfostocks: shell navy, surface bersih, aksen biru yang tenang, tanpa neon dan tanpa gaya "AI demo".
- Rewrite dilakukan bertahap: foundation dulu, data contracts dan analytics layer menyusul.

## Scripts

- `npm run dev`
- `npm run build`
- `npm run lint`
- `npm run platform:up`
- `npm run platform:bootstrap`
- `npm run platform:down`
- `npm run platform:logs`
- `npm run platform:verify`
- `npm run typecheck`
- `npm run check`

## Struktur

```text
src/
  app/                  App Router entries
  components/
    home/               Landing and rewrite narrative
    layout/             Shell, sidebar, topbar, mobile nav
    providers/          App-wide providers
    ui/                 Shared primitives only
  config/               Site config, navigation, seeded content
  features/             Future domain slices
  lib/                  Helpers with zero UI concerns
docs/
  adrs/                 Architecture decisions
  engineering-standards.md
```

## Local Platform

Copy `.env.example` to `.env`, lalu jalankan local data platform dari root `morfostocks_v2`:

```bash
npm run platform:up
```

Kalau volume Docker sudah pernah ada sebelumnya, atau kamu baru mengubah blueprint schema, jalankan bootstrap manual supaya schema tetap sinkron:

```bash
npm run platform:bootstrap
```

Untuk memastikan bukan cuma container yang hidup tetapi schema juga siap dipakai:

```bash
npm run platform:verify
```

Stack ini menyiapkan dependency inti rewrite:

- `Postgres + TimescaleDB` untuk relational core, time-series utama, dan metadata operasional.
- `ClickHouse` untuk tabel analytics besar seperti broker facts dan turunan trade flow.
- `Redis` untuk cache, locks singkat, dan coordination layer.

App `Next.js` sengaja tetap dijalankan di host dengan `npm run dev` supaya feedback loop UI dan App Router tetap cepat. Detail platform dan data split ada di `docs/database-platform.md`.

Kalau `5432` atau `6379` sudah terpakai di mesin lokal, override port di `.env`, misalnya `POSTGRES_PORT=5433` atau `REDIS_PORT=6380`.

Blueprint schema draft ada di:

- `docs/schema-blueprint.md`
- `docs/legacy-compatibility.md`
- `docs/redis-cache-strategy.md`
- `db/blueprints/postgres/001_core_operational.sql`
- `db/blueprints/clickhouse/001_analytics_facts.sql`

Mapper contract untuk payload lama ada di `src/features/data-platform/contracts`.

## Next Steps

1. Definisikan schema awal Postgres untuk reference data, collector metadata, dan time-series yang tetap relational.
2. Definisikan fact table ClickHouse untuk `BrokerTransaction`, `BrokerSummary`, dan turunan `Trade Flow`.
3. Bangun ingest worker yang menulis ke Postgres dan ClickHouse sesuai boundary workload.
