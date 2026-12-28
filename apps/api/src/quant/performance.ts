import { after, day, iso, plan } from '../../../../packages/quant/contracts.ts'
import type { Config, RawResult, Row, StrategyResult, Trade } from '../../../../packages/quant/contracts.ts'
import { upstream } from './opentape.ts'
import { signals, simulate, evaluate } from './simulation.ts'

const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0)
const avg = (xs: number[]) => (xs.length ? sum(xs) / xs.length : null)
const ratio = (n: number, d: number) => (d > 0 && Number.isFinite(n / d) ? n / d : null)

function enrich(r: RawResult, c: Config, rows: Row[], dates: string[]) {
  const feeRate = c.fee / 10000,
    slip = c.slippage / 10000
  const index = new Map(dates.map((d, i) => [d, i]))
  const trades: Trade[] = r.trades.map((t) => {
    const exitBar = index.get(t.exit)!
    const partialUnits = t.partialDate ? (t.units * c.trim) / 100 : 0
    const entry = t.units * t.priceIn
    const sales = partialUnits * (t.partialPrice ?? 0) + (t.units - partialUnits) * t.finalPrice
    return {
      ...t,
      entryBar: index.get(t.entry)!,
      exitBar,
      partialUnits,
      fees: (entry + sales) * feeRate,
      slippage: (entry / (1 + slip) + sales / (1 - slip)) * slip,
      returnPct: t.profit / (entry * (1 + feeRate)),
      held: exitBar - index.get(t.entry)! + (t.reason === 'end of window' ? 1 : 0),
    }
  })
  const profits = trades.map((t) => t.profit)
  const wins = profits.filter((n) => n > 0),
    losses = profits.filter((n) => n < 0)
  const fees = sum(trades.map((t) => t.fees)),
    slippage = sum(trades.map((t) => t.slippage))
  const best = profits.length ? Math.max(...profits) : null
  const returns = r.curve.slice(1).map((n, i) => n / r.curve[i] - 1)
  const mean = avg(returns)!
  const downside = Math.sqrt(avg(returns.map((n) => Math.min(n, 0) ** 2))!)
  const deviation = Math.sqrt(sum(returns.map((n) => (n - mean) ** 2)) / (returns.length - 1))
  const elapsed = after(rows.at(-1)![0], c.selection.interval) - rows[rows.length - c.days][0]
  const years = elapsed / (365 * day)
  const annualized = years >= 1 ? Math.expm1(Math.log1p(r.net) / years) : null
  const scale = Math.sqrt(c.days / years)
  const sufficient = years >= 1 && returns.length >= 30
  const metrics = {
    final: c.capital + r.profit,
    annualized,
    sharpe: sufficient ? ratio(mean * scale, deviation) : null,
    sortino: sufficient ? ratio(mean * scale, downside) : null,
    profitFactor: ratio(sum(wins), -sum(losses)),
    losses: losses.length,
    winRate: ratio(wins.length, profits.length),
    lossRate: ratio(losses.length, profits.length),
    avgWin: avg(wins),
    avgLoss: avg(losses),
    fees,
    slippage,
    exposure: r.exposed / c.days,
    best,
    worst: profits.length ? Math.min(...profits) : null,
    avgHeld: avg(trades.map((t) => t.held)),
    withoutBest: best === null ? null : r.profit - best,
    bestShare: best === null ? null : ratio(best, r.profit),
    excess: r.net - r.hold,
  }
  const months: { month: string; net: number }[] = []
  let base = c.capital,
    peak = c.capital
  const drawdowns = r.curve.map((e) => {
    peak = Math.max(peak, e)
    return e / peak - 1
  })
  for (let i = 0; i < dates.length; i++) {
    const month = dates[i].slice(0, 7)
    if (i + 1 === dates.length || dates[i + 1].slice(0, 7) !== month) {
      months.push({ month, net: r.curve[i + 1] / base - 1 })
      base = r.curve[i + 1]
    }
  }
  const tolerance = Math.max(1e-7, c.capital * 1e-10)
  if (
    !Number.isFinite(metrics.final) ||
    Math.abs(sum(profits) - r.profit) > tolerance ||
    Math.abs(r.costs - fees - slippage) > tolerance
  ) {
    throw Error('Trade reconciliation failed')
  }
  return { metrics, months, drawdowns, trades }
}

export async function calculate(c: Config, rows: Row[]) {
  const { backtest } = await upstream
  const window = rows.slice(-c.days)
  const dates = window.map((r) => iso(r[0], c.selection.interval))
  const slip = c.slippage / 10000,
    fee = c.fee / 10000
  const stake = c.capital / (window[0][1] * (1 + slip) * (1 + fee))
  const benchmark = [
    c.capital,
    ...window.map((r, i) => stake * r[4] * (i === window.length - 1 ? (1 - slip) * (1 - fee) : 1)),
  ]
  const results: StrategyResult[] = c.ids.map((id) => {
    const sequence = signals(rows, id, c)
    const core = c.mode === 'opentape' ? backtest(rows, id, c) : simulate(rows, id, c, sequence)
    const { profit, net, drawdown, costs, win, exposed, curve, hold } = core
    return {
      id,
      profit,
      net,
      drawdown,
      costs,
      win,
      exposed,
      curve,
      hold,
      ...enrich(core, c, rows, dates),
      evaluation: evaluate(rows, id, c, sequence),
      params: plan(id, c)!.params,
    }
  })
  return { results, dates, benchmark }
}
