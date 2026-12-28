import { z } from 'zod'
z.config({ jitless: true })
import { intervals, type Selection } from './index'
export const assets = {
  BTC: 'Bitcoin',
  ETH: 'Ethereum',
  SOL: 'Solana',
  XRP: 'XRP',
  BNB: 'BNB',
  TRX: 'TRON',
  HYPE: 'Hyperliquid',
  ZEC: 'Zcash',
  DOGE: 'Dogecoin',
  PEPE: 'Pepe',
  NEAR: 'NEAR Protocol',
  SUI: 'Sui',
  ADA: 'Cardano',
  LTC: 'Litecoin',
  LINK: 'Chainlink',
  UNI: 'Uniswap',
  WLD: 'Worldcoin',
  ENA: 'Ethena',
  AVAX: 'Avalanche',
  BCH: 'Bitcoin Cash',
}
export const symbols = Object.keys(assets)
export function archive(base: string): Selection {
  const usd = ['BTC', 'ETH', 'SOL', 'XRP'].includes(base)
  return {
    base,
    provider: usd ? 'coinbase' : base === 'HYPE' ? 'kucoin' : 'binance',
    quote: usd ? 'USD' : 'USDT',
    type: 'spot',
    interval: '1D',
  }
}
export const selection = z.object({
  base: z.enum(symbols),
  provider: z.string().regex(/^[a-z0-9-]{2,24}$/),
  quote: z.enum(['USD', 'USDT']),
  type: z.enum(['spot', 'perpetual', 'futures']),
  interval: z.enum(intervals),
})
export const compact = (s: Selection): Selection => selection.parse(s)
export function same(a: Selection, b: Selection) {
  return (
    a.base === b.base &&
    a.quote === b.quote &&
    a.provider === b.provider &&
    a.type === b.type &&
    a.interval === b.interval
  )
}
export const alertTypes = ['above', 'below', 'change', 'rsiHigh', 'rsiLow', 'volume', 'funding'] as const
export const alertSchema = z
  .strictObject({
    selection,
    kind: z.enum(alertTypes),
    threshold: z.number().finite(),
    cooldown: z.number().int().min(1).max(10080),
    enabled: z.boolean(),
  })
  .refine(
    (a) =>
      a.kind.startsWith('rsi')
        ? a.threshold >= 0 && a.threshold <= 100
        : ['funding', 'change'].includes(a.kind) || a.threshold > 0,
    'Invalid threshold',
  )
export type Rule = z.infer<typeof alertSchema>
export type Alert = Rule & { id: string; triggered: number | null; note: string }
export type AlertEvent = { id: string; rule: Rule; time: number; value: number; source: string }
export const reportSchema = z.object({
  title: z.string().trim().min(1).max(180),
  selection,
  markdown: z.string().trim().min(1).max(100000),
  snapshot: z.unknown().optional(),
})
export type Report = z.infer<typeof reportSchema> & {
  id: string
  created: number
  favorite: boolean
  kind: string
}
