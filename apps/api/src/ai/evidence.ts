import type { DatabaseSync } from 'node:sqlite'
import type { Feed, MarketTicker, Meta, Selection } from '@shared'
import { summarize } from '@shared/indicators'
import type { ForecastResult, Summary as LabSummary } from '../../../../packages/quant/contracts'
import type { MarketService } from '../market'
import { readPortfolio } from '../paper'
import type { Action, Evidence, FactSet, Lang, Range, Summary } from './contracts'

export type ContextMarket = Pick<
  MarketService,
  'ticker' | 'candles' | 'sentiment' | 'derivatives' | 'global'
> &
  Partial<Pick<MarketService, 'coinpaprika'>>
type Values = FactSet['values']
type Options = {
  db?: DatabaseSync
  action?: Action
  range?: Range
  includePortfolio?: boolean
  aggregate?: boolean
  signal?: AbortSignal
}
const now = () => Math.floor(Date.now() / 1000)
const iso = (value: number) =>
  new Date(value * 1000).toISOString().replace('T', ' ').replace('.000Z', ' UTC')
const matches = (meta: Meta, s: Selection) =>
  meta.provider === s.provider && meta.base === s.base && meta.quote === s.quote && meta.type === s.type
const eligible = (feed: Feed<MarketTicker> | undefined, s: Selection) =>
  feed &&
  matches(feed.meta, s) &&
  feed.meta.status !== 'UNAVAILABLE' &&
  Number.isFinite(feed.data.last) &&
  feed.data.last > 0
const clean = (value: number | null | undefined) =>
  typeof value === 'number' && Number.isFinite(value) ? value : null
