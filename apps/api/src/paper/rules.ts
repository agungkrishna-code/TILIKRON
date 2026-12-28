import { Decimal } from 'decimal.js'
import { z } from 'zod'
import { intervals } from '@shared'
import type { Feed, MarketInstrument, MarketTicker, Quote } from '@shared'
import type { OrderInput } from './types'

export const Money = Decimal.clone({
  precision: 96,
  rounding: Decimal.ROUND_HALF_EVEN,
  toExpNeg: -90,
  toExpPos: 90,
})
export const total = (amounts: string[]) => amounts.reduce((v, n) => v.plus(n), new Money(0))
export const QUOTE_TTL = 15
export const nowSec = () => Math.floor(Date.now() / 1000)
export const quoteSchema = z.enum(['USD', 'USDT'])
export const clientId = z.string().regex(/^[A-Za-z0-9_-]{8,80}$/)
const amount = z
  .union([
    z.string(),
    z
      .number()
      .finite()
      .positive()
      .max(1e12)
      .transform((v) => new Money(v).toFixed()),
  ])
  .pipe(z.string().regex(/^(?:0|[1-9]\d{0,12})(?:\.\d{1,18})?$/))
  .pipe(
    z.string().refine((n) => {
      const value = new Money(n)
      return value.gt(0) && value.lte(1e12)
    }, 'Use a positive decimal amount up to 10¹²'),
  )
  .transform((n) => new Money(n).toFixed())
export const newAccountSchema = z.strictObject({ quote: z.literal('USDT'), capital: amount })
export const resetSchema = z.strictObject({
  quote: quoteSchema,
  accountId: clientId.optional(),
  confirm: z.literal(true),
})
export const orderSchema = z
  .strictObject({
    clientId,
    accountId: clientId.optional(),
    selection: z.strictObject({
      base: z.string().regex(/^[A-Z0-9]{1,18}$/),
      quote: quoteSchema,
      type: z.literal('spot'),
      interval: z.enum(intervals),
      provider: z.string().regex(/^[A-Za-z0-9_-]{1,32}$/),
    }),
    side: z.enum(['buy', 'sell']),
    kind: z.enum(['market', 'limit']),
    quantity: amount,
    limitPrice: amount.optional(),
    feeBps: z.number().int().min(0).max(200).default(10),
    slippageBps: z.number().int().min(0).max(200).default(5),
  })
  .refine(
    (order) => (order.kind === 'limit') === (order.limitPrice !== undefined),
    'Only limit orders need a limit price',
  )

export function rejectOrder(message: string, statusCode = 409): never {
  throw Object.assign(new Error(message), { statusCode })
}

export function marketKey(s: Pick<MarketInstrument, 'base' | 'provider' | 'quote'>) {
  return [s.provider, s.base, s.quote].join('/')
}

export function isCurrent(feed: Feed<MarketTicker> | undefined, selection: MarketInstrument, now: number) {
  if (!feed?.meta || !feed.data) return false
  const { status, type, observedAt, retrievedAt } = feed.meta
  const { bid, ask } = feed.data
  return (
    type === 'spot' &&
    selection.type === 'spot' &&
    marketKey(feed.meta) === marketKey(selection) &&
    status === 'LIVE' &&
    [observedAt, retrievedAt].every(
      (value) => Number.isFinite(value) && value <= now + 2 && value >= now - QUOTE_TTL,
    ) &&
    observedAt <= retrievedAt + 2 &&
    bid !== null &&
    ask !== null &&
    Number.isFinite(bid) &&
    Number.isFinite(ask) &&
    ask >= bid &&
    bid > 0
  )
}

export function execution(order: OrderInput, feed: Feed<MarketTicker>) {
  const buy = order.side === 'buy'
  const reference = new Money((buy ? feed.data.ask : feed.data.bid)!)
  const slip = new Money(order.slippageBps).div(10000)
  const feeRate = new Money(order.feeBps).div(10000)
  const price = reference.times(buy ? slip.plus(1) : new Money(1).minus(slip))
  const quantity = new Money(order.quantity)
  const limit = order.limitPrice ? new Money(order.limitPrice) : null
  const matched = !limit || (buy ? price.lte(limit) : price.gte(limit))
  const gross = quantity.times(price)
  const fee = gross.times(feeRate)
  const cashDelta = (buy ? gross.negated() : gross).minus(fee)
  // Buy limits reserve the worst permitted price including fees, sells reserve units.
  const reserve = buy ? quantity.times(limit ?? price).times(feeRate.plus(1)) : quantity
  return {
    price,
    quantity,
    gross,
    fee,
    cashDelta,
    reserve,
    matched,
    slippage: price.minus(reference).abs().times(quantity),
  }
}

export function requireAccount<T extends { id: string; quote: Quote }>(
  dbAccount: T | undefined,
  expected?: string,
): T {
  if (!dbAccount) rejectOrder('Create the virtual account first.')
  if (expected && expected !== dbAccount.id) rejectOrder('The account was reset. Review and submit again.')
  return dbAccount
}
