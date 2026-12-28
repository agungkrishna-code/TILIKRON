import type { Feed, MarketTicker, MarketTrade, OrderBook, Selection } from '@shared'
import { Network, type Packet } from './network'
import { identity, now } from './universe'
import {
  epoch,
  exchangeRows,
  invalid,
  iso,
  label,
  list,
  millis,
  nonnegative,
  nullable,
  num,
  obj,
  pairResult,
  positive,
} from './validate'

export const symbolOf = ({ base, quote, provider }: Selection) => {
  if (provider === 'kraken') return (base === 'BTC' ? 'XBT' : base) + quote
  if (provider === 'bitstamp') return (base + quote).toLowerCase()
  if (provider === 'binance') return base + quote
  if (provider === 'gate') return base + '_' + quote
  return base + '-' + quote
}
export function source(s: Selection) {
  const id = symbolOf(s)
  switch (s.provider) {
    case 'kraken':
      return 'https://api.kraken.com/0/public/'
    case 'coinbase':
      return 'https://api.exchange.coinbase.com/products/' + id + '/'
    case 'binance':
      return 'https://data-api.binance.vision/api/v3/'
    case 'gate':
      return 'https://api.gateio.ws/api/v4/spot/'
    case 'bitstamp':
      return 'https://www.bitstamp.net/api/v2/'
    case 'okx':
      return 'https://www.okx.com/api/v5/market/'
    case 'kucoin':
      return 'https://api.kucoin.com/api/v1/market/'
    default:
      throw invalid('Unknown spot source')
  }
}
function path(s: Selection, kind: 'ticker' | 'orderbook' | 'trades') {
  const id = symbolOf(s)
  const paths: Record<string, string[]> = {
    coinbase: ['ticker', 'book?level=2', 'trades?limit=50'],
    kraken: ['Ticker?pair=' + id, 'Depth?pair=' + id + '&count=20', 'Trades?pair=' + id + '&count=50'],
    binance: [
      'ticker/24hr?symbol=' + id,
      'depth?symbol=' + id + '&limit=20',
      'trades?symbol=' + id + '&limit=50',
    ],
    gate: [
      'tickers?currency_pair=' + id,
      'order_book?currency_pair=' + id + '&limit=20',
      'trades?currency_pair=' + id + '&limit=50',
    ],
    bitstamp: ['ticker/' + id + '/', 'order_book/' + id + '/', 'transactions/' + id + '/?time=hour'],
    okx: ['ticker?instId=' + id, 'books?instId=' + id + '&sz=20', 'trades?instId=' + id + '&limit=50'],
    kucoin: ['stats?symbol=' + id, 'orderbook/level2_20?symbol=' + id, 'histories?symbol=' + id],
  }
  return source(s) + paths[s.provider][['ticker', 'orderbook', 'trades'].indexOf(kind)]
}
export function snapshot<T>(
  s: Selection,
  url: string,
  data: T,
  observed: number | null,
  retrievedAt = now(),
  quality = 'Exchange snapshot',
): Feed<T> {
  // A request finishing now is not evidence of a current observation.
  const observedAt = observed ?? retrievedAt
  const fresh = !!observed && retrievedAt - observed <= 15 && observed <= retrievedAt + 2
  return {
    meta: {
      ...identity(s),
      url,
      observedAt,
      retrievedAt,
      status: fresh ? 'LIVE' : 'DELAYED',
      quality: observed ? quality : 'Observation time unavailable · retrieval time shown',
      reason: fresh
        ? undefined
        : observed
          ? 'Outside freshness window'
          : 'Observation timestamp unavailable',
    },
    data,
  }
}
export function checkedTicker(data: MarketTicker) {
  if ((data.ask && data.bid && data.ask < data.bid) || (data.high && data.low && data.low > data.high))
    throw invalid('Invalid bid/ask or daily range')
  return data
}
export function change(last: number, open: unknown) {
  const n = nullable(open, nonnegative)
  return n ? (last / n - 1) * 100 : null
}
export function tickerOf(s: Selection, p: Packet, stats?: Packet): Feed<MarketTicker> {
  const venue = s.provider,
    id = symbolOf(s)
  if (venue === 'gate' && list(p.value).length !== 1) throw invalid('Expected a single Gate ticker')
  const r = venue === 'gate' ? obj(list(p.value)[0]) : pairResult(venue, p.value, id)
  let observed: number | null
  let data: MarketTicker
  switch (venue) {
    case 'coinbase': {
      const last = positive(r.price)
      const a = stats ? obj(stats.value) : {}
      observed = iso(r.time)
      data = {
        last,
        bid: nullable(r.bid, positive),
        ask: nullable(r.ask, positive),
        changePct: change(last, a.open),
        high: nullable(a.high, positive),
        low: nullable(a.low, positive),
        volume: nullable(r.volume, nonnegative),
      }
      break
    }
    case 'kraken': {
      observed = p.observed
      // REST "o" starts at UTC midnight, not 24h before the snapshot.
      data = {
        last: positive(list(r.c)[0]),
        bid: positive(list(r.b)[0]),
        ask: positive(list(r.a)[0]),
        high: positive(list(r.h)[1]),
        low: positive(list(r.l)[1]),
        volume: nonnegative(list(r.v)[1]),
        changePct: null,
      }
      break
    }
    case 'binance': {
      if (r.symbol !== id) throw invalid('Ticker symbol mismatch')
      observed = millis(r.closeTime)
      data = {
        last: positive(r.lastPrice),
        bid: positive(r.bidPrice),
        ask: positive(r.askPrice),
        high: positive(r.highPrice),
        low: positive(r.lowPrice),
        volume: nonnegative(r.volume),
        changePct: num(r.priceChangePercent),
      }
      break
    }
    case 'gate': {
      if (r.currency_pair !== id) throw invalid('Gate ticker symbol mismatch')
      observed = p.observed
      data = {
        last: positive(r.last),
        bid: nullable(r.highest_bid, positive),
        ask: nullable(r.lowest_ask, positive),
        high: positive(r.high_24h),
        low: positive(r.low_24h),
        volume: nonnegative(r.base_volume),
        changePct: num(r.change_percentage),
      }
      break
    }
    case 'okx': {
      if (r.instId !== id) throw invalid('Ticker symbol mismatch')
      observed = millis(r.ts)
      const last = positive(r.last)
      data = {
        last,
        bid: nullable(r.bidPx, positive),
        ask: nullable(r.askPx, positive),
        high: nullable(r.high24h, positive),
        low: nullable(r.low24h, positive),
        volume: nullable(r.vol24h, nonnegative),
        changePct: change(last, r.open24h),
      }
      break
    }
    case 'kucoin': {
      if (r.symbol !== id) throw invalid('Ticker symbol mismatch')
      observed = millis(r.time)
      data = {
        last: positive(r.last),
        bid: nullable(r.buy, positive),
        ask: nullable(r.sell, positive),
        high: nullable(r.high, positive),
        low: nullable(r.low, positive),
        volume: nullable(r.vol, nonnegative),
        changePct: r.changeRate == null ? null : num(r.changeRate) * 100,
      }
      break
    }
    default: {
      observed = epoch(r.timestamp)
      const last = positive(r.last)
      data = {
        last,
        bid: nullable(r.bid, positive),
        ask: nullable(r.ask, positive),
        high: nullable(r.high, positive),
        low: nullable(r.low, positive),
        volume: nullable(r.volume, nonnegative),
        changePct: nullable(r.percent_change_24),
      }
    }
  }
  return snapshot(
    s,
    p.url,
    checkedTicker(data),
    observed,
    p.received,
    venue === 'kraken' || venue === 'gate'
      ? 'HTTP Date · exchange snapshot'
      : stats
        ? 'Exchange ticker + 24h stats'
        : 'Exchange ticker',
  )
}
export async function fetchTicker(net: Network, s: Selection, signal: AbortSignal) {
  const [ticker, stats] = await Promise.all([
    net.read(s.provider, path(s, 'ticker'), signal),
    s.provider === 'coinbase'
      ? net.read('coinbase', source(s) + 'stats', signal).catch(() => undefined)
      : undefined,
  ])
  return tickerOf(s, ticker, stats)
}
function levels(input: unknown, direction: number): [number, number][] {
  const rows = list(input)
  if (!rows.length) throw invalid('Empty order book')
  const prices = new Set<number>()
  const sorted = rows.map((item) => {
    const row = list(item),
      price = positive(row[0])
    if (prices.has(price)) throw invalid('Duplicate order book level')
    prices.add(price)
    return [price, positive(row[1])] as [number, number]
  })
  return sorted.sort((a, b) => direction * (a[0] - b[0])).slice(0, 20)
}
export function bookOf(s: Selection, p: Packet): Feed<OrderBook> {
  const r = pairResult(s.provider, p.value, symbolOf(s))
  const bids = levels(r.bids, -1),
    asks = levels(r.asks, 1)
  if (bids[0][0] >= asks[0][0]) throw invalid('Crossed order book')
  const time =
    s.provider === 'gate'
      ? millis(r.update)
      : s.provider === 'okx'
        ? millis(r.ts)
        : s.provider === 'kucoin'
          ? millis(r.time)
          : s.provider === 'bitstamp'
            ? epoch(r.timestamp)
            : p.observed
  return snapshot(
    s,
    p.url,
    { bids, asks },
    time,
    p.received,
    'Full snapshot · base units' +
      (s.provider === 'gate'
        ? ' · exchange update'
        : ['coinbase', 'kraken', 'binance'].includes(s.provider)
          ? ' · HTTP Date'
          : ''),
  )
}
export async function fetchBook(net: Network, s: Selection, signal: AbortSignal) {
  return bookOf(s, await net.read(s.provider, path(s, 'orderbook'), signal))
}
function side(v: unknown, mirror = false): MarketTrade['side'] {
  if (v === 'buy' || v === 'b') return mirror ? 'sell' : 'buy'
  if (v === 'sell' || v === 's') return mirror ? 'buy' : 'sell'
  return 'unknown'
}
export function tradesOf(s: Selection, p: Packet): Feed<MarketTrade[]> {
  const id = symbolOf(s),
    venue = s.provider
  const data = exchangeRows(venue, p.value, id)
    .slice(0, 100)
    .map((row): MarketTrade => {
      if (venue === 'kraken') {
        const [price, size, time, direction] = list(row)
        return { price: positive(price), size: positive(size), time: epoch(time), side: side(direction) }
      }
      const r = obj(row),
        price = positive(r.px ?? r.price)
      switch (venue) {
        case 'coinbase':
          // Coinbase reports the side of the maker. Public API here uses taker side.
          return { price, size: positive(r.size), time: iso(r.time), side: side(r.side, true) }
        case 'binance':
          return {
            price,
            size: positive(r.qty),
            time: millis(r.time),
            side: r.isBuyerMaker === true ? 'sell' : r.isBuyerMaker === false ? 'buy' : 'unknown',
          }
        case 'bitstamp':
          return {
            price,
            size: positive(r.amount),
            time: epoch(r.date),
            side: String(r.type) === '0' ? 'buy' : String(r.type) === '1' ? 'sell' : 'unknown',
          }
        case 'gate':
          if (r.currency_pair !== id) throw invalid('Gate trade symbol mismatch')
          return { price, size: positive(r.amount), time: millis(r.create_time_ms), side: side(r.side) }
        case 'okx':
          if (r.instId !== id) throw invalid('Trade instrument mismatch')
          return { price, size: positive(r.sz), time: millis(r.ts), side: side(r.side) }
        case 'kucoin':
          return {
            price,
            size: positive(r.size),
            time: Math.floor(positive(r.time) / 1e9),
            side: side(label(r.side)),
          }
        default:
          throw invalid()
      }
    })
    .sort((a, b) => b.time - a.time)
    .slice(0, 50)
  if (!data.length) throw invalid('No recent trades')
  return snapshot(
    s,
    p.url,
    data,
    data[0].time,
    p.received,
    venue === 'gate' ? 'Recent trades · exchange side' : 'Recent trades · taker side',
  )
}
export async function fetchTrades(net: Network, s: Selection, signal: AbortSignal) {
  return tradesOf(s, await net.read(s.provider, path(s, 'trades'), signal))
}
