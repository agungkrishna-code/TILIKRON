import { defineConfig } from 'vitest/config'
import { resolve } from 'node:path'
export default defineConfig({
  resolve: { alias: { '@shared': resolve('packages/shared') } },
  test: {
    include: ['{apps,packages,tests}/**/*.test.{ts,tsx}'],
    testTimeout: 30000,
    exclude: ['**/node_modules/**'],
    env: { TILIKRON_OFFLINE: '1' },
  },
})
