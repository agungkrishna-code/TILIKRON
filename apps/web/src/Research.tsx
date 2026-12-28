import { lazy, useMemo, useState } from 'react'
import { useNavigate } from 'react-router'
import {
  useTable,
  tableFeatures,
  createSortedRowModel,
  rowSortingFeature,
  sortFn_basic,
} from '@tanstack/react-table'
import { ArrowDownUp, ChevronDown, NotebookPen } from 'lucide-react'
import { type Feed, type MarketTicker, type Selection, type ViewProps } from '@shared'
import { archive, symbols } from '@shared/common'
import { summarize } from '@shared/indicators'
import type { ChainTvl, GlobalData, OnChain, SentimentPoint, TvlPoint } from '../../api/src/market/types'
import type { correlations } from '../../api/src/analytics'
import { useL, useStore, num, pct, provider, stamp, tone, ui } from './state'
import { useArchive, useGet, useRows, useBreadth } from './markets'
import { Coin, Source, Message, Metric, Spark } from './ui'
import { DerivativePanel, Assistant, Signals } from './Insights'
import './research.css'
const Forecast = lazy(() => import('./quant/Forecast'))
const features = tableFeatures({
  rowSortingFeature,
  sortedRowModel: createSortedRowModel(),
  sortFns: { basic: sortFn_basic },
})
const columns = ['symbol', 'last', 'change', 'relative', 'volume'].map((accessorKey) => ({
  accessorKey,
  sortFn: 'basic' as const,
}))
function MarketTable({
  data,
  onSelect,
  live,
}: {
  data: Feed<MarketTicker & { spark?: number[] }>[]
  onSelect: (base: string) => void
  live: boolean
}) {
  const l = useL()
  const rows = useMemo(
    () =>
      data.map(({ data: d, meta: m }) => ({
        symbol: m.base,
        last: d.last,
        change: d.changePct,
        relative:
          d.changePct != null && data[0].data.changePct != null
            ? d.changePct - data[0].data.changePct
            : null,
        volume: d.volume,
        spark: d.spark,
        m,
      })),
    [data],
  )
  const table = useTable({ data: rows, columns, features })
  return (
    <div className="tableScroll">
      <table>
        <thead>
          <tr>
            {table.getAllLeafColumns().map((c, i) => (
              <th key={c.id}>
                <button onClick={c.getToggleSortingHandler()}>
                  {l(
                    [
                      'Market',
                      'Close',
                      live ? '24h change' : 'Daily change',
                      'vs BTC (pp)',
                      'Volume · base',
                    ][i],
                    ['Pasar', 'Penutupan', live ? '24 jam' : 'Harian', 'vs BTC (pp)', 'Volume dasar'][i],
                  )}
                  {c.getIsSorted() ? c.getIsSorted() === 'asc' ? '↑' : '↓' : <ArrowDownUp />}
                </button>
              </th>
            ))}
            {!live && <th>24D</th>}
          </tr>
        </thead>
        <tbody>
          {table.getRowModel().rows.map((x) => {
            const r = x.original
            return (
              <tr key={r.symbol} title={r.m.status + ' · ' + stamp(r.m.observedAt)}>
                <td>
                  <button onClick={() => onSelect(r.symbol)}>
                    <Coin base={r.symbol} />
                    {r.symbol}/{r.m.quote} <small>{provider(r.m.provider)}</small>
                  </button>
                </td>
                <td>{num(r.last)}</td>
                <td className={tone(r.change)}>{pct(r.change)}</td>
                <td>{num(r.relative)}</td>
                <td>{num(r.volume, 2, true)}</td>
                {!live && (
                  <td>
                    <Spark values={r.spark ?? []} w={90} h={24} />
                  </td>
                )}
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}
function Markets(p: ViewProps) {
  const l = useL(),
    nav = useNavigate(),
    [live, choose] = useState(false),
    saved = useArchive(),
    batch = useBreadth(live),
    q = live ? batch : saved,
    rows = q.data
  const global = useGet<Feed<GlobalData>>('/api/research/global', 180)
  const stats = global.data
  const sorted = rows?.slice().sort((a, b) => (b.data.changePct ?? 0) - (a.data.changePct ?? 0))
  function go(base: string) {
    p.select(live ? { ...archive(base), provider: 'binance', quote: 'USDT' } : archive(base))
    nav('/')
  }
  return (
    <>
      <div className="globalMetrics">
        {stats ? (
          <>
            <div>
              <small>{l('Global market cap', 'Kapitalisasi pasar global')}</small>
              <b>${num(stats.data.marketCap)}</b>
            </div>
            <div>
              <small>{l('24h volume', 'Volume 24j')}</small>
              <b>${num(stats.data.volume)}</b>
            </div>
            <div>
              <small>{l('Bitcoin dominance', 'Dominasi Bitcoin')}</small>
              <b>{num(stats.data.btcDominance)}%</b>
            </div>
            <Source meta={stats.meta} />
          </>
        ) : (
          <Message error={global.error} retry={global.error ? () => global.refetch() : undefined} />
        )}
      </div>
      <div className="row wrap">
        <button className="btn" aria-pressed={!live} onClick={() => choose(false)}>
          OpenTape · 1D
        </button>
        <button className="btn" aria-pressed={live} onClick={() => choose(true)}>
          Binance · USDT · 24h
        </button>
      </div>
      {sorted?.length && rows ? (
        <>
          <div className="between wrap">
            <h2>
              {live
                ? l('24h market breadth', 'Sebaran pasar 24 jam')
                : l('Daily market breadth', 'Sebaran pasar harian')}
            </h2>
            <small>
              {live ? 'Binance' : 'OpenTape'} · {rows.length} {l('assets', 'aset')} ·{' '}
              {Array.from(new Set(rows.map((x) => x.meta.status)))
                .map((k) => rows.filter((r) => r.meta.status === k).length + ' ' + k)
                .join(' / ')}{' '}
              · {stamp(Math.min(...rows.map((x) => x.meta.observedAt)))}
            </small>
          </div>
          <div className="row wrap breadth">
            <span className="up">↑ {rows.filter((x) => Number(x.data.changePct) > 0).length}</span>
            <span className="down">↓ {rows.filter((x) => Number(x.data.changePct) < 0).length}</span>
            <span>
              {l('Top gainers', 'Terkuat')} ·{' '}
              {sorted
                .filter((x) => Number(x.data.changePct) > 0)
                .slice(0, 3)
                .map((x) => x.meta.base)
                .join(', ') || '—'}
            </span>
            <span>
              {l('Top losers', 'Terlemah')} ·{' '}
              {sorted
                .filter((x) => Number(x.data.changePct) < 0)
                .slice(-3)
                .reverse()
                .map((x) => x.meta.base)
                .join(', ') || '—'}
            </span>
          </div>
          <div className="heat">
            {sorted.map(({ data: d, meta: m }) => (
              <button
                key={m.base}
                title={provider(m.provider) + ' · ' + m.status + ' · ' + stamp(m.observedAt)}
                style={{
                  backgroundColor:
                    'color-mix(in srgb, var(--' +
                    (Number(d.changePct) > 0 ? 'up' : 'down') +
                    ') ' +
                    Math.min(50, Math.abs(d.changePct ?? 0) * 5 + 7) +
                    '%, var(--canvas))',
                }}
                onClick={() => go(m.base)}
              >
                <b>{m.base}</b>
                <span>{pct(d.changePct)}</span>
              </button>
            ))}
          </div>
          <p className="muted">
            {live
              ? l(
                  'Rolling 24h percentage change in USDT. Relative values subtract the BTC/USDT return.',
                  'Perubahan 24 jam dalam USDT. Nilai relatif dikurangi return BTC/USDT.',
                )
              : l(
                  'Last completed day in the bundled series. Relative performance subtracts BTC’s daily percentage change. USD and USDT returns use their own quote currencies.',
                  'Hari terakhir dalam arsip. Performa relatif mengurangi perubahan persentase harian BTC. Return memakai kuotasi USD dan USDT masing-masing.',
                )}
          </p>
          <MarketTable live={live} data={rows} onSelect={go} />
        </>
      ) : (
        <Message error={q.error} />
      )}
    </>
  )
}
function Sentiment() {
  const l = useL(),
    q = useGet<Feed<SentimentPoint[]>>('/api/research/sentiment', 1200)
  const btc = useRows(archive('BTC')),
    values = q.data?.data
  if (!values?.length) return <Message error={q.error} retry={() => q.refetch()} />
  const prices = new Map(btc.data?.data.filter((x) => x.closed).map((x) => [x.time + 86400, x.close]))
  const aligned = values.filter((x) => prices.has(x.time)).reverse()
  return (
    <div className="detailBlock">
      <h2>
        Fear & Greed Index ·{' '}
        <a href="https://alternative.me/crypto/fear-and-greed-index/" rel="noreferrer" target="_blank">
          Alternative.me
        </a>
      </h2>
      <Source meta={q.data?.meta} />
      <div className="bigValue">
        {values[0].value}
        <small> / 100</small> <b>{values[0].label}</b>{' '}
        <small>Δ {values[1] ? values[0].value - values[1].value : '—'}</small>
      </div>
      <h3>
        {l('Distribution', 'Distribusi')} · {values.length}D
      </h3>
      {Array.from(new Set(values.map((x) => x.label))).map((k) => {
        const n = values.filter((x) => x.label === k).length
        return (
          <div className="distribution" key={k}>
            <span>{k}</span>
            <progress value={n} max={values.length} />
            {n}
          </div>
        )
      })}
      {aligned.length > 1 && (
        <>
          <h3>
            {l('Index vs previous BTC/USD close', 'Indeks dan penutupan BTC/USD sebelumnya')} ·{' '}
            {aligned.length}D
          </h3>
          <small>Alternative.me</small>
          <Spark values={aligned.map((x) => x.value)} w={780} h={88} />
          <small>BTC/USD · Coinbase</small>
          <Spark values={aligned.map((x) => prices.get(x.time)!)} color="#e8b45d" w={780} h={88} />
          <Source meta={btc.data?.meta} />
        </>
      )}
      <table>
        <thead>
          <tr>
            <th>UTC</th>
            <th>Index</th>
            <th>{l('Class', 'Kelas')}</th>
            <th>BTC/USD</th>
          </tr>
        </thead>
        <tbody>
          {values.map((x) => (
            <tr key={x.time}>
              <td>{new Date(x.time * 1000).toISOString().slice(0, 10)}</td>
              <td>{x.value}</td>
              <td>{x.label}</td>
              <td>{num(prices.get(x.time))}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
function Chain() {
  const l = useL(),
    [source, pick] = useState('mempool.space'),
    [size, update] = useState(140)
  const q = useGet<Feed<OnChain>>('/api/research/onchain?provider=' + source, 120),
    d = q.data?.data
  return (
    <div className="detailBlock">
      <div className="between wrap">
        <h2>{l('Bitcoin network', 'Jaringan Bitcoin')}</h2>
        <select aria-label="On-chain source" value={source} onChange={(e) => pick(e.target.value)}>
          <option value="mempool.space">mempool.space + Blockstream</option>
          <option value="blockchair">Blockchair</option>
        </select>
      </div>
      {d ? (
        <>
          <Source meta={q.data?.meta} />
          <Metric label={l('Block height', 'Tinggi blok')}>{num(d.height, 0)}</Metric>
          <Metric label="Hashrate">{d.hashrate ? num(d.hashrate / 1e18) + ' EH/s' : '—'}</Metric>
          <Metric label={l('Difficulty adjustment', 'Penyesuaian kesulitan')}>
            {pct(d.difficultyChange)}
          </Metric>
          <Metric label={l('Blocks left', 'Sisa blok')}>{num(d.remainingBlocks, 0)}</Metric>
          {source === 'blockchair' ? (
            <>
              <Metric label={l('Suggested fee', 'Biaya saran')}>{num(d.suggestedPerByte)} sat/B</Metric>
              <Metric label={l('Average fee', 'Biaya rerata')}>{num(d.averageFee)} sat</Metric>
            </>
          ) : (
            <>
              {[d.fastest, d.halfHour, d.hour, d.economy].map((x, i) => (
                <Metric key={i} label={['Fast', '30 min', '60 min', 'Economy'][i]}>
                  {num(x)} sat/vB
                </Metric>
              ))}
              <label className="between">
                {l('Size in virtual bytes', 'Ukuran byte virtual')}
                <input
                  type="number"
                  min="1"
                  max="100000"
                  value={size}
                  onChange={(e) => update(e.target.valueAsNumber || 0)}
                />
              </label>
              <Metric label={l('Estimated fee · fast', 'Estimasi biaya · cepat')}>
                {d.fastest && size > 0 ? num(size * d.fastest, 0) + ' sat' : '—'}
              </Metric>
              {d.blockstreamFees.map((x) => (
                <Metric key={x.blocks} label={'Blockstream · ' + x.blocks}>
                  {num(x.satPerVbyte)} sat/vB
                </Metric>
              ))}
            </>
          )}
          {d.sources.map((src) => (
            <a key={src.url} href={src.url} target="_blank" rel="noreferrer">
              {new URL(src.url).hostname} · {stamp(src.time)}
            </a>
          ))}
        </>
      ) : (
        <Message error={q.error} retry={() => q.refetch()} />
      )}
    </div>
  )
}
function Tvl({ chain }: { chain: string }) {
  const q = useGet<Feed<TvlPoint[]>>('/api/research/defi/history?chain=' + chain, 1800),
    d = q.data?.data
  if (!d?.length) return <Message error={q.error} retry={() => q.refetch()} />
  const last = d.at(-1)!.tvl,
    start = d.at(-31)?.tvl
  return (
    <section>
      <h3>{chain} · TVL</h3>
      <div className="bigValue">
        ${num(last, 2, true)} <small>30D {start ? pct((last / start - 1) * 100) : '—'}</small>
      </div>
      <Spark values={d.slice(-180).map((x) => x.tvl)} w={560} h={124} />
      <small>180D · USD</small>
      <Source meta={q.data?.meta} />
    </section>
  )
}
function Defi() {
  const q = useGet<Feed<ChainTvl[]>>('/api/research/defi', 300)
  return (
    <>
      <div className="tvl">
        <Tvl chain="Ethereum" />
        <Tvl chain="Solana" />
      </div>
      <h2>TVL · USD</h2>
      <Source meta={q.data?.meta} />
      {q.data ? (
        <table>
          <tbody>
            {q.data.data.slice(0, 50).map((r, i) => (
              <tr key={r.name}>
                <td>{i + 1}</td>
                <td>{r.name}</td>
                <td>${num(r.tvl)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <Message error={q.error} retry={() => q.refetch()} />
      )}
    </>
  )
}
function Correlation() {
  const [bases, set] = useState(symbols.slice(0, 6)),
    [days, windowSize] = useState(90),
    l = useL()
  const q = useGet<ReturnType<typeof correlations>>(
    '/api/research/correlation?symbols=' + bases.join(',') + '&days=' + days,
  )
  const [cell, choose] = useState('')
  return (
    <>
      <div className="between wrap">
        <h2>{l('Daily return correlation', 'Korelasi return harian')}</h2>
        <select aria-label="Window" value={days} onChange={(e) => windowSize(+e.target.value)}>
          {[30, 60, 90, 180, 365, 730, 1095].map((n) => (
            <option key={n} value={n}>
              {n}D
            </option>
          ))}
        </select>
      </div>
      <div className="row wrap">
        {symbols.map((x) => (
          <button
            key={x}
            aria-pressed={bases.includes(x)}
            disabled={bases.includes(x) && bases.length === 2}
            onClick={() => set(bases.includes(x) ? bases.filter((y) => y !== x) : [...bases, x])}
          >
            {x}
          </button>
        ))}
      </div>
      {q.data ? (
        <>
          <p className="muted">
            OpenTape · HISTORICAL · {stamp(q.data.end, false)} ·{' '}
            {l(
              'Pearson, matched daily returns only, at least 10 observations.',
              'Pearson, return tanggal sama, minimal 10 observasi.',
            )}
          </p>
          <div className="tableScroll">
            <table className="matrix">
              <thead>
                <tr>
                  <th />
                  {bases.map((x) => (
                    <th key={x}>{x}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {q.data.matrix.map((r, i) => (
                  <tr key={bases[i]}>
                    <th>{bases[i]}</th>
                    {r.map(({ r, n }, j) => {
                      const detail = bases[i] + ' / ' + bases[j] + ' · r = ' + num(r, 4) + ' · n = ' + n
                      return (
                        <td key={j}>
                          <button
                            style={{
                              backgroundColor:
                                r == null
                                  ? 'transparent'
                                  : 'color-mix(in srgb,var(--' +
                                    (r >= 0 ? 'up' : 'down') +
                                    ') ' +
                                    Math.abs(r) * 40 +
                                    '%,var(--canvas))',
                            }}
                            onMouseEnter={() => choose(detail)}
                            onFocus={() => choose(detail)}
                            onClick={() => choose(detail)}
                            title={detail}
                          >
                            {num(r)}
                          </button>
                        </td>
                      )
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <b className="mono">{cell}</b>
          <small>
            {q.data.sources.map((x) => x.base + '/' + x.quote + ' · ' + provider(x.provider)).join('  /  ')}
          </small>
        </>
      ) : (
        <Message error={q.error} />
      )}
    </>
  )
}
function Regime(p: ViewProps) {
  const l = useL(),
    q = useRows(p.selection),
    rows = q.data?.data
  if (!rows) return <Message error={q.error} retry={() => q.refetch()} />
  const { volatility } = summarize(rows, p.selection.interval)
  return (
    <div className="detailBlock">
      <Source meta={q.data?.meta} />
      <h2>
        {volatility == null
          ? '—'
          : volatility >= 80
            ? l('High volatility', 'Volatilitas tinggi')
            : volatility < 30
              ? l('Low volatility', 'Volatilitas rendah')
              : l('Moderate volatility', 'Volatilitas sedang')}
      </h2>
      <Signals {...p} rows={rows} />
      <p>
        {l(
          'Up when close > SMA 20 > EMA 50, down for the reverse, sideways otherwise. Volatility is the annualized sample deviation of 30 log returns. High starts at 80%, low is below 30%. These thresholds are descriptive.',
          'Naik jika penutupan > SMA 20 > EMA 50, turun jika sebaliknya, selain itu mendatar. Volatilitas memakai simpangan sampel 30 return log yang disetahunkan. Tinggi mulai 80%, rendah di bawah 30%. Ambang ini bersifat deskriptif.',
        )}
      </p>
    </div>
  )
}
const tabs = [
  'Markets',
  'Forecast',
  'Sentiment',
  'Derivatives',
  'On-chain',
  'DeFi',
  'Correlation',
  'Regime',
  'Intelligence',
]
export default function Research(p: ViewProps) {
  const l = useL(),
    open = useStore((x) => x.research),
    s: Selection = p.selection
  const current = tabs.indexOf(open)
  return (
    <div className="research">
      <div className="between wrap">
        <h1>Tilikron Research</h1>
        <div className="row">
          <button className="btn" onClick={() => ui({ modal: 'symbol' })}>
            {s.base}/{s.quote} <ChevronDown />
          </button>
          <button className="btn" onClick={() => ui({ modal: 'notes' })}>
            <NotebookPen />
            {l('Notes', 'Catatan')}
          </button>
        </div>
      </div>
      <div className="tabs">
        {tabs.map((t, i) => (
          <button key={t} aria-pressed={open === t} onClick={() => ui({ research: t })}>
            {l(
              t,
              [
                'Pasar',
                'Proyeksi',
                'Sentimen',
                'Derivatif',
                'On-chain',
                'DeFi',
                'Korelasi',
                'Rezim',
                'Intelligence',
              ][i],
            )}
          </button>
        ))}
      </div>
      <section className={'researchView tab' + current}>
        {
          [
            <Markets {...p} />,
            <Forecast {...p} />,
            <Sentiment />,
            <DerivativePanel {...p} />,
            <Chain />,
            <Defi />,
            <Correlation />,
            <Regime {...p} />,
            <Assistant {...p} />,
          ][current]
        }
      </section>
    </div>
  )
}
