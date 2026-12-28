import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import type { Execution, Outlook, RawResult, Row, Strategy } from '../../../../packages/quant/contracts.ts'

// OpenTape is vendored intact. Resolve disk paths at runtime so Node and the
// bundled API both load the same modules and import.meta.url-relative datasets.
type Venue = { name: string; quote: 'USD' | 'USDT'; docs: string }
type History = {
  history: (symbol: string, options: { offline: boolean }) => Promise<Row[]>
  coins: Record<string, string>
  venues: Record<string, Venue>
  venue: (symbol: string) => Venue
  verify: (rows: Row[]) => Row[]
}
type Strategies = {
  backtest: (rows: Row[], id: Strategy, config: Execution) => RawResult
  defaults: Execution
  bots: { id: Strategy; name: string; symbol: string; rules: string }[]
}
type Releases = { prediction: (rows: Row[], h: number, b: number, symbol: string, now?: number) => Outlook }
function vendor<T>(name: string): Promise<T> {
  return import(pathToFileURL(resolve('vendor/opentape/lab', name + '.mjs')).href)
}
export const upstream = Promise.all([
  vendor<History>('history'),
  vendor<Strategies>('strategies'),
  vendor<Releases>('releases'),
]).then(([history, strategies, releases]) => ({ ...history, ...strategies, ...releases }))
