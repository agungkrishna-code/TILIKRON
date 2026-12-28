import { DatabaseSync } from 'node:sqlite'
import Fastify from 'fastify'
import websocket from '@fastify/websocket'
import { z } from 'zod'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { marketUrl, type Selection, type Candle } from '@shared'
import { aggregate, archiveCandles, archiveTicker, candlesOf, candleUrl, endOf, startOf } from './candles'
import { createMarket, register } from './index'
import { Network } from './network'
import { bookOf, tickerOf, tradesOf } from './spot'
import { decodeTicker } from './stream'
import { native, now, universe } from './universe'

const usd = native('BTC')
const s: Selection = { ...usd, provider: 'binance', quote: 'USDT' }
const t = Date.UTC(2024, 1, 1) / 1000
const day = 86400
const packet = (value: unknown, time = t + day * 3) => ({
  value,
  observed: time,
  received: time,
  url: 'https://example.test',
})
const row = (start: number) => [start * 1000, 11, 15, 8, 10, 2]
const quote = (second = now()) => ({
  symbol: 'BTCUSDT',
  lastPrice: '12',
  bidPrice: '11',
  askPrice: '13',
  lowPrice: 8,
  highPrice: 15,
  volume: '100',
  priceChangePercent: '2',
  closeTime: second * 1000,
})
const bar = (time: number): Candle => ({
  time,
  open: 11,
  high: 15,
  low: 8,
  close: 10,
  volume: 2,
  closed: true,
})

afterEach(() => {
  vi.unstubAllEnvs()
  vi.restoreAllMocks()
})

describe('OHLC normalization and aggregation', () => {
  it('sorts, deduplicates, preserves active rows and reports holes', () => {
    const feed = candlesOf(s, packet([row(t + day * 3), row(t), row(t + 2 * day), row(t)]))
    expect(feed.data).toEqual([bar(t), bar(t + 2 * day), { ...bar(t + 3 * day), closed: false }])
    expect(feed.meta.quality).toMatch(/1 gap/)
    expect(feed.meta.quality).toContain('1 duplicate')
    expect(candlesOf(s, packet([row(t)]), t).data).toEqual([])
    expect(candleUrl(s, t)).toContain('endTime=' + (t * 1000 - 1))
    expect(() => candlesOf(s, packet([[t * 1000 + 1, 11, 15, 8, 10, 2]]))).toThrow('Misaligned')
  })
  it.each([
    ['coinbase', [[t, 8, 15, 11, 10, 2]]],
    ['kraken', { error: [], result: { XXBTZUSD: [[t, 11, 15, 8, 10, 12, 2, 10]] } }],
    [
      'bitstamp',
      { data: { ohlc: [{ timestamp: String(t), open: 11, high: 15, low: 8, close: 10, volume: '2' }] } },
    ],
    ['kucoin', { code: '200000', data: [[String(t), 11, 10, 15, 8, 2, 40]] }],
    ['okx', { code: '0', data: [[t * 1000, 11, 15, 8, 10, 2, 4, 4, '1']] }],
    ['binance', [row(t)]],
  ])('normalizes %s candles', (venue, payload) => {
    const selection = { ...(['kraken', 'coinbase', 'bitstamp'].includes(venue) ? usd : s), provider: venue }
    expect(candlesOf(selection, packet(payload)).data).toEqual([bar(t)])
  })
  it('rejects future, misaligned, inconsistent and non-numeric bars', () => {
    for (const invalid of [
      row(t + 4 * day),
      row(t + 15),
      [t * 1000, 11, 3, 10, 12, 3],
      [t * 1000, 11, 15, 8, 10, -2],
      [t * 1000, 'not a number', 15, 8, 10, 1],
    ]) {
      expect(() => candlesOf(s, packet([invalid]))).toThrow()
    }
  })
  it('aggregates Monday weeks, leap months, and no incomplete periods', () => {
    const start = Date.UTC(2024, 1, 5) / 1000
    expect(startOf(start + day * 6, '1W')).toBe(start)
    expect(endOf(t, '1M')).toBe(t + 29 * day)
    const rows = Array.from({ length: 29 }, (_, i) => bar(t + i * day))
    rows[1].high = 20
    rows[3].low = 2
    rows[28].close = 14
    expect(aggregate(rows, '1D', '1M', t + 29 * day)).toEqual([
      { ...bar(t), high: 20, low: 2, close: 14, volume: 58 },
    ])
    expect(aggregate(rows.slice(0, -1), '1D', '1M', t + 29 * day)).toEqual([])
    expect(
      aggregate(
        rows.filter((_, i) => i !== 3),
        '1D',
        '1M',
        t + 29 * day,
      ),
    ).toEqual([])
    expect(aggregate(rows.slice(0, -1), '1D', '1M', t + 28 * day)[0].closed).toBe(false)
  })
  it('verifies every bundled archive, limits pages and refuses cross-venue or intraday fabrication', () => {
    expect(universe).toHaveLength(20)
    for (const base of universe) {
      const q = native(base),
        ticker = archiveTicker(q),
        feed = archiveCandles(q)
      expect(ticker.meta.status).toBe('HISTORICAL')
      expect(ticker.data.last).toBe(feed.data.at(-1)?.close)
      expect(ticker.data.ask).toBeNull()
      expect(feed.data.every((b) => b.closed)).toBe(true)
      expect(feed.meta.observedAt).toBe(feed.data.at(-1)!.time + day)
    }
    const end = archiveCandles(usd).data[0].time
    expect(archiveCandles(usd, end).data.at(-1)?.time).toBe(end - day)
    expect(() => archiveCandles(s)).toThrow()
    expect(() => archiveCandles({ ...usd, interval: '1h' })).toThrow()
  })
})

