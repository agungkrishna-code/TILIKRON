/** Opt-in public market checks. Never connects to a user's database or model. */
import { existsSync, readFileSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import { parseArgs, parseEnv } from 'node:util'
import { intervals, type Feed, type MarketTicker, type Selection } from '@shared'
import { catalog, requestEntry } from '../apps/api/src/catalog'
import { createMarket, type MarketService } from '../apps/api/src/market'

const usage = "npm run check:sources '--' [--catalog] [--json] [--strict]"
const utc = (seconds: number) => new Date(seconds * 1000).toISOString()
const timestamp = () => new Date().toISOString()
const assets = ['BTC', 'ETH']
type Measurement = {
  check: string
  status: string
  elapsedMs: number
  checkedUTC: string
  observedUTC?: string
  retrievedUTC?: string
  provider?: string
  http?: number | null
  detail: string
}
const results: Measurement[] = []
const outcomes = (data: Measurement[]) =>
  Object.fromEntries(
    [...new Set(data.map((r) => r.status))].map((status) => [
      status,
      data.filter((r) => r.status === status).length,
    ]),
  )

async function measure(
  check: string,
  task: () => Promise<Omit<Measurement, 'check' | 'checkedUTC' | 'elapsedMs'>>,
) {
  const start = performance.now()
  const elapsed = () => Math.round(performance.now() - start)
  try {
    const values = await task()
    results.push({ check, ...values, checkedUTC: timestamp(), elapsedMs: elapsed() })
  } catch (error) {
    const detail = error instanceof Error ? error.message : 'No response'
    results.push({ check, status: 'UNAVAILABLE', elapsedMs: elapsed(), checkedUTC: timestamp(), detail })
  }
}
function checkFeed(check: string, task: () => Promise<Feed<unknown>>) {
  return measure(check, async () => {
    const { meta, data } = await task()
    const details = [meta.reason, meta.quality, Array.isArray(data) ? data.length + ' rows' : null]
    return {
      status: meta.status,
      provider: meta.provider,
      observedUTC: utc(meta.observedAt),
      retrievedUTC: utc(meta.retrievedAt),
      detail: details.filter(Boolean).join(' · '),
    }
  })
}

// The market service may relay REST quotes when the exchange socket fails.
// A WebSocket probe accepts only a fresh frame from the requested upstream.
function stream(market: MarketService, s: Selection) {
  return new Promise<Feed<MarketTicker>>((resolve, reject) => {
    let stop = () => {}
    const timer = setTimeout(() => {
      stop()
      reject(Error('No fresh WebSocket frame in 10 s'))
    }, 10000)
    try {
      stop = market.subscribe(s, (tick) => {
        const m = tick.meta
        if (
          m.status === 'LIVE' &&
          m.url.startsWith('wss://') &&
          m.base === s.base &&
          m.provider === s.provider &&
          m.quote === s.quote
        ) {
          clearTimeout(timer)
          queueMicrotask(() => stop())
          resolve(tick)
        }
      })
    } catch (error) {
      clearTimeout(timer)
      reject(error)
    }
  })
}
async function marketChecks(market: MarketService) {
  const instruments = market.instruments.filter((row) => assets.includes(row.base))
  const selected = (r: (typeof instruments)[number]): Selection => ({
    provider: r.provider,
    base: r.base,
    quote: r.quote,
    type: r.type,
    interval: '1D',
  })
  const name = (r: (typeof instruments)[number]) => r.provider + ' ' + r.base + '/' + r.quote
  // Check REST before creating subscriptions, otherwise a hot WS quote may mask a REST failure.
  await Promise.all(
    instruments.map((r) => checkFeed(name(r) + ' ticker', () => market.ticker(selected(r)))),
  )
  const spots = instruments.filter((r) => r.provider === 'binance' || r.provider === 'gate')
  await Promise.all([
    ...instruments
      .filter((r) => r.ws)
      .map((r) => checkFeed(name(r) + ' WS', () => stream(market, selected(r)))),
    ...spots.flatMap((r) => {
      const s = selected(r)
      return [
        checkFeed(name(r) + ' book', () => market.orderbook(s)),
        checkFeed(name(r) + ' trades', () => market.trades(s)),
        ...intervals.map((interval) =>
          checkFeed(name(r) + ' ' + interval, () => market.candles({ ...s, interval })),
        ),
      ]
    }),
    measure('binance USDT breadth', async () => {
      const rows = await market.breadth()
      const fresh = rows.filter((row) => row.meta.status === 'LIVE').length
      return {
        provider: 'binance',
        status: fresh === rows.length ? 'LIVE' : 'DELAYED',
        detail: fresh + '/' + rows.length + ' fresh · oldest observation',
        observedUTC: utc(Math.min(...rows.map((row) => row.meta.observedAt))),
        retrievedUTC: utc(rows[0].meta.retrievedAt),
      }
    }),
    checkFeed('CoinPaprika global', () => market.global()),
    checkFeed('Alternative.me BTC sentiment', () => market.sentiment()),
    checkFeed('DefiLlama chain TVL', () => market.defi()),
    checkFeed('DefiLlama Ethereum TVL', () => market.tvlHistory('Ethereum')),
    checkFeed('DefiLlama Solana TVL', () => market.tvlHistory('Solana')),
    checkFeed('mempool.space / Blockstream', () => market.onchain()),
    checkFeed('Blockchair BTC network', () => market.onchain('blockchair')),
    ...assets.flatMap((base) => [
      checkFeed('CoinPaprika ' + base, () => market.coinpaprika(base)),
      checkFeed('OKX ' + base + ' swap', () => market.derivatives(base)),
      checkFeed('Deribit ' + base + ' volatility', () => market.volatility(base)),
    ]),
    checkFeed('CoinGecko BTC perpetual', () => market.derivatives('BTC', 'coingecko')),
  ])
}
async function catalogChecks() {
  // Use the final registered example per provider in the pinned catalog.
  const selected = new Map(catalog.map((row) => [row.provider, row.id]))
  await Promise.all(
    Array.from(selected, ([provider, id]) =>
      measure('catalog ' + provider + ' ' + id, async () => {
        const result = await requestEntry(id)
        return {
          status: 'error' in result ? 'UNAVAILABLE' : 'OK',
          provider,
          http: result.status,
          retrievedUTC: result.retrievedUTC,
          detail: 'error' in result ? result.error : 'Field present · ' + result.field,
        }
      }),
    ),
  )
}
async function main() {
  const { values: flags } = parseArgs({
    options: {
      catalog: { type: 'boolean' },
      json: { type: 'boolean' },
      strict: { type: 'boolean' },
      help: { type: 'boolean', short: 'h' },
    },
  })
  if (flags.help) {
    console.log(
      usage +
        '\nPublic reads only. --catalog adds one request per OpenTape provider. --strict exits 1 when a live source is unavailable or falls back. --json emits a single report.',
    )
    return
  }
  const start = timestamp()
  const offline =
    process.env.TILIKRON_OFFLINE ??
    (existsSync('.env') ? parseEnv(readFileSync('.env', 'utf8')).TILIKRON_OFFLINE : undefined)
  if (offline === '1') {
    const skip = { startedUTC: start, status: 'SKIPPED', reason: 'TILIKRON_OFFLINE=1', checks: [] }
    console.log(flags.json ? JSON.stringify(skip) : start + ' SKIPPED · ' + skip.reason)
    return
  }
  if (offline && offline !== '0') throw Error('Expected TILIKRON_OFFLINE to be 0 or 1')
  const db = new DatabaseSync(':memory:')
  const market = createMarket(db)
  try {
    if (!flags.json)
      console.log(
        start + ' · Public market checks' + (flags.catalog ? ' and catalog' : '') + ' · SQLite in memory',
      )
    await marketChecks(market)
    if (flags.catalog) await catalogChecks()
    const checks = results.sort((a, b) => a.check.localeCompare(b.check))
    const report = { startedUTC: start, finishedUTC: timestamp(), summary: outcomes(checks), checks }
    if (flags.json) console.log(JSON.stringify(report, null, 2))
    else {
      console.log('check\tstatus\tHTTP\tms\tchecked UTC\tobserved UTC\tprovider\tdetails')
      for (const r of checks)
        console.log(
          [
            r.check,
            r.status,
            r.http ?? '-',
            r.elapsedMs,
            r.checkedUTC,
            r.observedUTC ?? '-',
            r.provider ?? '-',
            r.detail,
          ].join('\t'),
        )
      console.log(
        report.finishedUTC + ' · ' + checks.length + ' checks · ' + JSON.stringify(report.summary),
      )
    }
    if (flags.strict && checks.some((r) => !['LIVE', 'DELAYED', 'OK'].includes(r.status)))
      process.exitCode = 1
  } finally {
    market.close()
    db.close()
  }
}
try {
  await main()
} catch (error) {
  console.error(error instanceof Error ? error.message : 'Source check failed')
  console.error(usage)
  process.exitCode = 2
}
// Timed-out TLS handshakes may keep Windows alive after every probe has
// finished. All consumers are closed above. Drain both pipes before exiting.
await Promise.all(
  [process.stdout, process.stderr].map(
    (out) => new Promise<void>((resolve) => out.write('', () => resolve())),
  ),
)
process.exit(process.exitCode ?? 0)
