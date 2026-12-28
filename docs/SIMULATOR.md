# Tilikron Simulator

Semua saldo, posisi, order, dan transaksi **SIMULATED** hanya tersimpan di SQLite lokal. Tilikron membaca data pasar publik. Simulator tidak memiliki koneksi dompet, akses privat ke bursa, leverage, penarikan, transfer, atau jalur untuk mengirim order nyata.

## Mencoba simulasi

1. Buka **Simulator**. Akun USD memiliki modal virtual awal 10.000 USD. Buka tab USDT untuk membuat akun terpisah dengan modal virtual pilihan Anda.
2. Pilih pasangan spot dan bursa pada menu pasar. Jika bid atau ask belum tersedia, tombol transaksi tetap nonaktif. Lihat [hasil pemeriksaan jaringan](DATA_SOURCES.md) untuk pilihan bursa yang dapat dijangkau dari lingkungan pengujian.
3. Pilih **Buy** atau **Sell**, lalu **Market** atau **Limit**. Masukkan jumlah dalam aset dasar. Untuk BTC/USDT, masukkan jumlah BTC. Pilihan 25%, 50%, 75%, dan 100% memakai dana atau aset yang belum dicadangkan. Harga dapat berubah antara pratinjau dan pemeriksaan server.
4. Periksa pengaturan biaya, slippage, dan perkiraan debit atau hasil penjualan. Tekan tombol simulasi. Transaksi yang berhasil masuk ke **Trade history**. Order yang masih menunggu muncul di **Open orders**.
5. Untuk melihat rincian, buka **Trade history → View**. Tampilan ini menyimpan bid, ask, harga transaksi, biaya, slippage, waktu pengamatan, bursa, dan ID order. Ekspor CSV menggunakan angka desimal asli dan waktu UTC. Untuk lebih dari 50 transaksi, setiap ekspor memuat halaman yang sedang terbuka.

Membuka atau mereset akun USDT tidak mengubah akun USD. Keduanya memiliki arus kas, biaya, histori, posisi, dan kurva ekuitas sendiri. Tidak ada konversi otomatis, asumsi satu USDT sama dengan satu USD, atau jumlah gabungan kedua akun. Posisi terikat ke bursa dan pasangan tempat pembelian dilakukan. Dana tunai tersedia bagi bursa mana pun dalam akun mata uang yang sama.

## Aturan harga dan pemulihan

Sebelum menerima order baru, server memeriksa penyedia, pasangan, pasar spot, dan interval yang didukung. Server mengambil harga sendiri. Harga yang ditampilkan oleh browser tidak dijadikan masukan transaksi.

