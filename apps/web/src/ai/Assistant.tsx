import { useEffect, useRef, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  BookMarked,
  ChevronDown,
  Copy,
  Download,
  FileCheck2,
  History,
  Maximize2,
  MessageSquarePlus,
  RefreshCw,
  SendHorizontal,
  Settings2,
  Square,
  Trash2,
} from 'lucide-react'
import Markdown from 'react-markdown'
import type { Selection, ViewProps } from '@shared'
import { compact, same } from '@shared/common'
import type {
  Action,
  ChatEvent,
  ChatRecord,
  ChatRequest,
  Conversation,
  ProviderStatus,
  Range,
  Summary,
} from '../../../api/src/ai/contracts'
import { api, download, post } from '../api'
import { Icon, Message, Modal } from '../ui'
import { notify, provider, stamp, useL } from '../state'
import './intelligence.css'

const actions: Record<Action, [string, string]> = {
  chart: ['Analyze this chart', 'Analisis grafik ini'],
  trend: ['Explain the current trend', 'Jelaskan tren saat ini'],
  compare: ['Compare BTC and ETH', 'Bandingkan BTC dan ETH'],
  sentiment: ['Summarize market sentiment', 'Ringkas sentimen pasar'],
  volatility: ['Explain recent volatility', 'Jelaskan volatilitas terkini'],
  backtest: ['Evaluate my last backtest', 'Evaluasi pengujian terakhir'],
  forecast: ['Explain the forecast', 'Jelaskan proyeksi'],
  briefing: ['Generate a market briefing', 'Buat ringkasan pasar'],
  missing: ['Identify missing evidence', 'Cari data yang belum tersedia'],
  risks: ['Explain downside risks', 'Jelaskan risiko penurunan'],
}
const infer = (text: string): Action => {
  if (/compare|banding|BTC.*ETH|ETH.*BTC/i.test(text)) return 'compare'
  if (/sentimen|fear|greed/i.test(text)) return 'sentiment'
  if (/backtest|strateg|pengujian/i.test(text)) return 'backtest'
  if (/forecast|predict|proyeksi|prediksi/i.test(text)) return 'forecast'
  if (/volatilit|fluktuasi/i.test(text)) return 'volatility'
  if (/tren[d]?|momentum/i.test(text)) return 'trend'
  if (/risk|risiko|downside/i.test(text)) return 'risks'
  if (/missing|evidence|hilang/i.test(text)) return 'missing'
  if (/brief|summary|ringkas/i.test(text)) return 'briefing'
  return 'chart'
}
function rangeFor(selection: Selection): Range | undefined {
  const range = (window as Window & { chartRange?: Range & { selection: Selection } }).chartRange
  if (
    !range ||
    !same(selection, range.selection) ||
    !Number.isFinite(range.from) ||
    !Number.isFinite(range.to)
  )
    return undefined
  return { from: Math.floor(range.from), to: Math.floor(range.to) }
}
const settings = () => window.dispatchEvent(new CustomEvent('tilikron:ai-settings'))

async function receive(input: ChatRequest, signal: AbortSignal, delta: (text: string) => void) {
  const response = await fetch('/api/ai/chat', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
    signal,
  })
  if (!response.ok || !response.body) throw new Error('Request failed')
  const reader = response.body.getReader()
  const decoder = new TextDecoder()
  let buffer = ''
  for (;;) {
    const { done, value } = await reader.read()
    buffer += decoder.decode(value, { stream: !done })
    const lines = buffer.split('\n')
    buffer = lines.pop()!
    for (const line of lines) {
      if (!line.trim()) continue
      const event = JSON.parse(line) as ChatEvent
      if (event.type === 'done') return event.record
      if (event.type === 'error') throw new Error('Summary failed')
      delta(event.text)
    }
    if (done) throw new Error('Stream interrupted')
  }
}

