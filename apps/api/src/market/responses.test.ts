import { DatabaseSync } from 'node:sqlite'
import { afterEach, expect, it, vi } from 'vitest'
import { createMarket } from './index'
import { requestEntry, catalog } from '../catalog'
import { now, universe } from './universe'
import type { Selection } from '@shared'
const selection: Selection = {
  provider: 'binance',
  quote: 'USDT',
  base: 'ETH',
  interval: '1m',
  type: 'spot',
}
const fakeQuote = {
  symbol: 'ETHUSDT',
  bidPrice: '10',
  askPrice: '11',
  lastPrice: '10.5',
  highPrice: '12',
  lowPrice: '8',
  priceChangePercent: '-2',
  volume: '1000',
}
it('fetches the exact 20-symbol USDT batch once and keeps per-symbol times', async () => {
  vi.stubEnv('TILIKRON_OFFLINE', '0')
  const db = new DatabaseSync(':memory:')
  const source = vi.fn(async (raw: RequestInfo | URL) => {
    const request = new URL(String(raw))
    expect(request.origin + request.pathname).toBe('https://data-api.binance.vision/api/v3/ticker/24hr')
    expect(JSON.parse(request.searchParams.get('symbols')!)).toEqual(universe.map((base) => base + 'USDT'))
    return Response.json(
      universe
        .map((base, i) => ({
          ...fakeQuote,
          symbol: base + 'USDT',
          closeTime: Date.now() - (i === 1 ? 60000 : 0),
        }))
        .reverse(),
    )
  })
  const market = createMarket(db, source)
  try {
    const q = await Promise.all([market.breadth(), market.breadth()])
    expect(q[0]).toEqual(q[1])
    expect(q[0].map((r) => r.meta.base)).toEqual(universe)
    expect(q[0][1].meta.status).toBe('DELAYED')
    expect(q[0][0].meta.status).toBe('LIVE')
    expect(q[0].every((r) => r.meta.quote === 'USDT' && r.meta.provider === 'binance')).toBe(true)
    expect(source).toHaveBeenCalledTimes(1)
    market.close()
    vi.stubEnv('TILIKRON_OFFLINE', '1')
    const offline = createMarket(db, source)
    expect((await offline.breadth()).every((r) => r.meta.status === 'OFFLINE')).toBe(true)
    offline.close()
  } finally {
    market.close()
    db.close()
  }
})
it.each(['partial', 'duplicate', 'foreign'])('rejects %s breadth data', async (fault) => {
  vi.stubEnv('TILIKRON_OFFLINE', '0')
  const db = new DatabaseSync(':memory:')
  const rows = universe.map((base) => ({ ...fakeQuote, symbol: base + 'USDT', closeTime: Date.now() }))
  if (fault === 'partial') rows.pop()
  if (fault === 'duplicate') rows[1].symbol = 'BTCUSDT'
  if (fault === 'foreign') rows[1].symbol = 'ETHUSD'
  const market = createMarket(db, async () => Response.json(rows))
  try {
    await expect(market.breadth()).rejects.toThrow('20 distinct symbols')
  } finally {
    market.close()
    db.close()
  }
})
it('does not serve a mismatched cache entry or untrusted source link', async () => {
  vi.stubEnv('TILIKRON_OFFLINE', '0')
  const db = new DatabaseSync(':memory:')
  const market = createMarket(db, async () => quote())
  const data = await market.ticker(selection)
  market.close()
  vi.stubEnv('TILIKRON_OFFLINE', '1')
  const offline = createMarket(db)
  try {
    for (const bad of [
      { base: 'BTC' },
      { quote: 'USD' },
      { url: 'https://example.test/market' },
      { url: 'https://data-api.binance.vision/api/v3/ticker?token=bad' },
    ]) {
      db.prepare('UPDATE market_cache SET payload=?').run(
        JSON.stringify({ ...data, meta: { ...data.meta, ...bad } }),
      )
      await expect(offline.ticker(selection)).rejects.toThrow('Network disabled')
    }
  } finally {
    offline.close()
    db.close()
  }
})
it('never forwards local credentials or surfaces unexpected secret fields in catalog JSON', async () => {
  vi.stubEnv('TILIKRON_OFFLINE', '0')
  const request = vi
    .fn()
    .mockResolvedValueOnce(
      Response.json({ priceChangePercent: '2', nested: [{ access_token: 'test-only' }] }),
    )
  vi.stubGlobal('fetch', request)
  expect(catalog).toHaveLength(42)
  const response = await requestEntry('binance-ticker')
  expect(response).toMatchObject({ status: 200, error: expect.stringContaining('private') })
  expect(JSON.stringify(response)).not.toContain('test-only')
  expect(request.mock.calls[0][1]).toMatchObject({ credentials: 'omit', redirect: 'error' })
  expect(request.mock.calls[0][1].headers).not.toHaveProperty('authorization')
})
function quote() {
  return Response.json({ ...fakeQuote, closeTime: Date.now() })
}
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
})