- Bid dan ask harus positif, berhingga, dan tidak bersilangan. Sumber harus berstatus `LIVE` dengan waktu pengamatan dan pengambilan paling lama 15 detik. Toleransi perbedaan jam ke depan adalah dua detik. [Dokumentasi ticker Kraken](https://docs.kraken.com/exchange/api-reference/spot-websocket-v2/ticker) menjelaskan perbedaan antara bid, ask, dan transaksi terakhir.
- Pembelian memakai ask ditambah slippage. Penjualan memakai bid dikurangi slippage. Satu basis poin setara 0,01%. Nilai awal biaya 10 bps dan slippage 5 bps per transaksi. Keduanya dapat diatur sendiri dari 0 hingga 200 bps. Ini asumsi simulasi, bukan tarif bursa.
- Order pasar dievaluasi saat server menerima permintaan. Order limit beli hanya tereksekusi bila harga setelah slippage kurang dari atau sama dengan batas. Untuk limit jual, harga harus lebih dari atau sama dengan batas. Biaya dibukukan terpisah.
- Limit beli yang menunggu mencadangkan jumlah aset dikali batas harga beserta biaya maksimum sesuai pengaturan order. Limit jual mencadangkan jumlah aset pada bursa asal. Pembatalan melepaskan cadangan. Saldo tunai total masih mencakup dana yang dicadangkan.
- Simulator mengasumsikan seluruh jumlah tersedia pada harga yang memenuhi syarat. Model ini tidak menghitung kedalaman pasar, prioritas antrean, dampak ukuran order, atau pengisian sebagian. Harga yang tersentuh di antara dua pemeriksaan bisa terlewat.

Proses API memeriksa posisi dan limit saat mulai mendengarkan di localhost, kemudian setiap lima detik tanpa menjalankan dua putaran sekaligus. Jika ada gangguan, order tetap tersimpan. Setelah aplikasi atau koneksi pulih, server menunggu harga terkini pada **bursa asal**. Tidak ada pengisian surut berdasarkan harga saat jeda. Pergantian sumber grafik secara otomatis atau manual tidak memindahkan order.

Contohnya, pembelian ETH/USD di Kraken dengan limit 2.000 USD tetap menunggu ketika hanya Bitstamp menawarkan 1.995 USD. Jika ask Kraken kembali pada 2.005 USD, order tetap terbuka. Jika ask Kraken menjadi 1.995 USD dengan slippage 5 bps, harga simulasi 1.995,9975 USD memenuhi limit. Pengambilan biaya 10 bps untuk satu ETH menambah 1,9959975 USD pada debit akun.

## Pembukuan

Aplikasi menggunakan Decimal.js dengan presisi 96 digit signifikan dan menyimpan besaran finansial sebagai teks desimal. API menerima angka positif dengan maksimal 18 digit di belakang koma dan batas 10¹² untuk modal, jumlah aset, dan harga limit. Kirim sebagai string dengan tanda titik untuk menjaga presisi.

| Nilai | Cara menghitung |
|---|---|
| Biaya | Jumlah aset × harga setelah slippage × biaya dalam bps ÷ 10.000. |
| Debit pembelian | Nilai transaksi ditambah biaya. Nilai ini menambah biaya perolehan posisi. |
| Biaya rata-rata | Sisa biaya perolehan dibagi sisa aset. Penjualan sebagian mengurangi biaya perolehan secara proporsional. |
| Laba rugi terealisasi | Hasil penjualan setelah biaya dikurangi biaya perolehan aset yang dijual. |
| Nilai posisi | Sisa aset dikali bid terkini dari bursa asal sebelum biaya penjualan. |
| Laba rugi berjalan | Nilai posisi dikurangi sisa biaya perolehan. |
| Ekuitas | Tunai total, termasuk cadangan, ditambah nilai seluruh posisi dalam akun. |
| Imbal hasil | Selisih ekuitas dan modal awal, dibagi modal awal, kemudian dikalikan 100%. |

Jika salah satu bid tidak layak, nilai posisi tersebut, total ekuitas, dan imbal hasil ditampilkan sebagai tanda pisah. Nilai terakhir tidak dipakai untuk mengisi bagian yang hilang. Riwayat menyimpan saldo awal, ekuitas terukur saat transaksi, dan sampel berkala paling banyak satu per lima menit bila semua harga tersedia. Grafik menampilkan hingga 720 sampel terbaru menurut urutan pencatatan. Jarak horizontal menunjukkan urutan sampel, bukan durasi tanpa jeda.

Batas seluruhnya 100 order limit tertunda per akun. SQLite mengunci perubahan akun di dalam transaksi `BEGIN IMMEDIATE`. Saldo dan cadangan diperiksa ulang setelah harga diterima. ID permintaan yang sama dengan isi identik mengembalikan hasil terdahulu. Permintaan dengan ID sama dan isi berbeda ditolak. Satu order hanya punya satu catatan eksekusi. Gunakan ID akun aktif untuk mencegah permintaan tertunda melewati reset.

**Reset account** meminta konfirmasi, menghapus data akun terpilih, lalu mengembalikan modal awalnya dengan ID akun baru. Salinan laporan yang disimpan terpisah tetap memuat angka pada saat laporan dibuat.

## API lokal

| Metode dan rute | Hasil atau masukan |
|---|---|
| `GET /api/paper/portfolio?quote=USD` | Saldo, posisi, order tertunda, 50 transaksi terakhir, dan riwayat ekuitas. Akun USDT yang belum dibuat mengembalikan `account: null`. |
| `GET /api/paper/orders?quote=USDT&limit=100&offset=0` | Order dari semua status, terbaru lebih dahulu. |
| `GET /api/paper/history?quote=USD&limit=100&offset=0` | Rincian transaksi. Nilai `limit` untuk kedua daftar adalah 1–500. |
| `POST /api/paper/accounts` | `{"quote":"USDT","capital":"5000"}` membuat akun satu kali. |
| `POST /api/paper/orders` | Objek order yang berisi ID permintaan, instrumen, jenis, arah, jumlah, biaya, dan slippage. |
| `POST /api/paper/orders/:id/cancel` | Kirim `{}` untuk membatalkan limit yang terbuka. |
| `POST /api/paper/reset` | Kirim `quote`, `accountId` aktif, dan `confirm` bernilai `true` hanya setelah pengguna mengonfirmasi. |

Contoh struktur permintaan untuk limit virtual. Ganti ID akun dengan ID yang dibaca dari portofolio dan gunakan ID permintaan baru untuk setiap order baru.

```json
{
  "clientId": "example-order-001",
  "accountId": "example-account-id",
  "selection": {"base":"ETH","quote":"USD","type":"spot","provider":"kraken","interval":"15m"},
  "side": "buy",
  "kind": "limit",
  "quantity": "1",
  "limitPrice": "2000",
  "feeBps": 10,
  "slippageBps": 5
}
```

Jalankan `npm test -- apps/api/src/paper` untuk menguji isolasi akun, angka desimal, order bersamaan, cadangan, pembatalan, harga kedaluwarsa, pemulihan, kegagalan transaksi SQLite, dan API dengan data uji terkendali. Hasil Simulator dapat berbeda dari Lab karena Lab menguji aturan pada candle historis, sedangkan Simulator memakai bid dan ask yang tersedia pada saat pemeriksaan.
