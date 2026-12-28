import type { DatabaseSync } from 'node:sqlite'
import type { ForecastResult, Outlook, Snapshot, Row } from '../../../../packages/quant/contracts.ts'
import { iso, day } from '../../../../packages/quant/contracts.ts'
import type { MarketService } from '../market'
import { type Data, archive, hash, latest, now } from './data'
import { upstream } from './opentape'
import { invalid, job } from './jobs'

export function forecasts(db: DatabaseSync, market: MarketService) {
  db.exec(`CREATE TABLE IF NOT EXISTS forecast_snapshots (
    symbol TEXT NOT NULL, horizon INTEGER NOT NULL, band INTEGER NOT NULL,
    published TEXT NOT NULL, saved_at INTEGER NOT NULL, report TEXT NOT NULL,
    PRIMARY KEY(symbol,horizon,band,published));
   CREATE TABLE IF NOT EXISTS forecast_updates (
    symbol TEXT PRIMARY KEY, source TEXT NOT NULL, tail TEXT NOT NULL
   );`)
  async function dataFor(symbol: string, refresh: boolean) {
    const pinned = await archive(symbol)
    const u = await upstream
    const saved = () => db.prepare('SELECT * FROM forecast_updates WHERE symbol=?').get(symbol)
    const tailOf = (row: ReturnType<typeof saved>): Row[] => (row ? JSON.parse(String(row.tail)) : [])
    if (refresh) {
      const { provider, quote } = pinned.meta
      const prior = tailOf(saved())
      const next = prior.length ? prior.at(-1)![0] + day : pinned.meta.observedAt
      const missing = Math.max(1, Math.floor((now() - next) / day))
      const perPage = provider === 'coinbase' ? 295 : 990
      const pages = Math.min(16, Math.ceil(missing / perPage))
      const recent = await latest(
        market,
        { provider, base: symbol, type: 'spot', interval: '1D', quote },
        pages,
      )
      const added = recent.rows.filter((r) => r[0] >= next)
      if (!added.length)
        throw invalid('No newer complete daily candles. The last valid release remains available.', 422)
      const tail = prior.concat(added)
      try {
        u.verify(pinned.rows.concat(tail))
      } catch {
        throw invalid('Cannot extend archive across a gap. The saved release remains available.', 422)
      }
      db.prepare(
        `INSERT INTO forecast_updates VALUES (?,?,?) ON CONFLICT(symbol) DO UPDATE SET
    source=excluded.source,tail=excluded.tail WHERE json_extract(excluded.source,'$.observedAt')>
    json_extract(forecast_updates.source,'$.observedAt')`,
      ).run(symbol, JSON.stringify(recent.meta), JSON.stringify(tail))
    }
    const update = saved()
    if (!update) return pinned
    const meta = {
      ...JSON.parse(String(update.source)),
      status: 'HISTORICAL',
      quality: 'OpenTape fa9155f + verified UTC daily candles',
    }
    const rows = u.verify(pinned.rows.concat(tailOf(update)))
    return { meta, rows, gap: false } satisfies Data
  }

  const calculations = new Map<string, Promise<Outlook>>()
  async function report(
    symbol: string,
    horizon: number,
    band: number,
    refresh = false,
  ): Promise<ForecastResult> {
    const { meta, rows } = await dataFor(symbol, refresh)
    const fingerprint = hash(rows)
    const key = [symbol, horizon, band, fingerprint].join(':')
    if (!calculations.has(key)) {
      if (calculations.size >= 80) calculations.delete(calculations.keys().next().value!)
      calculations.set(
        key,
        job<Outlook>({ type: 'forecast', rows, symbol, horizon, band }).catch((e) => {
          calculations.delete(key)
          throw e
        }),
      )
    }
    const outlook = (await calculations.get(key))!
    const release = Date.parse(outlook.published) / 1000
    const history = rows
      .filter((r) => r[0] < release)
      .slice(-Math.min(365, Math.max(24, horizon * 2)))
      .map((r) => ({ date: iso(r[0], '1D'), price: r[4] }))
    const current = {
      ...outlook,
      symbol,
      provider: meta.provider,
      quote: meta.quote,
      meta,
      history,
      savedAt: now(),
      fingerprint,
    }
    db.prepare('INSERT OR IGNORE INTO forecast_snapshots VALUES (?,?,?,?,?,?)').run(
      symbol,
      horizon,
      band,
      outlook.published,
      current.savedAt,
      JSON.stringify(current),
    )

    // Keep the originally stored forecast untouched. Outcomes arrive in later
    // candles and can be matched on the requested date without changing inputs.
    const prices = new Map(rows.map((r) => [iso(r[0], '1D'), r[4]]))
    const saved = db
      .prepare(
        `SELECT saved_at,published AS release,json_extract(report,'$.target') AS target,
   json_extract(report,'$.path[#-1].mid') AS price FROM forecast_snapshots
   WHERE symbol=? AND horizon=? AND band=? ORDER BY published DESC LIMIT 100`,
      )
      .all(symbol, horizon, band)
    const snapshots: Snapshot[] = saved.map((row) => ({
      release: String(row.release),
      target: String(row.target),
      price: Number(row.price),
      savedAt: Number(row.saved_at),
      actual: prices.get(String(row.target)) ?? null,
    }))
    const savedAt = snapshots.find((s) => s.release === current.published)?.savedAt ?? current.savedAt
    return { ...current, savedAt, snapshots }
  }
  function snapshot(symbol: string, horizon: number, band: number, published: string) {
    const row = db
      .prepare(
        'SELECT report FROM forecast_snapshots WHERE symbol=? AND horizon=? AND band=? AND published=?',
      )
      .get(symbol, horizon, band, published)
    if (!row) throw invalid('Snapshot not found', 404)
    return JSON.parse(String(row.report))
  }
  return { report, snapshot }
}
