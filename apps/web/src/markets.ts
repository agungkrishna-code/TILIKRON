import { useEffect, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import {
  marketUrl,
  type Candle,
  type Feed,
  type MarketTicker,
  type Instrument,
  type Selection,
} from '@shared'
import { archive, same } from '@shared/common'
import { belongsTo } from '@shared/time'
import { api } from './api'
import { useStore, switchExchange, notify, provider } from './state'
export function useGet<T>(path: string, seconds = 0, enabled = true) {
  const visible = useStore((s) => s.visible)
  const online = useStore((s) => s.online)
  const q = useQuery({
    queryKey: [path],
    queryFn: ({ signal }) => api<T>(path, { signal }),
    refetchInterval: visible && seconds ? seconds * 1000 : false,
    enabled: enabled && visible,
    staleTime: Math.max(5000, seconds * 800),
    retry: false,
  })
  if (q.data && typeof q.data === 'object' && 'meta' in q.data) {
    const feed = q.data as Feed<unknown> & T
    if (
      feed.meta?.status === 'LIVE' &&
      (!online || q.isError || Date.now() / 1000 - feed.meta.retrievedAt > Math.max(15, seconds * 1.5))
    ) {
      return {
        ...q,
        data: {
          ...feed,
          meta: {
            ...feed.meta,
            status: online ? ('CACHED' as const) : ('OFFLINE' as const),
            reason: q.error?.message ?? 'Freshness window elapsed',
          },
        } as T,
      }
    }
  }
  return q
}
export type ArchiveRow = Feed<MarketTicker & { spark: number[] }>
export function useArchive() {
  return useGet<ArchiveRow[]>('/api/markets/archive')
}
export function useBreadth(enabled = true) {
  const refresh = useStore((v) => v.refresh)
  const q = useGet<Feed<MarketTicker>[]>('/api/research/breadth', Math.min(refresh, 12), enabled)
  const online = useStore((v) => v.online)
  if (q.data && (!online || q.isError))
    return {
      ...q,
      data: q.data.map((row) => ({
        ...row,
        meta: { ...row.meta, status: online ? ('CACHED' as const) : ('OFFLINE' as const) },
      })),
    }
  return q
}
export function useTicker(s: Selection, enabled = true) {
  const refresh = useStore((v) => v.refresh)
  const client = useQueryClient(),
    path = marketUrl(s)
  const q = useGet<Feed<MarketTicker>>(path, Math.min(refresh, 12), enabled)
  const meta = q.data?.meta
  useEffect(() => {
    if (meta?.status !== 'LIVE' || !enabled) return
    const expire = setTimeout(
      () =>
        client.setQueryData<Feed<MarketTicker>>([path], (old) =>
          old && old.meta.observedAt === meta.observedAt
            ? { ...old, meta: { ...old.meta, status: 'DELAYED' } }
            : old,
        ),
      Math.max(100, (meta.observedAt + 15) * 1000 - Date.now()),
    )
    return () => clearTimeout(expire)
  }, [meta, enabled, client, path])
  return q
}
export function useStream(s: Selection, enabled: boolean) {
  const client = useQueryClient(),
    visible = useStore((v) => v.visible),
    online = useStore((v) => v.online)
  const [connected, setConnected] = useState(false)
  const path = marketUrl(s)
  useEffect(() => {
    if (!enabled || !visible || !online) return
    let stop = false,
      ws: WebSocket | undefined,
      timer: ReturnType<typeof setTimeout>,
      beat: ReturnType<typeof setTimeout>,
      attempt = 0
    function connect() {
      const url = new URL('/api/stream', location.href)
      url.protocol = 'ws:'
      url.search = new URLSearchParams({ ...s }).toString()
      ws = new WebSocket(url)
      function reset() {
        clearTimeout(beat)
        beat = setTimeout(() => ws?.close(), 45000)
      }
      ws.onopen = reset
      ws.onmessage = (e) => {
        if (stop) return
        let row: Feed<MarketTicker>
        try {
          row = JSON.parse(e.data)
        } catch {
          return
        }
        if (
          row.meta?.provider !== s.provider ||
          row.meta.base !== s.base ||
          row.meta.quote !== s.quote ||
          row.meta.type !== s.type ||
          !(row.data?.last > 0)
        )
          return
        attempt = 0
        reset()
        setConnected(row.meta.status === 'LIVE' && row.meta.url.startsWith('wss:'))
        client.setQueryData<Feed<MarketTicker>>([path], (old) =>
          old && old.meta.observedAt > row.meta.observedAt ? old : row,
        )
      }
      ws.onclose = () => {
        clearTimeout(beat)
        if (!stop) {
          setConnected(false)
          timer = setTimeout(connect, Math.min(30000, 1000 * 2 ** attempt++) + Math.random() * 700)
        }
      }
    }
    connect()
    return () => {
      stop = true
      clearTimeout(beat)
      clearTimeout(timer)
      ws?.close()
      setConnected(false)
    }
  }, [s, enabled, client, path, online, visible])
  return connected
}
// A provider can answer HTTP successfully with historical data or a stale cache.
// Check both observations at handoff, after the slower of the two requests finishes.
async function probeMarket(s: Selection, signal: AbortSignal) {
  const [ticker, bars] = await Promise.all([
    api<Feed<MarketTicker>>(marketUrl(s), { signal }),
    api<Feed<Candle[]>>(marketUrl(s, 'candles'), { signal }),
  ])
  const now = Math.floor(Date.now() / 1000)
  const current = [ticker.meta, bars.meta].every(
    (m) =>
      m.status === 'LIVE' &&
      same({ ...m, interval: m.interval ?? s.interval }, s) &&
      m.observedAt >= now - 15 &&
      m.observedAt <= now + 2 &&
      m.retrievedAt >= now - 15 &&
      m.retrievedAt <= now + 2,
  )
  const last = bars.data.at(-1)
  if (
    !current ||
    !Number.isFinite(ticker.data.last) ||
    ticker.data.last <= 0 ||
    bars.meta.interval !== s.interval ||
    !last ||
    !belongsTo(last, s.interval, now)
  )
    throw new Error('No matching live price and chart')
  return { selection: s, ticker, bars }
}

function canSwitch(state: ReturnType<typeof useStore.getState>) {
  return state.auto && state.visible && state.online && !state.modal
}
export function useFallback(stale: boolean, instruments: Instrument[]) {
  const client = useQueryClient()
  const enabled = useStore(canSwitch)
  const s = useStore((v) => v.selection)
  const returnToBinance = useStore((v) => v.returnToBinance)
  useEffect(() => {
    if (!enabled || (!stale && !returnToBinance)) return
    // A healthy backup needs just one background check. If it fails too,
    // immediately try all compatible venues and keep the original target.
    const candidates = instruments
      .filter(
        (i) =>
          (stale || i.provider === 'binance') &&
          i.ticker &&
          i.base === s.base &&
          i.type === s.type &&
          i.quote === s.quote &&
          i.provider !== s.provider &&
          i.intervals.includes(s.interval),
      )
      .map((i) => ({ ...s, provider: i.provider }))
    if (!candidates.length) return

    const lifecycle = new AbortController()
    let retry: ReturnType<typeof setTimeout>
    let delay = stale ? 10000 : 15000
    async function attempt() {
      const round = new AbortController()
      const signal = AbortSignal.any([lifecycle.signal, round.signal, AbortSignal.timeout(12000)])
      let best: Awaited<ReturnType<typeof probeMarket>>
      try {
        best = await Promise.any(candidates.map((alt) => probeMarket(alt, signal)))
      } catch {
        if (!lifecycle.signal.aborted) {
          retry = setTimeout(attempt, delay)
          if (stale) delay = Math.min(60000, delay * 2)
        }
        return
      } finally {
        round.abort()
      }
      const state = useStore.getState()
      if (
        lifecycle.signal.aborted ||
        !canSwitch(state) ||
        state.selection !== s ||
        state.returnToBinance !== returnToBinance
      )
        return
      // Mount the new chart with the exact data that passed the checks. No second
      // fetch or stale chart from a previous visit in between.
      const { selection, ticker, bars } = best
      client.setQueryData([marketUrl(selection)], ticker)
      client.setQueryData([marketUrl(selection, 'candles')], bars)
      switchExchange(selection)
      const restored = returnToBinance && selection.provider === 'binance'
      const reason = restored
        ? state.lang === 'id'
          ? 'Binance pulih'
          : 'Binance restored'
        : state.lang === 'id'
          ? 'Beralih otomatis'
          : 'Automatic switch'
      notify(reason + ' · ' + provider(s.provider) + ' → ' + provider(selection.provider))
    }
    // Wait past the server's eight-second candle cache before probing recovery.
    if (stale) void attempt()
    else retry = setTimeout(attempt, 10000)
    return () => {
      lifecycle.abort()
      clearTimeout(retry)
    }
  }, [client, enabled, instruments, s, stale, returnToBinance])
}
export function useRows(s: Selection, enabled = true) {
  const path = marketUrl(s, 'candles')
  const refresh = useStore((v) => v.refresh)
  const rows = useGet<Feed<Candle[]>>(path, refresh, enabled)
  const bundled = archive(s.base)
  const backup = useGet<Feed<Candle[]>>(
    path + '&archive=1',
    0,
    enabled &&
      s.provider === bundled.provider &&
      s.quote === bundled.quote &&
      ['1D', '1W', '1M'].includes(s.interval) &&
      !rows.data,
  )
  return { ...rows, data: rows.data ?? backup.data }
}
