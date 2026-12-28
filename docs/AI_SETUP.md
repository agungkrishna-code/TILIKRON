# Tilikron Intelligence

Buka **Terminal → Intelligence** untuk melihat **Automated Summary**. Ringkasan ini dibuat oleh fungsi lokal dari data yang tersedia. Tanpa layanan AI, kolom pertanyaan memilih topik ringkasan berdasarkan kata kunci. Menu **Research actions** menyediakan sepuluh tindakan, termasuk analisis grafik, perbandingan BTC dan ETH, volatilitas, risiko, dan tinjauan hasil Lab.

Pilih ikon perluas untuk membaca percakapan lengkap. Tombol di bawah jawaban dapat menyalin teks, menyimpan catatan atau laporan, mengunduh Markdown, dan mengulang pertanyaan pada data terbaru. Riwayat percakapan terpisah menurut aset, mata uang, bursa, jenis pasar, dan interval. Penghapusan meminta konfirmasi. Catatan atau laporan tersimpan memiliki salinannya sendiri.

## Menyiapkan penyedia

1. Pilih penyedia yang ingin dipakai. Jika memerlukan kunci, simpan sendiri di variabel lingkungan proses API atau di `.env` pada direktori utama proyek. Jangan menempelkan kredensial ke tangkapan layar, pertanyaan, kolom model, URL, atau berkas yang dikomit.
2. Mulai ulang server Tilikron setelah mengubah variabel lingkungan. Untuk Ollama atau LM Studio, jalankan server lokal yang Anda pilih sendiri. Tilikron tidak memasang layanan tersebut, memulai proses model, atau mengunduh bobot model.
3. Buka **Settings → AI**, pilih penyedia, lalu gunakan **Test connection**. Pemeriksaan hanya meminta daftar model dari `GET /models` pada alamat yang terdaftar. Keberhasilan membaca daftar tidak memastikan izin generasi, kuota, ketersediaan model, atau dukungan alat.
4. Pilih atau masukkan ID model yang tersedia untuk akun atau server Anda. Aktifkan **Enable this model for new messages** lalu tekan **Save configuration**. Tilikron menyimpan nama penyedia, alamat dasar, ID model, dan pilihan aktif di SQLite. Aplikasi tidak menyimpan kunci di SQLite atau di browser.
5. Tinjau nama model dan daftar sumber di panel Intelligence sebelum mengirim. Hapus centang model untuk memakai ringkasan lokal saja. Layanan eksternal dapat mengenakan biaya sesuai paket Anda. Pilihan **Stop generation** membatalkan permintaan aktif. Pemakaian token yang sudah terjadi mungkin tetap dikenai biaya.

