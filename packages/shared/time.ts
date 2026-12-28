import type { Interval, Candle } from './index'
export const seconds = {
  '1m': 60,
  '5m': 300,
  '15m': 900,
  '1h': 3600,
  '4h': 14400,
  '1D': 86400,
  '1W': 7 * 86400,
}
export function endOf(time: number, frame: Interval) {
  if (frame !== '1M') return time + seconds[frame]
  const date = new Date(time * 1000)
  return Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 1) / 1000
}
export function belongsTo(bar: Candle, interval: Interval, observedAt: number) {
  return !bar.closed && bar.time <= observedAt && observedAt < endOf(bar.time, interval)
}
