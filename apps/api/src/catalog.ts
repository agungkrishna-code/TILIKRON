import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import list from '../../../vendor/opentape/catalog.json'
// The upstream examples share several generic documentation links. Keep the
// source file pristine and point each example at its own method here.
const coinbase = 'https://docs.cdp.coinbase.com/api-reference/exchange-api/rest-api/products/get-product-'
const kraken = 'https://docs.kraken.com/api-reference/market-data/get-'
const deribit = 'https://docs.deribit.com/api-reference/market-data/public-get_'
const binance = 'https://developers.binance.com/docs/binance-spot-api-docs/rest-api/market-data-endpoints'
const origins: Record<string, [string, string]> = {
  Coinbase: ['api.exchange.coinbase.com', 'docs.cdp.coinbase.com'],
  Kraken: ['api.kraken.com', 'docs.kraken.com'],
  Binance: ['data-api.binance.vision', 'developers.binance.com'],
  OKX: ['www.okx.com', 'www.okx.com'],
  Bitstamp: ['www.bitstamp.net', 'www.bitstamp.net'],
  Deribit: ['www.deribit.com', 'docs.deribit.com'],
  DefiLlama: ['api.llama.fi', 'api-docs.defillama.com'],
  'Alternative.me': ['api.alternative.me', 'alternative.me'],
  'mempool.space': ['mempool.space', 'mempool.space'],
  CoinPaprika: ['api.coinpaprika.com', 'docs.coinpaprika.com'],
  ECB: ['data-api.ecb.europa.eu', 'data.ecb.europa.eu'],
  Blockstream: ['blockstream.info', 'github.com'],
}
const fixedParameters = new Set([
  'granularity',
  'instId',
  'pair',
  'count',
  'instrument_name',
  'limit',
  'symbol',
  'currency',
  'lastNObservations',
  'format',
  'level',
  'instType',
  'step',
  'interval',
  'bar',
  'sz',
  'index_name',
  'depth',
  'kind',
  'time',
])
function publicLinks(entry: (typeof list)[number]) {
  const hosts = origins[entry.provider]
  if (!Array.isArray(hosts)) return false
  return [entry.url, entry.docs].every((link, i) => {
    const target = new URL(link)
    return (
      target.origin === 'https://' + hosts[i] &&
      !target.username &&
      !target.password &&
      !target.hash &&
      [...target.searchParams].every(([k, v]) => fixedParameters.has(k) && /^[\w-]+$/.test(v))
    )
  })
}
const guides: Record<string, string> = {
  ticker: coinbase + 'ticker',
  'best-bid-ask': coinbase + 'book',
  stats: coinbase + 'stats',
  trades: coinbase + 'trades',
  depth: kraken + 'order-book',
  'kraken-ticker': kraken + 'ticker-information',
  'kraken-candles': kraken + 'ohlc-data',
  'kraken-trades': kraken + 'recent-trades',
  spreads: kraken + 'recent-spreads',
  pair: kraken + 'tradable-asset-pairs',
  volatility: deribit + 'historical_volatility',
  index: deribit + 'index_price',
  'perp-depth': deribit + 'order_book',
  'perp-trades': deribit + 'last_trades_by_instrument',
  contracts: deribit + 'instruments',
  'binance-candles': binance,
  'binance-ticker': binance,
  'binance-depth': binance,
  'binance-trades': binance,
  bitcoin: 'https://docs.coinpaprika.com/api-reference/tickers/get-ticker-for-a-specific-coin',
  global: 'https://docs.coinpaprika.com/api-reference/global/get-market-overview-data',
}
export const catalog = list
  .map((e) => {
    if (e.id === 'funding')
      return { ...e, description: 'Predicted funding rate and upcoming settlement time for BTC-USDT-SWAP.' }
    if (e.id === 'sentiment')
      return { ...e, description: 'Bitcoin Fear & Greed Index by Alternative.me, last seven days.' }
    return { ...e, docs: guides[e.id] ?? e.docs }
  })
  .filter(publicLinks)
