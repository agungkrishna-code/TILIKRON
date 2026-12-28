import type { Config, Strategy, Trade, Parameters } from '../../../../packages/quant/contracts'
import { num } from '../state'
export type L = (en: string, id: string) => string
export const amount = (x: number | null, d?: number) =>
  x === null || !Number.isFinite(x) ? 'N/A' : num(x, d)
export const percent = (rate: number | null, signed = false, d = 2) =>
  rate === null || !Number.isFinite(rate)
    ? 'N/A'
    : (rate > 0 && signed ? '+' : '') + num(rate * 100, d) + '%'
export const sign = (v: number | null) => (v == null ? 'N/A' : (v > 0 ? '+' : '') + num(v, 2))
export const quantity = (x: number) =>
  amount(x, Math.max(2, Math.min(10, 5 - Math.floor(Math.log10(x || 1)))))
export function reason(t: Trade, l: L) {
  return t.reason === 'close stop'
    ? l('Close stop', 'Stop penutupan')
    : t.reason === 'signal'
      ? l('Signal', 'Sinyal')
      : l('End of test', 'Akhir uji')
}
export function timeframe(length: number, width: number) {
  const minutes = (length * width) / 60
  const d = Math.floor(minutes / 1440),
    h = Math.floor(minutes / 60) % 24,
    m = minutes % 60
  return [d ? d + 'd' : '', h ? h + 'h' : '', m ? m + 'm' : ''].filter(Boolean).join(' ')
}
export const strategyLabel = (id: Strategy, l: L) =>
  ({
    meridian: l('Momentum', 'Momentum'),
    channel: l('Channel breakout', 'Penembusan kanal'),
    nightweave: l('Mean reversion', 'Kembali ke rerata'),
    orbit: l('Trend following', 'Mengikuti tren'),
    pulse: l('Volume breakout', 'Lonjakan volume'),
    vector: l('Pullback', 'Koreksi harga'),
  })[id]
export function rules(id: Strategy, p: Parameters, l: L) {
  switch (id) {
    case 'meridian':
      return l(
        `Enter above SMA${p.trend} when the ${p.momentum}-bar log return exceeds √${p.momentum} × the standard deviation of ${p.deviation} log returns. Exit below the average or when momentum or dispersion reaches zero or lower.`,
        `Masuk di atas SMA${p.trend} saat imbal hasil log ${p.momentum} candle melebihi √${p.momentum} × deviasi standar ${p.deviation} imbal hasil log. Keluar di bawah rerata atau saat momentum atau dispersi mencapai nol atau kurang.`,
      )
    case 'channel':
      return l(
        `Enter on a close above the previous ${p.high} highs. Exit on a close below the previous ${p.low} lows. Both channels exclude the signal bar.`,
        `Masuk jika penutupan melampaui titik tertinggi ${p.high} candle sebelumnya. Keluar jika penutupan di bawah titik terendah ${p.low} candle sebelumnya. Kanal mengabaikan candle sinyal.`,
      )
    case 'nightweave':
      return l(
        `Enter below SMA${p.band} − 2 standard deviations while above SMA${p.trend}. Exit at or above SMA${p.band}, or after ${p.hold} bars held.`,
        `Masuk di bawah SMA${p.band} − 2 deviasi standar selama masih di atas SMA${p.trend}. Keluar di atau di atas SMA${p.band}, atau setelah ${p.hold} candle.`,
      )
    case 'orbit':
      return l(
        `Enter whenever SMA${p.fast} exceeds SMA${p.slow}. Exit at equality or below. No new crossover is required.`,
        `Masuk setiap kali SMA${p.fast} di atas SMA${p.slow}. Keluar saat sama atau lebih rendah. Tidak perlu persilangan baru.`,
      )
    case 'pulse':
      return l(
        `Enter above the previous ${p.breakout} highs on more than 1.5× the prior ${p.volume}-bar mean volume. Exit below SMA${p.exit} or after ${p.hold} bars.`,
        `Masuk di atas harga tertinggi ${p.breakout} candle sebelumnya saat volume melebihi 1,5× rerata ${p.volume} candle sebelumnya. Keluar di bawah SMA${p.exit} atau setelah ${p.hold} candle.`,
      )
    case 'vector':
      return l(
        `Enter when price crosses above SMA${p.reclaim} while SMA${p.fast} > SMA${p.slow}. Exit below SMA${p.fast} or when SMA${p.fast} ≤ SMA${p.slow}.`,
        `Masuk saat harga menembus SMA${p.reclaim} dari bawah dan SMA${p.fast} > SMA${p.slow}. Keluar di bawah SMA${p.fast} atau saat SMA${p.fast} ≤ SMA${p.slow}.`,
      )
  }
}
export function assumptions(c: Config, l: L) {
  const partial =
    c.exitMode === 'scale'
      ? l(
          ` The first high strictly above +${c.target}% sells ${c.trim}% once at the trigger, including on entry day.`,
          ` Saat harga tertinggi pertama melampaui +${c.target}%, jual ${c.trim}% sekali pada harga pemicu, termasuk pada candle masuk.`,
        )
      : l(' Hold all units until exit.', ' Tahan seluruh unit hingga keluar.')
  return l(
    `Spot only. Signals and the ${c.stop}% stop use closed candles. Orders fill at the next open and may gap through the stop.${partial} The last close liquidates any remainder. Costs apply per side.`,
    `Khusus spot. Sinyal dan stop ${c.stop}% memakai candle lengkap. Order dipenuhi saat pembukaan berikutnya dan bisa melewati stop.${partial} Sisa posisi dijual pada penutupan terakhir. Biaya berlaku di setiap sisi.`,
  )
}
