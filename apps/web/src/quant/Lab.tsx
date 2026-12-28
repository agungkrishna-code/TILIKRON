import { useState } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { History, Trash2 } from 'lucide-react'
import type { ViewProps } from '@shared'
import {
  names,
  type Config,
  type Run,
  type Summary,
  type Preflight,
  type Archive,
  type Strategy,
} from '../../../../packages/quant/contracts'
import { api, post } from '../api'
import { provider, stamp, notify, useL } from '../state'
import { Modal, Message } from '../ui'
import { percent } from './format'
import { Setup, pinned, good } from './Setup'
import { Results } from './Results'
import './quant.css'

const endpoint = '/api/backtests'
function Sessions({
  close,
  open,
  removed,
}: {
  close: () => void
  open: (r: Run) => void
  removed: (id: string) => void
}) {
  const l = useL()
  const client = useQueryClient()
  const [page, setPage] = useState(0)
  const history = useQuery({
    queryKey: ['labSessions', page],
    queryFn: () => api<Summary[]>(endpoint + '?limit=15&offset=' + page * 15),
    staleTime: 0,
  })
  const load = useMutation({ mutationFn: (id: string) => api<Run>(endpoint + '/' + id), onSuccess: open })
  const remove = useMutation({
    mutationFn: (id: string) => api(endpoint + '/' + id, { method: 'DELETE' }),
    onSuccess: (_, id) => {
      removed(id)
      void client.invalidateQueries({ queryKey: ['labSessions'] })
    },
  })
  return (
    <Modal title={l('Saved runs', 'Riwayat pengujian')} close={close} wide>
      <div className="qt">
        {!history.data ? (
          <Message error={history.error} retry={history.error ? () => history.refetch() : undefined} />
        ) : !history.data.length ? (
          <Message>
            {l(
              'No saved runs on this page. Run a test to save the result.',
              'Tidak ada uji tersimpan di halaman ini. Jalankan uji untuk menyimpan hasil.',
            )}
          </Message>
        ) : (
          history.data.map((h) => (
            <div key={h.id} className="qt-history">
              <button disabled={load.isPending} onClick={() => load.mutate(h.id)}>
                <strong>
                  {h.config.symbol}/{h.meta.quote} · {provider(h.meta.provider)} · {h.meta.interval} ·{' '}
                  {h.results.length > 1
                    ? l('Comparison', 'Perbandingan')
                    : names[h.results[0].id] + ' ' + percent(h.results[0].net, true)}
                </strong>
                <span>
                  {h.from} → {h.to} UTC · {stamp(h.savedAt)}
                </span>
              </button>
              <button
                className="btn"
                aria-label={l('Delete run', 'Hapus uji') + ' ' + stamp(h.savedAt)}
                onClick={() => {
                  if (window.confirm(l('Delete this saved run?', 'Hapus hasil uji ini?')))
                    remove.mutate(h.id)
                }}
              >
                <Trash2 size={15} />
              </button>
            </div>
          ))
        )}
        {(load.error || remove.error) && <Message error={load.error ?? remove.error} />}
        <div className="qt-flex qt-toolbar">
          <button className="btn" disabled={!page} onClick={() => setPage(page - 1)}>
            {l('Previous', 'Sebelumnya')}
          </button>
          <span>{page + 1}</span>
          <button
            className="btn"
            disabled={(history.data?.length ?? 0) < 15}
            onClick={() => setPage(page + 1)}
          >
            {l('Next', 'Berikutnya')}
          </button>
        </div>
      </div>
    </Modal>
  )
}

const comparable = (c: Config) =>
  JSON.stringify([
    c.symbol,
    c.mode,
    c.selection.provider,
    c.selection.quote,
    c.selection.interval,
    c.days,
    c.capital,
    c.fee,
    c.allocation,
    c.slippage,
    c.stop,
    c.exitMode,
    c.target,
    c.trim,
    c.pages,
    c.periodMode,
    c.parameters,
  ])

