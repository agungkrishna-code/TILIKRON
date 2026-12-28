import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { type Rule, alertTypes, type Alert, type AlertEvent } from '@shared/common'
import type { ViewProps } from '@shared'
import { Modal, Message } from './ui'
import { api, post } from './api'
import { notify, provider, stamp, useL } from './state'
import { useGet } from './markets'
import './forms.css'
export default function Alerts({ selection }: ViewProps) {
  const l = useL(),
    [edited, edit] = useState<Alert>(),
    [error, fail] = useState('')
  const rules = useGet<Alert[]>('/api/alerts', 15),
    history = useGet<AlertEvent[]>('/api/alerts/history', 15)
  const initial = { kind: 'above' as Rule['kind'], threshold: 0, cooldown: 30 }
  const { register, handleSubmit, reset, watch } = useForm({ defaultValues: initial })
  const labels = alertTypes.map((_, i) =>
    l(
      [
        'Price ≥',
        'Price ≤',
        '24h change % (signed)',
        'RSI 14 ≥',
        'RSI 14 ≤',
        'Relative volume ×',
        'OKX perpetual funding % (signed)',
      ][i],
      [
        'Harga ≥',
        'Harga ≤',
        'Perubahan 24j % (bertanda)',
        'RSI 14 ≥',
        'RSI 14 ≤',
        'Volume relatif ×',
        'Funding perpetual OKX % (bertanda)',
      ][i],
    ),
  )
  const s = edited?.selection ?? selection
  async function save(rule: Rule, id?: string) {
    try {
      const { selection, kind, threshold, cooldown, enabled } = rule
      await post('/api/alerts', { id, rule: { selection, kind, threshold, cooldown, enabled } })
      edit(undefined)
      reset(initial)
      fail('')
      void rules.refetch()
    } catch (e) {
      fail((e as Error).message)
    }
  }
  const [opt, change] = useState(localStorage.getItem('tilikron.notify') === 'yes')
  return (
    <Modal title={l('Local alerts', 'Peringatan lokal')}>
      <p className="muted">
        {l(
          'Keep the local server running. Conditions are checked every 15 seconds on fresh data. Signed negative thresholds trigger below the limit.',
          'Server lokal harus aktif. Data segar diperiksa tiap 15 detik. Ambang negatif terpicu saat nilainya lebih rendah.',
        )}
      </p>
      <form
        className="alertForm"
        onSubmit={handleSubmit((v) => save({ ...v, selection: s, enabled: true }, edited?.id))}
      >
        <b>
          {s.base}/{s.quote} · {provider(s.provider)} · {s.interval}
        </b>
        <select aria-label={l('Condition', 'Kondisi')} {...register('kind')}>
          {alertTypes.map((x, i) => (
            <option key={x} value={x}>
              {labels[i]}
            </option>
          ))}
        </select>
        {watch('kind') === 'funding' && <small>{s.base}/USDT · OKX perpetual</small>}
        <div className="row">
          <label>
            {l('Threshold', 'Ambang')}
            <input required step="any" type="number" {...register('threshold', { valueAsNumber: true })} />
          </label>
          <label>
            {l('Cooldown (min)', 'Jeda (menit)')}
            <input
              required
              type="number"
              min={1}
              max={10080}
              {...register('cooldown', { valueAsNumber: true })}
            />
          </label>
        </div>
        <button className="primary">
          {edited ? l('Update alert', 'Ubah peringatan') : l('Create alert', 'Buat peringatan')}
        </button>
        {edited && (
          <button
            type="button"
            onClick={() => {
              edit(undefined)
              reset(initial)
            }}
          >
            {l('Cancel', 'Batal')}
          </button>
        )}
      </form>
      {error && (
        <p role="alert" className="down">
          {error}
        </p>
      )}
      {'Notification' in window && (
        <button
          className="btn"
          onClick={async () => {
            if (!opt && (await Notification.requestPermission()) !== 'granted')
              return notify(l('Permission denied', 'Izin ditolak'))
            localStorage.setItem('tilikron.notify', opt ? 'no' : 'yes')
            change(!opt)
          }}
        >
          {opt
            ? l('Disable notifications', 'Matikan notifikasi')
            : l('Enable browser notifications', 'Aktifkan notifikasi peramban')}
        </button>
      )}
      {rules.data?.map((x) => (
        <div className="alertRow" key={x.id}>
          <b>
            {x.kind === 'funding'
              ? x.selection.base + '/USDT · OKX perpetual'
              : x.selection.base +
                '/' +
                x.selection.quote +
                ' · ' +
                x.selection.provider +
                ' · ' +
                x.selection.interval}
          </b>
          <p>
            {labels[alertTypes.indexOf(x.kind)]} {x.threshold} · {x.cooldown} min
          </p>
          <small>
            {x.note === 'paused' ? l('Paused · no fresh data', 'Dijeda · data tidak segar') : x.note}
          </small>
          <div className="row">
            <button onClick={() => save({ ...x, enabled: !x.enabled }, x.id)}>
              {x.enabled ? l('Disable', 'Matikan') : l('Enable', 'Aktifkan')}
            </button>
            <button
              onClick={() => {
                edit(x)
                reset({ threshold: x.threshold, cooldown: x.cooldown, kind: x.kind })
              }}
            >
              {l('Edit', 'Ubah')}
            </button>
            <button
              onClick={async () => {
                if (confirm(l('Delete alert?', 'Hapus peringatan?'))) {
                  await api('/api/alerts/' + x.id, { method: 'DELETE' })
                  void rules.refetch()
                }
              }}
            >
              {l('Delete', 'Hapus')}
            </button>
          </div>
        </div>
      ))}
      <h3>{l('History', 'Riwayat')}</h3>
      {history.data?.length ? (
        history.data.map((x) => (
          <div key={x.id}>
            {x.rule.selection.base} · {labels[alertTypes.indexOf(x.rule.kind)]} {x.rule.threshold} ·{' '}
            {x.value}
            <br />
            <small>
              {stamp(x.time)} ·{' '}
              <a href={x.source} target="_blank" rel="noreferrer">
                {x.rule.kind === 'funding'
                  ? 'OKX · ' + x.rule.selection.base + '/USDT perpetual'
                  : x.rule.selection.provider}
              </a>
            </small>
          </div>
        ))
      ) : (
        <Message error={history.error}>
          {l('No alerts triggered yet', 'Belum ada peringatan terpicu')}
        </Message>
      )}
    </Modal>
  )
}
