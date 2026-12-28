import { randomUUID } from 'node:crypto'
import type { DatabaseSync } from 'node:sqlite'
import type { Feed, Instrument, MarketTicker, Selection } from '@shared'
import {
  addAccount,
  balances,
  decodeOrder,
  getAccount,
  getFill,
  initialize,
  recordEquity,
  transaction,
  updateMark,
  type AccountRow,
  type Holding,
  type StoredOrder,
} from './ledger'
import {
  execution,
  isCurrent,
  marketKey,
  Money,
  newAccountSchema,
  nowSec,
  orderSchema,
  rejectOrder,
  requireAccount,
  resetSchema,
} from './rules'
import type { OrderInput, OrderResult, PaperFill, PaperSelection } from './types'

export type PaperMarket = {
  instruments: Instrument[]
  ticker: (selection: Selection) => Promise<Feed<MarketTicker>>
}

export class PaperExchange {
  private readonly startedAt: number
  private readonly resumeAfter = new Map<string, number>()
  private readonly latest = new Map<string, number>()
  private running = false
  private closed = false

  constructor(
    private readonly db: DatabaseSync,
    private readonly market: PaperMarket,
    private readonly clock = nowSec,
  ) {
    this.startedAt = clock()
    initialize(db, this.startedAt)
  }

  createAccount(raw: unknown) {
    const { quote, capital } = newAccountSchema.parse(raw)
    return transaction(this.db, () => {
      if (getAccount(this.db, quote)) rejectOrder('This virtual account already exists.')
      addAccount(this.db, quote, capital, this.clock())
      return { quote, initial: capital }
    })
  }

  reset(raw: unknown) {
    const { quote, accountId } = resetSchema.parse(raw)
    return transaction(this.db, () => {
      const row = requireAccount(getAccount(this.db, quote), accountId)
      const initial = row.initial
      this.db.prepare('DELETE FROM paper_accounts WHERE id=?').run(row.id)
      addAccount(this.db, quote, initial, this.clock())
      return { quote, initial }
    })
  }

  cancel(id: string) {
    return transaction(this.db, () => {
      const row = this.db.prepare('SELECT * FROM paper_orders WHERE id=?').get(id) as
        StoredOrder | undefined
      if (!row) rejectOrder('Order not found.', 404)
      if (row.state === 'filled') rejectOrder('The order has already filled.')
      if (row.state === 'open') {
        this.db
          .prepare("UPDATE paper_orders SET state='cancelled', reserved='0', updatedAt=? WHERE id=?")
          .run(this.clock(), id)
      }
      return { id, state: 'cancelled' as const }
    })
  }

  private result(id: string): OrderResult {
    const row = this.db.prepare('SELECT * FROM paper_orders WHERE id=?').get(id) as StoredOrder
    return { order: decodeOrder(row), fill: getFill(this.db, id) }
  }

  private replay(order: OrderInput) {
    const prior = this.db
      .prepare('SELECT id,request FROM paper_orders WHERE clientId=?')
      .get(order.clientId)
    if (!prior) return undefined
    if (prior.request !== JSON.stringify(order))
      rejectOrder('That request ID was already used for another order.')
    return this.result(String(prior.id))
  }

  private validateSelection(s: PaperSelection) {
    const instrument = this.market.instruments.find(
      (i) => i.type === 'spot' && marketKey(i) === marketKey(s),
    )
    if (!instrument?.ticker || !instrument.intervals.includes(s.interval))
      rejectOrder('This spot market is unavailable.', 400)
  }

  private async getQuote(s: PaperSelection) {
    const key = marketKey(s)
    const feed = await this.market.ticker(s).catch(() => undefined)
    const at = this.clock()
    if (!feed || !isCurrent(feed, s, at)) {
      this.resumeAfter.set(key, at)
      return undefined
    }
    if (feed.meta.observedAt < Math.max(this.resumeAfter.get(key) ?? 0, this.latest.get(key) ?? 0))
      return undefined
    this.latest.set(key, feed.meta.observedAt)
    return feed
  }

  async submit(raw: unknown): Promise<OrderResult> {
    const order = orderSchema.parse(raw)
    const { selection: s } = order
    this.validateSelection(s)
    const original = requireAccount(getAccount(this.db, s.quote), order.accountId)
    const prior = this.replay(order)
    if (prior) return prior
    const feed = await this.getQuote(s)
    if (this.closed) rejectOrder('Simulator is shutting down.', 503)
    // The HTTP request can race a reset, another order, or a retry.
    // Recheck identity and all reservations inside the same write transaction.
    return transaction(this.db, () => {
      const existing = this.replay(order)
      if (existing) return existing
      const account = requireAccount(getAccount(this.db, s.quote), original.id)
      const at = this.clock()
      if (!feed || !isCurrent(feed, s, at))
        rejectOrder('A fresh bid and ask are required from the selected exchange.', 422)
      const price = execution(order, feed)
      const state = balances(this.db, account, at)
      if (state.orders.length >= 100 && !price.matched)
        rejectOrder('Cancel an open order before placing another limit.')
      if (order.side === 'buy') {
        const needed = price.matched ? price.cashDelta.negated() : price.reserve
        if (needed.gt(state.account.available)) rejectOrder('Insufficient available cash, including fees.')
      } else {
        const available = state.positions.find((p) => marketKey(p.selection) === marketKey(s))?.available
        if (!available || price.quantity.gt(available))
          rejectOrder('Insufficient available units on this exchange.')
      }
      const id = randomUUID()
      const request = JSON.stringify(order)
      this.db
        .prepare(
          `INSERT INTO paper_orders(id,account,clientId,instrument,request,state,reserved,createdAt,updatedAt)
        VALUES(?,?,?,?,?,'open',?,?,?)`,
        )
        .run(id, original.id, order.clientId, marketKey(s), request, price.reserve.toFixed(), at, at)
      if (price.matched) this.fill(account, id, order, feed, at)
      else updateMark(this.db, s, feed)
      return this.result(id)
    })
  }

