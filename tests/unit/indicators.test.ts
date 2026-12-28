import { expect, it, describe } from 'vitest'
import { calculate, summarize, periods, type Indicator } from '@shared/indicators'
import type { Candle } from '@shared'
const rows: Candle[] = Array.from({ length: 120 }, (_, i) => ({
  time: 86400 * i,
  open: i + 1,
  close: i + 1,
  low: i + 0.5,
  high: i + 1.5,
  volume: i + 1,
  closed: true,
}))
function last(k: Indicator, n: number = periods[k]) {
  return calculate(k, rows, '1D', n)[0].at(-1)!.value
}
describe('Technical analysis', () => {
  it('SMA uses an inclusive rolling window', () => expect(last('sma')).toBe(110.5))
  it('EMA starts with simple mean and continues recursively', () => {
    expect(last('ema')).toBeCloseTo(95.5, 8)
    const sample = rows.slice(0, 4)
    sample[3] = { ...sample[3], close: 9 }
    expect(calculate('ema', sample, '1D', 3)[0].map((x) => x.value)).toEqual([2, 5.5])
  })
  it('Wilder RSI accounts for no losses, flat data and a reversal', () => {
    expect(last('rsi')).toBe(100)
    expect(
      calculate(
        'rsi',
        rows.map((x) => ({ ...x, close: 2 })),
        '1D',
      )[0][0].value,
    ).toBe(50)
    const flips = rows.slice(0, 4)
    flips[3] = { ...flips[3], close: 2 }
    expect(calculate('rsi', flips, '1D', 2)[0].at(-1)?.value).toBe(50)
  })
  it('MACD line and signal agree on a ramp', () => {
    const line = calculate('macd', rows, '1D')
    expect(line.map((x) => x.at(-1)?.value)).toEqual([7, 7, 0])
    expect(line[1][0].time).toBe(33 * 86400)
  })
  it('Bollinger uses population standard deviation', () => {
    const [, high, low] = calculate('bands', rows, '1D', 3)
    expect(high[0].value).toBeCloseTo(2 + 2 * Math.sqrt(2 / 3))
    expect(low[0].value).toBeCloseTo(2 - 2 * Math.sqrt(2 / 3))
  })
  it('ATR includes overnight gaps', () => expect(calculate('atr', rows, '1D', 2)[0][0].value).toBe(1.25))
  it('VWAP weights typical prices by actual base units', () =>
    expect(calculate('vwap', rows, '1D', 2)[0][0].value).toBeCloseTo(5 / 3))
  it('volume mean', () => expect(last('volumeMA', 3)).toBe(119))
  it('relative volume excludes the current bar from denominator', () =>
    expect(last('relativeVolume', 3)).toBeCloseTo(120 / 118))
  it('volatility uses annualized sample standard deviation of log returns', () =>
    expect(calculate('volatility', rows, '1D', 2)[0][0].value).toBeCloseTo(
      (Math.log(2) - Math.log(1.5)) * Math.sqrt(365 / 2) * 100,
    ))
  it('uses completed bars only and does not fill missing warmups', () => {
    expect(summarize([...rows, { ...rows[119], close: 6000, closed: false }], '1D')).toEqual(
      summarize(rows, '1D'),
    )
    expect(summarize(rows.slice(0, 1), '1D').rsi).toBeNull()
    expect(
      calculate(
        'relativeVolume',
        rows.map((r) => ({ ...r, volume: 0 })),
        '1D',
      )[0],
    ).toHaveLength(0)
  })
})
