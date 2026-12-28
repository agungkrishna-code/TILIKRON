import { failure } from './universe'

export function invalid(issue = 'Invalid market data') {
  return failure(issue, 502)
}

export function obj(v: unknown): Record<string, unknown> {
  if (!v || typeof v !== 'object' || Array.isArray(v)) throw invalid()
  return v as Record<string, unknown>
}
export function list(v: unknown): unknown[] {
  if (!Array.isArray(v)) throw invalid()
  return v
}
export function label(v: unknown) {
  if (typeof v !== 'string' || !v.trim() || v.length > 128) throw invalid()
  return v
}
export function num(v: unknown) {
  if (
    typeof v !== 'number' &&
    (typeof v !== 'string' || !/^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i.test(v))
  )
    throw invalid()
  const n = Number(v)
  if (!Number.isFinite(n)) throw invalid()
  return n
}
export function nonnegative(v: unknown) {
  const n = num(v)
  if (n < 0) throw invalid()
  return n
}
export function positive(v: unknown) {
  const n = num(v)
  if (n <= 0) throw invalid()
  return n
}
export function nullable(v: unknown, parse = num): number | null {
  return v == null || v === '' ? null : parse(v)
}
export const millis = (v: unknown) => Math.floor(positive(v) / 1000)
export const iso = (v: unknown) => Math.floor(positive(Date.parse(label(v))) / 1000)
export const epoch = (v: unknown) => Math.floor(positive(v))

export function exchangeRows(provider: string, raw: unknown, symbol: string): unknown[] {
  switch (provider) {
    case 'kraken': {
      const root = obj(raw)
      if (list(root.error).length) throw invalid('Kraken reports an unavailable market')
      const result = obj(root.result)
      // Kraken aliases differ by asset, e.g. XXBTZUSD and XETHZUSD.
      const asset = Object.keys(result).find(
        (k) => k === symbol || k === 'X' + symbol.slice(0, -3) + 'ZUSD',
      )
      if (!asset) throw invalid('Kraken instrument mismatch')
      return list(result[asset])
    }
    case 'okx':
    case 'kucoin': {
      const root = obj(raw)
      if (root.code !== (provider === 'okx' ? '0' : '200000')) throw invalid('Exchange returned an error')
      return list(root.data)
    }
    default:
      return list(raw)
  }
}
export function pairResult(provider: string, raw: unknown, symbol: string) {
  if (provider === 'kraken') {
    const root = obj(raw)
    if (list(root.error).length) throw invalid('Kraken reports an unavailable market')
    const result = obj(root.result)
    return obj(result[symbol] ?? result['X' + symbol.slice(0, -3) + 'ZUSD'])
  }
  if (provider === 'okx') return obj(exchangeRows(provider, raw, symbol)[0])
  if (provider === 'kucoin') {
    const root = obj(raw)
    if (root.code !== '200000') throw invalid('KuCoin returned an error')
    return obj(root.data)
  }
  return obj(raw)
}
