import { test, expect } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'
test('WCAG A/AA automated scan of the five workspaces, Settings and Intelligence', async ({
  page,
  request,
}) => {
  await request.post('/api/preferences', { data: { lang: 'en' } })
  for (const [name, path, ready] of [
    ['Terminal', '/', '.chartCanvas canvas'],
    ['Research', '/research', '.heat'],
    ['Lab', '/lab', '.qt-tabs'],
    ['Simulator', '/simulator?base=BTC&quote=USD&provider=coinbase&type=spot&interval=1D', '.sim-submit'],
    ['Data', '/data', '.tk-response'],
    ['Settings', '/', '.chartCanvas canvas'],
    ['Intelligence', '/', '.chartCanvas canvas'],
  ]) {
    await test.step(name, async () => {
      await page.goto(path)
      await page.locator(ready).first().waitFor()
      if (name === 'Settings') {
        await page.getByRole('button', { name, exact: true }).click()
        await page.getByRole('dialog').getByLabel('Language', { exact: true }).waitFor()
      }
      if (name === 'Intelligence') {
        await page.locator('.rightPanel').getByText(name, { exact: true }).click()
        await page.getByText('Automated Summary', { exact: true }).first().waitFor()
      }
      await page.evaluate(() => document.fonts.ready)
      const { violations } = await new AxeBuilder({ page })
        .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
        .analyze()
      expect(
        violations.map((v) => ({ id: v.id, targets: v.nodes.map((n) => n.target) })),
        name,
      ).toEqual([])
    })
  }
})
