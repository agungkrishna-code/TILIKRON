# Sumber data Tilikron

Harga, volume, buku order, dan transaksi selalu terikat pada bursa, jenis pasar, dan pasangan yang dipilih. Pasar utama bawaan adalah **BTC/USDT spot di Binance, interval 1D**. Alamat utama `/` membuka pasar utama yang dikonfigurasi di Settings. Pilihan pasar yang valid dalam URL diprioritaskan. Aplikasi memigrasikan nilai awal lama saat pembaruan.

## Saat sumber aktif terganggu

Terminal memakai pengalihan bursa otomatis secara bawaan. Untuk memilih pengganti sendiri, nonaktifkan **Settings → Data sources → Automatic exchange fallback**. Pemeriksaan otomatis dijeda selama tab tersembunyi, browser luring, atau dialog terbuka.

Saat diperlukan, Terminal memeriksa semua bursa yang mendukung pasangan, jenis pasar, dan interval yang sama secara bersamaan. Bursa pertama yang menyediakan ticker dan seri candle segar dapat menggantikan sumber tampilan. Jika tidak ada yang lolos, Terminal menandai data lama atau sumber yang tidak tersedia. Jeda percobaan ulang bertambah dari 10 ke 20, 40, dan paling lama 60 detik.

| Situasi | Perilaku |
|---|---|
| Binance BTC/USDT spot 1D gagal dan Gate BTC/USDT spot 1D menyediakan data segar | Terminal dapat menampilkan seri utuh dari Gate. Nama bursa pengganti terlihat pada instrumen. |
| Gate masih sehat dan Binance pulih setelah pengalihan otomatis | Terminal memeriksa Binance setelah 10 detik dan mengulang 15 detik setelah setiap pemeriksaan yang gagal. Saat harga dan seri candle Binance kembali LIVE, grafik berpindah ke Binance dan menampilkan pemberitahuan. |
| Binance kembali memberi harga terkini, tetapi candle masih lama | Grafik tetap di cadangan sampai grafik Binance juga lolos validasi. |
| Pengguna memilih Gate secara manual atau membuka tautan Gate | Terminal tetap memakai Gate selama sumber tersebut sehat. |
| Harga Gate segar, tetapi candle Gate sudah lama atau kosong | Gate tidak memenuhi syarat untuk peralihan tersebut. |
| Hanya BTC/USD tersedia untuk menggantikan BTC/USDT | Pengguna harus memilih BTC/USD secara eksplisit. Mata uang kuotasi berbeda. |
| Ada order atau peringatan Binance saat grafik beralih ke Gate | Harga Gate tidak dapat memicu order atau peringatan Binance. Saldo akun simulasi tidak berpindah. |