function Answer({
  answer,
  regenerate,
}: {
  answer: Summary | ChatRecord
  regenerate?: (answer: ChatRecord) => void
}) {
  const t = useL()
  const client = useQueryClient()
  const record = 'mode' in answer ? answer : null
  const { markdown, snapshot } = answer
  const s = snapshot.selection
  const title = s.base + '/' + s.quote + ' · ' + (record?.prompt.slice(0, 100) ?? 'Automated Summary')
  const save = useMutation({
    mutationFn: (path: 'notes' | 'reports') =>
      post('/api/' + path, { title, selection: s, markdown, snapshot }),
    onSuccess: () => {
      void client.invalidateQueries({ predicate: (q) => String(q.queryKey[0]).includes('reports') })
      notify(t('Saved to Research notes', 'Tersimpan di catatan riset'))
    },
    onError: () => notify(t('Could not save this research.', 'Riset ini gagal disimpan.')),
  })
  const approved = new Set(snapshot.facts.map((f) => f.url).filter((url) => url.startsWith('https://')))
  return (
    <article className="ai-answer">
      {record && <div className="ai-prompt">{record.prompt}</div>}
      <div className="ai-byline">
        <b>
          {record?.mode === 'provider'
            ? provider(record.provider!) + ' · ' + record.model
            : 'Automated Summary'}
        </b>
        <span>{stamp(snapshot.generatedAt)}</span>
      </div>
      {record?.warning && (
        <p className="ai-warning">
          {t(
            'No model response was usable. Showing the local summary.',
            'Jawaban model tidak tersedia. Berikut ringkasan lokal.',
          )}
        </p>
      )}
      {record?.mode === 'provider' && (
        <p className="ai-sub">
          {t('Shared sections', 'Bagian yang dibagikan')} ·{' '}
          {record.shared.join(', ') || t('selection only', 'hanya pilihan pasar')}
        </p>
      )}
      <div className="ai-markdown">
        <Markdown
          skipHtml
          components={{
            img: () => null,
            a: ({ href, children }) =>
              href && approved.has(href) ? (
                <a href={href} target="_blank" rel="noreferrer">
                  {children}
                </a>
              ) : (
                <span>{children}</span>
              ),
          }}
        >
          {markdown}
        </Markdown>
      </div>
      <div className="ai-tools">
        <Icon
          label={t('Copy response', 'Salin jawaban')}
          action={() =>
            void navigator.clipboard
              .writeText(markdown)
              .then(() => notify(t('Copied', 'Disalin')))
              .catch(() => notify(t('Clipboard unavailable', 'Papan klip tidak tersedia')))
          }
        >
          <Copy />
        </Icon>
        <Icon
          label={t('Save research note', 'Simpan catatan riset')}
          action={() => {
            if (!save.isPending) save.mutate('notes')
          }}
        >
          <BookMarked />
        </Icon>
        <Icon
          label={t('Save report', 'Simpan laporan')}
          action={() => {
            if (!save.isPending) save.mutate('reports')
          }}
        >
          <FileCheck2 />
        </Icon>
        <Icon
          label={t('Export Markdown', 'Ekspor Markdown')}
          action={() =>
            download(
              'tilikron-' + s.base + '-' + snapshot.generatedAt + '.md',
              '# TILIKRON · ' +
                s.base +
                '/' +
                s.quote +
                '\n\n' +
                (record?.mode === 'provider'
                  ? record.provider + ' · ' + record.model
                  : 'Automated Summary') +
                ' · ' +
                new Date(snapshot.generatedAt * 1000).toISOString() +
                '\n\n' +
                markdown,
              'text/markdown',
            )
          }
        >
          <Download />
        </Icon>
        {record && regenerate && (
          <Icon label={t('Regenerate', 'Buat ulang')} action={() => regenerate(record)}>
            <RefreshCw />
          </Icon>
        )}
      </div>
    </article>
  )
}

