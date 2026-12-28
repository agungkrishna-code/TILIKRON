import type { Feed } from '@shared'
import type { ChainTvl, Derivatives, GlobalData, OnChain, SentimentPoint, Source, TvlPoint } from './types'
import type { Network, Packet } from './network'
import { failure, now, universe } from './universe'
import {
  epoch,
  exchangeRows,
  invalid,
  iso,
  label,
  list,
  millis,
  nonnegative,
  nullable,
  num,
  obj,
  positive,
} from './validate'

function research<T>(
  provider: string,
  base: string,
  quality: string,
  raw: Packet,
  data: T,
  time?: number | null,
  perpetual = false,
  usd = false,
): Feed<T> {
  const observedAt = time ?? raw.observed ?? raw.received
  // Daily data and non-executable aggregate snapshots must never look like quotes.
  const fresh =
    perpetual && provider === 'okx' && !!time && time <= raw.received + 2 && raw.received - time < 45
  return {
    meta: {
      provider,
      base,
      quote: perpetual && !usd ? 'USDT' : 'USD',
      type: perpetual ? 'perpetual' : 'spot',
      observedAt,
      retrievedAt: raw.received,
      url: raw.url,
      status: fresh ? 'LIVE' : 'DELAYED',
      quality,
    },
    data,
  }
}
// Resolve the asset explicitly. Multiple coins can share a symbol, including wrapped assets.
const paprikaIds: Record<string, string> = {
  BTC: 'btc-bitcoin',
  ETH: 'eth-ethereum',
  SOL: 'sol-solana',
  XRP: 'xrp-xrp',
  BNB: 'bnb-binance-coin',
  TRX: 'trx-tron',
  HYPE: 'hype-hyperliquid',
  ZEC: 'zec-zcash',
  DOGE: 'doge-dogecoin',
  PEPE: 'pepe-pepe',
  NEAR: 'near-near-protocol',
  SUI: 'sui-sui',
  ADA: 'ada-cardano',
  LTC: 'ltc-litecoin',
  LINK: 'link-chainlink',
  UNI: 'uni-uniswap',
  WLD: 'wld-worldcoin',
  ENA: 'ena-ethena',
  AVAX: 'avax-avalanche',
  BCH: 'bch-bitcoin-cash',
}
export async function coinpaprika(net: Network, base: string, signal: AbortSignal) {
  if (!Object.hasOwn(paprikaIds, base)) throw failure('Unsupported aggregate asset')
  const id = paprikaIds[base]
  const p = await net.read('coinpaprika', 'https://api.coinpaprika.com/v1/tickers/' + id, signal)
  const r = obj(p.value)
  if (r.id !== id || r.symbol !== base) throw invalid('CoinPaprika asset mismatch')
  const quote = obj(obj(r.quotes).USD)
  const data = {
    last: positive(quote.price),
    changePct: nullable(quote.percent_change_24h),
    marketCap: nullable(quote.market_cap, nonnegative),
    volume: nullable(quote.volume_24h, nonnegative),
  }
  const time = iso(r.last_updated)
  if (time > p.received + 5) throw invalid('Aggregate time ahead of clock')
  return research('coinpaprika', base, 'CoinPaprika · aggregate USD · research only', p, data, time)
}
export async function globalData(net: Network, signal: AbortSignal): Promise<Feed<GlobalData>> {
  const p = await net.read('coinpaprika', 'https://api.coinpaprika.com/v1/global', signal)
  const r = obj(p.value)
  const data = {
    marketCap: positive(r.market_cap_usd),
    volume: nonnegative(r.volume_24h_usd),
    btcDominance: nonnegative(r.bitcoin_dominance_percentage),
    changePct: nullable(r.market_cap_change_24h),
  }
  if (data.btcDominance > 100) throw invalid()
  return research(
    'coinpaprika',
    'GLOBAL',
    'CoinPaprika · market aggregates in USD',
    p,
    data,
    epoch(r.last_updated),
  )
}
export async function sentiment(net: Network, signal: AbortSignal): Promise<Feed<SentimentPoint[]>> {
  const p = await net.read('alternative.me', 'https://api.alternative.me/fng/?limit=90', signal)
  const data = list(obj(p.value).data)
    .map((row) => {
      const r = obj(row)
      const value = nonnegative(r.value)
      if (value > 100) throw invalid()
      return { time: epoch(r.timestamp), value, label: label(r.value_classification) }
    })
    .sort((a, b) => b.time - a.time)
  if (!data.length) throw invalid()
  return research(
    'alternative.me',
    'BTC',
    'Alternative.me · Bitcoin Fear & Greed · daily',
    p,
    data,
    data[0].time,
  )
}
export async function defi(net: Network, signal: AbortSignal): Promise<Feed<ChainTvl[]>> {
  const p = await net.read('defillama', 'https://api.llama.fi/v2/chains', signal)
  const data = list(p.value)
    .map((item) => {
      const row = obj(item)
      return { name: label(row.name), tvl: nullable(row.tvl) }
    })
    .filter((r): r is ChainTvl => r.tvl !== null && r.tvl > 0)
    .sort((a, b) => b.tvl - a.tvl)
  if (!data.length) throw invalid()
  return research('defillama', 'DEFI', 'Chain TVL in USD · positive values · HTTP Date', p, data)
}
export async function tvlHistory(
  net: Network,
  chain: 'Ethereum' | 'Solana',
  signal: AbortSignal,
): Promise<Feed<TvlPoint[]>> {
  if (!['Ethereum', 'Solana'].includes(chain)) throw failure('Unsupported chain')
  const p = await net.read('defillama', 'https://api.llama.fi/v2/historicalChainTvl/' + chain, signal)
  const data = list(p.value)
    .map((item) => {
      const r = obj(item)
      return { time: epoch(r.date), tvl: nonnegative(r.tvl) }
    })
    .sort((a, b) => a.time - b.time)
  if (!data.length) throw invalid()
  return research(
    'defillama',
    chain === 'Ethereum' ? 'ETH' : 'SOL',
    chain + ' TVL in USD · daily',
    p,
    data,
    data.at(-1)!.time,
  )
}
const emptyChain: OnChain = {
  suggestedPerByte: null,
  averageFee: null,
  fastest: null,
  halfHour: null,
  hour: null,
  economy: null,
  minimum: null,
  hashrate: null,
  height: null,
  difficultyChange: null,
  remainingBlocks: null,
  progress: null,
  blockstreamFees: [],
  sources: [],
}
function source(p: Packet): Source {
  return { url: p.url, time: p.observed ?? p.received }
}
function blankToNull(p: Packet | undefined) {
  return p ? obj(p.value) : {}
}
export async function chainStats(net: Network, signal: AbortSignal): Promise<Feed<OnChain>> {
  const base = 'https://mempool.space/api/'
  const [fee, hash, height, difficulty, targets] = await Promise.all([
    ...[
      'v1/fees/recommended',
      'v1/mining/hashrate/1m',
      'blocks/tip/height',
      'v1/difficulty-adjustment',
    ].map((path) => net.read('mempool.space', base + path, signal).catch(() => undefined)),
    net.read('blockstream', 'https://blockstream.info/api/fee-estimates', signal).catch(() => undefined),
  ])
  const lead = fee ?? height ?? hash ?? difficulty ?? targets
  if (!lead) throw failure('Bitcoin network sources unavailable. Try Blockchair.', 503)
  const fees = blankToNull(fee),
    diff = blankToNull(difficulty),
    rate = blankToNull(hash)
  const data: OnChain = {
    ...emptyChain,
    fastest: nullable(fees.fastestFee, nonnegative),
    halfHour: nullable(fees.halfHourFee, nonnegative),
    hour: nullable(fees.hourFee, nonnegative),
    minimum: nullable(fees.minimumFee, nonnegative),
    economy: nullable(fees.economyFee, nonnegative),
    height: nullable(height?.value, positive),
    hashrate: nullable(rate.currentHashrate, positive),
    difficultyChange: nullable(diff.difficultyChange),
    remainingBlocks: nullable(diff.remainingBlocks, nonnegative),
    progress: nullable(diff.progressPercent, nonnegative),
    blockstreamFees: targets
      ? Object.entries(obj(targets.value))
          .map(([blocks, fee]) => ({ blocks: positive(blocks), satPerVbyte: nonnegative(fee) }))
          .sort((a, b) => a.blocks - b.blocks)
      : [],
    sources: [fee, hash, height, difficulty, targets].flatMap((p) => (p ? [source(p)] : [])),
  }
  return research(
    lead === targets ? 'blockstream' : 'mempool.space',
    'BTC',
    'Bitcoin network · fees in sat/vB · HTTP Date',
    lead,
    data,
  )
}
export async function blockchair(net: Network, signal: AbortSignal): Promise<Feed<OnChain>> {
  const p = await net.read('blockchair', 'https://api.blockchair.com/bitcoin/stats', signal)
  const r = obj(obj(p.value).data)
  const height = positive(r.best_block_height)
  const difficulty = nullable(r.difficulty, positive),
    next = nullable(r.next_difficulty_estimate, positive)
  // The current epoch begins with block 2016*k. The next adjustment is at 2016*(k+1).
  const data: OnChain = {
    ...emptyChain,
    height,
    hashrate: nullable(r.hashrate_24h, positive),
    difficultyChange: next && difficulty ? (next / difficulty - 1) * 100 : null,
    remainingBlocks: 2016 - (height % 2016),
    progress: (100 * ((height % 2016) + 1)) / 2016,
    suggestedPerByte: nullable(r.suggested_transaction_fee_per_byte_sat, nonnegative),
    averageFee: nullable(r.average_transaction_fee_24h, nonnegative),
    sources: [source(p)],
  }
  return research(
    'blockchair',
    'BTC',
    'Bitcoin · 24h hashrate · suggested sat/byte · latest block time',
    p,
    data,
    iso(label(r.best_block_time).replace(' ', 'T') + 'Z'),
  )
}
export async function derivatives(
  net: Network,
  base: string,
  signal: AbortSignal,
): Promise<Feed<Derivatives>> {
  if (!universe.includes(base)) throw failure('Unsupported derivative')
  const id = base + '-USDT-SWAP'
  const urls = [
    'public/funding-rate?instId=' + id,
    'public/open-interest?instType=SWAP&instId=' + id,
    'public/mark-price?instType=SWAP&instId=' + id,
    'market/index-tickers?instId=' + base + '-USDT',
    'public/funding-rate-history?instId=' + id + '&limit=50',
  ]
  const [funding, oi, mark, index, past] = await Promise.all(
    urls.map((path) =>
      net.read('okx', 'https://www.okx.com/api/v5/' + path, signal).catch(() => undefined),
    ),
  )
  const lead = funding ?? oi ?? mark ?? index
  if (!lead) throw failure('OKX perpetual data unavailable. Try CoinGecko.', 503)
  function one(p?: Packet, expected = id) {
    if (!p) return {}
    const row = obj(exchangeRows('okx', p.value, expected)[0])
    if (row.instId !== expected) throw invalid('Contract mismatch')
    return row
  }
  const f = one(funding),
    o = one(oi),
    m = one(mark),
    i = one(index, base + '-USDT')
  const fundingTime = nullable(f.fundingTime, millis),
    next = nullable(f.nextFundingTime, millis)
  const history = past
    ? exchangeRows('okx', past.value, id)
        .map((item) => {
          const row = obj(item)
          if (row.instId !== id) throw invalid('Historical contract mismatch')
          return { time: millis(row.fundingTime), rate: num(row.realizedRate || row.fundingRate) }
        })
        .filter((r) => r.time <= now())
        .sort((a, b) => b.time - a.time)
    : []
  const data: Derivatives = {
    symbol: id,
    fundingRate: nullable(f.fundingRate),
    fundingTime,
    intervalHours: fundingTime && next && next > fundingTime ? (next - fundingTime) / 3600 : null,
    openInterest: nullable(o.oi, nonnegative),
    openInterestUsd: nullable(o.oiUsd, nonnegative),
    mark: nullable(m.markPx, positive),
    last: null,
    index: nullable(i.idxPx, positive),
    history,
    sources: [funding, oi, mark, index, past].flatMap((p) => (p ? [source(p)] : [])),
  }
  return research(
    'okx',
    base,
    'OKX perpetual · predicted funding · OI in contracts',
    lead,
    data,
    nullable(f.ts ?? o.ts ?? m.ts ?? i.ts, millis),
    true,
  )
}
export async function coingecko(
  net: Network,
  base: string,
  signal: AbortSignal,
): Promise<Feed<Derivatives>> {
  if (!universe.includes(base)) throw failure('Unsupported derivative')
  const p = await net.read('coingecko', 'https://api.coingecko.com/api/v3/derivatives', signal)
  const symbol = base + 'USDT'
  const r = list(p.value)
    .map(obj)
    .find(
      (v) => v.exchange_id === 'binance_futures' && v.symbol === symbol && v.contract_type === 'perpetual',
    )
  if (!r) throw failure('Binance USDT perpetual not found on CoinGecko', 404)
  const funding = nullable(r.funding_rate)
  const data: Derivatives = {
    symbol,
    mark: null,
    last: nullable(r.price, positive),
    index: nullable(r.index, positive),
    fundingRate: funding === null ? null : funding / 100,
    fundingTime: null,
    intervalHours: null,
    history: [],
    openInterest: null,
    openInterestUsd: nullable(r.open_interest, nonnegative),
    sources: [source(p)],
  }
  return research(
    'coingecko',
    base,
    'Binance Futures via CoinGecko · last trade · funding interval unavailable',
    p,
    data,
    epoch(r.last_traded_at),
    true,
  )
}
export async function volatility(net: Network, base: string, signal: AbortSignal) {
  if (!['BTC', 'ETH'].includes(base)) throw failure('Historical volatility supports BTC and ETH')
  const p = await net.read(
    'deribit',
    'https://www.deribit.com/api/v2/public/get_historical_volatility?currency=' + base,
    signal,
  )
  const data = list(obj(p.value).result)
    .map((item) => {
      const [t, v] = list(item)
      return { time: millis(t), value: nonnegative(v) }
    })
    .sort((a, b) => a.time - b.time)
  if (!data.length) throw invalid()
  return research('deribit', base, 'Deribit · historical volatility', p, data, data.at(-1)!.time)
}
