import { DatabaseSync } from 'node:sqlite'
import { randomUUID } from 'node:crypto'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import fastify from 'fastify'
import { ZodError } from 'zod'
import type { Feed, MarketTicker, Quote } from '@shared'
import { register } from './index'
import { readPortfolio } from './ledger'
import { PaperExchange } from './exchange'
import { Money, orderSchema } from './rules'
import type { OrderInput, PaperSelection } from './types'

const usd: PaperSelection = { base: 'ETH', quote: 'USD', provider: 'kraken', interval: '15m', type: 'spot' }
const usdt: PaperSelection = { ...usd, quote: 'USDT', provider: 'binance' }
const other: PaperSelection = { ...usd, provider: 'bitstamp' }
const instruments = [usd, usdt, other].map((s) => ({
  ...s,
  ticker: true,
  book: true,
  trades: true,
  ws: true,
  intervals: [s.interval],
}))
let db: DatabaseSync
let at: number
let service: PaperExchange
let quote: Feed<MarketTicker>
let offline: boolean
const market = {
  instruments,
  ticker: async () => {
    if (offline) throw new Error('offline')
    return quote
  },
}
const account = (currency: Quote = 'USD') => readPortfolio(db, currency, at)
function prices(s: PaperSelection = usd, ask = 2000, bid = 1999) {
  quote = {
    meta: {
      ...s,
      observedAt: at,
      retrievedAt: at,
      url: 'https://example.test/eth',
      status: 'LIVE',
      quality: 'fixture',
    },
    data: { ask, bid, last: bid, high: null, low: null, volume: null, changePct: null },
  }
}
const order = (input: Partial<OrderInput> = {}): OrderInput => ({
  selection: usd,
  kind: 'market',
  quantity: '1',
  side: 'buy',
  feeBps: 0,
  slippageBps: 0,
  clientId: randomUUID(),
  ...input,
})
beforeEach(() => {
  at = 1_800_000_000
  db = new DatabaseSync(':memory:')
  offline = false
  prices()
  service = new PaperExchange(db, market, () => at)
})
afterEach(() => {
  service.close()
  db.close()
})

