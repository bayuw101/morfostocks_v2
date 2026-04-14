# Engineering Standards

## Context Engineering

- Setiap file harus punya tanggung jawab yang jelas.
- Route hanya merakit screen, bukan menjadi tempat logic bisnis tumbuh liar.
- Config, route constants, dan env validation harus sentral agar perubahan tidak tersebar.

## Agentic Coding Rules

- Tambahan fitur baru harus dimulai dari boundary yang tepat: `config`, `components/ui`, `components/layout`, atau `features`.
- Kalau pola yang sama muncul dua kali, naikkan ke primitive atau helper yang benar.
- Jangan menambah dependency baru sebelum jelas kenapa utility internal tidak cukup.
- Helper auth, env, dan storage yang kritikal harus punya unit tests, bukan hanya diverifikasi manual.

## Client vs Server

- Default ke server component.
- Jadikan client component hanya kalau ada interaksi, browser API, atau state lokal yang nyata.
- Data fetching tidak boleh ditanam sembarangan di layout component.

## Domain Growth

- Domain baru wajib masuk ke `src/features/<domain>`.
- Mapper, contracts, presenters, dan repository boundary harus tinggal dekat dengan domain yang memakainya.
- Hindari folder `utils` generik per feature yang isinya campur aduk.

## UI Integrity

- Tidak ada neon accent, glow agresif, atau visual gimmick yang merusak scanability.
- Semua loading, error, empty, dan not-found state wajib disiapkan.
- Copy harus terasa seperti tool riset profesional, bukan landing AI generik.
