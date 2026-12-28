import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ChartNoAxesCombined, RotateCcw, WalletCards } from 'lucide-react'
import type { Instrument, Quote, Selection, ViewProps } from '@shared'
import type { EquityPoint, PaperAccount, Portfolio, Position } from '../../../api/src/paper/types'
import { api, post } from '../api'
import { Message, Modal } from '../ui'
import { stamp, useStore } from '../state'
import Ticket from './Ticket'
import Holdings from './Holdings'
import {
  amount,
  D,
  keyOf,
  localError,
  parseAmount,
  showProvider,
  symbol,
  tone,
  translate,
  type Language,
} from './presentation'
import './paper.css'

function AccountSetup({ lang, invalidate }: { lang: Language; invalidate: () => Promise<unknown> }) {
  const [capital, setCapital] = useState('')
  const usd = parseAmount(capital)
  const t = translate(lang)
  const create = useMutation({
    mutationFn: () => post('/api/paper/accounts', { quote: 'USDT', capital: usd!.toFixed() }),
    onSuccess: async () => {
      await invalidate()
    },
  })
  return (
    <section className="sim-panel sim-setup">
      <WalletCards size={28} aria-hidden="true" />
      <h2>{t('Create a virtual USDT account', 'Buat akun virtual USDT')}</h2>
      <p>
        {t(
          'Choose a separate starting balance to simulate spot pairs priced in USDT. Your USD cash and positions stay unchanged.',
          'Pilih saldo awal terpisah untuk simulasi pasangan spot dalam USDT. Saldo dan posisi USD Anda tetap sama.',
        )}
      </p>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          if (usd && !create.isPending) create.mutate()
        }}
      >
        <label>
          {t('Starting balance', 'Saldo awal')}
          <span className="sim-input">
            <input
              required
              inputMode="decimal"
              maxLength={34}
              value={capital}
              onChange={(e) => setCapital(e.target.value)}
              placeholder="0.00"
            />
            <span>USDT</span>
          </span>
        </label>
        {capital && !usd && (
          <p className="sim-warning">
            {t(
              'Use a positive amount up to 1 trillion with at most 18 decimal places.',
              'Gunakan jumlah positif hingga 1 triliun dengan paling banyak 18 digit desimal.',
            )}
          </p>
        )}
        <button className="btn primary" disabled={!usd || create.isPending}>
          {t('Create USDT account', 'Buat akun USDT')}
        </button>
        {create.error && (
          <p role="alert" className="sim-warning">
            {localError(create.error, t)}
          </p>
        )}
      </form>
    </section>
  )
}

function Performance({
  lang,
  history,
  account,
}: {
  lang: Language
  history: EquityPoint[]
  account: PaperAccount
}) {
  const t = translate(lang)
  const [hover, setHover] = useState<number | null>(null)
  const focus = history[hover ?? history.length - 1]
  const values = history.map((p) => Number(p.equity))
  const min = Math.min(...values),
    max = Math.max(...values)
  const x = (i: number) => 10 + (i * 780) / Math.max(1, values.length - 1)
  const y = (v: number) => (max > min ? 116 - ((v - min) * 98) / (max - min) : 67)
  const label = t('Account equity', 'Ekuitas akun') + ' · ' + account.quote
  return (
    <section className="sim-chart">
      <div className="sim-bar">
        <h3>{t('Equity history', 'Riwayat ekuitas')}</h3>
        <span className="sim-chart-value mono">
          {focus ? amount(focus.equity, lang) + ' ' + account.quote : '—'}
        </span>
      </div>
      {history.length < 2 ? (
        <div className="sim-initial">
          <ChartNoAxesCombined size={18} />
          <span>
            {t(
              'Opening balance recorded. The first fill starts your equity curve.',
              'Saldo awal tercatat. Kurva ekuitas dimulai pada transaksi pertama.',
            )}
          </span>
        </div>
      ) : (
        <>
          <div className="sim-curve">
            <svg
              viewBox="0 0 800 130"
              preserveAspectRatio="none"
              role="img"
              aria-label={label + ' ' + amount(min, lang) + ' – ' + amount(max, lang)}
              onMouseLeave={() => setHover(null)}
              onMouseMove={(e) => {
                const box = e.currentTarget.getBoundingClientRect()
                const ratio = Math.max(
                  0,
                  Math.min(1, (((e.clientX - box.left) * 800) / box.width - 10) / 780),
                )
                setHover(Math.round(ratio * (values.length - 1)))
              }}
            >
              {[18, 67, 116].map((v) => (
                <line
                  key={v}
                  x1="0"
                  x2="800"
                  y1={v}
                  y2={v}
                  stroke="var(--line)"
                  vectorEffect="non-scaling-stroke"
                />
              ))}
              <polyline
                fill="none"
                stroke="var(--accent)"
                strokeWidth="1.6"
                strokeLinejoin="round"
                vectorEffect="non-scaling-stroke"
                points={values.map((v, i) => [x(i), y(v)].join(',')).join(' ')}
              />
              {hover != null && values[hover] != null && (
                <line
                  x1={x(hover)}
                  x2={x(hover)}
                  y1={0}
                  y2={130}
                  stroke="var(--muted)"
                  strokeDasharray="4 4"
                />
              )}
            </svg>
            <div className="sim-axis mono">
              <span>{amount(max, lang)}</span>
              {max !== min && <span>{amount(min, lang)}</span>}
            </div>
          </div>
        </>
      )}
      <small>
        {focus ? stamp(focus.time) : '—'}
        {history.length >= 2 && ' · ' + history.length + ' ' + t('samples, in order', 'sampel berurutan')}
      </small>
    </section>
  )
}