Adaptor [Gate Spot REST](https://www.gate.com/docs/developers/apiv4/en/spot/) menyediakan pilihan 20 pasangan USDT untuk ticker, candle, buku order, dan transaksi terbaru. Tilikron mencocokkan identitas pasangan pada ticker, memakai volume aset dasar, serta memeriksa waktu akhir interval dan penanda penutupan dari Gate sebelum menyatakan candle selesai. Ketersediaan aktual bergantung pada respons di jaringan pengguna. Katalog OpenTape tetap berisi 42 contoh dari 12 penyedia.

Akun simulasi USDT dibuat terpisah dari akun virtual 10.000 USD. Untuk riset luring, arsip bawaan BTC berasal dari Coinbase BTC/USD. Data historis tersebut tidak digunakan untuk melengkapi candle Binance atau Gate BTC/USDT.

## Pemeriksaan langsung sebelumnya

Tabel berikut mencatat pemeriksaan Windows pada 28 Desember 2026 pukul 10.11–10.14 UTC, sebelum Gate ditambahkan. Hasil berlaku pada saat dan jaringan tersebut. Status di aplikasi mengikuti permintaan yang benar-benar dilakukan. "Belum diperiksa" dapat muncul sampai penyedia dipakai. Untuk pemeriksaan terkini termasuk Gate, lihat [panduan pemeriksaan sumber](SOURCE_CHECK.md). Uji otomatis standar tidak memerlukan akses internet.

| Sumber | Cakupan Tilikron dan bukti langsung |
|---|---|
| [Binance REST](https://developers.binance.com/docs/binance-spot-api-docs/rest-api/market-data-endpoints) dan [WebSocket](https://developers.binance.com/docs/binance-spot-api-docs/web-socket-streams) | Harga BTC/USDT dan ETH/USDT, WebSocket BTC/USDT, buku order ETH, 50 transaksi BTC serta delapan interval BTC berhasil. Metadata exchangeInfo menyatakan 20 pasangan USDT dalam cakupan berstatus TRADING. Uji per transaksi hanya untuk contoh tersebut. |
| [Coinbase Exchange](https://docs.cdp.coinbase.com/api-reference/exchange-api/rest-api/products/get-product-candles) | BTC, ETH, SOL dan XRP terhadap USD. REST menolak koneksi, WebSocket BTC tidak memberi harga baru. Uji riwayat OpenTape lokal berhasil. |
| [Kraken](https://docs.kraken.com/api-reference/market-data/get-ohlc-data) dan [WebSocket](https://docs.kraken.com/exchange/api-reference/spot-websocket-v2/ticker) | Empat pasangan USD yang sama. REST menolak koneksi, WebSocket BTC tidak memberi harga baru. Permintaan OHLC hanya menjangkau jendela terbaru, paling banyak 720 entri menurut dokumentasi. |
| [Bitstamp](https://www.bitstamp.net/api/) | Empat pasangan USD, REST. Uji BTC ditolak saat koneksi. |
| [KuCoin](https://www.kucoin.com/docs-new/rest/spot-trading/market-data/get-klines) | BTC, ETH, SOL, XRP dan HYPE terhadap USDT. REST ditolak, HYPE tersedia dalam arsip. |
| [OKX](https://www.okx.com/docs-v5/en/) | BTC, ETH, SOL, XRP terhadap USDT, plus riset swap USDT bila tersedia. Uji ticker ditolak dan permintaan pendanaan tidak berhasil. |
| [Deribit](https://docs.deribit.com/api-reference/market-data/public-get_historical_volatility) | Volatilitas BTC dan ETH serta contoh kontrak BTC dalam katalog. Permintaan BTC ditolak. |
| [Alternative.me](https://alternative.me/crypto/fear-and-greed-index/) | Indeks Fear & Greed Bitcoin. Uji 90 hari dan contoh katalog 7 hari berhasil. |
| [CoinPaprika](https://docs.coinpaprika.com/api-reference/global/get-market-overview-data) | Kapitalisasi pasar, volume, dominasi BTC dan data aset agregat. Permintaan global dan BTC berhasil. |
| [DefiLlama](https://api-docs.defillama.com/) | 273 jaringan dengan TVL positif saat diperiksa. Riwayat Ethereum dan Solana berhasil. |
| [mempool.space](https://mempool.space/docs/api/rest) dan [Blockstream](https://github.com/Blockstream/esplora/blob/master/API.md) | Biaya Bitcoin, tinggi blok, hashrate dan penyesuaian kesulitan. mempool.space melewati batas waktu. Koneksi Blockstream ditolak. |
| [Blockchair](https://blockchair.com/api/docs) | Alternatif statistik Bitcoin. Tinggi blok, hashrate, saran biaya dan estimasi kesulitan berhasil diambil. |
| [CoinGecko](https://docs.coingecko.com/reference/derivatives-tickers) | Alternatif agregat untuk kontrak perpetual Binance Futures. BTCUSDT berhasil. Waktu transaksi terakhir, harga indeks, harga transaksi dan open interest dalam USD dibedakan. Interval pendanaan tidak tersedia. |
| [European Central Bank](https://data.ecb.europa.eu/help/api/overview) | Data Explorer, seri referensi EUR/USD. HTTP 200 untuk 30 observasi, sekitar 7,2 detik dalam pengujian katalog. |

Uji katalog dilakukan terpisah pada satu contoh dari setiap penyedia. Kelima ID `bitcoin`, `ethereum`, `binance-trades`, `sentiment` dan `eur-usd` memberi HTTP 200 dan memiliki field target. Enam ID `okx-ticker`, `trades`, `pair`, `minute`, `contracts` dan `fee-targets` mengalami ECONNREFUSED. ID `difficulty` melewati batas waktu 10 detik. Ini tidak menjamin ketersediaan semua 42 ID.

Pukul 10.19–10.20 UTC, permintaan baca tambahan untuk pasangan USD ke Gemini, Bitfinex, Crypto.com, CEX.IO, bitFlyer, Bitso, Alpaca dan Independent Reserve juga mengalami ECONNREFUSED. Adaptor tambahan untuk sumber tersebut tidak diaktifkan. Pukul 10.22 UTC, pemeriksaan Chromium pada grafik 15 menit BTC/USDT lalu ETH/USDT mengonfirmasi aliran WebSocket Binance untuk kedua aset. Uji Fastify pukul 10.24 UTC mendapatkan 20 ticker Binance USDT dalam satu respons HTTP 200.

Sesudah pemeriksaan host dan isi JSON diperketat, uji pukul 10.26 UTC kembali mendapatkan HTTP 200 beserta data yang sesuai dari kelima ID yang sebelumnya berhasil. ID `global`, `binance-depth`, `binance-candles`, dan `binance-ticker` juga berhasil.

## Membaca sumber dan waktu

- Bentuk respons pasar adalah `{meta,data}`. `observedAt` dan `retrievedAt` berupa detik Unix UTC. Waktu observasi berasal dari bursa bila ada, atau header HTTP Date untuk snapshot tanpa stempel harga. Jika keduanya hilang, waktu pengambilan dijelaskan dalam `quality` dan tidak diberi status langsung. URL sumber dicatat bersama pasar. Agregat jaringan dan sentimen memakai `base` untuk lingkup data dan memakai satuan pada field masing-masing.
- `LIVE` membutuhkan harga terkini dalam jendela 15 detik, dengan toleransi selisih jam 2 detik ke depan. Pendanaan OKX memakai jendela 45 detik. `DELAYED` berarti data melewati jendela, waktu kurang pasti, atau indikator riset agregat yang tidak dipakai untuk eksekusi. `HISTORICAL` menunjukkan arsip atau halaman lampau. `CACHED` menyimpan waktu asal ketika pembaruan gagal. `OFFLINE` menandai salinan saat jaringan sengaja dimatikan. Tanpa salinan, layanan mengembalikan kesalahan dan tampilan dapat menunjukkan `UNAVAILABLE`.
- Ticker menyajikan persentase perubahan dalam poin persen. Volume spot menggunakan aset dasar. Bid dan ask historis selalu kosong. Untuk REST Kraken, harga pembukaan harian dimulai pada tengah malam UTC sehingga tidak dipakai sebagai basis perubahan 24 jam. Transaksi dikelompokkan menurut sisi pengambil likuiditas. Sisi pembuat likuiditas dari Coinbase dibalik ketika diketahui.
- WebSocket hulu untuk Binance, Kraken dan Coinbase menggunakan ticker lengkap. Sambungan dibagi antarpelanggan untuk pasangan yang sama. Saat koneksi gagal, server mencoba REST dari bursa asal dan menyambung kembali dengan jeda eksponensial acak hingga 60 detik. Buku order berasal dari snapshot REST lengkap yang divalidasi, diurutkan dan diganti utuh. Tidak ada penerapan delta atau rekonstruksi order book lintas bursa. Hanya panel harga/perdagangan simulasi yang boleh memakai kutipan terbaru dari instrumen aslinya.
- SQLite menyimpan cache terpisah dari akun. Cache dibersihkan saat inisialisasi dan berkala saat penulisan, hingga 256 entri terbaru dan umur maksimal tujuh hari pada saat pembersihan. Hapus dengan `DELETE /api/markets/cache`. Saat proses dimulai ulang, cache lama tidak langsung dianggap sebagai kutipan baru. Pembatasan frekuensi, penggabungan permintaan identik, pembatalan ketika semua pembaca pergi, batas ukuran respons, batas waktu dan daftar host tetap diterapkan. Upaya ulang untuk 5xx dilakukan satu kali. Permintaan setelah 429 menunggu sesuai jeda penyedia.

## Riwayat dan interval

[OpenTape pada commit fa9155f](https://github.com/nekt0/free-trading-apis/tree/fa9155f20717bc8382214d716fb40b324f8e7105/lab/prices) menyediakan 20 seri OHLCV harian. BTC, ETH, SOL, XRP menggunakan Coinbase USD. HYPE menggunakan KuCoin USDT. BNB, TRX, ZEC, DOGE, PEPE, NEAR, SUI, ADA, LTC, LINK, UNI, WLD, ENA, AVAX dan BCH menggunakan Binance USDT. Tanggal penutupan dihitung dari akhir candle UTC. Contohnya, penutupan 18 Desember jatuh pada batas 19 Desember 00.00 UTC.

Candle tersusun naik, unik berdasarkan waktu awal dan ditandai `closed`. Periode tidak lengkap dikecualikan dari agregat historis. Harga pembuka berasal dari candle pertama, tertinggi dan terendah dari semua anggota, penutupan dari anggota terakhir, dan volume dijumlahkan. Minggu dimulai Senin UTC, bulan mengikuti kalender UTC. Agregasi 4 jam Coinbase berasal dari data per jam. Agregasi mingguan dan bulanan pada Coinbase, Kraken, KuCoin dan Bitstamp berasal dari data harian. Data harian tidak dipecah menjadi bar intraday. Celah dicatat pada kualitas data. Tanggal yang tidak tersedia dibiarkan kosong.

## Kontrak baca

| Metode dan jalur | Hasil |
|---|---|
| `GET /api/markets` | Kombinasi instrumen dan interval yang didukung adaptor |
| `GET /api/providers`, `GET /api/providers/status` | Kemampuan adaptor dan hasil terakhir dari jaringan layanan pasar. Katalog memiliki pemeriksaan sendiri. |
| `GET /api/markets/archive` | Ticker historis 20 pasar dengan 24 penutupan terakhir |
| `GET /api/research/breadth` | Dua puluh ticker spot USDT dalam satu permintaan Binance dengan parameter `symbols`. Setiap simbol memiliki waktu dan status sendiri. Permintaan dengan hasil tidak lengkap, ganda, atau pasangan yang keliru ditolak. Salinan lama ditandai sebagai cache. |
| `GET /api/markets/BTC/candles?provider=binance&quote=USDT&type=spot&interval=15m` | Ganti `candles` dengan `ticker`, `orderbook` atau `trades`. Untuk halaman lama, tambahkan `&before=` diikuti detik Unix eksklusif. Untuk ticker atau candle arsip yang kompatibel gunakan `&archive=1`. |
| `WS /api/stream?base=BTC&provider=binance&quote=USDT&type=spot&interval=1D` | Ticker. URL sumber `wss:` untuk aliran langsung dan `https:` untuk cadangan REST. |
| `GET /api/research/global`, `/sentiment`, `/defi`, `/defi/history?chain=Solana` | Riset dengan prefiks yang sama. Riwayat TVL menerima Ethereum atau Solana. |
| `GET /api/research/onchain` | Statistik BTC. Tambahkan `?provider=blockchair` untuk sumber alternatif. Saran Blockchair per byte tidak setara dengan tarif sat/vB. |
| `GET /api/research/derivatives?base=BTC` | Swap USDT OKX. Persentase dihitung dari `fundingRate × 100`. Interval berasal dari selisih dua waktu pendanaan. Tambahkan `&provider=coingecko` untuk alternatif Binance Futures. |
| `GET /api/research/volatility?base=BTC` | Deribit, BTC atau ETH |
| `GET /api/catalog`, `GET /api/catalog/:id`, `POST /api/catalog/:id/run` | Katalog OpenTape. Hanya ID tetap dengan badan JSON kosong. Tautan panduan Kraken, Coinbase, Deribit, CoinPaprika dan Binance dikoreksi dalam adaptor. Nama host dan parameter diperiksa. Permintaan tidak meneruskan kredensial, tidak mengikuti pengalihan dan tidak menerima URL dari pengguna. Respons dibatasi 4 MB. Field yang menyerupai rahasia atau JSON dengan kedalaman lebih dari 48 ditolak. |

## Penggunaan data

Tilikron dirancang untuk riset pribadi lokal. Lisensi MIT OpenTape berlaku untuk kode dan tidak memastikan hak atas data setiap penyedia. Periksa izin sebelum menerbitkan ulang data atau hasil olahannya, menggunakannya secara komersial, atau mengirimkannya ke model. Izin menyeluruh atas AI, MCP dan distribusi untuk seluruh bursa belum terverifikasi.

- Perhatikan [ketentuan khusus Coinbase bagian 3](https://www.coinbase.com/legal/market_data), terutama pembatasan distribusi, karya turunan dan penggunaan AI. Jangan mengirim data tersebut ke AI atau pihak luar tanpa hak yang sesuai.
- Untuk agregat USD, layanan internal mencocokkan ID penuh dan simbol [ticker CoinPaprika](https://docs.coinpaprika.com/api-reference/tickers/get-ticker-for-a-specific-coin). ID tetap mencegah kekeliruan dengan aset lain bersimbol sama. Harga tidak menyediakan bid atau ask dan selalu diberi label tertunda atau cache. Pemetaan 20 ID diperiksa terhadap daftar koin dan permintaan contoh ETH berhasil pada 10.21 UTC.
- Tampilkan kredit [Alternative.me](https://alternative.me/crypto/fear-and-greed-index/) di dekat angka indeks. Ikuti [ketentuan API CoinPaprika](https://coinpaprika.com/terms-api) dan [panduan agen AI](https://coinpaprika.com/api/agents). Harga agregat tersebut tidak dapat dipakai untuk transaksi simulasi.
- Rujuk [CoinGecko](https://www.coingecko.com/en/api_terms), [DefiLlama](https://defillama.com/terms), [ECB](https://www.ecb.europa.eu/services/disclaimer/html/index.en.html), [Kraken](https://www.kraken.com/legal), [OKX](https://www.okx.com/help/terms-of-service), [Binance](https://www.binance.com/en/terms), dan tautan resmi penyedia pada tabel sebelum penggunaan di luar cakupan lokal. Akses langsung yang gagal tidak membuktikan layanan global sedang padam.
