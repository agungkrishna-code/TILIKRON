import { useState } from 'react'
import { useMutation } from '@tanstack/react-query'
import { Download, Save } from 'lucide-react'
import { names, type Run, type StrategyResult, type Scenario } from '../../../../packages/quant/contracts'
import { download, post } from '../api'
import { Source, Message } from '../ui'
import { tone, useL, provider, notify, stamp } from '../state'
import { amount, percent, quantity, reason, sign, rules, assumptions } from './format'
import { report, tradesCsv, equityCsv } from './exports'
import { EquityPlot } from './Plot'

type Props = { run: Run; r: StrategyResult }

function Trades({ run, r }: Props) {
  const l = useL()
  const [page, setPage] = useState(0)
  const start = page * 50
  if (!r.trades.length)
    return (
      <Message>
        {l('No completed trades under these rules.', 'Tidak ada transaksi selesai dengan aturan ini.')}
      </Message>
    )
  return (
    <section className="qt-box">
      <div className="qt-flex">
        <h3>
          {l('Trade log', 'Log transaksi')} · {r.trades.length}
        </h3>
        <span className="muted">
          {l('Prices, fees and P&L in', 'Harga, biaya, dan laba dalam')} {run.meta.quote} · UTC
        </span>
      </div>
      <div className="qt-scroll" tabIndex={0}>
        <table>
          <thead>
            <tr>
              <th>{l('Entry', 'Masuk')}</th>
              <th>{l('Exit', 'Keluar')}</th>
              <th>{l('Net P&L', 'Laba bersih')}</th>
              <th>{l('Return', 'Imbal hasil')}</th>
              <th>{l('Entry price', 'Harga masuk')}</th>
              <th>{l('Final price', 'Harga akhir')}</th>
              <th>{l('Avg. exit', 'Rerata keluar')}</th>
              <th>{run.meta.base}</th>
              <th>{l('Partial exit', 'Jual sebagian')}</th>
              <th>{l('Partial units', 'Unit sebagian')}</th>
              <th>{l('Partial price', 'Harga sebagian')}</th>
              <th>{l('Fees', 'Biaya')}</th>
              <th>Slippage</th>
              <th>{l('Bars held', 'Lama posisi')}</th>
              <th>{l('Exit reason', 'Alasan keluar')}</th>
            </tr>
          </thead>
          <tbody>
            {r.trades.slice(start, start + 50).map((t) => (
              <tr key={t.entry}>
                <td>{t.entry}</td>
                <td>{t.exit}</td>
                <td className={tone(t.profit)}>{sign(t.profit)}</td>
                <td className={tone(t.profit)}>{percent(t.returnPct, true)}</td>
                <td>{amount(t.priceIn)}</td>
                <td>{amount(t.finalPrice)}</td>
                <td>{amount(t.priceOut)}</td>
                <td>{quantity(t.units)}</td>
                <td>{t.partialDate ?? '—'}</td>
                <td>{t.partialUnits > 0 ? quantity(t.partialUnits) : '—'}</td>
                <td>{amount(t.partialPrice)}</td>
                <td>{amount(t.fees)}</td>
                <td>{amount(t.slippage)}</td>
                <td>{t.held}</td>
                <td>{reason(t, l)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {r.trades.length > 50 && (
        <div className="qt-flex">
          <button className="btn" disabled={!page} onClick={() => setPage(page - 1)}>
            {l('Previous', 'Sebelumnya')}
          </button>
          {page + 1} / {Math.ceil(r.trades.length / 50)}
          <button
            className="btn"
            disabled={start + 50 >= r.trades.length}
            onClick={() => setPage(page + 1)}
          >
            {l('Next', 'Berikutnya')}
          </button>
        </div>
      )}
    </section>
  )
}

function Stability({ run, r }: Props) {
  const l = useL()
  const ev = r.evaluation
  function table(rows: [string, Scenario][]) {
    return (
      <div className="qt-scroll">
        <table>
          <thead>
            <tr>
              <th>{l('Scenario', 'Skenario')}</th>
              <th>{l('From', 'Awal')}</th>
              <th>{l('To', 'Akhir')}</th>
              <th>{l('Trades', 'Transaksi')}</th>
              <th>{l('Net P&L', 'Laba bersih')}</th>
              <th>{l('Return', 'Imbal hasil')}</th>
              <th>{l('Max drawdown', 'Drawdown maks.')}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(([label, s]) => (
              <tr key={label}>
                <td>{label}</td>
                <td>{s.from}</td>
                <td>{s.to}</td>
                <td>{s.trades}</td>
                <td className={tone(s.profit)}>{sign(s.profit)}</td>
                <td className={tone(s.net)}>{percent(s.net, true)}</td>
                <td>{percent(-s.drawdown)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    )
  }
  return (
    <>
      <section className="qt-box">
        <h3>{l('Chronological holdout', 'Uji terpisah kronologis')}</h3>
        <p>
          {l(
            'Fixed rules. Each period starts in cash with its own warm-up. Test returns cannot be added to the training returns.',
            'Aturan tetap. Setiap periode dimulai dengan modal tunai dan data awal tersendiri. Imbal hasil uji tidak bisa dijumlahkan dengan hasil pelatihan.',
          )}
        </p>
        {table([
          [l('In-sample · 70%', 'Dalam sampel · 70%'), ev.inSample],
          [l('Out-of-sample · 30%', 'Luar sampel · 30%'), ev.outSample],
        ])}
      </section>
      <section className="qt-box">
        <h3>{l('Walk-forward evaluation', 'Evaluasi bergulir')}</h3>
        <p>
          {l(
            'Three sequential 20% tests, each after a rolling 40% reference period. No parameter fitting. These strategies may have been designed on the full historical sample.',
            'Tiga pengujian berurutan masing-masing 20%, didahului periode acuan bergulir 40%. Parameter tetap. Rancangan strategi mungkin telah memakai seluruh sampel historis.',
          )}
        </p>
        {table(
          ev.walk.flatMap(({ train, test }, j): [string, Scenario][] => [
            [l('Reference', 'Acuan') + ' ' + (j + 1), train],
            [l('Forward test', 'Uji maju') + ' ' + (j + 1), test],
          ]),
        )}
      </section>
      <section className="qt-box">
        <h3>{l('Costs and execution', 'Biaya dan eksekusi')}</h3>
        <p>
          {l(
            'One assumption varies per test. Delay affects signals and close stops. Standing partial targets remain active.',
            'Satu asumsi berubah per uji. Penundaan berlaku untuk sinyal dan stop penutupan. Target jual sebagian tetap aktif.',
          )}
        </p>
        {table([
          [l('Original', 'Awal'), { ...r, from: run.from, to: run.to, trades: r.trades.length }],
          [l('Double fee', 'Biaya ganda') + ' · ' + run.config.fee * 2 + ' bps', ev.fees],
          [l('Delay +1 candle', 'Tunda +1 candle'), ev.delay],
          ...ev.friction.map((s, i): [string, Scenario] => [
            'Slippage · ' + [0, run.config.slippage + 5, run.config.slippage + 20][i] + ' bps',
            s,
          ]),
        ])}
        <p>
          {l('Best trade', 'Transaksi terbaik')} {sign(r.metrics.best)} ·{' '}
          {l('Share of positive net P&L', 'Porsi laba bersih positif')} {percent(r.metrics.bestShare)} ·{' '}
          {l('Net P&L excluding it', 'Laba bersih tanpanya')} {sign(r.metrics.withoutBest)} {run.meta.quote}
        </p>
      </section>
    </>
  )
}

function Distribution({ r }: { r: StrategyResult }) {
  const l = useL()
  const cuts = [-10, -5, 0, 5, 10]
  const bins = Array(6).fill(0) as number[]
  for (const t of r.trades) {
    const slot = cuts.findIndex((b) => 100 * t.returnPct < b)
    bins[slot < 0 ? 5 : slot]++
  }
  const max = Math.max(1, ...bins)
  const months = new Map<string, Map<string, number>>()
  let scale = 0.00001
  for (const { month, net } of r.months) {
    const [y, m] = month.split('-')
    if (!months.has(y)) months.set(y, new Map())
    months.get(y)!.set(m, net)
    scale = Math.max(scale, Math.abs(net))
  }
  const monthsOfYear = Array.from({ length: 12 }, (_, i) => String(i + 1).padStart(2, '0'))
  return (
    <div className="qt-graphs">
      <section className="qt-box">
        <h3>{l('Monthly returns', 'Imbal hasil bulanan')} · %</h3>
        <div className="qt-scroll">
          <table className="qt-heat">
            <thead>
              <tr>
                <th>UTC</th>
                {monthsOfYear.map((m) => (
                  <th key={m}>{m}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {[...months].map(([y, monthly]) => (
                <tr key={y}>
                  <td>{y}</td>
                  {monthsOfYear.map((m) => {
                    const v = monthly.get(m)
                    return v === undefined ? (
                      <td key={m} className="muted">
                        —
                      </td>
                    ) : (
                      <td
                        key={m}
                        title={y + '-' + m + ' · ' + percent(v, true)}
                        style={{
                          backgroundColor: v
                            ? `color-mix(in srgb,var(--${tone(v)}) ${Math.round(8 + (Math.abs(v) / scale) * 33)}%,transparent)`
                            : undefined,
                        }}
                      >
                        {v > 0 ? '+' : ''}
                        {amount(v * 100, 1)}
                      </td>
                    )
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p>
          {l('First and last months may be partial.', 'Bulan pertama dan terakhir mungkin tidak lengkap.')}
        </p>
      </section>
      <section className="qt-box">
        <h3>{l('Trade returns', 'Imbal hasil transaksi')}</h3>
        {bins.map((count, i) => (
          <div key={i} className="qt-bin">
            <span>{['< −10', '−10 … −5', '−5 … 0', '0 … 5', '5 … 10', '≥ 10'][i]}%</span>
            <div>
              <i style={{ width: (count / max) * 100 + '%' }} />
            </div>
            <span>{count}</span>
          </div>
        ))}
        <p>
          {l(
            'Count by net return. Upper limits excluded.',
            'Jumlah per imbal hasil bersih. Batas atas tidak termasuk.',
          )}
        </p>
      </section>
    </div>
  )
}

function Statistics({ run, r }: Props) {
  const l = useL()
  const m = r.metrics
  const groups = [
    [
      l('Capital and risk', 'Modal dan risiko'),
      [
        [l('Initial capital', 'Modal awal'), amount(run.config.capital, 2)],
        [l('Final equity', 'Ekuitas akhir'), amount(m.final, 2)],
        [l('Annualized return', 'Imbal hasil tahunan'), percent(m.annualized, true)],
        [l('Buy and hold', 'Beli dan tahan'), percent(r.hold, true)],
        [l('Excess return', 'Selisih imbal hasil'), percent(m.excess, true)],
        ['Sharpe', amount(m.sharpe, 2)],
        ['Sortino', amount(m.sortino, 2)],
        [l('Market exposure', 'Eksposur pasar'), percent(m.exposure)],
      ],
    ],
    [
      l('Trade outcomes', 'Hasil transaksi'),
      [
        [l('Total trades', 'Total transaksi'), r.trades.length],
        [l('Wins / losses', 'Untung / rugi'), r.win + ' / ' + m.losses],
        [l('Win rate', 'Rasio menang'), percent(m.winRate)],
        [l('Loss rate', 'Rasio kalah'), percent(m.lossRate)],
        [l('Average gain', 'Rerata untung'), sign(m.avgWin)],
        [l('Average loss', 'Rerata rugi'), sign(m.avgLoss)],
        [l('Profit factor', 'Faktor laba'), amount(m.profitFactor, 2)],
        [l('Avg. bars held', 'Rerata lama posisi'), amount(m.avgHeld, 1)],
      ],
    ],
    [
      l('Attribution', 'Kontribusi'),
      [
        [l('Best trade', 'Transaksi terbaik'), sign(m.best)],
        [l('Worst trade', 'Transaksi terburuk'), sign(m.worst)],
        [l('P&L without best', 'Laba tanpa terbaik'), sign(m.withoutBest)],
        [l('Fees', 'Biaya'), amount(m.fees, 2)],
        ['Slippage', amount(m.slippage, 2)],
        [l('Total costs', 'Total biaya'), amount(r.costs, 2)],
        [l('Partial exits', 'Keluar sebagian'), r.trades.filter((t) => t.partialDate).length],
      ],
    ],
  ] as const
  return (
    <>
      <div className="qt-stats">
        {groups.map(([title, fields]) => (
          <section className="qt-box" key={title}>
            <h3>{title}</h3>
            {fields.map(([k, v]) => (
              <div key={k} className="qt-flex">
                <span className="muted">{k}</span>
                <span className="mono">{v}</span>
              </div>
            ))}
          </section>
        ))}
      </div>
      <Distribution r={r} />
      <details className="qt-box qt-details">
        <summary>{l('Assumptions and metric definitions', 'Asumsi dan definisi metrik')}</summary>
        <p>
          {rules(r.id, r.params, l)} {assumptions(run.config, l)}
        </p>
        <p>
          {l(
            'Equity is marked to each close. Drawdown is the fall from the prior equity peak. The benchmark deploys all starting cash at the first open and pays the same costs at entry and final liquidation. Excess return is the difference in returns.',
            'Ekuitas dihitung setiap penutupan. Drawdown adalah penurunan dari puncak ekuitas. Acuan memakai seluruh modal di pembukaan pertama serta biaya masuk dan keluar yang sama. Selisih imbal hasil dihitung terhadap acuan tersebut.',
          )}
        </p>
        <p>
          {l(
            'Annualized growth needs 365 days. Sharpe and Sortino also need 30 observations. Both use bar returns, a zero hurdle and square-root annualization. Sharpe uses sample deviation and Sortino uses root mean square downside. N/A means too little data or an undefined ratio.',
            'Pertumbuhan tahunan memerlukan 365 hari. Sharpe dan Sortino juga memerlukan 30 observasi. Keduanya memakai imbal hasil per candle, acuan nol, dan faktor akar tahunan. Sharpe memakai deviasi sampel dan Sortino memakai akar rerata kuadrat sisi negatif. N/A berarti kekurangan data atau rasio tak terdefinisi.',
          )}
        </p>
        <p>
          {l(
            'Partial sales stay in one trade. Win and loss rates divide profitable and losing trades by all trades. Profit factor divides gross gains by absolute losses. P&L without best subtracts the highest trade P&L from total net P&L without resimulation.',
            'Penjualan sebagian tetap satu transaksi. Rasio menang dan kalah dihitung terhadap seluruh transaksi. Faktor laba membagi total keuntungan dengan nilai absolut kerugian. Laba tanpa terbaik mengurangi laba bersih dengan laba transaksi tertinggi tanpa simulasi ulang.',
          )}
        </p>
      </details>
    </>
  )
}

function Compare({ run, id, onChange }: { run: Run; id: string; onChange: (j: number) => void }) {
  const l = useL()
  const scale = Math.max(0.000001, ...run.results.map((r) => Math.abs(r.net)))
  return (
    <section className="qt-box">
      <div className="qt-flex">
        <h3>{l('Strategy comparison', 'Perbandingan strategi')}</h3>
        <span className="muted">
          {l('Same candles, capital and costs', 'Candle, modal, dan biaya sama')}
        </span>
      </div>
      <div className="qt-scroll">
        <table className="qt-compare">
          <thead>
            <tr>
              <th>{l('Strategy', 'Strategi')}</th>
              <th>{l('Return', 'Imbal hasil')}</th>
              <th>{l('Net P&L', 'Laba bersih')}</th>
              <th>{l('Max drawdown', 'Drawdown maks.')}</th>
              <th>{l('Win rate', 'Rasio menang')}</th>
              <th>{l('Trades', 'Transaksi')}</th>
            </tr>
          </thead>
          <tbody>
            {run.results.map((s, j) => (
              <tr key={s.id} data-active={s.id === id} onClick={() => onChange(j)}>
                <td>
                  <button aria-pressed={s.id === id}>{names[s.id]}</button>
                </td>
                <td>
                  <div className="qt-bar">
                    <div>
                      <i
                        className={tone(s.net)}
                        style={{
                          width: (Math.abs(s.net) / scale) * 50 + '%',
                          left: s.net < 0 ? 50 - (Math.abs(s.net) / scale) * 50 + '%' : '50%',
                        }}
                      />
                    </div>
                    <span className={tone(s.net)}>{percent(s.net, true)}</span>
                  </div>
                </td>
                <td>{sign(s.profit)}</td>
                <td>{percent(-s.drawdown)}</td>
                <td>{percent(s.metrics.winRate)}</td>
                <td>{s.trades.length}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  )
}

function Export({ run, r }: Props) {
  const l = useL()
  const file = 'Tilikron-' + names[r.id] + '-' + run.config.symbol + '-' + run.to.slice(0, 10)
  const save = useMutation({
    mutationFn: () =>
      post('/api/reports', {
        ...report(run, r, l),
        selection: run.config.selection,
        snapshot: {
          config: run.config,
          meta: run.meta,
          id: run.id,
          savedAt: run.savedAt,
          fingerprint: run.fingerprint,
          results: run.results.map(({ id, profit, net, hold, drawdown, metrics, evaluation }) => ({
            id,
            profit,
            net,
            hold,
            drawdown,
            metrics,
            evaluation,
          })),
        },
      }),
    onSuccess: () => notify(l('Research report saved', 'Laporan riset disimpan')),
  })
  return (
    <>
      <div className="qt-actions">
        <button className="btn" onClick={() => download(file + '-trades.csv', tradesCsv(r), 'text/csv')}>
          <Download size={14} />
          {l('Trades CSV', 'CSV transaksi')}
        </button>
        <button
          className="btn"
          onClick={() => download(file + '-equity.csv', equityCsv(run, r), 'text/csv')}
        >
          {l('Equity CSV', 'CSV ekuitas')}
        </button>
        <button
          className="btn"
          onClick={() =>
            download(
              file + '-config.json',
              JSON.stringify({ ...run.config, fingerprint: run.fingerprint }, null, 2),
              'application/json',
            )
          }
        >
          {l('Config JSON', 'JSON konfigurasi')}
        </button>
        <button
          className="btn"
          onClick={() => download(file + '.md', report(run, r, l).markdown, 'text/markdown')}
        >
          Markdown
        </button>
        <button className="btn" disabled={save.isPending} onClick={() => save.mutate()}>
          <Save size={14} />
          {l('Save report', 'Simpan laporan')}
        </button>
      </div>
      {save.error && <Message error={save.error} />}
    </>
  )
}

export function Results({ run, preview, dirty }: { run: Run; preview: boolean; dirty: boolean }) {
  const l = useL()
  const [selected, setSelected] = useState(0)
  const [tab, setTab] = useState(0)
  const r = run.results[selected]
  const c = run.config
  return (
    <div className="qt-results">
      <div className="qt-result-head">
        <div className="qt-flex">
          <h2>
            {names[r.id]}{' '}
            <span>
              {c.symbol}/{run.meta.quote} · {provider(run.meta.provider)} · {c.selection.interval}
            </span>
          </h2>
          <span className="muted">
            {preview
              ? l('Preview · not saved', 'Pratinjau · belum disimpan')
              : l('Saved', 'Tersimpan') + ' · ' + stamp(run.savedAt)}
          </span>
        </div>
        <div className="qt-flex">
          <span className="muted">
            {c.mode === 'opentape' ? 'OpenTape' : l('Experimental', 'Eksperimental')} · {run.from} →{' '}
            {run.to} UTC · {c.allocation}% · {l('Fee', 'Biaya')} {c.fee} bps · Slippage {c.slippage} bps
          </span>
          <Source meta={run.meta} />
        </div>
        {dirty && (
          <p className="qt-warn">
            {l(
              'Results use the configuration shown above. Run the edited settings to update them.',
              'Hasil memakai konfigurasi di atas. Jalankan pengaturan baru untuk memperbaruinya.',
            )}
          </p>
        )}
        <div className="qt-kpi">
          <div>
            <span>
              {l('Final equity', 'Ekuitas akhir')} · {run.meta.quote}
            </span>
            <b>{amount(r.metrics.final, 2)}</b>
          </div>
          <div>
            <span>{l('Net P&L', 'Laba bersih')}</span>
            <b className={tone(r.profit)}>{sign(r.profit)}</b>
          </div>
          <div>
            <span>{l('Return', 'Imbal hasil')}</span>
            <b className={tone(r.net)}>{percent(r.net, true)}</b>
          </div>
          <div>
            <span>{l('Max drawdown', 'Drawdown maks.')}</span>
            <b>{percent(-r.drawdown)}</b>
          </div>
          <div>
            <span>{l('Trades', 'Transaksi')}</span>
            <b>{r.trades.length}</b>
          </div>
        </div>
        <Export run={run} r={r} />
      </div>
      {run.results.length > 1 && <Compare run={run} id={r.id} onChange={setSelected} />}
      <div className="tabs qt-tabs">
        {[
          l('Overview', 'Ringkasan'),
          l('Trade log', 'Log transaksi') + ' (' + r.trades.length + ')',
          l('Robustness', 'Ketahanan'),
        ].map((label, i) => (
          <button key={i} aria-pressed={tab === i} onClick={() => setTab(i)}>
            {label}
          </button>
        ))}
      </div>
      {tab === 0 ? (
        <>
          <EquityPlot run={run} r={r} />
          <Statistics run={run} r={r} />
        </>
      ) : tab === 1 ? (
        <Trades key={r.id} run={run} r={r} />
      ) : (
        <Stability run={run} r={r} />
      )}
      <p className="qt-disclaimer">
        {l(
          'Historical simulation only. The test sample may have influenced strategy design. Results cannot predict future performance.',
          'Hanya simulasi historis. Sampel uji mungkin memengaruhi desain strategi. Hasil tidak bisa memprediksi kinerja mendatang.',
        )}
      </p>
    </div>
  )
}
