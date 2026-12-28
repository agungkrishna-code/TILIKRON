import { useState } from 'react'
import { useMutation, useQuery } from '@tanstack/react-query'
import { ArrowDownToLine, ChevronLeft, ChevronRight, ExternalLink } from 'lucide-react'
import type { Selection } from '@shared'
import type { PaperFill, PaperOrder, Portfolio } from '../../../api/src/paper/types'
import { api, download, post } from '../api'
import { stamp } from '../state'
import { Coin, Modal } from '../ui'
import {
  amount,
  keyOf,
  localError,
  showProvider,
  symbol,
  tone,
  translate,
  type Language,
  type T,
} from './presentation'

const sideLabel = (t: T, s: string) => (s === 'buy' ? t('Buy', 'Beli') : t('Sell', 'Jual'))
const kindLabel = (t: T, k: string) => (k === 'market' ? t('Market', 'Pasar') : 'Limit')

function exportCsv(fills: PaperFill[]) {
  const header = [
    'order_id',
    'time_utc',
    'exchange',
    'base',
    'quote',
    'side',
    'kind',
    'quantity',
    'price',
    'fee',
    'slippage',
    'cash_delta',
    'realized_pnl',
    'observed_utc',
    'source',
  ]
  const rows = fills.map((f) => [
    f.orderId,
    new Date(f.time * 1000).toISOString(),
    f.selection.provider,
    f.selection.base,
    f.selection.quote,
    f.side,
    f.kind,
    f.quantity,
    f.price,
    f.fee,
    f.slippage,
    f.cashDelta,
    f.realized,
    new Date(f.source.observedAt * 1000).toISOString(),
    f.source.url,
  ])
  const csv = [header, ...rows]
    .map((row) => row.map((value) => '"' + value.replaceAll('"', '""') + '"').join(','))
    .join('\r\n')
  download('tilikron-simulated-' + fills[0].selection.quote + '-' + fills[0].time + '.csv', csv, 'text/csv')
}

