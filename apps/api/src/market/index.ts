import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify'
import type { DatabaseSync } from 'node:sqlite'
import { z } from 'zod'
import type { Feed, MarketTicker, Selection } from '@shared'
import { archiveCandles, archiveTicker, canArchiveCandles, fetchCandles } from './candles'
import { Network, unavailable } from './network'
import { fetchBook, fetchTicker, fetchTrades, tickerOf } from './spot'
import { invalid, label, list, obj } from './validate'
import { Streams } from './stream'
import {
  capabilities,
  failure,
  hasArchive,
  instrumentFor,
  instruments,
  keyOf,
  native,
  now,
  selectionSchema,
  universe,
} from './universe'
import * as research from './research'

export function createMarket(db: DatabaseSync, request?: typeof fetch) {
  const net = new Network(db, request)
  async function ticker(s: Selection, signal?: AbortSignal, archive = false): Promise<Feed<MarketTicker>> {
    instrumentFor(s)
    if (archive) return archiveTicker(s)
    const latest = streams.current(s)
    if (latest) return latest
    try {
      return await net.cached('ticker:' + keyOf(s), 2, (ctx) => fetchTicker(net, s, ctx), signal)
    } catch (e) {
      signal?.throwIfAborted()
      if (hasArchive(s)) return archiveTicker(s, unavailable(e))
      throw e
    }
  }
  const streams = new Streams(net, ticker)
  async function breadth(signal?: AbortSignal): Promise<Feed<MarketTicker>[]> {
    const batch = await net.cached(
      'breadth:binance',
      8,
      async (ctx) => {
        const names = universe.map((base) => base + 'USDT')
        const params = new URLSearchParams({ symbols: JSON.stringify(names) })
        const packet = await net.read(
          'binance',
          'https://data-api.binance.vision/api/v3/ticker/24hr?' + params,
          ctx,
        )
        const rows = list(packet.value)
        const bySymbol = new Map(rows.map((r) => [label(obj(r).symbol), r]))
        if (
          rows.length !== names.length ||
          bySymbol.size !== names.length ||
          names.some((n) => !bySymbol.has(n))
        ) {
          throw invalid('Incomplete Binance USDT universe. All 20 distinct symbols are required.')
        }
        const data = universe.map((base, i) =>
          tickerOf(
            { provider: 'binance', type: 'spot', base, quote: 'USDT', interval: '1D' },
            { ...packet, value: bySymbol.get(names[i]) },
          ),
        )
        // Batch retrieval time is internal. Consumers always receive per-symbol event times.
        const status = data.every((row) => row.meta.status === 'LIVE')
          ? ('LIVE' as const)
          : ('DELAYED' as const)
        return {
          meta: { ...data[0].meta, base: 'ALL', observedAt: packet.received, status },
          data,
        }
      },
      signal,
    )
    return batch.data.map((row) => {
      if (batch.meta.status === 'CACHED' || batch.meta.status === 'OFFLINE') {
        return { ...row, meta: { ...row.meta, status: batch.meta.status, reason: batch.meta.reason } }
      }
      if (row.meta.status === 'LIVE' && now() - row.meta.observedAt > 15) {
        return { ...row, meta: { ...row.meta, status: 'DELAYED', reason: 'Outside freshness window' } }
      }
      return row
    })
  }
  return {
    instruments,
    ticker,
    breadth,
    async candles(s: Selection, before?: number, signal?: AbortSignal, archive = false) {
      instrumentFor(s)
      if (
        before !== undefined &&
        (!Number.isSafeInteger(before) || before <= 0 || before > Math.ceil(Date.now() / 1000) + 86400)
      )
        throw failure('Invalid pagination timestamp')
      if (archive) return archiveCandles(s, before)
      try {
        return await net.cached(
          'candles:' + keyOf(s) + ':' + s.interval + ':' + (before ?? 'head'),
          before ? 3600 : 8,
          (ctx) => fetchCandles(net, s, before, ctx),
          signal,
        )
      } catch (e) {
        signal?.throwIfAborted()
        if (canArchiveCandles(s)) return archiveCandles(s, before, unavailable(e))
        throw e
      }
    },
    orderbook(s: Selection, signal?: AbortSignal) {
      instrumentFor(s)
      return net.cached('book:' + keyOf(s), 2, (ctx) => fetchBook(net, s, ctx), signal)
    },
    trades(s: Selection, signal?: AbortSignal) {
      instrumentFor(s)
      return net.cached('trades:' + keyOf(s), 2, (ctx) => fetchTrades(net, s, ctx), signal)
    },
    subscribe(s: Selection, listener: (tick: Feed<MarketTicker>) => void) {
      return streams.subscribe(s, listener)
    },
    archive() {
      return universe.map((base) => archiveTicker(native(base)))
    },
    health: () => net.status(),
    clearCache: () => net.clear(),
    global: (signal?: AbortSignal) =>
      net.cached('global', 120, (ctx) => research.globalData(net, ctx), signal),
    coinpaprika: (base: string, signal?: AbortSignal) =>
      net.cached('coinpaprika:' + base, 180, (ctx) => research.coinpaprika(net, base, ctx), signal),
    sentiment: (signal?: AbortSignal) =>
      net.cached('sentiment', 900, (ctx) => research.sentiment(net, ctx), signal),
    defi: (signal?: AbortSignal) => net.cached('defi', 240, (ctx) => research.defi(net, ctx), signal),
    tvlHistory: (chain: 'Ethereum' | 'Solana', signal?: AbortSignal) =>
      net.cached('tvl:' + chain, 1800, (ctx) => research.tvlHistory(net, chain, ctx), signal),
    onchain: (provider: 'mempool.space' | 'blockchair' = 'mempool.space', signal?: AbortSignal) =>
      net.cached(
        'chain:' + provider,
        90,
        (ctx) =>
          provider === 'blockchair' ? research.blockchair(net, ctx) : research.chainStats(net, ctx),
        signal,
      ),
    derivatives: (base: string, provider: 'okx' | 'coingecko' = 'okx', signal?: AbortSignal) =>
      net.cached(
        'derivatives:' + provider + ':' + base,
        provider === 'okx' ? 15 : 120,
        (ctx) =>
          provider === 'coingecko'
            ? research.coingecko(net, base, ctx)
            : research.derivatives(net, base, ctx),
        signal,
      ),
    volatility: (base: string, signal?: AbortSignal) =>
      net.cached('volatility:' + base, 900, (ctx) => research.volatility(net, base, ctx), signal),
    close() {
      streams.close()
      net.close()
    },
  }
}
export type MarketService = ReturnType<typeof createMarket>

