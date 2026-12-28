import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { PlugZap } from 'lucide-react'
import type { ViewProps } from '@shared'
import type { ProviderStatus, Settings } from '../../../api/src/ai/contracts'
import { api, post } from '../api'
import { useL } from '../state'
import { Message } from '../ui'
import './intelligence.css'

const keys = {
  openai: 'OPENAI_API_KEY',
  openrouter: 'OPENROUTER_API_KEY',
  ollama: 'TILIKRON_OLLAMA_API_KEY',
  lmstudio: 'TILIKRON_LMSTUDIO_API_KEY',
  compatible: 'TILIKRON_AI_API_KEY',
}

function Setup({ saved }: { saved: ProviderStatus }) {
  const t = useL()
  const client = useQueryClient()
  const [state, set] = useState<Settings>({
    provider: saved.provider,
    endpoint: saved.endpoint,
    model: saved.model,
    enabled: saved.enabled,
  })
  const profile = saved.profiles.find((p) => p.provider === state.provider)!
  const save = useMutation({
    mutationFn: () => post<ProviderStatus>('/api/ai/providers', state),
    onSuccess: (result) => client.setQueryData(['ai', 'providers'], result),
  })
  const test = useMutation({
    mutationFn: () => post<{ models: string[]; modelListed: boolean | null }>('/api/ai/test', state),
  })
  const update = (next: Partial<Settings>) => {
    set({ ...state, ...next })
    save.reset()
    test.reset()
  }
  const available = profile.endpoints.includes(state.endpoint) && profile.key !== 'missing'
  return (
    <form
      className="ai-settings"
      onSubmit={(e) => {
        e.preventDefault()
        save.mutate()
      }}
    >
      <h3>{t('AI provider', 'Penyedia AI')}</h3>
      <p>
        {t(
          'Automated Summary runs locally. A model only receives data when you enable it and submit a request.',
          'Automated Summary berjalan secara lokal. Model baru menerima data ketika Anda mengaktifkannya dan mengirim permintaan.',
        )}
      </p>
      <label>
        {t('Provider', 'Penyedia')}
        <select
          value={state.provider}
          onChange={(e) => {
            const next = saved.profiles.find((p) => p.provider === e.target.value)!
            update({
              provider: next.provider,
              endpoint: next.endpoints[0] ?? '',
              model: next.provider === saved.provider ? saved.model : '',
              enabled: false,
            })
          }}
        >
          {saved.profiles.map((p) => (
            <option key={p.provider} value={p.provider}>
              {p.label}
            </option>
          ))}
        </select>
      </label>
      <label>
        {t('Server endpoint', 'Alamat server')}
        <select
          value={state.endpoint}
          disabled={profile.endpoints.length < 2}
          onChange={(e) => update({ endpoint: e.target.value })}
        >
          {profile.endpoints.map((p) => (
            <option key={p}>{p}</option>
          ))}
          {!profile.endpoints.length && (
            <option value="">{t('Add a server endpoint first', 'Tambahkan alamat di server')}</option>
          )}
        </select>
      </label>
      {state.provider === 'compatible' && (
        <p>
          {t(
            'Set the exact API base URL, including the version path, in the server environment and restart Tilikron.',
            'Tetapkan URL dasar API beserta versi dalam konfigurasi server, lalu mulai ulang Tilikron.',
          )}{' '}
          <code>TILIKRON_AI_BASE_URL</code>
        </p>
      )}
      <label>
        {t('Model ID', 'ID model')}
        <input
          value={state.model}
          type="text"
          list="ai-supported-models"
          required={state.enabled}
          maxLength={180}
          autoComplete="off"
          onChange={(e) => {
            set({ ...state, model: e.target.value })
            save.reset()
          }}
          placeholder={t('Enter an available model ID', 'Masukkan ID model yang tersedia')}
        />
        <datalist id="ai-supported-models">
          {test.data?.models.map((id) => (
            <option value={id} key={id} />
          ))}
        </datalist>
      </label>
      <p>
        {t('Server credential', 'Kredensial server')} ·{' '}
        <b>
          {profile.key === 'present'
            ? t('Configured', 'Tersedia')
            : profile.key === 'missing'
              ? t('Missing', 'Belum tersedia')
              : t('Optional', 'Opsional')}
        </b>{' '}
        · <code>{keys[state.provider]}</code>
      </p>
      <label className="ai-option">
        <input
          type="checkbox"
          checked={state.enabled}
          onChange={(e) => update({ enabled: e.target.checked })}
        />
        {t('Enable this model for new messages', 'Aktifkan model ini untuk pesan baru')}
      </label>
      <p>
        {t('Allowed sources for model context', 'Sumber yang boleh diteruskan ke model')} ·{' '}
        {saved.sources.join(', ') || t('None', 'Tidak ada')}.{' '}
        {t(
          'The assistant keeps other sources in the local summary. Portfolio access is optional per message.',
          'Asisten memakai sumber lain hanya dalam ringkasan lokal. Izin portofolio berlaku per pesan.',
        )}
      </p>
      {saved.offline && (
        <p>
          {t(
            'Remote requests are disabled in offline mode.',
            'Permintaan eksternal dinonaktifkan saat luring.',
          )}
        </p>
      )}
      <div className="ai-controls">
        <button
          type="button"
          className="btn"
          disabled={!available || test.isPending || save.isPending}
          onClick={() => test.mutate()}
        >
          <PlugZap size={14} />
          {test.isPending ? t('Testing…', 'Menguji…') : t('Test connection', 'Uji koneksi')}
        </button>
        <button
          className="btn primary"
          disabled={
            save.isPending || test.isPending || (state.enabled && (!available || !state.model.trim()))
          }
        >
          {t('Save configuration', 'Simpan konfigurasi')}
        </button>
      </div>
      {test.data && (
        <p role="status">
          {t('Model list received', 'Daftar model diterima')} · {test.data.models.length}.{' '}
          {state.model && !test.data.models.includes(state.model)
            ? t('This ID is not listed.', 'ID ini tidak tercantum.')
            : t('No text was generated.', 'Tidak ada teks yang dihasilkan.')}
        </p>
      )}
      {save.isSuccess && <p role="status">{t('Configuration saved.', 'Konfigurasi disimpan.')}</p>}
      {(test.isError || save.isError) && (
        <p role="alert">
          {t(
            'Check the provider, model ID, server credentials and network access.',
            'Periksa penyedia, ID model, kredensial server, dan akses jaringan.',
          )}
        </p>
      )}
    </form>
  )
}
export default function AISettings(_props: Pick<ViewProps, 'lang'>) {
  const q = useQuery({
    queryKey: ['ai', 'providers'],
    queryFn: () => api<ProviderStatus>('/api/ai/providers'),
    retry: false,
  })
  return q.data ? (
    <Setup saved={q.data} />
  ) : (
    <Message error={q.error} retry={q.error ? () => q.refetch() : undefined} />
  )
}
