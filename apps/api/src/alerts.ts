import type { FastifyInstance } from 'fastify'
import type { DatabaseSync } from 'node:sqlite'
import { z } from 'zod'
import { alertSchema, type Rule } from '@shared/common'
import { summarize } from '@shared/indicators'
import type { MarketService } from './market'
export function meets({ kind, threshold }: Rule, v: number) {
  return kind === 'below' ||
    kind === 'rsiLow' ||
    ((kind === 'change' || kind === 'funding') && threshold < 0)
    ? v <= threshold
    : v >= threshold
}
export function record(
  db: DatabaseSync,
  id: string,
  rule: Rule,
  value: number,
  source: string,
  now: number,
) {
  if (!Number.isFinite(value)) return
  db.exec('BEGIN IMMEDIATE')
  try {
    const row = db.prepare('SELECT * FROM alerts WHERE id=? AND rule=?').get(id, JSON.stringify(rule))
    if (row && rule.enabled) {
      const hit = meets(rule, value)
      const send =
        hit && !row.active && (!row.triggered || Number(row.triggered) + rule.cooldown * 60 <= now)
      if (send)
        db.prepare('INSERT INTO alert_events VALUES(?,?,?,?,?,?)').run(
          crypto.randomUUID(),
          id,
          JSON.stringify(rule),
          now,
          value,
          source,
        )
      db.prepare('UPDATE alerts SET triggered=?, active=?, note=? WHERE id=?').run(
        send ? now : row.triggered,
        Number(hit),
        String(value),
        id,
      )
    }
    db.exec('COMMIT')
  } catch (e) {
    db.exec('ROLLBACK')
    throw e
  }
}
export function alertRoutes(app: FastifyInstance, db: DatabaseSync, market: MarketService) {
  function rules() {
    return db
      .prepare('SELECT * FROM alerts')
      .all()
      .map((r) => ({
        ...alertSchema.parse(JSON.parse(String(r.rule))),
        id: String(r.id),
        triggered: r.triggered,
        note: r.note,
      }))
  }
  app.get('/api/alerts', async () => rules())
  app.get('/api/alerts/history', async () =>
    db
      .prepare('SELECT * FROM alert_events ORDER BY time DESC LIMIT 200')
      .all()
      .map((r) => ({ ...r, rule: JSON.parse(String(r.rule)) })),
  )
  app.post('/api/alerts', async (req) => {
    const { id, rule } = z.strictObject({ id: z.uuid().optional(), rule: alertSchema }).parse(req.body)
    const s = rule.selection
    if (
      !market.instruments.some(
        (x) =>
          x.provider === s.provider &&
          x.base === s.base &&
          x.quote === s.quote &&
          x.type === s.type &&
          x.intervals.includes(s.interval),
      )
    )
      throw Object.assign(Error('Unsupported instrument'), { statusCode: 400 })
    if (id) db.prepare("UPDATE alerts SET rule=?,active=0,note='' WHERE id=?").run(JSON.stringify(rule), id)
    else {
      if (rules().length >= 50) throw Object.assign(Error('Limit of 50 alerts'), { statusCode: 400 })
      db.prepare('INSERT INTO alerts(id,rule) VALUES(?,?)').run(crypto.randomUUID(), JSON.stringify(rule))
    }
    return rules()
  })
  app.delete('/api/alerts/:id', async (req) => {
    db.prepare('DELETE FROM alerts WHERE id=?').run(z.object({ id: z.uuid() }).parse(req.params).id)
    return rules()
  })
  let busy = false,
    closed = false
  async function check() {
    if (busy || closed) return
    busy = true
    try {
      await Promise.all(
        rules()
          .filter((r) => r.enabled)
          .map(async (r) => {
            const s = r.selection,
              k = r.kind
            try {
              let value: number | null, feed
              if (k === 'funding') {
                feed = await market.derivatives(s.base)
                value = feed.data.fundingRate === null ? null : feed.data.fundingRate * 100
              } else if (k === 'volume' || k.startsWith('rsi')) {
                feed = await market.candles(s)
                const metrics = summarize(feed.data, s.interval)
                value = k === 'volume' ? metrics.relativeVolume : metrics.rsi
              } else {
                feed = await market.ticker(s)
                value = k === 'change' ? feed.data.changePct : feed.data.last
              }
              if (closed) return
              if (
                value === null ||
                feed.meta.status !== 'LIVE' ||
                Date.now() / 1000 - feed.meta.retrievedAt > 60
              )
                throw Error('stale')
              record(
                db,
                r.id,
                alertSchema.parse({
                  selection: s,
                  enabled: true,
                  cooldown: r.cooldown,
                  kind: k,
                  threshold: r.threshold,
                }),
                value,
                feed.meta.url,
                Math.floor(Date.now() / 1000),
              )
            } catch {
              if (!closed) db.prepare("UPDATE alerts SET note='paused' WHERE id=?").run(r.id)
            }
          }),
      )
    } finally {
      busy = false
    }
  }
  const timer = setInterval(() => void check().catch(() => app.log.warn('Alert check deferred')), 15000)
  timer.unref()
  app.addHook('onClose', async () => {
    closed = true
    clearInterval(timer)
  })
}
