import { expect, it, describe } from 'vitest'
import { day, defaults, plan, strategies } from '../../../../packages/quant/contracts.ts'
import type { Config, Row } from '../../../../packages/quant/contracts.ts'
import { upstream } from './opentape'
import { calculate } from './performance'
import { signals, simulate } from './simulation'
import { archive, preflight } from './data'

const config: Config = {
  ...defaults,
  symbol: 'BTC',
  ids: [...strategies],
  selection: { provider: 'coinbase', base: 'BTC', quote: 'USD', type: 'spot', interval: '1D' },
  mode: 'opentape',
  pages: 1,
  periodMode: 'bars',
  parameters: {},
}
const reference = [
  ['meridian', 'BTC', 867, 1114.63],
  ['channel', 'ETH', 1055.67, 2408.15],
  ['nightweave', 'SOL', 688.08, 1384.71],
  ['orbit', 'BTC', 269.22, 2303.91],
  ['pulse', 'XRP', 2221.94, 12264.14],
  ['vector', 'ETH', 1195.61, 4422.21],
] as const

describe('OpenTape parity · 20 Dec 2023 – 18 Dec 2026', () => {
  it.each(reference)(
    '%s / %s agrees with both RESULTS.md exit modes',
    async (id, symbol, scale, classic) => {
      const { rows } = await archive(symbol)
      const tape = await upstream
      expect(tape.defaults).toEqual(defaults)
      for (const exitMode of ['scale', 'classic'] as const) {
        const c = { ...config, ids: [id], symbol, exitMode }
        const {
          dates,
          results: [r],
          benchmark,
        } = await calculate(c, rows)
        const source = tape.backtest(rows, id, c)
        const detailed = simulate(rows, id, c)
        expect(dates[0]).toBe('2023-12-20')
        expect(dates.at(-1)).toBe('2026-12-18')
        expect(r.profit).toBeCloseTo(exitMode === 'scale' ? scale : classic, 2)
        expect(r.profit).toBe(source.profit)
        expect(detailed.curve).toEqual(source.curve)
        expect(detailed.trades).toEqual(source.trades)
        expect(benchmark.at(-1)).toBeCloseTo(c.capital * (1 + source.hold), 8)
        expect(r.metrics.fees + r.metrics.slippage).toBeCloseTo(source.costs, 7)
        expect(r.metrics.final).toBeCloseTo(c.capital + r.trades.reduce((s, t) => s + t.profit, 0), 7)
        expect(Math.min(...r.drawdowns)).toBeCloseTo(-source.drawdown, 10)
        expect(r.months.reduce((a, m) => a * (1 + m.net), 1)).toBeCloseTo(1 + r.net, 9)
        expect(r.evaluation.inSample.to < r.evaluation.outSample.from).toBe(true)
        for (const w of r.evaluation.walk) expect(w.train.to < w.test.from).toBe(true)
      }
    },
  )
  it('compares six USDT strategies in two modes at identical prices and costs', async () => {
    const { rows } = await archive('BNB')
    const tape = await upstream
    for (const exitMode of ['classic', 'scale'] as const) {
      const c = { ...config, exitMode, symbol: 'BNB', fee: 37, slippage: 13, allocation: 87, trim: 23 }
      const { results } = await calculate(c, rows)
      for (const r of results) {
        const actual = simulate(rows, r.id, c)
        const expected = tape.backtest(rows, r.id, c)
        expect(actual.trades).toEqual(expected.trades)
        expect(actual.profit).toBeCloseTo(expected.profit, 7)
        expect(actual.curve).toEqual(expected.curve)
      }
    }
  })
})

const bars = (): Row[] => Array.from({ length: 130 }, (_, i) => [day * i, 100, 100, 100, 100, 10])
it('uses a strict breakout, fills next open, scales out once, closes after a gap and charges both sides', async () => {
  const rows = bars()
  rows[99] = [day * 99, 100, 110, 100, 110, 10]
  rows[100] = [day * 100, 120, 150, 120, 130, 10]
  rows[101] = [day * 101, 130, 170, 90, 98, 10]
  rows[102] = [day * 102, 80, 105, 80, 100, 10]
  const c = { ...config, days: 30, ids: ['channel'] as Config['ids'] }
  const {
    results: [r],
  } = await calculate(c, rows)
  const entry = 120 * 1.0005,
    units = 5000 / (entry * 1.001)
  expect(r.trades).toHaveLength(1)
  const t = r.trades[0]
  expect(t.priceIn).toBeCloseTo(entry)
  expect(t.units).toBeCloseTo(units)
  expect(t.partialUnits).toBeCloseTo(0.75 * units)
  expect(t.reason).toBe('close stop')
  expect(t.held).toBe(2)
  expect(t.finalPrice).toBeCloseTo(80 * 0.9995)
  expect(t.profit).toBeCloseTo(units * (0.75 * entry * 1.05 + 0.25 * 80) * 0.9995 * 0.999 - 5000, 8)
  expect(r.evaluation.delay.profit).not.toBe(t.profit)
  expect(r.metrics.annualized).toBeNull()
  expect(r.metrics.sharpe).toBeNull()
})
it('does not use future highs and requires a strict target cross', () => {
  const rows = bars()
  rows[99][2] = rows[99][4] = 101
  rows[100][2] = 105
  rows[101][2] = 106
  const c = { ...config, days: 30, slippage: 0 }
  expect(signals(rows, 'channel', c)[99].enter).toBe(true)
  expect(simulate(rows, 'channel', c).trades[0].partialDate).toBe(
    new Date(day * 101 * 1000).toISOString().slice(0, 10),
  )
  rows[101][2] = 100
  expect(signals(rows, 'channel', c)[99].enter).toBe(true)
  expect(simulate(rows, 'channel', c).trades[0].partialDate).toBeNull()
})
it('never fabricates ratios for constant prices', async () => {
  const { results } = await calculate({ ...config, days: 30 }, bars())
  for (const r of results) {
    expect(r.trades).toHaveLength(0)
    expect(r.metrics.profitFactor).toBeNull()
    expect(r.metrics.winRate).toBeNull()
    expect(r.metrics.best).toBeNull()
    expect(r.net).toBe(0)
  }
})
it('supports 55×15m, customized 96 bars and an exact 55 day window without silent rounding', async () => {
  const c: Config = {
    ...config,
    mode: 'experimental',
    ids: ['channel'],
    selection: { ...config.selection, interval: '15m' },
  }
  expect(plan('channel', c)?.params.high).toBe(55)
  c.parameters = { channel: { high: 96 } }
  expect(plan('channel', c)?.params.high).toBe(96)
  c.periodMode = 'duration'
  const p = plan('channel', c)!
  expect(p.params.high).toBe(5280)
  expect(p.warmup).toBe(5281)
  const check = preflight(await archive('BTC'), c)
  expect(check.valid).toBe(false)
  expect(check.required).toBe(p.warmup + 1095)
  c.selection.interval = '1W'
  expect(plan('channel', c)).toBeNull()
})
