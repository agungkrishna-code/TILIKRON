import { Dialog } from 'radix-ui'
import { X, RefreshCw } from 'lucide-react'
import type { ReactNode } from 'react'
import type { Meta } from '@shared'
import { ui, useL, stamp, provider } from './state'
export function Icon({
  label,
  children,
  action,
  active,
  className = '',
}: {
  label: string
  children: ReactNode
  action: () => void
  active?: boolean
  className?: string
}) {
  return (
    <button
      type="button"
      className={'icon ' + className}
      title={label}
      aria-label={label}
      onClick={action}
      aria-pressed={active}
    >
      {children}
    </button>
  )
}
export function Modal({
  title,
  children,
  wide = false,
  close = () => ui({ modal: '' }),
}: {
  title: string
  children: ReactNode
  wide?: boolean
  close?: () => void
}) {
  const l = useL()
  return (
    <Dialog.Root
      open
      onOpenChange={(x) => {
        if (!x) close()
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay className="scrim" />
        <Dialog.Content aria-describedby={undefined} className={'modal ' + (wide ? 'wide' : '')}>
          <div className="modalTitle between">
            <Dialog.Title>{title}</Dialog.Title>
            <Dialog.Close aria-label={l('Close', 'Tutup')} className="icon">
              <X />
            </Dialog.Close>
          </div>
          <div className="modalBody">{children}</div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
export function Message({
  error,
  retry,
  children,
}: {
  error?: Error | null
  retry?: () => void
  children?: ReactNode
}) {
  const l = useL()
  return (
    <div className="message" role="status">
      {error?.message || children || (
        <div className="skeleton" role="progressbar" aria-label={l('Loading', 'Memuat')} />
      )}{' '}
      {retry && (
        <button className="btn" onClick={retry}>
          <RefreshCw />
          {l('Retry', 'Coba lagi')}
        </button>
      )}
    </div>
  )
}
export function Source({ meta }: { meta?: Meta }) {
  const l = useL()
  return meta ? (
    <div
      className="source"
      title={meta.quality + ' · ' + l('Retrieved', 'Diambil') + ' ' + stamp(meta.retrievedAt)}
    >
      <a href={meta.url} rel="noreferrer" target="_blank">
        {provider(meta.provider)}
      </a>{' '}
      · {meta.status} · {stamp(meta.observedAt)}
      {meta.reason && <div>{meta.reason}</div>}
    </div>
  ) : null
}
export function Spark({
  values,
  color = 'var(--accent)',
  h = 28,
  w = 100,
}: {
  values: number[]
  color?: string
  h?: number
  w?: number
}) {
  const low = Math.min(...values),
    span = Math.max(...values) - low || 1
  return values.length > 1 ? (
    <svg
      className="spark"
      width={w}
      height={h}
      viewBox={'0 0 ' + w + ' ' + h}
      aria-hidden="true"
      preserveAspectRatio="none"
    >
      <polyline
        fill="none"
        stroke={color}
        strokeWidth="1.5"
        strokeLinejoin="round"
        vectorEffect="non-scaling-stroke"
        points={values
          .map((x, i) => [(i * w) / (values.length - 1), (h - 4) * (1 - (x - low) / span) + 2].join(','))
          .join(' ')}
      />
    </svg>
  ) : null
}
export function Metric({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="metric between">
      <span>{label}</span>
      <b>{children}</b>
    </div>
  )
}
export function Coin({ base }: { base: string }) {
  const marks: Record<string, [string, string]> = {
    BTC: ['#f69a26', ''],
    ETH: ['#647ee5', '♦'],
    SOL: ['#243038', '≋'],
    XRP: ['#394351', 'X'],
    BNB: ['#e9b733', '◇'],
    DOGE: ['#bea04d', 'Ð'],
    ADA: ['#3068ce', 'A'],
    AVAX: ['#d64d53', '▲'],
    LINK: ['#345bd7', '⬡'],
    LTC: ['#62758f', 'Ł'],
    SUI: ['#3d88c3', 'S'],
    BCH: ['#28a882', '₿'],
    UNI: ['#c64686', 'U'],
  }
  const [bg, symbol] = marks[base] ?? ['#394351', base[0]]
  return (
    <span className={'coin ' + base} style={{ backgroundColor: bg }} aria-hidden="true">
      {base === 'BTC' ? (
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path
            fill="currentColor"
            fillRule="evenodd"
            d="M9 1h2v3h2V1h2v3.2c3 .5 4.6 1.9 4.6 4.3 0 1.5-.8 2.7-2.1 3.3 1.9.6 3 1.9 3 3.8 0 2.6-1.9 4-5.5 4.3V23h-2v-3h-2v3H9v-3H4v-2.5h2V6.5H4V4h5V1Zm1 5.7v4h2c2.4 0 3.6-.6 3.6-2 0-1.3-1.1-2-3.5-2H10Zm0 6.4v4.2h2.5c2.6 0 3.9-.7 3.9-2.1s-1.3-2.1-4-2.1H10Z"
          />
        </svg>
      ) : base === 'ETH' ? (
        <svg viewBox="0 0 16 22">
          <path fill="white" d="M8 0 1 11l7 4 7-4zM1 13l7 9 7-9-7 4z" />
          <path fill="#a8bdfc" d="M8 0v15l7-4zM8 17v5l7-9z" />
        </svg>
      ) : base === 'SOL' ? (
        <svg viewBox="0 0 18 16">
          <path fill="#67debe" d="M4 1H18l-3 3H1zM1 6h14l3 3H4zM4 11h14l-3 3H1z" />
        </svg>
      ) : (
        symbol
      )}
    </span>
  )
}
