import { createHash } from 'node:crypto'
import type { Meta, Selection } from '@shared'
import { after, day, iso, plan } from '../../../../packages/quant/contracts.ts'
import type { Archive, Config, Preflight, Row } from '../../../../packages/quant/contracts.ts'
import type { MarketService } from '../market'
import { upstream } from './opentape'
import { invalid } from './jobs'

export const now = () => Math.floor(Date.now() / 1000)
export const hash = (rows: Row[]) => createHash('sha256').update(JSON.stringify(rows)).digest('hex')
export type Data = { meta: Meta; rows: Row[]; gap: boolean }
export function instrument(a: Archive): Selection {
  return { provider: a.provider, base: a.symbol, quote: a.quote, type: 'spot', interval: '1D' }
}
export function match(s: Selection, m: Meta) {
  return (
    s.provider === m.provider &&
    s.base === m.base &&
    s.quote === m.quote &&
    s.type === m.type &&
    s.interval === m.interval
  )
}
const cache = new Map<string, Promise<Data>>()
export function archive(symbol: string) {
  async function load(): Promise<Data> {
    const u = await upstream
    if (!Object.hasOwn(u.coins, symbol)) throw invalid('Unsupported OpenTape asset')
    const venue = u.venue(symbol)
    const provider = Object.keys(u.venues).find((k) => u.venues[k] === venue)!
    const rows = await u.history(symbol, { offline: true })
    const meta: Meta = {
      provider,
      base: symbol,
      quote: venue.quote,
      type: 'spot',
      interval: '1D',
      status: 'HISTORICAL',
      url:
        'https://github.com/nekt0/free-trading-apis/blob/fa9155f20717bc8382214d716fb40b324f8e7105/lab/prices/' +
        symbol +
        '.json',
      observedAt: rows.at(-1)![0] + day,
      retrievedAt: now(),
      quality: 'OpenTape fa9155f · verified UTC daily candles',
    }
    return { meta, rows, gap: false }
  }
  if (!cache.has(symbol))
    cache.set(
      symbol,
      load().catch((e) => {
        cache.delete(symbol)
        throw e
      }),
    )
  return cache.get(symbol)!
}
export async function archives(): Promise<Archive[]> {
  const u = await upstream
  return Promise.all(
    Object.entries(u.coins).map(async ([symbol, name]) => {
      const { meta, rows } = await archive(symbol)
      return {
        symbol,
        name,
        quote: meta.quote,
        provider: meta.provider,
        count: rows.length,
        end: rows.at(-1)![0],
      }
    }),
  )
}
function validate(r: Row) {
  const [time, o, h, l, c, v] = r
  if (
    !r.every(Number.isFinite) ||
    !Number.isInteger(time) ||
    time <= 0 ||
    l <= 0 ||
    l > Math.min(o, c) ||
    h < Math.max(o, c) ||
    v < 0
  )
    throw invalid('Invalid OHLCV row')
}
export async function latest(market: MarketService, s: Selection, pages = 1): Promise<Data> {
  const collected = new Map<number, Row>()
  if (
    !market.instruments.some(
      (i) =>
        i.base === s.base &&
        i.provider === s.provider &&
        i.quote === s.quote &&
        i.type === s.type &&
        i.intervals.includes(s.interval),
    )
  ) {
    throw invalid('Unsupported instrument or interval')
  }
  let meta: Meta | undefined, before: number | undefined
  for (let i = 0; i < pages; i++) {
    const feed = await market.candles(s, before)
    const current = { ...feed.meta, interval: feed.meta.interval ?? s.interval }
    if (!match(s, current)) throw invalid('Returned candles do not match selected market')
    meta ??= current
    let oldest = before ?? Infinity
    for (const candle of feed.data) {
      if (!candle.closed || after(candle.time, s.interval) > now() || (before && candle.time >= before))
        continue
      const row: Row = [candle.time, candle.open, candle.high, candle.low, candle.close, candle.volume]
      validate(row)
      oldest = Math.min(oldest, candle.time)
      collected.set(candle.time, row)
    }
    if (oldest === before || !Number.isFinite(oldest) || collected.size >= 20000) break
    before = oldest
  }
  if (!meta || !collected.size)
    throw invalid('No completed candles for this market. Try 1D or OpenTape.', 422)
  const all = [...collected.values()].sort((a, b) => a[0] - b[0])
  let start = all.length - 1
  while (start > 0 && after(all[start - 1][0], s.interval) === all[start][0]) start--
  const rows = all.slice(start)
  const closedMeta: Meta = {
    ...meta,
    observedAt: after(rows.at(-1)![0], s.interval),
    status: 'HISTORICAL',
    quality: meta.quality + ' · ' + meta.status + ' feed · completed historical candles only',
  }
  return { meta: closedMeta, rows, gap: start > 0 }
}
export function preflight(data: Data, c: Config): Preflight {
  const { meta, rows, gap } = data
  const plans = c.ids.map((id) => plan(id, c))
  const irregular = plans.includes(null)
  const warmup = Math.max(...plans.map((p) => p?.warmup ?? 0))
  const required = c.days + warmup,
    available = rows.length,
    valid = !irregular && available >= required
  return {
    meta,
    available,
    maximum: Math.max(0, available - warmup),
    warmup,
    required,
    valid,
    gap,
    irregular,
    from: valid ? iso(rows[available - c.days][0], c.selection.interval) : null,
    to: iso(rows.at(-1)![0], c.selection.interval),
    fingerprint: hash(rows),
  }
}
