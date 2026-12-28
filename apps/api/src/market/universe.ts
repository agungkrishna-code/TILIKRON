import { intervals, type Instrument, type Interval, type Selection } from '@shared'
import { z } from 'zod'
import { archive, symbols } from '@shared/common'
import type { Capability } from './types'

const usd = ['BTC', 'ETH', 'SOL', 'XRP']
export const universe = symbols
export function failure(message: string, statusCode = 400) {
  return Object.assign(new Error(message), { statusCode })
}
export function native(s: string): Selection {
  if (!universe.includes(s)) throw failure('Unsupported archive symbol')
  return archive(s)
}
export function hasArchive(s: Selection) {
  const original = native(s.base)
  return s.type === 'spot' && s.provider === original.provider && s.quote === original.quote
}
function spot(
  provider: string,
  symbols: string[],
  quote: Instrument['quote'],
  ws: boolean,
  frames: readonly Interval[] = intervals,
): Instrument[] {
  return symbols.map((base) => ({
    base,
    quote,
    provider,
    type: 'spot',
    ticker: true,
    book: true,
    trades: true,
    ws,
    intervals: [...frames],
  }))
}
// Conservative list. Only offer specific pairs and intervals implemented below.
export const instruments: Instrument[] = [
  ...spot('coinbase', usd, 'USD', true),
  ...spot('kraken', usd, 'USD', true),
  ...spot('bitstamp', usd, 'USD', false),
  ...spot('binance', universe, 'USDT', true),
  ...spot('gate', universe, 'USDT', false),
  ...spot('okx', usd, 'USDT', false),
  ...spot('kucoin', [...usd, 'HYPE'], 'USDT', false),
]
export const capabilities: Capability[] = [
  'coinbase',
  'kraken',
  'bitstamp',
  'binance',
  'gate',
  'okx',
  'kucoin',
  'deribit',
  'alternative.me',
  'coinpaprika',
  'defillama',
  'mempool.space',
  'blockstream',
  'ecb',
  'blockchair',
  'coingecko',
].map((provider) => {
  const rows = instruments.filter((s) => s.provider === provider)
  const research: Record<string, string[]> = {
    'alternative.me': ['BTC Fear & Greed'],
    coinpaprika: ['Global market cap', 'BTC dominance', 'Market volume'],
    defillama: ['Chain TVL', 'Ethereum & Solana TVL history'],
    'mempool.space': ['BTC network fees', 'Height', 'Difficulty adjustment', 'Hashrate'],
    blockstream: ['Bitcoin fee estimates'],
    blockchair: ['Bitcoin network statistics'],
    ecb: ['EUR/USD reference rate (catalog)'],
    okx: ['Perpetual funding history', 'Mark price', 'Index price'],
    deribit: ['Historical volatility', 'BTC futures and perpetuals (catalog)'],
    coingecko: ['Binance perpetuals overview'],
  }
  return {
    provider,
    symbols: rows.map((s) => s.base),
    quotes: [...new Set(rows.map((s) => s.quote))],
    intervals: rows[0]?.intervals ?? [],
    spot: !!rows.length,
    historical: !!rows.length,
    intraday: !!rows.length,
    book: !!rows[0]?.book,
    trades: !!rows[0]?.trades,
    funding: ['okx', 'deribit', 'coingecko'].includes(provider),
    interest: ['okx', 'deribit', 'coingecko'].includes(provider),
    futures: provider === 'deribit',
    ws: !!rows[0]?.ws,
    volatility: provider === 'deribit',
    research: research[provider] ?? [],
  }
})

export function instrumentFor(s: Selection) {
  const found = instruments.find(
    (r) => r.provider === s.provider && r.base === s.base && r.quote === s.quote && r.type === s.type,
  )
  if (!found) throw failure('This pair, venue or market type is not supported', 404)
  if (!found.intervals.includes(s.interval))
    throw failure('Unsupported interval. Available: ' + found.intervals.join(', '))
  return found
}
export const selectionSchema = z.object({
  base: z.string().regex(/^[A-Z0-9]{2,12}$/),
  quote: z.enum(['USD', 'USDT']),
  type: z.literal('spot'),
  provider: z.string().regex(/^[a-z]{2,20}$/),
  interval: z.enum(intervals),
})
export function keyOf(s: Selection) {
  return [s.provider, s.base, s.quote, s.type].join(':')
}
export const now = () => Math.floor(Date.now() / 1000)
export function identity({ base, quote, provider, type }: Selection) {
  return { base, quote, provider, type }
}
