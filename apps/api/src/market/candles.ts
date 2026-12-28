import { readFileSync } from 'node:fs'
import type { Candle, Feed, Interval, Selection } from '@shared'
import type { ArchiveTicker } from './types'
import type { Network, Packet } from './network'
import { failure, hasArchive, now } from './universe'
import { change, source, symbolOf } from './spot'
import { epoch, exchangeRows, invalid, list, millis, nonnegative, obj, positive } from './validate'

import { seconds, endOf } from '@shared/time'
export { endOf }
const DAY = 86400
export function startOf(time: number, frame: Interval) {
  if (frame === '1M') {
    const date = new Date(time * 1000)
    return Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), 1) / 1000
  }
  const shift = frame === '1W' ? 3 * DAY : 0 // ISO week starts on Monday
  return Math.floor((time + shift) / seconds[frame]) * seconds[frame] - shift
}
function sourceFrame(s: Selection): Interval {
  if (s.provider === 'coinbase' && s.interval === '4h') return '1h'
  if (['1W', '1M'].includes(s.interval) && !['binance', 'okx', 'gate'].includes(s.provider)) return '1D'
  return s.interval
}
export function candleUrl(s: Selection, before?: number) {
  const id = symbolOf(s)
  const frame = sourceFrame(s)
  const step = frame === '1M' ? 0 : seconds[frame]
  const root = source(s)
  const until = before ?? now()
  const limit = 1000
  switch (s.provider) {
    case 'coinbase':
      return (
        root +
        'candles?granularity=' +
        step +
        (before ? '&start=' + Math.max(0, until - step * 299) + '&end=' + (until - 1) : '')
      )
    case 'kraken':
      return root + 'OHLC?pair=' + id + '&interval=' + step / 60
    case 'binance':
      return (
        root +
        'klines?symbol=' +
        id +
        '&interval=' +
        (frame === '1M' ? '1M' : frame.toLowerCase()) +
        '&limit=' +
        limit +
        (before ? '&endTime=' + (before * 1000 - 1) : '')
      )
    case 'gate': {
      // Gate v4 uses 7d for Monday UTC and 30d for a calendar month.
      // A bounded request cannot also supply limit.
      const interval = frame === '1W' ? '7d' : frame === '1M' ? '30d' : frame.toLowerCase()
      const endpoint = root + 'candlesticks?currency_pair=' + id + '&interval=' + interval
      if (!before) return endpoint + '&limit=1000'
      const date = new Date(before * 1000)
      const from =
        frame === '1M'
          ? Date.UTC(date.getUTCFullYear(), date.getUTCMonth() - 990, 1) / 1000
          : before - 990 * step
      return endpoint + '&from=' + Math.max(1, from) + '&to=' + (before - 1)
    }
    case 'okx': {
      const bar = frame.endsWith('h')
        ? frame.toUpperCase()
        : ['1D', '1W', '1M'].includes(frame)
          ? frame + 'utc'
          : frame
      return (
        root +
        (before ? 'history-' : '') +
        'candles?instId=' +
        id +
        '&bar=' +
        bar +
        '&limit=' +
        (before ? 100 : 300) +
        (before ? '&after=' + before * 1000 : '')
      )
    }
    case 'kucoin': {
      const type = frame.replace('m', 'min').replace('h', 'hour').replace('D', 'day')
      return (
        root +
        'candles?type=' +
        type +
        '&symbol=' +
        id +
        '&startAt=' +
        Math.max(0, until - step * 1499) +
        '&endAt=' +
        (before ? before - 1 : until)
      )
    }
    case 'bitstamp':
      return root + 'ohlc/' + id + '/?step=' + step + '&limit=1000' + (before ? '&end=' + (before - 1) : '')
    default:
      throw invalid()
  }
}
function candle(record: unknown, provider: string, frame: Interval, asOf: number): Candle {
  const raw = provider === 'bitstamp' ? obj(record) : null
  const row = raw ? [raw.timestamp, raw.open, raw.high, raw.low, raw.close, raw.volume] : list(record)
  const ms = provider === 'okx' || provider === 'binance'
  const t = ms ? millis(row[0]) : epoch(row[0])
  if (positive(row[0]) !== t * (ms ? 1000 : 1)) throw invalid('Misaligned candle timestamp')
  const [o, h, l, c, v] =
    provider === 'gate'
      ? [5, 3, 4, 2, 6]
      : provider === 'coinbase'
        ? [3, 2, 1, 4, 5]
        : provider === 'kucoin'
          ? [1, 3, 4, 2, 5]
          : provider === 'kraken'
            ? [1, 2, 3, 4, 6]
            : [1, 2, 3, 4, 5]
  const open = positive(row[o]),
    high = positive(row[h]),
    low = positive(row[l]),
    close = positive(row[c]),
    volume = nonnegative(row[v])
  if (
    t !== startOf(t, frame) ||
    t > asOf + 2 ||
    high < Math.max(open, close) ||
    low > Math.min(open, close)
  )
    throw invalid('Invalid OHLC range or timestamp')
  if (provider === 'gate' && !['true', 'false', true, false].includes(row[7] as string | boolean))
    throw invalid('Invalid Gate close flag')
  const closed =
    endOf(t, frame) <= asOf &&
    (provider !== 'okx' || row[8] === '1') &&
    (provider !== 'gate' || row[7] === 'true' || row[7] === true)
  return { time: t, open, high, low, close, volume, closed }
}
function gaps(rows: Candle[], frame: Interval) {
  return rows.reduce((n, row, i) => (i && row.time !== endOf(rows[i - 1].time, frame) ? n + 1 : n), 0)
}
// Never pad missing bars. A partial first/last period is omitted unless the last
// candle is still forming, so indicators always use complete aggregates.
export function aggregate(rows: Candle[], from: Interval, to: Interval, asOf: number) {
  if (from === to) return rows
  const buckets = new Map<number, Candle[]>()
  for (const row of rows) {
    const start = startOf(row.time, to)
    const arr = buckets.get(start) ?? []
    arr.push(row)
    buckets.set(start, arr)
  }
  const out: Candle[] = []
  for (const [time, group] of buckets) {
    const last = group.at(-1)!
    const until = endOf(time, to)
    if (time !== group[0].time || gaps(group, from) || endOf(last.time, from) < Math.min(asOf, until))
      continue
    const closed = until <= asOf && last.closed
    if (until <= asOf && !closed) continue
    out.push({
      time,
      open: group[0].open,
      high: Math.max(...group.map((x) => x.high)),
      low: Math.min(...group.map((x) => x.low)),
      close: last.close,
      volume: group.reduce((a, b) => a + b.volume, 0),
      closed,
    })
  }
  return out
}
function quality(rows: Candle[], frame: Interval, origin: string) {
  const missing = gaps(rows, frame)
  return (
    origin +
    ' · ' +
    (missing ? missing + ' gap(s)' : 'continuous') +
    ' · ' +
    (rows.at(-1)?.closed === false ? 'latest forming' : 'completed only')
  )
}
export function candlesOf(s: Selection, p: Packet, before?: number): Feed<Candle[]> {
  const frame = sourceFrame(s)
  const raw =
    s.provider === 'bitstamp'
      ? list(obj(obj(p.value).data).ohlc)
      : exchangeRows(s.provider, p.value, symbolOf(s))
  const until = Math.min(p.received, p.observed ?? p.received)
  const dedup = new Map<number, Candle>()
  let duplicates = 0
  for (const row of raw) {
    const value = candle(row, s.provider, frame, until)
    if (before && value.time >= before) continue
    if (dedup.has(value.time)) duplicates++
    dedup.set(value.time, value)
  }
  const sorted = [...dedup.values()].sort((a, b) => a.time - b.time)
  const data = aggregate(sorted, frame, s.interval, until)
  const last = data.at(-1)
  if (!last && !before) throw invalid('No candles available for this interval')
  const observedAt = last ? Math.min(endOf(last.time, s.interval), until) : until
  const live = !!p.observed && p.observed <= p.received + 2 && p.received - observedAt <= 15
  return {
    meta: {
      ...s,
      url: p.url,
      observedAt,
      retrievedAt: p.received,
      status: before ? 'HISTORICAL' : live ? 'LIVE' : 'DELAYED',
      quality:
        quality(data, s.interval, frame === s.interval ? 'OHLCV' : 'Aggregated from ' + frame) +
        (frame !== s.interval && gaps(sorted, frame)
          ? ' · ' + gaps(sorted, frame) + ' source gap(s)'
          : '') +
        (duplicates ? ' · ' + duplicates + ' duplicate(s) discarded' : ''),
    },
    data,
  }
}
export async function fetchCandles(
  net: Network,
  s: Selection,
  before: number | undefined,
  signal: AbortSignal,
) {
  return candlesOf(s, await net.read(s.provider, candleUrl(s, before), signal), before)
}

