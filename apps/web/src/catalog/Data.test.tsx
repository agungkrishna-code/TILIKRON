// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { archive } from '@shared/common'
import entries from '../../../../vendor/opentape/catalog.json'
import Data from './Data'
import { example, languages, localize } from './entries'
import { JsonViewer } from './JsonViewer'
import { defaults, useStore } from '../state'

afterEach(() => {
  cleanup()
  useStore.setState(defaults)
  localStorage.clear()
  vi.unstubAllGlobals()
})
it('renders safe text, collapsible branches and bounded initial JSON lists', () => {
  const { container } = render(
    <JsonViewer
      tree
      data={{ message: '<img src=x onerror="bad()">', items: Array.from({ length: 200 }, (_, i) => i) }}
    />,
  )
  expect(container.querySelector('img')).toBeNull()
  expect(container.textContent).toContain('<img')
  fireEvent.click(screen.getByRole('button', { name: /items/ }))
  expect(screen.getByText('[59]')).toBeTruthy()
  expect(screen.queryByText('[60]')).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: /Show more/ }))
  expect(screen.getByText('[60]')).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: /items/ }))
  expect(screen.queryByText('[59]')).toBeNull()
})
it('localizes all entries and preserves the exact upstream URL in every code example', () => {
  expect(entries).toHaveLength(42)
  for (const e of entries) {
    expect(localize(e, true).description).not.toBe(e.description)
    for (const lang of languages) expect(example(e, lang)).toContain(e.url)
  }
})
it('finds, saves and runs a registered request with no custom URL or parameters', async () => {
  const value = {
    id: 'binance-ticker',
    retrievedUTC: '2026-12-18T00:00:00Z',
    latency: 35,
    status: 200,
    data: { priceChangePercent: '2.15' },
  }
  const request = vi.fn(async (path: string) =>
    Response.json(path === '/api/catalog' ? entries : path === '/api/preferences' ? {} : value),
  )
  vi.stubGlobal('fetch', request)
  const client = new QueryClient()
  render(
    <QueryClientProvider client={client}>
      <Data selection={archive('BTC')} select={() => {}} instruments={[]} lang="en" />
    </QueryClientProvider>,
  )
  const search = await screen.findByRole('searchbox')
  fireEvent.change(search, { target: { value: 'binance-ticker' } })
  fireEvent.click(screen.getByRole('button', { name: 'Add favorite · 24h price change' }))
  expect(useStore.getState().catalogStars).toEqual(['binance-ticker'])
  fireEvent.click(screen.getByRole('button', { name: 'Run request' }))
  await screen.findByText('HTTP 200')
  expect(request).toHaveBeenCalledWith(
    '/api/catalog/binance-ticker/run',
    expect.objectContaining({ method: 'POST', body: '{}' }),
  )
  fireEvent.click(screen.getByRole('button', { name: 'JSON' }))
  expect(screen.getByText(/2\.15/).textContent).toContain('"priceChangePercent"')
  fireEvent.change(search, { target: { value: 'solana' } })
  expect(screen.queryByText('HTTP 200')).toBeNull()
  expect(screen.getByRole('heading', { name: 'Solana TVL history' })).toBeTruthy()
  client.clear()
})
