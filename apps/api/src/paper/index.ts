import type { DatabaseSync } from 'node:sqlite'
import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import { PaperExchange, type PaperMarket } from './exchange'
import { getAccount, getFills, getOrders, readPortfolio } from './ledger'
import { quoteSchema } from './rules'

export { readPortfolio } from './ledger'
export type { Portfolio, PaperAccount, PaperOrder, PaperFill } from './types'

const query = z.strictObject({ quote: quoteSchema.default('USD') })
const page = query.extend({
  limit: z.coerce.number().int().min(1).max(500).default(100),
  offset: z.coerce.number().int().min(0).max(10000000).default(0),
})

export function register(app: FastifyInstance, db: DatabaseSync, market: PaperMarket) {
  const exchange = new PaperExchange(db, market)
  app.get('/api/paper/portfolio', (request) => readPortfolio(db, query.parse(request.query).quote))
  app.get('/api/paper/orders', (request) => {
    const { quote, limit, offset } = page.parse(request.query)
    const row = getAccount(db, quote)
    return row ? getOrders(db, row.id, true, limit, offset) : []
  })
  app.get('/api/paper/history', (request) => {
    const { quote, limit, offset } = page.parse(request.query)
    const row = getAccount(db, quote)
    return row ? getFills(db, row.id, limit, offset) : []
  })
  app.post('/api/paper/accounts', (request) => exchange.createAccount(request.body))
  app.post('/api/paper/orders', (request) => exchange.submit(request.body))
  app.post('/api/paper/orders/:id/cancel', (request) =>
    exchange.cancel(z.object({ id: z.uuid() }).parse(request.params).id),
  )
  app.post('/api/paper/reset', (request) => exchange.reset(request.body))
  let poll: ReturnType<typeof setInterval> | undefined
  const advance = () => void exchange.refresh().catch(() => app.log.warn('Paper order refresh failed'))
  app.addHook('onListen', async () => {
    advance()
    poll = setInterval(advance, 5000)
    poll.unref()
  })
  app.addHook('onClose', async () => {
    if (poll) clearInterval(poll)
    exchange.close()
  })
}
