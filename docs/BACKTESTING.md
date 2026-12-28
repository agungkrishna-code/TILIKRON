# Tilikron Lab dan proyeksi OpenTape

Tilikron menjalankan simulasi spot long-only dengan modal virtual. Tidak ada order di bursa. Strategi memakai data historis yang mungkin turut dipakai penyusun strategi. Hasil historis tidak menjamin hasil berikutnya.

## Menjalankan satu pengujian

1. Buka **Lab**. Tampilan pertama adalah pratinjau hasil Meridian pada aset aktif. Pratinjau tidak menulis riwayat.
2. Pilih **OpenTape** untuk sampel harian yang bisa diulang atau **Experimental** untuk pasar dari Terminal. Periksa pasangan, bursa, interval, rentang UTC dan kecukupan candle.
3. Pilih strategi, modal, alokasi, biaya, slippage, stop, dan cara keluar. Buka penjelasan di bawah pemilih strategi untuk melihat aturan yang sesuai dengan parameter.
4. Pilih **Run backtest**. Setiap hasil tersimpan di SQLite. **Saved runs** membuka hasil beserta konfigurasi asli, termasuk hasil dari pasangan lain.
5. Gunakan **Compare all** untuk menguji enam strategi dengan data dan asumsi biaya identik. Buka **Compare strategies** untuk memilih dua sampai enam strategi. Klik nama strategi dalam tabel agar kurva, metrik, transaksi, dan ekspor mengikuti pilihan. Hasil setiap strategi mewakili akun terpisah.
6. Lihat **Trade log** untuk rincian posisi dan **Robustness** untuk pengujian tambahan. Gunakan tombol ekspor untuk CSV transaksi, CSV ekuitas, konfigurasi JSON atau laporan Markdown. **Save report** menyimpan ringkasan dan parameter di laporan riset lokal.

Kolom harga, biaya, dan P&L memakai mata uang kuotasi. Pengujian BTC/USD tidak mengonversi modal dari akun Simulator. Waktu transaksi, awal candle, dan batas bulan memakai UTC. Waktu penyimpanan mengikuti zona tampilan.

## Dua mode data