describe('market integrity', () => {
  it('never marks stale, crossed or mismatched quotes as executable', () => {
    expect(tickerOf(s, packet(quote(t), t)).meta.status).toBe('LIVE')
    expect(tickerOf(s, packet(quote(t - 16), t)).meta.status).toBe('DELAYED')
    expect(tickerOf(s, packet(quote(t + 5), t)).meta.status).toBe('DELAYED')
    expect(() => tickerOf(s, packet({ ...quote(), askPrice: 9 }))).toThrow()
    expect(() => tickerOf(s, packet({ ...quote(), symbol: 'ETHUSDT' }))).toThrow()
  })
  it('sorts full snapshots and converts maker trades to taker side', () => {
    expect(
      bookOf(
        s,
        packet({
          bids: [
            [3, 1],
            [4, 2],
          ],
          asks: [
            [8, 2],
            [5, 4],
          ],
        }),
      ).data,
    ).toEqual({
      bids: [
        [4, 2],
        [3, 1],
      ],
      asks: [
        [5, 4],
        [8, 2],
      ],
    })
    expect(() => bookOf(s, packet({ bids: [[6, 1]], asks: [[5, 4]] }))).toThrow()
    expect(
      tradesOf(
        usd,
        packet([{ price: '6', size: '2', side: 'buy', time: new Date(t * 1000).toISOString() }]),
      ).data[0].side,
    ).toBe('sell')
    expect(
      tradesOf(s, packet([{ price: '6', qty: '2', isBuyerMaker: false, time: t * 1000 }])).data[0].side,
    ).toBe('buy')
  })
  it('checks symbol and timestamp on each WebSocket message', () => {
    const msg = {
      e: '24hrTicker',
      s: 'BTCUSDT',
      c: 9,
      b: 8,
      a: 10,
      P: -2,
      v: 12,
      h: 11,
      l: 5,
      E: Date.now(),
    }
    expect(decodeTicker(s, msg)?.meta.status).toBe('LIVE')
    expect(decodeTicker({ ...s, base: 'ETH' }, msg)).toBeUndefined()
    expect(decodeTicker(s, { ...msg, E: t * 1000 })?.meta.status).toBe('DELAYED')
    expect(
      decodeTicker(usd, {
        type: 'ticker',
        product_id: 'BTC-USD',
        price: '40',
        best_bid: 39,
        best_ask: 41,
        open_24h: 20,
        time: new Date().toISOString(),
      })?.data.changePct,
    ).toBe(100)
    expect(
      decodeTicker(
        { ...usd, provider: 'kraken' },
        {
          channel: 'ticker',
          data: [{ symbol: 'BTC/USD', bid: 19, ask: 21, last: 20, timestamp: new Date().toISOString() }],
        },
      )?.data.last,
    ).toBe(20)
  })
  it('shares requests, isolates cancellation and never republishes a persisted quote after restart', async () => {
    vi.stubEnv('TILIKRON_OFFLINE', '0')
    const db = new DatabaseSync(':memory:')
    const fake = vi.fn(async () => Response.json(quote()))
    const market = createMarket(db, fake)
    const cancel = new AbortController()
    const first = market.ticker(s, cancel.signal)
    const second = market.ticker(s)
    cancel.abort()
    await expect(first).rejects.toThrow()
    expect((await second).meta.status).toBe('LIVE')
    expect((await market.ticker(s)).data.last).toBe(12)
    expect(fake).toHaveBeenCalledTimes(1)
    market.close()
    const after = createMarket(db, async () => {
      throw Error('offline')
    })
    expect((await after.ticker(s)).meta.status).toBe('CACHED')
    after.close()
    vi.stubEnv('TILIKRON_OFFLINE', '1')
    const offline = createMarket(db, fake)
    expect((await offline.ticker(s)).meta.status).toBe('OFFLINE')
    expect(offline.clearCache()).toBe(1)
    await expect(offline.ticker(s)).rejects.toThrow()
    expect(fake).toHaveBeenCalledTimes(1)
    offline.close()
    db.close()
  })
  it('prevents arbitrary URLs before sending', async () => {
    const db = new DatabaseSync(':memory:'),
      request = vi.fn()
    const net = new Network(db, request)
    await expect(net.read('binance', 'https://example.com/', new AbortController().signal)).rejects.toThrow(
      /host/,
    )
    expect(request).not.toHaveBeenCalled()
    net.close()
    db.close()
  })
})

