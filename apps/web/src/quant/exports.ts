import type { Run, StrategyResult } from '../../../../packages/quant/contracts'
import { names } from '../../../../packages/quant/contracts'
import { amount, percent, assumptions, rules, type L } from './format'

export function tradesCsv(r: StrategyResult) {
  const names = [
    'Entry UTC',
    'Exit UTC',
    'Entry fill',
    'Final fill',
    'Average exit',
    'Units',
    'Partial UTC',
    'Partial fill',
    'Partial units',
    'Fees',
    'Slippage',
    'Net PnL',
    'Return percent',
    'Held bars',
    'Exit reason',
  ]
  return [
    names,
    ...r.trades.map((t) => [
      t.entry,
      t.exit,
      t.priceIn,
      t.finalPrice,
      t.priceOut,
      t.units,
      t.partialDate,
      t.partialPrice,
      t.partialUnits,
      t.fees,
      t.slippage,
      t.profit,
      t.returnPct * 100,
      t.held,
      t.reason,
    ]),
  ]
    .map((row) => row.join(','))
    .join('\r\n')
}
export function equityCsv(run: Run, r: StrategyResult) {
  return [
    ['Bar UTC', 'Equity', 'Buy and hold', 'Drawdown percent'],
    ...r.curve.map((n, i) => [
      i ? run.dates[i - 1] : 'Opening balance',
      n,
      run.benchmark[i],
      r.drawdowns[i] * 100,
    ]),
  ]
    .map((row) => row.join(','))
    .join('\r\n')
}
export function report(run: Run, r: StrategyResult, l: L) {
  const { config: c, meta } = run
  const stats = (v: number) => amount(v, 2) + ' ' + meta.quote
  const title = `Tilikron Lab · ${names[r.id]} · ${c.symbol}/${meta.quote} · ${run.to}`
  const rows = run.results.map(
    (s) =>
      `| ${names[s.id]} | ${s.trades.length} | ${percent(s.net)} | ${percent(-s.drawdown)} | ${stats(s.profit)} |`,
  )
  const markdown = [
    '# ' + title,
    `${run.from} → ${run.to} UTC · ${meta.provider} · ${c.selection.interval} · ${c.mode} · ${meta.status}`,
    `${l('Calculated', 'Dihitung')} ${new Date(run.savedAt * 1000).toISOString()} · [${l('Source', 'Sumber')}](${meta.url})`,
    `${l('Market data retrieved', 'Data pasar diambil')} ${new Date(meta.retrievedAt * 1000).toISOString()} · SHA-256 ${run.fingerprint}`,
    rules(r.id, r.params, l),
    assumptions(c, l),
    `${l('Capital', 'Modal')} ${stats(c.capital)} · ${l('Allocation', 'Alokasi')} ${c.allocation}% · ${l('Fee', 'Biaya')} ${c.fee} bps · Slippage ${c.slippage} bps`,
    [
      l(
        '| Strategy | Trades | Return | Max drawdown | Net P&L |',
        '| Strategi | Transaksi | Imbal hasil | Drawdown maks. | Laba bersih |',
      ),
      '| --- | ---: | ---: | ---: | ---: |',
      ...rows,
    ].join('\n'),
    `${l('Final equity', 'Ekuitas akhir')} ${stats(r.metrics.final)} · ${l('Buy and hold', 'Beli dan tahan')} ${percent(r.hold)} · ${l('Excess', 'Selisih')} ${percent(r.metrics.excess)}`,
    `${l('Final 30% holdout', 'Uji terpisah 30% terakhir')} ${percent(r.evaluation.outSample.net)} · ${l('Double fee', 'Biaya ganda')} ${percent(r.evaluation.fees.net)} · ${l('One extra bar delay', 'Tunda satu candle')} ${percent(r.evaluation.delay.net)}`,
    l(
      'Historical simulation. This sample may have influenced the strategy. Results do not predict future performance.',
      'Simulasi historis. Sampel ini mungkin memengaruhi desain strategi. Hasilnya tidak memprediksi kinerja mendatang.',
    ),
  ].join('\n\n')
  return { title, markdown }
}
