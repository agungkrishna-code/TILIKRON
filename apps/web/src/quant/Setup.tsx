import { useState } from 'react'
import { Play, Columns2, SlidersHorizontal, RefreshCw, ChevronDown } from 'lucide-react'
import type { Archive, Config, Preflight, Strategy } from '../../../../packages/quant/contracts'
import {
  durations,
  defaults,
  limits,
  names,
  periods,
  plan,
  seconds,
  strategies,
} from '../../../../packages/quant/contracts'
import type { ViewProps } from '@shared'
import { num, provider, useL } from '../state'
import { Source } from '../ui'
import { rules, assumptions, strategyLabel, timeframe } from './format'

export function pinned(a: Archive): Config {
  const length = durations.filter((n) => n + 100 <= a.count).at(-1)!
  return {
    ...defaults,
    days: length,
    symbol: a.symbol,
    selection: { base: a.symbol, provider: a.provider, quote: a.quote, type: 'spot', interval: '1D' },
    mode: 'opentape',
    ids: ['meridian'],
    periodMode: 'bars',
    parameters: {},
    pages: 1,
  }
}

export function good(c: Config) {
  const fields = Object.keys(limits) as (keyof typeof limits)[]
  return (
    fields.every((k) => Number.isInteger(c[k]) && c[k] >= limits[k][0] && c[k] <= limits[k][1]) &&
    Number.isInteger(c.days) &&
    c.days >= 10 &&
    c.days <= 4096 &&
    Object.values(c.parameters).every((p) =>
      Object.values(p).every((n) => Number.isInteger(n) && n >= 1 && n <= 10000),
    )
  )
}

function Numeric({
  label,
  n,
  set,
  range,
}: {
  label: string
  n: number
  set: (n: number) => void
  range: readonly [number, number]
}) {
  const l = useL()
  const valid = n >= range[0] && n <= range[1] && Number.isInteger(n)
  return (
    <label>
      {label}
      <input
        type="number"
        inputMode="numeric"
        aria-invalid={!valid}
        min={range[0]}
        max={range[1]}
        step={1}
        value={Number.isNaN(n) ? '' : n}
        onChange={(e) => set(e.target.valueAsNumber)}
        required
      />
      {!valid && (
        <small className="qt-warn">
          {l('Integer', 'Bilangan bulat')} {range.join(' – ')}
        </small>
      )}
    </label>
  )
}

function Overrides({ c, update }: { c: Config; update: (patch: Partial<Config>) => void }) {
  const l = useL()
  const display: Record<string, string> = {
    momentum: 'Momentum',
    deviation: l('Volatility', 'Volatilitas'),
    trend: l('Trend', 'Tren'),
    high: l('High', 'Tertinggi'),
    low: l('Low', 'Terendah'),
    band: l('Band', 'Rentang'),
    hold: l('Maximum hold', 'Batas posisi'),
    fast: l('Fast', 'Cepat'),
    slow: l('Slow', 'Lambat'),
    breakout: l('Breakout', 'Penembusan'),
    volume: 'Volume',
    exit: l('Exit', 'Keluar'),
    reclaim: l('Reclaim', 'Pemulihan'),
  }
  const width = seconds[c.selection.interval]
  const id = c.ids[0]
  const p = plan(id, c)
  return (
    <>
      <label>
        {l('Strategy periods', 'Periode strategi')}
        <select
          value={c.periodMode}
          onChange={(e) => update({ periodMode: e.target.value as Config['periodMode'] })}
        >
          <option value="bars">{l('Candle count', 'Jumlah candle')}</option>
          <option value="duration">{l('Preserve original duration', 'Pertahankan durasi asli')}</option>
        </select>
      </label>
      {c.periodMode === 'bars' && (
        <div className="qt-grid">
          {Object.entries(periods[id]).map(([key, d]) => (
            <Numeric
              label={display[key]}
              key={key}
              n={c.parameters[id]?.[key] ?? d}
              range={[1, 10000]}
              set={(n) =>
                update({ parameters: { ...c.parameters, [id]: { ...c.parameters[id], [key]: n } } })
              }
            />
          ))}
        </div>
      )}
      {p && good(c) && (
        <p>
          {Object.entries(p.params)
            .map(
              ([k, n]) =>
                display[k] +
                ' ' +
                n +
                ' × ' +
                c.selection.interval +
                (width ? ' = ' + timeframe(n, width) : ''),
            )
            .join(' · ')}
        </p>
      )}
      {c.periodMode === 'duration' && (
        <p>{l('Signal frequency still follows the chart.', 'Frekuensi sinyal tetap mengikuti grafik.')}</p>
      )}
    </>
  )
}

