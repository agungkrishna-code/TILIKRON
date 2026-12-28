import { useEffect, useRef, useState } from 'react'
import { useMutation, useQuery } from '@tanstack/react-query'
import { CircleHelp, RotateCw, SlidersHorizontal } from 'lucide-react'
import { marketUrl, type Feed, type MarketTicker, type Selection } from '@shared'
import type {
  Kind,
  OrderInput,
  OrderResult,
  PaperAccount,
  Position,
  Side,
} from '../../../api/src/paper/types'
import { api, post } from '../api'
import { stamp } from '../state'
import {
  amount,
  D,
  keyOf,
  localError,
  parseAmount,
  showProvider,
  symbol,
  translate,
  type Language,
} from './presentation'

type TicketProps = {
  lang: Language
  selection: Selection
  enabled: boolean
  account: PaperAccount
  position?: Position
  invalidate: () => Promise<unknown>
}

export default function Ticket({
  lang,
  selection: s,
  enabled,
  account,
  position,
  invalidate,
}: TicketProps) {
  const t = translate(lang)
  const [side, setSide] = useState<Side>('buy')
  const [kind, setKind] = useState<Kind>('market')
  const [quantity, setQuantity] = useState('')
  const [limit, setLimit] = useState('')
  const [fee, setFee] = useState('10')
  const [slip, setSlip] = useState('5')
  const [clock, setClock] = useState(() => Math.floor(Date.now() / 1000))
  const attempt = useRef<{ key: string; id: string } | null>(null)
  useEffect(() => {
    const timer = setInterval(() => setClock(Math.floor(Date.now() / 1000)), 1000)
    return () => clearInterval(timer)
  }, [])
  const ticker = useQuery({
    queryKey: ['paper', 'quote', keyOf(s), s.interval],
    queryFn: () => api<Feed<MarketTicker>>(marketUrl(s)),
    enabled,
    refetchInterval: 5000,
    retry: false,
  })
  const place = useMutation({
    mutationFn: (order: OrderInput) => post<OrderResult>('/api/paper/orders', order),
    retry: false,
    onSuccess: async () => {
      attempt.current = null
      setQuantity('')
      await invalidate()
    },
    onError: () => {
      void invalidate()
    },
  })
  const source = ticker.data?.meta
  const { bid, ask } = ticker.data?.data ?? {}
  const matches = source && keyOf(source) === keyOf(s)
  const valid =
    enabled &&
    matches &&
    !ticker.isError &&
    source.status === 'LIVE' &&
    [source.observedAt, source.retrievedAt].every((v) => v >= clock - 15 && v <= clock + 2) &&
    ask != null &&
    bid != null &&
    Number.isFinite(ask) &&
    ask >= bid &&
    bid > 0
  const qty = parseAmount(quantity)
  const desired = kind === 'limit' ? parseAmount(limit) : null
  const buy = side === 'buy'
  const rateOK = [fee, slip].every((n) => /^\d{1,3}$/.test(n) && Number(n) <= 200)
  const feeRate = rateOK ? new D(fee).div(10000) : null
  const ref = valid ? new D((buy ? ask : bid)!) : null
  const price = ref && feeRate ? ref.times(new D(1).plus(new D(slip).div(10000).times(buy ? 1 : -1))) : null
  const waiting = Boolean(price && desired && (buy ? price.gt(desired) : price.lt(desired)))
  const estimate = waiting ? desired : price
  const gross = qty && estimate ? qty.times(estimate) : null
  const commission = gross && feeRate ? gross.times(feeRate) : null
  const net = gross && commission ? (buy ? gross.plus(commission) : gross.minus(commission)) : null
  const available = new D(buy ? account.available : (position?.available ?? '0'))
  const insufficient = Boolean(qty && net && (buy ? net : qty).gt(available))
  const ready = Boolean(
    valid && rateOK && qty && (kind === 'market' || desired) && !insufficient && !place.isPending,
  )
  const sideName = buy ? t('Buy', 'Beli') : t('Sell', 'Jual')
  const unit = buy ? s.quote : s.base

  function preset(pct: number) {
    const rate = kind === 'limit' ? desired : price
    if (!rate || !feeRate) return
    const budget = available.times(pct).div(100)
    const units = (buy ? budget.div(rate.times(feeRate.plus(1))) : budget).toDecimalPlaces(18, D.ROUND_DOWN)
    setQuantity(units.toFixed())
    place.reset()
  }

  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!ready || s.type !== 'spot' || !qty) return
    const input = {
      accountId: account.id,
      selection: { ...s, type: 'spot' as const },
      kind,
      side,
      quantity: qty.toFixed(),
      limitPrice: desired?.toFixed(),
      feeBps: Number(fee),
      slippageBps: Number(slip),
    }
    const key = JSON.stringify(input)
    if (attempt.current?.key !== key) attempt.current = { key, id: crypto.randomUUID() }
    place.mutate({ ...input, clientId: attempt.current.id })
  }

  return (
    <form className="sim-ticket" onSubmit={submit} aria-busy={place.isPending}>
      <div className="sim-bar">
        <h2>{t('Order ticket', 'Formulir order')}</h2>
        <span className="sim-venue">
          {showProvider(s.provider)} · {symbol(s)}
        </span>
      </div>
      <div className="sim-prices">
        <div>
          <small>Bid</small>
          <b className="mono up">{amount(valid ? bid : null, lang, 'price')}</b>
        </div>
        <div>
          <small>Ask</small>
          <b className="mono down">{amount(valid ? ask : null, lang, 'price')}</b>
        </div>
        <button
          type="button"
          className="sim-icon"
          onClick={() => void ticker.refetch()}
          disabled={!enabled || ticker.isFetching}
          aria-label={t('Refresh prices', 'Perbarui harga')}
        >
          <RotateCw size={14} />
        </button>
      </div>
      {valid && source ? (
        <p className="sim-time">
          {t('Observed', 'Pengamatan')} · {stamp(source.observedAt)}
        </p>
      ) : (
        <p role="status" className="sim-warning">
          {!enabled
            ? t('Choose a supported spot market.', 'Pilih pasar spot yang didukung.')
            : ticker.isPending
              ? t('Checking bid and ask…', 'Memeriksa bid dan ask…')
              : t(
                  'Orders paused. A fresh bid and ask are required from this exchange.',
                  'Order dijeda. Bursa ini harus menyediakan bid dan ask terkini.',
                )}
        </p>
      )}
      <fieldset disabled={place.isPending} onChange={() => place.reset()}>
        <div className="sim-toggle sim-sides">
          {(['buy', 'sell'] as const).map((value) => (
            <button
              type="button"
              key={value}
              aria-pressed={value === side}
              onClick={() => {
                setSide(value)
                place.reset()
              }}
            >
              {value === 'buy' ? t('Buy', 'Beli') : t('Sell', 'Jual')}
            </button>
          ))}
        </div>
        <div className="sim-order-kinds">
          {(['market', 'limit'] as const).map((value) => (
            <button
              key={value}
              type="button"
              aria-pressed={kind === value}
              onClick={() => {
                setKind(value)
                place.reset()
              }}
            >
              {value === 'market' ? t('Market', 'Pasar') : 'Limit'}
            </button>
          ))}
        </div>
        <div className="sim-line">
          <span>{t('Available', 'Tersedia')}</span>
          <b className="mono">
            {amount(available, lang, buy ? 'cash' : 'unit')} {unit}
          </b>
        </div>
        {kind === 'limit' && (
          <label>
            {t('Limit price', 'Harga limit')}
            <span className="sim-input">
              <input
                inputMode="decimal"
                required
                placeholder="0.00"
                maxLength={34}
                value={limit}
                onChange={(e) => setLimit(e.target.value)}
                aria-invalid={Boolean(limit && !desired)}
              />
              <span>{s.quote}</span>
            </span>
          </label>
        )}
        <label>
          {t('Quantity', 'Jumlah')}
          <span className="sim-input">
            <input
              inputMode="decimal"
              required
              placeholder="0.00"
              maxLength={34}
              value={quantity}
              onChange={(e) => setQuantity(e.target.value)}
              aria-invalid={Boolean(quantity && !qty) || insufficient}
            />
            <span>{s.base}</span>
          </span>
        </label>
        <div className="sim-presets">
          {[25, 50, 75, 100].map((pct) => (
            <button
              key={pct}
              type="button"
              className="btn"
              disabled={!price || available.isZero() || (kind === 'limit' && !desired)}
              onClick={() => preset(pct)}
            >
              {pct}%
            </button>
          ))}
        </div>
        {((quantity && !qty) || (kind === 'limit' && limit && !desired)) && (
          <p className="sim-warning">
            {t(
              'Enter a positive decimal with up to 18 decimal places.',
              'Masukkan angka positif dengan maksimal 18 digit desimal.',
            )}
          </p>
        )}
        <details className="sim-explain">
          <summary>
            <SlidersHorizontal size={13} />
            {t('Fees and slippage', 'Biaya dan slippage')}
            <span className="mono">
              {Number(fee) / 100}% · {Number(slip) / 100}%
            </span>
          </summary>
          <div className="sim-costs">
            <label>
              {t('Fee (bps)', 'Biaya (bps)')}
              <input
                type="number"
                min={0}
                max={200}
                required
                value={fee}
                onChange={(e) => setFee(e.target.value)}
              />
            </label>
            <label>
              Slippage (bps)
              <input
                type="number"
                min={0}
                max={200}
                required
                value={slip}
                onChange={(e) => setSlip(e.target.value)}
              />
            </label>
          </div>
          <p>
            {t(
              'Use 0–200 basis points per fill. 1 bp is 0.01%.',
              'Gunakan 0–200 basis poin per transaksi. 1 bp setara 0,01%.',
            )}
          </p>
        </details>
        <div className="sim-preview">
          <div className="sim-line">
            <span>{waiting ? t('Limit', 'Limit') : t('Estimated fill', 'Perkiraan harga')}</span>
            <b>
              {amount(estimate, lang, 'price')} {s.quote}
            </b>
          </div>
          <div className="sim-line">
            <span>{t('Fee', 'Biaya')}</span>
            <b>
              {amount(commission, lang)} {s.quote}
            </b>
          </div>
          <div className="sim-line">
            <span>
              {waiting && buy
                ? t('To reserve', 'Dicadangkan')
                : buy
                  ? t('Estimated debit', 'Perkiraan debit')
                  : t('Estimated proceeds', 'Perkiraan hasil')}
            </span>
            <b>
              {amount(net, lang)} {s.quote}
            </b>
          </div>
        </div>
        {insufficient && (
          <p className="sim-warning" role="alert">
            {buy
              ? t('Insufficient cash including fees.', 'Dana tidak cukup setelah biaya.')
              : t('Insufficient units on this exchange.', 'Aset di bursa ini tidak cukup.')}
          </p>
        )}
        <button type="submit" className="btn primary sim-submit" disabled={!ready}>
          {place.isPending
            ? t('Submitting…', 'Memproses…')
            : sideName + ' ' + s.base + ' · ' + t('Simulated', 'Simulasi')}
        </button>
        {place.error && (
          <p className="sim-warning" role="alert">
            {localError(place.error, t)}
          </p>
        )}
        {place.data && (
          <p className="sim-confirmation" role="status">
            {place.data.fill
              ? t('Filled at ', 'Tereksekusi pada ') +
                amount(place.data.fill.price, lang, 'price') +
                ' ' +
                s.quote
              : t('Limit accepted. Funds reserved.', 'Order limit diterima. Dana dicadangkan.')}
          </p>
        )}
      </fieldset>
      <details className="sim-explain sim-disclosure">
        <summary>
          <CircleHelp size={13} />
          {t('How fills work', 'Cara simulasi bekerja')}
        </summary>
        <p>
          {t(
            'A buy uses the ask and a sale uses the bid, adjusted for slippage. Quotes older than 15 seconds cannot fill an order. The full quantity is assumed available at the quoted price. Queue position and depth are not modelled.',
            'Beli memakai ask dan jual memakai bid, disesuaikan dengan slippage. Harga yang lebih lama dari 15 detik tidak boleh digunakan. Simulasi menganggap seluruh jumlah tersedia. Antrean dan kedalaman pasar tidak dihitung.',
          )}
        </p>
        <p>
          {t(
            'Limit orders reserve cash or units. Fees are separate. After a restart, the original exchange must provide a fresh price within your limit. Missed prices are ignored.',
            'Order limit mencadangkan uang atau aset. Biaya dihitung terpisah. Setelah aplikasi dibuka lagi, simulasi menunggu harga baru dari bursa asal yang memenuhi limit. Harga selama jeda diabaikan.',
          )}
        </p>
      </details>
    </form>
  )
}
