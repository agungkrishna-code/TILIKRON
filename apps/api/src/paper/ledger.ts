import type { DatabaseSync } from 'node:sqlite'
import { randomUUID } from 'node:crypto'
import type { Feed, MarketTicker, Quote } from '@shared'
import { isCurrent, marketKey, Money, nowSec, total } from './rules'
import type {
  EquityPoint,
  OrderInput,
  PaperFill,
  PaperOrder,
  PaperSelection,
  Portfolio,
  Position,
} from './types'

export type AccountRow = {
  id: string
  quote: Quote
  initial: string
  cash: string
  realized: string
  fees: string
  createdAt: number
}
export type Holding = {
  selection: string
  quantity: string
  cost: string
  mark: string | null
}
export type StoredOrder = {
  id: string
  request: string
  state: PaperOrder['state']
  reserved: string
  createdAt: number
  updatedAt: number
}

export function transaction<T>(db: DatabaseSync, action: () => T): T {
  db.exec('BEGIN IMMEDIATE')
  try {
    const result = action()
    db.exec('COMMIT')
    return result
  } catch (error) {
    db.exec('ROLLBACK')
    throw error
  }
}

export function addAccount(db: DatabaseSync, quote: Quote, capital: string, at: number) {
  const id = randomUUID()
  db.prepare('INSERT INTO paper_accounts(id,quote,initial,cash,createdAt) VALUES(?,?,?,?,?)').run(
    id,
    quote,
    capital,
    capital,
    at,
  )
  db.prepare("INSERT INTO paper_equity_history(account,time,equity,event) VALUES(?,?,?,'open')").run(
    id,
    at,
    capital,
  )
}

export function initialize(db: DatabaseSync, at: number) {
  db.exec(`
    PRAGMA foreign_keys=ON;
    CREATE TABLE IF NOT EXISTS paper_accounts (
      id TEXT PRIMARY KEY, quote TEXT NOT NULL UNIQUE CHECK(quote IN ('USD','USDT')),
      initial TEXT NOT NULL, cash TEXT NOT NULL, realized TEXT NOT NULL DEFAULT '0',
      fees TEXT NOT NULL DEFAULT '0', createdAt INTEGER NOT NULL
    ) STRICT;
    CREATE TABLE IF NOT EXISTS paper_positions (
      account TEXT NOT NULL REFERENCES paper_accounts(id) ON DELETE CASCADE,
      instrument TEXT NOT NULL, selection TEXT NOT NULL, quantity TEXT NOT NULL, cost TEXT NOT NULL, mark TEXT,
      PRIMARY KEY(account,instrument)
    ) STRICT;
    CREATE TABLE IF NOT EXISTS paper_orders (
      id TEXT PRIMARY KEY, account TEXT NOT NULL REFERENCES paper_accounts(id) ON DELETE CASCADE,
      clientId TEXT NOT NULL UNIQUE, instrument TEXT NOT NULL, request TEXT NOT NULL,
      state TEXT NOT NULL CHECK(state IN ('open','filled','cancelled')),
      reserved TEXT NOT NULL, createdAt INTEGER NOT NULL, updatedAt INTEGER NOT NULL
    ) STRICT;
    CREATE INDEX IF NOT EXISTS paper_orders_account ON paper_orders(account,state,createdAt);
    CREATE INDEX IF NOT EXISTS paper_orders_pending ON paper_orders(state,createdAt);
    CREATE TABLE IF NOT EXISTS paper_fills (
      orderId TEXT PRIMARY KEY REFERENCES paper_orders(id) ON DELETE CASCADE,
      account TEXT NOT NULL REFERENCES paper_accounts(id) ON DELETE CASCADE,
      time INTEGER NOT NULL, details TEXT NOT NULL
    ) STRICT;
    CREATE INDEX IF NOT EXISTS paper_fills_account ON paper_fills(account,time);
    CREATE TABLE IF NOT EXISTS paper_equity_history (
      id INTEGER PRIMARY KEY, account TEXT NOT NULL REFERENCES paper_accounts(id) ON DELETE CASCADE,
      time INTEGER NOT NULL, equity TEXT NOT NULL, event TEXT NOT NULL CHECK(event IN ('open','fill','mark')),
      bucket INTEGER, UNIQUE(account,bucket)
    ) STRICT;
    CREATE INDEX IF NOT EXISTS paper_equity_account ON paper_equity_history(account,time);
  `)
  transaction(db, () => {
    if (!getAccount(db, 'USD')) addAccount(db, 'USD', '10000', at)
  })
}

export function getAccount(db: DatabaseSync, quote: Quote) {
  return db.prepare('SELECT * FROM paper_accounts WHERE quote=?').get(quote) as AccountRow | undefined
}

export function decodeOrder(row: StoredOrder): PaperOrder {
  const { request, id, state, reserved, createdAt, updatedAt } = row
  return { ...(JSON.parse(request) as OrderInput), id, state, reserved, createdAt, updatedAt }
}

