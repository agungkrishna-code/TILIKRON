import type { Interval, Meta, Selection, Quote } from '@shared'

export type Row = [number, number, number, number, number, number]
export const strategies = ['meridian', 'channel', 'nightweave', 'orbit', 'pulse', 'vector'] as const
export type Strategy = (typeof strategies)[number]
export const names: Record<Strategy, string> = {
  meridian: 'Meridian',
  channel: 'Horizon',
  nightweave: 'Nightweave',
  orbit: 'Orbit',
  pulse: 'Pulse',
  vector: 'Vector',
}
export const defaults = {
  capital: 10000,
  days: 1095,
  fee: 10,
  exitMode: 'scale' as 'scale' | 'classic',
  allocation: 50,
  stop: 8,
  slippage: 5,
  target: 5,
  trim: 75,
}
export type Execution = typeof defaults
export const limits = {
  capital: [100, 1000000],
  fee: [0, 200],
  allocation: [1, 100],
  stop: [1, 50],
  slippage: [0, 200],
  target: [1, 100],
  trim: [1, 99],
} as const
export const durations = [30, 90, 180, 365, 730, 1095]
export const horizons = [1, 7, 30, 90, 365]
export const day = 86400
export const seconds: Record<Interval, number> = {
  '1m': 60,
  '5m': 300,
  '15m': 900,
  '1h': 3600,
  '4h': 14400,
  '1D': day,
  '1W': 7 * day,
  '1M': 0,
}
export function after(time: number, interval: Interval) {
  if (interval !== '1M') return time + seconds[interval]
  const d = new Date(time * 1000)
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1) / 1000
}
export function iso(time: number, interval: Interval) {
  return new Date(time * 1000)
    .toISOString()
    .slice(0, seconds[interval] >= day || interval === '1M' ? 10 : 16)
    .replace('T', ' ')
}

export type Archive = {
  symbol: string
  name: string
  quote: Quote
  provider: string
  count: number
  end: number
}
export type Parameters = Record<string, number>
export const periods: Record<Strategy, Parameters> = {
  meridian: { momentum: 6, deviation: 24, trend: 50 },
  channel: { high: 55, low: 20 },
  nightweave: { band: 20, trend: 100, hold: 10 },
  orbit: { fast: 20, slow: 100 },
  pulse: { breakout: 20, volume: 20, exit: 10, hold: 20 },
  vector: { fast: 20, slow: 100, reclaim: 10 },
}
export type Experiment = {
  periodMode: 'bars' | 'duration'
  parameters: Partial<Record<Strategy, Parameters>>
}
export type Config = Execution &
  Experiment & {
    mode: 'opentape' | 'experimental'
    ids: Strategy[]
    symbol: string
    selection: Selection
    pages: number
  }
export type Plan = { params: Parameters; warmup: number }
export function plan(id: Strategy, c: Config): Plan | null {
  const original = c.mode === 'opentape'
  const duration = !original && c.periodMode === 'duration'
  const width = seconds[c.selection.interval]
  const params: Parameters = {}
  for (const [k, n] of Object.entries(periods[id])) {
    const length = original ? n : duration ? (n * day) / width : (c.parameters[id]?.[k] ?? n)
    if (!Number.isInteger(length)) return null
    params[k] = length
  }
  // Extra bar for comparisons excluding today's price and for lagged averages.
  const required = {
    meridian: Math.max(params.deviation + 1, params.momentum + 1, params.trend),
    channel: Math.max(params.high, params.low) + 1,
    nightweave: Math.max(params.band, params.trend),
    orbit: Math.max(params.slow, params.fast),
    pulse: Math.max(params.breakout + 1, params.volume + 1, params.exit),
    vector: Math.max(params.fast, params.slow, params.reclaim + 1),
  }[id]
  return { params, warmup: Math.max(100, required) }
}
export type Preflight = {
  meta: Meta
  available: number
  maximum: number
  warmup: number
  required: number
  valid: boolean
  irregular: boolean
  gap: boolean
  from: string | null
  to: string | null
  fingerprint: string
}
export type RawTrade = {
  index: number
  entry: string
  priceIn: number
  units: number
  partialDate: string | null
  partialPrice: number | null
  exit: string
  finalPrice: number
  priceOut: number
  profit: number
  reason: 'close stop' | 'signal' | 'end of window'
}
export type Trade = RawTrade & {
  entryBar: number
  exitBar: number
  partialUnits: number
  fees: number
  slippage: number
  returnPct: number
  held: number
}
export type RawResult = {
  id: Strategy
  profit: number
  net: number
  drawdown: number
  costs: number
  win: number
  exposed: number
  trades: RawTrade[]
  curve: number[]
  hold: number
}
export type Metrics = {
  final: number
  annualized: number | null
  sharpe: number | null
  sortino: number | null
  profitFactor: number | null
  losses: number
  winRate: number | null
  lossRate: number | null
  avgWin: number | null
  avgLoss: number | null
  fees: number
  slippage: number
  exposure: number
  best: number | null
  worst: number | null
  avgHeld: number | null
  withoutBest: number | null
  bestShare: number | null
  excess: number
}
export type Scenario = {
  from: string
  to: string
  profit: number
  net: number
  drawdown: number
  trades: number
}
export type Evaluation = {
  inSample: Scenario
  outSample: Scenario
  walk: { train: Scenario; test: Scenario }[]
  fees: Scenario
  delay: Scenario
  friction: Scenario[]
}
export type StrategyResult = Omit<RawResult, 'trades'> & {
  trades: Trade[]
  metrics: Metrics
  drawdowns: number[]
  months: { month: string; net: number }[]
  evaluation: Evaluation
  params: Parameters
}
export type Run = {
  id: string
  savedAt: number
  meta: Meta
  config: Config
  from: string
  to: string
  fingerprint: string
  dates: string[]
  benchmark: number[]
  results: StrategyResult[]
}
export type Summary = Omit<Run, 'dates' | 'benchmark' | 'results'> & {
  results: (Pick<RawResult, 'id' | 'profit' | 'net' | 'drawdown' | 'hold' | 'win'> & { trades: number })[]
}
export type Release = { release: string; target: string; price: number; actual: number | null }
export type Outlook = {
  asOf: string
  target: string
  horizon: number
  price: number
  band: number
  lower: number
  upper: number
  from: string
  rows: number
  vol: number
  week: number
  month: number
  indicators: { mean200?: number; cycle: number | null; limit?: number; matched: number }
  count: number
  up: number
  nearest: { date: string; change: number }[]
  validation: {
    windows: number
    inside: number
    mae: number | null
    flat: number | null
    prior: number | null
    coverage: number | null
  }
  path: { day: number; low: number; mid: number; high: number }[]
  published: string
  next: string
  observed: number | null
  latest: number
  latestDay: string
  previous: Release[]
}
export type Snapshot = Release & { savedAt: number }
export type ForecastResult = Outlook & {
  symbol: string
  quote: Quote
  provider: string
  meta: Meta
  history: { date: string; price: number }[]
  savedAt: number
  snapshots: Snapshot[]
  fingerprint: string
}
