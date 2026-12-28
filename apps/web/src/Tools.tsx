import { useState } from 'react'
import {
  CandlestickChart,
  ChartArea,
  ChartNoAxesCombined,
  ChartSpline,
  ChevronDown,
  Camera,
  Maximize,
  Minimize,
  SlidersHorizontal,
  CirclePlus,
  RotateCcw,
  Expand,
  History,
  PanelRightOpen,
  PanelLeftOpen,
} from 'lucide-react'
import { DropdownMenu as Menu } from 'radix-ui'
import { intervals, type Interval } from '@shared'
import { labels, type Indicator } from '@shared/indicators'
import { chartAction } from './Chart'
import { Icon, Modal } from './ui'
import { changeInterval, set, ui, useStore, useL, switchIndicator, defaults } from './state'
export function Toolbar({ supported }: { supported?: Interval[] }) {
  const { selection: s, full, chart, left, right } = useStore(),
    l = useL()
  const Style = chart === 'Candles' ? CandlestickChart : chart === 'Line' ? ChartSpline : ChartArea
  return (
    <div className="toolbar">
      {!left && (
        <Icon
          className="desktopOnly"
          label={l('Show watchlist', 'Tampilkan pantauan')}
          action={() => set({ left: true })}
        >
          <PanelLeftOpen />
        </Icon>
      )}
      <div className="intervals">
        {intervals.map((t) => (
          <button
            key={t}
            disabled={!!supported && !supported.includes(t)}
            aria-pressed={s.interval === t}
            onClick={() => changeInterval(t)}
          >
            {t}
          </button>
        ))}
      </div>
      <div className="tools">
        <Menu.Root>
          <Menu.Trigger className="icon styleChooser" aria-label={l('Chart type', 'Jenis grafik')}>
            <Style />
            <ChevronDown />
          </Menu.Trigger>
          <Menu.Portal>
            <Menu.Content className="popup">
              {(['Candles', 'Line', 'Area'] as const).map((name, i) => (
                <Menu.Item key={name} onSelect={() => set({ chart: name })}>
                  {l(name, ['Lilin', 'Garis', 'Area'][i])}
                </Menu.Item>
              ))}
            </Menu.Content>
          </Menu.Portal>
        </Menu.Root>
        <button
          title={l('Indicators', 'Indikator')}
          aria-label={l('Indicators', 'Indikator')}
          onClick={() => ui({ modal: 'indicators' })}
        >
          <ChartNoAxesCombined />
          <span>{l('Indicators', 'Indikator')}</span>
        </button>
        <Icon label={l('Compare', 'Bandingkan')} action={() => ui({ modal: 'compare' })}>
          <CirclePlus />
        </Icon>
        <div className="spacer" />
        <Icon label={l('Chart settings', 'Pengaturan grafik')} action={() => ui({ modal: 'chart' })}>
          <SlidersHorizontal />
        </Icon>
        <Icon label={l('Export chart PNG', 'Ekspor grafik PNG')} action={() => chartAction('save')}>
          <Camera />
        </Icon>
        <Icon label={l('Fullscreen chart (F)', 'Layar penuh (F)')} action={() => ui({ full: !full })}>
          {full ? <Minimize /> : <Maximize />}
        </Icon>
        {!right && (
          <Icon
            className="desktopOnly"
            label={l('Show context', 'Tampilkan panel')}
            action={() => set({ right: true })}
          >
            <PanelRightOpen />
          </Icon>
        )}
      </div>
    </div>
  )
}
const guide = {
  sma: ['Mean close', 'Rata-rata penutupan'],
  ema: ['Exponential mean, SMA seed', 'Rata-rata eksponensial, awal SMA'],
  rsi: ['Wilder momentum · 0–100', 'Momentum Wilder · 0–100'],
  macd: ['EMA difference · slow = period + 14, signal 9', 'Selisih EMA · lambat = periode + 14, sinyal 9'],
  bands: ['SMA ± 2 standard deviations', 'SMA ± 2 simpangan baku'],
  atr: ['Wilder true range', 'Rentang sejati Wilder'],
  vwap: ['Rolling volume-weighted typical price', 'Harga tipikal berbobot volume'],
  volumeMA: ['Average base volume', 'Rata-rata volume dasar'],
  volatility: ['Annualized log-return deviation', 'Deviasi tahunan return log'],
  relativeVolume: ['Volume / previous average', 'Volume / rata-rata sebelumnya'],
}
export function Indicators() {
  const { indicators } = useStore(),
    l = useL()
  const [term, search] = useState('')
  return (
    <Modal title={l('Indicators', 'Indikator')}>
      <input
        className="stretch"
        placeholder={l('Find indicator', 'Cari indikator')}
        value={term}
        onChange={(e) => search(e.target.value)}
      />
      {(Object.keys(labels) as Indicator[])
        .filter((k) => labels[k].toLowerCase().includes(term.toLowerCase()))
        .map((key) => {
          const active = indicators.find((x) => x.key === key)
          function patch(update: Partial<NonNullable<typeof active>>) {
            set({ indicators: indicators.map((i) => (i.key === key ? { ...i, ...update } : i)) })
          }
          return (
            <div className="indicatorRow" key={key}>
              <button aria-pressed={!!active} onClick={() => switchIndicator(key)} className="between">
                <span>
                  <b>{labels[key]}</b>
                  <small>{l(guide[key][0], guide[key][1])}</small>
                </span>
                <span className="switch" />
              </button>
              {active && (
                <div className="row">
                  <label>
                    {l('Period', 'Periode')}{' '}
                    <input
                      aria-label={key + ' period'}
                      type="number"
                      min={2}
                      max={500}
                      defaultValue={active.n}
                      onBlur={(e) => {
                        const n = Number(e.target.value)
                        if (Number.isInteger(n) && n >= 2 && n <= 500) patch({ n })
                        else e.target.value = String(active!.n)
                      }}
                    />
                  </label>
                  <input
                    aria-label={key + ' color'}
                    type="color"
                    value={active.color}
                    onChange={(e) => patch({ color: e.target.value })}
                  />
                  <select
                    aria-label={key + ' stroke'}
                    value={active.width}
                    onChange={(e) => patch({ width: Number(e.target.value) as 1 | 2 | 3 })}
                  >
                    {[1, 2, 3].map((n) => (
                      <option key={n} value={n}>
                        {n} px
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>
          )
        })}
      <div className="between stickyActions">
        <button onClick={() => set({ indicators: [] })}>
          <RotateCcw />
          {l('Reset', 'Atur ulang')}
        </button>
        <button className="primary" onClick={() => ui({ modal: '' })}>
          {l('Done', 'Selesai')}
        </button>
      </div>
    </Modal>
  )
}
export function ChartSettings() {
  const p = useStore(),
    l = useL()
  return (
    <Modal title={l('Chart settings', 'Pengaturan grafik')}>
      {(['grid', 'volume', 'markers'] as const).map((key, i) => (
        <label className="option between" key={key}>
          {l(
            ['Grid', 'Volume histogram', 'High and low markers'][i],
            ['Kisi', 'Histogram volume', 'Penanda tertinggi dan terendah'][i],
          )}
          <input type="checkbox" checked={p[key]} onChange={(e) => set({ [key]: e.target.checked })} />
        </label>
      ))}
      {(['rise', 'fall'] as const).map((k, i) => (
        <label className="option between" key={k}>
          {i ? l('Negative', 'Negatif') : l('Positive', 'Positif')}
          <input type="color" value={p[k]} onChange={(e) => set({ [k]: e.target.value })} />
        </label>
      ))}
      <button
        onClick={() =>
          set({ rise: defaults.rise, fall: defaults.fall, markers: true, grid: true, volume: true })
        }
      >
        {l('Reset colors & layout', 'Pulihkan warna dan tata letak')}
      </button>
      <div className="row wrap">
        {['fit', 'reset', 'more'].map((action, i) => (
          <button
            className="btn"
            key={action}
            onClick={() => {
              chartAction(action)
              ui({ modal: '' })
            }}
          >
            {[<Expand key="fit" />, <RotateCcw key="reset" />, <History key="more" />][i]}
            {l(
              ['Fit content', 'Reset view', 'Load earlier'][i],
              ['Muat semua', 'Atur ulang', 'Riwayat lama'][i],
            )}
          </button>
        ))}
      </div>
      <small>
        TradingView Lightweight Charts™ ·{' '}
        <a href="https://www.tradingview.com/" rel="noreferrer" target="_blank">
          TradingView, Inc.
        </a>{' '}
        · Apache 2.0
      </small>
    </Modal>
  )
}
