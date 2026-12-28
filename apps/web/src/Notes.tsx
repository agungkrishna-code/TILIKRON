import { useState, useEffect } from 'react'
import remarkGfm from 'remark-gfm'
import { z } from 'zod'
import ReactMarkdown from 'react-markdown'
import { useQueryClient } from '@tanstack/react-query'
import { Download, Printer, Star, Trash2, FilePlus2, Search } from 'lucide-react'
import type { ViewProps } from '@shared'
import { type Report, symbols } from '@shared/common'
import { summarize } from '@shared/indicators'
import { useGet, useRows, useTicker } from './markets'
import { api, post, download } from './api'
import { Modal, Icon, Message } from './ui'
import { stamp, notify, provider, useStore, useL } from './state'
import './notes.css'
function Markdown({ text }: { text: string }) {
  return (
    <div className="prose">
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        skipHtml
        disallowedElements={['img', 'video', 'iframe', 'audio', 'script', 'style', 'object']}
        components={{
          a: ({ href, children }) =>
            href?.startsWith('https://') ? (
              <a href={href} target="_blank" rel="noreferrer">
                {children}
              </a>
            ) : (
              <span>{children}</span>
            ),
        }}
      >
        {text}
      </ReactMarkdown>
    </div>
  )
}
export default function Notes({ selection: s }: ViewProps) {
  const l = useL(),
    client = useQueryClient(),
    [page, offset] = useState(0)
  const q = useTicker(s),
    candles = useRows(s)
  const [id, choose] = useState(''),
    [title, name] = useState(''),
    [text, write] = useState(''),
    [term, filter] = useState(''),
    [asset, pick] = useState(''),
    [fav, only] = useState(false),
    [preview, show] = useState(false),
    [error, fail] = useState(''),
    [busy, wait] = useState(false)
  const { data: r } = useGet<Report>('/api/reports/' + id, 0, !!id)
  const query = useGet<Report[]>(
    '/api/reports?' +
      new URLSearchParams({ term, asset, favorite: fav ? '1' : '0', offset: String(100 * page) }),
  )
  useEffect(() => {
    void client.invalidateQueries({
      queryKey: [
        '/api/reports?' + new URLSearchParams({ term: '', asset: '', favorite: '0', offset: '0' }),
      ],
    })
  }, [client])
  const rows = query.data
  const a = r?.selection ?? s
  async function save() {
    wait(true)
    try {
      const feed = candles.data
      const snapshot = {
        ticker: q.data ?? null,
        cutoff: feed?.data.filter((x) => x.closed).at(-1)?.time ?? null,
        source: feed?.meta ?? null,
        indicators: useStore.getState().indicators,
        metrics: feed ? summarize(feed.data, s.interval) : null,
        candles: feed?.data,
      }
      const result = await post<{ id: string }>('/api/notes', {
        title,
        selection: s,
        markdown: text,
        snapshot,
      })
      await query.refetch()
      choose(result.id)
      name('')
      write('')
      fail('')
      notify(l('Note saved', 'Catatan tersimpan'))
    } catch (e) {
      fail((e as Error).message)
    } finally {
      wait(false)
    }
  }
  async function favorite() {
    if (!r) return
    await post('/api/reports/' + id + '/favorite', { favorite: !r.favorite })
    await client.invalidateQueries({ queryKey: ['/api/reports/' + id] })
    await query.refetch()
  }
  function exportReport() {
    if (!r) return
    const meta =
      'TILIKRON · ' +
      a.base +
      '/' +
      a.quote +
      ' · ' +
      a.provider +
      ' · ' +
      a.interval +
      ' · ' +
      new Date(r.created * 1000).toISOString()
    download(
      'Tilikron-' + a.base + '-' + r.created + '.md',
      [
        '# ' + r.title,
        meta,
        r.markdown,
        '## Snapshot',
        '    ' + JSON.stringify(r.snapshot, null, 2).replaceAll('\n', '\n    '),
      ].join('\n\n'),
      'text/markdown',
    )
  }
  const snapshot = z
    .object({
      source: z
        .object({
          url: z.url({ protocol: /^https$/ }),
          observedAt: z.number().nonnegative().max(253402300799),
        })
        .nullish(),
      metrics: z.record(z.string(), z.union([z.number(), z.string(), z.null()])).optional(),
    })
    .safeParse(r?.snapshot).data
  return (
    <Modal title={l('Research notes & reports', 'Catatan dan laporan')} wide>
      <div className="notebook">
        <aside>
          <button
            className="btn"
            onClick={() => {
              choose('')
              show(false)
            }}
          >
            <FilePlus2 />
            {l('New note', 'Catatan baru')}
          </button>
          <div className="field">
            <Search />
            <input
              aria-label="Search notes"
              placeholder={l('Search notes', 'Cari catatan')}
              value={term}
              maxLength={180}
              onChange={(e) => {
                offset(0)
                filter(e.target.value)
              }}
            />
          </div>
          <div className="between">
            <select
              value={asset}
              onChange={(e) => {
                offset(0)
                pick(e.target.value)
              }}
              aria-label={l('Filter asset', 'Filter aset')}
            >
              <option value="">{l('All assets', 'Semua aset')}</option>
              {symbols.map((x) => (
                <option key={x}>{x}</option>
              ))}
            </select>
            <Icon
              label={l('Favorites', 'Favorit')}
              active={fav}
              action={() => {
                only(!fav)
                offset(0)
              }}
            >
              <Star />
            </Icon>
          </div>
          {rows?.map((x) => (
            <button className="saved" key={x.id} aria-pressed={x.id === id} onClick={() => choose(x.id)}>
              {x.favorite && '★ '}
              {x.title}
              <small>
                {x.selection.base} · {stamp(x.created, false)}
              </small>
            </button>
          ))}
          {!rows?.length && (
            <small>{l('No matching notes on this page', 'Tidak ada catatan di halaman ini')}</small>
          )}
          {(page > 0 || query.data?.length === 100) && (
            <div className="between">
              <button disabled={!page} onClick={() => offset(page - 1)}>
                ←
              </button>
              {page + 1}
              <button disabled={query.data?.length !== 100} onClick={() => offset(page + 1)}>
                →
              </button>
            </div>
          )}
        </aside>
        <article className="notePaper">
          <div className="between wrap">
            <strong>
              {a.base}/{a.quote} · {provider(a.provider)} · {a.interval}
            </strong>
            {id && r && (
              <div className="row">
                <Icon label={l('Favorite', 'Favorit')} active={r.favorite} action={favorite}>
                  <Star />
                </Icon>
                <Icon label="Markdown" action={exportReport}>
                  <Download />
                </Icon>
                <Icon label="Print / PDF" action={() => window.print()}>
                  <Printer />
                </Icon>
                <Icon
                  label={l('Delete note', 'Hapus catatan')}
                  action={async () => {
                    if (confirm(l('Delete this report?', 'Hapus laporan ini?'))) {
                      await api('/api/reports/' + id, { method: 'DELETE' })
                      choose('')
                      void query.refetch()
                    }
                  }}
                >
                  <Trash2 />
                </Icon>
              </div>
            )}
          </div>
          {id ? (
            r ? (
              <>
                <h1>{r.title}</h1>
                <small>TILIKRON · {stamp(r.created)}</small>
                <Markdown text={r.markdown} />
                {snapshot?.source?.url && (
                  <small>
                    {l('Data as of', 'Data per')} {stamp(snapshot.source.observedAt)} ·{' '}
                    <a href={snapshot.source.url} rel="noreferrer" target="_blank">
                      {provider(a.provider)}
                    </a>
                  </small>
                )}
                {snapshot?.metrics && (
                  <div className="freeze">
                    {Object.entries(snapshot.metrics).map(([k, x]) => (
                      <div key={k}>
                        <small>{k}</small>{' '}
                        {typeof x === 'number' ? Number(x.toPrecision(6)) : String(x ?? '—')}
                      </div>
                    ))}
                  </div>
                )}
                <details>
                  <summary>{l('Frozen data & settings', 'Salinan data dan pengaturan')}</summary>
                  <pre>{JSON.stringify(r.snapshot, null, 2)}</pre>
                </details>
                <button
                  className="btn"
                  onClick={() => {
                    name(r.title)
                    write(r.markdown)
                    show(false)
                    choose('')
                  }}
                >
                  {l('Copy to new note', 'Salin ke catatan baru')}
                </button>
              </>
            ) : (
              <Message />
            )
          ) : (
            <>
              <input
                aria-label={l('Note title', 'Judul catatan')}
                maxLength={180}
                value={title}
                placeholder={l('Note title', 'Judul catatan')}
                onChange={(e) => name(e.target.value)}
              />
              {preview ? (
                <Markdown text={text} />
              ) : (
                <textarea
                  aria-label="Markdown"
                  value={text}
                  placeholder={l(
                    'Write your observations in Markdown…',
                    'Tulis pengamatan dalam Markdown…',
                  )}
                  maxLength={100000}
                  onChange={(e) => write(e.target.value)}
                />
              )}
              <small>
                {l(
                  'Saved with the current quote, closed-bar indicators, sources and chart settings.',
                  'Disimpan beserta harga, indikator candle selesai, sumber, dan pengaturan grafik.',
                )}
              </small>
              {error && <p className="down">{error}</p>}
              <div className="between">
                <button className="btn" onClick={() => show(!preview)}>
                  {preview ? l('Edit', 'Ubah') : l('Preview', 'Pratinjau')}
                </button>
                <button className="primary" disabled={!title.trim() || !text.trim() || busy} onClick={save}>
                  {l('Save note', 'Simpan catatan')}
                </button>
              </div>
            </>
          )}
        </article>
      </div>
    </Modal>
  )
}