describe('API', () => {
  it('implements the offline market and research route contract', async () => {
    const db = new DatabaseSync(':memory:'),
      m = createMarket(db)
    const app = Fastify()
    await app.register(websocket)
    app.setErrorHandler((err, _req, reply) =>
      reply
        .code(err instanceof z.ZodError ? 400 : Number((err as { statusCode: number }).statusCode ?? 500))
        .send({ error: 'invalid' }),
    )
    register(app, db, m)
    try {
      expect((await app.inject('/api/markets/archive')).json()).toHaveLength(20)
      expect((await app.inject(marketUrl(usd, 'candles') + '&archive=1')).json().meta.status).toBe(
        'HISTORICAL',
      )
      expect((await app.inject(marketUrl(usd))).json().meta.provider).toBe('coinbase')
      expect((await app.inject(marketUrl(usd) + '&url=malformed')).statusCode).toBe(400)
      expect((await app.inject(marketUrl({ ...usd, quote: 'USDT' }))).statusCode).toBe(404)
      expect((await app.inject(marketUrl({ ...usd, interval: '15m' }, 'candles'))).statusCode).toBe(503)
      expect((await app.inject('/api/research/derivatives?base=BTC&provider=unknown')).statusCode).toBe(400)
      expect((await app.inject('/api/research/defi/history?chain=invalid')).statusCode).toBe(400)
    } finally {
      await app.close()
      m.close()
      db.close()
    }
  })
})
