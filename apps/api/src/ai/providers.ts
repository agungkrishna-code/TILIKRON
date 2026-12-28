import { z } from 'zod'
import type { DatabaseSync } from 'node:sqlite'
import { providerIds, type Profile, type ProviderId, type Settings, type ProviderStatus } from './contracts'

export const fail = (message: string, statusCode = 400) => Object.assign(new Error(message), { statusCode })
// Reject recognizable keys and exact locally configured credentials in displayable fields.
export function sensitive(value: string) {
  return (
    /\b(?:sk-(?:proj-|or-v1-)?[A-Za-z0-9_-]{14,}|Bearer\s+\S{10,})/i.test(value) ||
    providerIds.some((provider) => {
      const secret = token(provider)
      return secret.length > 4 && value.includes(secret)
    })
  )
}
export const configSchema = z.strictObject({
  provider: z.enum(providerIds),
  endpoint: z.string().max(300),
  model: z
    .string()
    .trim()
    .max(180)
    .regex(/^[\w.:/+@_-]*$/)
    .refine((value) => !sensitive(value), 'Enter a model ID.'),
  enabled: z.boolean(),
})
const defaults: Record<ProviderId, { name: string; base: string; key: string; required: boolean }> = {
  openai: { name: 'OpenAI', base: 'https://api.openai.com/v1', key: 'OPENAI_API_KEY', required: true },
  openrouter: {
    name: 'OpenRouter',
    base: 'https://openrouter.ai/api/v1',
    key: 'OPENROUTER_API_KEY',
    required: true,
  },
  ollama: {
    name: 'Ollama',
    base: 'http://127.0.0.1:11434/v1',
    key: 'TILIKRON_OLLAMA_API_KEY',
    required: false,
  },
  lmstudio: {
    name: 'LM Studio',
    base: 'http://127.0.0.1:1234/v1',
    key: 'TILIKRON_LMSTUDIO_API_KEY',
    required: false,
  },
  compatible: { name: 'OpenAI-compatible', base: '', key: 'TILIKRON_AI_API_KEY', required: false },
}
export const clock = () => Math.floor(Date.now() / 1000)
export const token = (provider: ProviderId) => process.env[defaults[provider].key]?.trim() || ''
export function endpoint(raw: string, local = false) {
  if (!raw || raw.length > 300 || sensitive(raw)) return ''
  try {
    const url = new URL(raw)
    const loopback = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)
    if (url.username || url.password || url.search || url.hash || !/^\/[\w./-]*$/.test(url.pathname))
      return ''
    if (local && !loopback) return ''
    if (url.protocol !== 'https:' && !(loopback && url.protocol === 'http:')) return ''
    return url.href.replace(/\/+$/, '')
  } catch {
    return ''
  }
}

function profiles(): Profile[] {
  return providerIds.map((provider) => {
    const d = defaults[provider]
    const raw =
      provider === 'compatible'
        ? process.env.TILIKRON_AI_BASE_URL
        : provider === 'ollama'
          ? process.env.TILIKRON_OLLAMA_BASE_URL
          : provider === 'lmstudio'
            ? process.env.TILIKRON_LMSTUDIO_BASE_URL
            : undefined
    const base = raw === undefined ? d.base : endpoint(raw, provider !== 'compatible')
    return {
      provider,
      label: d.name,
      endpoints: base ? [base] : [],
      key: token(provider) ? 'present' : d.required ? 'missing' : 'optional',
    }
  })
}
function permittedSources() {
  const allowed = [
    'coinpaprika',
    'coinbase',
    'kraken',
    'bitstamp',
    'binance',
    'okx',
    'kucoin',
    'alternative.me',
    'coingecko',
  ]
  const env = (process.env.TILIKRON_AI_MARKET_SOURCES ?? 'coinpaprika')
    .split(',')
    .map((x) => x.trim().toLowerCase())
  return allowed.filter((p) => env.includes(p))
}
export function status(db: DatabaseSync, requested?: Settings): ProviderStatus {
  const options = profiles()
  const saved = db.prepare('SELECT body FROM ai_settings WHERE id=1').get()
  const input = requested ?? (saved ? configSchema.parse(JSON.parse(String(saved.body))) : null)
  const provider =
    input?.provider ?? z.enum(providerIds).safeParse(process.env.TILIKRON_AI_PROVIDER).data ?? 'openai'
  const profile = options.find((p) => p.provider === provider)!
  const endpoint = input?.endpoint ?? profile.endpoints[0] ?? ''
  const model = input?.model ?? configSchema.shape.model.safeParse(process.env.TILIKRON_AI_MODEL).data ?? ''
  const enabled = input?.enabled ?? false
  const offline =
    process.env.TILIKRON_OFFLINE === '1' &&
    !['localhost', '127.0.0.1', '[::1]'].includes(endpoint ? new URL(endpoint).hostname : '')
  const ready =
    enabled &&
    !offline &&
    Boolean(model) &&
    profile.key !== 'missing' &&
    profile.endpoints.includes(endpoint)
  return {
    provider,
    endpoint,
    model,
    enabled,
    ready,
    offline,
    profiles: options,
    sources: permittedSources(),
  }
}
export function validateProfile(db: DatabaseSync, body: unknown, testing = false) {
  const s = configSchema.parse(body)
  const profile = profiles().find((p) => p.provider === s.provider)!
  if (!profile.endpoints.includes(s.endpoint) && (s.endpoint || testing || s.enabled))
    throw fail('Select a server-approved endpoint.')
  if ((testing || s.enabled) && profile.key === 'missing')
    throw fail('Set provider credentials on the local server first.')
  if (!testing && s.enabled && !s.model) throw fail('Enter a model ID.')
  return status(db, s)
}
export function auth(provider: ProviderId): Record<string, string> {
  const secret = token(provider)
  return secret ? { Authorization: 'Bearer ' + secret } : {}
}

export async function testProvider(config: ProviderStatus, request: typeof fetch = fetch) {
  if (config.offline) throw fail('Offline mode prevents a remote connection test.', 503)
  try {
    const response = await request(config.endpoint + '/models', {
      headers: new Headers({ ...auth(config.provider), Accept: 'application/json' }),
      redirect: 'error',
      credentials: 'omit',
      signal: AbortSignal.timeout(12000),
    })
    if (!response.ok) throw fail('Model list returned HTTP ' + response.status, 502)
    const payload = z
      .object({ data: z.array(z.object({ id: z.string() })) })
      .safeParse(await response.json())
    if (!payload.success) throw fail('Invalid model list.', 502)
    const models = payload.data.data
      .map((m) => m.id)
      .filter((x) => x && configSchema.shape.model.safeParse(x).success)
      .slice(0, 1500)
    return { reachable: true, models, modelListed: config.model ? models.includes(config.model) : null }
  } catch (error) {
    if (error instanceof Error && 'statusCode' in error) throw error
    throw fail('The configured model endpoint did not respond.', 502)
  }
}
