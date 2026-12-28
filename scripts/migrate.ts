import { loadEnv } from '../apps/api/src/launch'
import { createApp } from '../apps/api/src/app'
import { dbPath } from '../apps/api/src/database'
loadEnv()
process.env.TILIKRON_OFFLINE = '1'
const server = await createApp()
await server.ready()
await server.close()
console.log('Tilikron SQLite OK', dbPath())
