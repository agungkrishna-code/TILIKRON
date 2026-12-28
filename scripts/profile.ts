import { chromium } from '@playwright/test'
import { createApp } from '../apps/api/src/app'
import { setTimeout as delay } from 'node:timers/promises'
import assert from 'node:assert/strict'
process.env.TILIKRON_OFFLINE = '1'
const start = performance.now()
const app = await createApp({ path: ':memory:', production: true })
const url = await app.listen({ port: 0, host: '127.0.0.1' })
const ready = performance.now() - start
const browser = await chromium.launch()
try {
  const page = await browser.newPage({ viewport: { width: 1366, height: 768 } })
  const cdp = await page.context().newCDPSession(page)
  await cdp.send('Performance.enable')
  async function metrics() {
    return Object.fromEntries(
      (await cdp.send('Performance.getMetrics')).metrics.map((m) => [m.name, m.value]),
    )
  }
  const render = performance.now()
  // Pin the original OpenTape USD series for this offline benchmark.
  await page.goto(url + '/?base=BTC&provider=coinbase&quote=USD&type=spot&interval=1D')
  await page.waitForSelector('.chartCanvas canvas')
  await page.waitForFunction(() => !!document.querySelector('.legend'))
  await page.evaluate(() => document.fonts.ready)
  const firstChart = performance.now() - render
  const before = performance.now()
  await page.locator('.watchItems .quote').nth(1).click()
  await page.waitForFunction(() => document.querySelector('.legend')?.textContent?.includes('ETH'))
  const switched = performance.now() - before
  await page.waitForLoadState('networkidle')
  const initial = await metrics()
  const timer = performance.now(),
    cpu = process.cpuUsage()
  await delay(6000)
  const usage = process.cpuUsage(cpu),
    elapsed = performance.now() - timer
  const final = await metrics()
  const width = await page.locator('.canvas').evaluate((el) => el.clientWidth)
  assert(width > 600)
  console.log(
    JSON.stringify(
      {
        scenario: 'Chromium 1366x768, local production build, OpenTape offline, fresh in-memory SQLite',
        apiReadyMs: Math.round(ready),
        timeToChartAndFontsMs: Math.round(firstChart),
        switchToEthMs: Math.round(switched),
        idleMs: Math.round(elapsed),
        chartWidth: width,
        backendRSSMiB: Math.round(process.memoryUsage().rss / 1048576),
        backendCpuSingleCorePct: +((usage.user + usage.system) / elapsed / 10).toFixed(2),
        rendererJSHeapMiB: +(final.JSHeapUsedSize / 1048576).toFixed(2),
        rendererTaskPct: +(((final.TaskDuration - initial.TaskDuration) * 100000) / elapsed).toFixed(2),
      },
      null,
      2,
    ),
  )
} finally {
  await browser.close()
  await app.close()
}
