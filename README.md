<h1 align="center">
  <img src="docs/assets/tilikron.svg" width="100%" alt="TILIKRON — Intelligence Across Time">
</h1>

<p align="center">
  <strong>Terminal riset kripto lokal</strong><br>
  Pantau BTC/USDT, uji enam strategi, dan simulasikan order tanpa akun bursa.
</p>

<p align="center">
  <a href="#mulai-cepat"><strong>Mulai cepat</strong></a> &nbsp;·&nbsp;
  <a href="#tur-terminal">Tur terminal</a> &nbsp;·&nbsp;
  <a href="#data-pasar">Data pasar</a> &nbsp;·&nbsp;
  <a href="#konfigurasi">Konfigurasi</a> &nbsp;·&nbsp;
  <a href="#pengembangan">Pengembangan</a>
</p>

<picture>
  <source media="(prefers-reduced-motion: reduce)" srcset="docs/screenshots/indicators.png">
  <img src="docs/assets/tilikron-demo.gif" width="100%" alt="Demo Tilikron. Grafik BTC/USDT Binance berubah dari 1D ke 15m, lalu pengguna membuka order book, peta pasar, korelasi aset, dan perbandingan enam strategi di Lab.">
</picture>

<p align="center">
  <sub>Demo 22 detik · <a href="docs/assets/tilikron-demo.gif">GIF HD</a> · <a href="docs/screenshots/indicators.png">Gambar statis</a> · <a href="docs/screenshots/terminal-mobile.png">Ponsel</a></sub>
</p>

## Mulai cepat

Siapkan **Node.js 24.14+** dan **npm** di Windows. Setelah menyalin repositori, buka PowerShell di folder yang berisi [package.json](package.json).

```powershell
npm ci
npm run dev
```