export function getOrders(db: DatabaseSync, account: string, all = false, limit = 100, offset = 0) {
  const rows = (
    all
      ? db
          .prepare('SELECT * FROM paper_orders WHERE account=? ORDER BY rowid DESC LIMIT ? OFFSET ?')
          .all(account, limit, offset)
      : db
          .prepare("SELECT * FROM paper_orders WHERE account=? AND state='open' ORDER BY rowid DESC")
          .all(account)
  ) as StoredOrder[]
  return rows.map(decodeOrder)
}

export function getFills(db: DatabaseSync, account: string, limit = 100, offset = 0) {
  return db
    .prepare('SELECT details FROM paper_fills WHERE account=? ORDER BY rowid DESC LIMIT ? OFFSET ?')
    .all(account, limit, offset)
    .map((row) => JSON.parse(String(row.details)) as PaperFill)
}

export function getFill(db: DatabaseSync, orderId: string) {
  const row = db.prepare('SELECT details FROM paper_fills WHERE orderId=?').get(orderId)
  return row ? (JSON.parse(String(row.details)) as PaperFill) : null
}

export function balances(db: DatabaseSync, row: AccountRow, at: number) {
  const orders = getOrders(db, row.id)
  const reserved = total(orders.filter((order) => order.side === 'buy').map((order) => order.reserved))
  const holdings = db
    .prepare('SELECT * FROM paper_positions WHERE account=? ORDER BY instrument')
    .all(row.id) as Holding[]
  const positions = holdings.map((holding): Position => {
    const selection = JSON.parse(holding.selection) as PaperSelection
    const mark = holding.mark ? (JSON.parse(holding.mark) as Feed<MarketTicker>) : undefined
    const bid = mark && isCurrent(mark, selection, at) ? new Money(mark.data.bid!) : null
    const locked = total(
      orders
        .filter((o) => o.side === 'sell' && marketKey(o.selection) === marketKey(selection))
        .map((o) => o.reserved),
    )
    const size = new Money(holding.quantity)
    const value = bid?.times(size)
    return {
      selection,
      quantity: holding.quantity,
      reserved: locked.toFixed(),
      available: size.minus(locked).toFixed(),
      cost: holding.cost,
      averageCost: new Money(holding.cost).div(size).toFixed(),
      mark: bid?.toFixed() ?? null,
      source: mark?.meta ?? null,
      value: value?.toFixed() ?? null,
      unrealized: value?.minus(holding.cost).toFixed() ?? null,
    }
  })
  const cash = new Money(row.cash)
  const equity = positions.every((position) => position.value !== null)
    ? total(positions.map((position) => position.value!)).plus(cash)
    : null
  const profit = equity?.minus(row.initial)
  return {
    account: {
      ...row,
      available: cash.minus(reserved).toFixed(),
      reserved: reserved.toFixed(),
      equity: equity?.toFixed() ?? null,
      profit: profit?.toFixed() ?? null,
      returnPct: profit?.div(row.initial).times(100).toFixed() ?? null,
      unrealized: profit?.minus(row.realized).toFixed() ?? null,
    },
    positions,
    orders,
  }
}

// This path is intentionally read-only. In particular MCP never wakes the order evaluator.
export function readPortfolio(db: DatabaseSync, quote: Quote = 'USD', at = nowSec()): Portfolio {
  const row = getAccount(db, quote)
  const context = { simulated: true as const, asOf: at, quote }
  if (!row)
    return { ...context, account: null, positions: [], orders: [], fills: [], history: [], fillCount: 0 }
  const history = (
    db
      .prepare(
        'SELECT time,equity,event FROM paper_equity_history WHERE account=? ORDER BY id DESC LIMIT 720',
      )
      .all(row.id) as EquityPoint[]
  ).reverse()
  const count = db.prepare('SELECT COUNT(*) AS n FROM paper_fills WHERE account=?').get(row.id)
  return {
    ...context,
    ...balances(db, row, at),
    history,
    fills: getFills(db, row.id, 50),
    fillCount: Number(count?.n ?? 0),
  }
}

export function recordEquity(db: DatabaseSync, row: AccountRow, event: 'fill' | 'mark', at: number) {
  const updated = getAccount(db, row.quote)
  if (updated?.id !== row.id) return
  const { account } = balances(db, updated, at)
  if (account.equity === null) return
  // Keep every fill. Periodic valuations share a five-minute bucket to avoid unbounded tick logs.
  db.prepare(
    'INSERT OR IGNORE INTO paper_equity_history(account,time,equity,event,bucket) VALUES (?,?,?,?,?)',
  ).run(row.id, at, account.equity, event, event === 'mark' ? Math.floor(at / 300) : null)
}

export function updateMark(db: DatabaseSync, selection: PaperSelection, feed: Feed<MarketTicker> | null) {
  db.prepare('UPDATE paper_positions SET mark=? WHERE instrument=?').run(
    feed ? JSON.stringify(feed) : null,
    marketKey(selection),
  )
}