describe('Tilikron paper accounting', () => {
  it('does not grant an implicit USDT balance, combine balances or reset the other account', async () => {
    expect(account().account?.cash).toBe('10000')
    expect(account('USDT').account).toBeNull()
    await expect(service.submit(order({ selection: usdt }))).rejects.toThrow('Create')
    service.createAccount({ quote: 'USDT', capital: '7000.001' })
    expect(() => service.createAccount({ quote: 'USDT', capital: '1' })).toThrow('already exists')
    prices(usdt, 2010, 2008)
    await service.submit(order({ selection: usdt }))
    const saved = account('USDT')
    expect(saved.account?.cash).toBe('4990.001')
    expect(saved.positions[0].cost).toBe('2010')
    expect(account().positions.length).toBe(0)
    prices()
    await service.submit(order())
    expect(account().account?.cash).toBe('8000')
    expect(() => service.reset({ quote: 'USD', confirm: false })).toThrow()
    service.reset({ quote: 'USD', confirm: true })
    expect(account().positions.length).toBe(0)
    expect(account().fills.length).toBe(0)
    expect(account().history.length).toBe(1)
    expect(account('USDT')).toEqual(saved)
    service.reset({ quote: 'USDT', confirm: true })
    expect(account('USDT').account?.cash).toBe('7000.001')
  })

  it('uses ask for buys, bid for sales and incorporates fees once into weighted cost and realized P&L', async () => {
    const { fill } = await service.submit(order({ quantity: '2', feeBps: 10, slippageBps: 5 }))
    expect(fill).toMatchObject({
      quantity: '2',
      price: '2001',
      fee: '4.002',
      slippage: '2',
      cashDelta: '-4006.002',
    })
    prices(usd, 2500, 2400)
    await service.submit(order())
    expect(account().positions[0].cost).toBe('6506.002')
    const { fill: part } = await service.submit(
      order({ side: 'sell', quantity: '1.5', feeBps: 10, slippageBps: 5 }),
    )
    expect(part).toMatchObject({
      price: '2398.8',
      fee: '3.5982',
      slippage: '1.8',
      cashDelta: '3594.6018',
      realized: '341.6008',
    })
    const p = account()
    expect(p.positions[0]).toMatchObject({ quantity: '1.5', cost: '3253.001', unrealized: '346.999' })
    expect(p.account).toMatchObject({
      realized: '341.6008',
      fees: '7.6002',
      cash: '7088.5998',
      equity: '10688.5998',
      returnPct: '6.885998',
    })
    await service.submit(order({ side: 'sell', quantity: '1.5' }))
    expect(account().positions).toEqual([])
    expect(account().account?.profit).toEqual(account().account?.realized)
  })

  it('reserves the fee-inclusive buy limit and releases only upon cancellation or a fill', async () => {
    const pending = await service.submit(
      order({ kind: 'limit', limitPrice: '1900', quantity: '5', feeBps: 10 }),
    )
    expect(account().account).toMatchObject({ available: '490.5', reserved: '9509.5', cash: '10000' })
    await expect(service.submit(order({ quantity: '0.25' }))).rejects.toThrow('cash')
    const cancelled = service.cancel(pending.order.id)
    expect(cancelled.state).toBe('cancelled')
    expect(account().account?.available).toBe('10000')
    prices(usd, 1800, 1799)
    await service.refresh()
    expect(account().fillCount).toBe(0)
  })

  it('serializes competing orders that spend the same funds or units', async () => {
    const buy = () => service.submit(order({ kind: 'limit', limitPrice: '1900', quantity: '3' }))
    const placed = await Promise.allSettled([buy(), buy()])
    expect(placed.filter((res) => res.status === 'fulfilled')).toHaveLength(1)
    service.cancel(account().orders[0].id)
    await service.submit(order())
    const sell = () =>
      service.submit(order({ side: 'sell', kind: 'limit', limitPrice: '3000', quantity: '0.75' }))
    const locked = await Promise.allSettled([sell(), sell()])
    expect(locked.filter((res) => res.status === 'fulfilled')).toHaveLength(1)
    expect(account().positions[0]).toMatchObject({ reserved: '0.75', available: '0.25' })
    await expect(service.submit(order({ side: 'sell', quantity: '0.3' }))).rejects.toThrow('units')
    prices(other)
    await expect(service.submit(order({ side: 'sell', selection: other }))).rejects.toThrow('units')
    prices(usd, 3001, 3000)
    await service.refresh()
    expect(account().positions[0]).toMatchObject({ reserved: '0', available: '0.25' })
  })

  it('replays a client request exactly once and rejects reusing the ID for different terms', async () => {
    const input = order({ quantity: '0.000000000000000001' })
    const [a, b] = await Promise.all([service.submit(input), service.submit(input)])
    expect(a).toEqual(b)
    expect(account().fillCount).toBe(1)
    expect(account().account?.cash).toBe('9999.999999999999998')
    await expect(service.submit({ ...input, quantity: '2' })).rejects.toThrow('already used')
    await expect(service.submit(order({ quantity: '5', feeBps: 1 }))).rejects.toThrow('cash')
    await service.submit(order({ side: 'sell', quantity: input.quantity }))
    expect(account().positions).toHaveLength(0)
  })

  it('rolls back failed writes and ignores an in-flight submission on a reset generation', async () => {
    db.exec(
      "CREATE TRIGGER deny_fill BEFORE INSERT ON paper_fills BEGIN SELECT RAISE(ABORT,'disk simulation'); END;",
    )
    await expect(service.submit(order())).rejects.toThrow('disk simulation')
    expect(account().account?.cash).toBe('10000')
    expect(db.prepare('SELECT * FROM paper_orders').all()).toHaveLength(0)
    db.exec('DROP TRIGGER deny_fill')
    const pending = service.submit(order())
    service.reset({ quote: 'USD', confirm: true })
    await expect(pending).rejects.toThrow('reset')
    expect(account().fillCount).toBe(0)
  })

  it('keeps independent equity samples and declares totals unavailable when marks expire', async () => {
    await service.submit(order())
    expect(account().account?.equity).toBe('9999')
    at += 16
    expect(account().account?.equity).toBeNull()
    expect(account().positions[0].mark).toBeNull()
    prices(usd, 2200, 2199)
    await service.refresh()
    const p = account()
    expect(p.account?.equity).toBe('10199')
    expect(p.history.at(-1)?.equity).toBe('10199')
    expect(new Money(p.account!.realized).plus(p.account!.unrealized!).equals(p.account!.profit!)).toBe(
      true,
    )
  })
})

