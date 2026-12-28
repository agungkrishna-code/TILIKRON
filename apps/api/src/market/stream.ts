import WebSocket from 'ws'
import type { Feed, MarketTicker, Selection } from '@shared'
import { change, checkedTicker, snapshot, symbolOf } from './spot'
import { instrumentFor, keyOf, now } from './universe'
import { iso, list, millis, nonnegative, nullable, num, obj, positive } from './validate'
import type { Network } from './network'

type Quote = Feed<MarketTicker>
type Listener = (value: Quote) => void
type Channel = {
  listeners: Set<Listener>
  socket?: WebSocket
  retry?: NodeJS.Timeout
  pulse?: NodeJS.Timeout
  stopping: boolean
  attempts: number
  lastTraffic: number
  last?: Quote
  polling: boolean
}

function subscription(s: Selection) {
  if (s.provider === 'binance')
    return { url: 'wss://data-stream.binance.vision/ws/' + symbolOf(s).toLowerCase() + '@ticker' }
  if (s.provider === 'coinbase')
    return {
      url: 'wss://ws-feed.exchange.coinbase.com',
      message: { type: 'subscribe', product_ids: [symbolOf(s)], channels: ['ticker', 'heartbeat'] },
    }
  return {
    url: 'wss://ws.kraken.com/v2',
    message: {
      method: 'subscribe',
      params: { channel: 'ticker', symbol: [s.base + '/' + s.quote], event_trigger: 'bbo', snapshot: true },
    },
  }
}
export function decodeTicker(s: Selection, input: unknown): Quote | undefined {
  const raw = obj(input)
  let time: number, data: MarketTicker
  switch (s.provider) {
    case 'binance': {
      if (raw.e !== '24hrTicker' || raw.s !== symbolOf(s)) return
      time = millis(raw.E)
      data = {
        last: positive(raw.c),
        bid: positive(raw.b),
        ask: positive(raw.a),
        changePct: num(raw.P),
        high: positive(raw.h),
        low: positive(raw.l),
        volume: nonnegative(raw.v),
      }
      break
    }
    case 'coinbase': {
      if (raw.type !== 'ticker' || raw.product_id !== symbolOf(s)) return
      time = iso(raw.time)
      const last = positive(raw.price)
      data = {
        last,
        bid: positive(raw.best_bid),
        ask: positive(raw.best_ask),
        changePct: change(last, raw.open_24h),
        high: nullable(raw.high_24h, positive),
        low: nullable(raw.low_24h, positive),
        volume: nullable(raw.volume_24h, nonnegative),
      }
      break
    }
    case 'kraken': {
      if (raw.channel !== 'ticker') return
      const r = obj(list(raw.data)[0])
      if (r.symbol !== s.base + '/' + s.quote) return
      time = iso(r.timestamp)
      data = {
        last: positive(r.last),
        bid: positive(r.bid),
        ask: positive(r.ask),
        changePct: nullable(r.change_pct),
        high: nullable(r.high, positive),
        low: nullable(r.low, positive),
        volume: nullable(r.volume, nonnegative),
      }
      break
    }
    default:
      return
  }
  return snapshot(s, subscription(s).url, checkedTicker(data), time, now(), 'WebSocket · exchange ticker')
}

export class Streams {
  private channels = new Map<string, Channel>()
  constructor(
    private net: Network,
    private fallback: (s: Selection) => Promise<Quote>,
  ) {}
  current(s: Selection) {
    const last = this.channels.get(keyOf(s))?.last
    if (
      last?.meta.status === 'LIVE' &&
      last.meta.url.startsWith('wss:') &&
      last.meta.observedAt >= now() - 5 &&
      last.meta.observedAt <= now() + 2
    )
      return last
  }
  subscribe(s: Selection, listener: Listener) {
    const row = instrumentFor(s)
    const key = keyOf(s)
    let ch = this.channels.get(key)
    if (!ch) {
      ch = { listeners: new Set(), stopping: false, attempts: 0, lastTraffic: now(), polling: false }
      this.channels.set(key, ch)
      if (!this.net.offline) {
        if (row.ws) this.connect(s, ch)
        const channel = ch
        channel.pulse = setInterval(() => {
          if (channel.stopping) return
          const ws = channel.socket
          if (ws?.readyState === WebSocket.OPEN) {
            if (now() - channel.lastTraffic > 30) ws.terminate()
            else if (now() - channel.lastTraffic > 10) ws.ping()
          }
          if (!channel.last || now() - channel.last.meta.retrievedAt >= 5) void this.poll(s, channel)
        }, 5000)
        channel.pulse.unref()
      }
      void this.poll(s, ch)
    }
    ch.listeners.add(listener)
    const current = this.current(s)
    if (current) listener(current)
    const active = ch
    return () => {
      active.listeners.delete(listener)
      if (!active.listeners.size) this.stop(key, active)
    }
  }
  private stop(key: string, ch: Channel) {
    ch.stopping = true
    clearTimeout(ch.retry)
    clearInterval(ch.pulse)
    ch.socket?.terminate()
    if (this.channels.get(key) === ch) this.channels.delete(key)
  }
  close() {
    for (const [key, ch] of this.channels) this.stop(key, ch)
  }
  private publish(ch: Channel, next: Quote) {
    if (ch.stopping) return
    if (ch.last && ch.last.meta.observedAt > next.meta.observedAt && next.meta.status === 'LIVE') return
    ch.last = next
    for (const cb of ch.listeners) cb(next)
  }
  private async poll(s: Selection, ch: Channel) {
    if (ch.polling || ch.stopping) return
    ch.polling = true
    try {
      const tick = await this.fallback(s)
      if (!this.current(s)) this.publish(ch, tick)
    } catch {
      // HTTP requests expose a useful error. Never emit a fabricated WS quote.
    } finally {
      ch.polling = false
    }
  }
  private connect(s: Selection, ch: Channel) {
    if (ch.stopping) return
    const { url, message } = subscription(s)
    const started = Date.now()
    const ws = new WebSocket(url, {
      handshakeTimeout: 5000,
      perMessageDeflate: false,
      maxPayload: 128 * 1024,
    })
    ch.socket = ws
    ws.on('open', () => {
      ch.lastTraffic = now()
      if (message) ws.send(JSON.stringify(message))
    })
    ws.on('pong', () => {
      ch.lastTraffic = now()
    })
    ws.on('message', (raw) => {
      if (ch.stopping) return
      ch.lastTraffic = now()
      try {
        const tick = decodeTicker(s, JSON.parse(raw.toString()))
        if (tick?.meta.status === 'LIVE') {
          if (!ch.last || ch.last.meta.url !== url) this.net.report(s.provider, started)
          ch.attempts = 0
          this.publish(ch, tick)
        }
      } catch {
        // The next message is a complete top-of-book quote, not a delta.
      }
    })
    ws.on('error', () => {
      ws.terminate()
    })
    ws.on('close', () => {
      if (ch.stopping) return
      // Force a new REST snapshot before prices are used again.
      ch.last = undefined
      void this.poll(s, ch)
      const delay = Math.min(60000, 1000 * 2 ** ch.attempts++ * (0.8 + Math.random() * 0.4))
      ch.retry = setTimeout(() => this.connect(s, ch), delay)
      ch.retry.unref()
    })
  }
}
