import { endOf, belongsTo } from '@shared/time'
import { useMemo, useState, useEffect, useRef } from 'react'
import {
  ChevronDown,
  RefreshCw,
  PanelLeft,
  PanelRight,
  RotateCcw,
  Expand,
  History,
  MessagesSquare,
} from 'lucide-react'
import { type ViewProps, type Selection } from '@shared'
import { archive } from '@shared/common'
import { useRows, useTicker, useStream, useFallback, useArchive } from './markets'
import { Watchlist, SymbolPicker, nameOf } from './Watchlist'
import { Chart, chartAction } from './Chart'
import { Context, Floor } from './Insights'
import { Toolbar } from './Tools'
import { Coin, Message, Icon, Modal } from './ui'
import { ui, num, pct, tone, useL, useStore, stamp, provider } from './state'
export default function Terminal(p: ViewProps) {
  const s = p.selection,
    l = useL()
  const { full, modal, left, right, online, zone } = useStore()
  const quote = useTicker(s),
    archiveRows = useArchive(),
    bars = useRows(s)
  const [compare, compareWith] = useState<Selection | null>(null)
  const choice = p.instruments.find(
    (x) => x.base === s.base && x.quote === s.quote && x.provider === s.provider,
  )
  const overlay = useMemo(
    () => (compare ? { ...compare, interval: s.interval } : null),
    [compare, s.interval],
  )
  const connected = useStream(s, !!choice?.ws)
  const ticker =
    quote.data ??
    archiveRows.data?.find(
      (x) =>
        x.meta.base === s.base &&
        x.meta.provider === s.provider &&
        x.meta.quote === s.quote &&
        x.meta.type === s.type,
    )
  const d = ticker?.data,
    rows = bars.data?.data ?? [],
    m = bars.data?.meta
  const status = !online ? 'OFFLINE' : quote.isError ? 'UNAVAILABLE' : (ticker?.meta.status ?? '…')
  const seriesState = bars.isError ? 'UNAVAILABLE' : bars.isPending ? '…' : m?.status
  const display = status === 'LIVE' && seriesState && seriesState !== '…' ? seriesState : status
  const stale = display !== 'LIVE' && display !== '…'
  useFallback(stale && !quote.isPending && !bars.isPending, p.instruments)
  const latest = rows.at(-1)
  const price =
    display === 'LIVE' &&
    latest &&
    ticker &&
    belongsTo(latest, s.interval, ticker.meta.observedAt) &&
    ticker.meta.observedAt >= (m?.observedAt ?? 0)
      ? d?.last
      : undefined
  const refreshed = useRef(0)
  useEffect(() => {
    if (!latest || status !== 'LIVE' || !ticker || seriesState !== 'LIVE') return
    if (ticker.meta.observedAt >= endOf(latest.time, s.interval) && Date.now() - refreshed.current > 8500) {
      refreshed.current = Date.now()
      void bars.refetch()
    }
  }, [ticker, latest, s.interval, bars.refetch, status, seriesState])
  const hist = status === 'HISTORICAL'
  const ctx = { ...p, rows, ticker, meta: m }
  const change =
    d?.changePct != null && d.changePct > -100 ? d.last - d.last / (1 + d.changePct / 100) : null
  const alt = p.instruments.find((i) => i.base === s.base && i.provider === 'binance')
  const bundled = archive(s.base)
  return (
    <div className={'terminal ' + (full ? 'full' : '')}>
      {left && !full && (
        <aside className="leftPanel">
          <Watchlist {...p} />
        </aside>
      )}
      <section className="center">
        {!full && (
          <div className="instrument">
            <Icon
              className="mobileOnly"
              label={l('Watchlist', 'Pantauan')}
              action={() => ui({ modal: 'watch' })}
            >
              <PanelLeft />
            </Icon>
            <button className="pair" onClick={() => ui({ modal: 'symbol' })}>
              <Coin base={s.base} />
              <span>
                <strong>
                  {s.base}
                  <span>/{s.quote}</span> <ChevronDown />
                </strong>
                <small>{provider(s.provider)} · Spot</small>
              </span>
            </button>
            <div className="headline">
              <strong className="mono">{num(d?.last)}</strong>
              <small className={'mono ' + tone(d?.changePct)}>
                {change != null ? (change > 0 ? '+' : '') + num(change) + '  ' : ''}
                {pct(d?.changePct)}
              </small>
            </div>
            <div className="topMetrics">
              {[
                hist ? l('High', 'Tinggi') : l('24h high', 'Tertinggi 24j'),
                hist ? l('Low', 'Rendah') : l('24h low', 'Terendah 24j'),
                l('Volume', 'Volume') + ' · ' + s.base,
              ].map((label, i) => (
                <div key={i}>
                  <small>{label}</small>
                  <b>{i === 2 ? num(d?.volume, 2, true) : num(i ? d?.low : d?.high)}</b>
                </div>
              ))}
            </div>
            <Icon
              className="mobileOnly"
              label={l('Open context', 'Buka panel')}
              action={() => ui({ modal: 'context' })}
            >
              <PanelRight />
            </Icon>
          </div>
        )}
        <Toolbar supported={choice?.intervals} />
        {stale && (
          <div
            className="stale row"
            title={ticker?.meta.reason || quote.error?.message || ticker?.meta.quality}
          >
            <span>
              {hist
                ? l('Historical close', 'Penutupan historis')
                : (status === 'LIVE' ? l('Chart', 'Grafik') + ' · ' : '') + display}{' '}
              · {stamp(status === 'LIVE' ? m?.observedAt : ticker?.meta.observedAt, false)}
            </span>
            <Icon
              label={l('Retry', 'Coba lagi')}
              action={() => {
                void quote.refetch()
                void bars.refetch()
              }}
            >
              <RefreshCw />
            </Icon>
            <div className="spacer" />
            <button onClick={() => ui({ modal: 'symbol' })}>{l('Change source', 'Ubah sumber')}</button>
            {alt && s.quote === 'USD' && (
              <button onClick={() => p.select({ ...s, provider: alt.provider, quote: alt.quote })}>
                Binance · {s.base}/USDT →
              </button>
            )}
          </div>
        )}
        {rows.length ? (
          <Chart key={JSON.stringify(s)} s={s} candles={rows} price={price} compare={overlay} />
        ) : (
          <div className="chartEmpty">
            <Message error={bars.error} retry={bars.error ? () => bars.refetch() : undefined} />
            {bars.error && (
              <>
                <button className="btn" onClick={() => p.select(bundled)}>
                  OpenTape · {s.base}/{bundled.quote} · 1D
                </button>
                <button className="btn" onClick={() => ui({ modal: 'symbol' })}>
                  {l('Select another market', 'Pilih pasar lain')}
                </button>
              </>
            )}
          </div>
        )}
        <div className="chartFoot between">
          <div className="row tight">
            <Icon label={l('Load earlier history', 'Muat riwayat lama')} action={() => chartAction('more')}>
              <History />
            </Icon>
            <Icon label={l('Fit chart', 'Muat semua')} action={() => chartAction('fit')}>
              <Expand />
            </Icon>
            <Icon label={l('Reset view', 'Pulihkan grafik')} action={() => chartAction('reset')}>
              <RotateCcw />
            </Icon>
            <span title={m?.quality + ' · ' + stamp(m?.observedAt)}>
              {nameOf(s.base)} · {s.interval} · {m?.status ?? '—'}{' '}
              {connected && status === 'LIVE' ? '· WS' : ''}
            </span>
          </div>
          <span>{zone}</span>
          {ticker && (
            <small className="lastMobile" title={stamp(ticker.meta.observedAt)}>
              {status === 'LIVE'
                ? new Date(ticker.meta.observedAt * 1000).toISOString().slice(11, 19) + ' UTC'
                : status}
            </small>
          )}
          <button className="mobileOnly" onClick={() => ui({ modal: 'context', tab: 'Intelligence' })}>
            <MessagesSquare /> Intelligence
          </button>
        </div>
        {!full && <Floor {...ctx} />}
      </section>
      {right && !full && (
        <aside className="rightPanel">
          <Context {...ctx} />
        </aside>
      )}
      {modal === 'context' && (
        <Modal title={s.base + '/' + s.quote}>
          <Context {...ctx} />
        </Modal>
      )}
      {modal === 'watch' && (
        <Modal title={l('Watchlist', 'Pantauan')}>
          <Watchlist {...p} />
        </Modal>
      )}
      {['symbol', 'compare', 'add'].includes(modal) && (
        <SymbolPicker p={p} mode={modal} onCompare={compareWith} />
      )}
    </div>
  )
}
