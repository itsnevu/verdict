# Quarn — Onchain powers for your agent

Situs Quarn: landing, changelog, docs, terms dan privacy. Bahasa visualnya gelap dan teknis (latar nyaris hitam, dot matrix, rail 1px, badge pill mono, mockup produk yang hidup); isinya milik Quarn.
Inventaris web lama (KEEP / MERGE / DROP) ada di [REBUILD.md](REBUILD.md).

Stack: Next.js 15 (App Router) · TypeScript · Tailwind v4 (token sebagai CSS variable) · next/font (Inter, IBM Plex Mono) · Lucide.

## Menjalankan

```bash
npm install
npm run dev                       # http://localhost:3001
npm run build && npm run start    # production, port 3001
```

API Quarn dibaca lewat `QUARN_API_URL` (default `http://127.0.0.1:8080`). Tanpa API, halaman tetap jalan: scan live menampilkan pesan, feed aktivitas memakai sesi contoh, footer menampilkan "API unreachable".

## Subdomain, login dan dashboard

Satu deployment melayani tiga host (lihat `middleware.ts`): `quarn.xyz` (situs), `docs.quarn.xyz` (docs, di-rewrite ke `/docs/*`) dan `app.quarn.xyz` (`/login` dan dashboard `/app`, `/app/keys`). Lokal: `localhost:3001`, `docs.localhost:3001`, `app.localhost:3001`.

- Login = Sign-In with Ethereum (tanpa gas). Dashboard **invite-only**: wallet baru wajib kode `QRN-XXXX-XXXX`; wallet yang sudah punya akun cukup tanda tangan.
- Sesi disimpan di cookie httpOnly `quarn_session`; route `app/api/quarn/*` meneruskannya ke API sebagai `X-Quarn-Session`. Route yang mengubah state mengecek header `Origin`.
- Key buatan dashboard punya scope `read`, `watch`, `registry` saja (tidak pernah `attest`), maks 10 per akun.
- Watchlist dan QUARN.md di dashboard disimpan di localStorage browser.

Env situs:

| Variabel | Isi |
|---|---|
| `QUARN_API_URL` | URL API Quarn (default `http://127.0.0.1:8080`) |
| `NEXT_PUBLIC_SITE_URL`, `NEXT_PUBLIC_APP_URL`, `NEXT_PUBLIC_DOCS_URL` | `https://quarn.xyz`, `https://app.quarn.xyz`, `https://docs.quarn.xyz` (kosong = path relatif) |
| `ELYSIUM_RPC_URL` | RPC untuk nomor blok di status bar (default RPC publik Elysium) |

Env API (`agent/`): `APP_DOMAIN` harus sama persis dengan host halaman login (`app.quarn.xyz`; lokal `app.localhost:3001`), `SESSION_TTL_HOURS` (168), `MAX_KEYS_PER_USER` (10). Akun, sesi, dan invite butuh `DATABASE_URL` supaya tidak hilang saat restart.

Membuat kode invite (di `agent/`, dengan `DATABASE_URL` yang sama dengan server):

```bash
npm run invite -- create --label "teman" --uses 1 --days 14   # kode tampil sekali
npm run invite -- list
npm run invite -- revoke QRN-XXXX-XXXX
```

Jangan menjalankan `next dev` dan `next start` dari folder `.next` yang sama bersamaan. Kalau build gagal dengan `WasmHash` atau halaman tampil tanpa style, hapus `.next` lalu build ulang.

## Struktur

```
app/
  layout.tsx            font, header, footer, skip-link, observer reveal
  page.tsx              urutan section landing
  globals.css           token warna/radius/tipografi + semua style komponen
  changelog/            daftar rilis + /changelog/[slug] (TOC, Copy link, Copy for AI)
  docs/                 31 tool (anchor /docs#nama_tool), connect, QUARN.md, API, oracle, skor
  terms/ privacy/       dokumen legal dengan TOC sticky dan progress bar
  api/quarn/            proxy ke API: scan, tokens, tool, health + auth, me, keys, dash (dashboard)
  (auth)/login          halaman login (app.quarn.xyz/login)
  (dash)/app            dashboard dan API keys (butuh sesi)
lib/
  site-data.ts          SEMUA copy dan data landing
  tool-catalog.ts       dibuat dari definisi tool MCP di agent/ (jangan diedit manual)
  changelog.ts          catatan rilis (sumber: agent/PROGRESS.md + git)
  legal.ts              teks terms dan privacy (flag draft)
components/
  ui/                   Badge (satu-satunya pill), Button, CopyButton, Icon, Reveal
  mock/                 ConsoleMock, CandleChart (canvas + rAF), StepMocks — aria-hidden, inert
  home/                 Hero, ProductView (dock), Showcase, Numbers, LiveScan, Activity, Gate, Access, Connect, Oracle, Faq, Closing
  doc/                  PageHero, Toc (scroll-spy), Progress, LegalPage
  changelog/            ReleaseList, ShareButtons
```

## Mengganti copy

Edit `lib/site-data.ts`. Katalog tool dibuat ulang dari server MCP; setelah tool di `agent/` berubah, perbarui `lib/tool-catalog.ts` dari `agent/packages/mcp-server/src/mcp/{tools,skill-tools}.ts`.
Teks terms dan privacy masih berlabel Draft (`draft: true` di `lib/legal.ts`). Matikan setelah ditinjau.

## Aksesibilitas dan motion

- Kontras: teks body ≥ 9:1 di semua latar, angka di atas glow ≥ 15:1. `--text-muted`/`--text-dim` hanya untuk metadata dan dekorasi.
- Focus ring 2px `--accent` offset 2px, skip-link, satu `h1` per halaman tanpa lompatan level heading.
- Tab, radiogroup, dan accordion memakai role ARIA dan tombol panah; gate mendengarkan Y/N/A.
- `prefers-reduced-motion`: marquee berhenti dan dibungkus, chart digambar sekali, count-up dan rotasi feed dimatikan, reveal hanya opacity.
- Angka di section numbers dirender final di server; count-up berjalan sekali dan tidak pernah reset.