function fact(category: string, meta: Meta, values: Values): FactSet {
  const { provider, url, status, observedAt, retrievedAt } = meta
  return { category, provider, url, status, observedAt, retrievedAt, values }
}
function localResults(db: DatabaseSync, e: Evidence, includePortfolio: boolean) {
  const { base, quote } = e.selection
  const has = (table: string) =>
    Boolean(db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?").get(table))
  const lab = has('backtest_runs')
    ? db
        .prepare(
          'SELECT summary FROM backtest_runs WHERE symbol=? ORDER BY saved_at DESC,rowid DESC LIMIT 1',
        )
        .get(base)
    : undefined
  if (lab) {
    const run = JSON.parse(String(lab.summary)) as LabSummary
    if (run.meta.base === base)
      for (const result of run.results) {
        e.facts.push(
          fact('backtest', run.meta, {
            mode: run.config.mode,
            interval: run.config.selection.interval,
            quote: run.meta.quote,
            strategy: result.id,
            from: run.from,
            to: run.to,
            returnPct: result.net * 100,
            buyHoldPct: result.hold * 100,
            drawdownPct: result.drawdown * 100,
            feesBps: run.config.fee,
            slippageBps: run.config.slippage,
            trades: result.trades,
          }),
        )
      }
  }
  const outlook = has('forecast_snapshots')
    ? db
        .prepare(
          'SELECT report FROM forecast_snapshots WHERE symbol=? ORDER BY saved_at DESC,rowid DESC LIMIT 1',
        )
        .get(base)
    : undefined
  if (outlook) {
    const r = JSON.parse(String(outlook.report)) as ForecastResult
    const v = r.validation
    if (r.meta.base === base)
      e.facts.push(
        fact('forecast', r.meta, {
          horizonDays: r.horizon,
          release: r.published,
          target: r.target,
          quote: r.meta.quote,
          projected: clean(r.path.at(-1)?.mid),
          windows: v.windows,
          maePct: v.mae === null ? null : v.mae * 100,
          flatPct: v.flat === null ? null : v.flat * 100,
          coveragePct: v.coverage === null ? null : v.coverage * 100,
          band: r.band,
        }),
      )
  }
  if (includePortfolio && has('paper_accounts')) {
    const p = readPortfolio(db, quote)
    if (p.account) {
      const { available, equity, realized, unrealized } = p.account
      e.facts.push({
        category: 'paper',
        provider: 'simulator',
        url: '',
        observedAt: p.asOf,
        retrievedAt: p.asOf,
        valuationProviders: [...new Set(p.positions.map((position) => position.selection.provider))],
        status: 'SIMULATED',
        values: {
          quote,
          available,
          equity,
          realized,
          unrealized,
          positions: p.positions.length,
          openOrders: p.orders.length,
        },
      })
    } else e.missing.push('paper')
  }
}
export async function collect(
  market: ContextMarket,
  s: Selection,
  options: Options = {},
): Promise<Evidence> {
  const { action = 'chart', db, range } = options
  const e: Evidence = { selection: s, generatedAt: now(), action, range, facts: [], missing: [] }
  const signal = AbortSignal.any([AbortSignal.timeout(12000), ...(options.signal ? [options.signal] : [])])
  const wider = ['briefing', 'sentiment', 'risks', 'missing'].includes(action)
  const comparison = action === 'compare' ? ['BTC', 'ETH'].filter((base) => base !== s.base) : []
  const aggregateSymbols = options.aggregate && market.coinpaprika ? [s.base, ...comparison] : []
  const [ticker, candles, sentiment, derivatives, global, peers, aggregates] = await Promise.all([
    market.ticker(s, signal).catch(() => undefined),
    market.candles(s, undefined, signal).catch(() => undefined),
    wider ? market.sentiment(signal).catch(() => undefined) : undefined,
    wider ? market.derivatives(s.base, 'okx', signal).catch(() => undefined) : undefined,
    wider ? market.global(signal).catch(() => undefined) : undefined,
    Promise.all(comparison.map((base) => market.ticker({ ...s, base }, signal).catch(() => undefined))),
    Promise.all(aggregateSymbols.map((base) => market.coinpaprika!(base, signal).catch(() => undefined))),
  ])
  options.signal?.throwIfAborted()
  const addTicker = (feed: Feed<MarketTicker> | undefined, selection: Selection) => {
    if (!feed || !eligible(feed, selection)) {
      e.missing.push('ticker ' + selection.base)
      return
    }
    const d = feed.data
    e.facts.push(
      fact('ticker', feed.meta, {
        base: selection.base,
        quote: selection.quote,
        last: d.last,
        changePct: clean(d.changePct),
        bid: clean(d.bid),
        ask: clean(d.ask),
      }),
    )
  }
  addTicker(ticker, s)
  peers.forEach((peer, i) => addTicker(peer, { ...s, base: comparison[i] }))
  aggregates.forEach((feed, i) => {
    const base = aggregateSymbols[i]
    if (
      !feed ||
      feed.meta.provider !== 'coinpaprika' ||
      feed.meta.base !== base ||
      feed.meta.quote !== 'USD' ||
      feed.meta.status === 'UNAVAILABLE'
    ) {
      e.missing.push('CoinPaprika ' + base)
      return
    }
    e.facts.push(
      fact('aggregate', feed.meta, {
        base,
        quote: 'USD',
        aggregateUsd: feed.data.last,
        changePct: clean(feed.data.changePct),
        volumeUsd: clean(feed.data.volume),
        marketCapUsd: clean(feed.data.marketCap),
      }),
    )
  })
  if (
    candles &&
    matches(candles.meta, s) &&
    (!candles.meta.interval || candles.meta.interval === s.interval)
  ) {
    let bars = candles.data
    const older: Meta[] = []
    if (range) {
      for (let page = 0; page < 4 && bars.length && bars[0].time > range.from; page++) {
        const before = Math.min(bars[0].time, range.to + 1)
        const extra = await market.candles(s, before, signal).catch(() => undefined)
        if (
          !extra ||
          !matches(extra.meta, s) ||
          (extra.meta.interval && extra.meta.interval !== s.interval)
        )
          break
        const earlier = extra.data.filter((row) => row.time < before)
        if (!earlier.length) break
        older.push(extra.meta)
        bars = earlier.concat(bars)
      }
      if (bars.length && bars[0].time > range.from) e.missing.push('partial')
    }
    const rows = bars.filter((row) => row.closed && (!range || row.time <= range.to))
    const visible = rows.filter((row) => !range || row.time >= range.from)
    const last = visible.at(-1)
    if (last) {
      const stats = summarize(rows, s.interval)
      const meta = range && candles.data[0]?.time > range.to ? (older[0] ?? candles.meta) : candles.meta
      e.facts.push(
        fact('chart', meta, {
          ...stats,
          closed: visible.length,
          from: visible[0].time,
          to: last.time,
          close: last.close,
          changePct: (last.close / visible[0].open - 1) * 100,
          high: Math.max(...visible.map((row) => row.high)),
          low: Math.min(...visible.map((row) => row.low)),
        }),
      )
    }
  }
  if (!e.facts.some((f) => f.category === 'chart')) e.missing.push('chart')
  if (wider) {
    const point = sentiment?.data[0]
    if (point && sentiment) e.facts.push(fact('sentiment', sentiment.meta, { fearGreed: point.value }))
    else e.missing.push('sentiment')
    if (
      derivatives &&
      derivatives.meta.base === s.base &&
      derivatives.meta.type === 'perpetual' &&
      derivatives.meta.quote === 'USDT'
    ) {
      const d = derivatives.data
      e.facts.push(
        fact('derivatives', derivatives.meta, {
          fundingPct: d.fundingRate === null ? null : d.fundingRate * 100,
          intervalHours: clean(d.intervalHours),
          openInterest: clean(d.openInterest),
        }),
      )
    } else e.missing.push('derivatives')
    if (global && global.meta.provider === 'coinpaprika')
      e.facts.push(
        fact('global', global.meta, {
          marketCapUsd: global.data.marketCap,
          volumeUsd: global.data.volume,
          btcDominancePct: global.data.btcDominance,
        }),
      )
    else e.missing.push('global')
  }
  if (db) localResults(db, e, Boolean(options.includePortfolio))
  if (['forecast', 'backtest'].includes(action) && !e.facts.some((f) => f.category === action))
    e.missing.push(action)
  e.generatedAt = now()
  return e
}

export function renderSummary(e: Evidence, lang: Lang): string {
  const t = (en: string, id: string) => (lang === 'id' ? id : en)
  const n = (v: number | string | null, unit = '') =>
    v === null || v === undefined || !Number.isFinite(Number(v))
      ? '—'
      : Number(v).toLocaleString(lang === 'id' ? 'id-ID' : 'en-US', {
          maximumFractionDigits: Math.abs(Number(v)) < 0.001 ? 12 : Math.abs(Number(v)) < 1 ? 6 : 2,
        }) + unit
  const { selection: s, facts, action } = e
  const chart = facts.find((f) => f.category === 'chart')?.values
  const trend =
    chart?.trend === 'up'
      ? t('uptrend', 'tren naik')
      : chart?.trend === 'down'
        ? t('downtrend', 'tren turun')
        : chart?.trend === 'sideways'
          ? t('sideways', 'mendatar')
          : t('insufficient history', 'riwayat belum cukup')
  const sections: string[] = []
  const lines = (category: string, format: (v: Values, provider: string, status: string) => string) =>
    facts.flatMap((f, i) =>
      f.category === category ? ['- ' + format(f.values, f.provider, f.status) + ' [' + (i + 1) + ']'] : [],
    )
  const section = (title: string, items: string[]) => {
    if (items.length) sections.push('**' + title + '**\n\n' + items.join('\n'))
  }
  const latest = facts.find((f) => f.category === 'ticker' && f.values.base === s.base)
  sections.push(
    '**' +
      s.base +
      '/' +
      s.quote +
      ' · ' +
      s.provider +
      ' · ' +
      s.interval +
      '**  \n' +
      (latest
        ? t('Captured ', 'Saat dicatat ') + latest.status + ' · ' + iso(latest.observedAt)
        : t('Current quote unavailable.', 'Harga terkini tidak tersedia.')),
  )
  const compare = lines(
    'ticker',
    (v, _provider, status) =>
      v.base +
      '/' +
      v.quote +
      ' · ' +
      n(v.last) +
      ' · ' +
      (status === 'HISTORICAL' ? t('Daily ', 'Harian ') : '24h ') +
      n(v.changePct, '%'),
  )
  const observed = lines(
    'chart',
    (v) =>
      n(v.closed) +
      t(' closed bars', ' candle selesai') +
      ' · ' +
      n(v.low) +
      ' – ' +
      n(v.high) +
      ' ' +
      s.quote +
      ' · ' +
      n(v.changePct, '%'),
  )
  const technical = lines(
    'chart',
    (v) =>
      t('Trend', 'Tren') +
      ' · ' +
      trend +
      ' · RSI (14) ' +
      n(v.rsi) +
      ' · SMA (20) ' +
      n(v.sma) +
      ' · EMA (50) ' +
      n(v.ema) +
      '\n- MACD ' +
      n(v.macd) +
      ' · ATR (14) ' +
      n(v.atr) +
      ' · VWAP (20) ' +
      n(v.vwap) +
      '\n- ' +
      t('Annualized volatility', 'Volatilitas tahunan') +
      ' (30) ' +
      n(v.volatility, '%') +
      ' · ' +
      t('Relative volume', 'Volume relatif') +
      ' ' +
      n(v.relativeVolume, '×'),
  )
  const lab = lines(
    'backtest',
    (v, provider) =>
      [v.strategy, provider, v.quote, v.interval, v.mode].join(' · ') +
      '  \n  ' +
      t('Net', 'Bersih') +
      ' ' +
      n(v.returnPct, '%') +
      ' · ' +
      t('Buy and hold', 'Beli dan tahan') +
      ' ' +
      n(v.buyHoldPct, '%') +
      ' · ' +
      t('Drawdown', 'Penurunan') +
      ' ' +
      n(v.drawdownPct, '%') +
      ' · ' +
      n(v.trades) +
      ' ' +
      t('trades', 'transaksi'),
  )
  const forecast = lines(
    'forecast',
    (v, provider) =>
      provider +
      ' · ' +
      v.horizonDays +
      t(' days', ' hari') +
      ' · ' +
      v.target +
      ' · ' +
      n(v.projected) +
      ' ' +
      v.quote +
      '  \n  MAE ' +
      n(v.maePct, ' pp') +
      ' · ' +
      t('Flat baseline', 'Harga tetap') +
      ' ' +
      n(v.flatPct, ' pp') +
      ' · ' +
      n(v.windows) +
      ' ' +
      t('tests', 'uji') +
      (v.maePct !== null && v.flatPct !== null && Number(v.maePct) > Number(v.flatPct)
        ? '  \n  ' +
          t(
            'The model had a larger error than the flat baseline.',
            'Galat model lebih besar dari asumsi harga tetap.',
          )
        : ''),
  )
  const sentiment = lines(
    'sentiment',
    (v) => 'Alternative.me · BTC Fear & Greed ' + n(v.fearGreed) + '/100',
  )
  const derivatives = lines(
    'derivatives',
    (v) =>
      s.base +
      '/USDT · perpetual · Funding ' +
      n(v.fundingPct, '%') +
      ' / ' +
      n(v.intervalHours, t('h', 'j')) +
      ' · Open interest ' +
      n(v.openInterest) +
      t(' contracts', ' kontrak'),
  )
  const aggregate = lines(
    'global',
    (v) =>
      'Powered by CoinPaprika · ' +
      t('Aggregate market cap', 'Kapitalisasi pasar agregat') +
      ' ' +
      n(v.marketCapUsd) +
      ' USD · ' +
      t('BTC dominance', 'Dominasi BTC') +
      ' ' +
      n(v.btcDominancePct, '%'),
  )
  const aggregateAssets = lines(
    'aggregate',
    (v) =>
      'Powered by CoinPaprika · ' +
      v.base +
      ' · ' +
      t('Aggregate price', 'Harga agregat') +
      ' ' +
      n(v.aggregateUsd) +
      ' USD · 24h ' +
      n(v.changePct, '%'),
  )
  const paper = lines(
    'paper',
    (v) =>
      'SIMULATED · ' +
      v.quote +
      ' · ' +
      t('Available', 'Tersedia') +
      ' ' +
      n(v.available) +
      ' · ' +
      t('Equity', 'Ekuitas') +
      ' ' +
      n(v.equity) +
      ' · ' +
      t('Realized', 'Terealisasi') +
      ' ' +
      n(v.realized),
  )
  const missing = e.missing.map(
    (id) =>
      ({
        chart: t('No complete candles in this range.', 'Tidak ada candle lengkap di rentang ini.'),
        partial: t(
          'Only part of the selected interval was available.',
          'Hanya sebagian rentang pilihan yang tersedia.',
        ),
        sentiment: t('Sentiment unavailable.', 'Sentimen tidak tersedia.'),
        derivatives: t('Perpetual data unavailable.', 'Data perpetual tidak tersedia.'),
        global: t('Market aggregates unavailable.', 'Data agregat pasar tidak tersedia.'),
        forecast: t(
          'Open a forecast in Research to save a snapshot first.',
          'Buka proyeksi di Research untuk menyimpan data lebih dahulu.',
        ),
        backtest: t(
          'Run and save a strategy in Lab first.',
          'Jalankan dan simpan strategi di Lab terlebih dahulu.',
        ),
        paper: t('No virtual account in this currency.', 'Belum ada akun virtual dalam mata uang ini.'),
      })[id] ?? id + ' ' + t('unavailable.', 'tidak tersedia.'),
  )
  if (e.range && chart) observed.push('- ' + iso(Number(chart.from)) + ' – ' + iso(Number(chart.to)))
  const blocks: Record<string, [string, string[]]> = {
    chart: [t('Observed market data', 'Data pasar teramati'), [...compare, ...observed]],
    trend: [t('Calculated indicators', 'Indikator terhitung'), technical],
    sentiment: [
      t('Market context', 'Konteks pasar'),
      [...sentiment, ...derivatives, ...aggregate, ...aggregateAssets],
    ],
    backtest: [t('Latest saved backtest', 'Pengujian terakhir tersimpan'), lab],
    forecast: [t('Statistical estimate', 'Estimasi statistik'), forecast],
    paper: [t('Virtual portfolio', 'Portofolio virtual'), paper],
  }
  const focus = action === 'volatility' ? 'trend' : action
  const first = blocks[focus]
  if (first) section(...first)
  for (const [name, block] of Object.entries(blocks)) if (name !== focus) section(...block)
  if (chart?.trend)
    section(t('Interpretation', 'Interpretasi'), [
      chart.trend === 'sideways'
        ? t(
            'The close and the moving averages do not align. Direction remains uncertain.',
            'Penutupan dan rata-rata bergerak tidak searah. Arah pasar masih belum pasti.',
          )
        : t(
            'The close, SMA and EMA align. A short-lived move can also produce this pattern.',
            'Harga penutupan, SMA, dan EMA searah. Pergerakan singkat juga dapat membentuk pola ini.',
          ),
    ])
  if (facts.some((f) => f.status === 'HISTORICAL' || f.status === 'CACHED' || f.status === 'OFFLINE'))
    missing.push(
      t(
        'Historical or cached values may differ from current prices.',
        'Harga historis atau tersimpan bisa berbeda dari harga saat ini.',
      ),
    )
  if (action === 'risks' || forecast.length || lab.length)
    missing.push(
      t(
        'Forecasts and historical returns cannot guarantee a future result.',
        'Proyeksi dan kinerja historis tidak menjamin hasil mendatang.',
      ),
    )
  section(t('Risks and data limits', 'Risiko dan batas data'), missing)
  section(
    t('Sources and observation times', 'Sumber dan waktu pengamatan'),
    facts.map((f, i) => {
      const label = f.provider + ' · ' + f.category
      const safe = /^https:\/\/[a-zA-Z0-9.-]+(?:\/[^\s()<>]*)?$/.test(f.url)
      return (
        '- [' +
        (i + 1) +
        '] ' +
        (safe ? '[' + label + '](' + f.url + ')' : label) +
        ' · ' +
        f.status +
        ' · ' +
        iso(f.observedAt)
      )
    }),
  )
  return sections.join('\n\n')
}

export async function automatedSummary(
  market: ContextMarket,
  s: Selection,
  lang: Lang = 'en',
  options: Options = {},
): Promise<Summary> {
  const snapshot = await collect(market, s, options)
  return { markdown: renderSummary(snapshot, lang), snapshot }
}