const archives = new Map<string, Candle[]>()
function daily(s: Selection) {
  if (!hasArchive(s)) throw failure('No OpenTape archive for this pair and exchange', 404)
  const found = archives.get(s.base)
  if (found) return found
  // hasArchive verifies the base is in the fixed OpenTape universe.
  const raw = JSON.parse(readFileSync('vendor/opentape/lab/prices/' + s.base + '.json', 'utf8')) as unknown
  const rows = list(raw).map((r) => candle(r, 'opentape', '1D', now()))
  if (rows.length < 2 || gaps(rows, '1D') || !rows.at(-1)?.closed) throw invalid('Invalid OpenTape history')
  archives.set(s.base, rows)
  return rows
}
function archiveMeta(s: Selection, observedAt: number, reason?: string) {
  return {
    ...s,
    url:
      'https://github.com/nekt0/free-trading-apis/blob/fa9155f20717bc8382214d716fb40b324f8e7105/lab/prices/' +
      s.base +
      '.json',
    observedAt,
    retrievedAt: now(),
    status: 'HISTORICAL' as const,
    quality: 'OpenTape · verified UTC daily closes',
    reason,
  }
}
export function archiveTicker(s: Selection, reason?: string): Feed<ArchiveTicker> {
  const rows = daily(s)
  const last = rows.at(-1)!
  return {
    meta: archiveMeta({ ...s, interval: '1D' }, last.time + DAY, reason),
    data: {
      last: last.close,
      bid: null,
      ask: null,
      high: last.high,
      low: last.low,
      volume: last.volume,
      changePct: change(last.close, rows.at(-2)!.close),
      spark: rows.slice(-24).map((r) => r.close),
    },
  }
}
export function canArchiveCandles(s: Selection) {
  return hasArchive(s) && ['1D', '1W', '1M'].includes(s.interval)
}
export function archiveCandles(s: Selection, before?: number, reason?: string): Feed<Candle[]> {
  if (!canArchiveCandles(s))
    throw failure('OpenTape includes daily prices only for the original venue', 404)
  const all = daily(s)
  const data = aggregate(all, '1D', s.interval, now())
    .filter((r) => !before || r.time < before)
    .slice(-1000)
  const last = data.at(-1)
  const meta = archiveMeta(s, last ? endOf(last.time, s.interval) : all[0].time, reason)
  meta.quality = quality(data, s.interval, 'OpenTape · UTC daily prices')
  return { meta, data }
}
