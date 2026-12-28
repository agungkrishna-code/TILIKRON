import { existsSync } from 'node:fs'
import { z } from 'zod'
import { createApp } from './app'
export function loadEnv() {
  if (existsSync('.env')) process.loadEnvFile('.env')
  return z
    .object({
      TILIKRON_PORT: z.coerce.number().int().min(1024).max(65535).default(5173),
      TILIKRON_OFFLINE: z.enum(['1', '0']).optional(),
    })
    .parse(process.env)
}
export async function serve(production: boolean) {
  const config = loadEnv()
  const app = await createApp({ production, logging: true })
  let url: string
  try {
    url = await app.listen({ port: production ? config.TILIKRON_PORT : 0, host: '127.0.0.1' })
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'EADDRINUSE') throw error
    url = await app.listen({ port: 0, host: '127.0.0.1' })
  }
  const close = async () => {
    await app.close()
    process.exit(0)
  }
  process.once('SIGTERM', close)
  process.once('SIGINT', close)
  return { app, url, port: config.TILIKRON_PORT }
}