describe('Tilikron order eligibility and recovery', () => {
  it('uses fresh data from the original venue only, never retroactively fills, and enforces post-slip limit', async () => {
    const { order: pending } = await service.submit(
      order({ quantity: '2', kind: 'limit', limitPrice: '1990', slippageBps: 10, feeBps: 5 }),
    )
    expect(pending.state).toBe('open')
    at += 10
    prices(usd, 1700, 1600)
    at += 1
    service.close()
    service = new PaperExchange(db, market, () => at)
    await service.refresh()
    expect(account().fillCount).toBe(0) // the cheap quote predates restart
    prices(other, 1800, 1799)
    await service.refresh()
    expect(account().fillCount).toBe(0)
    prices(usd, 1989, 1988)
    await service.refresh()
    expect(account().fillCount).toBe(0) // 1990.989 after slippage
    offline = true
    await service.refresh()
    expect(account().orders).toHaveLength(1)
    offline = false
    at += 300
    prices(usd, 1950, 1949)
    await Promise.all([service.refresh(), service.refresh()])
    const after = account()
    expect(after.fills[0]).toMatchObject({
      price: '1951.95',
      fee: '1.95195',
      time: at,
      orderId: pending.id,
    })
    expect(after.account).toMatchObject({ cash: '6094.14805', reserved: '0' })
    expect(after.orders).toHaveLength(0)
    service.close()
    service = new PaperExchange(db, market, () => at)
    await service.refresh()
    expect(account().fillCount).toBe(1)
    expect(account().account?.cash).toBe(after.account?.cash)
    expect(() => service.cancel(pending.id)).toThrow('already filled')
  })

  it.each(['CACHED', 'HISTORICAL', 'DELAYED', 'UNAVAILABLE', 'OFFLINE'] as const)(
    'never fills from %s',
    async (status) => {
      quote.meta.status = status
      await expect(service.submit(order())).rejects.toThrow('fresh')
      expect(account().orders).toHaveLength(0)
    },
  )

  it('rejects crossed, non-finite, stale, future and mismatched quotes', async () => {
    prices(usd, 1000, 1001)
    await expect(service.submit(order())).rejects.toThrow('fresh')
    prices(usd, Infinity, 1900)
    await expect(service.submit(order())).rejects.toThrow('fresh')
    prices()
    quote.meta.observedAt -= 16
    await expect(service.submit(order())).rejects.toThrow('fresh')
    prices()
    quote.meta.observedAt += 10
    await expect(service.submit(order())).rejects.toThrow('fresh')
    prices(usdt)
    await expect(service.submit(order())).rejects.toThrow('fresh')
    prices()
    quote.meta.type = 'perpetual'
    await expect(service.submit(order())).rejects.toThrow('fresh')
    expect(account().fillCount).toBe(0)
  })

  it('rejects malformed input without interpreting strings or accepting arbitrary venues', async () => {
    for (const quantity of [
      '0',
      '0.00',
      '-2',
      '',
      '1e9',
      '../../',
      'NaN',
      'Infinity',
      '0001',
      '1.00foo',
      {},
      1 / 0,
    ]) {
      expect(() => orderSchema.parse({ ...order(), quantity })).toThrow(ZodError)
    }
    expect(() => orderSchema.parse(order({ kind: 'limit' }))).toThrow(ZodError)
    expect(() => orderSchema.parse(order({ limitPrice: '2' }))).toThrow(ZodError)
    expect(() => orderSchema.parse(order({ feeBps: -1 }))).toThrow(ZodError)
    await expect(service.submit(order({ selection: { ...usd, provider: 'unlisted' } }))).rejects.toThrow(
      'unavailable',
    )
  })

  it('exposes validated simulation routes including status and paginated trade history', async () => {
    const app = fastify()
    register(app, db, market)
    try {
      at = Math.floor(Date.now() / 1000)
      prices()
      const url = '/api/paper'
      const submit = await app.inject({ method: 'POST', url: url + '/orders', payload: order() })
      expect(submit.statusCode).toBe(200)
      expect(submit.json().order.state).toBe('filled')
      const route = await app.inject({ url: url + '/portfolio?quote=USD' })
      expect(route.json().simulated).toBe(true)
      expect((await app.inject({ url: url + '/history?limit=1' })).json()[0].orderId).toBe(
        submit.json().order.id,
      )
      expect((await app.inject({ url: url + '/orders?limit=1&offset=1' })).json()).toEqual([])
      expect(
        (
          await app.inject({
            method: 'POST',
            url: url + '/accounts',
            payload: { quote: 'USDT', capital: 200 },
          })
        ).statusCode,
      ).toBe(200)
      expect((await app.inject({ url: url + '/portfolio?quote=USDT' })).json().account.cash).toBe('200')
    } finally {
      await app.close()
    }
  })
})
