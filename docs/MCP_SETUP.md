# Tilikron MCP

Tilikron menyediakan 14 alat riset lokal melalui stdio. Klien memulai proses Node dan berbicara JSON-RPC melalui stdin dan stdout. Server web tidak perlu berjalan. Alat ini tidak membuka port, mengirim order, memulai model AI, atau membaca catatan pribadi. Hasil yang diberikan ke klien MCP dapat diteruskan ke model oleh klien tersebut.

## Persiapan di Windows

Jalankan `npm install` dari root proyek. Uji proses dengan `npm run --silent mcp`. Proses akan menunggu pesan klien. Tekan Ctrl+C untuk berhenti. Opsi `--silent` menjaga stdout tetap berisi pesan protokol.

Verifikasi otomatis tanpa koneksi luar memakai `npm test -- apps/api/src/mcp`. Pengujian menjalankan klien SDK dan proses server terpisah, termasuk peluncuran dari direktori lain, pembacaan arsip serta isolasi akun. Pengujian ini tidak mengubah konfigurasi Codex.

## Codex CLI

Perintah berikut adalah contoh pendaftaran sukarela. Jalankan dari folder TILIKRON hanya jika ingin menambahkan server pada konfigurasi Codex Anda.

```powershell
$root = (Get-Location).Path
codex mcp add tilikron -- node "$root/node_modules/tsx/dist/cli.mjs" --tsconfig "$root/tsconfig.json" "$root/apps/api/src/mcp.ts"
codex mcp list
```

Alternatif untuk konfigurasi khusus proyek tepercaya adalah berkas `.codex/config.toml`. Ganti `C:/projects/TILIKRON` dengan lokasi proyek Anda. Gunakan satu metode pendaftaran saja.

```toml
[mcp_servers.tilikron]
command = "node"
cwd = "C:/projects/TILIKRON"
args = ["--import", "tsx", "apps/api/src/mcp.ts"]
startup_timeout_sec = 15
tool_timeout_sec = 45

[mcp_servers.tilikron.env]
TILIKRON_MCP_PORTFOLIO = "0"
TILIKRON_MCP_ALLOWED_SOURCES = ""
```

