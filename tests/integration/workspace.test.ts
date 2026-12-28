import { describe, it, beforeAll, afterAll, expect } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createApp } from '../../apps/api/src/app'
import { openDatabase } from '../../apps/api/src/database'
import { record, meets } from '../../apps/api/src/alerts'
import { pearson, correlations } from '../../apps/api/src/analytics'
import { archive, alertSchema } from '@shared/common'
import { marketUrl } from '@shared'
const folder = mkdtempSync(join(tmpdir(), 'tilikron-tests-')),
  path = join(folder, 'test.db'),
  s = archive('ETH')
let app: Awaited<ReturnType<typeof createApp>>
beforeAll(async () => {
  app = await createApp({ path })
  await app.ready()
})
afterAll(async () => {
  await app.close()
  rmSync(folder, { recursive: true, force: true })
})
describe('Isolated local workspace', () => {
  it('migrates existing databases idempotently and preserves user preferences', async () => {
    const r = await app.inject({
      method: 'POST',
      url: '/api/preferences',
      payload: { lang: 'id', selection: s },
    })
    expect(r.statusCode).toBe(200)
    const db = openDatabase(path)
    expect(db.prepare('SELECT COUNT(*) n FROM tilikron_migrations').get()?.n).toBe(1)
    expect(JSON.parse(String(db.prepare('SELECT * FROM user_preferences').get()?.body)).lang).toBe('id')
    db.close()
    expect((await app.inject('/api/preferences')).json()).toEqual({ lang: 'id', selection: s })
  })
  it('retains exact immutable report snapshot after cache clearing', async () => {
    const snapshot = { close: 1982.5, source: 'test', time: 123 }
    const r = await app.inject({
      method: 'POST',
      url: '/api/notes',
      payload: { title: 'Case', selection: s, markdown: '## Observation', snapshot },
    })
    expect(r.statusCode).toBe(200)
    await app.inject({ method: 'DELETE', url: '/api/markets/cache' })
    expect((await app.inject('/api/reports/' + r.json().id)).json().snapshot).toEqual(snapshot)
  })
  it('rejects other origins, rebinding hostnames, non-JSON bodies and arbitrary proxy requests', async () => {
    expect(
      (await app.inject({ url: '/api/health', headers: { origin: 'https://attacker.invalid' } }))
        .statusCode,
    ).toBe(403)
    expect(
      (await app.inject({ url: '/api/health', headers: { host: 'attacker.invalid' } })).statusCode,
    ).toBe(403)
    expect((await app.inject({ method: 'POST', url: '/api/notes', payload: 'bad' })).statusCode).toBe(415)
    expect(
      (await app.inject({ method: 'POST', url: '/api/catalog/nope/run', payload: {} })).statusCode,
    ).toBe(404)
    expect(
      (
        await app.inject({
          method: 'POST',
          url: '/api/catalog/depth/run',
          payload: { url: 'https://invalid.example' },
        })
      ).statusCode,
    ).toBe(400)
    expect((await app.inject('/api/catalog')).json()).toHaveLength(42)
  })
  it('serves the original instrument offline and rejects unsupported intraday', async () => {
    const q = (await app.inject(marketUrl(s, 'candles'))).json()
    expect(q.meta).toMatchObject({ ...s, status: 'HISTORICAL' })
    expect(
      (await app.inject(marketUrl({ ...s, interval: '1m' }, 'candles'))).statusCode,
    ).toBeGreaterThanOrEqual(400)
    expect((await app.inject(marketUrl(s, 'indicators'))).json().data.rsi).toBeTypeOf('number')
  })
  it('throttles the explorer', async () => {
    const run = () => app.inject({ method: 'POST', url: '/api/catalog/depth/run', payload: {} })
    for (let i = 0; i < 25; i++) await run()
    expect((await run()).statusCode).toBe(429)
  })
  it('aligns dates, counts samples and handles zero variance', () => {
    expect(
      pearson(
        [
          [1, 2],
          [2, 1],
        ],
        2,
      ),
    ).toBe(-1)
    expect(
      pearson(
        [
          [1, 2],
          [1, 2],
        ],
        2,
      ),
    ).toBeNull()
    expect(
      pearson([
        [1, 2],
        [2, 1],
      ]),
    ).toBeNull()
    const { matrix } = correlations(['ETH', 'BTC', 'HYPE'], 30)
    expect(matrix[0][0].r).toBeCloseTo(1)
    expect(matrix[1][2].n).toBe(30)
    expect(matrix[1][2]).toEqual(matrix[2][1])
  })
  it('evaluates alert types and suppresses duplicates across process restarts', async () => {
    const rule = alertSchema.parse({
      selection: s,
      kind: 'above',
      threshold: 100,
      cooldown: 1,
      enabled: true,
    })
    expect(meets({ ...rule, kind: 'change', threshold: -5 }, -6)).toBe(true)
    expect(meets({ ...rule, kind: 'rsiLow', threshold: 30 }, 31)).toBe(false)
    const r = await app.inject({ url: '/api/alerts', method: 'POST', payload: { rule } })
    const id = r.json()[0].id
    const feed = (price: number, now: number) => {
      const db = openDatabase(path)
      record(db, id, rule, price, 'https://test.invalid', now)
      db.close()
    }
    feed(101, 100)
    feed(101, 105)
    feed(99, 110)
    feed(101, 115)
    feed(98, 160)
    feed(101, 200)
    expect((await app.inject('/api/alerts/history')).json()).toHaveLength(2)
  })
})