const registry = new Map(catalog.map((e) => [e.id, e]))
function publicPayload(value: unknown, depth = 0): boolean {
  if (depth > 48) return false
  if (typeof value === 'string')
    return !/-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----|\bBearer\s+[A-Za-z0-9._~+/-]{10,}|\bsk-[\w-]{20,}/i.test(
      value,
    )
  if (Array.isArray(value)) return value.every((x) => publicPayload(x, depth + 1))
  if (!value || typeof value !== 'object') return true
  return Object.entries(value).every(([key, child]) => {
    const name = key.replaceAll(/[-_]/g, '')
    return (
      !/^(authorization|cookie|setcookie|password|secret|secretkey|privatekey|apikey|accesstoken|refreshtoken|sessiontoken|clientsecret|proto|constructor|prototype)$/i.test(
        name,
      ) && publicPayload(child, depth + 1)
    )
  })
}
export async function requestEntry(id: string, signal?: AbortSignal) {
  const e = registry.get(id)
  if (!e) throw Object.assign(Error('Unknown endpoint'), { statusCode: 404 })
  const start = performance.now(),
    base = { id, provider: e.provider, url: e.url, field: e.field, guide: e.guide }
  const meta = () => ({
    ...base,
    retrievedUTC: new Date().toISOString(),
    latency: Math.round(performance.now() - start),
  })
  let status: number | null = null
  try {
    if (process.env.TILIKRON_OFFLINE === '1')
      return { ...meta(), status, error: 'Network disabled (TILIKRON_OFFLINE)' }
    const timeout = AbortSignal.timeout(e.id === 'eur-usd' ? 20000 : 10000)
    const res = await fetch(e.url, {
      signal: signal ? AbortSignal.any([timeout, signal]) : timeout,
      redirect: 'error',
      credentials: 'omit',
      headers: { accept: 'application/json,text/plain', 'user-agent': 'Tilikron/1.0 (local research)' },
    })
    status = res.status
    if (!res.ok) {
      await res.body?.cancel()
      return { ...meta(), status, error: e.provider + ' HTTP ' + status }
    }
    if (!res.body) throw Error()
    const chunks: Uint8Array[] = []
    let bytes = 0
    for await (const chunk of res.body) {
      bytes += chunk.byteLength
      if (bytes > 4_000_000) throw Error()
      chunks.push(chunk)
    }
    const data: unknown = JSON.parse(Buffer.concat(chunks).toString('utf8'))
    if (!publicPayload(data))
      return { ...meta(), status, error: 'Unexpected private or deeply nested fields in public response' }
    const field =
      e.field === '$'
        ? data
        : e.field
            .match(/\w+/g)
            ?.reduce<unknown>(
              (v, k) =>
                v && typeof v === 'object' && Object.hasOwn(v, k)
                  ? (v as Record<string, unknown>)[k]
                  : null,
              data,
            )
    if (field == null || field === '')
      return { ...meta(), status, error: 'Provider response missing field ' + e.field }
    return { ...meta(), status, data }
  } catch (err) {
    const code = (err as { cause?: { code?: unknown } })?.cause?.code
    const error = status
      ? 'Invalid or oversized provider response'
      : err instanceof Error && err.name === 'TimeoutError'
        ? 'Provider timed out'
        : typeof code === 'string' && /^[A-Z_]+$/.test(code)
          ? 'Provider unavailable (' + code + ')'
          : 'Provider unavailable'
    return { ...meta(), status, error }
  }
}
export function catalogRoutes(app: FastifyInstance) {
  app.get('/api/catalog', async () => catalog)
  app.get(
    '/api/catalog/:id',
    async (req, res) =>
      registry.get(z.object({ id: z.string() }).parse(req.params).id) ??
      res.code(404).send({ error: 'Unknown endpoint' }),
  )
  app.post(
    '/api/catalog/:id/run',
    { config: { rateLimit: { max: 25, timeWindow: '1 minute' } } },
    async (req, reply) => {
      z.strictObject({}).parse(req.body ?? {})
      z.strictObject({}).parse(req.query)
      const controller = new AbortController()
      reply.raw.once('close', () => {
        if (!reply.raw.writableEnded) controller.abort()
      })
      return requestEntry(z.object({ id: z.string() }).parse(req.params).id, controller.signal)
    },
  )
}
