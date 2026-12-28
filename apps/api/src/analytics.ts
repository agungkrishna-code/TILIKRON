import type { FastifyInstance } from 'fastify'
import { readFileSync } from 'node:fs'
import { z } from 'zod'
import type { MarketService } from './market'
import { selection, symbols, archive } from '@shared/common'
import { summarize } from '@shared/indicators'
export function pearson(rows: [number, number][], minimum = 10) {
  const n = rows.length
  if (n < minimum) return null
  const mx = rows.reduce((t, r) => t + r[0], 0) / n,
    my = rows.reduce((t, r) => t + r[1], 0) / n
  let a = 0,
    b = 0,
    c = 0
  for (const [x, y] of rows) {
    a += (x - mx) * (y - my)
    b += (x - mx) ** 2
    c += (y - my) ** 2
  }
  return b && c ? Math.min(1, Math.max(-1, a / Math.sqrt(b * c))) : null
}
export function history(base: string) {
  z.enum(symbols).parse(base)
  return JSON.parse(readFileSync('vendor/opentape/lab/prices/' + base + '.json', 'utf8')) as number[][]
}
export function correlations(bases: string[], days: number) {
  const sources = bases.map(archive)
  const rows = bases.map(history)
  const end = Math.min(...rows.map((r) => r.at(-1)![0]))
  const series = rows.map(
    (bars) =>
      new Map(
        bars.flatMap(([t, , , , close], i) =>
          i > 0 && t <= end && t > end - 86400 * days && bars[i - 1][0] === t - 86400
            ? [[t, close / bars[i - 1][4] - 1] as const]
            : [],
        ),
      ),
  )
  const matrix = series.map((a) =>
    series.map((b) => {
      const pairs = Array.from(a)
        .filter(([t]) => b.has(t))
        .map(([t, x]) => [x, b.get(t)!] as [number, number])
      return { n: pairs.length, r: pearson(pairs) }
    }),
  )
  return { end, days, sources, matrix, status: 'HISTORICAL' }
}
export function analyticsRoutes(app: FastifyInstance, market: MarketService) {
  app.get('/api/research/correlation', async (req) => {
    const p = z
      .object({
        symbols: z
          .string()
          .transform((s) => s.split(','))
          .pipe(z.array(z.enum(symbols)).min(2).max(20)),
        days: z.coerce.number().int().min(10).max(1095),
      })
      .parse(req.query)
    return correlations(p.symbols, p.days)
  })
  app.get('/api/markets/:base/indicators', async (req) => {
    const s = selection.parse({ ...(req.query as object), ...(req.params as object) })
    const rows = await market.candles(s)
    return { meta: rows.meta, data: summarize(rows.data, s.interval) }
  })
}
