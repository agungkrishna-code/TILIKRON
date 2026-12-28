import type { FastifyInstance } from 'fastify'
import { randomUUID } from 'node:crypto'
import type { DatabaseSync } from 'node:sqlite'
import { z } from 'zod'
import { intervals } from '@shared'
import {
  defaults,
  durations,
  horizons,
  limits,
  periods,
  strategies,
} from '../../../../packages/quant/contracts.ts'
import type { Config, Run, Summary } from '../../../../packages/quant/contracts.ts'
import type { MarketService } from '../market'
import { archive, archives, instrument, latest, now, preflight } from './data'
import { forecasts } from './forecast'
import { invalid, job } from './jobs'
import { upstream } from './opentape'

const symbol = z.string().regex(/^[A-Z0-9]{2,14}$/)
const id = z.enum(strategies)
const selection = z.strictObject({
  base: symbol,
  provider: z.string().regex(/^[a-z0-9-]{2,32}$/),
  interval: z.enum(intervals),
  quote: z.enum(['USD', 'USDT']),
  type: z.literal('spot'),
})
function integer(key: keyof typeof limits) {
  const [min, max] = limits[key]
  return z.number().int().min(min).max(max).default(defaults[key])
}
const request = z.strictObject({
  symbol: symbol.optional(),
  mode: z.enum(['opentape', 'experimental']).default('opentape'),
  id: id.optional(),
  ids: z.array(id).min(1).max(6).optional(),
  selection: selection.optional(),
  capital: integer('capital'),
  days: z.number().int().min(10).max(4096).optional(),
  fee: integer('fee'),
  slippage: integer('slippage'),
  allocation: integer('allocation'),
  stop: integer('stop'),
  target: integer('target'),
  trim: integer('trim'),
  exitMode: z.enum(['scale', 'classic']).default(defaults.exitMode),
  periodMode: z.enum(['bars', 'duration']).default('bars'),
  parameters: z.partialRecord(id, z.record(z.string(), z.number().int().min(1).max(10000))).default({}),
  pages: z.number().int().min(1).max(16).default(1),
  fingerprint: z
    .string()
    .regex(/^[a-f0-9]{64}$/)
    .optional(),
  save: z.boolean().default(true),
})
const query = z.strictObject({
  horizon: z.coerce
    .number()
    .int()
    .refine((h) => horizons.includes(h))
    .default(7),
  band: z.coerce
    .number()
    .int()
    .refine((b) => b === 50 || b === 80)
    .default(50),
  refresh: z.enum(['0', '1']).optional(),
})

