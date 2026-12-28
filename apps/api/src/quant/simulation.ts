import type { Config, RawResult, RawTrade, Row, Strategy } from '../../../../packages/quant/contracts.ts'
import { iso, plan } from '../../../../packages/quant/contracts.ts'

// This engine handles experiments, validation folds and stress scenarios only.
// The primary compatibility run always executes OpenTape's unmodified backtest.
type Signal = { enter: boolean; exit: boolean; maxHold?: number }
type Position = {
  index: number
  budget: number
  units: number
  priceIn: number
  remaining: number
  partialDate: string | null
  partialPrice: number | null
  paid: number
}
export function signals(rows: Row[], id: Strategy, c: Config) {
  const { params: p, warmup } = plan(id, c)!
  const output: Signal[] = []
  const logs = rows.map((r, i) => (i ? Math.log(r[4] / rows[i - 1][4]) : 0))
  for (let i = warmup - 1; i < rows.length; i++) {
    const price = rows[i][4]
    function mean(n: number, lag = 0, field = 4) {
      let total = 0
      for (let j = i - lag - n + 1; j <= i - lag; j++) total += rows[j][field]
      return total / n
    }
    function sd(n: number, log = false) {
      let total = 0,
        vari = 0
      const first = i - n + 1
      for (let j = first; j <= i; j++) total += log ? logs[j] : rows[j][4]
      const avg = total / n
      for (let j = first; j <= i; j++) vari += ((log ? logs[j] : rows[j][4]) - avg) ** 2
      return Math.sqrt(vari / n)
    }
    function outside(n: number, high = true) {
      for (let j = i - 1; j >= i - n; j--)
        if (high ? price <= rows[j][2] : price >= rows[j][3]) return false
      return true
    }
    switch (id) {
      case 'meridian': {
        const vol = sd(p.deviation, true)
        const m = vol > 0 ? Math.log(price / rows[i - p.momentum][4]) / (Math.sqrt(p.momentum) * vol) : 0
        const trend = mean(p.trend)
        output[i] = { enter: m > 1 && price > trend, exit: m <= 0 || price < trend }
        break
      }
      case 'channel':
        output[i] = { enter: outside(p.high), exit: outside(p.low, false) }
        break
      case 'nightweave': {
        const avg = mean(p.band)
        output[i] = {
          enter: price < avg - 2 * sd(p.band) && price > mean(p.trend),
          exit: price >= avg,
          maxHold: p.hold,
        }
        break
      }
      case 'orbit': {
        const above = mean(p.fast) > mean(p.slow)
        output[i] = { enter: above, exit: !above }
        break
      }
      case 'pulse':
        output[i] = {
          enter: outside(p.breakout) && rows[i][5] > 1.5 * mean(p.volume, 1, 5),
          exit: price < mean(p.exit),
          maxHold: p.hold,
        }
        break
      case 'vector': {
        const fast = mean(p.fast),
          above = fast > mean(p.slow)
        output[i] = {
          enter: above && rows[i - 1][4] <= mean(p.reclaim, 1) && price > mean(p.reclaim),
          exit: price < fast || !above,
        }
      }
    }
  }
  return output
}