**OpenTape** memanggil fungsi `backtest` asli dalam [strategies.mjs](https://github.com/nekt0/free-trading-apis/blob/fa9155f20717bc8382214d716fb40b324f8e7105/lab/strategies.mjs) di SHA `fa9155f20717bc8382214d716fb40b324f8e7105`. Data berasal dari `history(symbol, {offline:true})` pada commit yang sama. Tanggal terakhir arsip adalah 18 Desember 2026 UTC. CLI upstream dapat mencoba mengambil hari tambahan dari internet sehingga tanggal awal dan akhir hasil CLI harus diperiksa sebelum dibandingkan. Pembaruan data proyeksi di Research tidak mengubah arsip ini.

| Pasar | Sumber harian |
| --- | --- |
| BTC, ETH, SOL, XRP | Coinbase Exchange, USD |
| HYPE | KuCoin, USDT |
| BNB, TRX, ZEC, DOGE, PEPE, NEAR, SUI, ADA, LTC, LINK, UNI, WLD, ENA, AVAX, BCH | Binance, USDT |

Pilihan lama pengujian mengikuti OpenTape, yaitu 30, 90, 180, 365, 730 atau 1.095 hari ditambah 100 candle awal. Jika riwayat lebih pendek, antarmuka memakai rentang terpanjang yang tersedia sebagai pilihan awal dan hanya menampilkan rentang valid.

**Experimental** mengikuti aset, bursa, kuotasi, pasar spot, dan interval dari Terminal. Pemilih bursa dan interval di Lab juga memperbarui Terminal. Hanya candle lengkap yang diperiksa. Bila ada celah, aplikasi menunjukkan peringatan dan memakai bagian kontinu setelah celah terakhir. Pengambilan halaman tambahan memakai bursa dan pasangan yang sama, maksimal 16 halaman. Panjang uji 10 hingga 4.096 candle. Batas API bursa dapat lebih rendah. Tidak ada pengisian celah, pembuatan data intrahari dari data harian, atau pergantian otomatis ke bursa lain oleh mesin uji.

- **Candle count** mempertahankan angka periode awal. Horizon pada 15m membandingkan 55 candle sebelumnya, setara 13 jam 45 menit tanpa celah. Setiap periode dapat diubah dalam satuan candle. Contoh 96 candle 15m setara 24 jam.
- **Preserve original duration** mengubah setiap periode hari menjadi jumlah candle utuh dengan durasi sama. Horizon 55 hari setara 5.280 candle 15m. Perlu 5.281 candle awal karena candle sinyal tidak ikut dalam kanal. Frekuensi sinyal tetap setiap 15 menit. Durasi yang tak habis dibagi, termasuk 55 hari pada interval mingguan, ditolak. Bulan kalender tidak mempunyai lebar tetap. Pilih 1D atau interval intrahari.
- Prapemeriksaan memakai persyaratan terpanjang dari strategi terpilih, minimal 100 candle awal. Antarmuka menampilkan ketersediaan dan kebutuhan. Jika sidik data berubah antara pratinjau dan eksekusi, server meminta pratinjau baru.

## Aturan strategi

Semua periode berikut memakai nilai asli dalam satuan hari. SMA adalah rerata aritmetika penutupan, termasuk candle sinyal kecuali disebutkan lain. Simpangan baku sinyal memakai penyebut populasi.

| Strategi dan ID | Masuk | Keluar berdasarkan sinyal |
| --- | --- | --- |
| Meridian `meridian` | Penutupan di atas SMA50 dan imbal hasil log enam hari melebihi √6 kali simpangan baku 24 imbal hasil log. Dispersi nol menggagalkan masuk | Momentum ≤ 0, dispersi nol atau penutupan di bawah SMA50 |
| Horizon `channel` | Penutupan melampaui harga tertinggi 55 hari sebelumnya | Penutupan di bawah harga terendah 20 hari sebelumnya |
| Nightweave `nightweave` | Penutupan di bawah SMA20 dikurangi dua simpangan baku dan di atas SMA100 | Penutupan ≥ SMA20 atau telah memegang 10 hari |
| Orbit `orbit` | SMA20 > SMA100, termasuk jika tren sudah berlangsung saat awal uji | SMA20 ≤ SMA100 |
| Pulse `pulse` | Penutupan melampaui harga tertinggi 20 hari sebelumnya dan volume melebihi 1,5 kali rerata volume 20 hari sebelumnya | Penutupan di bawah SMA10 atau sudah memegang 20 hari |
| Vector `vector` | SMA20 > SMA100, penutupan kemarin ≤ SMA10 kemarin, penutupan hari ini > SMA10 hari ini | Penutupan di bawah SMA20 atau SMA20 ≤ SMA100 |

## Modal, biaya dan pemenuhan

Nilai awal OpenTape adalah modal 10.000, alokasi 50%, biaya 10 bps dan slippage 5 bps per sisi. Satu bps sama dengan 0,01%. Batas masukan mengikuti fungsi `settings` OpenTape. Alokasi mencakup biaya beli. Dengan harga pembukaan P, slippage s dan biaya f dalam pecahan, unit dibeli sebesar `alokasi tunai / (P × (1+s) × (1+f))`. Hasil penjualan sebesar `unit × P × (1−s) × (1−f)`.

Sinyal dan stop diperiksa pada penutupan. Pemenuhan terjadi pada pembukaan berikutnya. Stop bawaan terpicu bila penutupan ≤ 92% harga masuk setelah slippage. Harga dapat melompati stop. Posisi tersisa dilikuidasi pada penutupan terakhir dengan biaya jual agar simulasi dapat dibandingkan.

- **Partial exit** (`scale`) menjual 75% unit awal satu kali jika harga tertinggi **melampaui** 105% harga masuk, termasuk pada hari masuk. Penjualan dilakukan pada harga pemicu setelah slippage dan biaya. Hasilnya menambah kas dan tidak dipakai untuk masuk kembali hingga seluruh posisi selesai.
- **Full exit** (`classic`) menahan seluruh unit sampai sinyal, stop, atau likuidasi akhir. Penutupan posisi yang sudah dijadwalkan saat pembukaan selalu mendapat prioritas.

Tidak ada pemodelan likuiditas, antrean buku order, spread berubah-ubah, pinjaman, pajak atau dampak pasar di luar slippage yang ditentukan.

## Cara membaca hasil

- Ekuitas per penutupan sama dengan kas ditambah unit tersisa dikali penutupan. P&L merupakan selisih ekuitas akhir dan modal awal. Imbal hasil bersih adalah P&L dibagi modal. Drawdown dihitung dari puncak ekuitas berjalan termasuk modal awal. Kurva memperlihatkan nilai negatif dari penurunan tersebut.
- **Buy and hold** menginvestasikan seluruh modal pada pembukaan awal dan menjual pada penutupan akhir dengan asumsi biaya yang sama. Selisih kinerja adalah imbal hasil strategi dikurangi acuan.
- Biaya adalah akumulasi nilai transaksi setelah slippage dikali tarif per sisi. Slippage adalah selisih nilai eksekusi terhadap harga acuan sebelum biaya. Total biaya dan total laba transaksi direkonsiliasi dengan mesin simulasi.
- Setiap posisi merupakan satu transaksi, termasuk penjualan sebagian. Jumlah menang berarti P&L positif, kalah berarti P&L negatif. Posisi impas tetap masuk penyebut. Profit factor adalah total keuntungan dibagi nilai absolut total kerugian. Lama posisi dihitung dari jumlah candle saat terpapar pasar dan memperhitungkan likuidasi pada penutupan akhir.
- Eksposur adalah proporsi candle yang dipegang. Imbal hasil bulanan memakai perbandingan ekuitas akhir bulan dengan akhir bulan sebelumnya. Bulan pertama memakai modal awal. Bulan tepi bisa parsial.
- CAGR dihitung hanya jika durasi aktual sedikitnya 365 hari, dengan pangkat 365 dibagi jumlah hari. Sharpe dan Sortino juga memerlukan minimal 30 observasi. Keduanya memakai imbal hasil sederhana tiap candle dan acuan nol. Pembilang adalah rerata imbal hasil dikali akar jumlah candle per tahun. Penyebut Sharpe adalah simpangan baku sampel. Penyebut Sortino adalah akar rerata kuadrat bagian negatif, memasukkan nol untuk imbal hasil positif. Penyebut nol atau sampel terlalu kecil menghasilkan N/A.
- P&L tanpa transaksi terbaik mengurangi P&L terbesar dari hasil bersih. Ini isolasi aritmetika, tanpa menghitung ulang modal transaksi berikutnya. Kontribusi persentase hanya muncul untuk total laba positif.

## Pengujian ketahanan

**Holdout** membagi data secara kronologis menjadi 70% pertama dan 30% terakhir. **Walk-forward** memakai tiga jendela referensi 40%, masing-masing diikuti pengujian 20% pada data berikutnya. Batas indeks dibulatkan ke bawah. Setiap jendela dimulai secara independen dengan kas dan data awal yang tersedia sebelum jendela. Parameter tidak dioptimalkan. Evaluasi ini tidak membuktikan data sepenuhnya baru bagi perancang strategi.

Skenario terpisah menggandakan biaya, menguji slippage nol serta tambahan 5 dan 20 bps, dan menunda sinyal serta stop satu candle lagi. Target parsial tetap aktif sebagai instruksi yang telah terpasang. Pengujian ini menggunakan mesin eksperimental yang diverifikasi terhadap keluaran mesin asli dengan parameter standar.

## Pemeriksaan referensi

Jalankan `npm test -- apps/api/src/quant` dan `node apps/api/src/quant/audit.ts` dari root. Audit kedua memeriksa seluruh kombinasi yang tersedia. Pada arsip ini, 1.404 pengujian strategi memberikan kurva identik di setiap titik untuk dua mesin dengan aturan bawaan. Selisih P&L maksimum 0,00. Pengujian Vitest juga mencakup BNB/USDT dengan biaya dan alokasi khusus.

Hasil berikut cocok dengan [laporan OpenTape](https://github.com/nekt0/free-trading-apis/blob/fa9155f20717bc8382214d716fb40b324f8e7105/research/RESULTS.md#comparing-exits) untuk periode 20 Desember 2023 sampai 18 Desember 2026 UTC, 1.095 hari, parameter bawaan. P&L dibulatkan ke dua desimal USD. Toleransi penerimaan maksimal 0,01 mata uang kuotasi.

| Strategi | Pasar | Sebagian | Penuh |
| --- | --- | ---: | ---: |
| Meridian | BTC/USD | 867,00 | 1.114,63 |
| Horizon | ETH/USD | 1.055,67 | 2.408,15 |
| Nightweave | SOL/USD | 688,08 | 1.384,71 |
| Orbit | BTC/USD | 269,22 | 2.303,91 |
| Pulse | XRP/USD | 2.221,94 | 12.264,14 |
| Vector | ETH/USD | 1.195,61 | 4.422,21 |

## Proyeksi di Research

`history.mjs`, `model.mjs` dan `releases.mjs` dijalankan apa adanya di worker Node. Riwayat harian memerlukan sedikitnya 650 candle lengkap untuk model. Tanggal rilis dan target mengikuti konvensi UTC OpenTape. Rilis dimulai 19 Desember 2026, setiap hari selama tujuh rilis awal lalu mingguan. Jadwal berikutnya merupakan tanggal model dan tidak menjanjikan pembaruan jaringan. Tombol **Refresh daily data** meminta tambahan candle harian lengkap dari pasar asli. Kegagalan atau celah mempertahankan hasil valid sebelumnya.

Model membandingkan imbal hasil beberapa periode, volatilitas dan jarak dari puncak. Perubahan historis disesuaikan dengan volatilitas. Horizon pendek memakai median yang dikecilkan, 90 hari menggabungkan momentum dan jarak ke rerata, sedangkan BTC tahunan membatasi perubahan fase siklus empat tahun sebelumnya dengan volatilitas. Rentang 50% dan 80% memakai persentil terpisah dari target. Rentang tahunan turut memperhitungkan volatilitas model.

MAE merupakan rerata galat absolut imbal hasil terhadap hasil aktual pada periode uji yang tidak bertumpang tindih. UI mengubah pecahan menjadi poin persentase. Acuan mengasumsikan harga tidak berubah. Cakupan adalah jumlah hasil aktual di dalam rentang dibagi jumlah pengujian. Pada arsip bawaan, audit 200 kombinasi menghasilkan rentang bersarang dengan target yang sama. Dari 100 kombinasi aset dan horizon, 6 tidak memiliki jendela validasi dan 56 memiliki MAE model lebih buruk daripada acuan.

Riwayat rilis merupakan rekonstruksi dengan data yang dipotong sesuai tanggal. SQLite menyimpan salinan lokal pada saat pertama kali suatu rilis dilihat untuk kombinasi aset, horizon dan rentang. Waktu penyimpanan dibedakan dari tanggal rilis. Hasil aktual dapat dilengkapi belakangan tanpa menimpa salinan asli. Metode statistik ini tidak membutuhkan kunci AI.

## API lokal

| Rute | Fungsi |
| --- | --- |
| `GET /api/backtests/markets` | Daftar arsip, bursa asli, kuotasi, jumlah candle, dan waktu awal candle terakhir |
| `POST /api/backtests/preflight` | Validasi konfigurasi dan data. Mengembalikan `available`, `required`, `warmup`, `gap`, `valid`, `irregular` dan `fingerprint` |
| `POST /api/backtests` | Jalankan satu strategi. `save:false` menonaktifkan penyimpanan |
| `POST /api/backtests/compare` | Uji beberapa strategi dari `ids`. Jika tidak diberikan, seluruh enam strategi dipakai |
| `GET /api/backtests?symbol=XRP&limit=20&offset=0` | Daftar ringkasan terbaru. Parameter aset opsional |
| `GET /api/backtests/:id` | Baca hasil tersimpan dengan kurva, transaksi, dan metrik |
| `DELETE /api/backtests/:id` | Hapus satu sesi tersimpan |
| `GET /api/forecast/ETH?horizon=7&band=50` | Proyeksi terbaru berdasarkan seri lokal. Tambahkan `&refresh=1` untuk meminta candle yang belum tersimpan |
| `GET /api/forecast/ETH/history?horizon=7&band=50` | Rekonstruksi dan daftar salinan tersimpan, masing-masing dalam `previous` dan `snapshots` |
| `GET /api/forecast/ETH/history/2026-12-19?horizon=7&band=50` | Salinan asli bila pernah diminta untuk rilis 19 Desember 2026 |

Contoh isi permintaan untuk uji Pulse yang dapat diulang tanpa menyimpan hasil.

```json
{"id":"pulse","symbol":"XRP","days":1095,"capital":10000,"fee":10,"slippage":5,"exitMode":"scale","save":false}
```

Contoh prapemeriksaan Horizon pada ETH/USD. Dalam mode eksperimental, `days` menyatakan jumlah candle yang diuji. Nilai di `parameters` berlaku dalam mode `bars`. Untuk mempertahankan durasi, pilih `periodMode` bernilai `duration`.

```json
{
  "mode": "experimental",
  "selection": {"base":"ETH","quote":"USD","type":"spot","provider":"kraken","interval":"15m"},
  "id": "channel",
  "days": 360,
  "periodMode": "bars",
  "parameters": {"channel":{"high":96,"low":20}}
}
```

Setelah prapemeriksaan berhasil, sertakan `fingerprint` hasilnya pada permintaan eksekusi. HTTP 409 menunjukkan data berubah. HTTP 422 menandakan riwayat tidak memenuhi persyaratan atau interval tidak cocok dengan durasi. Semua persentase hasil strategi dan proyeksi di JSON berupa pecahan kecuali parameter masukan, yang memakai satuan persen atau bps sesuai namanya.
