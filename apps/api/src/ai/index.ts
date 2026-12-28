import type { DatabaseSync } from 'node:sqlite'
import { randomUUID } from 'node:crypto'
import { Readable } from 'node:stream'
import type { FastifyInstance, FastifyReply } from 'fastify'
import { z } from 'zod'
import { same, selection } from '@shared/common'
import { actions, type ChatEvent, type ChatRecord, type Conversation } from './contracts'
import { automatedSummary, type ContextMarket } from './evidence'
import { clock, configSchema, fail, sensitive, status, testProvider, validateProfile } from './providers'
import { approvedEvidence, generate } from './stream'

export { automatedSummary } from './evidence'

const range = z
  .strictObject({ from: z.number().int().min(1), to: z.number().int().min(1) })
  .refine((v) => v.from <= v.to && v.to <= clock() + 86400 * 32, 'Invalid visible range')
const summary = z.strictObject({
  selection: selection.strict(),
  lang: z.enum(['en', 'id']).default('en'),
  range: range.optional(),
  action: z.enum(actions).default('chart'),
})
const chat = summary.extend({
  prompt: z
    .string()
    .trim()
    .min(1)
    .max(3000)
    .refine((text) => !sensitive(text), 'Remove credentials from your question.'),
  conversationId: z.uuid().optional(),
  includePortfolio: z.boolean().default(false),
  useProvider: z.boolean().default(false),
  includePrevious: z.boolean().default(false),
  target: configSchema.omit({ enabled: true }).optional(),
})
const params = z.object({ id: z.uuid() })
function init(db: DatabaseSync) {
  db.exec(`CREATE TABLE IF NOT EXISTS ai_settings(id INTEGER PRIMARY KEY CHECK(id=1),body TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS ai_conversations(
      id TEXT PRIMARY KEY,title TEXT NOT NULL,updatedAt INTEGER NOT NULL,selection TEXT NOT NULL
    ) STRICT;
    CREATE INDEX IF NOT EXISTS ai_recent ON ai_conversations(updatedAt DESC);
    CREATE TABLE IF NOT EXISTS ai_messages(
      id TEXT PRIMARY KEY,conversationId TEXT NOT NULL REFERENCES ai_conversations(id) ON DELETE CASCADE,time INTEGER NOT NULL,body TEXT NOT NULL
    ) STRICT;
    CREATE INDEX IF NOT EXISTS ai_messages_by_conversation ON ai_messages(conversationId,time);`)
}
function store(db: DatabaseSync, message: ChatRecord, create: boolean) {
  const { id, conversationId, prompt, time, snapshot } = message
  db.exec('BEGIN IMMEDIATE')
  try {
    if (create)
      db.prepare('INSERT INTO ai_conversations(id,title,updatedAt,selection) VALUES(?,?,?,?)').run(
        conversationId,
        prompt.slice(0, 90),
        time,
        JSON.stringify(snapshot.selection),
      )
    else if (
      !db.prepare('UPDATE ai_conversations SET updatedAt=? WHERE id=?').run(time, conversationId).changes
    )
      throw fail('Conversation was deleted.', 409)
    db.prepare('INSERT INTO ai_messages(id,conversationId,time,body) VALUES(?,?,?,?)').run(
      id,
      conversationId,
      time,
      JSON.stringify(message),
    )
    db.exec('COMMIT')
  } catch (error) {
    db.exec('ROLLBACK')
    throw error
  }
}
function interrupt(reply: FastifyReply) {
  const handle = new AbortController()
  reply.raw.once('close', () => {
    if (!reply.raw.writableEnded) handle.abort()
  })
  return handle.signal
}
function encode(event: ChatEvent) {
  return JSON.stringify(event) + '\n'
}

