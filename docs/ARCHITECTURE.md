# Arsitektur Tilikron Terminal

Aplikasi untuk satu pengguna di komputer lokal. Browser memuat aset dan API dari origin yang sama. Semua tanggal pasar memakai UTC dan waktu observasi dicatat terpisah dari waktu pengambilan. Tidak ada akun jaringan, jalur order bursa, sinkronisasi cloud atau proses pengunduhan model.

## Jalur data

```mermaid
flowchart LR
  UI[React / TanStack Query] -->|REST dan WS loopback| HTTP[Fastify]
  HTTP --> Markets[MarketService]
  HTTP --> Engine[Worker kuantitatif]
  Engine --> OpenTape[OpenTape harian]
  Markets -->|hanya URL terdaftar| Public[API publik]
  Markets --> OpenTape
  HTTP --> Journal[SQLite lokal]
  HTTP --> Sim[Simulator]
  Sim --> Markets
  Sim --> Journal
  HTTP --> Intelligence
  Intelligence -->|izin sumber| LLM[Penyedia pilihan]
  Client[Klien MCP] -->|stdio| Tools[Alat baca Tilikron]
  Tools --> Markets
  Tools --> OpenTape
  Tools -->|ringkasan opsional| Journal
```

## Modul dan proses

| Lokasi | Peran |
| --- | --- |
| `apps/web/src/main.tsx` | Navigasi, perintah keyboard, pemulihan pilihan, batas penanganan galat dan pemuatan halaman sesuai kebutuhan |
| `apps/web/src/Terminal.tsx`, `Chart.tsx`, `Watchlist.tsx`, `Insights.tsx` | Pilihan pasar, pembaruan candle, panel dan angka kontekstual |
| `apps/web/src/{quant,ai,paper,catalog}` | Antarmuka fitur dan gaya masing-masing |
| `apps/api/src/app.ts`, `launch.ts`, `database.ts` | Konfigurasi Fastify, validasi origin, batas permintaan, SQLite dan migrasi |
| `apps/api/src/{market,quant,paper,ai,mcp}` | Adaptor, perhitungan, akuntansi simulasi, asisten dan alat stdio |
| `packages/shared`, `packages/quant` | Kontrak, validasi, periode, batas candle dan fungsi indikator yang sama untuk backend dan tampilan |
| `vendor/opentape` | Berkas acuan dari Git dengan lisensi asli dan 20 arsip harga |
| `scripts`, `tests` | Startup, migrasi, profil, audit arsip, uji unit dan integrasi lintas modul, Playwright. Tes domain juga berada di samping modulnya. |

`npm run dev` memulai API pada port loopback bebas. Vite meneruskan `/api` termasuk WebSocket ke port itu. Port antarmuka dimulai dari 5173 atau `TILIKRON_PORT`. HMR berlaku untuk frontend. Jalankan ulang proses sesudah mengubah backend atau lingkungan. Produksi memakai satu server Fastify dan fallback HTML untuk navigasi browser. Jalankan dari root proyek. Worker TypeScript menggunakan dukungan bawaan Node dan membutuhkan berkas sumber kuantitatif serta direktori vendor di tempatnya.

## Identitas dan konsistensi

**Pilihan pasar awal.** Alamat utama `/` membuka pasar utama yang dikonfigurasi. Pasar bawaan adalah BTC/USDT spot di Binance dengan interval 1D. Tautan dengan parameter pasar valid mendapat prioritas. Proyeksi dan pengujian mode kompatibilitas BTC tetap memakai data harian BTC/USD Coinbase.

**Migrasi preferensi.** Saat pertama kali membaca pengaturan lama, aplikasi mengganti pasar utama bawaan Coinbase BTC/USD 1D dan mengaktifkan pengalihan otomatis. Bila pengguna memuat ulang tab lama dengan parameter yang sama persis dengan pilihan tersimpan, aplikasi menerapkan migrasi itu sekali. Pilihan pasar utama khusus dipertahankan. Setelah migrasi, perubahan pasar utama dan pilihan mode manual tetap tersimpan.

