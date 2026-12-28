import { useEffect, useMemo, useRef, useState } from 'react'
import {
  Braces,
  Copy,
  ExternalLink,
  Play,
  Search,
  Star,
  X,
  ListFilter,
  CodeXml,
  Database,
  Square,
} from 'lucide-react'
import type { ViewProps } from '@shared'
import { api } from '../api'
import { useGet } from '../markets'
import { useL, useStore, set, notify, stamp } from '../state'
import { Icon, Message } from '../ui'
import { category, example, languages, localize, type Entry, type Language } from './entries'
import { JsonViewer } from './JsonViewer'
import './catalog.css'

type Result = {
  id: string
  status: number | null
  retrievedUTC: string
  latency: number
  data?: unknown
  error?: string
}

function copy(text: string, id: boolean) {
  if (!navigator.clipboard) {
    notify(id ? 'Clipboard tidak tersedia' : 'Clipboard unavailable')
    return
  }
  void navigator.clipboard
    .writeText(text)
    .then(() => notify(id ? 'Disalin' : 'Copied to clipboard'))
    .catch(() => notify(id ? 'Peramban memblokir penyalinan' : 'Clipboard blocked by the browser'))
}

function CatalogResponse({
  item,
  result,
  busy,
  error,
  tree,
  setTree,
  id,
}: {
  item: Entry
  result?: Result
  busy: boolean
  error: string
  tree: boolean
  setTree: (t: boolean) => void
  id: boolean
}) {
  const l = useL()
  const hasData = result && 'data' in result
  return (
    <section className="tk-response" aria-label={l('Response', 'Respons')} aria-busy={busy}>
      <div className="tk-section between">
        <h3 className="row">
          <Braces />
          {l('Response', 'Respons')}
        </h3>
        <div className="row tight">
          <button type="button" aria-pressed={tree} onClick={() => setTree(true)}>
            {l('Tree', 'Struktur')}
          </button>
          <button type="button" aria-pressed={!tree} onClick={() => setTree(false)}>
            JSON
          </button>
          {hasData && (
            <Icon
              label={l('Copy response', 'Salin respons')}
              action={() => copy(JSON.stringify(result.data, null, 2), id)}
            >
              <Copy />
            </Icon>
          )}
        </div>
      </div>
      {result && (
        <div className="tk-timing row wrap" role="status">
          <span className={result.error ? 'warn' : 'up'}>
            {result.status ? 'HTTP ' + result.status : l('No HTTP response', 'Tanpa respons HTTP')}
          </span>
          <span>{result.latency} ms</span>
          <span>{stamp(Date.parse(result.retrievedUTC) / 1000)}</span>
        </div>
      )}
      <div className="tk-output">
        {busy ? (
          <Message>
            {l('Requesting data from ', 'Meminta data dari ')}
            {item.provider}…
          </Message>
        ) : error || result?.error ? (
          <div className="tk-empty" role="alert">
            <strong>{l('Request failed', 'Permintaan gagal')}</strong>
            <p>{error || result?.error}</p>
            <p>
              {l(
                'Check your connection and retry the registered request.',
                'Periksa koneksi lalu ulangi permintaan terdaftar.',
              )}
            </p>
          </div>
        ) : hasData ? (
          <JsonViewer key={result.retrievedUTC} data={result.data} tree={tree} />
        ) : (
          <div className="tk-empty">
            <Braces />
            <h3>{l('No response yet', 'Belum ada respons')}</h3>
            <p>
              {l(
                'Run this request to inspect the original response from ',
                'Jalankan permintaan untuk memeriksa respons asli dari ',
              )}
              {item.provider}.
            </p>
            <code>{item.field}</code>
          </div>
        )}
      </div>
    </section>
  )
}

