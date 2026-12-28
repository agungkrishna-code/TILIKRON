# Atribusi dan lisensi

## OpenTape

[nekt0/free-trading-apis](https://github.com/nekt0/free-trading-apis/tree/fa9155f20717bc8382214d716fb40b324f8e7105) © 2026 nekt0. [Teks MIT lengkap](../vendor/opentape/LICENSE). SHA aktual tersimpan di [REVISION](../vendor/opentape/REVISION). Cabang utama diperiksa melalui Git. Cabang `solana-memecoins` pada `1e081684d4fe5120468dcdf136c2bda57a06a4cd` mengubah model, katalog dan protokol secara bersamaan sehingga tetap terpisah.

Salinan asli memuat katalog 42 endpoint dari 12 penyedia, 20 riwayat pasar, enam strategi, model, kalender rilis, fungsi prompt, CLI, contoh API, laporan acuan, README dan lisensi. Tilikron tidak menjalankan antarmuka web upstream. URL contoh yang lebih relevan ditentukan di adaptor tersendiri. Server MCP Tilikron tidak memaparkan instruksi eksekusi order nyata dari generator upstream.

`npm run verify:upstream` memeriksa 31 berkas terhadap [manifest SHA-256](opentape-files.json). Git di Windows dapat mengubah LF menjadi CRLF saat checkout. Untuk mengekstrak pembanding tanpa mengubah folder proyek, gunakan PowerShell dari direktori terpisah.

```powershell
git clone -c core.autocrlf=false https://github.com/nekt0/free-trading-apis.git reference-opentape
Set-Location reference-opentape
git checkout --detach fa9155f20717bc8382214d716fb40b324f8e7105
node test.mjs
```

Arsip berfungsi sebagai masukan riset pribadi lokal. Lisensi perangkat lunak dan ketentuan data penyedia berlaku secara terpisah. Tinjau [batas akses dan atribusi](DATA_SOURCES.md), [pengiriman data ke model](AI_SETUP.md), dan [izin klien MCP](MCP_SETUP.md) sebelum membagikan data atau hasil turunan.

## Grafik, ikon dan font

TradingView Lightweight Charts™
Copyright (с) 2025 TradingView, Inc. [TradingView](https://www.tradingview.com/). [NOTICE](https://github.com/tradingview/lightweight-charts/blob/master/NOTICE) dan [Apache 2.0](licenses/TradingView-Apache-2.0.txt). Logo atribusi bawaan tetap aktif pada grafik.

Lucide React disertai [teks lisensi Lucide](licenses/Lucide.txt). Inter Variable dan IBM Plex Mono dimuat dari paket lokal Fontsource. Lihat [Inter OFL](licenses/Inter-OFL.txt) dan [IBM Plex Mono OFL](licenses/IBM-Plex-Mono-OFL.txt). Monogram Tilikron dan bentuk penanda aset dibuat di proyek ini. Nama produk, penyedia dan aset tetap milik pemegang hak masing-masing.

## Paket

Versi yang terpasang dan integritas tarball tercantum dalam [package-lock.json](../package-lock.json). Setiap dependensi memiliki lisensi sendiri yang tersedia di direktori paket saat instalasi.

| Bagian | Lisensi pada versi terkunci |
| --- | --- |
| React, React DOM, React Router, Vite, plugin React, Tailwind CSS, Radix UI, Motion, TanStack Query dan Table | MIT |
| Zustand, i18next, react-i18next, React Hook Form, Zod, react-markdown, remark-gfm | MIT |
| Fastify, plugin static, rate-limit, websocket, ws, pino, decimal.js, SDK MCP | MIT |
| Drizzle ORM, TypeScript, Playwright | Apache 2.0 |
| Vitest, ESLint, Prettier, tsx, esbuild, Testing Library, jsdom | MIT |
| axe-core dan integrasi Playwright | MPL 2.0 |

Komponen kontrol ditulis khusus dengan pola komposisi Radix dan Tailwind CSS. Tidak ada tema pihak ketiga yang harus dimuat dari jaringan.
