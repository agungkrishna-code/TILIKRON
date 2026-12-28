import type { Candle, Interval } from './index'
export const periods = {
  sma: 20,
  ema: 50,
  rsi: 14,
  macd: 12,
  bands: 20,
  atr: 14,
  vwap: 20,
  volumeMA: 20,
  volatility: 30,
  relativeVolume: 20,
}
export type Indicator = keyof typeof periods
export const labels: Record<Indicator, string> = {
  sma: 'SMA',
  ema: 'EMA',
  rsi: 'RSI',
  macd: 'MACD',
  bands: 'Bollinger Bands',
  atr: 'ATR',
  vwap: 'VWAP',
  volumeMA: 'Volume MA',
  volatility: 'Historical volatility',
  relativeVolume: 'Relative volume',
}
export const perYear: Record<Interval, number> = {
  '1m': 525600,
  '5m': 105120,
  '15m': 35040,
  '1h': 8760,
  '4h': 2190,
  '1D': 365,
  '1W': 365 / 7,
  '1M': 12,
}
type Curve = (number | null)[]
function avg(values: number[]) {
  return values.reduce((a, b) => a + b, 0) / values.length
}
function spread(a: number[], ddof = 0) {
  const m = avg(a)
  return Math.sqrt(a.reduce((s, x) => s + (x - m) ** 2, 0) / (a.length - ddof))
}
function rolling(v: number[], n: number, fn: (a: number[]) => number = avg): Curve {
  return v.map((_, i) => (i < n - 1 ? null : fn(v.slice(i + 1 - n, i + 1))))
}
export function ema(v: number[], n: number, alpha = 2 / (n + 1)): Curve {
  let last = 0
  return v.map((x, i) => {
    if (i < n - 1) return null
    last = i === n - 1 ? avg(v.slice(0, n)) : last + alpha * (x - last)
    return last
  })
}
export type Point = { time: number; value: number }
export function calculate(
  key: Indicator,
  candles: Candle[],
  interval: Interval,
  n: number = periods[key],
): Point[][] {
  if (!Number.isInteger(n) || n < 2 || n > 5000) throw new RangeError('Period must be 2–5000')
  const rows = candles.filter((c) => c.closed),
    c = rows.map((x) => x.close),
    v = rows.map((x) => x.volume)
  const deltas = c.slice(1).map((x, i) => x - c[i])
  let curves: Curve[]
  switch (key) {
    case 'sma':
      curves = [rolling(c, n)]
      break
    case 'ema':
      curves = [ema(c, n)]
      break
    case 'rsi': {
      const gains = ema(
          deltas.map((x) => Math.max(x, 0)),
          n,
          1 / n,
        ),
        loss = ema(
          deltas.map((x) => Math.max(-x, 0)),
          n,
          1 / n,
        )
      curves = [
        [
          null,
          ...gains.map((g, i) =>
            g === null ? null : loss[i] === 0 ? (g === 0 ? 50 : 100) : (100 * g) / (g + loss[i]!),
          ),
        ],
      ]
      break
    }
    case 'macd': {
      const fast = ema(c, n),
        slow = ema(c, n + 14)
      const line = slow.map((x, i) => (x === null ? null : fast[i]! - x))
      const signal = [...Array<null>(n + 13).fill(null), ...ema(line.slice(n + 13) as number[], 9)]
      curves = [line, signal, line.map((x, i) => (signal[i] == null ? null : x! - signal[i]!))]
      break
    }
    case 'bands': {
      const m = rolling(c, n),
        dev = rolling(c, n, (a) => spread(a))
      curves = [
        m,
        m.map((x, i) => (x == null ? null : x + 2 * dev[i]!)),
        m.map((x, i) => (x == null ? null : x - 2 * dev[i]!)),
      ]
      break
    }
    case 'atr':
      curves = [
        ema(
          rows.map(({ high, low }, i) => Math.max(high, c[i - 1] ?? high) - Math.min(low, c[i - 1] ?? low)),
          n,
          1 / n,
        ),
      ]
      break
    case 'vwap': {
      const money = rolling(
        rows.map((r) => ((r.high + r.low + r.close) / 3) * r.volume),
        n,
      )
      curves = [rolling(v, n).map((x, i) => (x ? money[i]! / x : null))]
      break
    }
    case 'volumeMA':
      curves = [rolling(v, n)]
      break
    case 'relativeVolume': {
      const ma = rolling(v, n)
      curves = [v.map((x, i) => (ma[i - 1] ? x / ma[i - 1]! : null))]
      break
    }
    case 'volatility':
      curves = [
        [
          null,
          ...rolling(
            c.slice(1).map((x, i) => Math.log(x / c[i])),
            n,
            (a) => spread(a, 1) * Math.sqrt(perYear[interval]) * 100,
          ),
        ],
      ]
      break
  }
  return curves.map((curve) =>
    curve.flatMap((value, i) =>
      value != null && Number.isFinite(value) ? [{ time: rows[i].time, value }] : [],
    ),
  )
}
export function summarize(candles: Candle[], interval: Interval) {
  const rows = candles.filter((c) => c.closed)
  const value = (k: Indicator) => calculate(k, rows, interval)[0].at(-1)?.value ?? null
  const recent = rows.slice(-30),
    last = recent.at(-1)?.close
  const sma = value('sma'),
    ema = value('ema'),
    volatility = value('volatility')
  const trend =
    !last || !sma || !ema
      ? null
      : last > sma && sma > ema
        ? 'up'
        : last < sma && sma < ema
          ? 'down'
          : 'sideways'
  return {
    sma,
    ema,
    rsi: value('rsi'),
    macd: value('macd'),
    atr: value('atr'),
    vwap: value('vwap'),
    volatility,
    relativeVolume: value('relativeVolume'),
    distanceHigh:
      last && recent.length === 30 ? (last / Math.max(...recent.map((x) => x.high)) - 1) * 100 : null,
    distanceLow:
      last && recent.length === 30 ? (last / Math.min(...recent.map((x) => x.low)) - 1) * 100 : null,
    trend,
  }
}
