import { createServer } from 'vite'
import { serve } from '../apps/api/src/launch'
const { url, port } = await serve(false)
const vite = await createServer({
  server: { port, host: '127.0.0.1', proxy: { '/api': { target: url, ws: true, changeOrigin: false } } },
})
await vite.listen()
vite.printUrls()
