# Memeriksa akses ke penyedia publik

Jalankan dari akar proyek setelah `npm install`. Pemeriksaan ini opsional dan terpisah dari `npm test`. Tidak perlu menjalankan server Tilikron. Skrip menggunakan adaptor pasar dan katalog yang sama dengan aplikasi, membuat SQLite di memori, lalu menutup koneksi setelah selesai. Skrip tidak memakai database pengguna, kunci API, dompet, akun bursa, atau layanan AI.

## Perintah PowerShell

```powershell
npm run check:sources
npm run check:sources '--' --catalog
npm --silent run check:sources '--' --catalog --json
npm run check:sources '--' --strict
```

Tanda kutip pada `'--'` menjaga agar PowerShell meneruskan pemisah argumen ke npm. Untuk mengolah hasil tanpa output tambahan npm, gunakan `--silent` sebelum `run`. Contoh menampilkan sumber bermasalah saja.

```powershell
$report = npm --silent run check:sources '--' --catalog --json | ConvertFrom-Json
$report.summary
$report.checks | Where-Object { $_.status -in 'UNAVAILABLE', 'HISTORICAL', 'CACHED', 'OFFLINE' } |
    Format-Table check, status, elapsedMs, detail -Wrap
```

| Opsi | Perilaku |
|---|---|
| Tanpa opsi | 75 pemeriksaan harga, aliran WebSocket, candle, buku order, transaksi, dan riset. |
| `--catalog` | Menambah satu endpoint terdaftar untuk setiap penyedia OpenTape. Jumlahnya 12 contoh katalog dan 87 pemeriksaan secara keseluruhan. |
| `--json` | Menulis satu objek JSON berisi waktu mulai dan akhir, jumlah per status dan hasil tiap pemeriksaan. Tidak menyimpan respons mentah. |
| `--strict` | Menghasilkan kode keluar 1 jika ada hasil UNAVAILABLE, HISTORICAL, CACHED atau OFFLINE. DELAYED diterima karena sebagian sumber merupakan data harian atau agregat. |
| `--help` | Menampilkan bantuan tanpa jaringan |

Secara bawaan, kode keluar 0 berarti proses pemeriksaan selesai. Lihat setiap status untuk menilai ketersediaan. Kode 2 berarti argumen atau konfigurasi gagal diproses. Jika `TILIKRON_OFFLINE=1` aktif di lingkungan atau `.env`, hasilnya SKIPPED tanpa permintaan publik. Nilai lingkungan didahulukan. Jangan menjalankan pemeriksaan berulang kali dalam waktu singkat karena penyedia membatasi permintaan.

## Cakupan dan pembacaan hasil