function Overview({
  account,
  history,
  positions,
  lang,
}: {
  account: PaperAccount
  history: EquityPoint[]
  positions: Position[]
  lang: Language
}) {
  const t = translate(lang)
  const q = account.quote
  const invested = account.equity !== null ? new D(account.equity).minus(account.cash) : null
  const cashPct =
    account.equity && new D(account.equity).gt(0)
      ? new D(account.cash).div(account.equity).times(100)
      : null
  return (
    <section className="sim-panel sim-summary">
      <div className="sim-balance">
        <div>
          <h2>{t('Total equity', 'Total ekuitas')}</h2>
          <div className="sim-total mono">
            {amount(account.equity, lang)} <span>{q}</span>
          </div>
          {account.profit !== null ? (
            <div className={'mono sim-profit ' + tone(account.profit)}>
              {amount(account.profit, lang, 'cash', true)} · {amount(account.returnPct, lang, 'pct', true)}
              <small>{t('since start', 'sejak awal')}</small>
            </div>
          ) : (
            <p className="sim-warning">
              {t('Waiting for fresh bids on all positions.', 'Menunggu bid terkini untuk semua posisi.')}
            </p>
          )}
        </div>
        <div className="sim-funds">
          {[
            [t('Starting balance', 'Saldo awal'), account.initial],
            [t('Available cash', 'Dana tersedia'), account.available],
            [t('Reserved cash', 'Dana cadangan'), account.reserved],
            [t('Trading fees', 'Biaya transaksi'), account.fees],
          ].map(([label, value]) => (
            <div key={label}>
              <small>{label}</small>
              <b className="mono" title={value + ' ' + q}>
                {amount(value, lang)}
              </b>
            </div>
          ))}
        </div>
      </div>
      <div className="sim-distribution">
        <Performance {...{ lang, history, account }} />
        <section className="sim-alloc">
          <div className="sim-bar">
            <h3>{t('Allocation', 'Alokasi')}</h3>
            <b className="muted">{q}</b>
          </div>
          <div className="sim-meter" aria-hidden="true">
            {cashPct && <span style={{ width: cashPct.toString() + '%' }} />}
          </div>
          <div className="sim-line">
            <span>
              {t('Cash', 'Dana')} {cashPct ? amount(cashPct, lang, 'pct') : ''}
            </span>
            <b>{amount(account.cash, lang)}</b>
          </div>
          <div className="sim-line">
            <span>
              {t('Assets', 'Aset')} ({positions.length})
            </span>
            <b>{amount(invested, lang)}</b>
          </div>
          <div className="sim-line">
            <span>{t('Realized P&L', 'Laba rugi terealisasi')}</span>
            <b className={tone(account.realized)}>{amount(account.realized, lang, 'cash', true)}</b>
          </div>
          <div className="sim-line">
            <span>{t('Unrealized P&L', 'Laba rugi berjalan')}</span>
            <b className={tone(account.unrealized)}>{amount(account.unrealized, lang, 'cash', true)}</b>
          </div>
        </section>
      </div>
    </section>
  )
}

