import { createApp } from '../../apps/api/src/app'
import { createMarket } from '../../apps/api/src/market'
import { startOf } from '../../apps/api/src/market/candles'
import { openDatabase } from '../../apps/api/src/database'
import type { Candle, Selection, Feed, MarketTicker } from '@shared'
process.env.TILIKRON_OFFLINE = '1'
const db = openDatabase(':memory:')
const market = createMarket(db)
// Price and execution fixtures are injected only into this isolated Playwright process.
const priceFor = (s: Selection) => (s.base === 'ETH' ? 1500 : 45000)
market.ticker = async (s: Selection): Promise<Feed<MarketTicker>> => {
  const time = Math.floor(Date.now() / 1000)
  const price = priceFor(s)
  return {
    meta: {
      ...s,
      observedAt: time,
      retrievedAt: time,
      status: 'LIVE',
      url: 'https://example.invalid/fixture',
      quality: 'Deterministic E2E fixture',
    },
    data: {
      last: price,
      bid: price - 1,
      ask: price + 1,
      high: price + 20,
      low: price - 20,
      changePct: 1,
      volume: 3000,
    },
  }
}
// The OpenTape archive for BTC and ETH is USD only. Keep those original
// candles for Coinbase history tests and supply independent Binance test bars.
const originalCandles = market.candles
market.candles = async (s, before, signal, archive): Promise<Feed<Candle[]>> => {
  if (
    archive ||
    s.provider !== 'binance' ||
    s.type !== 'spot' ||
    s.quote !== 'USDT' ||
    !['BTC', 'ETH'].includes(s.base)
  ) {
    return originalCandles(s, before, signal, archive)
  }
  const now = Math.floor(Date.now() / 1000)
  const current = startOf(now, s.interval)
  let time = current
  const price = priceFor(s)
  const data: Candle[] = []
  for (let i = 0; i < 260; i++) {
    const close = price + (i % 13) - (i % 7)
    if (!before || time < before) {
      data.push({
        time,
        open: close - 1,
        high: close + 2,
        low: close - 3,
        close,
        volume: 100 + i,
        closed: i !== 0,
      })
    }
    time = startOf(time - 1, s.interval)
  }
  return {
    meta: {
      ...s,
      observedAt: before ? Math.min(before, now) : now,
      retrievedAt: now,
      status: before ? 'HISTORICAL' : 'LIVE',
      url: 'https://example.invalid/fixture/candles',
      quality: 'Deterministic Binance spot E2E fixture',
    },
    data: data.reverse(),
  }
}
const app = await createApp({ path: ':memory:', market, production: true })
await app.listen({ port: 5208, host: '127.0.0.1' })