Buka alamat yang ditampilkan Vite, biasanya [127.0.0.1:5173](http://127.0.0.1:5173/). Tilikron menjalankan antarmuka dan API lokal serta menyiapkan SQLite secara otomatis. Tekan <kbd>Ctrl</kbd> + <kbd>C</kbd> untuk berhenti.

- **Pasar awal** — BTC/USDT spot di Binance pada interval harian (`1D`). Label `LIVE` muncul setelah harga dan grafik lolos pemeriksaan.
- **Bahasa** — pilih **Settings → General → Language → Bahasa Indonesia**. Panduan ini memakai nama menu Inggris sesuai tampilan awal.
- **Akses** — grafik, Lab, dan Simulator berjalan tanpa kunci API, dompet, Docker, atau model AI.

> [!TIP]
> Ingin mencoba saat bursa sulit diakses? Buka **Lab → OpenTape → Compare all**. Keenam strategi memakai arsip harian yang sudah disertakan dalam repositori.

## Tur terminal

| [**Terminal**](docs/screenshots/order-book.png) · Grafik dan order book | [**Research**](docs/screenshots/forecast.png) · Proyeksi dan galat historis |
| :--- | :--- |
| [![Grafik harga BTC/USDT di samping daftar bid dan ask](docs/screenshots/order-book.png)](docs/screenshots/order-book.png) | [![Proyeksi BTC/USD beserta rentang dan perbandingan galat model](docs/screenshots/forecast.png)](docs/screenshots/forecast.png) |
| **[Lab](docs/screenshots/lab.png)** · Enam strategi pada data yang sama | **[Simulator](docs/screenshots/simulator.png)** · Order dengan saldo virtual |
| [![Perbandingan hasil, drawdown, dan jumlah transaksi enam strategi](docs/screenshots/lab.png)](docs/screenshots/lab.png) | [![Saldo akun virtual USD, posisi, dan formulir order simulasi](docs/screenshots/simulator.png)](docs/screenshots/simulator.png) |

### Berapa besar pengaruh biaya transaksi?

Coba ulangi eksperimen ini dengan arsip bawaan. Di **Lab → OpenTape**, pilih **BTC/USD · Coinbase · 1D**, rentang **1.095 hari**, dan biarkan parameter lain pada nilai awal. Klik **Compare all**, pilih **Meridian**, lalu buka **Robustness → Costs and execution**.

```diff
  Laba bersih  Skenario
+ 867,00 USD   Biaya 0,10%
+ 482,14 USD   Biaya 0,20%
- 997,92 USD   Tunda 1 candle
```

Pada sampel ini, biaya ganda mengurangi laba simulasi sebesar **384,86 USD**. Dengan biaya awal dan eksekusi tertunda satu candle, strategi mencatat kerugian.

Ketiga simulasi memakai modal virtual 10.000 USD, alokasi 50%, dan *slippage* 0,05% pada data 20 Desember 2023 hingga 18 Desember 2026. [Lihat asumsi lengkap dan aturan enam strategi](docs/BACKTESTING.md).

Periksa setiap transaksi di **Trade log**. Gunakan **Save report** untuk membukanya lagi di **Research → Notes**, atau ekspor transaksi ke CSV, parameter ke JSON, dan ringkasan ke Markdown.

Untuk menguji **BTC/USDT Binance** seperti di grafik, pilih **Lab → Experimental**. Mode ini mengikuti pasangan, bursa, dan interval aktif. Anda dapat mengatur periode dalam jumlah candle atau mempertahankan durasi aslinya.

### Apa lagi yang bisa diperiksa?

- **Terminal** menyediakan delapan interval dari `1m` hingga `1M`. Pilih **Indicators → EMA** dan **RSI**, lalu tekan **Done**. [Indikator](docs/INDICATORS.md) memakai candle yang sudah ditutup.
- **Research** memperlihatkan [peta 20 pasar](docs/screenshots/research.png), [korelasi](docs/screenshots/correlation.png), [sentimen](docs/screenshots/sentiment.png), [derivatif](docs/screenshots/derivatives.png), [jaringan Bitcoin](docs/screenshots/bitcoin-network.png), dan [DeFi](docs/screenshots/defi.png).
- **Forecast** menyediakan lima horizon dari 1 hingga 365 hari. Bandingkan **Model MAE** dengan **Flat-price baseline**. Jika galat model lebih besar, asumsi harga tetap lebih akurat pada sampel tersebut.
- **[Intelligence](docs/screenshots/intelligence.png)** merangkum pasar secara lokal lewat **Automated Summary**. Simpan temuan sebagai catatan, tandai favorit, atau cetak laporan ke PDF.
- **[Data](docs/screenshots/data.png)** memuat 42 contoh endpoint OpenTape dari 12 penyedia. Pilih satu untuk melihat contoh kode dalam empat bahasa, waktu respons, dan isi JSON.

<details>
<summary><strong>Pintasan keyboard dan kontrol grafik</strong></summary>

| Kontrol | Fungsi |
| --- | --- |
| <kbd>Ctrl</kbd> + <kbd>K</kbd> atau <kbd>⌘</kbd> + <kbd>K</kbd> | Buka palet perintah |
| <kbd>/</kbd> | Cari aset saat kursor berada di luar formulir |
| <kbd>F</kbd> dan <kbd>Esc</kbd> | Perbesar grafik dan kembali |
| <kbd>[</kbd> dan <kbd>]</kbd> | Tampilkan atau sembunyikan panel kiri dan kanan |
| Klik kanan pada baris watchlist | Kelola daftar dan favorit |

Gunakan ikon di bawah grafik untuk memuat riwayat tambahan, menampilkan seluruh rentang, atau memulihkan tampilan. Di layar kecil, gunakan navigasi bawah dan geser daftar interval ke samping.

</details>

## Data pasar

**Binance → cadangan yang aktif → Binance.** Saat sumber bermasalah, Terminal memeriksa bursa lain secara paralel. Sumber pengganti harus menyediakan harga dan candle terkini untuk **pasangan, jenis pasar, dan interval yang sama**.

| Kondisi | Yang terlihat di Terminal |
| --- | --- |
| Binance berhenti memperbarui BTC/USDT | Terminal dapat [beralih ke Gate](docs/screenshots/terminal-gate.png) jika data Gate valid. |
| Binance pulih saat Gate masih aktif | Terminal [kembali ke Binance](docs/screenshots/terminal-restored.png) segera setelah harga dan grafik terverifikasi `LIVE`. |
| Semua sumber gagal | Terminal menandai data lama atau tidak tersedia dan mencoba lagi setelah 10, 20, 40, lalu 60 detik. |
| Anda memilih Gate secara manual | Terminal mempertahankan pilihan itu selama sumbernya sehat. |

Pemeriksaan pemulihan Binance pertama berlangsung setelah 10 detik, lalu 15 detik setelah setiap kegagalan. Pemeriksaan berjalan saat tab Terminal terlihat, browser tersambung, dan semua dialog tertutup. Ubah pasar awal di **Settings → General → Home market** atau atur perpindahan otomatis di **Settings → Data sources**.

> [!IMPORTANT]
> **Semua order bersifat simulasi.** [Simulator](docs/SIMULATOR.md) menyediakan order pasar dan limit. Akun USD dimulai dengan 10.000 USD virtual. Anda menentukan modal akun USDT secara terpisah. Saat grafik berpindah bursa, order dan peringatan tetap mengikuti bursa asal. Setelah koneksi pulih, hanya bid atau ask terbaru dari bursa itu yang bisa memicu order tertunda.

[Lihat sumber dan interval yang didukung](docs/DATA_SOURCES.md) · [Uji koneksi dari jaringan Anda](docs/SOURCE_CHECK.md)

## Konfigurasi

Berkas `.env` bersifat opsional. Jika diperlukan, salin [.env.example](.env.example) menjadi `.env` di folder utama lalu mulai ulang server setelah mengubahnya.

- `TILIKRON_PORT=5173` menentukan port lokal. Jika port sudah dipakai, ikuti alamat yang ditampilkan saat aplikasi mulai.
- `TILIKRON_DB` mengganti lokasi SQLite. Di Windows, lokasi awalnya adalah `%LOCALAPPDATA%\Tilikron\tilikron.sqlite`.
- `TILIKRON_OFFLINE=1` mematikan koneksi backend ke penyedia pasar. Nilai awalnya `0`. Server lokal tetap diperlukan.

**Privasi.** Simpan kunci API di lingkungan backend. Ekspor **Settings → Storage** dapat memuat catatan dan percakapan pribadi. Hindari mengunggah berkas ekspor, database, atau `.env` ke repositori publik.

<details>
<summary><strong>AI opsional · OpenAI, OpenRouter, Ollama, LM Studio, dan API kompatibel</strong></summary>

Simpan kredensial yang diperlukan di server atau jalankan model lokal. Buka **Settings → AI**, pilih penyedia, klik **Test connection**, lalu pilih ID model dan aktifkan untuk pesan baru. Tinjau daftar sumber yang boleh dikirim sebelum mengajukan pertanyaan.

[Panduan AI, variabel lingkungan, dan izin sumber](docs/AI_SETUP.md)

</details>

<details>
<summary><strong>MCP · 14 alat baca untuk Codex dan klien lain</strong></summary>

Jalankan dari folder utama untuk memeriksa proses server.

```powershell
npm run --silent mcp
```

Server menunggu pesan klien melalui `stdio`. Tekan <kbd>Ctrl</kbd> + <kbd>C</kbd> untuk mengakhiri pemeriksaan. Atur `TILIKRON_MCP_ALLOWED_SOURCES` di lingkungan klien MCP untuk mengizinkan sumber tambahan. Akses ringkasan portofolio virtual memerlukan `TILIKRON_MCP_PORTFOLIO=1`.

[Pendaftaran di Codex, contoh JSON, dan daftar alat](docs/MCP_SETUP.md)

</details>

## Pengembangan

```text
tilikron/
├─ apps/
│  ├─ web/          React
│  └─ api/          Fastify
├─ packages/        Modul inti
├─ vendor/opentape/ Arsip
├─ scripts/         Utilitas
└─ tests/           Pengujian
```

Antarmuka React 19 memakai TypeScript, Vite 8, Tailwind CSS, dan Lightweight Charts. Browser terhubung ke Fastify 5 melalui REST dan WebSocket di `127.0.0.1`. API mengambil data pasar, menjalankan perhitungan Lab di worker, dan menyimpan hasil di SQLite melalui Drizzle. Server MCP berjalan sebagai proses terpisah.

[Diagram arsitektur dan API](docs/ARCHITECTURE.md) · [Kontrak data](docs/CONTRACT.md) · [Semua skrip npm](package.json)

### Build produksi lokal

```powershell
npm run build
npm start
```

Jalankan dari folder utama dengan dependensi terpasang. Worker masih memerlukan berkas TypeScript dan data di `vendor/`. Hindari menjalankan dua server pemantauan pada database yang sama.

### Pengujian

```powershell
npm run lint
npm run typecheck
npm test
npx playwright install chromium
npm run test:e2e
```

Playwright memakai data uji dan SQLite di memori pada port `5208`. Instalasi Chromium cukup sekali per versi browser. Gunakan `npm run check:sources` untuk memeriksa koneksi nyata secara terpisah.

<details>
<summary><strong>Migrasi, pemeriksaan arsip, dan profil performa</strong></summary>

| Perintah | Fungsi |
| --- | --- |
| `npm run db:migrate` | Siapkan skema SQLite tanpa mengambil harga pasar |
| `npm run verify:upstream` | Cocokkan 31 berkas OpenTape dengan manifest |
| `npm run test:parity` | Bandingkan hasil strategi dan rentang proyeksi dengan implementasi acuan |
| `npm run profile` | Ukur performa lokal di Chromium setelah build produksi |
| `npm audit` | Periksa laporan kerentanan dependensi |

</details>

[Laporan pengujian](docs/DEVELOPMENT_STATUS.md) mencatat hasil pada Windows 11 dengan Node.js 26.15.1 dan npm 12.2.3, termasuk perbandingan 1.404 konfigurasi strategi dengan OpenTape.

## Batasan dan pemecahan masalah

Tilikron dirancang untuk riset pribadi di komputer lokal. Ketersediaan data bergantung pada jaringan dan penyedia. Simulator belum memodelkan antrean, kedalaman eksekusi, atau pengisian sebagian. Hasil historis dan proyeksi memiliki ketidakpastian.

<details>
<summary><strong>Harga tidak diperbarui atau order masih tertunda</strong></summary>

Periksa **Settings → Data sources**, tutup dialog, lalu tekan **Retry**. Periksa pasangan, bursa asal, mata uang akun, dan dana yang dicadangkan. Arsip BTC/USD Coinbase berlabel `HISTORICAL` dan tidak bisa mengisi order BTC/USDT.

Server lokal harus berjalan untuk memantau peringatan dan order. Notifikasi browser memerlukan tab yang terbuka. Setelah server hidup kembali, Simulator mengecek harga terbaru tanpa mengeksekusi ulang pergerakan yang terlewat.

</details>

<details>
<summary><strong>Riwayat terlalu pendek untuk pengujian</strong></summary>

Kurangi jumlah candle uji, muat halaman sebelumnya jika tersedia, atau pilih interval yang lebih panjang. Periksa kebutuhan data awal setiap indikator. Lab hanya memakai rangkaian candle lengkap yang berurutan dari satu bursa.

</details>

<details>
<summary><strong>Aplikasi gagal dijalankan di Windows</strong></summary>

Periksa `node --version` dan `npm --version`. Jika PowerShell memblokir skrip npm, gunakan `npm.cmd ci` dan `npm.cmd run dev`. Tutup proses lama sebelum mencadangkan SQLite. Untuk membersihkan cache, gunakan **Settings → Storage**.

</details>

## Kredit dan lisensi

Tilikron menggunakan [OpenTape](https://github.com/nekt0/free-trading-apis/tree/fa9155f20717bc8382214d716fb40b324f8e7105) karya nekt0 pada revisi [`fa9155f`](vendor/opentape/REVISION). [Lisensi MIT OpenTape](vendor/opentape/LICENSE) disertakan bersama kode acuan. Ketentuan penggunaan data mengikuti masing-masing penyedia.

Grafik menggunakan [TradingView Lightweight Charts™](https://www.tradingview.com/). Data pasar agregat [Powered by CoinPaprika](https://coinpaprika.com/). Indeks Fear & Greed bersumber dari [Alternative.me](https://alternative.me/crypto/fear-and-greed-index/).

[Atribusi dan lisensi pihak ketiga](docs/THIRD_PARTY_LICENSES.md) · [Kembali ke atas](#top)