it('retries one upstream 5xx, caches its valid snapshot, then pauses after 429', async () => {
  vi.stubEnv('TILIKRON_OFFLINE', '0')
  const db = new DatabaseSync(':memory:')
  const request = vi
    .fn()
    .mockResolvedValueOnce(new Response('down', { status: 503 }))
    .mockImplementationOnce(quote)
    .mockResolvedValueOnce(new Response('', { status: 429, headers: { 'Retry-After': '30' } }))
  const service = createMarket(db, request)
  try {
    expect((await service.ticker(selection)).meta.status).toBe('LIVE')
    expect(request).toHaveBeenCalledTimes(2)
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(Date.now() + 30000)
    const unavailable = await service.ticker(selection)
    expect(unavailable.meta.status).toBe('CACHED')
    expect(unavailable.meta.reason).toContain('429')
    expect((await service.ticker(selection)).meta.status).toBe('CACHED')
    expect(request).toHaveBeenCalledTimes(3)
  } finally {
    service.close()
    db.close()
  }
})
it('aborts pending transport on last-reader cancellation, allowing a clean retry', async () => {
  vi.stubEnv('TILIKRON_OFFLINE', '0')
  const db = new DatabaseSync(':memory:')
  let stopped = false
  const request = vi
    .fn()
    .mockImplementationOnce(
      (_url: string, init: RequestInit) =>
        new Promise((_ok, fail) => {
          init.signal?.addEventListener('abort', () => {
            stopped = true
            fail(Error('cancel'))
          })
        }),
    )
    .mockImplementationOnce(quote)
  const service = createMarket(db, request)
  try {
    const cancel = new AbortController()
    const running = service.ticker(selection, cancel.signal)
    cancel.abort()
    await expect(running).rejects.toThrow()
    expect(stopped).toBe(true)
    expect((await service.ticker(selection)).meta.status).toBe('LIVE')
    expect(request).toHaveBeenCalledTimes(2)
  } finally {
    service.close()
    db.close()
  }
})
it('normalizes OKX interval, realized history, index and open interest without replacing a missing mark', async () => {
  vi.stubEnv('TILIKRON_OFFLINE', '0')
  const db = new DatabaseSync(':memory:')
  const start = now() * 1000
  const service = createMarket(db, async (input) => {
    const url = new URL(String(input)),
      instId = url.searchParams.get('instId')
    const common = { instId, ts: String(start) }
    if (url.pathname.includes('/mark-price')) return new Response('unavailable', { status: 404 })
    let data: unknown[]
    if (url.pathname.includes('funding-rate-history'))
      data = [{ ...common, fundingTime: start - 3600000, realizedRate: '-0.0002', fundingRate: '0.003' }]
    else if (url.pathname.includes('funding-rate'))
      data = [
        {
          ...common,
          fundingRate: '0.00015',
          fundingTime: start + 3600000,
          nextFundingTime: start + 3 * 3600000,
        },
      ]
    else if (url.pathname.includes('index-tickers')) data = [{ ...common, idxPx: '2100' }]
    else data = [{ ...common, oi: '100', oiUsd: '21000' }]
    return Response.json({ code: '0', data })
  })
  try {
    const res = await service.derivatives('ETH')
    expect(res.meta.type).toBe('perpetual')
    expect(res.data).toMatchObject({
      symbol: 'ETH-USDT-SWAP',
      index: 2100,
      mark: null,
      openInterest: 100,
      openInterestUsd: 21000,
      intervalHours: 2,
      fundingRate: 0.00015,
    })
    expect(res.data.history).toEqual([{ time: start / 1000 - 3600, rate: -0.0002 }])
  } finally {
    service.close()
    db.close()
  }
})
it('rejects malformed sentiment and invalid market payloads instead of inventing values', async () => {
  vi.stubEnv('TILIKRON_OFFLINE', '0')
  const db = new DatabaseSync(':memory:')
  const service = createMarket(db, async () =>
    Response.json({ data: [{ timestamp: now(), value: 101, value_classification: 'high' }] }),
  )
  try {
    await expect(service.sentiment()).rejects.toThrow('Invalid market data')
    await expect(service.ticker(selection)).rejects.toThrow()
    await expect(service.candles(selection)).rejects.toThrow()
    expect(service.clearCache()).toBe(0)
    expect(service.health().find((x) => x.provider === 'binance')?.ok).toBe(false)
  } finally {
    service.close()
    db.close()
  }
})
it('allows only registered endpoints and rejects missing fields and oversized responses', async () => {
  vi.stubEnv('TILIKRON_OFFLINE', '0')
  const request = vi
    .fn()
    .mockResolvedValueOnce(Response.json({}))
    .mockResolvedValueOnce(Response.json({ priceChangePercent: '1.22' }))
    .mockResolvedValueOnce(Response.json({ priceChangePercent: 'x'.repeat(4_000_000) }))
  vi.stubGlobal('fetch', request)
  await expect(requestEntry('https://example.com/')).rejects.toMatchObject({ statusCode: 404 })
  expect(request).not.toHaveBeenCalled()
  expect(await requestEntry('binance-ticker')).toMatchObject({
    error: expect.stringContaining('missing field'),
  })
  const data = await requestEntry('binance-ticker')
  expect(data).toMatchObject({ status: 200, data: { priceChangePercent: '1.22' } })
  expect(await requestEntry('binance-ticker')).toMatchObject({
    error: expect.stringContaining('oversized'),
  })
  expect(request.mock.calls[0][0]).toBe(catalog.find((e) => e.id === 'binance-ticker')?.url)
  expect(request.mock.calls[0][1]).toMatchObject({ redirect: 'error' })
  expect(catalog.find((e) => e.id === 'depth')?.docs).toContain('get-order-book')
})
it('checks aggregate asset identity and never grants an execution status', async () => {
  vi.stubEnv('TILIKRON_OFFLINE', '0')
  const db = new DatabaseSync(':memory:')
  const source = vi.fn(async () =>
    Response.json({
      id: 'eth-ethereum',
      symbol: 'ETH',
      last_updated: new Date().toISOString(),
      quotes: { USD: { price: 1000, percent_change_24h: -3 } },
    }),
  )
  const service = createMarket(db, source)
  try {
    const aggregate = await service.coinpaprika('ETH')
    expect(aggregate).toMatchObject({
      meta: { base: 'ETH', provider: 'coinpaprika', status: 'DELAYED', quote: 'USD' },
      data: { last: 1000, changePct: -3 },
    })
    expect(aggregate.data).not.toHaveProperty('ask')
    await expect(service.coinpaprika('BTC')).rejects.toThrow('asset mismatch')
    await expect(service.coinpaprika('constructor')).rejects.toThrow('Unsupported')
    expect(source).toHaveBeenCalledTimes(2)
  } finally {
    service.close()
    db.close()
  }
})
