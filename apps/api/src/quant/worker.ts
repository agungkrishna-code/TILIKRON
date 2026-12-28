import { parentPort, workerData } from 'node:worker_threads'
import type { Config, Row } from '../../../../packages/quant/contracts.ts'
import { upstream } from './opentape.ts'
import { calculate } from './performance.ts'

export type Job = { rows: Row[] } & (
  { type: 'forecast'; symbol: string; horizon: number; band: number } | { type: 'backtest'; config: Config }
)
const job: Job = workerData
try {
  const result =
    job.type === 'forecast'
      ? (await upstream).prediction(job.rows, job.horizon, job.band, job.symbol)
      : await calculate(job.config, job.rows)
  parentPort!.postMessage({ result })
} catch (error) {
  parentPort!.postMessage({ error: error instanceof Error ? error.message : 'Computation failed' })
}