function Request({ item, id }: { item: Entry; id: boolean }) {
  const l = useL()
  const [language, choose] = useState<Language>('JavaScript')
  const [tree, setTree] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [result, show] = useState<Result>()
  const request = useRef<AbortController | null>(null)
  const body = example(item, language)
  const parameters = [...new URL(item.url).searchParams]
  const response = useRef<HTMLDivElement>(null)
  useEffect(
    () => () => {
      request.current?.abort()
    },
    [],
  )
  async function run() {
    if (request.current) {
      request.current.abort()
      request.current = null
      setBusy(false)
      return
    }
    const controller = new AbortController()
    request.current = controller
    setBusy(true)
    setError('')
    show(undefined)
    try {
      const r = await api<Result>('/api/catalog/' + encodeURIComponent(item.id) + '/run', {
        method: 'POST',
        body: '{}',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
      })
      if (!controller.signal.aborted && r.id === item.id) show(r)
    } catch (e) {
      if (!controller.signal.aborted)
        setError(e instanceof Error ? e.message : l('Request failed', 'Permintaan gagal'))
    } finally {
      if (!controller.signal.aborted) {
        request.current = null
        setBusy(false)
        if (window.innerWidth <= 1120) response.current?.scrollIntoView?.({ block: 'start' })
      }
    }
  }
  return (
    <>
      <section className="tk-detail">
        <div className="tk-heading">
          <div className="between wrap">
            <span className="row muted">
              <Database />
              {item.provider} <span>·</span> {category(item.category, id)}
            </span>
            <a className="row" target="_blank" rel="noreferrer" href={item.docs}>
              {l('API docs', 'Dokumentasi API')}
              <ExternalLink />
            </a>
          </div>
          <h1>{item.name}</h1>
          <p>{item.description}</p>
        </div>
        <div className="tk-call">
          <div className="between">
            <h3>{l('Request', 'Permintaan')}</h3>
            <button type="button" className={busy ? 'btn' : 'primary'} onClick={run}>
              {busy ? (
                <>
                  <Square />
                  {l('Cancel', 'Batalkan')}
                </>
              ) : (
                <>
                  <Play />
                  {l('Run request', 'Jalankan')}
                </>
              )}
            </button>
          </div>
          <div className="tk-address">
            <b>GET</b>
            <code>{item.url}</code>
            <Icon label={l('Copy URL', 'Salin URL')} action={() => copy(item.url, id)}>
              <Copy />
            </Icon>
          </div>
          <div className="tk-cap">{l('Fixed parameters', 'Parameter tetap')}</div>
          {parameters.length ? (
            <dl>
              {parameters.map(([key, value]) => (
                <div key={key}>
                  <dt>{key}</dt>
                  <dd>{value}</dd>
                </div>
              ))}
            </dl>
          ) : (
            <p>
              {l(
                'This URL does not require query parameters.',
                'URL ini tidak memerlukan parameter kueri.',
              )}
            </p>
          )}
          <div className="tk-cap">{l('Parsing guide', 'Panduan penguraian')}</div>
          <code className="tk-key">{item.field}</code>
          <p>{item.guide}</p>
        </div>
        <div className="tk-examples">
          <div className="between">
            <h3 className="row">
              <CodeXml />
              {l('Code examples', 'Contoh kode')}
            </h3>
            <Icon label={l('Copy code', 'Salin kode')} action={() => copy(body, id)}>
              <Copy />
            </Icon>
          </div>
          <div className="tabs">
            {languages.map((x) => (
              <button key={x} type="button" aria-pressed={language === x} onClick={() => choose(x)}>
                {x}
              </button>
            ))}
          </div>
          <pre>{body}</pre>
          <p className="source">
            {l('OpenTape catalog check', 'Pemeriksaan katalog OpenTape')} ·{' '}
            {stamp(Date.parse(item.checked) / 1000)}
          </p>
        </div>
      </section>
      <div className="tk-result" ref={response}>
        <CatalogResponse
          item={item}
          result={result}
          tree={tree}
          setTree={setTree}
          busy={busy}
          error={error}
          id={id}
        />
      </div>
    </>
  )
}

