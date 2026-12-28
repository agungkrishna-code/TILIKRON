import { fileURLToPath } from 'node:url'
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js'
import { openDatabase } from './database'
import { createMarket } from './market'

// Clients can launch the server from a different directory. Resolve only the
// location of this installed module, never any user-controlled message field.
process.chdir(fileURLToPath(new URL('../../../', import.meta.url)))
const { researchServer } = await import('./mcp/tools')
const db = openDatabase()
const market = createMarket(db)
const server = researchServer(db, market)
let closed = false
function close() {
  if (closed) return
  closed = true
  market.close()
  db.close()
}
server.server.onclose = close
process.stdin.once('end', close)
try {
  await server.connect(new StdioServerTransport())
} catch {
  close()
  process.stderr.write('Tilikron MCP could not initialize the stdio transport.\n')
  process.exitCode = 1
}
