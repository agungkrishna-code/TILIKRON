import { z } from 'zod'
import { archive as native, symbols } from '@shared/common'
import {
  defaults,
  limits,
  strategies,
  type Strategy,
  type Outlook,
  type Execution,
  type Run,
  durations,
} from '../../../../packages/quant/contracts'
import { archive, now } from '../quant/data'
import { upstream } from '../quant/opentape'
import { job } from '../quant/jobs'
import { AccessError, result, type Policy } from './policy'

export const symbolSchema = z.enum(symbols)
export const forecastInput = z.strictObject({
  symbol: symbolSchema,
  horizon: z.literal([1, 7, 30, 90, 365]),
  band: z.literal([50, 80]).optional(),
})
const options = {
  symbol: symbolSchema.optional(),
  exitMode: z.enum(['scale', 'classic']).optional(),
  days: z.literal([30, 90, 180, 365, 730, 1095]).optional(),
  capital: z.number().int().min(limits.capital[0]).max(limits.capital[1]).optional(),
  fee: z.number().int().min(0).max(200).describe('Trading fee per side in basis points').optional(),
  slippage: z
    .number()
    .int()
    .min(0)
    .max(200)
    .describe('Execution slippage per side in basis points')
    .optional(),
  allocation: z.number().int().min(1).max(100).optional(),
  stop: z.number().int().min(1).max(50).optional(),
  target: z.number().int().min(1).max(100).optional(),
  trim: z.number().int().min(1).max(99).optional(),
}
export const botInput = z.strictObject({ ...options, id: z.enum(strategies) })
export const compareInput = z.strictObject({
  ...options,
  symbol: symbolSchema,
  ids: z.array(z.enum(strategies)).min(1).max(6).optional(),
})

export async function forecast(p: z.infer<typeof forecastInput>, policy: Policy, validationOnly = false) {
  const { symbol, horizon, band = 50 } = p
  policy.requireSource(native(symbol).provider)
  const { meta, rows } = await archive(symbol)
  const { path, ...r } = await job<Outlook>({ type: 'forecast', rows, symbol, horizon, band })
  const info = {
    symbol,
    provider: meta.provider,
    quote: meta.quote,
    meta,
    stale: meta.observedAt < Math.floor(now() / 86400) * 86400,
    model:
      r.indicators.cycle !== null
        ? 'OpenTape · volatility-limited BTC cycle'
        : 'OpenTape · historical neighbors',
    units: 'Returns, MAE and coverage are fractions. Validation uses disjoint historical outcomes.',
    limitation: 'Reconstruction on the pinned daily archive. This is not a live prediction.',
  }
  return result(
    meta.url,
    'HISTORICAL',
    validationOnly
      ? { ...info, validation: r.validation, horizon, band, asOf: r.asOf, published: r.published }
      : { ...info, ...r, range: path.at(-1) },
  )
}

type BotParams = Partial<Execution> & { symbol?: string }
async function settings(p: BotParams, id: Strategy, policy?: Policy) {
  const tape = await upstream
  const bot = tape.bots.find((b) => b.id === id)!
  const symbol = p.symbol ?? bot.symbol
  const selection = native(symbol)
  if (policy) policy.requireSource(selection.provider)
  const data = await archive(symbol)
  const supported = durations.filter((d) => d + 100 <= data.rows.length)
  const days = p.days ?? supported.at(-1)!
  if (!supported.includes(days))
    throw new AccessError('Insufficient archive history. Supported days: ' + supported.join(', '))
  const execution: Execution = {
    capital: p.capital ?? defaults.capital,
    days,
    fee: p.fee ?? defaults.fee,
    exitMode: p.exitMode ?? defaults.exitMode,
    allocation: p.allocation ?? defaults.allocation,
    stop: p.stop ?? defaults.stop,
    slippage: p.slippage ?? defaults.slippage,
    target: p.target ?? defaults.target,
    trim: p.trim ?? defaults.trim,
  }
  const exit =
    execution.exitMode === 'scale'
      ? `Sell ${execution.trim}% once when the high strictly exceeds the entry fill by ${execution.target}%. The standing trigger can fire on the entry day. A pending full exit takes priority.`
      : 'Use full exits only. No partial profit taking.'
  return { execution, selection, symbol, exit, bot, data, tape }
}

export async function prompt(p: z.infer<typeof botInput>) {
  const { execution: e, selection, symbol, bot, exit } = await settings(p, p.id)
  const text = [
    'Build an offline historical simulation only. Never connect a wallet or exchange account, submit orders, transfer funds, use leverage or request credentials.',
    `Simulate OpenTape ${bot.name} (${p.id}) on complete daily ${symbol}/${selection.quote} spot candles from ${selection.provider}. Use ${e.days} days and 100 prior warm-up bars.`,
    bot.rules,
    `Start with ${e.capital} virtual ${selection.quote}. Allocate ${e.allocation}% of available cash. Apply ${e.fee} bps fees and ${e.slippage} bps slippage on each side. Apply a ${e.stop}% close-based stop. Fill signals at the following open. Gaps can increase losses.`,
    exit,
    'Mark equity at the close. Liquidate any remaining units at the last close for comparison. Validate costs, no future leakage and one P&L record per position. Compare with buy and hold.',
  ].join('\n')
  return result(
    'OpenTape fa9155f · strategy rules',
    'HISTORICAL',
    { id: p.id, symbol, execution: e, simulated: true, prompt: text },
    text,
  )
}
export async function strategiesReport(
  p: z.infer<typeof botInput> | z.infer<typeof compareInput>,
  policy: Policy,
) {
  const single = 'id' in p
  const ids = single ? [p.id] : (p.ids ?? [...strategies])
  if (new Set(ids).size !== ids.length) throw new AccessError('Select distinct strategy IDs.')
  const { execution, selection, symbol, exit, data, tape } = await settings(p, ids[0], policy)
  const { rows, meta } = data
  const config = {
    ...execution,
    symbol,
    selection,
    mode: 'opentape' as const,
    ids,
    periodMode: 'bars' as const,
    parameters: {},
    pages: 1,
  }
  const { results, dates } = await job<Pick<Run, 'results' | 'dates'>>({ type: 'backtest', config, rows })
  const info = {
    meta,
    symbol,
    quote: selection.quote,
    provider: selection.provider,
    stale: meta.observedAt < Math.floor(now() / 86400) * 86400,
    ...execution,
    from: dates[0],
    to: dates.at(-1),
    method:
      'OpenTape pinned daily spot archive, close signals, next-open fills, fee and slippage in bps per side. Ratios are fractions. Historical simulation only.',
  }
  const reports = results.map(
    ({ id, profit, net, win, drawdown, hold, exposed, trades, costs, metrics }) => ({
      id,
      profit,
      net,
      win,
      drawdown,
      hold,
      exposed,
      trades: trades.length,
      costs,
      metrics,
      rules: tape.bots.find((b) => b.id === id)!.rules + ' ' + exit,
    }),
  )
  return result(meta.url, 'HISTORICAL', single ? { ...info, ...reports[0] } : { ...info, results: reports })
}