  private fill(account: AccountRow, id: string, order: OrderInput, feed: Feed<MarketTicker>, at: number) {
    const { selection: s, side, kind, quantity, limitPrice, feeBps, slippageBps } = order
    const trade = execution(order, feed)
    if (!trade.matched || !isCurrent(feed, s, at)) return
    const key = marketKey(s)
    const position = this.db
      .prepare('SELECT * FROM paper_positions WHERE account=? AND instrument=?')
      .get(account.id, key) as Holding | undefined
    const held = new Money(position?.quantity ?? 0)
    const oldCost = new Money(position?.cost ?? 0)
    const size = side === 'buy' ? held.plus(quantity) : held.minus(quantity)
    const cash = new Money(account.cash).plus(trade.cashDelta)
    if (cash.lt(0) || size.lt(0)) rejectOrder('This order would overdraw the virtual account.')
    const removed =
      side === 'buy' ? new Money(0) : size.isZero() ? oldCost : oldCost.times(quantity).div(held)
    const cost = side === 'buy' ? oldCost.minus(trade.cashDelta) : oldCost.minus(removed)
    const realized = side === 'buy' ? new Money(0) : trade.cashDelta.minus(removed)
    const fill: PaperFill = {
      orderId: id,
      selection: s,
      side,
      kind,
      quantity,
      limitPrice,
      feeBps,
      slippageBps,
      price: trade.price.toFixed(),
      gross: trade.gross.toFixed(),
      fee: trade.fee.toFixed(),
      slippage: trade.slippage.toFixed(),
      cashDelta: trade.cashDelta.toFixed(),
      realized: realized.toFixed(),
      bid: new Money(feed.data.bid!).toFixed(),
      ask: new Money(feed.data.ask!).toFixed(),
      source: feed.meta,
      time: at,
    }
    const result = this.db
      .prepare(
        "UPDATE paper_orders SET state='filled', reserved='0', updatedAt=? WHERE id=? AND account=? AND state='open'",
      )
      .run(at, id, account.id)
    if (result.changes !== 1) return
    this.db
      .prepare('INSERT INTO paper_fills(orderId,account,time,details) VALUES(?,?,?,?)')
      .run(id, account.id, at, JSON.stringify(fill))
    this.db
      .prepare('UPDATE paper_accounts SET cash=?, realized=?, fees=? WHERE id=?')
      .run(
        cash.toFixed(),
        new Money(account.realized).plus(realized).toFixed(),
        new Money(account.fees).plus(trade.fee).toFixed(),
        account.id,
      )
    if (size.isZero()) {
      this.db.prepare('DELETE FROM paper_positions WHERE account=? AND instrument=?').run(account.id, key)
    } else {
      this.db
        .prepare(
          `INSERT INTO paper_positions(account,instrument,selection,quantity,cost,mark) VALUES(?,?,?,?,?,?)
        ON CONFLICT(account,instrument) DO UPDATE SET quantity=excluded.quantity,cost=excluded.cost,mark=excluded.mark`,
        )
        .run(account.id, key, JSON.stringify(s), size.toFixed(), cost.toFixed(), JSON.stringify(feed))
    }
    recordEquity(this.db, account, 'fill', at)
  }

  // Fetch once per market, then evaluate only orders which were pending before that request.
  // A price observed while the service was stopped cannot cause a retrospective fill.
  private async update(s: PaperSelection, ids: string[]) {
    const before = getAccount(this.db, s.quote)
    if (!before) return
    const feed = await this.getQuote(s)
    if (this.closed) return
    const at = this.clock()
    transaction(this.db, () => {
      if (getAccount(this.db, s.quote)?.id !== before.id) return
      if (!feed || !isCurrent(feed, s, at) || feed.meta.observedAt < this.startedAt) {
        updateMark(this.db, s, null)
        return
      }
      updateMark(this.db, s, feed)
      for (const id of ids) {
        const row = this.db
          .prepare("SELECT * FROM paper_orders WHERE id=? AND account=? AND state='open'")
          .get(id, before.id) as StoredOrder | undefined
        if (!row || feed.meta.observedAt < row.createdAt) continue
        const order = decodeOrder(row)
        this.fill(getAccount(this.db, s.quote)!, id, order, feed, at)
      }
      recordEquity(this.db, before, 'mark', at)
    })
  }

  async refresh() {
    if (this.running || this.closed) return
    this.running = true
    try {
      const work = new Map<string, { selection: PaperSelection; ids: string[] }>()
      const pending = this.db
        .prepare("SELECT * FROM paper_orders WHERE state='open' ORDER BY rowid")
        .all() as StoredOrder[]
      for (const row of pending) {
        const order = decodeOrder(row)
        const key = marketKey(order.selection)
        if (!work.has(key)) work.set(key, { selection: order.selection, ids: [] })
        work.get(key)!.ids.push(order.id)
      }
      for (const row of this.db.prepare('SELECT instrument,selection FROM paper_positions').all()) {
        const key = String(row.instrument)
        if (!work.has(key)) work.set(key, { selection: JSON.parse(String(row.selection)), ids: [] })
      }
      const queue = Array.from(work.values())
      const worker = async () => {
        while (queue.length && !this.closed) {
          const { selection, ids } = queue.shift()!
          await this.update(selection, ids)
        }
      }
      await Promise.all(Array.from({ length: Math.min(3, queue.length) }, worker))
    } finally {
      this.running = false
    }
  }

  close() {
    this.closed = true
  }
}
