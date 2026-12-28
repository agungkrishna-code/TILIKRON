import Fastify from 'fastify'
import { resolve } from 'node:path'
import rateLimit from '@fastify/rate-limit'
import websocket from '@fastify/websocket'
import files from '@fastify/static'
import { z } from 'zod'
import { openDatabase } from './database'
import { createMarket, register as feeds, type MarketService } from './market'
import { register as quant } from './quant'
import { register as paper } from './paper'
import { register as ai } from './ai'
import { alertRoutes } from './alerts'
import { analyticsRoutes } from './analytics'
import { workspaceRoutes } from './workspace'
import { catalogRoutes } from './catalog'
export async function createApp(
  options: { path?: string; market?: MarketService; production?: boolean; logging?: boolean } = {},
) {
  const db = openDatabase(options.path)
  const app = Fastify({
    logger: options.logging
      ? { level: 'info', redact: ['req.headers.authorization', 'req.headers.cookie', 'body', 'req.body'] }
      : false,
    logController: new Fastify.LogController({ disableRequestLogging: true }),
    bodyLimit: 2_000_000,
    requestTimeout: 30000,
  })
  const market = options.market ?? createMarket(db)
  app.addHook('onClose', async () => {
    market.close()
    db.close()
  })
  app.addHook('onRequest', async (req, res) => {
    const host = req.headers.host ?? ''
    const origin = req.headers.origin
    if (
      !/^(?:localhost|127\.0\.0\.1)(?::\d{1,5})?$/.test(host) ||
      (origin !== undefined && origin !== 'http://' + host) ||
      req.headers['sec-fetch-site'] === 'cross-site'
    )
      return res.code(403).send({ error: 'Local origin required' })
    if (req.method === 'POST' && !req.headers['content-type']?.startsWith('application/json'))
      return res.code(415).send({ error: 'Expected JSON' })
    res
      .header('X-Content-Type-Options', 'nosniff')
      .header('Referrer-Policy', 'no-referrer')
      .header('X-Frame-Options', 'DENY')
      .header(
        'Content-Security-Policy',
        "default-src 'self'; script-src 'self'; connect-src 'self' ws://127.0.0.1:* ws://localhost:*; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; object-src 'none'; frame-ancestors 'none'; base-uri 'none'",
      )
    if (req.url.startsWith('/api/')) res.header('Cache-Control', 'no-store')
  })
  await app.register(rateLimit, {
    allowList: (req) => !req.url.startsWith('/api/'),
    max: 480,
    timeWindow: '1 minute',
  })
  await app.register(websocket, { options: { maxPayload: 32768 } })
  app.setErrorHandler((err, _req, res) => {
    if (err instanceof Error && err.name === 'AbortError')
      return res.code(499).send({ error: 'Request cancelled' })
    if (err instanceof z.ZodError)
      return res.code(400).send({
        error: err.issues
          .map((i) => i.path.join('.') + ' ' + i.message)
          .join(', ')
          .slice(0, 450),
      })
    const code = (err as { statusCode?: number })?.statusCode ?? 500
    if (code === 500)
      app.log.warn({ type: err instanceof Error ? err.name : 'unexpected' }, 'Request failed')
    return res
      .code(code)
      .send({
        error:
          code === 500
            ? 'Unexpected local service error'
            : err instanceof Error
              ? err.message
              : 'Request failed',
      })
  })
  app.get('/api/health', async () => ({
    database: !!db.prepare('SELECT 1').get(),
    version: '1.0.0',
    time: Math.floor(Date.now() / 1000),
  }))
  workspaceRoutes(app, db)
  catalogRoutes(app)
  analyticsRoutes(app, market)
  alertRoutes(app, db, market)
  for (const register of [feeds, quant, paper, ai]) await register(app, db, market)
  if (options.production) {
    await app.register(files, { root: resolve('dist/web') })
    app.setNotFoundHandler((req, res) =>
      req.method === 'GET' && !req.url.startsWith('/api/') && req.headers.accept?.includes('text/html')
        ? res.sendFile('index.html')
        : res.code(404).send({ error: 'Not found' }),
    )
  }
  return app
}
