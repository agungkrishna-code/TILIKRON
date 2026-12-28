import { useMemo, useState, lazy } from 'react'
import { useNavigate } from 'react-router'
import {
  ArrowUpRight,
  ChevronDown,
  ChevronUp,
  PanelRightClose,
  TrendingUp,
  TrendingDown,
  MoveHorizontal,
  NotebookPen,
} from 'lucide-react'
import {
  type Feed,
  type OrderBook,
  type Candle,
  type MarketTicker,
  type MarketTrade,
  type ViewProps,
  marketUrl,
  type Meta,
} from '@shared'
import { summarize } from '@shared/indicators'
import type { Derivatives } from '../../api/src/market/types'
import { useGet } from './markets'
import { num, pct, tone, stamp, useL, useStore, ui, set, provider } from './state'
import { Icon, Message, Metric, Source, Spark } from './ui'
export const Assistant = lazy(() => import('./ai/Assistant'))
type ContextProps = ViewProps & { rows: Candle[]; ticker?: Feed<MarketTicker>; meta?: Meta }
export function Signals({ rows, selection: s }: ContextProps) {
  const l = useL(),
    summary = useMemo(() => summarize(rows, s.interval), [rows, s.interval])
  const { sma, ema, rsi, atr, macd, relativeVolume, volatility, vwap, distanceHigh, distanceLow, trend } =
    summary
  return (
    <div className="signals">
      <div className="between signalHeading">
        <h3>{l('Technical signals', 'Sinyal teknikal')}</h3>
        <small>
          {s.interval} · {l('Closed', 'Selesai')}
        </small>
      </div>
      <div className="trend row">
        {trend === 'up' ? (
          <TrendingUp className="up" />
        ) : trend === 'down' ? (
          <TrendingDown className="down" />
        ) : (
          <MoveHorizontal />
        )}
        <b>
          {!trend
            ? '—'
            : trend === 'up'
              ? l('Uptrend', 'Tren naik')
              : trend === 'down'
                ? l('Downtrend', 'Tren turun')
                : l('Sideways', 'Mendatar')}
        </b>
        <span>{sma && ema ? (sma > ema ? 'SMA 20 > EMA 50' : 'SMA 20 ≤ EMA 50') : '—'}</span>
      </div>
      <div className="signalMetrics">
        {[
          ['RSI (14)', num(rsi)],
          ['MACD (12, 26)', num(macd)],
          ['SMA (20)', num(sma)],
          ['EMA (50)', num(ema)],
          ['ATR (14)', num(atr)],
          ['VWAP (20)', num(vwap)],
          [
            l('Relative volume', 'Volume relatif'),
            relativeVolume != null ? num(relativeVolume) + '×' : '—',
          ],
          [l('Volatility · 30', 'Volatilitas · 30'), volatility != null ? num(volatility) + '%' : '—'],
          [l('From 30-bar high', 'Dari puncak 30'), pct(distanceHigh)],
          [l('From 30-bar low', 'Dari dasar 30'), pct(distanceLow)],
        ].map(([k, v]) => (
          <Metric key={k} label={k}>
            {v}
          </Metric>
        ))}
      </div>
    </div>
  )
}
function Statistics({ ticker, selection: s }: ContextProps) {
  const d = ticker?.data,
    l = useL(),
    hist = ticker?.meta.status === 'HISTORICAL'
  const progress =
    d && d.high && d.low && d.high > d.low
      ? Math.min(100, Math.max(0, ((d.last - d.low) / (d.high - d.low)) * 100))
      : null
  return (
    <div className="stats">
      <h3>{l('Market statistics', 'Statistik pasar')}</h3>
      <div className="between">
        <span>{l('Low', 'Rendah')}</span>
        <span>{hist ? l('Daily range', 'Rentang harian') : l('24h range', 'Rentang 24j')}</span>
        <span>{l('High', 'Tinggi')}</span>
      </div>
      <div className="range">{progress !== null && <i style={{ left: progress + '%' }} />}</div>
      <div className="between mono">
        <b>{num(d?.low)}</b>
        <b>{num(d?.high)}</b>
      </div>
      <div className="statMetrics">
        <Metric label={l('Last price', 'Harga akhir')}>
          {num(d?.last)} {s.quote}
        </Metric>
        <Metric label={hist ? l('Daily change', 'Perubahan harian') : l('24h change', 'Perubahan 24j')}>
          <span className={tone(d?.changePct)}>{pct(d?.changePct)}</span>
        </Metric>
        <Metric label={l('Volume', 'Volume')}>
          {num(d?.volume, 2, true)} {s.base}
        </Metric>
        {!hist && (
          <>
            <Metric label="Bid / Ask">
              {num(d?.bid)} / {num(d?.ask)}
            </Metric>
            <Metric label="Spread">
              {d?.bid && d.ask
                ? num(
                    d.ask - d.bid,
                    d.last >= 10 ? 2 : Math.min(10, Math.max(4, Math.ceil(-Math.log10(d.ask - d.bid)) + 1)),
                  )
                : '—'}
            </Metric>
          </>
        )}
        <Metric label={l('Source', 'Sumber')}>{provider(s.provider)} · Spot</Metric>
      </div>
    </div>
  )
}
function Overview(p: ContextProps) {
  const l = useL(),
    nav = useNavigate()
  return (
    <div className="overview">
      <Statistics {...p} />
      <Signals {...p} />
      <div className="overviewLinks">
        <button
          className="btn between"
          onClick={() => {
            ui({ research: 'Forecast', modal: '' })
            nav('/research')
          }}
        >
          {l('View forecast', 'Lihat proyeksi')}
          <ArrowUpRight />
        </button>
        <Source meta={p.meta} />
      </div>
    </div>
  )
}
function Book({ selection: s }: ViewProps) {
  const query = useGet<Feed<OrderBook>>(marketUrl(s, 'orderbook'), 4),
    l = useL()
  const d = query.data?.data
  if (!d || !d.asks.length || !d.bids.length)
    return <Message error={query.error} retry={query.error ? () => query.refetch() : undefined} />
  const depth = (book: [number, number][]) => {
    let total = 0
    return book.slice(0, 13).map(([price, qty]) => ({ price, qty, sum: (total += qty) }))
  }
  const asks = depth(d.asks).reverse(),
    bids = depth(d.bids),
    max = Math.max(asks[0].sum, bids.at(-1)!.sum)
  const rows = (side: typeof asks, up: boolean) =>
    side.map((x) => (
      <tr
        key={x.price}
        style={{
          background:
            'linear-gradient(to left,' +
            (up ? '#2bc49a22' : '#ef6a7522') +
            ' ' +
            (x.sum / max) * 100 +
            '%,transparent 0)',
        }}
      >
        <td className={up ? 'up' : 'down'}>{num(x.price)}</td>
        <td>{num(x.qty, 5)}</td>
        <td>{num(x.sum, 4)}</td>
      </tr>
    ))
  return (
    <div className="book">
      {query.error && <Message error={query.error} retry={() => query.refetch()} />}
      <Source meta={query.data?.meta} />
      <table>
        <thead>
          <tr>
            <th>{s.quote}</th>
            <th>{s.base}</th>
            <th>{l('Total', 'Total')}</th>
          </tr>
        </thead>
        <tbody>
          {rows(asks, false)}
          <tr>
            <td colSpan={3}>
              {l('Mid', 'Tengah')} {num((d.asks[0][0] + d.bids[0][0]) / 2)} · Spread{' '}
              {num(d.asks[0][0] - d.bids[0][0])}
            </td>
          </tr>
          {rows(bids, true)}
        </tbody>
      </table>
    </div>
  )
}
export function Context(p: ContextProps) {
  const { tab, modal } = useStore(),
    l = useL()
  return (
    <div className="context">
      <div className="tabs">
        {['Overview', 'Order Book', 'Intelligence'].map((name, i) => (
          <button key={name} aria-pressed={tab === name} onClick={() => ui({ tab: name })}>
            {l(name, ['Ikhtisar', 'Buku order', 'Intelligence'][i])}
          </button>
        ))}
        <Icon
          label={l('Close panel', 'Tutup panel')}
          action={() => (modal ? ui({ modal: '' }) : set({ right: false }))}
        >
          <PanelRightClose />
        </Icon>
      </div>
      <div className="ctxBody">
        {tab === 'Overview' ? (
          <Overview {...p} />
        ) : tab === 'Order Book' ? (
          <Book {...p} />
        ) : (
          <Assistant {...p} />
        )}
      </div>
    </div>
  )
}
function Trades({ selection: s }: ViewProps) {
  const q = useGet<Feed<MarketTrade[]>>(marketUrl(s, 'trades'), 5),
    l = useL()
  if (!q.data) return <Message error={q.error} retry={q.error ? () => q.refetch() : undefined} />
  return (
    <>
      {q.error && <Message error={q.error} retry={() => q.refetch()} />}
      <Source meta={q.data.meta} />
      <table>
        <thead>
          <tr>
            <th>{l('Time', 'Waktu')}</th>
            <th>{l('Side', 'Sisi')}</th>
            <th>{s.quote}</th>
            <th>{s.base}</th>
          </tr>
        </thead>
        <tbody>
          {q.data.data.slice(0, 60).map((r, i) => (
            <tr key={i}>
              <td>{stamp(r.time)}</td>
              <td className={r.side === 'buy' ? 'up' : 'down'}>{r.side}</td>
              <td>{num(r.price)}</td>
              <td>{num(r.size, 6)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </>
  )
}
export function DerivativePanel({ selection: s }: ViewProps) {
  const [source, choose] = useState('okx'),
    l = useL()
  const q = useGet<Feed<Derivatives>>(
    '/api/research/derivatives?base=' + s.base + '&provider=' + source,
    60,
  )
  const d = q.data?.data
  return (
    <div className="detailBlock">
      <div className="between wrap">
        <h2>
          {s.base} · {l('Perpetual', 'Perpetual')}
        </h2>
        <select
          aria-label={l('Derivatives provider', 'Penyedia derivatif')}
          value={source}
          onChange={(e) => choose(e.target.value)}
        >
          <option value="okx">OKX</option>
          <option value="coingecko">Binance · CoinGecko</option>
        </select>
      </div>
      {d ? (
        <>
          {q.error && <Message error={q.error} retry={() => q.refetch()} />}
          <Source meta={q.data?.meta} />
          <Metric label={l('Contract', 'Kontrak')}>{d.symbol}</Metric>
          <Metric label="Funding">
            {d.fundingRate != null ? pct(d.fundingRate * 100, 5) : '—'} /{' '}
            {d.intervalHours ? d.intervalHours + ' h' : '—'}
          </Metric>
          <Metric label="Open interest">
            {num(d.openInterest)}{' '}
            {d.openInterestUsd != null ? ' · ' + num(d.openInterestUsd, 2, true) + ' USD' : ''}
          </Metric>
          <Metric label="Mark / Index">
            {num(d.mark)} / {num(d.index)}
          </Metric>
          {d.last != null && <Metric label={l('Last trade', 'Transaksi akhir')}>{num(d.last)}</Metric>}
          {!!d.history.length && (
            <>
              <h3>{l('Funding history', 'Riwayat funding')}</h3>
              <Spark values={d.history.map((x) => x.rate)} w={520} h={100} />
              {d.history
                .slice(-20)
                .reverse()
                .map((x) => (
                  <Metric key={x.time} label={stamp(x.time)}>
                    {pct(x.rate * 100, 5)}
                  </Metric>
                ))}
            </>
          )}
        </>
      ) : (
        <Message error={q.error} retry={q.error ? () => q.refetch() : undefined} />
      )}
    </div>
  )
}
export function Floor(p: ContextProps) {
  const { bottom, floor } = useStore(),
    l = useL()
  const items = ['Market statistics', 'Recent trades', 'Derivatives', 'Technical signals', 'Research notes']
  return (
    <div className={'floor ' + (bottom ? 'open' : '')}>
      <div className="tabs">
        {items.map((x, i) => (
          <button
            key={x}
            aria-pressed={bottom && floor === x}
            onClick={() => {
              if (i === 4) {
                ui({ modal: 'notes' })
                return
              }
              ui({ floor: x })
              set({ bottom: floor === x ? !bottom : true })
            }}
          >
            {i === 4 && <NotebookPen />}
            {l(x, ['Statistik pasar', 'Transaksi', 'Derivatif', 'Sinyal teknikal', 'Catatan riset'][i])}
          </button>
        ))}
        <Icon label={l('Toggle details', 'Buka detail')} action={() => set({ bottom: !bottom })}>
          {bottom ? <ChevronDown /> : <ChevronUp />}
        </Icon>
      </div>
      {bottom && (
        <div className="floorBody">
          {floor === items[0] ? (
            <Statistics {...p} />
          ) : floor === items[1] ? (
            <Trades {...p} />
          ) : floor === items[2] ? (
            <DerivativePanel {...p} />
          ) : (
            <Signals {...p} />
          )}
        </div>
      )}
    </div>
  )
}