export function register(app: FastifyInstance, db: DatabaseSync, market: ContextMarket) {
  init(db)
  app.get('/api/ai/providers', () => status(db))
  app.post('/api/ai/providers', { bodyLimit: 4096 }, (request) => {
    const { enabled, provider, model, endpoint } = validateProfile(db, request.body)
    db.prepare(
      'INSERT INTO ai_settings(id,body) VALUES(1,?) ON CONFLICT(id) DO UPDATE SET body=excluded.body',
    ).run(JSON.stringify({ enabled, provider, model, endpoint }))
    return status(db)
  })
  app.post('/api/ai/test', { bodyLimit: 4096 }, (request) =>
    testProvider(validateProfile(db, request.body, true)),
  )
  app.post('/api/ai/summary', { bodyLimit: 4096 }, (request, reply) => {
    const input = summary.parse(request.body)
    return automatedSummary(market, input.selection, input.lang, { db, ...input, signal: interrupt(reply) })
  })
  app.get('/api/ai/conversations', (request) => {
    const { offset } = z
      .object({ offset: z.coerce.number().int().nonnegative().default(0) })
      .parse(request.query)
    return db
      .prepare('SELECT * FROM ai_conversations ORDER BY updatedAt DESC,rowid DESC LIMIT 100 OFFSET ?')
      .all(offset)
      .map((row) => ({ ...row, selection: JSON.parse(String(row.selection)) }) as Conversation)
  })
  app.get('/api/ai/conversations/:id', (request) => {
    const { id } = params.parse(request.params)
    if (!db.prepare('SELECT id FROM ai_conversations WHERE id=?').get(id))
      throw fail('Unknown conversation.', 404)
    return db
      .prepare('SELECT body FROM ai_messages WHERE conversationId=? ORDER BY rowid DESC LIMIT 100')
      .all(id)
      .reverse()
      .map((row) => JSON.parse(String(row.body)) as ChatRecord)
  })
  app.delete('/api/ai/conversations/:id', (request) => {
    const { id } = params.parse(request.params)
    return { removed: db.prepare('DELETE FROM ai_conversations WHERE id=?').run(id).changes === 1 }
  })
  app.post(
    '/api/ai/chat',
    { bodyLimit: 16384, config: { rateLimit: { max: 30, timeWindow: '1 minute' } } },
    (request, reply) => {
      const input = chat.parse(request.body)
      if (input.conversationId) {
        const row = db
          .prepare('SELECT selection FROM ai_conversations WHERE id=?')
          .get(input.conversationId)
        if (!row || !same(JSON.parse(String(row.selection)), input.selection))
          throw fail('Start a new conversation for this market.', 409)
      }
      const signal = interrupt(reply)
      const config = status(db)
      if (input.useProvider && config.ready) {
        if (
          input.target?.provider !== config.provider ||
          input.target.endpoint !== config.endpoint ||
          input.target.model !== config.model
        )
          throw fail('Review the selected provider before sending.', 409)
      }
      const previous =
        input.conversationId && input.useProvider && input.includePrevious
          ? db
              .prepare(
                "SELECT json_extract(body,'$.prompt') AS prompt FROM ai_messages WHERE conversationId=? ORDER BY rowid DESC LIMIT 3",
              )
              .all(input.conversationId)
              .reverse()
              .map((row) => String(row.prompt))
              .filter((text) => !sensitive(text))
          : []
      async function* respond() {
        try {
          const result = await automatedSummary(market, input.selection, input.lang, {
            db,
            ...input,
            signal,
            aggregate: input.useProvider && config.ready && config.sources.includes('coinpaprika'),
          })
          signal.throwIfAborted()
          const record: ChatRecord = {
            ...result,
            id: randomUUID(),
            conversationId: input.conversationId ?? randomUUID(),
            time: clock(),
            lang: input.lang,
            prompt: input.prompt,
            mode: 'automated',
            shared: [],
          }
          if (config.ready && input.useProvider) {
            let interpretation = ''
            try {
              for await (const text of generate(config, input, result.snapshot, signal, fetch, previous)) {
                interpretation += text
                yield encode({ type: 'delta', text })
              }
              signal.throwIfAborted()
              record.markdown = interpretation.trim() + '\n\n---\n\n' + result.markdown
              record.mode = 'provider'
              record.model = config.model
              record.provider = config.provider
              record.shared = [
                ...new Set(
                  approvedEvidence(result.snapshot, config, input.includePortfolio).map((f) => f.category),
                ),
              ]
              if (previous.length) record.shared.push('previous questions')
            } catch {
              signal.throwIfAborted()
              record.warning = 'provider'
            }
          } else if (input.useProvider) record.warning = 'disabled'
          signal.throwIfAborted()
          store(db, record, !input.conversationId)
          yield encode({ type: 'done', record })
        } catch {
          if (!signal.aborted)
            yield encode({ type: 'error', message: 'Cannot prepare the local research summary.' })
        }
      }
      return reply.type('application/x-ndjson; charset=utf-8').send(Readable.from(respond()))
    },
  )
}
