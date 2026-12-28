import { Worker } from 'node:worker_threads'
import { resolve } from 'node:path'
import type { Job } from './worker.ts'

export function invalid(message: string, statusCode = 400) {
  return Object.assign(new Error(message), { statusCode })
}

// Bound peak CPU and memory even when several charts request validation at once.
// A worker lives only for the calculation. The idle application has no pool.
const pending: (() => void)[] = []
let active = 0
export async function job<T>(input: Job) {
  if (active >= 2) {
    if (pending.length >= 8) throw invalid('Calculation queue busy. Please retry.', 503)
    await new Promise<void>((resolve) => pending.push(resolve))
  } else active++
  try {
    const worker = new Worker(resolve('apps/api/src/quant/worker.ts'), { workerData: input, execArgv: [] })
    try {
      return await new Promise<T>((resolve, reject) => {
        const timer = setTimeout(() => reject(invalid('Calculation timed out', 503)), 30000)
        worker.once('exit', () => {
          clearTimeout(timer)
          reject(invalid('Worker stopped', 503))
        })
        worker.once('error', reject)
        worker.once('message', (message) =>
          message.error ? reject(invalid(message.error)) : resolve(message.result),
        )
      })
    } finally {
      await worker.terminate()
    }
  } finally {
    const next = pending.shift()
    if (next) next()
    else active--
  }
}
