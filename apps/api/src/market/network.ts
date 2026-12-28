import { setTimeout as delay } from 'node:timers/promises'
import type { DatabaseSync } from 'node:sqlite'
import type { Feed, Meta, ProviderHealth } from '@shared'
import { capabilities, failure, now, universe } from './universe'
import { invalid } from './validate'

export type Packet = { value: unknown; observed: number | null; received: number; url: string }
const hosts: Record<string, string> = {
  coinbase: 'api.exchange.coinbase.com',
  kraken: 'api.kraken.com',
  binance: 'data-api.binance.vision',
  gate: 'api.gateio.ws',
  okx: 'www.okx.com',
  kucoin: 'api.kucoin.com',
  bitstamp: 'www.bitstamp.net',
  deribit: 'www.deribit.com',
  'alternative.me': 'api.alternative.me',
  'mempool.space': 'mempool.space',
  blockstream: 'blockstream.info',
  defillama: 'api.llama.fi',
  coinpaprika: 'api.coinpaprika.com',
  blockchair: 'api.blockchair.com',
  coingecko: 'api.coingecko.com',
}
function validSource(provider: string, url: string) {
  try {
    const target = new URL(url)
    return (
      Object.hasOwn(hosts, provider) &&
      target.origin === 'https://' + hosts[provider] &&
      !target.username &&
      !target.password &&
      !target.hash &&
      ![...target.searchParams.keys()].some((k) => /token|secret|key|password|signature|auth/i.test(k))
    )
  } catch {
    return false
  }
}
function cacheSource(key: string) {
  const [kind, provider] = key.split(':')
  const research: Record<string, string> = {
    global: 'coinpaprika',
    sentiment: 'alternative.me',
    tvl: 'defillama',
    defi: 'defillama',
    volatility: 'deribit',
    coinpaprika: 'coinpaprika',
  }
  return research[kind] ?? provider
}
function validMeta(key: string, m: Meta) {
  if (
    !m ||
    !Number.isSafeInteger(m.retrievedAt) ||
    !Number.isSafeInteger(m.observedAt) ||
    m.observedAt <= 0 ||
    m.retrievedAt > now() ||
    m.observedAt > m.retrievedAt + 5 ||
    !validSource(m.provider, m.url)
  )
    return false
  if (m.provider !== cacheSource(key) && !(key === 'chain:mempool.space' && m.provider === 'blockstream'))
    return false
  const [kind, , base, quote, type, frame] = key.split(':')
  if (['ticker', 'candles', 'book', 'trades'].includes(kind)) {
    return (
      m.base === base &&
      m.quote === quote &&
      m.type === type &&
      (kind !== 'candles' || m.interval === frame)
    )
  }
  if (kind === 'derivatives') return m.base === base && m.type === 'perpetual' && m.quote === 'USDT'
  if (kind === 'volatility' || kind === 'coinpaprika') return m.base === key.split(':')[1]
  return true
}
function validRecord(key: string, entry: Feed<unknown>) {
  if (!entry || !validMeta(key, entry.meta) || entry.data == null) return false
  if (key === 'breadth:binance') {
    return (
      Array.isArray(entry.data) &&
      entry.data.length === universe.length &&
      entry.data.every(
        (r, i) =>
          r?.meta?.base === universe[i] &&
          validMeta('ticker:binance:' + universe[i] + ':USDT:spot', r.meta),
      )
    )
  }
  return true
}
const offline = () => failure('Network disabled (TILIKRON_OFFLINE)', 503)
export const unavailable = (e: unknown) => (e instanceof Error ? e.message : 'Source unavailable')
async function json(res: Response) {
  if (!res.body) throw invalid('Empty response')
  const reader = res.body.getReader()
  const decoder = new TextDecoder()
  let size = 0,
    text = ''
  while (true) {
    const { value, done } = await reader.read()
    if (done) break
    size += value.byteLength
    if (size > 12 * 1024 * 1024) {
      await reader.cancel()
      throw invalid('Market payload exceeds the limit')
    }
    text += decoder.decode(value, { stream: true })
  }
  try {
    return JSON.parse(text + decoder.decode()) as unknown
  } catch {
    throw invalid('Source did not return valid JSON')
  }
}
type Pending = { controller: AbortController; count: number; promise: Promise<unknown> }
export class Network {
  private pending = new Map<string, Pending>()
  private shutdown = new AbortController()
  private health = new Map<string, ProviderHealth>()
  private nextAt = new Map<string, number>()
  private cooldown = new Map<string, number>()
  private recent = new Map<string, { payload: Feed<unknown>; expires: number }>()
  private revision = 0
  private lastPrune = 0
  private closed = false
  readonly offline = process.env.TILIKRON_OFFLINE === '1'
  constructor(
    private db: DatabaseSync,
    private request: typeof fetch = globalThis.fetch,
  ) {
    db.exec(`
 CREATE TABLE IF NOT EXISTS market_cache (
 cache_key TEXT PRIMARY KEY, fetched INTEGER NOT NULL, payload TEXT NOT NULL
 );
 CREATE INDEX IF NOT EXISTS market_cache_time ON market_cache(fetched);
 CREATE TABLE IF NOT EXISTS provider_health (
 provider TEXT PRIMARY KEY, ok INTEGER NOT NULL, time INTEGER NOT NULL, latency INTEGER NOT NULL, error TEXT
 );
 `)
    this.prune()
    for (const r of db.prepare('SELECT * FROM provider_health').all()) {
      const provider = String(r.provider)
      this.health.set(provider, {
        provider,
        ok: !!r.ok,
        time: Number(r.time),
        latency: Number(r.latency),
        error: r.error ? String(r.error) : undefined,
      })
    }
  }
  status(): ProviderHealth[] {
    return capabilities.map(({ provider }) => this.health.get(provider) ?? { provider, time: 0, ok: null })
  }
  report(provider: string, start: number, error?: string) {
    if (this.closed) return
    const latency = Date.now() - start,
      time = now()
    const last = this.health.get(provider)
    this.health.set(provider, { provider, ok: !error, time, latency, error })
    if (last?.time === time && last.error === error) return
    this.db
      .prepare('INSERT OR REPLACE INTO provider_health(provider,ok,time,latency,error) VALUES (?,?,?,?,?)')
      .run(provider, error ? 0 : 1, time, latency, error ?? null)
  }
  private prune() {
    for (const [key, item] of this.recent) if (item.expires <= now()) this.recent.delete(key)
    this.db.prepare('DELETE FROM market_cache WHERE fetched < ?').run(now() - 86400 * 7)
    this.db.exec(
      'DELETE FROM market_cache WHERE cache_key IN (SELECT cache_key FROM market_cache ORDER BY fetched DESC LIMIT -1 OFFSET 256)',
    )
    this.lastPrune = now()
  }
  clear() {
    this.revision++
    this.recent.clear()
    this.cooldown.clear()
    return Number(this.db.prepare('DELETE FROM market_cache').run().changes)
  }
  close() {
    this.closed = true
    this.shutdown.abort()
    this.pending.clear()
  }
  async read(provider: string, url: string, signal: AbortSignal): Promise<Packet> {
    if (!validSource(provider, url)) throw failure('Unexpected market host')
    if (this.offline || this.closed) throw offline()
    const start = Date.now()
    const gap = provider === 'kraken' ? 900 : provider === 'coinbase' ? 120 : provider === 'okx' ? 130 : 80
    const earliest = Math.max(start, this.nextAt.get(provider) ?? 0)
    if ((this.cooldown.get(provider) ?? 0) > start)
      throw failure(this.health.get(provider)?.error ?? 'Source temporarily unavailable', 503)
    if (earliest - start > 4000) throw failure('Too many requests for this venue', 429)
    this.nextAt.set(provider, earliest + gap)
    if (earliest > start) await delay(earliest - start, undefined, { signal })
    if ((this.cooldown.get(provider) ?? 0) > Date.now())
      throw failure(this.health.get(provider)?.error ?? 'Source temporarily unavailable', 503)
    try {
      for (let attempt = 0; ; attempt++) {
        const local = AbortSignal.any([signal, AbortSignal.timeout(provider === 'coingecko' ? 7000 : 4500)])
        const result = await this.request(url, {
          signal: local,
          redirect: 'error',
          credentials: 'omit',
          headers: { Accept: 'application/json' },
        })
        if (!result.ok) {
          await result.body?.cancel()
          if (result.status === 429)
            this.cooldown.set(
              provider,
              Date.now() +
                Math.min(300, Math.max(1, Number(result.headers.get('retry-after')) || 30)) * 1000,
            )
          if (!attempt && result.status >= 500) {
            await delay(300 + Math.random() * 200, undefined, { signal })
            continue
          }
          throw failure('HTTP ' + result.status + ' from ' + provider, 503)
        }
        const value = await json(result)
        const date = Date.parse(result.headers.get('date') ?? '')
        const observed = Number.isFinite(date) ? Math.floor(date / 1000) : null
        signal.throwIfAborted()
        this.report(provider, start)
        return { value, observed, received: now(), url }
      }
    } catch (e) {
      signal.throwIfAborted()
      const code = (e as { cause?: { code?: string } }).cause?.code
      const detail =
        e instanceof Error && e.name === 'TimeoutError'
          ? 'Request timed out'
          : code && /^[A-Z_]+$/.test(code)
            ? 'Connection failed (' + code + ')'
            : e instanceof Error && 'statusCode' in e
              ? e.message
              : 'Connection failed'
      this.report(provider, start, detail)
      if (!e || typeof e !== 'object' || !('statusCode' in e))
        this.cooldown.set(provider, Date.now() + 5000)
      throw failure(detail, 503)
    }
  }