function Thread({ selection: s, lang }: ViewProps) {
  const t = useL()
  const client = useQueryClient()
  const [full, setFull] = useState(false)
  const [history, setHistory] = useState(false)
  const [confirm, setConfirm] = useState(false)
  const [question, ask] = useState('')
  const [current, setCurrent] = useState<string>()
  const [busy, pending] = useState('')
  const [stream, append] = useState('')
  const [warning, warn] = useState('')
  const [includePortfolio, include] = useState(false)
  const [includePrevious, remember] = useState(false)
  const [useModel, enable] = useState(true)
  const [showActions, expand] = useState(false)
  const [view, setView] = useState(() => rangeFor(s))
  const controller = useRef<AbortController | null>(null)
  const transcript = useRef<HTMLDivElement>(null)
  const profiles = useQuery({
    queryKey: ['ai', 'providers'],
    queryFn: () => api<ProviderStatus>('/api/ai/providers'),
    retry: false,
  })
  const config = profiles.data
  const model = Boolean(useModel && config?.ready)
  useEffect(() => {
    if (current || busy) return
    let timer: ReturnType<typeof setTimeout>
    function sync() {
      clearTimeout(timer)
      timer = setTimeout(() => {
        const next = rangeFor(s)
        setView((prior) => (next?.from === prior?.from && next?.to === prior?.to ? prior : next))
      }, 450)
    }
    sync()
    window.addEventListener('tilikron:chart-range', sync)
    return () => {
      clearTimeout(timer)
      window.removeEventListener('tilikron:chart-range', sync)
    }
  }, [s, busy, current])
  const starter = useQuery({
    queryKey: ['ai', 'initial', s, lang, view],
    queryFn: ({ signal }) =>
      api<Summary>('/api/ai/summary', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ selection: compact(s), lang, range: view }),
        signal,
      }),
    enabled: !current,
    staleTime: 30000,
    retry: false,
  })
  const conversations = useQuery({
    queryKey: ['ai', 'conversations'],
    queryFn: () => api<Conversation[]>('/api/ai/conversations'),
    enabled: history,
    retry: false,
  })
  const messages = useQuery({
    queryKey: ['ai', 'messages', current],
    queryFn: () => api<ChatRecord[]>('/api/ai/conversations/' + current),
    enabled: Boolean(current),
    retry: false,
  })
  useEffect(
    () => () => {
      controller.current?.abort()
    },
    [],
  )
  useEffect(() => {
    if (!busy && !current) return
    const panel = transcript.current
    if (panel && stream) panel.scrollTop = panel.scrollHeight
  }, [stream, current, busy])
  function scrollNewest() {
    requestAnimationFrame(() => {
      const panel = transcript.current
      if (panel)
        panel.scrollTop =
          panel.lastElementChild instanceof HTMLElement ? panel.lastElementChild.offsetTop : 0
    })
  }
  function newThread() {
    setCurrent(undefined)
    setHistory(false)
    setConfirm(false)
    ask('')
    warn('')
    include(false)
    remember(false)
    expand(false)
  }
  const remove = useMutation({
    mutationFn: (id: string) => api('/api/ai/conversations/' + id, { method: 'DELETE' }),
    onSuccess: (_, id) => {
      newThread()
      client.removeQueries({ queryKey: ['ai', 'messages', id] })
      void client.invalidateQueries({ queryKey: ['ai', 'conversations'] })
    },
    onError: () => warn(t('Cannot delete this conversation.', 'Percakapan gagal dihapus.')),
  })
  async function send(prompt: string, action: Action) {
    if (controller.current || !prompt.trim()) return
    const handle = new AbortController()
    controller.current = handle
    pending(prompt)
    warn('')
    append('')
    ask('')
    expand(false)
    setConfirm(false)
    setHistory(false)
    include(false)
    remember(false)
    scrollNewest()
    try {
      const record = await receive(
        {
          prompt: prompt.trim(),
          selection: compact(s),
          lang,
          action,
          conversationId: current,
          range: rangeFor(s),
          includePortfolio,
          includePrevious,
          useProvider: model,
          target:
            model && config
              ? { provider: config.provider, endpoint: config.endpoint, model: config.model }
              : undefined,
        },
        handle.signal,
        (text) => append((old) => old + text),
      )
      const id = record.conversationId
      client.setQueryData<ChatRecord[]>(['ai', 'messages', id], (prior) =>
        [...(prior ?? []), record].slice(-100),
      )
      setCurrent(id)
      void client.invalidateQueries({ queryKey: ['ai', 'conversations'] })
      scrollNewest()
    } catch {
      ask(prompt)
      warn(
        handle.signal.aborted
          ? t('Generation stopped.', 'Pembuatan jawaban dihentikan.')
          : t('Request failed. Try again.', 'Permintaan gagal. Coba lagi.'),
      )
    } finally {
      controller.current = null
      pending('')
      append('')
    }
  }
  const section = (
    <section className={'ai-thread' + (full ? ' ai-full' : '')}>
      <div className="ai-bar">
        <span className="ai-market">
          {s.base}/{s.quote} · {s.interval}
        </span>
        <div className="ai-tools">
          {!busy && (
            <>
              <Icon label={t('New conversation', 'Percakapan baru')} action={newThread}>
                <MessageSquarePlus />
              </Icon>
              <Icon
                active={history}
                label={t('Conversation history', 'Riwayat percakapan')}
                action={() => {
                  setHistory(!history)
                  setConfirm(false)
                }}
              >
                <History />
              </Icon>
              {current && (
                <Icon
                  label={t('Clear conversation', 'Hapus percakapan')}
                  action={() => setConfirm(!confirm)}
                >
                  <Trash2 />
                </Icon>
              )}
            </>
          )}
          {!full && (
            <Icon label={t('Expand conversation', 'Perbesar percakapan')} action={() => setFull(true)}>
              <Maximize2 />
            </Icon>
          )}
          {!busy && (
            <Icon
              label={t('AI settings', 'Pengaturan AI')}
              action={() => {
                setFull(false)
                settings()
              }}
            >
              <Settings2 />
            </Icon>
          )}
        </div>
      </div>
      {confirm && current && (
        <div className="ai-confirm">
          <p>
            {t(
              'Delete this conversation and its local snapshots?',
              'Hapus percakapan dan data lokal terkait?',
            )}
          </p>
          <button className="btn" onClick={() => setConfirm(false)}>
            {t('Keep', 'Simpan')}
          </button>
          <button className="btn" disabled={remove.isPending} onClick={() => remove.mutate(current)}>
            {t('Delete', 'Hapus')}
          </button>
        </div>
      )}
      {history ? (
        <div className="ai-scroll ai-history">
          <h3>{t('Conversations for this market', 'Percakapan untuk pasar ini')}</h3>
          {!conversations.data ? (
            <Message error={conversations.error} />
          ) : (
            <>
              {conversations.data
                .filter((item) => same(item.selection, s))
                .map((item) => (
                  <button
                    key={item.id}
                    aria-pressed={current === item.id}
                    onClick={() => {
                      setCurrent(item.id)
                      setHistory(false)
                      include(false)
                      remember(false)
                      warn('')
                    }}
                  >
                    <b>{item.title}</b>
                    <small>
                      {provider(item.selection.provider)} · {stamp(item.updatedAt)}
                    </small>
                  </button>
                ))}
              {!conversations.data.some((item) => same(item.selection, s)) && (
                <p>
                  {t(
                    'No saved conversations for this market and interval.',
                    'Belum ada percakapan untuk pasar dan interval ini.',
                  )}
                </p>
              )}
            </>
          )}
          <button className="btn" onClick={() => setHistory(false)}>
            {t('Back to conversation', 'Kembali ke percakapan')}
          </button>
        </div>
      ) : (
        <div className="ai-scroll" ref={transcript}>
          {!current &&
            !busy &&
            (!starter.data ? (
              <Message error={starter.error} retry={starter.error ? () => starter.refetch() : undefined} />
            ) : (
              <>
                <Answer answer={starter.data} />
                <button
                  className="ai-link"
                  type="button"
                  disabled={starter.isFetching}
                  onClick={() => void starter.refetch()}
                >
                  <RefreshCw size={13} />
                  {t('Refresh summary', 'Perbarui ringkasan')}
                </button>
              </>
            ))}
          {current &&
            (!messages.data ? (
              <Message
                error={messages.error}
                retry={messages.error ? () => messages.refetch() : undefined}
              />
            ) : (
              messages.data.map((entry) => (
                <Answer
                  answer={entry}
                  key={entry.id}
                  regenerate={busy ? undefined : (r) => void send(r.prompt, r.snapshot.action)}
                />
              ))
            ))}
          {busy && (
            <article className="ai-answer">
              <div className="ai-prompt">{busy}</div>
              <div className="ai-progress" aria-live="polite">
                {stream || t('Checking available evidence…', 'Memeriksa data yang tersedia…')}
              </div>
            </article>
          )}
        </div>
      )}
      {warning && (
        <div className="ai-warning" role="status">
          {warning}
        </div>
      )}
      {!history && (
        <div className="ai-composer">
          {!config?.ready ? (
            <button
              className="ai-link"
              type="button"
              disabled={Boolean(busy)}
              onClick={() => {
                setFull(false)
                settings()
              }}
            >
              {t('Configure AI Provider', 'Atur penyedia AI')}
            </button>
          ) : (
            <label className="ai-option">
              <input
                type="checkbox"
                checked={useModel}
                disabled={Boolean(busy)}
                onChange={(e) => {
                  enable(e.target.checked)
                  include(false)
                  remember(false)
                }}
              />
              {provider(config.provider)} · {config.model}
            </label>
          )}
          {model && (
            <p className="ai-sub">
              {t(
                'Shares your prompt, selection and permitted data',
                'Mengirim pertanyaan, pilihan pasar, dan data yang diizinkan',
              )}{' '}
              · {config?.sources.join(', ') || '—'}
            </p>
          )}
          <button
            className="ai-action-toggle"
            type="button"
            aria-expanded={showActions}
            onClick={() => expand(!showActions)}
          >
            {t('Research actions', 'Tindakan riset')}
            <ChevronDown size={14} />
          </button>
          {showActions && (
            <div className="ai-actions">
              {(Object.keys(actions) as Action[]).map((action) => (
                <button
                  key={action}
                  disabled={Boolean(busy)}
                  type="button"
                  onClick={() => void send(t(...actions[action]), action)}
                >
                  {t(...actions[action])}
                </button>
              ))}
            </div>
          )}
          <label className="ai-option">
            <input
              type="checkbox"
              checked={includePortfolio}
              disabled={Boolean(busy)}
              onChange={(e) => include(e.target.checked)}
            />
            {model
              ? t('Share virtual portfolio once', 'Bagikan portofolio virtual sekali')
              : t('Include virtual portfolio once', 'Sertakan portofolio virtual sekali')}{' '}
            · {s.quote}
          </label>
          {model && current && (
            <label className="ai-option">
              <input
                type="checkbox"
                checked={includePrevious}
                disabled={Boolean(busy)}
                onChange={(e) => remember(e.target.checked)}
              />
              {t(
                'Share up to three previous questions once',
                'Bagikan hingga tiga pertanyaan sebelumnya sekali',
              )}
            </label>
          )}
          <form
            onSubmit={(e) => {
              e.preventDefault()
              void send(question, infer(question))
            }}
          >
            <textarea
              maxLength={3000}
              rows={2}
              placeholder={
                model
                  ? t('Ask about this market…', 'Tanya tentang pasar ini…')
                  : t('Choose a topic for a local summary…', 'Pilih topik untuk ringkasan lokal…')
              }
              disabled={Boolean(busy)}
              aria-label={t('Research question', 'Pertanyaan riset')}
              value={question}
              onChange={(e) => ask(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                  e.preventDefault()
                  e.currentTarget.form?.requestSubmit()
                }
              }}
            />
            {busy ? (
              <button
                type="button"
                className="btn"
                onClick={() => controller.current?.abort()}
                aria-label={t('Stop generation', 'Hentikan jawaban')}
              >
                <Square size={14} />
              </button>
            ) : (
              <button
                className="btn primary"
                disabled={!question.trim() || Boolean(current && !messages.data)}
                aria-label={t('Send', 'Kirim')}
              >
                <SendHorizontal size={15} />
              </button>
            )}
          </form>
        </div>
      )}
    </section>
  )
  return full ? (
    <Modal title="Tilikron Intelligence" wide close={() => setFull(false)}>
      {section}
    </Modal>
  ) : (
    section
  )
}

export default function Assistant(props: ViewProps) {
  const { base, quote, provider, interval, type } = props.selection
  return <Thread key={[base, quote, provider, interval, type, props.lang].join('/')} {...props} />
}
