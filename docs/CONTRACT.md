# Kontrak integrasi

[Arsitektur dan daftar rute](ARCHITECTURE.md) serta [tipe bersama](../packages/shared/index.ts) mendefinisikan pertukaran data antarmodul. Frontend dan backend memakai TypeScript strict. Impor `@shared` dan `@shared/*` dipetakan konsisten oleh tsconfig, Vite, Vitest dan build server.

## Instrumen dan waktu

| Atribut | Makna |
| --- | --- |
| `base`, `quote` | Aset dasar dan mata uang kuotasi, termasuk pemisahan USD dan USDT |
| `type`, `provider` | Jenis instrumen dan bursa asal. Terminal eksekusi virtual hanya mendukung spot. |
| `interval` | 1m, 5m, 15m, 1h, 4h, 1D, 1W, 1M |
| `observedAt`, `retrievedAt` | Waktu data sumber dan waktu pengambilan dalam detik Unix UTC |
| `status`, `quality`, `reason`, `url` | Status kesegaran, keterangan validasi, alasan bila ada, dan asal observasi |

Kueri pasar menghasilkan `Feed<T>` berisi `meta` dan `data`. Candle berurutan naik, waktu awal inklusif dan akhir eksklusif. Bid dan ask buku order adalah pasangan harga serta jumlah aset dasar. Nilai perubahan ticker `changePct` dalam poin persentase, nilai funding dan return Lab dalam pecahan. Data yang tidak tersedia dapat bernilai null. Hanya instrumen yang terdapat di GET /api/markets yang bisa dipakai untuk kueri spot.

## Pemisahan tanggung jawab

Server memanggil fungsi register milik setiap modul dengan Fastify, DatabaseSync dan MarketService. Registrasi skema database harus idempoten. Pemeriksaan latar dimulai saat server aktif dan berhenti saat server ditutup. Ticker simulator harus berasal dari bursa asal dan lolos pemeriksaan waktu. Tidak ada pengiriman order keluar.

Pada frontend `ViewProps` membawa instrumen aktif, fungsi pemilihan, bahasa dan daftar instrumen. TanStack Query memakai URL lengkap sebagai kunci untuk feed pasar. Data yang telah diambil untuk antarmuka tidak otomatis menjadi bukti yang boleh dikirim ke penyedia AI.

## Perubahan

Bila menambah penyedia, buat pemetaan eksplisit simbol dan interval, tetapkan satuan dan asal waktu, tambahkan host dan kapabilitas yang didukung, lalu uji respons valid, kosong, terlambat, serta salah instrumen. Perbarui [dokumentasi penyedia](DATA_SOURCES.md). Jangan mengubah data di vendor untuk menyesuaikan hasil uji.
