import type { FastifyInstance } from 'fastify'
import type { DatabaseSync } from 'node:sqlite'
import { eq, desc, and, sql } from 'drizzle-orm'
import { z } from 'zod'
import { orm, reports, preferences } from './database'
import { reportSchema } from '@shared/common'
export function workspaceRoutes(app: FastifyInstance, db: DatabaseSync) {
  const d = orm(db)
  app.get('/api/preferences', async () => (await d.select().from(preferences).all())[0]?.body ?? {})
  app.post('/api/preferences', { bodyLimit: 65536 }, async (req) => {
    const body = z.record(z.string().regex(/^[a-zA-Z]+$/), z.unknown()).parse(req.body)
    await d
      .insert(preferences)
      .values({ id: 1, body })
      .onConflictDoUpdate({ target: preferences.id, set: { body } })
    return { ok: true }
  })
  app.get('/api/storage', async () => {
    const { bytes } = db
      .prepare('SELECT page_count*page_size AS bytes FROM pragma_page_count(),pragma_page_size()')
      .get()!
    const names = db
      .prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'")
      .all()
      .map((r) => String(r.name))
      .filter((n) => /^[a-z_]+$/.test(n))
    const cache = names
      .filter((n) => /cache|candles/.test(n))
      .reduce((total, n) => total + Number(db.prepare('SELECT count(*) n FROM "' + n + '"').get()!.n), 0)
    return { bytes, cache }
  })
  app.get('/api/storage/export', async () => {
    const names = db
      .prepare("SELECT name FROM sqlite_master WHERE type='table'")
      .all()
      .map((r) => String(r.name))
      .filter((n) =>
        /^(?:user_preferences|research_reports|alert_events|alerts|paper_[a-z_]+|backtest_[a-z_]+|forecast_snapshots|ai_messages|ai_conversations)$/.test(
          n,
        ),
      )
    return {
      created: new Date().toISOString(),
      tables: Object.fromEntries(names.map((n) => [n, db.prepare('SELECT * FROM "' + n + '"').all()])),
    }
  })
  app.get('/api/reports', async (req) => {
    const { offset, term, asset, favorite } = z
      .object({
        term: z.string().max(180).default(''),
        asset: z.string().max(20).default(''),
        favorite: z.enum(['1', '0']).default('0'),
        offset: z.coerce.number().int().nonnegative().default(0),
      })
      .parse(req.query)
    return d
      .select({
        id: reports.id,
        kind: reports.kind,
        title: reports.title,
        selection: reports.selection,
        created: reports.created,
        favorite: reports.favorite,
        markdown: reports.markdown,
      })
      .from(reports)
      .where(
        and(
          term
            ? sql`instr(lower(${reports.title} || ' ' || ${reports.markdown}),lower(${term}))>0`
            : undefined,
          asset ? sql`json_extract(${reports.selection},'$.base')=${asset}` : undefined,
          favorite === '1' ? eq(reports.favorite, true) : undefined,
        ),
      )
      .orderBy(desc(reports.created), desc(reports.id))
      .limit(100)
      .offset(offset)
      .all()
  })
  app.get('/api/reports/:id', async (req, res) => {
    const { id } = z.object({ id: z.uuid() }).parse(req.params)
    const row = (await d.select().from(reports).where(eq(reports.id, id)).all())[0]
    return row ?? res.code(404).send({ error: 'Unknown report' })
  })
  for (const kind of ['notes', 'reports']) {
    app.post('/api/' + kind, async (req) => {
      const id = crypto.randomUUID()
      await d
        .insert(reports)
        .values({ ...reportSchema.parse(req.body), kind, created: Math.floor(Date.now() / 1000), id })
      return { id }
    })
  }
  app.post('/api/reports/:id/favorite', async (req) => {
    const { id } = z.object({ id: z.uuid() }).parse(req.params)
    await d
      .update(reports)
      .set(z.object({ favorite: z.boolean() }).parse(req.body))
      .where(eq(reports.id, id))
    return { id }
  })
  app.delete('/api/reports/:id', async (req) => {
    const { id } = z.object({ id: z.uuid() }).parse(req.params)
    await d.delete(reports).where(eq(reports.id, id))
    return { id }
  })
}