function History({ lang, portfolio }: { lang: Language; portfolio: Portfolio }) {
  const [page, setPage] = useState(0)
  const [selected, select] = useState<PaperFill>()
  const { quote, fillCount } = portfolio
  const t = translate(lang)
  const more = useQuery({
    queryKey: ['paper', 'history', portfolio.account!.id, fillCount, page],
    queryFn: () => api<PaperFill[]>('/api/paper/history?quote=' + quote + '&limit=50&offset=' + page * 50),
    enabled: page > 0,
    retry: false,
  })
  const fills = page === 0 ? portfolio.fills : more.data
  if (!fillCount)
    return (
      <p className="sim-empty">
        {t(
          'Executed orders and their costs will appear here.',
          'Order yang tereksekusi beserta biayanya akan muncul di sini.',
        )}
      </p>
    )
  return (
    <>
      <div className="sim-bar sim-pagination">
        <span>
          {t('Fills', 'Transaksi')} {page * 50 + 1}–{Math.min(page * 50 + 50, fillCount)} / {fillCount}
        </span>
        <div className="row">
          {fillCount > 50 && (
            <>
              <button
                className="sim-icon"
                disabled={!page}
                onClick={() => setPage(page - 1)}
                aria-label={t('Previous', 'Sebelumnya')}
              >
                <ChevronLeft size={15} />
              </button>
              <button
                className="sim-icon"
                disabled={(page + 1) * 50 >= fillCount}
                onClick={() => setPage(page + 1)}
                aria-label={t('Next', 'Berikutnya')}
              >
                <ChevronRight size={15} />
              </button>
            </>
          )}
          <button
            className="btn"
            disabled={!fills?.length}
            onClick={() => fills?.length && exportCsv(fills)}
          >
            <ArrowDownToLine size={13} />
            {fillCount > 50 ? t('Export page', 'Ekspor halaman') : 'CSV'}
          </button>
        </div>
      </div>
      {more.isError && page > 0 ? (
        <p className="sim-empty" role="alert">
          {localError(more.error, t)}
        </p>
      ) : !fills ? (
        <p className="sim-empty">{t('Loading history…', 'Memuat riwayat…')}</p>
      ) : (
        <div
          className="sim-scroll"
          tabIndex={0}
          role="region"
          aria-label={t('Trading history', 'Riwayat transaksi')}
        >
          <table>
            <thead>
              <tr>
                <th>{t('Market', 'Pasar')}</th>
                <th>{t('Side', 'Arah')}</th>
                <th>{t('Quantity', 'Jumlah')}</th>
                <th>{t('Fill price', 'Harga')}</th>
                <th>{t('Fee', 'Biaya')}</th>
                <th>{t('Realized', 'Terealisasi')}</th>
                <th>{t('Details', 'Rincian')}</th>
              </tr>
            </thead>
            <tbody>
              {fills.map((f) => (
                <tr key={f.orderId}>
                  <td>
                    {symbol(f.selection)}
                    <small>{showProvider(f.selection.provider)}</small>
                  </td>
                  <td data-label={t('Side', 'Arah')}>
                    <span>
                      {sideLabel(t, f.side)}
                      <small>{kindLabel(t, f.kind)}</small>
                    </span>
                  </td>
                  <td data-label={t('Quantity', 'Jumlah')}>{amount(f.quantity, lang, 'unit')}</td>
                  <td data-label={t('Fill price', 'Harga')}>{amount(f.price, lang, 'price')}</td>
                  <td data-label={t('Fee', 'Biaya')}>{amount(f.fee, lang)}</td>
                  <td data-label={t('Realized', 'Terealisasi')} className={tone(f.realized)}>
                    {f.side === 'buy' ? '—' : amount(f.realized, lang, 'cash', true)}
                  </td>
                  <td>
                    <button className="btn" onClick={() => select(f)}>
                      {t('View', 'Lihat')}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {selected && (
        <Modal title={'SIMULATED · ' + symbol(selected.selection)} close={() => select(undefined)}>
          <div className="sim-receipt">
            {[
              [t('Executed', 'Waktu transaksi'), stamp(selected.time)],
              [
                t('Source', 'Sumber'),
                showProvider(selected.selection.provider) + ' · ' + stamp(selected.source.observedAt),
              ],
              [t('Order', 'Order'), sideLabel(t, selected.side) + ' · ' + kindLabel(t, selected.kind)],
              [t('Quantity', 'Jumlah'), selected.quantity + ' ' + selected.selection.base],
              ...(selected.limitPrice
                ? [[t('Limit price', 'Harga limit'), selected.limitPrice + ' ' + quote]]
                : []),
              ['Bid / Ask', selected.bid + ' / ' + selected.ask + ' ' + quote],
              [t('Fill price', 'Harga transaksi'), selected.price + ' ' + quote],
              [t('Gross value', 'Nilai kotor'), selected.gross + ' ' + quote],
              ['Slippage (' + selected.slippageBps + ' bps)', selected.slippage + ' ' + quote],
              [t('Fee', 'Biaya') + ' (' + selected.feeBps + ' bps)', selected.fee + ' ' + quote],
              [t('Cash change', 'Perubahan saldo'), selected.cashDelta + ' ' + quote],
              [t('Realized P&L', 'Laba rugi terealisasi'), selected.realized + ' ' + quote],
              [t('Reference', 'Referensi'), selected.orderId],
            ].map(([label, value]) => (
              <div className="sim-line" key={label}>
                <span>{label}</span>
                <b>{value}</b>
              </div>
            ))}
            {/^https:\/\//.test(selected.source.url) && (
              <a href={selected.source.url} target="_blank" rel="noreferrer">
                {t('Data source', 'Sumber data')} <ExternalLink size={13} />
              </a>
            )}
          </div>
        </Modal>
      )}
    </>
  )
}

function Orders({
  lang,
  orders,
  invalidate,
}: {
  lang: Language
  orders: PaperOrder[]
  invalidate: () => Promise<unknown>
}) {
  const t = translate(lang)
  const cancel = useMutation({
    mutationFn: (id: string) => post('/api/paper/orders/' + id + '/cancel', {}),
    onSettled: async () => {
      await invalidate()
    },
  })
  return (
    <>
      {cancel.error && (
        <p className="sim-warning" role="alert">
          {localError(cancel.error, t)}
        </p>
      )}
      {!orders.length ? (
        <p className="sim-empty">
          {t(
            'No pending limit orders. Reserved cash and units remain in this account.',
            'Tidak ada order limit tertunda. Dana dan aset yang dicadangkan tetap ada di akun ini.',
          )}
        </p>
      ) : (
        <div
          className="sim-scroll"
          tabIndex={0}
          role="region"
          aria-label={t('Pending limits', 'Limit tertunda')}
        >
          <table>
            <thead>
              <tr>
                <th>{t('Market', 'Pasar')}</th>
                <th>{t('Side', 'Arah')}</th>
                <th>{t('Quantity', 'Jumlah')}</th>
                <th>{t('Limit', 'Limit')}</th>
                <th>{t('Reserved', 'Cadangan')}</th>
                <th>{t('Action', 'Tindakan')}</th>
              </tr>
            </thead>
            <tbody>
              {orders.map((o) => (
                <tr key={o.id}>
                  <td>
                    {symbol(o.selection)}
                    <small>{showProvider(o.selection.provider)}</small>
                  </td>
                  <td data-label={t('Side', 'Arah')} title={stamp(o.createdAt)}>
                    {sideLabel(t, o.side)}
                  </td>
                  <td data-label={t('Quantity', 'Jumlah')}>{amount(o.quantity, lang, 'unit')}</td>
                  <td data-label={t('Limit price', 'Harga limit')}>
                    {amount(o.limitPrice, lang, 'price')}
                  </td>
                  <td data-label={t('Reserved', 'Cadangan')}>
                    {amount(o.reserved, lang, o.side === 'buy' ? 'cash' : 'unit')}{' '}
                    {o.side === 'buy' ? o.selection.quote : o.selection.base}
                  </td>
                  <td>
                    <button className="btn" disabled={cancel.isPending} onClick={() => cancel.mutate(o.id)}>
                      {t('Cancel', 'Batalkan')}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="sim-caption">
            {t(
              'Only the original exchange can trigger a fill. Orders remain pending during outages.',
              'Hanya harga bursa asal yang dapat memicu transaksi. Order tetap menunggu saat koneksi terputus.',
            )}
          </p>
        </div>
      )}
    </>
  )
}

type Props = {
  lang: Language
  portfolio: Portfolio
  select: (s: Selection) => void
  invalidate: () => Promise<unknown>
}

export default function Holdings({ lang, portfolio, select, invalidate }: Props) {
  const [tab, setTab] = useState<'positions' | 'orders' | 'history'>('positions')
  const t = translate(lang)
  const { positions, orders, fillCount } = portfolio
  const options = [
    ['positions', t('Positions', 'Posisi'), positions.length],
    ['orders', t('Open orders', 'Order terbuka'), orders.length],
    ['history', t('Trade history', 'Riwayat transaksi'), fillCount],
  ] as const
  return (
    <section className="sim-panel sim-holdings">
      <div className="sim-ledger-tabs">
        {options.map(([value, label, n]) => (
          <button key={value} aria-pressed={tab === value} onClick={() => setTab(value)}>
            {label}
            <span className="mono">{n}</span>
          </button>
        ))}
      </div>
      {tab === 'orders' && <Orders lang={lang} orders={orders} invalidate={invalidate} />}
      {tab === 'history' && <History portfolio={portfolio} lang={lang} />}
      {tab === 'positions' &&
        (!positions.length ? (
          <p className="sim-empty">
            {t(
              'No open positions. A simulated buy adds an asset to this account.',
              'Belum ada posisi. Simulasi beli menambahkan aset ke akun ini.',
            )}
          </p>
        ) : (
          <div
            className="sim-scroll"
            tabIndex={0}
            role="region"
            aria-label={t('Open positions', 'Posisi terbuka')}
          >
            <table>
              <thead>
                <tr>
                  <th>{t('Market', 'Pasar')}</th>
                  <th>{t('Available', 'Tersedia')}</th>
                  <th>{t('Reserved', 'Cadangan')}</th>
                  <th>{t('Avg. cost', 'Biaya rata-rata')}</th>
                  <th>{t('Bid', 'Bid')}</th>
                  <th>{t('Value', 'Nilai')}</th>
                  <th>{t('Unrealized', 'Belum terealisasi')}</th>
                </tr>
              </thead>
              <tbody>
                {positions.map((p) => (
                  <tr key={keyOf(p.selection)}>
                    <td>
                      <button className="sim-jump" onClick={() => select(p.selection)}>
                        <Coin base={p.selection.base} />
                        <span>
                          {symbol(p.selection)}
                          <small>{showProvider(p.selection.provider)}</small>
                        </span>
                      </button>
                    </td>
                    <td data-label={t('Available', 'Tersedia')}>{amount(p.available, lang, 'unit')}</td>
                    <td data-label={t('Reserved', 'Cadangan')}>{amount(p.reserved, lang, 'unit')}</td>
                    <td data-label={t('Average cost', 'Biaya rata-rata')} title={p.averageCost}>
                      {amount(p.averageCost, lang, 'price')}
                    </td>
                    <td data-label="Bid" title={stamp(p.source?.observedAt)}>
                      {amount(p.mark, lang, 'price')}
                    </td>
                    <td data-label={t('Value', 'Nilai')}>{amount(p.value, lang)}</td>
                    <td data-label={t('Unrealized', 'Belum terealisasi')} className={tone(p.unrealized)}>
                      {amount(p.unrealized, lang, 'cash', true)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="sim-caption">
              {t(
                'Average cost includes buy fees. Positions use the latest valid bid before estimated selling costs.',
                'Biaya rata-rata mencakup biaya pembelian. Nilai posisi memakai bid terkini sebelum perkiraan biaya jual.',
              )}
            </p>
          </div>
        ))}
    </section>
  )
}
