# Laporan implementasi dan verifikasi Tilikron

**28 Desember 2026 · Windows 11 · Node.js 26.15.1 LTS · npm 12.2.3**

Tilikron berjalan lokal di [127.0.0.1:5173](http://127.0.0.1:5173/). Alamat utama membuka [Binance BTC/USDT spot 1D](screenshots/terminal-binance.png) secara bawaan. Perpindahan otomatis antarbursa aktif. Port pengembangan dapat berubah pada sesi lain.

Dalam pengujian Chromium pukul 10.55 UTC, akses Binance diputus khusus di peramban uji. Terminal [beralih ke Gate](screenshots/terminal-gate.png). Akses Binance kemudian dipulihkan sementara Gate terus mengirim harga dan candle LIVE. Terminal [kembali sendiri ke Binance](screenshots/terminal-restored.png) sekitar 12 detik setelah beralih ke Gate dan menyambungkan ulang WebSocket. Kedua perpindahan mempertahankan BTC/USDT spot 1D tanpa memuat ulang halaman. Pengujian menggunakan data asli kedua bursa, interval penyegaran lima detik dan pemeriksaan pemulihan pertama setelah sepuluh detik. Waktu respons dapat berbeda pada koneksi lain.

## Cakupan

| Bagian | Hasil dan bukti |
| --- | --- |
| Terminal | [BTC/USD dari arsip](screenshots/terminal-usd.png), [BTC/USDT langsung](screenshots/terminal-desktop.png), [seluler](screenshots/terminal-mobile.png), [RSI dan EMA](screenshots/indicators.png), [kedalaman pasar](screenshots/order-book.png). Grafik candlestick, garis, area, volume, perbandingan, paginasi, penanda, kursor dan PNG tersedia. |
| Research | [Sebaran 20 pasar](screenshots/research.png), [sentimen](screenshots/sentiment.png), [derivatif](screenshots/derivatives.png), [jaringan Bitcoin](screenshots/bitcoin-network.png), [DeFi](screenshots/defi.png), [korelasi](screenshots/correlation.png) dan klasifikasi kondisi pasar. |
| Proyeksi | [Tampilan](screenshots/forecast.png) memakai model OpenTape pada lima horizon serta dua rentang. Galat, pembanding tetap, cakupan, rekonstruksi dan waktu penyimpanan ditampilkan. |
| Lab | [Perbandingan](screenshots/lab.png) pada satu data dan asumsi identik. Mode kompatibilitas dan eksperimen, parameter jumlah candle atau durasi asli, biaya, slippage, dua aturan keluar, uji ketahanan, transaksi serta ekspor. |
| Simulator | [Tampilan](screenshots/simulator.png) menggunakan SQLite tersendiri untuk pengujian. Akun pengguna yang diserahkan mempunyai 10.000 USD tersedia, cadangan nol dan belum mempunyai akun USDT. |
| Intelligence | [Ringkasan lokal](screenshots/intelligence.png) dan lima konfigurasi penyedia. Tidak ada model yang diunduh. Tidak ada API key eksternal yang dimasukkan. |
| Data dan MCP | [Katalog](screenshots/data.png) berisi 42 endpoint dari 12 penyedia OpenTape. Empat contoh bahasa, penampil JSON, status dan latensi. Server MCP stdio memiliki lima alat kompatibilitas serta sembilan alat riset. |
| Preferensi | [Settings](screenshots/settings.png), bahasa Inggris dan Indonesia, zona waktu, format, watchlist, tata letak, palet perintah, pengaturan data, catatan, laporan dan peringatan lokal. |

## Verifikasi terukur

| Pemeriksaan | Hasil |
| --- | --- |
| Instalasi dan startup | npm install berhasil. npm 12 melaporkan skrip postinstall esbuild diblokir oleh pengaturan bawaan. Binary platform yang terpasang berhasil menghasilkan bundle backend. Tidak ada pengaturan izin global yang diubah. |
| Database | npm run db:migrate berhasil. Migrasi berulang, isolasi, rollback, pemulihan order dan pembacaan setelah restart diperiksa. Database utama berada di %LOCALAPPDATA%\Tilikron\tilikron.sqlite. |
| OpenTape | 18/18 tes pada git archive LF. Pada checkout CRLF Windows 17/18, satu pencocokan judul README gagal. Semua 31 berkas yang dipakai sesuai blob commit asli. [Lisensi dan SHA](THIRD_PARTY_LICENSES.md). |
| Vitest | 111/111 lulus pada 13 berkas. Rincian di bawah. |
| Chromium Playwright | 16/16 skenario lulus. Lima skenario inti meliputi semua 24 langkah spesifikasi. Skenario tambahan memeriksa aksesibilitas, CRUD peringatan, toolbar dan PNG, pengalihan bursa, laporan proyeksi, migrasi preferensi, percobaan ulang, pemulihan Binance selama Gate masih aktif, pemulihan setelah memuat ulang tab, dan pilihan manual. |
| TypeScript dan lint | tsc --noEmit, ESLint dan build produksi berhasil. npm audit melaporkan 0 kerentanan yang diketahui pada saat pengujian. |
| Produksi | npm start memuat UI, API, SQLite dan worker. Saat 5173 terpakai, server memilih port bebas. Instance produksi uji dihentikan setelah pemeriksaan. Server pengembangan dibiarkan aktif. |
| Visual | Sembilan tampilan pada delapan viewport, total 72 pemeriksaan ukuran. Tidak ada overflow horizontal tingkat halaman atau galat konsol pada pemeriksaan itu. Ada 20 PNG dari pengujian awal dan verifikasi pengalihan otomatis. |
| Aksesibilitas | Pemindaian axe-core WCAG A/AA pada lima ruang kerja, Settings dan Intelligence lulus. Ini pemeriksaan otomatis terbatas. Pembaca layar fisik dan semua kombinasi bahasa, data dan perangkat belum diuji manual. |

Vitest mencakup 36 tes sumber pasar, normalisasi, kegagalan jaringan dan pemulihan stream, 21 tes kuantitatif dan API Lab, 16 tes Simulator, 11 tes konteks dan penyedia AI, 4 tes alat MCP stdio, 7 integrasi API dan penyimpanan, 13 indikator serta batas waktu, dan 3 komponen Data dengan React Testing Library. Angka integrasi dan domain ini merupakan kelompok sesuai nama berkas. Beberapa berkas menguji keduanya.

Pengujian browser otomatis memakai SQLite terisolasi dan data terkontrol. Pemeriksaan jaringan dilakukan terpisah dengan data publik. Perpindahan BTC/USDT ke ETH/USDT pada 15m dikonfirmasi menggunakan WebSocket bursa. Order simulasi beli dan pembatalan limit juga diperiksa menggunakan harga Binance pada database pengujian. Tidak ada transaksi yang dikirim ke bursa.

## Ketepatan simulasi dan proyeksi

Versi OpenTape yang dikunci adalah [fa9155f20717bc8382214d716fb40b324f8e7105](https://github.com/nekt0/free-trading-apis/tree/fa9155f20717bc8382214d716fb40b324f8e7105). Workspace awal kosong. Tidak ada data AXIOM untuk dipindahkan. Cabang Solana ditinjau dan tidak digabungkan karena juga mengubah model dan MCP.

- Audit 1.404 konfigurasi strategi pada 20 aset, seluruh jangka waktu yang memenuhi syarat dan dua cara keluar menemukan selisih P&L maksimum nol. Setiap titik ekuitas dibandingkan. Pulse XRP/USD 1.095 hari menghasilkan 2.221,94 USD untuk keluar sebagian dan 12.264,14 USD untuk keluar penuh pada asumsi acuan. Ini hasil simulasi historis.
- Audit 200 kombinasi proyeksi memastikan rentang 50% berada di dalam rentang 80% tanpa mengubah estimasi pusat. Dari 100 kombinasi aset dan horizon, 56 memiliki MAE lebih besar daripada harga tetap dan 6 tidak mempunyai jendela validasi. Rentang tidak menjamin hasil di masa depan.
- Indikator hanya memakai candle selesai. Grafik menguji batas menit dan bulan kalender. Tanggal terakhir arsip adalah 18 Desember 2026 UTC. Waktu penutupan candle 1D pada tengah malam berikutnya menjelaskan perbedaan dengan stempel observasi 19 Desember UTC.

## Pemeriksaan visual dan performa

Ukuran yang diuji adalah 1920×1080, 1440×900, 1366×768, 1280×720, 1024×768, 768×1024, 390×844 dan 375×812. Panel samping menjadi drawer pada layar lebih sempit. Tab bawah bisa digeser. Perbaikan mencakup tab yang bertumpuk, label skala harga terpotong, batas gambar grafik, penanda kesegaran, kejelasan tautan, label aksesibel dan keterbacaan tabel posisi di ponsel.

Satu pengukuran npm run profile pada Chromium 1366×768, build produksi, SQLite di memori dan arsip tanpa akses jaringan mencatat inisialisasi API 139 ms, grafik dan font siap 312 ms setelah navigasi, perpindahan BTC ke ETH 95 ms dan lebar wadah grafik 824 px. Dalam 6,003 detik idle, RSS proses Node sekitar 201 MiB, heap JavaScript renderer 12,66 MiB, waktu tugas renderer 0,24% dan CPU backend dibulatkan menjadi 0,00% dari satu inti. RSS termasuk alat pengukur Playwright dalam proses yang sama. Pengukuran ini tidak mewakili beban sesi pasar aktif jangka panjang.

## Batas yang tersisa

- Setelah Gate ditambahkan, dari 87 pemeriksaan publik terdapat 47 LIVE, 9 DELAYED, 5 OK, 2 HISTORICAL dan 24 UNAVAILABLE. [Rincian dan cara mengulang](SOURCE_CHECK.md). Jumlah ini mencakup beberapa pemeriksaan per penyedia.
- Binance dan Gate menyediakan BTC dan ETH USDT pada delapan interval. CoinPaprika, Alternative.me, DefiLlama, CoinGecko, Blockchair dan ECB memberi hasil. Coinbase, Kraken, Bitstamp, KuCoin, OKX, Deribit dan Blockstream mengalami penolakan koneksi. mempool.space melewati batas waktu. Pemeriksaan satu contoh per penyedia katalog tidak membuktikan semua endpoint tersedia.
- Belum ada kuotasi spot USD segar yang dapat diverifikasi dari jaringan ini. Order USD tidak dapat terisi dari arsip atau sumber USDT. Mode otomatis hanya mencari pasangan, tipe dan interval yang sama. Buku order memakai snapshot REST berkala. Simulator belum memodelkan antrean, kedalaman eksekusi atau partial fill akibat likuiditas.
- Integrasi penyedia AI diuji dengan respons terkendali. Tidak ada pengujian terhadap akun AI berbayar atau model lokal yang benar-benar berjalan. Klien SDK memverifikasi stdio dan alat baca. Konfigurasi global Codex tidak diubah. Akses portofolio dan izin tiap sumber diatur terpisah. Penafsiran model tetap perlu diperiksa.
- Komponen antarmuka menggunakan pola Radix dan Tailwind khusus. Tabel panjang memakai batas, paginasi atau gulir. Aplikasi hanya menyediakan tema gelap. Tidak ada layanan pemantauan saat proses lokal mati.
- Folder .work diabaikan oleh Git dan berisi artefak QA serta salinan pembanding OpenTape. Pembersihan massal salinan sementara ditolak oleh peninjauan otomatis sehingga salinan tetap tersedia. Aplikasi tidak mengandalkan folder itu.

## Langkah berikut yang paling bermanfaat

Ulangi pemeriksaan akses USD dari jaringan pengguna ketika tersedia, lalu uji model pilihan dengan materi yang diizinkan. Jalankan pengamatan beberapa jam atas pemulihan stream dan penggunaan memori sebelum menambah bursa baru. Perluasan opsional berikutnya adalah pemodelan kedalaman eksekusi dan uji manual pembaca layar di Windows.

Lihat [README](../README.md), [arsitektur](ARCHITECTURE.md), [kontrak](CONTRACT.md), [indikator](INDICATORS.md), [sumber data](DATA_SOURCES.md), [AI](AI_SETUP.md), [MCP](MCP_SETUP.md), [Lab](BACKTESTING.md) dan [Simulator](SIMULATOR.md).
