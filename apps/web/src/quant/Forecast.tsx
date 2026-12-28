import { useState } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { RefreshCw, Download, Info } from 'lucide-react'
import type { ViewProps, Selection } from '@shared'
import { useTicker } from '../markets'
import { horizons, type ForecastResult } from '../../../../packages/quant/contracts'
import { api, download, post } from '../api'
import { useL, provider, tone, stamp, notify } from '../state'
import { Message, Source } from '../ui'
import { amount, percent } from './format'
import { OutlookPlot } from './Plot'
import './quant.css'

function SaveForecast({ r }: { r: ForecastResult }) {
  const l = useL()
  const target = r.path.at(-1)!
  const stats = r.validation
  const title =
    r.symbol + '/' + r.quote + ' · ' + l('Forecast', 'Proyeksi') + ' ' + r.horizon + 'D · ' + r.published
  const markdown = [
    '## OpenTape · ' + r.band + '%',
    provider(r.provider) +
      ' · ' +
      r.meta.status +
      ' · ' +
      l('Data through ', 'Data hingga ') +
      r.asOf +
      ' UTC',
    l('Reference price', 'Harga acuan') + ' ' + amount(r.price) + ' ' + r.quote,
    l('Estimate for ', 'Estimasi untuk ') +
      r.target +
      ' · **' +
      amount(target.mid) +
      ' ' +
      r.quote +
      '** (' +
      percent(target.mid / r.price - 1, true) +
      ')',
    l('Interval', 'Rentang') + ' ' + amount(target.low) + ' – ' + amount(target.high) + ' ' + r.quote,
    '## ' + l('Historical validation', 'Validasi historis'),
    '| ' +
      l('Measure', 'Ukuran') +
      ' | ' +
      l('Value', 'Nilai') +
      ' |\n|---|---:|\n| MAE | ' +
      percent(stats.mae) +
      ' |\n| ' +
      l('Flat-price baseline', 'Acuan harga tetap') +
      ' | ' +
      percent(stats.flat) +
      ' |\n| ' +
      l('Coverage', 'Cakupan') +
      ' | ' +
      percent(stats.coverage) +
      ' |\n| ' +
      l('Windows', 'Sampel') +
      ' | ' +
      stats.windows +
      ' |',
    l(
      'Historical pattern matches may overlap. This statistical estimate can be wrong.',
      'Pola historis dapat bertumpang tindih. Estimasi statistik ini bisa keliru.',
    ),
    '[' + l('Source', 'Sumber') + '](' + r.meta.url + ')',
  ].join('\n\n')
  const save = useMutation({
    mutationFn: () =>
      post('/api/reports', {
        title,
        markdown,
        selection: { base: r.symbol, quote: r.quote, provider: r.provider, type: 'spot', interval: '1D' },
        snapshot: r,
      }),
    onSuccess: () => notify(l('Forecast saved to Notes', 'Proyeksi tersimpan di Catatan')),
    onError: (e) => notify(e.message),
  })
  return (
    <button className="btn" disabled={save.isPending} onClick={() => save.mutate()}>
      {l('Save report', 'Simpan laporan')}
    </button>
  )
}

function Price({ r }: { r: ForecastResult }) {
  const l = useL()
  const s: Selection = {
    base: r.symbol,
    quote: r.quote,
    provider: r.provider,
    type: 'spot',
    interval: '1D',
  }
  const ticker = useTicker(s)
  const tick = ticker.data
  return (
    <div className="qt-live" title={tick ? stamp(tick.meta.observedAt) : ticker.error?.message}>
      {l('Market now', 'Pasar kini')} ·{' '}
      <b className="mono">
        {!ticker.isError && tick?.meta.status === 'LIVE'
          ? amount(tick.data.last)
          : ticker.isPending
            ? '…'
            : 'N/A'}
      </b>
      {tick && ' · ' + tick.meta.status}
    </div>
  )
}

