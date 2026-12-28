import { useEffect, useRef, useState, useMemo } from 'react'
import type { Run, StrategyResult, ForecastResult } from '../../../../packages/quant/contracts'
import { names, day, iso } from '../../../../packages/quant/contracts'
import { num, useL } from '../state'
import { amount, percent } from './format'

type PlotProps = {
  title: string
  dates: string[]
  values: number[]
  secondary?: number[]
  bands?: { start: number; low: number[]; high: number[] }
  trades?: StrategyResult['trades']
  drawdown?: boolean
}
const pad = 12
const thin = (x: number) => Math.round(x * 10) / 10
export function Plot({ title, dates, values, secondary, bands, trades, drawdown }: PlotProps) {
  const l = useL()
  const box = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(720)
  const [pointer, setPointer] = useState<number | null>(null)
  const i = pointer === null ? null : Math.min(pointer, dates.length - 1)
  useEffect(() => {
    const listener = new ResizeObserver(([r]) => setWidth(Math.max(200, Math.floor(r.contentRect.width))))
    listener.observe(box.current!)
    return () => listener.disconnect()
  }, [])
  const height = drawdown ? 94 : width > 800 ? 264 : 220
  const { left, right, top, bottom, x, y, line, range, ticks, datesAt } = useMemo(() => {
    const all = values.concat(secondary ?? [], bands?.low ?? [], bands?.high ?? [])
    const low = Math.min(...all),
      high = Math.max(...all)
    const spread = high - low || Math.abs(high) * 0.02 || 0.02
    const hi = high + (drawdown ? 0 : spread * 0.08),
      lo = low - spread * 0.08
    const left = pad,
      right = width - (width < 420 ? 67 : 88),
      top = pad,
      bottom = height - 26
    const x = (i: number) => thin(left + ((right - left) * i) / Math.max(1, dates.length - 1))
    const y = (v: number) => thin(bottom - ((bottom - top) * (v - lo)) / (hi - lo))
    const count = drawdown ? 2 : 4
    const ticks = Array.from({ length: count + 1 }, (_, i) => hi - ((hi - lo) * i) / count)
    const line = (a: number[], start = 0) => a.map((v, i) => x(start + i) + ',' + y(v))
    const range = bands
      ? line(bands.high, bands.start).concat(line(bands.low, bands.start).reverse()).join(' ')
      : ''
    const dateCount = Math.min(
      dates.length,
      Math.max(2, Math.floor((right - left) / (dates[1]?.length > 10 ? 148 : 104))),
    )
    const datesAt = Array.from({ length: dateCount }, (_, i) =>
      Math.round((i * (dates.length - 1)) / (dateCount - 1)),
    )
    return { left, right, top, bottom, x, y, line, range, ticks, datesAt }
  }, [values, dates, secondary, bands, drawdown, width, height])
  const shade = drawdown ? 'var(--down)' : 'var(--accent)'
  const primaryEnd = bands ? bands.start + 1 : values.length
  const format = (v: number) => (drawdown ? percent(v) : amount(v))
  const caption =
    title +
    ' · ' +
    dates[0] +
    ' → ' +
    dates.at(-1) +
    ' · ' +
    format(values[0]) +
    ' → ' +
    format(values.at(-1)!)
  return (
    <div className="qt-plot" ref={box}>
      <div className="qt-readout mono" aria-live="off">
        {i === null ? null : (
          <>
            {dates[i]} · {format(values[i])}
            {secondary && <> / {format(secondary[i])}</>}
            {bands && i >= bands.start && (
              <>
                {' '}
                / {format(bands.low[i - bands.start])} – {format(bands.high[i - bands.start])}
              </>
            )}
          </>
        )}
      </div>
      <svg
        width="100%"
        height={height}
        viewBox={`0 0 ${width} ${height}`}
        role="img"
        aria-label={caption}
        onPointerMove={(e) => {
          const local = e.clientX - e.currentTarget.getBoundingClientRect().left
          setPointer(
            Math.max(
              0,
              Math.min(
                dates.length - 1,
                Math.round(((local - left) / (right - left)) * (dates.length - 1)),
              ),
            ),
          )
        }}
        onPointerLeave={() => setPointer(null)}
      >
        {ticks.map((tick, j) => (
          <g key={j}>
            <line x1={left} x2={right} y1={y(tick)} y2={y(tick)} stroke="var(--line)" strokeOpacity=".7" />
            <text x={width - 2} y={y(tick) + 4} textAnchor="end">
              {drawdown
                ? percent(tick, false, 1)
                : Math.abs(tick) >= 1000
                  ? num(tick, width < 420 ? 1 : 2, true)
                  : tick && Math.abs(tick) < 0.0001
                    ? tick.toExponential(3)
                    : amount(tick, Math.abs(tick) >= 1 ? 2 : undefined)}
            </text>
          </g>
        ))}
        {datesAt.map((j, n) => (
          <g key={j}>
            <line x1={x(j)} x2={x(j)} y1={top} y2={bottom} stroke="var(--line)" opacity=".45" />
            <text
              y={height - 6}
              x={x(j)}
              textAnchor={!n ? 'start' : n === datesAt.length - 1 ? 'end' : 'middle'}
            >
              {dates[j]}
            </text>
          </g>
        ))}
        {bands && (
          <>
            <polygon points={range} fill="var(--muted)" fillOpacity=".14" />
            <line
              x1={x(bands.start)}
              x2={x(bands.start)}
              y1={top}
              y2={bottom}
              stroke="var(--dim)"
              strokeDasharray="3 4"
            />
            <polyline
              points={line(values.slice(bands.start), bands.start).join(' ')}
              fill="none"
              stroke="var(--text)"
              strokeDasharray="5 4"
              strokeWidth="1.8"
            />
            <circle cx={right} cy={y(values.at(-1)!)} r={3.2} fill="var(--text)" />
          </>
        )}
        {drawdown && (
          <polygon
            fill={shade}
            fillOpacity=".13"
            points={line(values).join(' ') + ' ' + right + ',' + y(0) + ' ' + left + ',' + y(0)}
          />
        )}
        {secondary && (
          <polyline
            fill="none"
            stroke="var(--muted)"
            strokeWidth="1.2"
            points={line(secondary).join(' ')}
          />
        )}
        <polyline
          fill="none"
          stroke={shade}
          strokeWidth={drawdown ? 1.2 : 1.8}
          strokeLinejoin="round"
          points={line(values.slice(0, primaryEnd)).join(' ')}
        />
        {trades?.map((t) => (
          <g key={t.entryBar}>
            <path
              d="M-3 5L0 0L3 5Z"
              transform={`translate(${x(t.entryBar + 1)} ${y(values[t.entryBar + 1]) + 2})`}
              fill="var(--text)"
            >
              <title>
                {l('Entry', 'Masuk')} {t.entry} · {amount(t.priceIn)}
              </title>
            </path>
            <path
              d="M-3 -5L0 0L3 -5Z"
              transform={`translate(${x(t.exitBar + 1)} ${y(values[t.exitBar + 1]) - 2})`}
              fill="var(--dim)"
            >
              <title>
                {l('Exit', 'Keluar')} {t.exit} · {amount(t.finalPrice)}
              </title>
            </path>
          </g>
        ))}
        {i !== null && (
          <>
            <line x1={x(i)} x2={x(i)} y1={top} y2={bottom} stroke="var(--muted)" strokeDasharray="3 3" />
            <circle cx={x(i)} cy={y(values[i])} r={3} fill="var(--text)" />
          </>
        )}
      </svg>
    </div>
  )
}

