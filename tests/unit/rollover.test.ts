import { it, expect } from 'vitest'
import { belongsTo, endOf } from '@shared/time'
const sample = {
  time: Date.UTC(2024, 1, 1) / 1000,
  closed: false,
  open: 100,
  high: 110,
  low: 90,
  close: 101,
  volume: 10,
}
it('a tick can only revise the open bar in its own half-open interval', () => {
  expect(belongsTo(sample, '15m', sample.time - 1)).toBe(false)
  expect(belongsTo(sample, '15m', sample.time)).toBe(true)
  expect(belongsTo(sample, '15m', sample.time + 899)).toBe(true)
  expect(belongsTo(sample, '15m', sample.time + 900)).toBe(false)
  expect(belongsTo({ ...sample, closed: true }, '15m', sample.time + 1)).toBe(false)
})
it('uses calendar month boundaries including leap days', () => {
  expect(endOf(sample.time, '1M')).toBe(Date.UTC(2024, 2, 1) / 1000)
})
