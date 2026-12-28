import { expect, test, type Page } from '@playwright/test'

const home = { base: 'BTC', provider: 'binance', quote: 'USDT', type: 'spot', interval: '1D' }
const old = { ...home, provider: 'coinbase', quote: 'USD' }
const legacy = { home: old, selection: { ...old, interval: '1m' }, auto: false, bottom: true, refresh: 30 }
const saved = (page: Page) => page.evaluate(() => JSON.parse(localStorage.getItem('tilikron.workspace')!))

test.beforeEach(async ({ request }) => {
  // Keep the watchlist scoped to these scenarios. Advancing the clock otherwise
  // polls every unrelated Gate symbol against the same server in a few seconds.
  await request.post('/api/preferences', { data: { lang: 'en', lists: { Markets: ['BTC', 'ETH'] } } })
})

test('legacy server preferences migrate once and opening the bare URL uses home, not the last market', async ({
  page,
  request,
}) => {
  await request.post('/api/preferences', { data: legacy })
  await page.goto('/')
  await expect(page.locator('.pair')).toContainText('BTC/USDT')
  await expect(page.locator('.pair')).toContainText('Binance')
  await expect
    .poll(async () => (await request.get('/api/preferences')).json())
    .toMatchObject({
      home,
      selection: home,
      auto: true,
      bottom: true,
      refresh: 30,
    })
  await page.locator('[data-symbol="ETH/USDT"]').first().click()
  await expect(page.locator('.pair')).toContainText('ETH/USDT')
  await page.goto('/')
  await expect(page.locator('.pair')).toContainText('BTC/USDT')
  await page.goto('/?' + new URLSearchParams(old))
  await expect(page.locator('.pair')).toContainText('Coinbase')
  await expect(page.locator('.pair')).toContainText('BTC/USD')
})

test('upgrading a tab with a local Coinbase default retains other settings and respects later customizations', async ({
  page,
}) => {
  await page.goto('/?' + new URLSearchParams(legacy.selection))
  await expect(page.locator('.pair')).toContainText('Coinbase')
  await page.evaluate((prefs) => localStorage.setItem('tilikron.workspace', JSON.stringify(prefs)), legacy)
  await page.reload()
  await expect(page.locator('.pair')).toContainText('Binance')
  expect(await saved(page)).toMatchObject({ auto: true, home, bottom: true, refresh: 30 })
  await page.getByRole('button', { name: 'Settings', exact: true }).click()
  await page.getByLabel('Pair and exchange').selectOption('binance-ETH')
  await page.getByRole('button', { name: 'Data sources' }).click()
  await page.getByLabel('Automatic exchange fallback').uncheck()
  await page.goto('/')
  await expect(page.locator('.pair')).toContainText('ETH/USDT')
  await expect(page.locator('.pair')).toContainText('Binance')
  expect(await saved(page)).toMatchObject({ auto: false, home: { ...home, base: 'ETH' } })
})

test('an outage keeps BTC/USDT spot and the timeframe, retries stale sources, and switches without a reload', async ({
  page,
}) => {
  let gateAttempts = 0
  const probed = new Set<string>()
  await page.route('**/api/markets/BTC/**', async (route) => {
    const url = new URL(route.request().url())
    const ticker = url.pathname.endsWith('/ticker')
    if (!ticker && !url.pathname.endsWith('/candles')) return route.continue()
    const venue = url.searchParams.get('provider')!
    probed.add(venue)
    if (venue === 'binance') return route.fulfill({ status: 503, json: { error: 'Outage' } })
    if (venue === 'gate' && !ticker) gateAttempts++
    const time = Math.floor(Date.now() / 1000)
    const meta = {
      ...home,
      provider: venue,
      interval: '15m',
      observedAt: time,
      retrievedAt: time,
      status: 'LIVE',
      quality: 'Test only',
      url: 'https://example.invalid',
    }
    // Each source fails for a different reason. A LIVE label alone cannot qualify one.
    if (venue === 'okx') meta.quote = 'USD'
    if (venue === 'kucoin') meta.observedAt -= 45
    if (venue === 'gate' && !ticker && gateAttempts === 1) meta.status = 'CACHED'
    const data = ticker
      ? { last: 45123, bid: 45122, ask: 45124, high: 45150, low: 44900, volume: 100, changePct: 1 }
      : [
          {
            time: Math.floor(time / 900) * 900,
            open: 45000,
            close: 45123,
            high: 45150,
            low: 44900,
            volume: 100,
            closed: false,
          },
        ]
    await route.fulfill({ json: { meta, data } })
  })
  await page.goto('/?' + new URLSearchParams({ ...home, interval: '15m' }))
  await expect(page.locator('.stale')).toContainText('UNAVAILABLE')
  await expect.poll(() => gateAttempts).toBe(1)
  await expect(page.locator('.pair')).toContainText('Binance')
  await expect(page.locator('.pair')).toContainText('Gate', { timeout: 20000 })
  await expect(page.locator('.pair')).toContainText('BTC/USDT')
  await expect(page.locator('.chartFoot')).toContainText('15m · LIVE')
  await expect(page.locator('.headline')).toContainText('45,123')
  await expect(page.locator('.toast')).toContainText('Binance → Gate')
  await expect(page.locator('.stale')).toHaveCount(0)
  expect(gateAttempts).toBe(2)
  expect([...probed].sort()).toEqual(['binance', 'gate', 'kucoin', 'okx'])
  expect(await saved(page)).toMatchObject({
    home,
    selection: { ...home, provider: 'gate', interval: '15m' },
  })
})