| Penyedia | Alamat dasar awal | Konfigurasi server |
|---|---|---|
| [OpenAI](https://developers.openai.com/api/reference/resources/chat/subresources/completions/methods/create) | `https://api.openai.com/v1` | `OPENAI_API_KEY`. Pilih model yang mendukung Chat Completions. |
| [OpenRouter](https://openrouter.ai/docs/api/api-reference/chat/create-a-chat-completion) | `https://openrouter.ai/api/v1` | `OPENROUTER_API_KEY`. Gunakan ID model dari [katalog penyedia](https://openrouter.ai/docs/api_reference/models). |
| [Ollama](https://docs.ollama.com/api/openai-compatibility) | `http://127.0.0.1:11434/v1` | Opsional `TILIKRON_OLLAMA_BASE_URL` dan `TILIKRON_OLLAMA_API_KEY`. Hanya alamat loopback. |
| [LM Studio](https://lmstudio.ai/docs/developer/openai-compat) | `http://127.0.0.1:1234/v1` | Opsional `TILIKRON_LMSTUDIO_BASE_URL` dan `TILIKRON_LMSTUDIO_API_KEY`. Hanya alamat loopback. |
| Penyedia kompatibel dengan OpenAI | Ditentukan pengguna | `TILIKRON_AI_BASE_URL` harus memuat URL dasar API beserta jalur versi. `TILIKRON_AI_API_KEY` opsional. Alamat nonlokal wajib memakai HTTPS. |

Alamat khusus hanya berasal dari konfigurasi proses. Jangan memasukkan nama pengguna, kata sandi, parameter kueri, atau fragmen ke URL. Aplikasi menolak pengalihan HTTP. Setiap kunci terkait dengan satu penyedia. Pastikan alamat yang dikonfigurasi memang milik penerima kunci tersebut.

Variabel `TILIKRON_AI_PROVIDER` dapat berisi `openai`, `openrouter`, `ollama`, `lmstudio`, atau `compatible`. Variabel `TILIKRON_AI_MODEL` menentukan ID model awal. Pilihan dalam SQLite didahulukan sesudah Anda menyimpan pengaturan. Penyedia tetap nonaktif sampai diaktifkan melalui antarmuka.

Contoh konfigurasi lokal tanpa kredensial. Jika tidak ada layanan lokal, biarkan model nonaktif.

```dotenv
TILIKRON_AI_PROVIDER=ollama
TILIKRON_OLLAMA_BASE_URL=http://127.0.0.1:11434/v1
TILIKRON_AI_MARKET_SOURCES=coinpaprika
```

## Data yang dipakai

**Ringkasan lokal.** Server mengambil harga dari pasangan dan bursa terpilih, memeriksa identitas sumber, lalu menghitung indikator dari candle yang telah selesai. Rentang grafik dibaca saat pengguna meminta analisis. Perhitungan indikator dapat memakai riwayat sebelum sisi kiri grafik sebagai pemanasan. Server memeriksa maksimal empat halaman tambahan untuk rentang lama dan memberi peringatan jika data belum lengkap.

**Data pendukung.** Ringkasan pasar dapat menyertakan indeks Fear & Greed Bitcoin dari Alternative.me, funding dan open interest perpetual USDT, serta data pasar agregat. Analisis satu aset dapat menyertakan proyeksi dan pengujian terbaru yang pernah disimpan untuk aset tersebut. Nama bursa, mata uang, dan durasinya tetap tercantum. Jika belum ada data tersebut, buka proyeksi di Research atau simpan hasil pengujian di Lab.

**Model yang diaktifkan.** Server mengirim pertanyaan, instrumen terpilih, topik, rentang waktu jika tersedia, serta hanya kelompok data yang mendapat izin. Data numerik dihitung oleh backend. Model diminta menulis interpretasi kualitatif, alternatif, dan keterbatasan. Bagian numerik serta sumber di bawah interpretasi ditambahkan dari ringkasan lokal. Teks model dapat keliru. Jika permintaan gagal atau hasilnya tidak dapat dipakai, panel menampilkan peringatan dan **Automated Summary**.

**Sumber yang diizinkan.** `TILIKRON_AI_MARKET_SOURCES` berisi daftar ID penyedia yang dipisahkan dengan koma. Nilai awal `coinpaprika` menyediakan angka agregat dalam USD untuk konteks pribadi. Harga agregat tidak digunakan untuk mengisi order Simulator atau menggantikan harga grafik bursa. Kosongkan nilai variabel untuk menutup akses model terhadap data penyedia. Daftar ID yang dikenali mencakup `coinpaprika`, `coinbase`, `kraken`, `bitstamp`, `binance`, `okx`, `kucoin`, `alternative.me`, dan `coingecko`.

Aktifkan sumber tambahan hanya jika Anda mempunyai izin untuk penggunaan tersebut. [Ketentuan Coinbase bagian 3](https://www.coinbase.com/legal/market_data) membatasi penyebaran dan penggunaan terkait AI tanpa persetujuan tertulis. Batas ini tetap relevan untuk model lokal. [CoinPaprika untuk agen AI](https://coinpaprika.com/api/agents) mendukung pemakaian pribadi tanpa kunci dengan [atribusi dan batas penggunaan API](https://coinpaprika.com/terms-api). Data agregat memakai kredit **Powered by CoinPaprika**. Konfigurasi tidak memberikan hak distribusi baru.

**Data pribadi.** Izin portofolio virtual hanya berlaku untuk satu pesan dan satu mata uang. Ringkasan berisi dana tersedia, laba rugi, nilai akun jika diizinkan, jumlah posisi, serta jumlah order tertunda. Nilai ekuitas dan laba rugi berjalan disembunyikan dari model jika ada bursa posisi yang belum diizinkan. Model tidak menerima rincian order, ID akun, atau catatan riset. Opsi pertanyaan sebelumnya mengizinkan tiga pertanyaan terakhir dari percakapan itu untuk satu permintaan. Jawaban dan salinan data lama tidak dikirim ulang.

## Batas teknis

- Integrasi menggunakan `POST /chat/completions`, streaming SSE, dan respons JSON biasa bila penyedia mengembalikan format itu. Waktu tunggu model 90 detik. Tilikron meminta OpenAI menonaktifkan penyimpanan respons lewat `store: false`. Tinjau kebijakan privasi penyedia sebelum mengirim informasi pribadi.
- Alat opsional `read_evidence` hanya dapat memilih kelompok fakta yang telah disetujui untuk permintaan yang sama. Satu putaran alat dapat memuat hingga empat panggilan. Model tidak dapat memilih alamat jaringan, memanggil shell, membaca berkas, mengubah data, atau bertransaksi. Untuk Ollama dan LM Studio, fakta dimasukkan bersama permintaan tanpa memerlukan dukungan alat.
- Hasil model diperiksa per baris sebelum ditampilkan. Tilikron menyaring baris yang berisi angka, tautan, atau markup HTML agar angka pasar berasal dari laporan lokal. Filter ini tidak menjamin kebenaran interpretasi lain.
- `TILIKRON_OFFLINE=1` menutup akses ke penyedia model jarak jauh. Server model loopback yang telah dipilih secara eksplisit masih dapat menerima permintaan. Model yang berjalan di layanan lokal mungkin mempunyai kebijakan jaringan sendiri.
- Percakapan tersimpan di SQLite lokal dan ikut dalam ekspor data lokal. Pengaturan akses [MCP](MCP_SETUP.md) terpisah dari konfigurasi asisten ini.

## Memeriksa integrasi

Jalankan `npm test -- apps/api/src/ai`. Pengujian menggunakan respons terkendali untuk memeriksa rentang waktu, pemisahan aset, sumber, ringkasan tanpa kunci, pergantian model, pembatasan alat, pembatalan aliran yang terputus, kesalahan penyedia, dan penyimpanan percakapan. Pengujian ini tidak menghubungi akun AI pengguna.

API lokal menyediakan `GET` dan `POST /api/ai/providers`, `POST /api/ai/test`, `POST /api/ai/summary`, `POST /api/ai/chat`, `GET /api/ai/conversations`, serta `GET` dan `DELETE /api/ai/conversations/:id`. Percakapan dan pesan terbaru dimuat paling banyak 100 per pembacaan. Respons chat menggunakan JSON per baris dengan peristiwa `delta`, `done`, atau `error`. Hanya hasil yang selesai disimpan.
