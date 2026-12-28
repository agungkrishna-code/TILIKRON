import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwind from '@tailwindcss/vite'
import { resolve } from 'node:path'
export default defineConfig({
  root: 'apps/web',
  plugins: [react(), tailwind()],
  resolve: { alias: { '@shared': resolve('packages/shared') } },
  server: {
    host: '127.0.0.1',
    fs: { strict: true, allow: [resolve('apps/web'), resolve('packages'), resolve('node_modules')] },
  },
  build: {
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            { name: 'charts', test: /node_modules[\\/]lightweight-charts/ },
            { name: 'react', test: /node_modules[\\/](react|react-dom|react-router|scheduler)[\\/]/ },
            {
              name: 'controls',
              test: /node_modules[\\/](@radix-ui|@floating-ui|motion|motion-dom|framer-motion|lucide-react)[\\/]/,
            },
          ],
        },
      },
    },
    outDir: resolve('dist/web'),
    emptyOutDir: true,
  },
})
