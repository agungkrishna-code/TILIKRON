/** Extended offline audit. Run separately from the regular Vitest suite. */
import assert from 'node:assert/strict'
import { upstream } from './opentape.ts'
import { calculate } from './performance.ts'
import { simulate } from './simulation.ts'
import {
  defaults,
  horizons,
  strategies,
  durations,
  type Config,
} from '../../../../packages/quant/contracts.ts'

const tape = await upstream
let forecasts = 0,
  backtests = 0,
  validationMissing = 0,
  worse = 0,
  difference = 0
for (const symbol of Object.keys(tape.coins)) {
  const rows = await tape.history(symbol, { offline: true })
  const venue = tape.venue(symbol)
  const provider = Object.keys(tape.venues).find((k) => tape.venues[k] === venue)!
  for (const horizon of horizons) {
    const a = tape.prediction(rows, horizon, 50, symbol),
      b = tape.prediction(rows, horizon, 80, symbol)
    if (a.validation.mae === null) validationMissing++
    else if (a.validation.flat !== null && a.validation.mae > a.validation.flat) worse++
    assert(
      a.path.every(
        (p, i) =>
          Number.isFinite(p.mid) &&
          p.mid === b.path[i].mid &&
          p.low <= p.mid &&
          p.high >= p.mid &&
          p.low >= b.path[i].low &&
          p.high <= b.path[i].high,
      ),
      symbol + '/' + horizon,
    )
    forecasts += 2
  }
  for (const exitMode of ['scale', 'classic'] as const)
    for (const days of durations.filter((d) => d + 100 <= rows.length)) {
      const c: Config = {
        ...defaults,
        exitMode,
        symbol,
        days,
        mode: 'opentape',
        ids: [...strategies],
        selection: { base: symbol, quote: venue.quote, provider, type: 'spot', interval: '1D' },
        periodMode: 'bars',
        parameters: {},
        pages: 1,
      }
      const actual = await calculate(c, rows)
      for (const r of actual.results) {
        const stress = simulate(rows, r.id, c)
        difference = Math.max(difference, Math.abs(r.profit - stress.profit))
        const divergence = r.curve.findIndex((p, i) => p !== stress.curve[i])
        assert.equal(
          divergence,
          -1,
          [symbol, r.id, days, exitMode, 'first mismatch', actual.dates[divergence - 1]].join('/'),
        )
        backtests++
      }
    }
}
console.log({ forecasts, validationMissing, worse, backtests, difference })
