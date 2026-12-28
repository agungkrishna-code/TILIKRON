# Indikator dan pengukuran pasar

Implementasi bersama berada di [indicators.ts](../packages/shared/indicators.ts). Semua kalkulasi memakai data asli sebelum peringkasan dan mengecualikan candle yang masih terbuka. Harga terakhir di header dapat berubah saat indikator masih merujuk penutupan sebelumnya. Hasil awal yang kekurangan data ditampilkan sebagai tanda pisah atau N/A.

| Indikator | Definisi | Kebutuhan minimum |
| --- | --- | --- |
| SMA | Rata-rata aritmetika n penutupan, termasuk candle saat ini | n |
| EMA | Nilai awal SMA n, lalu EMA sebelumnya ditambah 2/(n+1) kali selisih penutupan dengan EMA sebelumnya | n |
| RSI | Rata-rata kenaikan dan penurunan dengan pemulusan Wilder 1/n. 100 × kenaikan dibagi jumlah keduanya. Jika keduanya nol, hasil 50. | n+1 |
| MACD | EMA n dikurangi EMA n+14. Garis sinyal memakai EMA 9 dari nilai MACD yang sudah tersedia. Garis ketiga adalah selisihnya. | n+14 untuk garis utama, n+22 untuk sinyal |
| Bollinger Bands | SMA n ditambah dan dikurangi dua simpangan baku populasi penutupan | n |
| ATR | Rentang antara maksimum high dan close sebelumnya serta minimum low dan close sebelumnya. Candle pertama memakai high dikurangi low. Rata-rata menggunakan Wilder 1/n. | n |
| VWAP | Harga tipikal (high + low + close)/3 dibobot volume dasar selama n candle bergulir. Tidak ada reset tengah malam. | n dan volume positif |
| Volume MA | Rerata volume dasar selama n candle | n |
| Historical volatility | Simpangan baku sampel dari n log-return, dikali akar jumlah interval per tahun dan 100. Tahun 365 hari, 365/7 minggu, atau 12 bulan. | n+1 |
| Relative volume | Volume candle terakhir dibagi rerata n volume sebelumnya, tanpa memasukkan volume saat ini ke penyebut | n+1 dan penyebut positif |

Ringkasan memakai SMA 20, EMA 50, RSI 14, MACD 12/26/9, ATR 14, VWAP 20, volatilitas 30 dan volume relatif 20. Jarak terhadap puncak dan dasar mengukur perubahan persentase dari high tertinggi dan low terendah selama 30 candle. Parameter overlay pengguna tidak mengubah definisi ringkasan.

**Regime** mengenali tren naik saat penutupan > SMA 20 > EMA 50 dan tren turun untuk urutan terbalik. Kombinasi lain diklasifikasikan mendatar. Ambang volatilitas 30% dan 80% adalah pilihan deskriptif aplikasi. Gunakan label kualitas untuk memeriksa celah. Indikator pada grafik menghitung urutan observasi tersedia tanpa membuat candle sintetis.

**Correlation** menghitung Pearson untuk pasangan return sederhana harian pada tanggal UTC yang sama, menggunakan hari terakhir yang tersedia untuk seluruh pilihan. Jika salah satu seri kehilangan hari sebelumnya, tanggal itu dilewati. Minimum 10 pasangan. Varians nol atau data kurang menghasilkan nilai kosong. Lihat jumlah sampel melalui sorotan atau fokus keyboard pada sel.

**Heatmap** membandingkan persentase perubahan dalam mata uang kuotasi masing-masing. Performa relatif adalah selisih poin persentase terhadap BTC pada sumber yang dipilih. Perbandingan grafik memakai skala harga kiri untuk instrumen kedua dan hanya titik waktu yang cocok. Tidak dilakukan konversi USD dan USDT.

[Pengujian numerik](../tests/unit/indicators.test.ts) menggunakan deret deterministik dan memeriksa periode awal, harga tetap, volume nol, pemulusan serta pengecualian candle aktif. [Pengujian batas waktu](../tests/unit/rollover.test.ts) memeriksa pergantian interval dan Februari tahun kabisat.