- Ticker BTC dan ETH diperiksa melalui REST untuk Coinbase, Kraken, Bitstamp, Binance, Gate, OKX, dan KuCoin. Aliran WebSocket BTC dan ETH diperiksa secara terpisah pada Coinbase, Kraken, dan Binance. Uji WebSocket hanya lulus bila menerima harga LIVE melalui `wss://` untuk instrumen yang diminta dalam 10 detik. Pesan cadangan REST tidak dihitung.
- Untuk Binance dan [Gate](https://www.gate.com/docs/developers/apiv4/en/spot/), pasangan BTC/USDT dan ETH/USDT masing-masing diperiksa pada buku order, transaksi, serta delapan interval candle 1m, 5m, 15m, 1h, 4h, 1D, 1W, dan 1M. Tambahan Gate berjumlah 22 pemeriksaan REST, termasuk dua ticker. Hasil untuk dua pasangan tidak membuktikan ketersediaan seluruh 20 pasangan Gate.
- Satu permintaan tambahan memeriksa 20 ticker Binance USDT lengkap. Waktu observasi paling awal dan jumlah kutipan segar dicantumkan untuk kelompok tersebut. Pengalihan otomatis di Terminal memerlukan ticker dan seri candle segar untuk pasangan, jenis pasar, dan interval yang sama. Hasil skrip menggambarkan keadaan ketika diperiksa, sedangkan Terminal memeriksa ulang saat perlu beralih.
- Riset mencakup CoinPaprika global, BTC dan ETH, indeks Bitcoin dari Alternative.me, TVL DefiLlama terkini dan historis, statistik Bitcoin dari mempool.space, Blockstream dan Blockchair, swap OKX, volatilitas Deribit serta perpetual BTC melalui CoinGecko. Respons agregat tidak dipakai sebagai harga eksekusi. Uji jaringan Bitcoin gabungan dapat memberi hasil parsial jika sebagian sumber gagal. Gunakan `--catalog` untuk melihat pemeriksaan terpisah mempool.space dan Blockstream.
- `checkedUTC` adalah waktu pemeriksaan selesai. `observedUTC` mengacu pada data dan `retrievedUTC` pada waktu pengambilan jika tersedia. `elapsedMs` mencakup antrean, validasi serta upaya ulang. HTTP ditampilkan pada uji katalog bila respons HTTP diterima. OK berarti field tujuan ditemukan. Satu contoh yang lulus tidak menjamin semua endpoint penyedia tersebut dapat dipakai.
- LIVE memerlukan observasi yang memenuhi aturan kesegaran. DELAYED menandai data tertunda, agregat atau harian. HISTORICAL pada ticker berarti adaptor kembali ke arsip setelah gagal mendapatkan harga langsung. CACHED atau OFFLINE adalah salinan lama. UNAVAILABLE menunjukkan kegagalan akses atau validasi. Rincian waktu, satuan dan keterbatasan tersedia di [Sumber data](DATA_SOURCES.md).

## Hasil pemeriksaan dengan Gate

Pada 28 Desember 2026 pukul 10.49.00–10.49.25 UTC, pemeriksaan dengan `--catalog` menghasilkan 87 baris. Hasilnya 47 LIVE, 9 DELAYED, 5 OK, 2 HISTORICAL dan 24 UNAVAILABLE. Seluruh 22 pemeriksaan Gate untuk BTC/USDT dan ETH/USDT berstatus LIVE. Masing-masing mencakup delapan interval, ticker, buku order, dan transaksi. Binance juga memberi data LIVE pada kedua pasangan, termasuk WebSocket. Pengamatan ticker Gate memakai waktu HTTP dari bursa.

## Hasil pemeriksaan sebelum penambahan Gate

Pada 28 Desember 2026 pukul 10.29.22–10.29.47 UTC, pemeriksaan dengan `--catalog` menghasilkan 65 baris. Angka berikut berasal dari 53 pemeriksaan dasar dan 12 contoh katalog. Pemeriksaan tersebut belum mencakup Gate.

| Status | Jumlah | Penjelasan |
|---|---:|---|
| LIVE | 25 | Binance BTC/USDT dan ETH/USDT, masing-masing 12 pemeriksaan, serta seluruh 20 ticker pada satu pemeriksaan kelompok |
| DELAYED | 9 | CoinPaprika, Alternative.me, DefiLlama, Blockchair dan CoinGecko |
| OK | 5 | Katalog Binance, CoinPaprika, Alternative.me, DefiLlama dan ECB memberi HTTP 200 beserta field yang dituju |
| HISTORICAL | 2 | Coinbase BTC/USD dan ETH/USD kembali ke arsip OpenTape |
| UNAVAILABLE | 24 | Permintaan atau aliran data yang gagal pada jaringan ini, termasuk enam contoh katalog dengan ECONNREFUSED dan satu yang melewati batas waktu |

Semua bursa USD yang diperiksa gagal menyediakan kutipan segar pada pengujian tersebut. Status ini berlaku pada jaringan dan waktu pemeriksaan. BTC/USDT dan BTC/USD memiliki mata uang kuotasi berbeda dan tidak saling menggantikan.
