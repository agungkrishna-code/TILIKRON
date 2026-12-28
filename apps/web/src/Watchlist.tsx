import { useState } from 'react'
import { ChevronDown, Plus, Search, Star, ArrowDownUp, PanelLeftClose, Check } from 'lucide-react'
import { DropdownMenu as Menu } from 'radix-ui'
import type { Selection, ViewProps } from '@shared'
import { archive, assets, symbols } from '@shared/common'
import { Coin, Icon, Modal, Spark } from './ui'
import { num, pct, set, tone, useL, useStore, ui, provider, notify } from './state'
import { useArchive, useTicker, useBreadth, type ArchiveRow } from './markets'
export const nameOf = (s: string) => assets[s as keyof typeof assets] ?? s
export function preferred(base: string, s: Selection, instruments: ViewProps['instruments']): Selection {
  if (!instruments.length || s.base === base) return { ...s, base }
  const exact = instruments.find(
    (r) =>
      r.base === base &&
      r.quote === s.quote &&
      r.provider === s.provider &&
      r.intervals.includes(s.interval),
  )
  return exact ? { ...s, base } : { ...archive(base), interval: s.interval }
}
function toggle(base: string) {
  const { list, lists } = useStore.getState()
  const current = lists[list] ?? []
  set({
    lists: {
      ...lists,
      [list]: current.includes(base) ? current.filter((b) => b !== base) : [...current, base],
    },
  })
}
function WatchRow({ base, item, p }: { base: string; item?: ArchiveRow; p: ViewProps }) {
  const s = p.selection,
    l = useL()
  const choice = preferred(base, s, p.instruments)
  const active = s.base === base
  const q = useTicker(choice, active || choice.provider !== 'binance')
  const batch = useBreadth(choice.provider === 'binance')
  const live = choice.provider === 'binance' ? batch.data?.find((x) => x.meta.base === base) : undefined
  const sameMarket = item?.meta.provider === choice.provider && item.meta.quote === choice.quote
  const row = (active || !live ? q.data : live) ?? live ?? (sameMarket ? item : undefined)
  const d = row?.data
  const [menu, show] = useState(false)
  const stars = useStore((v) => v.favorites)
  const toggleStar = () =>
    set({ favorites: stars.includes(base) ? stars.filter((x) => x !== base) : [...stars, base] })
  return (
    <div
      className={'watchrow ' + (active ? 'chosen' : '')}
      onContextMenu={(e) => {
        e.preventDefault()
        show(true)
      }}
    >
      <button
        className="quote"
        title={
          provider(choice.provider) +
          ' · ' +
          (row?.meta.status ?? '—') +
          ' · ' +
          (row ? new Date(row.meta.observedAt * 1000).toISOString() : '')
        }
        onClick={() => p.select(choice)}
        data-symbol={base + '/' + choice.quote}
        aria-current={active}
      >
        <Coin base={base} />
        <span className="asset">
          <b>{base}</b>{' '}
          <small>
            {choice.quote} <i className={'watchDot ' + row?.meta.status} title={row?.meta.status} />
          </small>
        </span>
        {sameMarket && item && (
          <span className="micro" title={l('24 historical daily closes', '24 penutupan harian historis')}>
            <Spark values={item.data.spark} color={active ? 'var(--accent)' : '#8396b0'} w={36} h={20} />
          </span>
        )}
        <span className="price">
          <b>{num(d?.last)}</b>
          <small className={tone(d?.changePct)}>{pct(d?.changePct)}</small>
        </span>
      </button>
      <Menu.Root open={menu} onOpenChange={show}>
        <Menu.Trigger
          aria-label={base + ' ' + l('options', 'opsi')}
          className={'star ' + (stars.includes(base) ? 'on' : '')}
        >
          <Star size={13} fill={stars.includes(base) ? 'currentColor' : 'none'} />
        </Menu.Trigger>
        <Menu.Portal>
          <Menu.Content className="popup">
            <Menu.Item onSelect={toggleStar}>
              {stars.includes(base) ? l('Unfavorite', 'Hapus favorit') : l('Favorite', 'Favorit')}
            </Menu.Item>
            <Menu.Item onSelect={() => toggle(base)}>
              {l('Remove from list', 'Hapus dari daftar')}
            </Menu.Item>
          </Menu.Content>
        </Menu.Portal>
      </Menu.Root>
    </div>
  )
}
export function Watchlist(p: ViewProps) {
  const { list, lists, favorites } = useStore(),
    l = useL(),
    archiveRows = useArchive()
  const [term, search] = useState(''),
    [stars, only] = useState(false),
    [asc, sort] = useState(false)
  const bases = (lists[list] ?? []).filter(
    (x) =>
      (!stars || favorites.includes(x)) && (x + ' ' + nameOf(x)).toLowerCase().includes(term.toLowerCase()),
  )
  if (asc) bases.sort()
  return (
    <div className="watchlist">
      <div className="panelHead between">
        <Menu.Root>
          <Menu.Trigger className="selector">
            {list === 'Markets' ? l('Watchlist', 'Pantauan') : list}
            <ChevronDown />
          </Menu.Trigger>
          <Menu.Portal>
            <Menu.Content className="popup">
              {Object.keys(lists).map((key) => (
                <Menu.Item key={key} onSelect={() => set({ list: key })}>
                  {key} {list === key && <Check />}
                </Menu.Item>
              ))}
              <Menu.Item
                onSelect={() => {
                  const key = prompt(l('List name', 'Nama daftar'))?.trim()
                  if (key && key.length <= 32 && !Object.hasOwn(lists, key) && key !== '__proto__')
                    set({ lists: { ...lists, [key]: [] }, list: key })
                }}
              >
                <Plus />
                {l('New list', 'Daftar baru')}
              </Menu.Item>
            </Menu.Content>
          </Menu.Portal>
        </Menu.Root>
        <div className="row tight">
          <Icon label={l('Add symbol', 'Tambah simbol')} action={() => ui({ modal: 'add' })}>
            <Plus />
          </Icon>
          <Icon
            className="desktopOnly"
            label={l('Hide watchlist', 'Sembunyikan pantauan')}
            action={() => set({ left: false })}
          >
            <PanelLeftClose />
          </Icon>
        </div>
      </div>
      <div className="watchTools row">
        <div className="field">
          <Search />
          <input
            aria-label={l('Filter watchlist', 'Cari pantauan')}
            value={term}
            onChange={(e) => search(e.target.value)}
            placeholder={l('Search assets', 'Cari aset')}
          />
        </div>
        <Icon label={l('Favorites', 'Favorit')} action={() => only(!stars)} active={stars}>
          <Star />
        </Icon>
      </div>
      <div className="watchColumns between">
        <button onClick={() => sort(!asc)} aria-pressed={asc}>
          {l('Symbol', 'Simbol')} <ArrowDownUp />
        </button>
        <span>{l('Price / Change', 'Harga / Perubahan')}</span>
      </div>
      <div className="watchItems">
        {bases.map((base) => (
          <WatchRow
            p={p}
            base={base}
            key={base}
            item={archiveRows.data?.find((x) => x.meta.base === base)}
          />
        ))}
        {!bases.length && (
          <button className="btn" onClick={() => ui({ modal: 'add' })}>
            + {l('Add asset', 'Tambah aset')}
          </button>
        )}
      </div>
      <div className="watchFoot">
        {l('Sparklines · 24 daily closes', 'Grafik kecil · 24 hari')}
        <br />
        OpenTape · {l('historical', 'historis')}
        <br />
        <i className="watchDot HISTORICAL" /> {l('Historical quote', 'Harga historis')}
      </div>
    </div>
  )
}
export function SymbolPicker({
  p,
  mode,
  onCompare,
}: {
  p: ViewProps
  mode: string
  onCompare?: (s: Selection | null) => void
}) {
  const l = useL(),
    [q, search] = useState(''),
    { lists, list } = useStore()
  const filtered = symbols.filter((x) => (x + ' ' + nameOf(x)).toLowerCase().includes(q.toLowerCase()))
  const [base, pick] = useState(p.selection.base)
  return (
    <Modal
      title={
        mode === 'add'
          ? l('Edit watchlist', 'Ubah pantauan')
          : mode === 'compare'
            ? l('Compare on left scale', 'Bandingkan di skala kiri')
            : l('Select market', 'Pilih pasar')
      }
    >
      <div className="field">
        <Search />
        <input
          autoFocus
          placeholder={l('Symbol or name', 'Simbol atau nama')}
          value={q}
          onChange={(e) => {
            search(e.target.value)
            const best = symbols.find((x) =>
              (x + ' ' + nameOf(x)).toLowerCase().includes(e.target.value.toLowerCase()),
            )
            if (best) pick(best)
          }}
        />
      </div>
      {mode === 'compare' && (
        <button
          className="btn"
          onClick={() => {
            onCompare?.(null)
            ui({ modal: '' })
          }}
        >
          {l('Clear comparison', 'Hapus perbandingan')}
        </button>
      )}
      {mode !== 'add' && (
        <div className="venueList">
          {p.instruments
            .filter((x) => x.base === base)
            .map((x) => (
              <button
                className="between"
                key={x.provider}
                onClick={() => {
                  const s = {
                    base,
                    quote: x.quote,
                    provider: x.provider,
                    type: x.type,
                    interval: p.selection.interval,
                  }
                  if (mode === 'compare') {
                    onCompare?.(s)
                    ui({ modal: '' })
                  } else p.select(s)
                }}
              >
                <b>
                  {base}/{x.quote}
                </b>
                {provider(x.provider)} · Spot
              </button>
            ))}
        </div>
      )}
      <div className="picker">
        {filtered.map((x) => (
          <button
            key={x}
            className="between"
            aria-pressed={mode === 'add' ? lists[list].includes(x) : base === x}
            onClick={() => {
              if (mode === 'add') {
                toggle(x)
                notify(x + ' · ' + list)
              } else pick(x)
            }}
          >
            <span className="row">
              <Coin base={x} />
              {x} <span className="muted">{nameOf(x)}</span>
            </span>
            {mode === 'add' && (lists[list].includes(x) ? <Check /> : <Plus />)}
          </button>
        ))}
      </div>
    </Modal>
  )
}