function Workspace({
  portfolio,
  selection: s,
  lang,
  select,
  enabled,
  invalidate,
}: {
  portfolio: Portfolio
  selection: Selection
  lang: Language
  select: (s: Selection) => void
  enabled: boolean
  invalidate: () => Promise<unknown>
}) {
  const t = translate(lang)
  const [confirm, setConfirm] = useState(false)
  const { account, positions, history } = portfolio
  const reset = useMutation({
    mutationFn: () =>
      post('/api/paper/reset', { quote: account!.quote, accountId: account!.id, confirm: true }),
    onSuccess: async () => {
      setConfirm(false)
      await invalidate()
    },
  })
  if (!account) return <AccountSetup {...{ lang, invalidate }} />
  return (
    <>
      <section className="sim-grid">
        <div className="sim-main">
          <Overview {...{ lang, account, positions, history }} />
          <Holdings {...{ lang, portfolio, select, invalidate }} />
          <div className="sim-bar sim-foot">
            <small>
              {t('Virtual spot account', 'Akun spot virtual')} · {account.quote} ·{' '}
              {stamp(account.createdAt)}
            </small>
            <button className="btn" onClick={() => setConfirm(true)}>
              <RotateCcw size={13} />
              {t('Reset account', 'Atur ulang akun')}
            </button>
          </div>
        </div>
        <div className="sim-panel sim-trade">
          <Ticket
            key={keyOf(s) + '/' + s.interval}
            {...{ lang, account, enabled, invalidate, selection: s }}
            position={positions.find((p) => keyOf(p.selection) === keyOf(s))}
          />
        </div>
      </section>
      {confirm && (
        <Modal
          title={t('Reset virtual account', 'Atur ulang akun virtual') + ' · ' + account.quote}
          close={() => setConfirm(false)}
        >
          <div className="sim-receipt">
            <p>
              {t(
                'This deletes the selected account’s positions, orders and performance history. The other account stays unchanged.',
                'Semua posisi, order, dan riwayat kinerja akun terpilih akan dihapus. Akun lain tidak berubah.',
              )}
            </p>
            <div className="sim-line">
              <span>{t('New balance', 'Saldo baru')}</span>
              <b>
                {amount(account.initial, lang)} {account.quote}
              </b>
            </div>
            {reset.error && (
              <p className="sim-warning" role="alert">
                {localError(reset.error, t)}
              </p>
            )}
            <div className="row">
              <button className="btn" disabled={reset.isPending} onClick={() => setConfirm(false)}>
                {t('Cancel', 'Batal')}
              </button>
              <button className="btn sim-danger" disabled={reset.isPending} onClick={() => reset.mutate()}>
                {t('Reset', 'Atur ulang')} {account.quote}
              </button>
            </div>
          </div>
        </Modal>
      )}
    </>
  )
}

export default function Simulator({ selection: s, select, lang, instruments }: ViewProps) {
  const client = useQueryClient()
  const t = translate(lang)
  const visible = useStore((state) => state.visible)
  const quote = s.quote
  const key = ['paper', 'portfolio', quote]
  const query = useQuery({
    queryKey: key,
    queryFn: ({ signal }) => api<Portfolio>('/api/paper/portfolio?quote=' + quote, { signal }),
    retry: false,
    refetchInterval: visible ? 5000 : false,
  })
  const options = instruments.filter((i) => i.type === 'spot' && i.intervals.length)
  const active = options.find((i) => keyOf(i) === keyOf(s))
  const eligible = Boolean(active?.ticker && active.intervals.includes(s.interval))
  const choose = (i?: Instrument) => {
    if (i)
      select({
        base: i.base,
        provider: i.provider,
        quote: i.quote,
        type: 'spot',
        interval: i.intervals.includes(s.interval) ? s.interval : i.intervals[0],
      })
  }
  const switchAccount = (q: Quote) => {
    const markets = options.filter((i) => i.quote === q)
    const choices = [
      markets.find((i) => i.base === s.base && i.provider === s.provider),
      markets.find((i) => i.base === s.base && i.ticker),
      markets.find((i) => i.ticker),
      markets[0],
    ]
    choose(choices.find(Boolean))
  }
  return (
    <div className="sim-root">
      <div className="sim-top">
        <div className="sim-label">
          <h1>Simulator</h1>
          <span>SIMULATED</span>
        </div>
        <div className="sim-toolbar">
          <div role="group" aria-label={t('Virtual account', 'Akun virtual')} className="sim-toggle">
            {(['USD', 'USDT'] as const).map((q) => (
              <button
                key={q}
                aria-pressed={quote === q}
                disabled={!options.some((i) => i.quote === q)}
                onClick={() => switchAccount(q)}
              >
                {q}
              </button>
            ))}
          </div>
          <select
            value={active ? keyOf(s) : ''}
            aria-label={t('Spot market', 'Pasar spot')}
            onChange={(e) => choose(options.find((i) => keyOf(i) === e.target.value))}
          >
            {!active && <option value="">{t('Select a spot market', 'Pilih pasar spot')}</option>}
            {options.map((i) => (
              <option key={keyOf(i)} value={keyOf(i)}>
                {symbol(i)} · {showProvider(i.provider)}
                {i.ticker ? '' : t(' · History', ' · Riwayat')}
              </option>
            ))}
          </select>
        </div>
      </div>
      {query.isError ? (
        <Message retry={() => void query.refetch()}>
          {t('Unable to read the virtual account.', 'Akun virtual tidak dapat dibaca.')}
        </Message>
      ) : query.data ? (
        <Workspace
          key={query.data.account?.id ?? quote}
          {...{ portfolio: query.data, selection: s, select, lang, enabled: eligible }}
          invalidate={() => client.invalidateQueries({ queryKey: key })}
        />
      ) : (
        <Message />
      )}
    </div>
  )
}
