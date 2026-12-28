import { it, expect, beforeAll, afterAll } from 'vitest'
import { DatabaseSync } from 'node:sqlite'
import Fastify from 'fastify'
import { register } from './index'
import { archive, latest } from './data'
import type { MarketService } from '../market'
import type { Feed, Candle, Selection } from '@shared'
import type { ForecastResult, Run } from '../../../../packages/quant/contracts.ts'
import { horizons, day } from '../../../../packages/quant/contracts.ts'
import { upstream } from './opentape'
import { forecasts } from './forecast'

const selection: Selection = {
  base: 'ETH',
  quote: 'USD',
  provider: 'kraken',
  type: 'spot',
  interval: '15m',
}
const feed: Feed<Candle[]> = {
  meta: {
    ...selection,
    url: 'https://example.invalid',
    status: 'HISTORICAL',
    observedAt: 135000,
    retrievedAt: 135000,
    quality: 'test',
  },
  data: Array.from({ length: 151 }, (_, i) => ({
    time: (i + 1) * 900,
    open: 10,
    high: 11,
    low: 9,
    close: 10,
    volume: 100,
    closed: i !== 150,
  })),
}
const market = {
  instruments: [{ ...selection, intervals: ['15m'] }],
  candles: async () => feed,
} as unknown as MarketService
const app = Fastify(),
  db = new DatabaseSync(':memory:')
