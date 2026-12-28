import type { Selection } from '@shared'

export type Lang = 'en' | 'id'
export const actions = [
  'chart',
  'trend',
  'compare',
  'sentiment',
  'volatility',
  'backtest',
  'forecast',
  'briefing',
  'missing',
  'risks',
] as const
export type Action = (typeof actions)[number]
export type Range = { from: number; to: number }
export type FactSet = {
  category: string
  provider: string
  url: string
  status: string
  observedAt: number
  retrievedAt: number
  values: Record<string, number | string | null>
  valuationProviders?: string[]
}
export type Evidence = {
  selection: Selection
  generatedAt: number
  action: Action
  range?: Range
  facts: FactSet[]
  missing: string[]
}
export type Summary = { markdown: string; snapshot: Evidence }
export const providerIds = ['openai', 'openrouter', 'ollama', 'lmstudio', 'compatible'] as const
export type ProviderId = (typeof providerIds)[number]
export type Settings = { provider: ProviderId; endpoint: string; model: string; enabled: boolean }
export type Profile = {
  provider: ProviderId
  label: string
  endpoints: string[]
  key: 'present' | 'missing' | 'optional'
}
export type ProviderStatus = Settings & {
  profiles: Profile[]
  ready: boolean
  sources: string[]
  offline: boolean
}
export type ChatRequest = {
  selection: Selection
  lang: Lang
  prompt: string
  action: Action
  conversationId?: string
  range?: Range
  includePortfolio?: boolean
  useProvider?: boolean
  includePrevious?: boolean
  target?: Pick<Settings, 'provider' | 'model' | 'endpoint'>
}
export type Conversation = { id: string; title: string; updatedAt: number; selection: Selection }
export type ChatRecord = Summary & {
  id: string
  conversationId: string
  time: number
  prompt: string
  lang: Lang
  mode: 'automated' | 'provider'
  provider?: ProviderId
  model?: string
  warning?: string
  shared: string[]
}
export type ChatEvent =
  | { type: 'delta'; text: string }
  | { type: 'done'; record: ChatRecord }
  | { type: 'error'; message: string }
