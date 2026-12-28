import { lazy, Suspense, useEffect, useState, Component, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter, Routes, Route, NavLink, useLocation, useNavigate } from 'react-router'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import {
  Bell,
  Settings2,
  Search,
  ChartCandlestick,
  BookOpen,
  FlaskConical,
  Wallet,
  Database,
  WifiOff,
  Clock3,
  DatabaseZap,
} from 'lucide-react'
import { AnimatePresence, motion } from 'motion/react'
import i18n from 'i18next'
import { initReactI18next, useTranslation } from 'react-i18next'
import type { AlertEvent } from '@shared/common'
import { symbols } from '@shared/common'
import { intervals, type Instrument, type ViewProps } from '@shared'
import { labels, type Indicator } from '@shared/indicators'
import {
  useStore,
  useL,
  ui,
  set,
  select,
  defaults,
  hydrate,
  provider,
  stamp,
  switchIndicator,
  changeInterval,
  notify,
} from './state'
import { useGet, useTicker } from './markets'
import { Icon, Message, Modal } from './ui'
import { SymbolPicker, preferred, nameOf } from './Watchlist'
import { ChartSettings, Indicators } from './Tools'
import Terminal from './Terminal'
import '@fontsource-variable/inter/index.css'
import '@fontsource/ibm-plex-mono/latin-400.css'
import '@fontsource/ibm-plex-mono/latin-500.css'
import './style.css'
import './terminal.css'
const Lab = lazy(() => import('./quant/Lab'))
const Simulator = lazy(() => import('./paper/Simulator'))
const Research = lazy(() => import('./Research'))
const Data = lazy(() => import('./catalog/Data'))
const Preferences = lazy(() => import('./Preferences'))
const Notes = lazy(() => import('./Notes'))
const Alerts = lazy(() => import('./Alerts'))
const routes = ['/', '/research', '/lab', '/simulator', '/data']
const pages = ['Terminal', 'Research', 'Lab', 'Simulator', 'Data']
const icons = [ChartCandlestick, BookOpen, FlaskConical, Wallet, Database]
void i18n.use(initReactI18next).init({
  lng: 'en',
  fallbackLng: 'en',
  resources: {
    en: { translation: Object.fromEntries(pages.map((p) => [p, p])) },
    id: { translation: { Research: 'Riset' } },
  },
  interpolation: { escapeValue: false },
})
const client = new QueryClient({
  defaultOptions: {
    // Localhost is still reachable when the computer has no WAN connection.
    queries: { networkMode: 'always', retry: false, staleTime: 10000, refetchOnWindowFocus: false },
    mutations: { networkMode: 'always', retry: false },
  },
})
class Boundary extends Component<{ children: ReactNode }, { error?: Error }> {
  state: { error?: Error } = {}
  static getDerivedStateFromError(error: Error) {
    return { error }
  }
  render() {
    return this.state.error ? (
      <Message error={this.state.error} retry={() => location.reload()} />
    ) : (
      this.props.children
    )
  }
}
function Clock() {
  const [time, show] = useState(new Date())
  useEffect(() => {
    const timer = setInterval(() => show(new Date()), 1000)
    return () => clearInterval(timer)
  }, [])
  return (
    <span className="clock row mono">
      <Clock3 />
      {time.toISOString().slice(11, 19)} UTC
    </span>
  )
}
function Navigation() {
  const { t } = useTranslation(),
    s = useStore((v) => v.selection)
  return (
    <nav>
      {pages.map((name, i) => {
        const Symbol = icons[i]
        return (
          <NavLink
            key={name}
            end
            to={{ pathname: routes[i], search: new URLSearchParams({ ...s }).toString() }}
          >
            <Symbol />
            {t(name)}
          </NavLink>
        )
      })}
    </nav>
  )
}
function Header({ p }: { p: ViewProps }) {
  const l = useL(),
    s = p.selection,
    online = useStore((v) => v.online)
  const q = useTicker(s),
    status = !online ? 'OFFLINE' : q.isError ? 'UNAVAILABLE' : q.data?.meta.status
  const events = useGet<AlertEvent[]>('/api/alerts/history', 15)
  useEffect(() => {
    const event = events.data?.[0]
    if (!event) return
    const seen = localStorage.getItem('tilikron.alert')
    if (seen !== event.id && Date.now() / 1000 - event.time < 90) {
      const msg = event.rule.selection.base + ' · ' + event.rule.kind + ' ' + event.value
      notify(msg)
      if (
        'Notification' in window &&
        Notification.permission === 'granted' &&
        localStorage.getItem('tilikron.notify') === 'yes'
      )
        new Notification('Tilikron', { body: msg, tag: event.id })
    }
    localStorage.setItem('tilikron.alert', event.id)
  }, [events.data])
  return (
    <header className="bar">
      <div className="brand">
        <img src="/logo-mark.svg" alt="" />
        TILIKRON
      </div>
      <Navigation />
      <div className="spacer" />
      <button className="globalSearch" onClick={() => ui({ modal: 'palette' })} title={l('Search', 'Cari')}>
        <Search />
        <span>{l('Search', 'Cari')}</span>
        <kbd>Ctrl K</kbd>
      </button>
      <button
        className={'connection ' + status}
        onClick={() => ui({ modal: 'sources' })}
        title={q.data?.meta.reason ?? q.error?.message ?? provider(s.provider)}
      >
        <i />
        {status === 'LIVE'
          ? l('Live', 'Aktif')
          : status === 'HISTORICAL'
            ? l('Historical', 'Historis')
            : (status ?? '…')}
      </button>
      <Icon label={l('Alerts', 'Peringatan')} action={() => ui({ modal: 'alerts' })}>
        <Bell />
      </Icon>
      <Clock />
      <Icon label={l('Settings', 'Pengaturan')} action={() => ui({ modal: 'settings' })}>
        <Settings2 />
      </Icon>
    </header>
  )
}
function Footer({ selection: s }: ViewProps) {
  const health = useGet<{ database: boolean; version: string }>('/api/health', 60),
    q = useTicker(s),
    l = useL(),
    online = useStore((v) => v.online)
  const status = !online ? 'OFFLINE' : q.error ? 'UNAVAILABLE' : q.data?.meta.status
  return (
    <footer>
      <span className={'connection ' + status}>
        {online ? <i /> : <WifiOff />}
        {status || '…'}
      </span>
      <span>
        {provider(s.provider)} · {s.base}/{s.quote}
      </span>
      <span>
        {l('Last observation', 'Pengamatan terakhir')} {stamp(q.data?.meta.observedAt)}
      </span>
      <div className="spacer" />
      <span className="row">
        <DatabaseZap />
        {health.data?.database && !health.error
          ? l('Local database', 'Basis data lokal')
          : l('Storage unavailable', 'Penyimpanan terputus')}
      </span>
      <span>v{health.data?.version ?? '—'}</span>
    </footer>
  )
}
function Palette(p: ViewProps) {
  const [query, search] = useState(''),
    [idx, mark] = useState(0),
    nav = useNavigate(),
    l = useL()
  const items: [string, () => void][] = [
    ...pages.map((x, i): [string, () => void] => [x, () => nav(routes[i])]),
    [
      l('Open Intelligence', 'Buka Intelligence'),
      () => {
        nav('/')
        set({ right: true })
        ui({ tab: 'Intelligence', modal: window.innerWidth < 1140 ? 'context' : '' })
      },
    ],
    [l('Create alert', 'Buat peringatan'), () => ui({ modal: 'alerts' })],
    [l('Run backtest', 'Jalankan uji balik'), () => nav('/lab')],
    [l('Research notes', 'Catatan riset'), () => ui({ modal: 'notes' })],
    [l('Settings', 'Pengaturan'), () => ui({ modal: 'settings' })],
    [
      l('Toggle panels', 'Buka/tutup panel'),
      () => set({ left: !useStore.getState().left, right: !useStore.getState().right }),
    ],
    ...symbols.map((x): [string, () => void] => [
      x + ' · ' + nameOf(x),
      () => {
        p.select(preferred(x, p.selection, p.instruments))
        nav('/')
      },
    ]),
    ...intervals.map((x): [string, () => void] => [
      l('Timeframe ', 'Interval ') + x,
      () => {
        changeInterval(x)
        nav('/')
      },
    ]),
    ...Object.entries(labels).map(([k, x]): [string, () => void] => [
      l('Toggle ', 'Aktif/nonaktif ') + x,
      () => {
        switchIndicator(k as Indicator)
        nav('/')
      },
    ]),
  ]
  const options = items.filter(([n]) => n.toLowerCase().includes(query.toLowerCase()))
  function run(i: number) {
    ui({ modal: '' })
    options[i]?.[1]()
  }
  return (
    <Modal title={l('Command palette', 'Palet perintah')}>
      <div className="field">
        <Search />
        <input
          autoFocus
          placeholder={l('Find a market, tool or indicator', 'Cari pasar, alat, atau indikator')}
          value={query}
          onChange={(e) => {
            search(e.target.value)
            mark(0)
          }}
          onKeyDown={(e) => {
            if (['ArrowDown', 'ArrowUp'].includes(e.key)) {
              e.preventDefault()
              const next =
                (idx + (e.key === 'ArrowDown' ? 1 : -1) + options.length) % Math.max(1, options.length)
              mark(next)
              document.getElementById('cmd' + next)?.scrollIntoView({ block: 'nearest' })
            }
            if (e.key === 'Enter') run(idx)
          }}
        />
      </div>
      <div className="picker">
        {options.map(([name], i) => (
          <button id={'cmd' + i} key={name} aria-pressed={idx === i} onClick={() => run(i)}>
            {name}
          </button>
        ))}
        {!options.length && <Message>{l('No matching command', 'Tidak ada perintah yang cocok')}</Message>}
      </div>
    </Modal>
  )
}
function App() {
  const { selection, lang, ready, modal, toast, comfortable, returnToBinance } = useStore()
  const location = useLocation(),
    nav = useNavigate()
  const instruments = useGet<Instrument[]>('/api/markets')
  useEffect(() => {
    // The automatic detour belongs to this history entry, never to shared URLs
    // or global preferences that other tabs read.
    void hydrate(location.state?.returnToBinance === true)
    const listen = () => ui({ visible: !document.hidden, online: navigator.onLine })
    const keys = (e: KeyboardEvent) => {
      if (e.defaultPrevented) return
      const current = useStore.getState()
      if (e.key === 'Escape' && !current.modal) {
        ui({ full: false })
        return
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        ui({ modal: 'palette' })
        return
      }
      if (
        current.modal ||
        e.ctrlKey ||
        e.metaKey ||
        e.altKey ||
        (e.target as HTMLElement)?.closest('input,textarea,select,[contenteditable]')
      )
        return
      if (e.key === '/') {
        e.preventDefault()
        ui({ modal: 'palette' })
      }
      if (e.key.toLowerCase() === 'f') ui({ full: !current.full })
      if (e.key === '[') set({ left: !current.left })
      if (e.key === ']') set({ right: !current.right })
    }
    const ai = () => ui({ modal: 'ai' })
    window.addEventListener('keydown', keys)
    window.addEventListener('online', listen)
    window.addEventListener('offline', listen)
    document.addEventListener('visibilitychange', listen)
    window.addEventListener('tilikron:ai-settings', ai)
    return () => {
      window.removeEventListener('keydown', keys)
      window.removeEventListener('online', listen)
      window.removeEventListener('offline', listen)
      document.removeEventListener('visibilitychange', listen)
      window.removeEventListener('tilikron:ai-settings', ai)
    }
  }, [])
  useEffect(() => {
    document.documentElement.lang = lang
    void i18n.changeLanguage(lang)
  }, [lang])
  useEffect(() => {
    if (ready) {
      const search = '?' + new URLSearchParams({ ...selection })
      if (search !== location.search || returnToBinance !== (location.state?.returnToBinance === true))
        void nav(
          { pathname: location.pathname, search },
          {
            replace: true,
            state: returnToBinance ? { returnToBinance } : null,
          },
        )
      document.title =
        selection.base +
        '/' +
        selection.quote +
        ' · Tilikron ' +
        (pages[routes.indexOf(location.pathname)] || 'Terminal')
    }
  }, [selection, ready, location, nav, returnToBinance])
  useEffect(() => {
    if (!ready || !instruments.data) return
    const allowed = instruments.data.some(
      (i) =>
        i.base === selection.base &&
        i.provider === selection.provider &&
        i.type === selection.type &&
        i.quote === selection.quote &&
        i.intervals.includes(selection.interval),
    )
    if (!allowed) {
      const home = useStore.getState().home
      const fallback = instruments.data.find(
        (i) =>
          i.base === home.base &&
          i.provider === home.provider &&
          i.quote === home.quote &&
          i.type === home.type &&
          i.intervals.includes(home.interval),
      )
      select(fallback ? home : defaults.home)
      notify(
        lang === 'en'
          ? 'Unsupported market link. Restored the home market.'
          : 'Tautan pasar tidak didukung. Pasar utama dipulihkan.',
      )
    }
  }, [ready, instruments.data, selection, lang])
  if (!ready) return <Message />
  const p = { selection, lang, select, instruments: instruments.data ?? [] }
  return (
    <div className={'shell ' + (comfortable ? 'comfortable' : '')}>
      <Header p={p} />
      <main className="workspace" key={location.pathname}>
        <Boundary>
          <Suspense fallback={<Message />}>
            <Routes>
              <Route path="/" element={<Terminal {...p} />} />
              <Route path="/research" element={<Research {...p} />} />
              <Route path="/lab" element={<Lab {...p} />} />
              <Route path="/simulator" element={<Simulator {...p} />} />
              <Route path="/data" element={<Data {...p} />} />
              <Route path="*" element={<Terminal {...p} />} />
            </Routes>
          </Suspense>
        </Boundary>
      </main>
      <Footer {...p} />
      <Suspense fallback={<Message />}>
        {modal === 'palette' && <Palette {...p} />}
        {modal === 'indicators' && <Indicators />}
        {modal === 'chart' && <ChartSettings />}
        {modal === 'symbol' && location.pathname !== '/' && <SymbolPicker mode="symbol" p={p} />}
        {modal === 'notes' && <Notes {...p} />}
        {modal === 'alerts' && <Alerts {...p} />}
        {['settings', 'ai', 'sources'].includes(modal) && <Preferences {...p} />}
      </Suspense>
      <AnimatePresence>
        {toast && (
          <motion.div
            role="status"
            className="toast"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
          >
            {toast}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}
createRoot(document.getElementById('root')!).render(
  <QueryClientProvider client={client}>
    <BrowserRouter>
      <Boundary>
        <App />
      </Boundary>
    </BrowserRouter>
  </QueryClientProvider>,
)
