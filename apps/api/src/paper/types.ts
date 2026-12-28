import type { Meta, Quote, Selection } from '@shared'

export type Side = 'buy' | 'sell'
export type Kind = 'limit' | 'market'
export type PaperSelection = Selection & { type: 'spot' }

// Quantities and monetary values travel as base-10 strings, including in exports.
export type OrderInput = {
  clientId: string
  accountId?: string
  selection: PaperSelection
  side: Side
  kind: Kind
  quantity: string
  limitPrice?: string
  feeBps: number
  slippageBps: number
}

export type PaperOrder = OrderInput & {
  id: string
  createdAt: number
  updatedAt: number
  state: 'open' | 'filled' | 'cancelled'
  reserved: string
}

export type PaperFill = {
  orderId: string
  selection: PaperSelection
  side: Side
  kind: Kind
  quantity: string
  limitPrice?: string
  feeBps: number
  slippageBps: number
  price: string
  gross: string
  fee: string
  slippage: string
  cashDelta: string
  realized: string
  bid: string
  ask: string
  source: Meta
  time: number
}

export type Position = {
  selection: PaperSelection
  quantity: string
  reserved: string
  available: string
  cost: string
  averageCost: string
  mark: string | null
  source: Meta | null
  value: string | null
  unrealized: string | null
}

export type PaperAccount = {
  id: string
  quote: Quote
  initial: string
  cash: string
  available: string
  reserved: string
  realized: string
  fees: string
  unrealized: string | null
  equity: string | null
  profit: string | null
  returnPct: string | null
  createdAt: number
}

export type EquityPoint = { time: number; equity: string; event: 'open' | 'fill' | 'mark' }

export type Portfolio = {
  simulated: true
  asOf: number
  quote: Quote
  account: PaperAccount | null
  positions: Position[]
  orders: PaperOrder[]
  fills: PaperFill[]
  history: EquityPoint[]
  fillCount: number
}

export type OrderResult = { order: PaperOrder; fill: PaperFill | null }
