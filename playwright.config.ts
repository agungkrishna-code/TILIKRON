import { defineConfig } from '@playwright/test'
export default defineConfig({
  testDir: 'tests/e2e',
  testMatch: '**/*.spec.ts',
  workers: 1,
  timeout: 75000,
  expect: { timeout: 15000 },
  reporter: 'list',
  use: {
    actionTimeout: 10000,
    baseURL: 'http://127.0.0.1:5208',
    viewport: { width: 1366, height: 768 },
    screenshot: 'only-on-failure',
    trace: 'retain-on-failure',
  },
  webServer: {
    command: 'node --import tsx tests/e2e/server.ts',
    url: 'http://127.0.0.1:5208/api/health',
    timeout: 40000,
    reuseExistingServer: false,
  },
})