export default function Data({ lang }: ViewProps) {
  const l = useL(),
    id = lang === 'id'
  const entries = useGet<Entry[]>('/api/catalog')
  const stars = useStore((s) => s.catalogStars)
  const [selected, select] = useState('binance-ticker')
  const [query, search] = useState('')
  const [provider, filterProvider] = useState('')
  const [group, filterGroup] = useState('')
  const [onlyStars, favorites] = useState(false)
  const [menu, toggle] = useState(false)
  const list = useMemo(() => entries.data?.map((e) => localize(e, id)) ?? [], [entries.data, id])
  const match = query.toLowerCase().trim()
  const items = list.filter(
    (e) =>
      (!onlyStars || stars.includes(e.id)) &&
      (!provider || provider === e.provider) &&
      (!group || group === e.category) &&
      (!match ||
        [e.name, e.id, e.url, e.provider, e.description, e.field].join(' ').toLowerCase().includes(match)),
  )
  const item = items.find((e) => e.id === selected) ?? items[0]
  function clear() {
    search('')
    filterProvider('')
    filterGroup('')
    favorites(false)
  }
  if (!entries.data)
    return (
      <Message error={entries.error} retry={entries.error ? () => void entries.refetch() : undefined} />
    )
  return (
    <div className={'tk-catalog' + (menu ? ' menu-open' : '')}>
      <div className="tk-picker between">
        <button className="btn" aria-expanded={menu} onClick={() => toggle((v) => !v)}>
          {menu ? <X /> : <ListFilter />}
          {l('Endpoints', 'Endpoint')} ({items.length})
        </button>
        <span className="mono muted">{item?.id}</span>
      </div>
      <aside className="tk-directory">
        <div className="tk-search">
          <div className="between">
            <h2>Tilikron Data</h2>
            <span className="mono muted">
              {items.length} / {list.length}
            </span>
          </div>
          <label className="field">
            <Search />
            <input
              type="search"
              placeholder={l('Search endpoints', 'Cari endpoint')}
              aria-label={l('Search endpoints', 'Cari endpoint')}
              value={query}
              onChange={(e) => search(e.target.value)}
            />
          </label>
          <div className="tk-filters">
            <select
              value={provider}
              aria-label={l('Provider', 'Penyedia')}
              onChange={(e) => filterProvider(e.target.value)}
            >
              <option value="">{l('Providers', 'Penyedia')}</option>
              {[...new Set(list.map((x) => x.provider))].sort().map((x) => (
                <option key={x}>{x}</option>
              ))}
            </select>
            <select
              value={group}
              aria-label={l('Category', 'Kategori')}
              onChange={(e) => filterGroup(e.target.value)}
            >
              <option value="">{l('Categories', 'Kategori')}</option>
              {[...new Set(list.map((x) => x.category))].map((x) => (
                <option key={x} value={x}>
                  {category(x, id)}
                </option>
              ))}
            </select>
            <Icon
              label={l('Favorites only', 'Hanya favorit')}
              active={onlyStars}
              action={() => favorites(!onlyStars)}
            >
              <Star fill={onlyStars ? 'currentColor' : 'none'} />
            </Icon>
          </div>
        </div>
        <div className="tk-list">
          {items.map((row) => {
            const starred = stars.includes(row.id)
            return (
              <div key={row.id} className={item?.id === row.id ? 'tk-row selected' : 'tk-row'}>
                <button
                  type="button"
                  aria-current={item?.id === row.id}
                  onClick={() => {
                    select(row.id)
                    toggle(false)
                  }}
                >
                  <span>{row.name}</span>
                  <small>
                    {row.provider} · {category(row.category, id)}
                  </small>
                </button>
                <Icon
                  label={
                    (starred
                      ? l('Remove favorite', 'Hapus favorit')
                      : l('Add favorite', 'Tambah favorit')) +
                    ' · ' +
                    row.name
                  }
                  active={starred}
                  action={() =>
                    set({ catalogStars: starred ? stars.filter((x) => x !== row.id) : [...stars, row.id] })
                  }
                >
                  <Star fill={starred ? 'currentColor' : 'none'} />
                </Icon>
              </div>
            )
          })}
          {!items.length && (
            <Message>
              {l('No matching endpoints', 'Tidak ada endpoint yang cocok')}
              <button className="btn" onClick={clear}>
                {l('Reset filters', 'Atur ulang filter')}
              </button>
            </Message>
          )}
        </div>
      </aside>
      {item ? (
        <Request key={item.id} item={item} id={id} />
      ) : (
        <div className="tk-no-item">
          <button className="btn" onClick={clear}>
            {l('Show all endpoints', 'Tampilkan semua endpoint')}
          </button>
        </div>
      )}
    </div>
  )
}