Kunci seri terdiri dari penyedia, aset dasar, kuotasi, jenis instrumen, interval dan batas waktu bila ada. UTC dinyatakan sebagai detik Unix di kontrak pasar. Candle memakai waktu buka. Interval bulanan mengikuti kalender UTC. Harga yang masuk melalui stream hanya memperbarui candle yang terbuka dalam interval tersebut. Saat interval berganti, klien meminta seri baru. Grafik mempertahankan rentang logis dan memindahkannya sesuai jumlah candle terdahulu yang ditambahkan.

Setiap stream memiliki langganan dan pemulihan sendiri. Pembatalan kueri saat berpindah instrumen diteruskan ke HTTP. Koneksi yang tidak dibutuhkan berhenti saat tab tersembunyi. Server tetap memeriksa order dan peringatan lokal. Bila sebuah feed terputus, data cache menyimpan identitas aslinya.

**Pengalihan otomatis di Terminal.** Fitur ini aktif secara bawaan dan dapat dimatikan melalui **Settings → Data sources**. Prosedur hanya berjalan ketika tab Terminal terlihat, browser terhubung, dan tidak ada dialog terbuka. Jeda selama pengisian formulir menjaga draf pengguna.

1. Saat sumber aktif gagal atau kedaluwarsa, klien memeriksa bursa lain secara paralel. Hanya instrumen dengan aset dasar, mata uang kuotasi, jenis pasar, dan interval yang sama masuk daftar kandidat.
2. Klien memilih kandidat pertama yang mengembalikan ticker segar serta seri candle segar yang berisi data. Identitas respons harus cocok dengan pasar yang diminta. Untuk BTC/USDT spot 1D, salah satu kandidat selain Binance ialah Gate melalui REST.
3. Jika tidak ada kandidat yang lolos, tampilan mempertahankan penanda data lama atau tidak tersedia. Percobaan berikutnya menunggu 10, 20, 40, kemudian 60 detik. Jeda berikutnya tetap 60 detik selama gangguan berlanjut.
4. Saat berpindah, Terminal menampilkan bursa baru dan memuat seri dari sumber itu. Pergantian USD ke USDT selalu eksplisit. Perpindahan grafik tidak mengubah aturan peringatan tersimpan, memindahkan order tertunda, atau memindahkan saldo antara akun USD dan USDT.
5. Jika perpindahan otomatis berawal dari Binance, Terminal memeriksa Binance saat cadangan masih sehat. Percobaan pertama menunggu 10 detik agar cache candle server yang berusia maksimal 8 detik sudah berakhir. Jeda sesudah setiap kegagalan adalah 15 detik. Peralihan kembali memerlukan ticker dan seri LIVE untuk instrumen dan interval aktif, termasuk candle periode berjalan. Jika cadangan ikut gagal, pencarian paralel segera aktif kembali.
6. Status pemulihan Binance tersimpan dalam riwayat navigasi tab. Memuat ulang tab atau mengganti interval mempertahankannya. Tautan yang disalin dan preferensi global tidak membawa status itu. Memilih pasar secara manual atau menonaktifkan pengalihan membatalkan pemulihan. Saat konteks berubah, permintaan yang belum selesai dibatalkan.

Buku order menggunakan snapshot REST lengkap yang diganti per permintaan. Tidak ada penerapan delta tanpa nomor urut atau penyambungan dua buku. Jalur WS melayani ticker dan dapat meneruskan REST bursa yang sama selama pemulihan. Periksa [sumber](DATA_SOURCES.md) untuk kemampuan dan batas setiap adaptor.

## Penyimpanan dan migrasi

SQLite berada di `%LOCALAPPDATA%\Tilikron\tilikron.sqlite` pada Windows kecuali `TILIKRON_DB` diatur. Berkas ini berisi data pribadi. Perlakukan salinan dan ekspor sebagai data sensitif. Cadangkan setelah semua proses yang memakai database berhenti. Salin berkas pendamping WAL dan SHM juga bila masih ada.