const primary = { ...home, interval: '15m' }
const secondary = { ...primary, provider: 'gate' }

// Gate is healthy throughout these tests. Only Binance changes state. A return
// to the primary venue therefore cannot be triggered by a second outage.
async function recoveryFeeds(page: Page) {
  await page.clock.install()
  const state = {
    binance: 'down' as 'down' | 'cached-candles' | 'live',
    cachedChecks: 0,
    healthyChecks: 0,
    gateTicks: 0,
  }
  await page.route('**/api/markets/BTC/**', async (route) => {
    const url = new URL(route.request().url())
    const ticker = url.pathname.endsWith('/ticker')
    if (!ticker && !url.pathname.endsWith('/candles')) return route.continue()
    const provider = url.searchParams.get('provider')
    if (
      (provider !== 'gate' && provider !== 'binance') ||
      (provider === 'binance' && state.binance === 'down') ||
      url.searchParams.get('quote') !== primary.quote ||
      url.searchParams.get('type') !== primary.type ||
      url.searchParams.get('interval') !== primary.interval
    ) {
      return route.fulfill({ status: 503, json: { error: 'Fixture unavailable' } })
    }
    // Timestamps must follow the browser clock when advancing the retry timers.
    const time = await page.evaluate(() => Math.floor(Date.now() / 1000))
    const cached = provider === 'binance' && !ticker && state.binance === 'cached-candles'
    const observedAt = cached ? time - 60 : time
    const start = Math.floor(observedAt / 900) * 900
    const last = provider === 'gate' ? 45123 : 45246
    const meta = {
      ...primary,
      provider,
      observedAt,
      retrievedAt: observedAt,
      status: cached ? 'CACHED' : 'LIVE',
      quality: 'Isolated recovery fixture',
      url: 'https://example.invalid/' + provider + url.pathname,
    }
    const data = ticker
      ? { last, bid: last - 1, ask: last + 1, high: last + 50, low: last - 80, volume: 4500, changePct: 1 }
      : Array.from({ length: 120 }, (_, i) => {
          const close = last + (i % 7) - (119 % 7)
          return {
            time: start - (119 - i) * 900,
            open: close - 1,
            high: close + 4,
            low: close - 3,
            close,
            volume: 30 + (i % 12),
            closed: i !== 119,
          }
        })
    await route.fulfill({ json: { meta, data } })
    if (provider === 'gate' && ticker) state.gateTicks++
    if (provider === 'binance' && !ticker) {
      if (cached) state.cachedChecks++
      else state.healthyChecks++
    }
  })
  return state
}

async function expectVenue(page: Page, venue: 'Binance' | 'Gate') {
  await expect(page.locator('.pair')).toContainText(venue)
  await expect(page.locator('.pair')).toContainText('BTC/USDT')
  await expect(page.locator('.chartFoot')).toContainText('15m · LIVE')
  await expect(page.locator('.headline')).toContainText(venue === 'Gate' ? '45,123' : '45,246')
  await expect(page.locator('.stale')).toHaveCount(0)
  await expect(page).toHaveURL((url) =>
    Object.entries(venue === 'Gate' ? secondary : primary).every(([k, v]) => url.searchParams.get(k) === v),
  )
}

test('returns to recovered Binance on the first check while Gate stays LIVE on BTC/USDT 15m', async ({
  page,
}) => {
  const feeds = await recoveryFeeds(page)
  await page.goto('/?' + new URLSearchParams(primary))
  await expectVenue(page, 'Gate')
  expect(await saved(page)).toMatchObject({ home, selection: secondary })
  feeds.binance = 'live'
  await page.clock.fastForward(11_000)
  await expectVenue(page, 'Binance')
  expect(feeds.healthyChecks).toBeGreaterThan(0)
  expect(await saved(page)).toMatchObject({ home, selection: primary })
})

test('an automatic detour survives reload and waits for both a fresh Binance ticker and candles', async ({
  page,
}) => {
  const feeds = await recoveryFeeds(page)
  await page.goto('/?' + new URLSearchParams(primary))
  await expectVenue(page, 'Gate')
  await page.reload()
  await expectVenue(page, 'Gate')
  const polls = feeds.gateTicks
  feeds.binance = 'cached-candles'
  await page.clock.fastForward(11_000)
  await expect.poll(() => feeds.cachedChecks).toBeGreaterThan(0)
  await expectVenue(page, 'Gate')

  // Allow Gate's normal quote poll to complete before advancing to the retry.
  await page.clock.fastForward(2_500)
  await expect.poll(() => feeds.gateTicks).toBeGreaterThan(polls)
  feeds.binance = 'live'
  await page.clock.fastForward(13_500)
  await expectVenue(page, 'Binance')
  expect(feeds.healthyChecks).toBeGreaterThan(0)
  expect(await saved(page)).toMatchObject({ home, selection: primary })
})

test('an explicit Gate deep link stays on Gate when Binance is also healthy', async ({ page }) => {
  const feeds = await recoveryFeeds(page)
  feeds.binance = 'live'
  await page.goto('/?' + new URLSearchParams(secondary))
  await expectVenue(page, 'Gate')
  const polls = feeds.gateTicks
  await page.clock.fastForward(13_000)
  await expect.poll(() => feeds.gateTicks).toBeGreaterThan(polls)
  await expectVenue(page, 'Gate')
  expect(feeds.healthyChecks).toBe(0)
})