export function simulate(
  rows: Row[],
  id: Strategy,
  c: Config,
  sequence = signals(rows, id, c),
  start = rows.length - c.days,
  end = rows.length,
  delay = 0,
): RawResult {
  const rate = c.fee / 10000,
    slip = c.slippage / 10000,
    fraction = c.trim / 100
  const stamp = (i: number) => iso(rows[i][0], c.selection.interval)
  let cash = c.capital,
    peak = c.capital,
    exposed = 0,
    costs = 0,
    drawdown = 0
  let position: Position | null = null
  const curve = [cash],
    trades: RawTrade[] = []
  const buy = (px: number) => px * (1 + slip) * (1 + rate)
  const sell = (px: number) => px * (1 - slip) * (1 - rate)
  function receive(units: number, px: number) {
    const proceeds = units * sell(px)
    costs += units * px - proceeds
    cash += proceeds
    return proceeds
  }
  function close(p: Position, i: number, px: number, reason: RawTrade['reason']) {
    const { index, units, priceIn, partialPrice, partialDate } = p
    const proceeds = p.paid + receive(p.remaining, px)
    const finalPrice = px * (1 - slip)
    const priceOut = partialDate ? fraction * partialPrice! + (1 - fraction) * finalPrice : finalPrice
    trades.push({
      index,
      entry: stamp(index),
      priceIn,
      units,
      partialDate,
      partialPrice,
      exit: stamp(i),
      finalPrice,
      priceOut,
      profit: proceeds - p.budget,
      reason,
    })
  }
  // With delay=1 an order generated after close t cannot fill before open t+2.
  // Never apply signals predating a fill, even when several occur in sequence.
  let nextSignal = start - 1
  for (let i = start; i < end; i++) {
    const [, open, high, , last] = rows[i]
    const at = i - 1 - delay
    if (at >= nextSignal) {
      const signal = sequence[at]
      if (position) {
        const stop = rows[at][4] <= position.priceIn * (1 - c.stop / 100)
        if (stop || signal.exit || (signal.maxHold && at - position.index + 1 >= signal.maxHold)) {
          close(position, i, open, stop ? 'close stop' : 'signal')
          position = null
          nextSignal = i
        }
      } else if (signal.enter) {
        const budget = cash * (c.allocation / 100),
          units = budget / buy(open)
        costs += budget - units * open
        cash -= budget
        position = {
          index: i,
          budget,
          priceIn: open * (1 + slip),
          units,
          remaining: units,
          partialDate: null,
          partialPrice: null,
          paid: 0,
        }
        nextSignal = i
      }
    }
    if (position) {
      const trigger = position.priceIn * (1 + c.target / 100)
      if (c.exitMode === 'scale' && !position.partialDate && high > trigger) {
        position.paid = receive(position.units * fraction, trigger)
        position.remaining = position.units * (1 - fraction)
        position.partialDate = stamp(i)
        position.partialPrice = trigger * (1 - slip)
      }
      exposed++
      if (i === end - 1) {
        close(position, i, last, 'end of window')
        position = null
      }
    }
    const equity = cash + (position?.remaining || 0) * last
    peak = Math.max(peak, equity)
    drawdown = Math.max(drawdown, 1 - equity / peak)
    curve.push(equity)
  }
  return {
    id,
    profit: cash - c.capital,
    net: cash / c.capital - 1,
    drawdown,
    costs,
    win: trades.filter((t) => t.profit > 0).length,
    trades,
    curve,
    exposed,
    hold: sell(rows[end - 1][4]) / buy(rows[start][1]) - 1,
  }
}
export function evaluate(rows: Row[], id: Strategy, c: Config, sequence: Signal[]) {
  const start = rows.length - c.days
  const fold = (a: number, b: number, overrides: Partial<Config> = {}, delay = 0) => {
    const lo = start + Math.floor((a * c.days) / 100),
      hi = start + Math.floor((b * c.days) / 100)
    const { profit, net, drawdown, trades } = simulate(
      rows,
      id,
      { ...c, ...overrides },
      sequence,
      lo,
      hi,
      delay,
    )
    return {
      from: iso(rows[lo][0], c.selection.interval),
      to: iso(rows[hi - 1][0], c.selection.interval),
      profit,
      net,
      drawdown,
      trades: trades.length,
    }
  }
  return {
    inSample: fold(0, 70),
    outSample: fold(70, 100),
    walk: [40, 60, 80].map((n) => ({ train: fold(n - 40, n), test: fold(n, n + 20) })),
    fees: fold(0, 100, { fee: c.fee * 2 }),
    delay: fold(0, 100, {}, 1),
    friction: [0, c.slippage + 5, c.slippage + 20].map((slippage) => fold(0, 100, { slippage })),
  }
}
