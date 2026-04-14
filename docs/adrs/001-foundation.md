# ADR 001: Foundation Stack

## Status

Accepted

## Decision

Inisialisasi v2 memakai:

- Next.js App Router
- TypeScript strict mode
- Tailwind CSS v4
- Shared UI primitives berbasis `cva`

## Rationale

- Sejalan dengan stack tim saat ini.
- Mudah dipecah menjadi feature modules.
- Cepat untuk iterasi UI/UX dan refactor domain.
- Tidak memaksa kita mengunci data layer terlalu cepat.

## Consequences

- State management, query client, dan auth provider baru akan ditambahkan saat kebutuhan konkret muncul.
- Semua placeholder harus tetap punya tujuan arsitektural, bukan scaffolding kosong.