export function register(app: FastifyInstance, db: DatabaseSync, market: MarketService) {
  db.exec(`CREATE TABLE IF NOT EXISTS backtest_runs(
  id TEXT PRIMARY KEY,symbol TEXT NOT NULL,saved_at INTEGER NOT NULL,summary TEXT NOT NULL,result TEXT NOT NULL);
  CREATE INDEX IF NOT EXISTS backtest_by_asset ON backtest_runs(symbol,saved_at DESC);`)
  const forecast = forecasts(db, market)
  app.get('/api/forecast/:symbol', (req) => {
    const { horizon, band, refresh } = query.parse(req.query)
    return forecast.report(z.object({ symbol }).parse(req.params).symbol, horizon, band, refresh === '1')
  })
  app.get('/api/forecast/:symbol/history', async (req) => {
    const { horizon, band } = query.parse(req.query)
    const { meta, snapshots, previous } = await forecast.report(
      z.object({ symbol }).parse(req.params).symbol,
      horizon,
      band,
    )
    return { meta, snapshots, previous }
  })
  app.get('/api/forecast/:symbol/history/:published', async (req) => {
    const { horizon, band } = query.parse(req.query)
    const p = z.object({ symbol, published: z.iso.date() }).parse(req.params)
    return forecast.snapshot(p.symbol, horizon, band, p.published)
  })
  app.get('/api/backtests/markets', () => archives())

  async function run(body: unknown, action: 'single' | 'compare' | 'check') {
    const {
      save,
      fingerprint,
      id,
      ids,
      selection,
      symbol: requested,
      days,
      ...options
    } = request.parse(body)
    if (id && ids) throw invalid('Specify one id or an array of ids')
    const selected = id ? [id] : (ids ?? (action === 'compare' ? [...strategies] : []))
    if (
      !selected.length ||
      new Set(selected).size !== selected.length ||
      (action === 'single' && selected.length > 1)
    )
      throw invalid('Select one or more distinct strategies')
    for (const strategy of strategies) {
      for (const key of Object.keys(options.parameters[strategy] ?? {})) {
        if (!Object.hasOwn(periods[strategy], key)) throw invalid('Unrecognized strategy parameter')
      }
    }
    const u = await upstream
    const original = options.mode === 'opentape'
    const asset = requested ?? selection?.base ?? u.bots.find((b) => b.id === selected[0])!.symbol
    if (requested && selection && selection.base !== requested) throw invalid('Mismatched asset')
    const a = original ? (await archives()).find((v) => v.symbol === asset) : undefined
    if (original && !a) throw invalid('Unsupported OpenTape asset')
    if (
      original &&
      (options.periodMode !== 'bars' || Object.keys(options.parameters).length || options.pages !== 1)
    )
      throw invalid('Overrides require experimental mode')
    const marketSelection = a ? instrument(a) : selection
    if (!marketSelection) throw invalid('Select an exchange, quote and interval')
    if (
      original &&
      selection &&
      (selection.interval !== '1D' ||
        selection.quote !== marketSelection.quote ||
        selection.provider !== marketSelection.provider)
    )
      throw invalid('Use the native daily OpenTape market')
    const data = original ? await archive(asset) : await latest(market, marketSelection, options.pages)
    const length = days ?? (original ? durations.filter((d) => d + 100 <= data.rows.length).at(-1) : 90)
    if (!length || (original && !durations.includes(length)))
      throw invalid('Use 30, 90, 180, 365, 730 or 1095 days')
    const config: Config = {
      ...options,
      selection: marketSelection,
      symbol: asset,
      ids: selected,
      days: length,
    }
    const check = preflight(data, config)
    if (action === 'check') return check
    if (check.irregular)
      throw invalid('Original durations require whole candles. Use a daily or intraday interval.', 422)
    if (!check.valid)
      throw invalid(
        `Need ${check.required} complete candles including warm-up, got ${check.available}. Try a shorter test window.`,
        422,
      )
    if (fingerprint && fingerprint !== check.fingerprint)
      throw invalid('Candles changed since preview. Refresh the preview and run again.', 409)
    const metrics = await job<Pick<Run, 'results' | 'dates' | 'benchmark'>>({
      type: 'backtest',
      config,
      rows: data.rows,
    })
    const info = {
      id: randomUUID(),
      meta: data.meta,
      config,
      savedAt: now(),
      from: check.from!,
      to: check.to!,
      fingerprint: check.fingerprint,
    }
    const result: Run = { ...info, ...metrics }
    const summary: Summary = {
      ...info,
      results: result.results.map(({ id, profit, net, drawdown, hold, win, trades }) => ({
        id,
        profit,
        net,
        drawdown,
        hold,
        win,
        trades: trades.length,
      })),
    }
    if (save)
      db.prepare('INSERT INTO backtest_runs VALUES (?,?,?,?,?)').run(
        info.id,
        asset,
        info.savedAt,
        JSON.stringify(summary),
        JSON.stringify(result),
      )
    return result
  }
  app.post('/api/backtests/preflight', (req) => run(req.body, 'check'))
  app.post('/api/backtests', (req) => run(req.body, 'single'))
  app.post('/api/backtests/compare', (req) => run(req.body, 'compare'))
  app.get('/api/backtests', async (req) => {
    const {
      symbol: asset,
      limit,
      offset,
    } = z
      .strictObject({
        symbol: symbol.optional(),
        limit: z.coerce.number().int().min(1).max(100).default(20),
        offset: z.coerce.number().int().nonnegative().default(0),
      })
      .parse(req.query)
    return db
      .prepare(
        `SELECT summary FROM backtest_runs WHERE (? IS NULL OR symbol=?) ORDER BY saved_at DESC,rowid DESC LIMIT ? OFFSET ?`,
      )
      .all(asset ?? null, asset ?? null, limit, offset)
      .map((r) => JSON.parse(String(r.summary)))
  })
  const runId = z.object({ id: z.uuid() })
  app.get('/api/backtests/:id', async (req) => {
    const row = db.prepare('SELECT result FROM backtest_runs WHERE id=?').get(runId.parse(req.params).id)
    if (!row) throw invalid('Run not found', 404)
    return JSON.parse(String(row.result))
  })
  app.delete('/api/backtests/:id', async (req) => {
    const { changes } = db.prepare('DELETE FROM backtest_runs WHERE id=?').run(runId.parse(req.params).id)
    if (!changes) throw invalid('Run not found', 404)
    return { removed: true }
  })
}