function disconnect(reply: FastifyReply) {
  const controller = new AbortController()
  reply.raw.once('close', () => {
    if (!reply.raw.writableEnded) controller.abort()
  })
  return controller.signal
}
const params = selectionSchema
  .extend({
    archive: z.enum(['0', '1']).optional(),
    before: z.coerce.number().positive().int().optional(),
  })
  .strict()
function spot(req: FastifyRequest) {
  const { archive, before, ...s } = params.parse({ ...(req.query as object), ...(req.params as object) })
  instrumentFor(s)
  return { s, archive: archive === '1', before }
}
const baseSchema = z.enum(universe)
export function register(app: FastifyInstance, _db: DatabaseSync, market: MarketService) {
  app.get('/api/providers', async () => capabilities)
  app.get('/api/providers/status', async () => market.health())
  app.delete('/api/markets/cache', async () => ({ removed: market.clearCache() }))
  app.get('/api/markets', async () => market.instruments)
  app.get('/api/markets/archive', async () => market.archive())
  app.get('/api/markets/:base/ticker', async (req, reply) => {
    const { s, archive } = spot(req)
    return market.ticker(s, disconnect(reply), archive)
  })
  app.get('/api/markets/:base/candles', async (req, reply) => {
    const { s, before, archive } = spot(req)
    return market.candles(s, before, disconnect(reply), archive)
  })
  app.get('/api/markets/:base/orderbook', async (req, reply) =>
    market.orderbook(spot(req).s, disconnect(reply)),
  )
  app.get('/api/markets/:base/trades', async (req, reply) => market.trades(spot(req).s, disconnect(reply)))
  app.get('/api/research/global', async (_req, reply) => market.global(disconnect(reply)))
  app.get('/api/research/breadth', async (req, reply) => {
    z.strictObject({}).parse(req.query)
    return market.breadth(disconnect(reply))
  })
  app.get('/api/research/sentiment', async (_req, reply) => market.sentiment(disconnect(reply)))
  app.get('/api/research/defi', async (_req, reply) => market.defi(disconnect(reply)))
  app.get('/api/research/defi/history', async (req, reply) => {
    const { chain } = z.strictObject({ chain: z.enum(['Ethereum', 'Solana']) }).parse(req.query)
    return market.tvlHistory(chain, disconnect(reply))
  })
  app.get('/api/research/onchain', async (req, reply) => {
    const { provider } = z
      .strictObject({ provider: z.enum(['mempool.space', 'blockchair']).optional() })
      .parse(req.query)
    return market.onchain(provider, disconnect(reply))
  })
  app.get('/api/research/derivatives', async (req, reply) => {
    const { base, provider } = z
      .strictObject({ base: baseSchema, provider: z.enum(['okx', 'coingecko']).optional() })
      .parse(req.query)
    return market.derivatives(base, provider, disconnect(reply))
  })
  app.get('/api/research/volatility', async (req, reply) => {
    const { base } = z.strictObject({ base: z.enum(['BTC', 'ETH']) }).parse(req.query)
    return market.volatility(base, disconnect(reply))
  })
  app.get('/api/stream', { websocket: true }, (socket, req) => {
    try {
      const s = selectionSchema.strict().parse(req.query)
      const unsubscribe = market.subscribe(s, (feed) => {
        if (socket.readyState === 1 && socket.bufferedAmount < 65536) socket.send(JSON.stringify(feed))
      })
      socket.once('close', unsubscribe)
      socket.on('error', () => socket.terminate())
    } catch {
      socket.close(1008, 'Unsupported market')
    }
  })
}