function Workspace({
  assets,
  selection,
  initial,
  ...props
}: ViewProps & { assets: Archive[]; initial: Config }) {
  const l = useL()
  const client = useQueryClient()
  const [settings, set] = useState(initial)
  const [sessions, show] = useState(false)
  const [saved, setSaved] = useState<Run>()
  const [selected, choose] = useState<Run>()
  const c = settings.mode === 'experimental' ? { ...settings, selection } : settings
  const sample = useQuery({
    queryKey: ['labSample', initial.symbol],
    queryFn: () => post<Run>(endpoint, { ...initial, save: false }),
    staleTime: Infinity,
    retry: false,
    enabled: !saved && !selected,
  })
  const check = useQuery({
    queryKey: [
      'labCheck',
      c.mode,
      c.symbol,
      c.selection,
      c.days,
      c.ids,
      c.pages,
      c.parameters,
      c.periodMode,
    ],
    queryFn: ({ signal }) =>
      api<Preflight>(endpoint + '/preflight', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(c),
        signal: AbortSignal.any([signal, AbortSignal.timeout(30000)]),
      }),
    enabled: good(c),
    staleTime: c.mode === 'opentape' ? Infinity : 15000,
    retry: false,
  })
  const execute = useMutation({
    mutationFn: async (ids: Strategy[]) => {
      if (!check.data) throw Error(l('Refresh the data preview.', 'Muat ulang pratinjau data.'))
      return post<Run>(endpoint + (ids.length > 1 ? '/compare' : ''), {
        ...c,
        ids,
        fingerprint: check.data.fingerprint,
      })
    },
    onSuccess: (run) => {
      setSaved(run)
      choose(undefined)
      void client.invalidateQueries({ queryKey: ['labSessions'] })
      notify(l('Backtest saved', 'Hasil uji disimpan'))
      requestAnimationFrame(() => {
        const output = document.getElementById('qt-results')
        if (window.innerWidth <= 820) output?.scrollIntoView({ block: 'start' })
        else output?.scrollTo({ top: 0 })
      })
    },
    onError: () => {
      void check.refetch()
    },
  })
  const shown = selected ?? saved ?? sample.data
  const dirty =
    shown &&
    (comparable(c) !== comparable(shown.config) ||
      (shown.config.ids.length === 1 && !shown.config.ids.includes(c.ids[0])))
  return (
    <div className="qt qt-lab">
      <div className="qt-flex qt-head">
        <h1>Tilikron Lab</h1>
        <button className="btn" onClick={() => show(true)}>
          <History size={16} />
          {l('Saved runs', 'Riwayat uji')}
        </button>
      </div>
      <div className="qt-main">
        <Setup
          {...props}
          selection={selection}
          assets={assets}
          c={c}
          set={set}
          submit={(ids) => execute.mutate(ids)}
          check={check.data}
          error={check.error}
          pending={check.isFetching}
          retry={() => check.refetch()}
          running={execute.isPending}
        />
        <div id="qt-results" className="qt-output" aria-busy={execute.isPending}>
          {execute.error && (
            <div className="qt-alert qt-warn" role="alert">
              {execute.error.message}
            </div>
          )}
          {selected && (
            <div className="qt-flex qt-alert">
              {l('Saved session. Settings are independent.', 'Sesi tersimpan. Pengaturan terpisah.')}
              <button className="btn" onClick={() => choose(undefined)}>
                {l('Return', 'Kembali')}
              </button>
            </div>
          )}
          {shown ? (
            <Results
              run={shown}
              key={shown.id}
              preview={!selected && !saved}
              dirty={!!dirty && !selected}
            />
          ) : (
            <Message error={sample.error} retry={sample.error ? () => sample.refetch() : undefined} />
          )}
        </div>
      </div>
      {sessions && (
        <Sessions
          close={() => show(false)}
          open={(r) => {
            choose(r)
            show(false)
          }}
          removed={(id) => {
            if (saved?.id === id) setSaved(undefined)
            if (selected?.id === id) choose(undefined)
          }}
        />
      )}
    </div>
  )
}

export default function Lab(props: ViewProps) {
  const l = useL()
  const { data, error, refetch } = useQuery({
    queryKey: ['quantArchives'],
    queryFn: () => api<Archive[]>(endpoint + '/markets'),
    staleTime: Infinity,
    retry: false,
  })
  if (!data) return <Message error={error} retry={error ? () => refetch() : undefined} />
  const selected = data.find((a) => a.symbol === props.selection.base)
  if (!selected)
    return (
      <Message>
        {l('This asset has no OpenTape archive.', 'Aset ini tidak memiliki arsip OpenTape.')}
      </Message>
    )
  return <Workspace key={selected.symbol} assets={data} initial={pinned(selected)} {...props} />
}
