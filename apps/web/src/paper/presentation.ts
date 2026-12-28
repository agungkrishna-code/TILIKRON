import { Decimal } from 'decimal.js'
import type { Instrument, Selection, ViewProps, MarketInstrument } from '@shared'
import { useStore } from '../state'
export type Language = ViewProps['lang']
export type T = (en: string, id: string) => string
export const translate =
  (lang: Language): T =>
  (en, id) =>
    lang === 'id' ? id : en
export const D = Decimal.clone({ precision: 96, rounding: Decimal.ROUND_HALF_EVEN })
export const symbol = (s: Selection | Instrument) => s.base + '/' + s.quote
export const keyOf = (s: MarketInstrument) => [s.provider, s.base, s.quote, s.type].join('/')
export const showProvider = (provider: string) =>
  (
    ({
      okx: 'OKX',
      kucoin: 'KuCoin',
      coinbase: 'Coinbase',
      binance: 'Binance',
      gate: 'Gate',
      kraken: 'Kraken',
      bitstamp: 'Bitstamp',
    }) as Record<string, string>
  )[provider] ?? provider
export type Amount = string | number | null | undefined | Decimal
export function parseAmount(raw: string) {
  const normalized = raw.trim().replace(',', '.')
  if (!/^(?:0|[1-9]\d{0,12})(?:\.\d{1,18})?$/.test(normalized)) return null
  const n = new D(normalized)
  return n.gt(0) && n.lte(1e12) ? n : null
}
export function amount(
  value: Amount,
  lang: Language,
  style: 'cash' | 'unit' | 'pct' | 'price' = 'cash',
  signed = false,
) {
  if (value == null || !Number.isFinite(Number(value))) return '—'
  const n = new D(value)
  const num = n.toNumber()
  const decimals =
    style === 'pct' ? 2 : style === 'unit' ? 8 : style === 'price' ? Math.min(8, Math.max(n.dp(), 2)) : 2
  if (n.abs().lt(1e-8) && !n.isZero())
    return (signed && num > 0 ? '+' : '') + n.toSignificantDigits(5).toExponential()
  const digits = Math.min(12, Math.max(decimals, n.isZero() ? 0 : Math.min(n.dp(), -n.e + 3)))
  return (
    n.toNumber().toLocaleString(useStore.getState().locale ?? (lang === 'id' ? 'id-ID' : 'en-US'), {
      minimumFractionDigits: style === 'unit' ? 0 : 2,
      maximumFractionDigits: digits,
      signDisplay: signed ? 'exceptZero' : 'auto',
    }) + (style === 'pct' ? '%' : '')
  )
}
export const tone = (value: Amount) =>
  value == null || new D(value).isZero() ? '' : new D(value).lt(0) ? 'down' : 'up'
export function localError(error: unknown, t: T) {
  const msg = error instanceof Error ? error.message : ''
  if (/cash/.test(msg))
    return t(
      'Available cash does not cover the order and fee.',
      'Dana tersedia tidak cukup untuk order dan biaya.',
    )
  if (/units/.test(msg))
    return t('Too few available units on this exchange.', 'Jumlah aset yang tersedia di bursa ini kurang.')
  if (/fresh|unavailable/.test(msg))
    return t('Wait for fresh prices on this exchange.', 'Tunggu harga terkini dari bursa ini.')
  if (/already filled/.test(msg)) return t('This order has already filled.', 'Order ini sudah tereksekusi.')
  if (/already exists/.test(msg)) return t('This account already exists.', 'Akun ini sudah ada.')
  if (/reset/.test(msg))
    return t(
      'The account was reset. Review your order.',
      'Akun telah diatur ulang. Tinjau kembali order Anda.',
    )
  if (/Cancel an open/.test(msg))
    return t(
      'Cancel an open order to make room for another limit.',
      'Batalkan order yang masih terbuka sebelum memasang limit lain.',
    )
  return t(
    'Request failed. Refresh the account before retrying.',
    'Permintaan gagal. Muat ulang akun sebelum mencoba lagi.',
  )
}
