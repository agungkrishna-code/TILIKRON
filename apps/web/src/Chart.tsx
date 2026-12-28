import { useEffect, useRef, useState, useMemo } from 'react'
import {
  createChart,
  LineSeries,
  CandlestickSeries,
  AreaSeries,
  HistogramSeries,
  ColorType,
  CrosshairMode,
  createSeriesMarkers,
  type UTCTimestamp,
  type Time,
  type IChartApi,
  type LogicalRange,
} from 'lightweight-charts'
import { type Candle, type Selection, marketUrl, type Feed } from '@shared'
import { calculate, labels } from '@shared/indicators'
import { num, stamp, tone, useL, useStore, notify } from './state'
import { useRows } from './markets'
import { Message } from './ui'
import { api } from './api'
const utc = (t: number) => t as UTCTimestamp
export function chartAction(action: string) {
  window.dispatchEvent(new CustomEvent('chart-action', { detail: action }))
}
export function Chart({
  candles,
  s,
  compare,
  price,
}: {
  candles: Candle[]
  s: Selection
  compare: Selection | null
  price?: number
}) {
  const l = useL(),
    el = useRef<HTMLDivElement>(null),
    instance = useRef<IChartApi | null>(null)
  const { chart, grid, volume, markers, rise, fall, indicators, zone, locale, iso } = useStore()
  const [hover, point] = useState<Candle>()
  const [older, extend] = useState<Candle[]>([])
  const [waiting, wait] = useState(false),
    [end, finish] = useState(false)
  const paging = useRef(false)
  const compareData = useRows(compare ?? s, !!compare)
  const extra = compare ? compareData.data?.data : undefined
  const rows = useMemo(
    () => [...older.filter((x) => x.time < candles[0]?.time), ...candles],
    [older, candles],
  )
  const latest = rows.at(-1)
  const digits = latest
    ? latest.close >= 1
      ? 2
      : Math.min(10, Math.max(4, 3 - Math.floor(Math.log10(latest.close))))
    : 2
  const first = rows[0]?.time
  const patch = useRef<(next: number) => void>(() => {})
  useEffect(() => {
    if (!el.current || !rows.length) return
    const width = el.current.clientWidth
    const fmt = new Intl.DateTimeFormat(locale, {
      timeZone: zone,
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    })
    const tick = new Intl.DateTimeFormat(locale, {
      timeZone: zone,
      ...(['1D', '1W', '1M'].includes(s.interval)
        ? { day: 'numeric', month: 'short' }
        : { hour: '2-digit', minute: '2-digit', hour12: false }),
    })
    const graph = createChart(el.current, {
      autoSize: true,
      layout: {
        background: { type: ColorType.Solid, color: '#101317' },
        textColor: '#96a3b5',
        fontSize: 11,
        fontFamily: 'IBM Plex Mono,monospace',
        attributionLogo: true,
        panes: { separatorColor: '#252c35' },
      },
      grid: {
        vertLines: { visible: grid, color: '#1c2229' },
        horzLines: { visible: grid, color: '#1e242c' },
      },
      crosshair: {
        mode: CrosshairMode.Normal,
        vertLine: { color: '#69788b', labelBackgroundColor: '#394351' },
        horzLine: { color: '#69788b', labelBackgroundColor: '#394351' },
      },
      rightPriceScale: {
        entireTextOnly: true,
        borderColor: '#252c35',
        scaleMargins: { top: width < 600 ? 0.24 : 0.2, bottom: 0.12 },
      },
      timeScale: {
        rightOffset: 6,
        borderColor: '#252c35',
        timeVisible: true,
        secondsVisible: false,
        tickMarkFormatter: (v: Time) => tick.format(Number(v) * 1000),
        minBarSpacing: 0.1,
      },
      localization: { locale, timeFormatter: (v: Time) => fmt.format(Number(v) * 1000) },
      handleScroll: { vertTouchDrag: false },
    })
    instance.current = graph
    const format = { type: 'price' as const, precision: digits, minMove: 10 ** -digits }
    const priceFormat = { priceFormat: format }
    const main =
      chart === 'Candles'
        ? graph.addSeries(CandlestickSeries, {
            ...priceFormat,
            upColor: rise,
            downColor: fall,
            wickUpColor: rise,
            wickDownColor: fall,
            borderVisible: false,
          })
        : chart === 'Line'
          ? graph.addSeries(LineSeries, { ...priceFormat, color: '#8ab7ff', lineWidth: 2 })
          : graph.addSeries(AreaSeries, {
              ...priceFormat,
              lineColor: '#8ab7ff',
              topColor: '#659df54a',
              bottomColor: '#659df503',
              lineWidth: 2,
            })
    const bars = rows.map((r) => ({ ...r, time: utc(r.time), value: r.close }))
    main.setData(bars)
    let last = bars.at(-1)!
    patch.current = (next: number) => {
      if (!last.closed && next > 0) {
        const bar = {
          ...last,
          close: next,
          value: next,
          high: Math.max(next, last.high),
          low: Math.min(next, last.low),
        }
        last = bar
        times.set(bar.time, bar)
        main.update(bar)
      }
    }
    const times = new Map(rows.map((r) => [r.time, r]))
    graph.subscribeCrosshairMove((event) => point(times.get(Number(event.time))))
    let pane = 1
    if (volume) {
      const histogram = graph.addSeries(
        HistogramSeries,
        { priceFormat: { type: 'volume' }, priceLineVisible: false, lastValueVisible: false },
        pane++,
      )
      histogram.setData(
        bars.map((b) => ({
          time: b.time,
          value: b.volume,
          color: (b.close >= b.open ? rise : fall) + '8f',
        })),
      )
    }
    if (extra?.length) {
      const series = graph.addSeries(LineSeries, {
        priceScaleId: 'left',
        title: compare?.base,
        color: '#e8b45d',
        priceLineVisible: false,
        lineWidth: 2,
        priceFormat: { type: 'price', precision: extra.at(-1)!.close < 1 ? 6 : 2, minMove: 0.000001 },
      })
      graph.priceScale('left').applyOptions({ visible: true, borderVisible: false })
      series.setData(
        extra.filter((r) => times.has(r.time)).map((r) => ({ time: utc(r.time), value: r.close })),
      )
    }
    for (const { key, n, width, color } of indicators) {
      const index = ['sma', 'ema', 'bands', 'vwap'].includes(key)
        ? 0
        : key === 'volumeMA' && volume
          ? 1
          : pane++
      const curves = calculate(key, rows, s.interval, n)
      curves.forEach((line, i) => {
        const name = index > 0 && !i ? labels[key] + ' ' + n : ''
        const series = graph.addSeries(
          LineSeries,
          {
            title: name,
            lineWidth: width,
            color: i === 1 && key === 'macd' ? '#e8b45d' : color + (i ? 'a0' : ''),
            priceLineVisible: false,
            lastValueVisible: !!index && !i,
            priceFormat:
              key === 'volumeMA'
                ? { type: 'volume' }
                : index
                  ? { type: 'price', precision: 2, minMove: 0.01 }
                  : format,
          },
          index,
        )
        series.setData(line.map((r) => ({ ...r, time: utc(r.time) })))
        if (key === 'rsi')
          for (const level of [30, 70])
            series.createPriceLine({
              price: level,
              color: '#536275',
              lineStyle: 2,
              lineWidth: 1,
              axisLabelVisible: false,
            })
      })
    }
    graph.panes().forEach((p, i) => p.setStretchFactor(!i ? 5 : i === 1 && volume ? 1.05 : 1.65))
    const scale = graph.timeScale()
    const reset = () => {
      scale.setVisibleLogicalRange({
        from: Math.max(0, rows.length - Math.floor(width / (width < 550 ? 6 : 7.3))),
        to: rows.length + 4,
      })
      graph.priceScale('right').applyOptions({ autoScale: true })
    }
    const prev = windowRange.current
    if (prev && rows.some((r) => r.time === prev.anchor)) {
      const shift = rows.findIndex((x) => x.time === prev.anchor) - prev.anchorIndex
      const tail = prev.range.to >= prev.length - 1 ? rows.length - prev.length - shift : 0
      scale.setVisibleLogicalRange({
        from: prev.range.from + shift + tail,
        to: prev.range.to + shift + tail,
      })
    } else reset()
    let frame = 0
    const marker = markers ? createSeriesMarkers(main, [], { autoScale: false }) : null
    function update() {
      const range = scale.getVisibleLogicalRange()
      if (!range) return
      const anchorIndex = Math.max(0, Math.min(Math.ceil(range.from), rows.length - 1))
      windowRange.current = { range, length: rows.length, anchor: rows[anchorIndex].time, anchorIndex }
      const view = rows.slice(Math.max(0, Math.ceil(range.from)), Math.max(0, Math.floor(range.to) + 1))
      if (!view.length) return
      const detail = { selection: s, from: view[0].time, to: view.at(-1)!.time }
      ;(window as Window & { chartRange?: typeof detail }).chartRange = detail
      window.dispatchEvent(new CustomEvent('tilikron:chart-range', { detail }))
      if (marker) {
        const hi = view.reduce((a, b) => (a.high > b.high ? a : b)),
          lo = view.reduce((a, b) => (a.low < b.low ? a : b))
        marker.setMarkers(
          [hi, lo]
            .sort((a, b) => a.time - b.time)
            .map((r) => ({
              time: utc(r.time),
              position: r === hi ? 'aboveBar' : 'belowBar',
              shape: 'circle',
              size: 0,
              text:
                (scale.timeToCoordinate(utc(r.time)) ?? 0) < 35 ||
                (scale.timeToCoordinate(utc(r.time)) ?? 0) > scale.width() - 35
                  ? ''
                  : num(r === hi ? r.high : r.low),
              color: '#98a6b7',
            })),
        )
      }
    }
    scale.subscribeVisibleLogicalRangeChange(() => {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(update)
    })
    update()
    function action(e: Event) {
      const what = (e as CustomEvent).detail
      if (what === 'fit') scale.fitContent()
      if (what === 'reset') reset()
      if (what === 'save') {
        const link = document.createElement('a')
        link.download = ['Tilikron', s.base, s.quote, s.provider, s.interval].join('-') + '.png'
        const canvas = graph.takeScreenshot(true)
        const ctx = canvas.getContext('2d')
        if (ctx) {
          ctx.fillStyle = '#a5afbd'
          ctx.font = '12px sans-serif'
          ctx.fillText(link.download.slice(0, -4) + ' • ' + stamp(last.time, false), 12, 18)
        }
        link.href = canvas.toDataURL('image/png')
        link.click()
      }
    }
    window.addEventListener('chart-action', action)
    return () => {
      patch.current = () => {}
      window.removeEventListener('chart-action', action)
      cancelAnimationFrame(frame)
      graph.remove()
      instance.current = null
    }
  }, [
    chart,
    grid,
    volume,
    markers,
    rise,
    fall,
    indicators,
    zone,
    locale,
    iso,
    rows,
    s,
    extra,
    compare,
    digits,
    first,
  ])
  const windowRange = useRef<{
    anchor: number
    anchorIndex: number
    length: number
    range: LogicalRange
  } | null>(null)
  useEffect(() => {
    if (price) patch.current(price)
  }, [price, rows])
  async function more() {
    if (paging.current || end || !first) return
    paging.current = true
    wait(true)
    try {
      const page = await api<Feed<Candle[]>>(marketUrl(s, 'candles') + '&before=' + first)
      const left = page.data.filter((r) => r.time < first)
      if (left.length) extend((prev) => [...left, ...prev])
      else {
        finish(true)
        notify(l('Start of available history', 'Awal riwayat tersedia'))
      }
    } catch (e) {
      notify((e as Error).message)
    } finally {
      wait(false)
      paging.current = false
    }
  }
  useEffect(() => {
    const event = (e: Event) => {
      if ((e as CustomEvent).detail === 'more') void more()
    }
    window.addEventListener('chart-action', event)
    return () => window.removeEventListener('chart-action', event)
  })
  const ref = hover ?? latest
  const bar =
    ref && ref.time === latest?.time && !ref.closed && price
      ? { ...ref, high: Math.max(ref.high, price), low: Math.min(ref.low, price), close: price }
      : ref
  return (
    <div
      className="chartCanvas"
      role="region"
      aria-label={
        s.base + '/' + s.quote + ' ' + s.interval + ' · ' + rows.length + ' ' + l('bars', 'candle')
      }
    >
      <div className="canvas" ref={el} />
      {bar && (
        <div className="legend">
          <div className="row">
            {hover && <span>{stamp(bar.time, !['1D', '1W', '1M'].includes(s.interval))}</span>}
            {Object.entries({ O: bar.open, H: bar.high, L: bar.low, C: bar.close }).map(([k, x]) => (
              <span key={k}>
                {k} <b className={tone(bar.close - bar.open)}>{num(x)}</b>
              </span>
            ))}
            {!bar.closed && <small>{l('Open', 'Aktif')}</small>}
          </div>
          <div className="row">
            {volume && (
              <span>
                Vol · {s.base} <b>{num(bar.volume, 2, true)}</b>
              </span>
            )}
            {indicators.map((x) => (
              <span key={x.key} style={{ color: x.color }}>
                {labels[x.key]} {x.n}
              </span>
            ))}
            {compare && (
              <span className="warn">
                {compare.base}/{compare.quote} · {compare.provider}{' '}
                {compareData.error ? '—' : compareData.data?.meta.status}
              </span>
            )}
          </div>
        </div>
      )}
      {waiting && <Message>{l('Loading history…', 'Memuat riwayat…')}</Message>}
    </div>
  )
}