beforeAll(() => {
  app.setErrorHandler((e: Error & { statusCode?: number }, _req, reply) => {
    reply.code(e.name === 'ZodError' ? 400 : (e.statusCode ?? 500)).send({ error: e.message })
  })
  register(app, db, market)
})
afterAll(async () => {
  await app.close()
  db.close()
})
function send(path: string, payload: object) {
  return app.inject({ method: 'POST', url: '/api/backtests' + path, payload })
}
it('isolates stale instruments, skips active bars and stops at gaps', async () => {
  const data = await latest(market, selection)
  expect(data.rows).toHaveLength(150)
  const gap = {
    ...market,
    candles: async () => ({ ...feed, data: feed.data.filter((_, i) => i !== 48) }),
  } as MarketService
  const limited = await latest(gap, selection)
  expect(limited.gap).toBe(true)
  expect(limited.rows).toHaveLength(101)
  const wrong = {
    ...market,
    candles: async () => ({ ...feed, meta: { ...feed.meta, base: 'BTC' } }),
  } as MarketService
  await expect(latest(wrong, selection)).rejects.toThrow(/match/)
})
it('checks warmup, rejects mismatched previews and persists an experimental run', async () => {
  const input = { mode: 'experimental', selection, id: 'channel', days: 50 }
  const check = await send('/preflight', input)
  expect(check.statusCode).toBe(200)
  expect(check.json()).toMatchObject({ valid: true, available: 150, required: 150 })
  expect((await send('', { ...input, days: 51 })).statusCode).toBe(422)
  expect((await send('', { ...input, fingerprint: 'a'.repeat(64) })).statusCode).toBe(409)
  const result = await send('', { ...input, fingerprint: check.json().fingerprint })
  expect(result.statusCode).toBe(200)
  const { id, results } = result.json<Run>()
  expect(results[0].curve).toHaveLength(51)
  const path = '/api/backtests/' + id
  expect((await app.inject(path)).json()).toEqual(result.json())
  expect((await app.inject('/api/backtests?symbol=ETH')).json()[0].id).toEqual(id)
  expect((await app.inject({ method: 'DELETE', url: path })).statusCode).toBe(200)
  expect((await app.inject(path)).statusCode).toBe(404)
})
it('compares six complete results and honors the read-only flag', async () => {
  const r = await send('/compare', { symbol: 'XRP', save: false })
  expect(r.statusCode).toBe(200)
  expect(r.json().results).toHaveLength(6)
  expect((await app.inject('/api/backtests?symbol=XRP')).json()).toEqual([])
  for (const body of [
    { id: 'bad' },
    { id: 'channel', days: 23 },
    { id: 'orbit', stop: -1 },
    { ids: ['pulse', 'pulse'] },
    { id: 'pulse', endpoint: 'https://example.invalid' },
    { id: 'orbit', selection },
  ]) {
    expect((await send('', body)).statusCode).toBe(400)
  }
})
it.each(horizons)('reproduces day %i validation and preserves original release snapshots', async (h) => {
  const path = '/api/forecast/BTC?horizon=' + h
  const response = await app.inject(path)
  expect(response.statusCode).toBe(200)
  const r = response.json<ForecastResult>()
  const rows = (await archive('BTC')).rows
  const u = await upstream
  const original = u.prediction(rows, h, 50, 'BTC')
  expect(r.validation).toEqual(original.validation)
  expect(r.path).toEqual(original.path)
  expect(r.validation.windows).toBeGreaterThan(0)
  expect(r.path[0].mid).toBe(r.price)
  expect(r.validation.coverage).toBeCloseTo(r.validation.inside / r.validation.windows)
  const wider = (await app.inject(path + '&band=80')).json<ForecastResult>()
  expect(wider.path.at(-1)!.low).toBeLessThanOrEqual(r.path.at(-1)!.low)
  expect(wider.path.at(-1)!.mid).toBe(r.path.at(-1)!.mid)
  expect(wider.path.at(-1)!.high).toBeGreaterThanOrEqual(r.path.at(-1)!.high)
  const copy = await app.inject('/api/forecast/BTC/history/' + r.published + '?horizon=' + h)
  expect(copy.json().path).toEqual(r.path)
  expect((await app.inject(path)).json().snapshots).toHaveLength(1)
})
it('keeps validation blind to post-release closes and distinguishes no test windows', async () => {
  const u = await upstream
  const { rows } = await archive('HYPE')
  const r = u.prediction(rows, 365, 50, 'HYPE')
  expect(r.validation.windows).toEqual(0)
  expect(r.validation.mae).toBeNull()
  const expanded = rows.concat([[rows.at(-1)![0] + day, 100, 200, 50, 80, 200]])
  expect(u.prediction(expanded, 365, 50, 'HYPE', rows.at(-1)![0] + day).path).toEqual(r.path)
  expect((await app.inject('/api/forecast/BTC?horizon=6')).statusCode).toBe(400)
})
it('appends only complete same-source days, reconciles outcomes and keeps the first snapshot immutable', async () => {
  const store = new DatabaseSync(':memory:')
  try {
    const pinned = await archive('ETH')
    const { meta } = pinned
    const data: Candle[] = []
    const market = {
      instruments: [{ ...meta, intervals: ['1D'] }],
      candles: async () => ({ meta, data }),
    } as unknown as MarketService
    const service = forecasts(store, market)
    const first = await service.report('ETH', 1, 50)
    const captured = service.snapshot('ETH', 1, 50, first.published)
    expect(captured.observed).toBeNull()
    const candle = (i: number): Candle => ({
      time: meta.observedAt + day * i,
      open: 2010,
      high: 2050,
      low: 1990,
      close: 2020 + i,
      volume: 100,
      closed: true,
    })
    data.push(candle(1))
    await expect(service.report('ETH', 1, 50, true)).rejects.toThrow(/gap/)
    data.splice(0, 1, candle(0), { ...candle(1), closed: false })
    const next = await service.report('ETH', 1, 50, true)
    expect(next.snapshots.find((s) => s.release === first.published)?.actual).toBe(2020)
    expect(next.latest).toBe(2020)
    data.splice(0, 2, candle(1))
    const extended = await service.report('ETH', 1, 50, true)
    expect(extended.latest).toBe(2021)
    expect(service.snapshot('ETH', 1, 50, first.published)).toEqual(captured)
  } finally {
    store.close()
  }
})
