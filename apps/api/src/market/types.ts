import type { MarketSentiment, MarketTicker, Interval, Quote } from '@shared'

export type GlobalData = {
  marketCap: number
  volume: number
  btcDominance: number
  changePct: number | null
}
export type ArchiveTicker = MarketTicker & { spark: number[] }
export type SentimentPoint = MarketSentiment & { time: number }
export type ChainTvl = { name: string; tvl: number }
export type TvlPoint = { time: number; tvl: number }
export type OnChain = {
  suggestedPerByte: number | null
  averageFee: number | null
  fastest: number | null
  halfHour: number | null
  hour: number | null
  economy: number | null
  minimum: number | null
  hashrate: number | null // H/s
  height: number | null
  difficultyChange: number | null // estimated % change
  remainingBlocks: number | null
  progress: number | null // %
  blockstreamFees: { blocks: number; satPerVbyte: number }[]
  sources: Source[]
}
export type Source = { url: string; time: number }
export type Derivatives = {
  symbol: string
  last: number | null
  fundingRate: number | null // fraction, multiply by 100 to present %
  intervalHours: number | null
  fundingTime: number | null
  openInterest: number | null // contracts
  openInterestUsd: number | null
  mark: number | null
  index: number | null
  history: { time: number; rate: number }[]
  sources: Source[]
}
export type Capability = {
  provider: string
  symbols: string[]
  quotes: Quote[]
  intervals: Interval[]
  spot: boolean
  historical: boolean
  intraday: boolean
  book: boolean
  trades: boolean
  funding: boolean
  interest: boolean
  futures: boolean
  ws: boolean
  volatility: boolean
  research: string[]
}