function Validation({ r }: { r: ForecastResult }) {
  const l = useL()
  const { mae, flat, inside, windows, coverage } = r.validation
  const comparison = mae === null || flat === null ? null : mae - flat
  const scale = Math.max(mae ?? 0, flat ?? 0, 0.000001)
  return (
    <section className="qt-box">
      <div className="qt-flex">
        <h3>{l('Validation', 'Validasi')}</h3>
        <span className="muted">
          {windows} {l('non-overlapping windows', 'periode tanpa tumpang tindih')}
        </span>
      </div>
      <p>
        {l(
          'Mean absolute error of returns in percentage points. Lower is better.',
          'Rerata galat absolut imbal hasil dalam poin persentase. Lebih rendah lebih baik.',
        )}
      </p>
      <div className="qt-errors">
        <span>{l('Model MAE', 'MAE model')}</span>
        <div>
          <i style={{ width: ((mae ?? 0) / scale) * 100 + '%' }} />
        </div>
        <b>{mae === null ? 'N/A' : amount(mae * 100, 3) + ' pp'}</b>
        <span>{l('Flat-price baseline', 'Acuan harga tetap')}</span>
        <div>
          <i style={{ width: ((flat ?? 0) / scale) * 100 + '%' }} />
        </div>
        <b>{flat === null ? 'N/A' : amount(flat * 100, 3) + ' pp'}</b>
      </div>
      <p className={comparison !== null && comparison > 0 ? 'qt-warn' : ''}>
        {comparison === null
          ? l('No eligible historical windows.', 'Belum ada periode historis yang memenuhi syarat.')
          : comparison === 0
            ? l('Both methods had identical errors.', 'Kedua metode menghasilkan galat yang sama.')
            : l('The model error was ', 'Galat model ') +
              amount(Math.abs(comparison) * 100, 4) +
              ' pp ' +
              (comparison > 0
                ? l('higher than the baseline.', 'lebih tinggi dari acuan.')
                : l('lower than the baseline.', 'lebih rendah dari acuan.'))}
      </p>
      <div className="qt-flex qt-split">
        <span>
          {r.band}% {l('band coverage', 'cakupan rentang')}
        </span>
        <span className="mono">
          {windows ? inside + ' / ' + windows + ' · ' : ''}
          {percent(coverage)}
        </span>
      </div>
    </section>
  )
}