export function EquityPlot({ run, r }: { run: Run; r: StrategyResult }) {
  const l = useL()
  const dates = useMemo(() => [l('Start', 'Awal'), ...run.dates], [run, l])
  const [showHold, setHold] = useState(true)
  const [showFills, setFills] = useState(true)
  return (
    <section className="qt-chart">
      <div className="qt-flex">
        <h3>
          {l('Equity', 'Ekuitas')} <span className="muted">{run.meta.quote}</span>
        </h3>
        <div className="qt-keys">
          <span className="qt-key">{names[r.id]}</span>
          <button
            className="qt-key qt-secondary"
            aria-pressed={showHold}
            onClick={() => setHold(!showHold)}
          >
            {l('Buy and hold', 'Beli dan tahan')}
          </button>
          <button aria-pressed={showFills} onClick={() => setFills(!showFills)}>
            ▲ {l('Entry', 'Masuk')} ▼ {l('Exit', 'Keluar')}
          </button>
        </div>
      </div>
      <Plot
        title={l('Equity', 'Ekuitas')}
        dates={dates}
        values={r.curve}
        secondary={showHold ? run.benchmark : undefined}
        trades={showFills ? r.trades : undefined}
      />
      <div className="qt-flex">
        <h3>Drawdown</h3>
        <span className="mono">{percent(-r.drawdown)}</span>
      </div>
      <Plot title="Drawdown" dates={dates} values={r.drawdowns} drawdown />
    </section>
  )
}

export function OutlookPlot({ r }: { r: ForecastResult }) {
  const l = useL()
  const props = useMemo(() => {
    const origin = Date.parse(r.asOf) / 1000
    const dates = r.history
      .map((t) => t.date)
      .concat(r.path.slice(1).map((t) => iso(origin + t.day * day, '1D')))
    const values = r.history.map((t) => t.price).concat(r.path.slice(1).map((t) => t.mid))
    return {
      dates,
      values,
      bands: {
        start: r.history.length - 1,
        low: r.path.map((t) => t.low),
        high: r.path.map((t) => t.high),
      },
    }
  }, [r])
  return (
    <section className="qt-chart">
      <div className="qt-flex">
        <h3>
          {r.symbol}/{r.quote} · 1D
        </h3>
        <div className="qt-keys">
          <span className="qt-key">{l('Close', 'Penutupan')}</span>
          <span className="qt-key qt-dash">{l('Estimate', 'Estimasi')}</span>
          <span className="qt-key qt-band">
            {r.band}% {l('range', 'rentang')}
          </span>
        </div>
      </div>
      <Plot title={l('Forecast path', 'Jalur proyeksi')} {...props} />
    </section>
  )
}
