/** Public reads only. Run manually with npx tsx apps/api/src/market/smoke.ts from the project root. */
import { DatabaseSync } from 'node:sqlite'
import { intervals, type Feed, type Selection } from '@shared'
import { createMarket } from './index'

const db = new DatabaseSync(':memory:')
const market = createMarket(db)
const headers = ['endpoint', 'status', 'retrieved UTC', 'observed UTC', 'elapsed ms', 'details']
console.log(headers.join('\t'))
async function probe(name: string, task: () => Promise<Feed<unknown>>) {
  const start = Date.now()
  try {
    const { meta, data } = await task()
    const at = (t: number) => new Date(t * 1000).toISOString()
    console.log(
      [
        name,
        meta.status,
        at(meta.retrievedAt),
        at(meta.observedAt),
        Date.now() - start,
        meta.reason ?? meta.quality,
        Array.isArray(data) ? data.length + ' rows' : meta.provider,
      ].join('\t'),
    )
  } catch (e) {
    console.log(
      [
        name,
        'UNAVAILABLE',
        new Date().toISOString(),
        '-',
        Date.now() - start,
        e instanceof Error ? e.message : 'unknown',
      ].join('\t'),
    )
  }
}
const btc: Selection = { base: 'BTC', quote: 'USDT', provider: 'binance', type: 'spot', interval: '1D' }
async function stream(s: Selection) {
  return new Promise<Feed<unknown>>((resolve, reject) => {
    const timer = setTimeout(() => {
      stop()
      reject(Error('No fresh WebSocket quote within 10 seconds'))
    }, 10000)
    const stop = market.subscribe(s, (tick) => {
      if (tick.meta.status === 'LIVE' && tick.meta.url.startsWith('wss://')) {
        clearTimeout(timer)
        stop()
        resolve(tick)
      }
    })
  })
}
try {
  const q = market.instruments.filter((s) => s.base === 'BTC')
  await Promise.all([
    ...q.map((r) => probe(r.provider + ' BTC ticker', () => market.ticker({ ...r, interval: '1D' }))),
    ...q
      .filter((s) => s.ws)
      .map((r) => probe(r.provider + ' BTC stream', () => stream({ ...r, interval: '1D' }))),
    probe('global', () => market.global()),
    probe('CoinPaprika ETH', () => market.coinpaprika('ETH')),
    market.breadth().then(
      (rows) =>
        console.log(
          'Binance USDT batch',
          rows.length,
          'symbols',
          rows.filter((x) => x.meta.status === 'LIVE').length,
          'fresh',
        ),
      (err) =>
        console.log('Binance USDT batch unavailable', err instanceof Error ? err.message : 'unknown'),
    ),
    probe('sentiment', () => market.sentiment()),
    probe('chain TVL', () => market.defi()),
    probe('Ethereum TVL', () => market.tvlHistory('Ethereum')),
    probe('Solana TVL', () => market.tvlHistory('Solana')),
    probe('BTC network', () => market.onchain()),
    probe('Blockchair', () => market.onchain('blockchair')),
    probe('OKX funding', () => market.derivatives('BTC')),
    probe('CoinGecko perpetual', () => market.derivatives('BTC', 'coingecko')),
    probe('Deribit volatility', () => market.volatility('BTC')),
    probe('ETHUSDT book', () => market.orderbook({ ...btc, base: 'ETH' })),
    probe('BTCUSDT trades', () => market.trades(btc)),
    probe('ETHUSDT ticker', () => market.ticker({ ...btc, base: 'ETH' })),
    ...intervals.map((interval) =>
      probe('BTCUSDT ' + interval, () => market.candles({ ...btc, interval })),
    ),
  ])
  console.log('OpenTape archive tickers', market.archive().length)
  console.table(market.health())
} finally {
  market.close()
  db.close()
}