type Props = Pick<ViewProps, 'selection' | 'select' | 'instruments'> & {
  c: Config
  assets: Archive[]
  set: (c: Config) => void
  submit: (ids: Strategy[]) => void
  check?: Preflight
  error: Error | null
  pending: boolean
  retry: () => void
  running: boolean
}
export function Setup({
  selection,
  c,
  assets,
  set,
  submit,
  check,
  pending,
  error,
  retry,
  running,
  instruments,
  select,
}: Props) {
  const l = useL()
  const [open, setOpen] = useState(true)
  const [batch, compare] = useState<Strategy[]>([...strategies])
  const original = c.mode === 'opentape'
  const id = c.ids[0]
  const a = assets.find((x) => x.symbol === c.symbol)!
  const options = durations.filter((n) => n + 100 <= a.count)
  const labels: Record<keyof typeof limits, string> = {
    capital: l('Capital', 'Modal') + ' · ' + c.selection.quote,
    allocation: l('Allocation %', 'Alokasi %'),
    fee: l('Fee · bps', 'Biaya · bps'),
    slippage: 'Slippage · bps',
    stop: 'Stop %',
    target: l('Trigger %', 'Pemicu %'),
    trim: l('Sell %', 'Jual %'),
  }
  const update = (patch: Partial<Config>) => set({ ...c, ...patch })
  const adjust = (key: keyof typeof limits) => (
    <Numeric label={labels[key]} range={limits[key]} n={c[key]} set={(n) => update({ [key]: n })} />
  )
  const p = plan(id, c)
  const source = assets.find((x) => x.symbol === selection.base)!
  const matching = instruments.filter((x) => x.base === selection.base && x.type === 'spot')
  const active = matching.find((x) => x.provider === selection.provider && x.quote === selection.quote)
  const valid = good(c) && check?.valid && !running && !pending
  const comparePlans = batch.map((k) => plan(k, c))
  const compareWarmup = Math.max(0, ...comparePlans.map((t) => t?.warmup ?? 0))
  const compareValid =
    good(c) &&
    !pending &&
    !running &&
    !!check &&
    batch.length > 1 &&
    !comparePlans.includes(null) &&
    compareWarmup + c.days <= check.available
  function changeArchive(next: Archive) {
    const d = pinned(next)
    update({ selection: d.selection, symbol: d.symbol, days: Math.min(d.days, c.days) })
  }
  return (
    <aside className="qt-setup">
      <div className="qt-flex qt-setup-title">
        <h3>
          <SlidersHorizontal size={15} /> {l('Strategy setup', 'Konfigurasi strategi')}
        </h3>
        <button
          className="qt-text"
          type="button"
          onClick={() => {
            set(pinned(source))
            compare([...strategies])
          }}
        >
          {l('Reset', 'Atur ulang')}
        </button>
        <button
          className="btn qt-collapse"
          type="button"
          aria-expanded={open}
          onClick={() => setOpen(!open)}
        >
          {open ? l('Hide', 'Tutup') : l('Edit', 'Ubah')} <ChevronDown size={14} />
        </button>
      </div>
      <div className={'qt-controls ' + (!open ? 'qt-folded' : '')}>
        <div className="qt-segment" role="group" aria-label={l('Mode', 'Mode')}>
          <button
            aria-pressed={original}
            onClick={() => {
              if (!original) set({ ...pinned(source), ids: c.ids })
            }}
          >
            OpenTape
          </button>
          <button
            aria-pressed={!original}
            onClick={() => {
              if (original) set({ ...c, mode: 'experimental', selection, symbol: selection.base, days: 90 })
            }}
          >
            {l('Experimental', 'Eksperimental')}
          </button>
        </div>
        {original ? (
          <div className="qt-grid">
            <label>
              {l('Spot market', 'Pasar spot')}
              <select
                value={c.symbol}
                onChange={(e) => changeArchive(assets.find((x) => x.symbol === e.target.value)!)}
              >
                {assets.map((x) => (
                  <option key={x.symbol} value={x.symbol}>
                    {x.symbol}/{x.quote}
                  </option>
                ))}
              </select>
            </label>
            <label>
              {l('Test period', 'Periode uji')}
              <select value={c.days} onChange={(e) => update({ days: +e.target.value })}>
                {options.map((n) => (
                  <option key={n} value={n}>
                    {n} {l('days', 'hari')}
                  </option>
                ))}
              </select>
            </label>
          </div>
        ) : (
          <>
            <div className="qt-grid">
              <label>
                {l('Chart venue', 'Bursa grafik')}
                <select
                  value={selection.provider + '-' + selection.quote}
                  onChange={(e) => {
                    const inst = matching.find((i) => i.provider + '-' + i.quote === e.target.value)!
                    select({
                      base: inst.base,
                      quote: inst.quote,
                      provider: inst.provider,
                      type: 'spot',
                      interval: inst.intervals.includes(selection.interval)
                        ? selection.interval
                        : inst.intervals[0],
                    })
                  }}
                >
                  {matching.map((i) => (
                    <option key={i.provider + i.quote} value={i.provider + '-' + i.quote}>
                      {provider(i.provider)} {i.quote}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                {l('Chart interval', 'Interval grafik')}
                <select
                  value={selection.interval}
                  onChange={(e) =>
                    select({ ...selection, interval: e.target.value as Config['selection']['interval'] })
                  }
                >
                  {active?.intervals.map((i) => (
                    <option key={i}>{i}</option>
                  ))}
                </select>
              </label>
            </div>
            <Numeric
              label={l('Test candles', 'Candle uji')}
              n={c.days}
              range={[10, 4096]}
              set={(days) => update({ days })}
            />
          </>
        )}
        <p>
          {c.symbol}/{c.selection.quote} · {provider(c.selection.provider)} · {c.selection.interval} ·{' '}
          {original
            ? l('Pinned daily archive', 'Arsip harian tetap')
            : l('Linked to Terminal', 'Mengikuti Terminal')}
        </p>
        <label>
          {l('Strategy', 'Strategi')}
          <select value={id} onChange={(e) => update({ ids: [e.target.value as typeof id] })}>
            {strategies.map((k) => (
              <option value={k} key={k}>
                {names[k]} · {strategyLabel(k, l)}
              </option>
            ))}
          </select>
        </label>
        {!original && <Overrides c={c} update={update} />}
        {p && good(c) && (
          <details className="qt-details">
            <summary>{l('Entry, exit and execution', 'Masuk, keluar, dan eksekusi')}</summary>
            <p>{rules(id, p.params, l)}</p>
            <p>{assumptions(c, l)}</p>
          </details>
        )}
        <div className="qt-grid">
          {adjust('capital')}
          {adjust('allocation')}
          {adjust('fee')}
          {adjust('slippage')}
        </div>
        <div className="qt-grid qt-fill">
          <label>
            {l('Exit rule', 'Aturan keluar')}
            <select
              value={c.exitMode}
              onChange={(e) => update({ exitMode: e.target.value as Config['exitMode'] })}
            >
              <option value="scale">{l('Partial exit', 'Sebagian')}</option>
              <option value="classic">{l('Full exit', 'Seluruhnya')}</option>
            </select>
          </label>
          {adjust('stop')}
          {c.exitMode === 'scale' && (
            <>
              {adjust('target')}
              {adjust('trim')}
            </>
          )}
        </div>
        <details className="qt-details qt-batch">
          <summary>
            {l('Compare strategies', 'Bandingkan strategi')} · {batch.length}/6
          </summary>
          <div className="qt-grid">
            {strategies.map((k) => (
              <label key={k}>
                <input
                  type="checkbox"
                  checked={batch.includes(k)}
                  onChange={(e) =>
                    compare(e.target.checked ? [...batch, k] : batch.filter((name) => name !== k))
                  }
                />
                {names[k]}
              </label>
            ))}
          </div>
          <button className="qt-text" onClick={() => compare([...strategies])}>
            {l('Select all', 'Pilih semua')}
          </button>
        </details>
        {batch.length < 2 ? (
          <p className="qt-warn">
            {l(
              'Choose at least two strategies to compare.',
              'Pilih minimal dua strategi untuk perbandingan.',
            )}
          </p>
        ) : (
          check &&
          check.valid &&
          !running &&
          !pending &&
          !compareValid && (
            <p className="qt-warn">
              {comparePlans.includes(null)
                ? l(
                    'Some durations need whole candles. Try 1D.',
                    'Beberapa durasi memerlukan candle utuh. Coba 1D.',
                  )
                : l('Comparison requires ', 'Perbandingan perlu ') +
                  (compareWarmup + c.days) +
                  l(' candles.', ' candle.')}
            </p>
          )
        )}
        <div className="qt-capacity">
          {pending ? (
            <div className="skeleton" />
          ) : error ? (
            <p className="qt-warn" role="alert">
              {error.message}{' '}
              <button className="qt-text" onClick={retry}>
                {l('Retry', 'Coba lagi')}
              </button>
            </p>
          ) : (
            check && (
              <>
                {check.irregular ? (
                  <p className="qt-warn">
                    {l(
                      'Use 1D or an intraday interval. This duration cannot be represented with whole candles.',
                      'Pilih 1D atau intrahari. Durasi ini tidak dapat dinyatakan dalam candle utuh.',
                    )}
                  </p>
                ) : (
                  <>
                    <div className="qt-flex">
                      <span>{l('Available / required', 'Tersedia / perlu')}</span>
                      <b className={check.valid ? 'mono' : 'mono qt-warn'}>
                        {num(check.available, 0)} / {num(check.required, 0)}
                      </b>
                    </div>
                    <p>
                      {check.valid ? check.from + ' → ' + check.to + ' UTC · ' : ''}
                      {l('Warm-up', 'Data awal')} {check.warmup} {l('candles', 'candle')}
                    </p>
                    {!check.valid && (
                      <p className="qt-warn">
                        {l('Insufficient history.', 'Riwayat kurang.')}{' '}
                        {check.maximum >= 10 && !original && (
                          <button className="qt-text" onClick={() => update({ days: check.maximum })}>
                            {l('Use', 'Pakai')} {check.maximum}
                          </button>
                        )}
                      </p>
                    )}
                  </>
                )}
                {check.gap && (
                  <p className="qt-warn">
                    {l('History stops at the last gap.', 'Riwayat dibatasi oleh celah terakhir.')}
                  </p>
                )}
                {!original && (
                  <>
                    <Source meta={check.meta} />
                    <div className="qt-flex">
                      {c.pages < 16 && (
                        <button
                          className="qt-text"
                          onClick={() => update({ pages: Math.min(c.pages * 2, 16) })}
                        >
                          {l('Load more history', 'Muat riwayat tambahan')}
                        </button>
                      )}
                      <button aria-label={l('Refresh preview', 'Muat ulang pratinjau')} onClick={retry}>
                        <RefreshCw size={14} />
                      </button>
                    </div>
                  </>
                )}
              </>
            )
          )}
        </div>
      </div>
      <div className="qt-run">
        <button className="primary btn" disabled={!valid} onClick={() => submit(c.ids)}>
          <Play size={14} />
          {running ? l('Running…', 'Memproses…') : l('Run backtest', 'Jalankan uji')}
        </button>
        <button className="btn" disabled={!compareValid} onClick={() => submit(batch)}>
          <Columns2 size={14} />
          {batch.length === 6
            ? l('Compare all', 'Bandingkan semua')
            : l('Compare ', 'Bandingkan ') + batch.length}
        </button>
      </div>
    </aside>
  )
}
