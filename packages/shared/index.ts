export const intervals = ['1m', '5m', '15m', '1h', '4h', '1D', '1W', '1M'] as const
export type Interval = (typeof intervals)[number]
export type Quote = 'USD' | 'USDT'
export type MarketPair = { base: string; quote: Quote }
export type MarketInstrument = MarketPair & { provider: string; type: 'spot' | 'perpetual' | 'futures' }
export type Selection = MarketInstrument & { interval: Interval }
export type DataFreshness = 'LIVE' | 'DELAYED' | 'CACHED' | 'HISTORICAL' | 'OFFLINE' | 'UNAVAILABLE'
export type Meta = MarketInstrument & {
  observedAt: number
  retrievedAt: number
  url: string
  status: DataFreshness
  quality: string
  interval?: Interval
  reason?: string
}
export type Feed<T> = { meta: Meta; data: T }
export type OHLCVCandle = {
  time: number
  open: number
  high: number
  low: number
  close: number
  volume: number
  closed: boolean
}
export type Candle = OHLCVCandle
export type MarketTicker = {
  last: number
  bid: number | null
  ask: number | null
  changePct: number | null
  high: number | null
  low: number | null
  volume: number | null
}
export type MarketTrade = { time: number; price: number; size: number; side: 'buy' | 'sell' | 'unknown' }
export type OrderBook = { bids: [number, number][]; asks: [number, number][] }
export type FundingRate = { rate: number; next?: number }
export type OpenInterest = { amount: number; unit: string }
export type MarketSentiment = { value: number; label: string }
export type OnChainMetric = { name: string; value: number; unit: string }
export type ProviderHealth = {
  provider: string
  ok: boolean | null
  time: number
  latency?: number
  error?: string
}
export type Instrument = MarketInstrument & {
  intervals: Interval[]
  ticker: boolean
  book: boolean
  trades: boolean
  ws: boolean
}
export type ViewProps = {
  selection: Selection
  select: (next: Selection) => void
  lang: 'en' | 'id'
  instruments: Instrument[]
}
export function marketUrl(s: Selection, resource = 'ticker') {
  const { provider, base, quote, type, interval } = s
  return (
    '/api/markets/' +
    encodeURIComponent(base) +
    '/' +
    resource +
    '?' +
    new URLSearchParams({ provider, quote, type, interval })
  )
}
