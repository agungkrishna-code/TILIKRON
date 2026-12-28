import { EventEmitter } from 'node:events'
import { DatabaseSync } from 'node:sqlite'
import { afterEach, expect, it, vi } from 'vitest'
import type { Selection, Feed, MarketTicker } from '@shared'
import { Network } from './network'
import { Streams } from './stream'
import { snapshot } from './spot'
import { now } from './universe'

const connections = vi.hoisted(
  () =>
    [] as Array<{
      readyState: number
      emit: (event: string, body?: string) => boolean
      ping: ReturnType<typeof vi.fn>
      terminate: ReturnType<typeof vi.fn>
    }>,
)
vi.mock('ws', () => ({
  default: class Socket extends EventEmitter {
    static OPEN = 1
    readyState = 1
    constructor() {
      super()
      connections.push(this)
    }
    ping = vi.fn()
    terminate = vi.fn(() => {
      this.readyState = 3
      this.emit('close')
    })
    send = vi.fn()
  },
}))
const s: Selection = { base: 'BTC', quote: 'USDT', provider: 'binance', type: 'spot', interval: '1D' }
function msg(last: number, symbol = 'BTCUSDT', time = Date.now()) {
  return JSON.stringify({
    e: '24hrTicker',
    s: symbol,
    c: last,
    b: last - 1,
    a: last + 1,
    P: 1,
    v: 8,
    l: 8,
    h: 30,
    E: time,
  })
}
function fallback() {
  return Promise.resolve(
    snapshot(
      s,
      'https://data-api.binance.vision/',
      { last: 10, bid: 9, ask: 11, low: 8, high: 13, changePct: 2, volume: 7 },
      now(),
    ),
  )
}

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllEnvs()
  connections.length = 0
})
it('deduplicates subscriptions, resumes via REST after disconnection and accepts a fresh WS snapshot only', async () => {
  vi.useFakeTimers()
  vi.stubEnv('TILIKRON_OFFLINE', '0')
  const db = new DatabaseSync(':memory:')
  const net = new Network(db, vi.fn())
  const rest = vi.fn(fallback)
  const streams = new Streams(net, rest)
  const seen: Feed<MarketTicker>[] = []
  const a = streams.subscribe(s, (q) => seen.push(q))
  const b = streams.subscribe({ ...s, interval: '1h' }, () => {})
  try {
    await vi.advanceTimersByTimeAsync(0)
    expect(connections).toHaveLength(1)
    expect(seen.at(-1)?.data.last).toBe(10)
    connections[0].emit('message', msg(14))
    expect(streams.current(s)?.data.last).toBe(14)
    expect(streams.current({ ...s, base: 'ETH' })).toBeUndefined()
    connections[0].emit('message', msg(17, 'ETHUSDT'))
    connections[0].emit('message', msg(18, 'BTCUSDT', Date.now() - 20000))
    connections[0].emit('message', 'malformed')
    expect(seen.at(-1)?.data.last).toBe(14)
    a()
    expect(connections[0].terminate).not.toHaveBeenCalled()
    connections[0].emit('close')
    expect(streams.current(s)).toBeUndefined()
    await vi.advanceTimersByTimeAsync(500)
    expect(connections).toHaveLength(1)
    expect(rest).toHaveBeenCalledTimes(2)
    await vi.advanceTimersByTimeAsync(800)
    expect(connections).toHaveLength(2)
    connections[1].emit('message', msg(20))
    expect(streams.current(s)?.data.last).toBe(20)
    expect(seen.at(-1)?.data.last).toBe(14)
    await vi.advanceTimersByTimeAsync(15000)
    expect(connections[1].ping).toHaveBeenCalled()
    expect(streams.current(s)).toBeUndefined()
    b()
    expect(connections[1].terminate).toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(70000)
    expect(connections).toHaveLength(2)
  } finally {
    streams.close()
    net.close()
    db.close()
  }
})
it('backs off on repeated connection errors and shuts down cleanly', async () => {
  vi.useFakeTimers()
  vi.stubEnv('TILIKRON_OFFLINE', '0')
  const db = new DatabaseSync(':memory:'),
    net = new Network(db, vi.fn())
  const streams = new Streams(net, async () => {
    throw Error('Outage')
  })
  try {
    const listener = vi.fn()
    streams.subscribe(s, listener)
    connections[0].emit('error')
    await vi.advanceTimersByTimeAsync(1201)
    expect(connections).toHaveLength(2)
    connections[1].emit('error')
    await vi.advanceTimersByTimeAsync(1500)
    expect(connections).toHaveLength(2)
    await vi.advanceTimersByTimeAsync(901)
    expect(connections).toHaveLength(3)
    expect(listener).not.toHaveBeenCalled()
  } finally {
    streams.close()
    net.close()
    db.close()
  }
})
