import { create } from 'zustand'
import { z } from 'zod'
import type { Selection, Interval } from '@shared'
import { selection, archive, symbols, compact, same } from '@shared/common'
import { periods, type Indicator } from '@shared/indicators'
import { api, post } from './api'
const color = z.string().regex(/^#[0-9a-f]{6}$/i)
const zone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'
const schema = z.object({
  marketVersion: z.literal(2),
  lang: z.enum(['en', 'id']),
  locale: z.enum(['en-US', 'id-ID', 'de-DE']),
  zone: z.string().refine((x) => {
    try {
      new Intl.DateTimeFormat('en', { timeZone: x })
      return true
    } catch {
      return false
    }
  }),
  iso: z.boolean(),
  selection: selection.refine((x) => x.type === 'spot'),
  home: selection.refine((x) => x.type === 'spot'),
  lists: z.record(z.string().max(32), z.array(z.enum(symbols)).max(20)),
  list: z.string(),
  favorites: z.array(z.string()),
  catalogStars: z.array(z.string()),
  auto: z.boolean(),
  refresh: z.number().int().min(5).max(300),
  comfortable: z.boolean(),
  left: z.boolean(),
  right: z.boolean(),
  bottom: z.boolean(),
  chart: z.enum(['Candles', 'Line', 'Area']),
  grid: z.boolean(),
  volume: z.boolean(),
  markers: z.boolean(),
  rise: color,
  fall: color,
  indicators: z
    .array(
      z.object({
        key: z.enum(Object.keys(periods) as Indicator[]),
        n: z.number().int().min(2).max(500),
        color,
        width: z.union([z.literal(1), z.literal(2), z.literal(3)]),
      }),
    )
    .max(10),
})
export type Prefs = z.infer<typeof schema>
const defaultMarket: Selection = {
  base: 'BTC',
  quote: 'USDT',
  type: 'spot',
  provider: 'binance',
  interval: '1D',
}
export const defaults: Prefs = {
  marketVersion: 2,
  lang: 'en',
  locale: 'en-US',
  iso: false,
  zone,
  selection: defaultMarket,
  home: defaultMarket,
  lists: {
    Markets: [
      'BTC',
      'ETH',
      'SOL',
      'XRP',
      'BNB',
      'DOGE',
      'ADA',
      'AVAX',
      'LINK',
      'LTC',
      'SUI',
      'BCH',
      'UNI',
      'NEAR',
    ],
  },
  list: 'Markets',
  favorites: ['BTC', 'ETH'],
  catalogStars: [],
  auto: true,
  refresh: 20,
  comfortable: false,
  left: true,
  right: true,
  bottom: false,
  chart: 'Candles',
  grid: true,
  volume: true,
  markers: true,
  rise: '#2bc49a',
  fall: '#ef6a75',
  indicators: [],
}
type Ui = {
  returnToBinance: boolean
  modal: string
  tab: string
  floor: string
  full: boolean
  toast: string
  ready: boolean
  visible: boolean
  online: boolean
  research: string
}
type Store = Ui & Prefs
export const useStore = create<Store>(() => ({
  ...defaults,
  returnToBinance: false,
  modal: '',
  tab: 'Overview',
  floor: 'Market statistics',
  full: false,
  toast: '',
  ready: false,
  visible: true,
  online: navigator.onLine,
  research: 'Markets',
}))
export const ui = (p: Partial<Ui>) => useStore.setState(p)
let snack: ReturnType<typeof setTimeout>
export function notify(toast: string) {
  ui({ toast })
  clearTimeout(snack)
  snack = setTimeout(() => ui({ toast: '' }), 4200)
}
let save = Promise.resolve()
export function set(p: Partial<Prefs>) {
  useStore.setState(p.auto === false ? { ...p, returnToBinance: false } : p)
  persist()
}
function persist() {
  const body = schema.parse(useStore.getState())
  localStorage.setItem('tilikron.workspace', JSON.stringify(body))
  save = save
    .then(() => post<void>('/api/preferences', body))
    .catch(() => notify(body.lang === 'id' ? 'Disimpan di peramban saja' : 'Saved in this browser only'))
}
export async function hydrate(resumeBinance = false) {
  let value
  try {
    value = JSON.parse(localStorage.getItem('tilikron.workspace') || 'null')
  } catch {
    value = null
  }
  if (!value)
    try {
      value = await api('/api/preferences', { signal: AbortSignal.timeout(2000) })
    } catch {
      value = {}
    }
  const result = schema.safeParse({ ...defaults, ...value })
  const p = result.success ? result.data : defaults
  const shared = schema.shape.selection.safeParse(Object.fromEntries(new URLSearchParams(location.search)))
  // The previous client persisted its defaults even when only a panel was changed.
  // Migrate once so subsequent changes to the home market or manual mode stick.
  const migrate =
    result.success &&
    value?.marketVersion == null &&
    !!(value?.home || value?.selection || value?.auto === false)
  const oldHome = migrate && same(p.home, archive('BTC'))
  const home = oldHome ? defaults.home : p.home
  const previous =
    oldHome && p.selection.provider === 'coinbase' && p.selection.base === 'BTC'
      ? { ...home, interval: p.selection.interval }
      : p.selection
  const reload =
    (performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined)?.type ===
    'reload'
  const oldTab =
    reload &&
    location.pathname === '/' &&
    previous !== p.selection &&
    shared.success &&
    same(shared.data, p.selection)
  const selected = shared.success && !oldTab ? shared.data : location.pathname === '/' ? home : previous
  const auto = migrate ? true : p.auto
  const returnToBinance =
    auto && resumeBinance && shared.success && selected.provider !== 'binance' && selected.quote === 'USDT'
  useStore.setState({ ...p, home, selection: selected, auto, returnToBinance, ready: true })
  if (migrate) persist()
}
export function select(next: Selection) {
  useStore.setState({ selection: compact(next), returnToBinance: false, modal: '', full: false })
  persist()
}
export function switchExchange(next: Selection) {
  // Keep the original target across multiple automatic hops. Explicit market
  // choices clear it, while a timeframe change keeps the same market.
  useStore.setState((state) => ({
    selection: compact(next),
    returnToBinance:
      next.provider !== 'binance' && (state.returnToBinance || state.selection.provider === 'binance'),
  }))
  persist()
}
export function changeInterval(interval: Interval) {
  set({ selection: { ...useStore.getState().selection, interval } })
}
export function switchIndicator(key: Indicator) {
  const arr = useStore.getState().indicators
  set({
    indicators: arr.some((x) => x.key === key)
      ? arr.filter((x) => x.key !== key)
      : [
          ...arr,
          {
            key,
            n: periods[key],
            color: ['#8ab7ff', '#f1ba74', '#ce9bf6', '#70d7df'][arr.length % 4],
            width: 2,
          },
        ],
  })
}
export function useL() {
  const lang = useStore((s) => s.lang)
  return (en: string, id: string) => (lang === 'id' ? id : en)
}
export function num(x?: number | null, dec?: number, compact = false) {
  if (x == null || !Number.isFinite(x)) return '—'
  const digits =
    dec ?? (Math.abs(x) >= 1 || !x ? 2 : Math.max(4, Math.min(10, 3 - Math.floor(Math.log10(Math.abs(x))))))
  return x.toLocaleString(useStore.getState().locale, {
    minimumFractionDigits: compact ? 0 : digits,
    maximumFractionDigits: digits,
    notation: compact ? 'compact' : 'standard',
  })
}
export function pct(x?: number | null, d = 2) {
  return x == null ? '—' : (x > 0 ? '+' : '') + num(x, d) + '%'
}
export const tone = (x?: number | null) => (x == null || x === 0 ? '' : x > 0 ? 'up' : 'down')
export function stamp(t?: number | null, timed = true) {
  if (!t) return '—'
  const { zone, lang, iso } = useStore.getState()
  const value = new Date(t * 1000)
  const date = iso
    ? new Intl.DateTimeFormat('sv-SE', { timeZone: zone }).format(value)
    : value.toLocaleDateString(lang === 'en' ? 'en-GB' : 'id-ID', {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
        timeZone: zone,
      })
  return (
    date +
    (timed ? ' ' + value.toLocaleTimeString('en-GB', { timeZone: zone, hour12: false }) + ' ' + zone : '')
  )
}
export const provider = (v: string) =>
  ({
    okx: 'OKX',
    kucoin: 'KuCoin',
    coinpaprika: 'CoinPaprika',
    defillama: 'DefiLlama',
    coingecko: 'CoinGecko',
  })[v] ?? v[0]?.toUpperCase() + v.slice(1)