- `tilikron_migrations` mencatat versi skema dasar. Migrasi SQL dasar memakai transaksi IMMEDIATE. Skema modul dibuat secara idempoten ketika modul didaftarkan. Drizzle melalui sqlite-proxy memetakan preferensi dan laporan ke node:sqlite. Operasi saldo memakai pernyataan berparameter dalam satu transaksi SQLite.
- `user_preferences` menyimpan pasar utama, pilihan pengalihan bursa, watchlist, indikator, dan tampilan. Browser juga menyimpan salinan lokal tanpa kredensial untuk pemulihan cepat. Pengaturan penyedia AI tersimpan terpisah.
- `market_cache` adalah salinan yang boleh dihapus, berumur maksimal tujuh hari dan dipangkas berkala hingga 256 entri. Kode tidak memakai cache hasil restart untuk mengeksekusi order. Riwayat transaksi, catatan, proyeksi, percakapan dan hasil Lab tetap terpisah.
- `research_reports` menyimpan Markdown dan snapshot pada waktu pembuatan. Pencarian, filter aset dan favorit diproses sebelum paginasi. Salin laporan ke catatan baru untuk membuat revisi tanpa menimpa angka lama. PDF memakai dialog cetak browser.
- `alerts` memuat kondisi, cooldown dan status terakhir. Pemeriksaan setiap 15 detik memerlukan proses server aktif. Satu peristiwa per transisi kondisi dari tidak terpenuhi ke terpenuhi, di luar cooldown. Pemeriksaan ditunda bila data belum segar. Browser harus dibuka dan diberi izin untuk menampilkan notifikasi. Tidak ada notifikasi jarak jauh.

## API utama

Semua jalur berawalan `/api`. Mutasi POST memakai JSON. Galat HTTP mengembalikan objek dengan properti `error`. Kegagalan provider yang diuji di Data Explorer juga mengembalikan status HTTP asli bila tersedia.

| Permintaan | Hasil |
| --- | --- |
| GET `/health`, `/providers`, `/providers/status`, `/markets` | SQLite, versi, kapabilitas, status terukur, instrumen |
| GET `/markets/ETH/candles?provider=binance&quote=USDT&type=spot&interval=15m` | Objek `{meta,data}` berisi OHLCV. Tambah `before` dalam detik untuk riwayat lama atau `archive=1` untuk pasar dan interval arsip yang cocok. |
| GET `/markets/:base/ticker`, `/orderbook`, `/trades`, `/indicators` pada awalan pasar yang sama | Ringkasan harga, snapshot kedalaman, transaksi dan indikator |
| WS `/stream?base=ETH&quote=USDT&type=spot&provider=binance&interval=15m` | Ticker dengan metadata sumber |
| GET `/research/global`, `/research/breadth`, `/research/sentiment`, `/research/onchain`, `/research/defi`, `/research/defi/history?chain=Ethereum`, `/research/derivatives?base=BTC`, `/research/correlation?symbols=BTC,ETH&days=90` | Panel Research, termasuk sumber alternatif yang harus dipilih pengguna |
| GET `/catalog`, GET `/catalog/:id`, POST `/catalog/:id/run` dengan `{}` | Metadata atau uji endpoint tetap. URL bebas ditolak. |
| GET dan POST `/preferences`, GET `/storage`, GET `/storage/export`, DELETE `/markets/cache` | Pengaturan dan pengelolaan penyimpanan |
| POST `/notes`, GET dan POST `/reports`, GET dan DELETE `/reports/:id`, POST `/reports/:id/favorite` | Catatan dan laporan. Filter daftar memakai `term`, `asset`, `favorite`, dan `offset`. |
| GET dan POST `/alerts`, DELETE `/alerts/:id`, GET `/alerts/history` | Kondisi dan 200 kejadian terakhir |

Lihat kontrak khusus [Lab dan forecast](BACKTESTING.md), [Simulator](SIMULATOR.md), [Intelligence](AI_SETUP.md) dan [MCP](MCP_SETUP.md).

## Keamanan operasional

Backend terikat ke 127.0.0.1. Host lokal diperiksa, origin asing dan permintaan lintas situs ditolak. Berlaku pembatasan per IP pada API dengan batas lebih kecil untuk permintaan katalog dan chat. Produksi memasang CSP, larangan framing dan nosniff. Pencatatan permintaan dinonaktifkan. Jangan mengekspos server ke LAN atau internet. Tidak ada autentikasi antarproses pada mesin yang sama. Gunakan akun OS pribadi.

Tilikron tidak mengunduh atau memulai model. Akses AI memakai endpoint terdaftar di backend dan hanya kelompok bukti yang diizinkan. Riwayat obrolan dan ringkasan virtual memiliki kontrol masing-masing. Izin MCP terpisah. Jangan memasukkan kunci ke catatan, URL atau pesan.