  // Share requests until the last subscribed HTTP consumer leaves.
  private async single<T>(
    key: string,
    load: (signal: AbortSignal) => Promise<T>,
    signal?: AbortSignal,
  ): Promise<T> {
    signal?.throwIfAborted()
    let pending = this.pending.get(key)
    if (!pending || pending.controller.signal.aborted) {
      const controller = new AbortController()
      const combined = AbortSignal.any([this.shutdown.signal, controller.signal])
      const promise = load(combined).finally(() => {
        if (this.pending.get(key)?.controller === controller) this.pending.delete(key)
      })
      pending = { controller, count: 0, promise }
      this.pending.set(key, pending)
    }
    pending.count++
    let listener: () => void = () => {}
    try {
      if (!signal) return (await pending.promise) as T
      const cancelled = new Promise<never>((_, reject) => {
        listener = () => reject(signal.reason)
        signal.addEventListener('abort', listener, { once: true })
      })
      return (await Promise.race([pending.promise, cancelled])) as T
    } finally {
      signal?.removeEventListener('abort', listener)
      if (--pending.count === 0) pending.controller.abort()
    }
  }
  async cached<T>(
    key: string,
    ttl: number,
    load: (signal: AbortSignal) => Promise<Feed<T>>,
    signal?: AbortSignal,
  ): Promise<Feed<T>> {
    if (this.closed) throw offline()
    signal?.throwIfAborted()
    // Live responses can only originate in this running process. SQLite is
    // an explicitly stale fallback for these, even in the same clock second.
    const hot = this.recent.get(key)
    if (
      hot &&
      now() < hot.expires &&
      now() >= hot.payload.meta.retrievedAt &&
      now() - hot.payload.meta.observedAt <= 15
    )
      return hot.payload as Feed<T>
    this.recent.delete(key)
    const row = this.db.prepare('SELECT fetched,payload FROM market_cache WHERE cache_key=?').get(key)
    let previous: Feed<T> | undefined
    if (row && now() >= Number(row.fetched) && now() - Number(row.fetched) < 7 * 86400) {
      try {
        const record = JSON.parse(String(row.payload)) as Feed<T>
        if (validRecord(key, record)) previous = record
      } catch {
        /* Ignore incomplete cache entries */
      }
      if (
        previous &&
        !this.offline &&
        previous.meta.status !== 'LIVE' &&
        key !== 'breadth:binance' &&
        now() - Number(row.fetched) < ttl
      )
        return previous
    }
    return this.single(
      key,
      async (context) => {
        const start = Date.now()
        try {
          if (this.offline) throw offline()
          const revision = this.revision
          const next = await load(context)
          context.throwIfAborted()
          if (revision === this.revision) {
            this.db
              .prepare('INSERT OR REPLACE INTO market_cache VALUES (?,?,?)')
              .run(key, now(), JSON.stringify(next))
            if (next.meta.status === 'LIVE' || key === 'breadth:binance') {
              if (this.recent.size >= 64) this.recent.delete(this.recent.keys().next().value!)
              this.recent.set(key, { payload: next, expires: now() + ttl })
            }
            if (now() - this.lastPrune > 30) this.prune()
          }
          return next
        } catch (e) {
          context.throwIfAborted()
          this.recent.delete(key)
          if (e instanceof Error && 'statusCode' in e && e.statusCode === 502)
            this.report(cacheSource(key), start, 'Invalid provider response')
          if (!previous) throw e
          return {
            ...previous,
            meta: {
              ...previous.meta,
              status: this.offline ? ('OFFLINE' as const) : ('CACHED' as const),
              reason: unavailable(e),
            },
          }
        }
      },
      signal,
    )
  }
}