function Timeline({ r }: { r: ForecastResult }) {
  const l = useL()
  return (
    <section className="qt-box">
      <h3>{l('Reconstructed releases', 'Rekonstruksi proyeksi')}</h3>
      <p>
        {l(
          'Recomputed using only candles available before each release. Targets refer to UTC closing prices.',
          'Dihitung ulang hanya dari candle sebelum tanggal rilis. Target mengacu pada harga penutupan UTC.',
        )}
      </p>
      <div className="qt-scroll">
        <table>
          <thead>
            <tr>
              <th>{l('Release', 'Rilis')}</th>
              <th>Target</th>
              <th>{l('Estimate', 'Estimasi')}</th>
              <th>{l('Actual', 'Aktual')}</th>
            </tr>
          </thead>
          <tbody>
            {r.previous.map((row) => (
              <tr key={row.release}>
                <td>{row.release}</td>
                <td>{row.target}</td>
                <td>{amount(row.price)}</td>
                <td>{row.actual === null ? l('Pending', 'Menunggu') : amount(row.actual)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  )
}
function Snapshots({ r }: { r: ForecastResult }) {
  const l = useL()
  const base = '/api/forecast/' + r.symbol + '/history/'
  const snapshot = useMutation({
    mutationFn: async (release: string) => {
      const values = await api(base + release + '?horizon=' + r.horizon + '&band=' + r.band)
      download(
        `Tilikron-${r.symbol}-${release}-${r.horizon}D-${r.band}.json`,
        JSON.stringify(values, null, 2),
        'application/json',
      )
    },
  })
  return (
    <section className="qt-box">
      <h3>{l('Local snapshots', 'Salinan lokal')}</h3>
      <p>
        {l(
          'First saved when viewed. A later save time is not proof of publication on that date.',
          'Disimpan saat pertama kali dilihat. Waktu penyimpanan yang lebih akhir tidak membuktikan publikasi pada hari rilis.',
        )}
      </p>
      <div className="qt-scroll">
        <table>
          <thead>
            <tr>
              <th>{l('Saved', 'Disimpan')}</th>
              <th>{l('Release', 'Rilis')}</th>
              <th>{l('Estimate', 'Estimasi')}</th>
              <th>{l('Actual', 'Aktual')}</th>
              <th>JSON</th>
            </tr>
          </thead>
          <tbody>
            {r.snapshots.map((row) => (
              <tr key={row.release}>
                <td>{stamp(row.savedAt)}</td>
                <td>{row.release}</td>
                <td>{amount(row.price)}</td>
                <td>{amount(row.actual)}</td>
                <td>
                  <button
                    className="btn"
                    disabled={snapshot.isPending}
                    aria-label={l('Download snapshot', 'Unduh salinan') + ' ' + row.release}
                    onClick={() => snapshot.mutate(row.release)}
                  >
                    <Download size={14} />
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {snapshot.error && <Message error={snapshot.error} />}
    </section>
  )
}
function Method() {
  const l = useL()
  return (
    <details className="qt-box qt-details">
      <summary>
        <Info size={15} /> {l('How this forecast works', 'Cara kerja proyeksi ini')}
      </summary>
      <p>
        {l(
          'OpenTape matches historical states using 1, 7, 30 and 90-day returns, volatility and distance from the 60-day high. Only neighbors whose full outcome was known at the release cutoff qualify. Their log returns are adjusted for volatility by a multiplier limited to 0.67–1.50.',
          'OpenTape mencari keadaan historis serupa dari imbal hasil 1, 7, 30 dan 90 hari, volatilitas, serta jarak dari harga tertinggi 60 hari. Hanya pola dengan hasil lengkap saat batas data yang boleh digunakan. Perubahan log disesuaikan menurut volatilitas dengan pengali 0,67–1,50.',
        )}
      </p>
      <p>
        {l(
          'Up to 30 days the median move shrinks toward zero. The 90-day estimate uses momentum and the distance to the 200-day mean. Annual estimates combine the mean gap with matched changes, except for BTC with sufficient history. BTC then uses the corresponding year of the prior four-year cycle, capped at one annualized standard deviation.',
          'Hingga 30 hari, median perubahan ditarik mendekati nol. Estimasi 90 hari memakai momentum dan jarak dari rerata 200 hari. Estimasi tahunan menggabungkan jarak tersebut dengan perubahan historis, kecuali BTC dengan data cukup. BTC memakai tahun setara dalam siklus empat tahun sebelumnya dan membatasi hasil hingga satu deviasi standar tahunan.',
        )}
      </p>
      <p>
        {l(
          'The shaded range describes historical variation. Annual bands also use a volatility model. Changing the band leaves the target unchanged. Matches may overlap. Test dates may have influenced model design. Small samples and market regime changes limit reliability.',
          'Rentang berarsir menunjukkan variasi historis. Rentang tahunan juga memakai model volatilitas. Perubahan rentang tidak mengubah target. Pola dapat bertumpang tindih. Periode uji mungkin memengaruhi rancangan model. Sampel kecil dan perubahan kondisi pasar membatasi keandalan.',
        )}
      </p>
    </details>
  )
}

export default function Forecast({ selection }: ViewProps) {
  const l = useL()
  const [horizon, setHorizon] = useState(7)
  const [band, setBand] = useState(50)
  const symbol = selection.base
  const key = ['quantForecast', symbol, horizon, band]
  const url = '/api/forecast/' + encodeURIComponent(symbol) + '?horizon=' + horizon + '&band=' + band
  const client = useQueryClient()
  const query = useQuery({
    queryKey: key,
    queryFn: ({ signal }) =>
      api<ForecastResult>(url, { signal: AbortSignal.any([signal, AbortSignal.timeout(30000)]) }),
    retry: false,
    staleTime: 60000,
  })
  const refresh = useMutation({
    mutationFn: async ({ url, key }: { url: string; key: (string | number)[] }) => {
      const value = await api<ForecastResult>(url + '&refresh=1')
      client.setQueryData(key, value)
      await client.invalidateQueries({ queryKey: ['quantForecast', key[1]], refetchType: 'none' })
    },
  })
  const r = query.data
  const target = r?.path.at(-1)
  const move = r && target ? target.mid / r.price - 1 : 0
  const refreshHere = refresh.variables?.url === url
  return (
    <div className="qt qt-outlook">
      <div className="qt-flex qt-toolbar">
        <div className="qt-flex">
          <strong>OpenTape</strong>
          <div className="qt-segment" role="group" aria-label={l('Horizon', 'Jangka waktu')}>
            {horizons.map((n) => (
              <button key={n} aria-pressed={n === horizon} onClick={() => setHorizon(n)}>
                {n}D
              </button>
            ))}
          </div>
          <div className="qt-segment" role="group" aria-label={l('Band', 'Rentang')}>
            {[50, 80].map((n) => (
              <button key={n} aria-pressed={n === band} onClick={() => setBand(n)}>
                {n}%
              </button>
            ))}
          </div>
        </div>
        <button
          className="btn"
          disabled={refresh.isPending || !r}
          onClick={() => refresh.mutate({ url, key })}
        >
          <RefreshCw size={14} />
          {refresh.isPending
            ? l('Checking…', 'Memeriksa…')
            : l('Refresh daily data', 'Perbarui data harian')}
        </button>
      </div>
      {refreshHere && refresh.error && (
        <p className="qt-warn" role="alert">
          {refresh.error.message}
        </p>
      )}
      {!r || !target ? (
        <Message error={query.error} retry={query.isError ? () => query.refetch() : undefined} />
      ) : (
        <>
          <div className="qt-sources">
            <span>
              {r.symbol}/{r.quote} · {provider(r.provider)} · {l('Daily spot', 'Spot harian')} ·{' '}
              {l('Cutoff', 'Batas data')} {r.asOf} UTC
            </span>
            <Price r={r} />
            <Source meta={r.meta} />
            <SaveForecast r={r} />
          </div>
          {(r.provider !== selection.provider || r.quote !== selection.quote) && (
            <p className="qt-warn">
              {l(
                'OpenTape uses a different source from Terminal. The current quote shown here belongs to the forecast market.',
                'OpenTape memakai sumber berbeda dari Terminal. Harga terkini di sini berasal dari pasar proyeksi.',
              )}
            </p>
          )}
          {Date.parse(r.next) <= Date.now() && (
            <p className="qt-warn">
              {l(
                'Historical release. Newer completed daily candles are needed for a more recent estimate.',
                'Rilis historis. Perlu candle harian lengkap yang lebih baru untuk memperbarui proyeksi.',
              )}
            </p>
          )}
          <div className="qt-forecast-top">
            <OutlookPlot r={r} />
            <section className="qt-box qt-target">
              <div className="qt-flex">
                <h3>{l('Estimated target', 'Estimasi target')}</h3>
                <span className="muted mono">{r.target}</span>
              </div>
              <div>
                <strong>{amount(target.mid)}</strong> {r.quote}{' '}
                <span className={tone(move)}>{percent(move, true)}</span>
              </div>
              <dl>
                <dt>{l('Reference close', 'Acuan penutupan')}</dt>
                <dd>{amount(r.price)}</dd>
                <dt>{l('Lower estimate', 'Batas bawah')}</dt>
                <dd>{amount(target.low)}</dd>
                <dt>{l('Upper estimate', 'Batas atas')}</dt>
                <dd>{amount(target.high)}</dd>
                <dt>{l('Release (UTC)', 'Rilis (UTC)')}</dt>
                <dd>{r.published}</dd>
                <dt>{l('Next scheduled', 'Jadwal berikut')}</dt>
                <dd>{r.next}</dd>
                <dt>{l('Actual close', 'Penutupan aktual')}</dt>
                <dd>{amount(r.observed)}</dd>
              </dl>
            </section>
          </div>
          <div className="qt-two">
            <Validation r={r} />
            <section className="qt-box">
              <div className="qt-flex">
                <h3>{l('Closest historical matches', 'Pola historis terdekat')}</h3>
                <span className="muted">
                  {r.up}/{r.count} {l('positive', 'positif')}
                </span>
              </div>
              <p>
                {r.from} → {r.asOf} UTC · {r.rows} {l('daily closes', 'penutupan harian')}
              </p>
              {r.nearest.map((match) => (
                <div className="qt-match" key={match.date}>
                  <span>{match.date} UTC</span>
                  <div>
                    <i
                      className={tone(match.change)}
                      style={{
                        width:
                          (Math.abs(match.change) /
                            Math.max(...r.nearest.map((t) => Math.abs(t.change)), 0.00001)) *
                            100 +
                          '%',
                      }}
                    />
                  </div>
                  <span className={tone(match.change)}>{percent(match.change, true)}</span>
                </div>
              ))}
            </section>
            <Timeline r={r} />
            <Snapshots r={r} />
          </div>
          <Method />
        </>
      )}
    </div>
  )
}