[Dokumentasi resmi MCP untuk Codex](https://developers.openai.com/codex/mcp/) menjelaskan pendaftaran melalui CLI, pengaturan aplikasi desktop, dan konfigurasi tingkat proyek. Konfigurasi tingkat proyek hanya dibaca jika proyek sudah dipercaya. ChatGPT web tidak menggunakan berkas lokal ini.

## Aplikasi desktop dan klien MCP lain

Di aplikasi desktop yang menyediakan **Settings → MCP servers**, tambahkan server STDIO bernama `tilikron`. Pilih program `node` dan masukkan empat argumen berikut satu per satu. Ganti `C:/projects/TILIKRON` dengan lokasi proyek Anda. Jika klien tidak mengenali Node di PATH, gunakan lokasi `node.exe` yang ditampilkan oleh `(Get-Command node).Source` di PowerShell.

```text
C:/projects/TILIKRON/node_modules/tsx/dist/cli.mjs
--tsconfig
C:/projects/TILIKRON/tsconfig.json
C:/projects/TILIKRON/apps/api/src/mcp.ts
```

Contoh JSON untuk klien yang mengenal format `mcpServers` sebagai berikut.

```json
{
  "mcpServers": {
    "tilikron": {
      "command": "node",
      "args": [
        "C:/projects/TILIKRON/node_modules/tsx/dist/cli.mjs",
        "--tsconfig",
        "C:/projects/TILIKRON/tsconfig.json",
        "C:/projects/TILIKRON/apps/api/src/mcp.ts"
      ],
      "env": {
        "TILIKRON_MCP_PORTFOLIO": "0",
        "TILIKRON_MCP_ALLOWED_SOURCES": ""
      }
    }
  }
}
```

## Izin data

Pengaturan berikut dibaca dari lingkungan proses MCP saat dimulai. Aplikasi tidak mengambil izin dari prompt, argumen alat, preferensi antarmuka, maupun `.env` layanan web. Aktifkan hanya data yang memang boleh Anda kirim ke klien dan model tersebut. Mulai ulang koneksi setelah mengubah izin.

| Variabel | Perilaku |
| --- | --- |
| `TILIKRON_MCP_ALLOWED_SOURCES` | Kosong secara bawaan. Tambahkan nama penyedia yang telah Anda peroleh izinnya, dipisahkan koma dan tanpa wildcard. ID diambil dari `provider` dalam `market_list`. Data arsip dan hasil turunannya mengikuti izin bursa asal. |
| `TILIKRON_MCP_PORTFOLIO` | Nilai `1` membuka ringkasan akun virtual yang diminta. Informasi valuasi yang membutuhkan penyedia tanpa izin tetap disembunyikan. Daftar order dan transaksi, ID akun serta catatan pribadi tidak dikirim. |
| `TILIKRON_DB` | Jalur SQLite yang sama dengan aplikasi jika Anda memakai lokasi khusus. Jika akun belum dibuat, buka Simulator dahulu. |
| `TILIKRON_OFFLINE` | Nilai `1` mematikan akses jaringan. Alat yang memerlukan data baru dapat mengembalikan kesalahan atau data arsip berlabel. |

[Ketentuan Coinbase bagian 3](https://www.coinbase.com/legal/market_data) membatasi penggunaan untuk AI dan distribusi data. Jangan aktifkan sumber ini tanpa izin yang berlaku. Mengubah variabel lingkungan tidak memberikan hak penggunaan baru. Lisensi MIT OpenTape berlaku untuk kode.

Untuk riset pribadi nonkomersial, sumber bawaan mencakup [CoinPaprika](https://coinpaprika.com/api/agents) dan [Alternative.me](https://alternative.me/crypto/fear-and-greed-index/). Hormati [ketentuan API CoinPaprika](https://coinpaprika.com/terms-api). Cantumkan **Powered by CoinPaprika** dengan tautan ke https://coinpaprika.com/ serta atribusi Alternative.me di dekat setiap pembacaan indeks. Angka agregat tidak menggantikan kuotasi bursa.

## Kontrak alat

Alat mengembalikan `structuredContent` dengan `source`, `timestamp` dalam detik UTC, dan `status`. Waktu pengamatan dan pengambilan ada di `meta` bila tersedia. Kesalahan ditandai `isError`. Klien lama tetap mendapat representasi teks, termasuk daftar endpoint berbentuk array dan prompt simulasi berbentuk teks. Baca [kontrak MCP untuk alat](https://modelcontextprotocol.io/specification/latest/server/tools) untuk format protokol.

| Alat | Contoh argumen | Hasil |
| --- | --- | --- |
| `market_list` | `{"query":"ticker"}` | Pencarian di katalog OpenTape, termasuk penanda `permitted` di keluaran terstruktur |
| `market_get` | `{"id":"global"}` | GET publik ber-ID tetap. Array panjang disingkat menjadi 16 unsur awal dan akhir. `omitted` dan `redactions` mencatat pemotongan dan penyaringan teks |
| `market_outlook` | `{"symbol":"BNB","horizon":7,"band":80}` | Rekonstruksi harga dan statistik proyeksi dari arsip harian tetap |
| `bot_backtest` | `{"id":"pulse","symbol":"XRP","days":1095,"exitMode":"scale"}` | Hasil historis strategi tunggal |
| `bot_prompt` | `{"id":"channel","days":365}` | Prompt untuk simulasi luring tanpa perintah eksekusi nyata |
| `get_market_snapshot` | `{"symbol":"ETH","quote":"USD","provider":"kraken"}` | Kuotasi spot sesuai pasangan |
| `get_market_candles` | `{"symbol":"BNB","interval":"1D","archive":true,"limit":24}` | 1–200 candle lengkap terbaru, berurut naik |
| `get_technical_indicators` | `{"symbol":"BNB","archive":true}` | Sepuluh indikator dihitung dari semua candle lengkap yang diterima sebelum respons diringkas |
| `compare_assets` | `{"symbols":["BNB","ADA"],"days":90}` | Korelasi Pearson dari imbal hasil yang diselaraskan per tanggal |
| `get_market_sentiment` | `{"limit":7}` | Indeks harian Bitcoin dari Alternative.me |
| `get_forecast_validation` | `{"symbol":"BNB","horizon":30,"band":50}` | MAE, pembanding harga tetap, jumlah pengujian dan cakupan historis |
| `compare_strategies` | `{"symbol":"BNB","ids":["channel","orbit"],"days":365}` | Perbandingan maksimal enam strategi dalam kondisi sama |
| `get_paper_portfolio` | `{"quote":"USD"}` | Ringkasan satu akun simulasi dengan izin |
| `generate_research_summary` | `{}` | Ringkasan deterministik pasar global dari CoinPaprika. `symbol` memilih ringkasan arsip instrumen yang diizinkan secara terpisah |

Banyak contoh mengacu pada sumber yang memerlukan izin terpisah. Tanpa izin, alat mengembalikan kesalahan eksplisit tanpa mencari sumber alternatif. Pasangan `provider` dan `quote` harus disertakan bersama atau keduanya dihilangkan agar sumber asli OpenTape dipakai. `type` hanya menerima `spot`. Mode `archive` hanya tersedia pada pasangan asli dan interval 1D, 1W, atau 1M. Horizon proyeksi tersedia untuk 1, 7, 30, 90 dan 365 hari. Hasil MCP memakai arsip tetap untuk reproduksibilitas. Penyegaran lokal di Research dapat menghasilkan tanggal rilis berbeda.
