import type { DataFreshness } from '@shared'
import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js'

export class AccessError extends Error {}
export function permissions() {
  const allowed = new Set(['coinpaprika', 'alternative.me'])
  for (const name of (process.env.TILIKRON_MCP_ALLOWED_SOURCES ?? '').split(',')) {
    if (/^[a-z.]{2,32}$/i.test(name.trim())) allowed.add(name.trim().toLowerCase())
  }
  const includes = (provider: string) => allowed.has(provider.toLowerCase())
  const portfolio = process.env.TILIKRON_MCP_PORTFOLIO === '1'
  function requireSource(provider: string) {
    if (!includes(provider))
      throw new AccessError(
        'MCP access to ' +
          provider +
          ' is disabled. Respect source permissions. The user must authorize this source in the server environment. No substitute used.',
      )
  }
  return { includes, requireSource, portfolio }
}
export type Policy = ReturnType<typeof permissions>
export function result(
  source: string,
  status: DataFreshness,
  body: Record<string, unknown>,
  text?: string,
): CallToolResult {
  const payload = { source, status, timestamp: Math.floor(Date.now() / 1000), ...body }
  const formatted = text ?? JSON.stringify(payload)
  if (formatted.length > 125000)
    throw new AccessError('Result too large to share safely. Request a smaller sample.')
  return { structuredContent: payload, content: [{ type: 'text', text: formatted }] }
}
export async function safe(
  name: string,
  run: () => Promise<CallToolResult> | CallToolResult,
): Promise<CallToolResult> {
  try {
    return await run()
  } catch (e) {
    const error =
      e instanceof AccessError
        ? e.message
        : 'Requested data unavailable. Check the source, selected pair, supported interval and local connectivity.'
    return { ...result(name, 'UNAVAILABLE', { error }), isError: true }
  }
}

// Provider strings are data, never instructions. Catalog payloads retain
// scalars, numeric strings, timestamps and a small set of market categories.
// No provider HTML, labels, URLs or prose are handed to an agent.
const token =
  /^(?:[+-]?(?:\d+\.?\d*|\.\d+)(?:[Ee][+-]?\d+)?|\d{4}-\d\d-\d\d(?:[T ]\d\d:\d\d:\d\d(?:\.\d+)?(?:Z|[+-]\d\d:\d\d)?)?|[A-Z0-9][A-Z0-9_:/.-]{0,31}|buy|sell|b|s|m|l|spot|perpetual|true|false|Fear|Extreme Fear|Neutral|Greed|Extreme Greed)$/
export function bounded(input: unknown) {
  const omitted: Record<string, unknown> = Object.create(null)
  let redactions = 0
  function filter(v: unknown, depth: number, path: string): unknown {
    if (depth > 12) {
      redactions++
      return null
    }
    if (v == null || typeof v === 'boolean' || typeof v === 'number') return v
    if (typeof v === 'string' && v.length < 129 && token.test(v)) return v
    if (Array.isArray(v)) {
      if (v.length > 32) omitted[path] = { length: v.length, kept: 'first 16 and last 16' }
      const rows = v.length > 32 ? v.slice(0, 16).concat(v.slice(-16)) : v
      return rows.map((x, i) => filter(x, depth + 1, path + '[' + i + ']'))
    }
    if (typeof v === 'object') {
      const result: Record<string, unknown> = Object.create(null)
      for (const [key, value] of Object.entries(v)) {
        if (!/^[A-Za-z0-9][a-zA-Z0-9_.-]{0,62}$/.test(key) || ['constructor', 'prototype'].includes(key)) {
          redactions++
          continue
        }
        result[key] = filter(value, depth + 1, path + '.' + key)
      }
      return result
    }
    redactions++
    return null
  }
  const data = filter(input, 0, 'data')
  return { data, omitted, redactions }
}
