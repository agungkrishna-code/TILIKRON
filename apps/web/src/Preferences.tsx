import { lazy, Suspense, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { intervals, type ViewProps, type ProviderHealth } from '@shared'
import type { Capability } from '../../api/src/market/types'
import { api, download, post } from './api'
import { useStore, useL, set, ui, provider, stamp, notify, defaults, select } from './state'
import { Modal, Message, Metric } from './ui'
import { useGet } from './markets'
import './forms.css'
const AISettings = lazy(() => import('./ai/AISettings'))
function Sources() {
  const providers = useGet<Capability[]>('/api/providers'),
    health = useGet<ProviderHealth[]>('/api/providers/status', 15)
  const { auto, refresh } = useStore(),
    l = useL(),
    client = useQueryClient()
  return (
    <>
      <label className="option between">
        {l('Automatic exchange fallback', 'Beralih bursa otomatis')}
        <input type="checkbox" checked={auto} onChange={(e) => set({ auto: e.target.checked })} />
      </label>
      <p className="muted">
        {l(
          'The terminal keeps the same pair, market and timeframe. If Binance goes offline, it switches back as soon as the Binance price and chart are live again. Alerts and pending orders stay on their original exchange.',
          'Pasangan, pasar, dan interval tetap sama. Jika Binance terganggu, Terminal kembali otomatis saat harga dan grafik Binance sudah live. Peringatan dan order tertunda tetap di bursa asal.',
        )}
      </p>
      <label className="option between">
        {l('Refresh interval', 'Interval penyegaran')}
        <select value={refresh} onChange={(e) => set({ refresh: Number(e.target.value) })}>
          {[5, 10, 20, 30, 60, 120, 300].map((x) => (
            <option key={x} value={x}>
              {x} s
            </option>
          ))}
        </select>
      </label>
      <button
        className="btn"
        onClick={() => {
          void client.invalidateQueries()
          notify(l('Refreshing data', 'Memperbarui data'))
        }}
      >
        {l('Refresh now', 'Segarkan sekarang')}
      </button>
      {providers.data?.map((x) => {
        const h = health.data?.find((y) => y.provider === x.provider)
        return (
          <details key={x.provider}>
            <summary>
              {provider(x.provider)}{' '}
              <small>
                {h?.ok === true
                  ? 'OK · ' + h.latency + ' ms'
                  : h?.ok === false
                    ? l('Last request failed', 'Permintaan gagal')
                    : l('Not checked', 'Belum diperiksa')}
              </small>
            </summary>
            {!!h?.time && (
              <p>
                {stamp(h.time)} · {h.error}
              </p>
            )}
            <p>
              {[
                x.spot && 'Spot',
                x.book && l('Order book', 'Buku order'),
                x.trades && l('Trades', 'Transaksi'),
                x.ws && 'WebSocket',
                x.funding && 'Funding',
                x.interest && 'Open interest',
                x.futures && 'Futures',
                x.volatility && l('Volatility', 'Volatilitas'),
                ...x.research,
              ]
                .filter(Boolean)
                .join(' · ')}
            </p>
            <p>
              {x.symbols.join(', ')} {x.quotes.join(' / ')}
            </p>
            <small>{x.intervals.join(' · ')}</small>
          </details>
        )
      })}
      {providers.error && <Message error={providers.error} />}
    </>
  )
}
function Storage() {
  const l = useL(),
    db = useGet<{ bytes: number; cache: number }>('/api/storage')
  async function action(kind: string) {
    try {
      if (kind === 'export')
        download(
          'Tilikron-local.json',
          JSON.stringify(await api('/api/storage/export'), null, 2),
          'application/json',
        )
      else if (confirm(l('Confirm action for ', 'Konfirmasi tindakan untuk ') + kind + '?')) {
        if (kind === 'cache') await api('/api/markets/cache', { method: 'DELETE' })
        else await post('/api/paper/reset', { quote: kind, confirm: true })
        await db.refetch()
        notify(l('Done', 'Selesai'))
      }
    } catch (e) {
      notify((e as Error).message)
    }
  }
  return (
    <>
      <Metric label="SQLite">{db.data ? (db.data.bytes / 1048576).toFixed(2) + ' MB' : '—'}</Metric>
      <Metric label={l('Cached records', 'Baris cache')}>{db.data?.cache ?? '—'}</Metric>
      <p>
        {l(
          'The local export includes private reports, conversations and simulated orders. Store it securely.',
          'Ekspor mencakup laporan pribadi, percakapan, dan order simulasi. Simpan dengan aman.',
        )}
      </p>
      <div className="row wrap">
        <button className="btn" onClick={() => action('export')}>
          {l('Export local data', 'Ekspor data lokal')}
        </button>
        <button className="btn" onClick={() => action('cache')}>
          {l('Clear cache', 'Hapus cache')}
        </button>
      </div>
      <h3>Simulator</h3>
      <p>
        {l(
          'Reset removes all trades and positions in the selected virtual account.',
          'Reset menghapus seluruh transaksi dan posisi dalam akun virtual terpilih.',
        )}
      </p>
      <div className="row wrap">
        {['USD', 'USDT'].map((q) => (
          <button className="btn" key={q} onClick={() => action(q)}>
            Reset {q}
          </button>
        ))}
      </div>
    </>
  )
}
export default function Preferences(p: ViewProps) {
  const v = useStore(),
    l = useL()
  const [tab, open] = useState(v.modal === 'ai' ? 3 : v.modal === 'sources' ? 2 : 0)
  const items = [
    l('General', 'Umum'),
    l('Appearance', 'Tampilan'),
    l('Data sources', 'Sumber data'),
    'AI',
    l('Storage', 'Penyimpanan'),
  ]
  return (
    <Modal wide title={l('Settings', 'Pengaturan')}>
      <div className="preferences">
        <div className="prefTabs">
          {items.map((x, i) => (
            <button key={x} aria-pressed={tab === i} onClick={() => open(i)}>
              {x}
            </button>
          ))}
        </div>
        <section className="prefBody">
          <h2>{items[tab]}</h2>
          {tab === 0 && (
            <>
              <label className="option between">
                {l('Language', 'Bahasa')}
                <select
                  aria-label="Language"
                  value={v.lang}
                  onChange={(e) => set({ lang: e.target.value as 'en' | 'id' })}
                >
                  <option value="en">English</option>
                  <option value="id">Bahasa Indonesia</option>
                </select>
              </label>
              <label className="option between">
                {l('Timezone', 'Zona waktu')}
                <select value={v.zone} onChange={(e) => set({ zone: e.target.value })}>
                  {Array.from(new Set([defaults.zone, 'UTC', ...Intl.supportedValuesOf('timeZone')])).map(
                    (x) => (
                      <option key={x}>{x}</option>
                    ),
                  )}
                </select>
              </label>
              <label className="option between">
                {l('Number format', 'Format angka')}
                <select
                  value={v.locale}
                  onChange={(e) => set({ locale: e.target.value as typeof v.locale })}
                >
                  {['en-US', 'id-ID', 'de-DE'].map((x) => (
                    <option key={x} value={x}>
                      {x} · {(12345.67).toLocaleString(x)}
                    </option>
                  ))}
                </select>
              </label>
              <label className="option between">
                {l('ISO dates', 'Tanggal ISO')}
                <input type="checkbox" checked={v.iso} onChange={(e) => set({ iso: e.target.checked })} />
              </label>
              <h3>{l('Home market', 'Pasar utama')}</h3>
              <label className="option between">
                {l('Pair and exchange', 'Pasangan dan bursa')}
                <select
                  value={v.home.provider + '-' + v.home.base}
                  onChange={(e) => {
                    const i = p.instruments.find((x) => x.provider + '-' + x.base === e.target.value)!
                    set({
                      home: {
                        base: i.base,
                        type: i.type,
                        provider: i.provider,
                        quote: i.quote,
                        interval: v.home.interval,
                      },
                    })
                  }}
                >
                  {p.instruments.map((x) => (
                    <option key={x.provider + x.base} value={x.provider + '-' + x.base}>
                      {x.base}/{x.quote} · {provider(x.provider)} · {x.type}
                    </option>
                  ))}
                </select>
              </label>
              <label className="option between">
                {l('Timeframe', 'Interval')}
                <select
                  value={v.home.interval}
                  onChange={(e) =>
                    set({ home: { ...v.home, interval: e.target.value as typeof v.home.interval } })
                  }
                >
                  {intervals.map((x) => (
                    <option key={x}>{x}</option>
                  ))}
                </select>
              </label>
              <button className="btn" onClick={() => select(v.home)}>
                {l('Apply home market', 'Terapkan pasar utama')}
              </button>
              <small>
                Tilikron Terminal · Intelligence Across Time
                <br />
                TradingView Lightweight Charts™ Copyright (с) 2025{' '}
                <a href="https://www.tradingview.com/" target="_blank" rel="noreferrer">
                  TradingView, Inc.
                </a>
                <br />
                OpenTape © 2026 nekt0 · MIT
              </small>
            </>
          )}
          {tab === 1 && (
            <>
              {(['comfortable', 'left', 'right', 'bottom', 'grid', 'volume'] as const).map((k, i) => (
                <label className="option between" key={k}>
                  {l(
                    [
                      'Comfortable density',
                      'Watchlist',
                      'Context panel',
                      'Details panel',
                      'Grid',
                      'Volume',
                    ][i],
                    ['Tampilan renggang', 'Pantauan', 'Panel konteks', 'Panel detail', 'Kisi', 'Volume'][i],
                  )}
                  <input type="checkbox" checked={v[k]} onChange={(e) => set({ [k]: e.target.checked })} />
                </label>
              ))}
              <button className="btn" onClick={() => ui({ modal: 'chart' })}>
                {l('Chart colors', 'Warna grafik')}
              </button>
              <button
                onClick={() =>
                  set({
                    left: true,
                    right: true,
                    bottom: false,
                    comfortable: false,
                    grid: true,
                    volume: true,
                  })
                }
              >
                {l('Reset layout', 'Atur ulang tata letak')}
              </button>
            </>
          )}
          {tab === 2 && <Sources />}
          {tab === 3 && (
            <Suspense fallback={<Message />}>
              <AISettings {...p} />
            </Suspense>
          )}
          {tab === 4 && <Storage />}
        </section>
      </div>
    </Modal>
  )
}
