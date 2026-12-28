export type Entry = {
  id: string
  name: string
  provider: string
  category: string
  url: string
  field: string
  docs: string
  description: string
  guide: string
  checked: string
}
export const languages = ['JavaScript', 'Python', 'cURL', 'PowerShell'] as const
export type Language = (typeof languages)[number]
export function example(item: Entry, language: Language) {
  const url = JSON.stringify(item.url)
  switch (language) {
    case 'JavaScript':
      return [
        'const response = await fetch(' + url + ')',
        'if (!response.ok) throw Error(String(response.status))',
        'const data = await response.json()',
        'console.log(data)',
      ].join('\n')
    case 'Python':
      return [
        'import json',
        'from urllib.request import urlopen',
        '',
        'url = ' + url,
        'with urlopen(url, timeout=20) as response:',
        '    data = json.load(response)',
        'print(json.dumps(data, indent=2))',
      ].join('\n')
    case 'cURL':
      return "curl --fail --silent --show-error --max-time 20 '" + item.url.replaceAll("'", "'\\''") + "'"
    case 'PowerShell':
      return [
        "$uri = '" + item.url.replaceAll("'", "''") + "'",
        '$result = Invoke-RestMethod -Uri $uri -TimeoutSec 20',
        '$result | ConvertTo-Json -Depth 50',
      ].join('\n')
  }
}
const categories: Record<string, string> = {
  Spot: 'Spot',
  Futures: 'Berjangka',
  DeFi: 'DeFi',
  Insights: 'Wawasan',
  'On-chain': 'On-chain',
}
export function category(name: string, id: boolean) {
  return id ? (categories[name] ?? name) : name
}
const translations: Record<string, [string, string, string]> = {
  'btc-candles': [
    'Candle BTC / USD',
    'Harga dan volume per jam.',
    'Terbaru di awal. Urutan kolom adalah detik Unix, terendah, tertinggi, buka, tutup dan volume. Candle terakhir dapat berubah.',
  ],
  funding: [
    'Pendanaan perpetual',
    'Estimasi tingkat pendanaan dan waktu penyelesaian BTC-USDT-SWAP.',
    'Kalikan tingkat dengan 100 untuk persentase. Baca fundingTime dalam milidetik. Periksa interval per kontrak.',
  ],
  depth: [
    'Buku order BTC / USD',
    'Sepuluh tingkat antrean beli dan jual Kraken spot.',
    'Tiap baris memuat harga, jumlah dan waktu Unix. Bandingkan harga jual dan beli terbaik.',
  ],
  perpetual: [
    'Ringkasan perpetual BTC',
    'Open interest, tingkat pendanaan, harga mark dan transaksi terakhir BTC-PERPETUAL.',
    'Pertahankan satuan kontrak open interest. Satuan pendanaan dan perubahan harga berbeda.',
  ],
  chains: [
    'TVL tiap jaringan',
    'Nilai aset terkunci pada jaringan yang dipantau.',
    'Cocokkan nama jaringan. Urutkan angka USD dan abaikan nilai kosong.',
  ],
  sentiment: [
    'Indeks Fear & Greed',
    'Indeks sentimen Bitcoin dari Alternative.me selama tujuh hari.',
    'Ubah nilai menjadi angka. Data terbaru di awal. Cantumkan Alternative.me di dekat indeks.',
  ],
  'binance-ticker': [
    'Perubahan harga 24 jam',
    'Statistik dan jumlah transaksi BTC/USDT dalam 24 jam terakhir.',
    'priceChangePercent sudah berupa persentase. Waktu awal dan akhir dalam milidetik.',
  ],
  fees: [
    'Estimasi biaya Bitcoin',
    'Perkiraan biaya berdasarkan target kecepatan.',
    'Kalikan tarif sat/vB dengan ukuran virtual transaksi dalam vB.',
  ],
  global: [
    'Pasar kripto global',
    'Kapitalisasi pasar, volume, dan dominasi Bitcoin.',
    'Pisahkan kapitalisasi dan volume 24 jam. Cantumkan CoinPaprika.',
  ],
  ticker: [
    'Harga BTC / USD',
    'Transaksi terakhir serta harga jual dan beli terbaik di Coinbase Exchange.',
    'Baca teks harga sebagai desimal. Field time adalah waktu transaksi terakhir.',
  ],
  volatility: [
    'Volatilitas historis BTC',
    'Riwayat volatilitas Bitcoin.',
    'Kolom berisi waktu dalam milidetik dan volatilitas. Urutkan waktu sebelum menghitung perubahan.',
  ],
  solana: [
    'Riwayat TVL Solana',
    'Riwayat nilai aset terkunci di Solana.',
    'Baca date dalam detik Unix. Urutkan tanggal sebelum membandingkan perubahan USD mingguan.',
  ],
  'eur-usd': [
    'Kurs referensi EUR / USD',
    '30 observasi harian terakhir untuk USD per euro.',
    'Gunakan dimensi waktu pada structure untuk membaca kunci observasi. Sumber kurs adalah ECB.',
  ],
  'kraken-ticker': [
    'Kuotasi BTC / USD',
    'Transaksi terakhir, bid, ask dan volume Kraken.',
    'Gunakan a[0] untuk ask dan b[0] untuk bid. Kraken menggunakan kode XBT.',
  ],
  'best-bid-ask': [
    'Bid dan ask terbaik',
    'Tingkat pertama buku BTC-USD Coinbase beserta jumlah.',
    'Tiap sisi berisi harga, jumlah dan banyaknya order. Ubah harga ke angka sebelum mengurangkan.',
  ],
  interest: [
    'Open interest BTC',
    'Open interest terbaru swap perpetual BTC-USDT.',
    'oi menghitung kontrak. Pisahkan oiCcy dan oiUsd.',
  ],
  'bitstamp-candles': [
    '48 candle per jam',
    'Dua hari candle BTC/USD per jam dari Bitstamp.',
    'Waktu dalam detik Unix. Urutkan sebelum memilih jam terakhir yang sudah selesai.',
  ],
  'fee-targets': [
    'Biaya per target blok',
    'Estimasi biaya untuk target konfirmasi.',
    'Kunci adalah target blok. Nilai dalam sat/vB. Beberapa target dapat kosong.',
  ],
  stats: [
    'Statistik harian BTC / USD',
    'Harga buka, tertinggi, terendah, terakhir, dan volume di Coinbase.',
    'Ubah teks menjadi angka desimal. Gunakan open sebagai dasar perubahan harga.',
  ],
  trades: [
    'Transaksi BTC / USD',
    'Sepuluh transaksi terakhir BTC-USD.',
    'Hapus duplikat berdasarkan trade_id. Coinbase melaporkan sisi pembuat order.',
  ],
  'kraken-candles': [
    'OHLC dan VWAP per jam',
    'Candle per jam dengan harga tertimbang volume dan jumlah transaksi.',
    'Waktu awal dalam detik Unix. Abaikan bar terakhir yang belum selesai saat menguji strategi.',
  ],
  'kraken-trades': [
    'Transaksi spot terbaru',
    'Eksekusi BTC/USD terkini di Kraken.',
    'Tiga kolom awal berisi harga, volume dan waktu. Kursor last disimpan terpisah.',
  ],
  spreads: [
    'Riwayat bid dan ask',
    'Perubahan bid dan ask BTC/USD terkini.',
    'Kolom awal berupa waktu Unix, bid dan ask. Spread sama dengan ask dikurangi bid.',
  ],
  pair: [
    'Metadata pasangan BTC',
    'Presisi, batas jumlah dan status perdagangan.',
    'Bedakan tick_size dengan ukuran order minimum.',
  ],
  'okx-candles': [
    'Candle BTC / USDT',
    '48 candle per jam dari OKX spot.',
    'Kolom awal memuat milidetik, buka, tertinggi, terendah dan tutup. Periksa penanda konfirmasi.',
  ],
  'okx-depth': [
    'Lima tingkat buku order',
    'Lima tingkat bid dan ask BTC-USDT.',
    'Dua kolom pertama berisi harga dan jumlah. Waktu dalam milidetik.',
  ],
  'okx-trades': [
    'Transaksi BTC / USDT',
    'Sepuluh eksekusi BTC-USDT spot terkini.',
    'Baca px dan sz sebagai desimal dan ts dalam milidetik.',
  ],
  mark: [
    'Harga mark perpetual BTC',
    'Harga mark kontrak swap BTC-USDT.',
    'Harga mark bisa berbeda dari transaksi terakhir. Waktu dalam milidetik.',
  ],
  'okx-ticker': [
    'Kuotasi BTC / USDT',
    'Harga terakhir, penawaran terbaik dan rentang 24 jam.',
    'Bandingkan last dengan open24h. Rentang 24 jam bergerak.',
  ],
  index: [
    'Harga indeks Bitcoin',
    'Indeks BTC/USD dari Deribit.',
    'Gunakan index_price sebagai acuan. Pisahkan estimasi penyerahan.',
  ],
  'perp-depth': [
    'Buku order perpetual',
    'Lima tingkat order BTC-PERPETUAL.',
    'Setiap baris berisi harga dan jumlah. Pisahkan satuan kontrak dan spot.',
  ],
  'perp-trades': [
    'Transaksi perpetual',
    'Sepuluh transaksi BTC-PERPETUAL beserta ID.',
    'Waktu dalam milidetik. Deduplicasi berdasarkan trade_id.',
  ],
  contracts: [
    'Kontrak berjangka BTC',
    'Spesifikasi kontrak Bitcoin berjangka dan perpetual.',
    'Filter berdasarkan is_active. Pisahkan perpetual sebelum mengurutkan tanggal jatuh tempo.',
  ],
  minute: [
    'Transaksi semenit terakhir',
    'Transaksi BTC/USD dalam satu menit terakhir.',
    'Waktu dalam detik Unix. Hasil bisa kosong bila pasar sepi.',
  ],
  'binance-candles': [
    'Candle per jam BTC / USDT',
    '48 candle Binance dengan volume dan jumlah transaksi.',
    'Baris diawali waktu buka dalam milidetik, harga buka, tertinggi, terendah dan tutup.',
  ],
  'binance-depth': [
    'Kedalaman BTC / USDT',
    'Lima tingkat bid dan ask di Binance spot.',
    'Setiap pasangan berisi teks harga dan jumlah. Simpan lastUpdateId saat mengambil snapshot.',
  ],
  'binance-trades': [
    'Sepuluh transaksi terakhir',
    'Eksekusi BTC/USDT dengan penanda pembuat order.',
    'Gunakan id untuk menghapus duplikat. Waktu dalam milidetik.',
  ],
  height: [
    'Tinggi blok Bitcoin',
    'Tinggi terkini ujung rantai Bitcoin.',
    'Respons berupa bilangan bulat. Reorganisasi rantai bisa mengubah nilai ini.',
  ],
  hashrate: [
    'Hashrate Bitcoin',
    'Satu bulan observasi hashrate jaringan.',
    'Bagi hash per detik dengan 1e18 untuk EH/s. Simpan waktu asli.',
  ],
  difficulty: [
    'Penyesuaian kesulitan',
    'Estimasi target kesulitan dan jumlah blok tersisa.',
    'Perkiraan berubah saat blok masuk. Baca estimatedRetargetDate dalam milidetik.',
  ],
  ethereum: [
    'Riwayat TVL Ethereum',
    'Riwayat aset terkunci di Ethereum.',
    'Baca date dalam detik Unix dan tvl dalam USD. Selaraskan tanggal sebelum perbandingan.',
  ],
  bitcoin: [
    'Kapitalisasi pasar Bitcoin',
    'Harga, pasokan beredar dan kapitalisasi Bitcoin.',
    'Simpan waktu pembaruan sumber untuk setiap angka. Cantumkan CoinPaprika.',
  ],
}
export function localize(entry: Entry, id: boolean) {
  const translated = id ? translations[entry.id] : undefined
  if (!translated) return entry
  const [name, description, guide] = translated
  return { ...entry, name, description, guide }
}
