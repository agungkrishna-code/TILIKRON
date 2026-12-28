import { test, expect } from '@playwright/test'
const coinbaseDaily = '?base=BTC&quote=USD&provider=coinbase&type=spot&interval=1D'
test.beforeEach(async ({ request }) => {
  await request.post('/api/preferences', { data: { lang: 'en' } })
})
test('local alerts can be created, edited, paused and removed without notification permission', async ({
  page,
}) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Alerts', exact: true }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByLabel('Threshold').fill('50000')
  await dialog.getByRole('button', { name: 'Create alert' }).click()
  await expect(dialog.locator('.alertRow')).toContainText('50000')
  await dialog.getByRole('button', { name: 'Edit' }).click()
  await dialog.getByLabel('Threshold').fill('51000')
  await dialog.getByRole('button', { name: 'Update alert' }).click()
  await expect(dialog.locator('.alertRow')).toContainText('51000')
  await dialog.getByRole('button', { name: 'Disable', exact: true }).click()
  await expect(dialog.getByRole('button', { name: 'Enable', exact: true })).toBeVisible()
  page.once('dialog', (d) => d.accept())
  await dialog.getByRole('button', { name: 'Delete' }).click()
  await expect(dialog.locator('.alertRow')).toHaveCount(0)
})
test('chart types, historical paging, toolbar, screenshot and fullscreen', async ({ page }) => {
  await page.goto('/' + coinbaseDaily)
  await expect(page.locator('.pair')).toContainText('Coinbase')
  await expect(page.locator('.chartCanvas')).toHaveAttribute('aria-label', /1000 bars/)
  await page.getByRole('button', { name: 'Load earlier history' }).click()
  await expect(page.locator('.chartCanvas')).toHaveAttribute('aria-label', /2000 bars/)
  await page.getByRole('button', { name: 'Chart type' }).click()
  await page.getByRole('menuitem', { name: 'Area' }).click()
  await page.getByRole('button', { name: 'Fit chart' }).click()
  await page.keyboard.press('f')
  await expect(page.locator('.terminal')).toHaveClass(/full/)
  await page.keyboard.press('Escape')
  await expect(page.locator('.terminal')).not.toHaveClass(/full/)
  await page.getByRole('button', { name: 'Reset view' }).click()
  const screenshot = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Export chart PNG' }).click()
  expect((await screenshot).suggestedFilename()).toMatch(/BTC-USD-coinbase-1D.png/)
  await page.getByRole('button', { name: 'Compare', exact: true }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'ETH Ethereum' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'ETH/USD Coinbase · Spot' }).click()
  await expect(page.locator('.legend')).toContainText('ETH/USD')
})
test('manual fallback preserves stale venue, automatic mode only switches to a matching fresh series', async ({
  page,
}) => {
  await page.goto('/')
  await expect(page.locator('.pair')).toContainText('Binance')
  await page.getByRole('button', { name: 'Settings', exact: true }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByRole('button', { name: 'Data sources', exact: true }).click()
  const automatic = dialog.getByLabel('Automatic exchange fallback')
  await expect(automatic).toBeChecked()
  const saved = page.waitForResponse(
    (res) => res.url().endsWith('/api/preferences') && res.request().method() === 'POST' && res.ok(),
  )
  await automatic.uncheck()
  await saved
  await expect(automatic).not.toBeChecked()
  await page.keyboard.press('Escape')
  await page.route('**/api/markets/BTC/**', async (route) => {
    const url = new URL(route.request().url()),
      isTicker = url.pathname.endsWith('/ticker')
    const provider = url.searchParams.get('provider')!
    if (!['coinbase', 'kraken'].includes(provider) || (!isTicker && !url.pathname.endsWith('/candles')))
      return route.continue()
    const time = Math.floor(Date.now() / 1000)
    const today = Math.floor(time / 86400) * 86400
    const meta = {
      base: 'BTC',
      quote: 'USD',
      provider,
      type: 'spot',
      interval: '1D',
      observedAt: time,
      retrievedAt: time,
      status: provider === 'kraken' ? 'LIVE' : 'CACHED',
      quality: 'Test only',
      url: 'https://example.invalid',
    }
    const data = isTicker
      ? {
          last: provider === 'kraken' ? 42001 : 42000,
          bid: 41999,
          ask: 42002,
          high: 42200,
          low: 41900,
          volume: 999,
          changePct: 1,
        }
      : [
          {
            time: today - 86400,
            open: 42000,
            high: 42200,
            low: 41900,
            close: 42001,
            volume: 999,
            closed: true,
          },
          {
            time: today,
            open: 42001,
            high: 42100,
            low: 41950,
            close: provider === 'kraken' ? 42001 : 42000,
            volume: 250,
            closed: false,
          },
        ]
    await route.fulfill({ json: { meta, data } })
  })
  await page.goto('/' + coinbaseDaily)
  await expect(page.locator('.stale')).toContainText('CACHED')
  await expect(page.locator('.pair')).toContainText('Coinbase')
  await page.getByRole('button', { name: 'Settings', exact: true }).click()
  await dialog.getByRole('button', { name: 'Data sources', exact: true }).click()
  await expect(automatic).not.toBeChecked()
  await automatic.check()
  await expect(dialog).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.locator('.pair')).toContainText('Kraken')
  await expect(page.locator('.pair')).toContainText('BTC/USD')
  await expect(page.locator('.headline')).toContainText('42,001')
})
test('forecast snapshot, GFM report and print view keep the original asset', async ({ page }) => {
  await page.goto('/research' + coinbaseDaily)
  await page.getByRole('button', { name: 'Forecast', exact: true }).click()
  await page.getByRole('button', { name: 'Save report', exact: true }).click()
  await expect(page.locator('.toast')).toContainText('Forecast saved')
  await page.getByRole('button', { name: 'Notes', exact: true }).click()
  const modal = page.getByRole('dialog')
  await modal.getByPlaceholder('Search notes').fill('BTC/USD')
  await modal.locator('.saved').filter({ hasText: 'Forecast' }).first().click()
  await expect(modal.locator('.prose table')).toContainText('Flat-price baseline')
  await modal.getByRole('button', { name: 'Favorite', exact: true }).click()
  await expect(modal.getByRole('button', { name: 'Favorite', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  )
  await page.emulateMedia({ media: 'print' })
  await expect(page.locator('article h1')).toContainText('BTC/USD')
  await expect(page.locator('article h1')).toBeVisible()
  expect((await page.pdf({ format: 'A4' })).length).toBeGreaterThan(10000)
})
