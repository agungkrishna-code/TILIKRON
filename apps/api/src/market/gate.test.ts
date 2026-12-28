import { DatabaseSync } from 'node:sqlite'
import { afterEach, expect, it, vi } from 'vitest'
import { intervals, type Selection } from '@shared'
import { candleUrl, candlesOf } from './candles'
import { createMarket } from './index'
import { instruments, universe } from './universe'
import { bookOf, tickerOf, tradesOf } from './spot'

const gate: Selection = { provider: 'gate', base: 'BTC', quote: 'USDT', type: 'spot', interval: '15m' }
const fixture = {
  currency_pair: 'BTC_USDT',
  highest_bid: '111',
  lowest_ask: '112',
  last: '111.5',
  base_volume: '38.5',
  quote_volume: '4251',
  high_24h: '123',
  low_24h: '101',
  change_percentage: '-0.24',
}
const t = Date.UTC(2024, 0, 1) / 1000
const url = 'https://api.gateio.ws/api/v4/spot/'
const packet = (value: unknown, observed: number | null = t) => ({ url, received: t, observed, value })
const bar = (time: number, flag: unknown) => [String(time), '8500.2', '110', '115', '98', '103', '80', flag]
afterEach(() => vi.unstubAllEnvs())

it('offers every verified USDT symbol after Binance with no USD substitution', () => {
  for (const base of universe) {
    const rows = instruments.filter((x) => x.quote === 'USDT' && x.base === base)
    expect(rows[0].provider).toBe('binance')
    expect(rows[1]).toMatchObject({
      provider: 'gate',
      base,
      type: 'spot',
      ticker: true,
      book: true,
      trades: true,
      ws: false,
      intervals,
    })
  }
  expect(instruments.some((s) => s.quote === 'USD' && s.provider === 'gate')).toBe(false)
})
it('validates the single requested ticker and never treats missing/stale timestamps as LIVE', () => {
  const feed = tickerOf(gate, packet([fixture]))
  expect(feed.meta).toMatchObject({
    provider: 'gate',
    observedAt: t,
    status: 'LIVE',
    quality: expect.stringContaining('HTTP Date'),
  })
  expect(feed.data).toEqual({
    last: 111.5,
    bid: 111,
    ask: 112,
    volume: 38.5,
    high: 123,
    low: 101,
    changePct: -0.24,
  })
  for (const observed of [t - 16, t + 3, null])
    expect(tickerOf(gate, packet([fixture], observed)).meta.status).toBe('DELAYED')
  expect(() => tickerOf(gate, packet([fixture, fixture]))).toThrow('single Gate ticker')
  expect(() => tickerOf({ ...gate, base: 'SOL' }, packet([fixture]))).toThrow('symbol mismatch')
  expect(() => tickerOf(gate, packet([{ ...fixture, highest_bid: '114' }]))).toThrow('bid/ask')
})
it('uses Gate base volume and honors both close confirmation and elapsed time', () => {
  const out = candlesOf(gate, packet([bar(t - 1800, 'true'), bar(t - 900, 'false'), bar(t, 'true')]))
  expect(out.data[0]).toEqual({
    time: t - 1800,
    open: 103,
    high: 115,
    low: 98,
    close: 110,
    volume: 80,
    closed: true,
  })
  expect(out.data.slice(1).map((c) => c.closed)).toEqual([false, false])
  expect(() => candlesOf(gate, packet([bar(t - 900, undefined)]))).toThrow('close flag')
  expect(() => candlesOf(gate, packet([bar(t - 900, '0')]))).toThrow('close flag')
})
it('uses UTC Monday and calendar months and keeps limit separate from range parameters', () => {
  const expected = ['1m', '5m', '15m', '1h', '4h', '1d', '7d', '30d']
  intervals.forEach((interval, i) => {
    const s = { ...gate, interval }
    const endpoint = new URL(candleUrl(s))
    expect(endpoint.origin + endpoint.pathname).toBe(url + 'candlesticks')
    expect(endpoint.searchParams.get('currency_pair')).toBe('BTC_USDT')
    expect(endpoint.searchParams.get('interval')).toBe(expected[i])
    expect(endpoint.searchParams.get('limit')).toBe('1000')
    const older = new URL(candleUrl(s, t))
    expect(older.searchParams.get('limit')).toBeNull()
    expect(older.searchParams.get('to')).toBe(String(t - 1))
    expect(+older.searchParams.get('from')!).toBeLessThan(t)
    expect(candlesOf(s, packet([bar(t, 'false')])).data[0].time).toBe(t)
  })
})
it('uses the book update timestamp, validates trade identity and preserves the exchange side', () => {
  const update = {
    current: t * 1000,
    update: (t - 16) * 1000,
    bids: [['110', '1.4']],
    asks: [['112', '2.4']],
  }
  const book = bookOf(gate, packet(update))
  expect(book.meta).toMatchObject({ observedAt: t - 16, status: 'DELAYED', provider: 'gate' })
  expect(book.data.asks).toEqual([[112, 2.4]])
  const trade = {
    currency_pair: 'BTC_USDT',
    price: '111.75',
    side: 'buy',
    amount: '0.025',
    create_time_ms: String(t * 1000) + '.543',
  }
  expect(tradesOf(gate, packet([trade])).data).toEqual([
    { time: t, price: 111.75, size: 0.025, side: 'buy' },
  ])
  expect(() => tradesOf({ ...gate, base: 'ETH' }, packet([trade]))).toThrow('symbol mismatch')
})
it('isolates the Gate cache and refuses a Binance fallback when Gate is unavailable', async () => {
  vi.stubEnv('TILIKRON_OFFLINE', '0')
  const db = new DatabaseSync(':memory:')
  const request = vi.fn(async (raw: RequestInfo | URL) => {
    const endpoint = String(raw)
    if (endpoint.startsWith(url)) throw Error('Unavailable')
    return Response.json({
      symbol: 'BTCUSDT',
      closeTime: Date.now(),
      lastPrice: 103,
      bidPrice: 102,
      askPrice: 104,
      highPrice: 110,
      lowPrice: 100,
      volume: 427,
      priceChangePercent: 2,
    })
  })
  const market = createMarket(db, request)
  try {
    expect((await market.ticker({ ...gate, provider: 'binance' })).meta.status).toBe('LIVE')
    await expect(market.ticker(gate)).rejects.toThrow('Connection failed')
    expect(request.mock.calls[1][0]).toBe(url + 'tickers?currency_pair=BTC_USDT')
  } finally {
    market.close()
    db.close()
  }
})
