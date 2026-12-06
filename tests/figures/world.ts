/**
 * Larchwood's invented daily numbers (docs/design/demo-world.md, "Figures for the demo"). Every
 * value is a pure function of its day and its cell: a market's size, fixed shares per product,
 * channel and platform, a weekly pattern, two seasons, a gentle trend, and noise from a seeded
 * integer hash of (day, cell, stream). No random stream is drawn in order, so adding a day, a
 * market or a column never moves another number. Only + - * / and integer hashing are used, never
 * Math.sin or Math.exp, so the same day gives the same bytes on every machine.
 *
 * The story facts are not here: effects.ts writes them over these numbers, and table.ts builds the
 * columns. Nothing here is real data.
 */

export const SEED = 20_261_007

/** The first day of data. The last is the day before the day asked on. */
export const FIRST_DAY = '2025-01-01'

const DAY_MS = 86_400_000

/** Days since 1 January 1970 (UTC) for a YYYY-MM-DD day. */
export function dayNumber(day: string): number {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(day)
  if (!match) throw new Error(`"${day}" is not a day: write it as YYYY-MM-DD.`)
  const [year, month, date] = [Number(match[1]), Number(match[2]), Number(match[3])]
  const at = Date.UTC(year, month - 1, date)
  if (new Date(at).getUTCDate() !== date) throw new Error(`"${day}" is not a day of the calendar.`)
  return at / DAY_MS
}

/** The YYYY-MM-DD day of a day number. */
export const isoDay = (n: number) => new Date(n * DAY_MS).toISOString().slice(0, 10)

/** 0 for Sunday to 6 for Saturday. 1 January 1970 was a Thursday. */
export const weekday = (n: number) => (n + 4) % 7

/** The Monday-to-Sunday week a day falls in, as a number. */
export const weekOf = (n: number) => Math.floor((n + 3) / 7)

/** The first day of the day's month, as a day number. */
export function monthOf(n: number): number {
  const date = new Date(n * DAY_MS)
  return Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), 1) / DAY_MS
}

/** A number in [0, 1) from the seed, two coordinates and a stream: the same inputs, the same number. */
export function unit(a: number, b: number, stream: number): number {
  const mix = (h: number) => {
    h = Math.imul(h ^ (h >>> 16), 0x85ebca6b)
    h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35)
    return (h ^ (h >>> 16)) >>> 0
  }
  let h = mix(SEED ^ Math.imul(a + 0x632be5ab, 0x9e3779b1))
  h = mix(h ^ Math.imul(b + 0x7f4a7c15, 0x85ebca77))
  h = mix(h ^ Math.imul(stream + 0x165667b1, 0xc2b2ae3d))
  return h / 4_294_967_296
}

/** 1 plus or minus `width`, evenly. */
const noise = (a: number, b: number, stream: number, width: number) =>
  1 + width * (2 * unit(a, b, stream) - 1)

// The twelve markets in the demo's order (demo-world.md, section 6), with invented sizes: paid
// orders a day, the value of a paid order in euros, the share of orders placed in a store (Norway
// has no stores), the discount rate on full price, VAT as a share of what was paid, the on-time
// shipping rate, sign-ups a day, conversion, marketing spend a day in euros, return on paid media,
// customer lifetime value in euros and the share of last month's customers who buy again.
export const markets = [
  ['norway', 210, 104, 0, 0.08, 0.2, 0.95, 70, 0.34, 2600, 4.2, 410, 0.36],
  ['spain', 520, 71, 0.32, 0.1, 0.174, 0.93, 150, 0.31, 4200, 4.8, 290, 0.33],
  ['poland', 380, 66, 0.3, 0.09, 0.187, 0.92, 120, 0.29, 2500, 5.1, 240, 0.31],
  ['france', 900, 92, 0.36, 0.09, 0.167, 0.95, 240, 0.33, 9800, 4.5, 380, 0.35],
  ['germany', 1250, 98, 0.34, 0.08, 0.16, 0.96, 300, 0.35, 13_500, 4.6, 420, 0.37],
  ['united_kingdom', 1050, 95, 0.33, 0.1, 0.167, 0.94, 280, 0.34, 12_000, 4.4, 400, 0.36],
  ['netherlands', 480, 90, 0.28, 0.08, 0.174, 0.95, 130, 0.34, 5200, 4.7, 370, 0.35],
  ['italy', 610, 84, 0.35, 0.11, 0.18, 0.92, 160, 0.3, 6100, 4.3, 330, 0.32],
  ['canada', 430, 101, 0.25, 0.07, 0.12, 0.91, 120, 0.32, 4800, 4, 390, 0.34],
  ['united_states', 1600, 108, 0.22, 0.09, 0.07, 0.93, 420, 0.33, 21_000, 4.1, 450, 0.35],
  ['sweden', 350, 99, 0.3, 0.08, 0.2, 0.96, 100, 0.35, 3600, 4.6, 400, 0.37],
  ['mexico', 300, 63, 0.38, 0.12, 0.14, 0.89, 95, 0.28, 2200, 5.3, 210, 0.29],
].map(
  ([
    id,
    orders,
    value,
    stores,
    discount,
    vat,
    onTime,
    signups,
    conversion,
    spend,
    roas,
    clv,
    repeat,
  ]) => ({
    id: id as string,
    orders: orders as number,
    value: value as number,
    stores: stores as number,
    discount: discount as number,
    vat: vat as number,
    onTime: onTime as number,
    signups: signups as number,
    conversion: conversion as number,
    spend: spend as number,
    roas: roas as number,
    clv: clv as number,
    repeat: repeat as number,
  }),
)

// The four product groups: share of orders, value of an order against the market's, units in an
// order, the share sent back, gross margin, and the season by month (January first), spring and
// summer for camping and climbing, autumn and winter for clothing.
export const products = [
  {
    id: 'footwear',
    share: 0.34,
    value: 1.1,
    units: 1.3,
    returns: 0.14,
    margin: 0.46,
    season: [0.92, 0.9, 0.98, 1.05, 1.08, 1.06, 1.02, 1, 1.06, 1.02, 1.08, 1.16],
  },
  {
    id: 'clothing',
    share: 0.38,
    value: 0.82,
    units: 2.4,
    returns: 0.17,
    margin: 0.52,
    season: [1.12, 1, 0.94, 0.9, 0.86, 0.82, 0.8, 0.86, 0.98, 1.12, 1.26, 1.38],
  },
  {
    id: 'camping',
    share: 0.16,
    value: 1.45,
    units: 1.6,
    returns: 0.06,
    margin: 0.41,
    season: [0.55, 0.6, 0.8, 1.05, 1.3, 1.55, 1.6, 1.4, 1, 0.72, 0.62, 0.7],
  },
  {
    id: 'climbing',
    share: 0.12,
    value: 1.25,
    units: 1.8,
    returns: 0.07,
    margin: 0.44,
    season: [0.7, 0.75, 0.9, 1.1, 1.25, 1.3, 1.3, 1.25, 1.1, 0.9, 0.75, 0.75],
  },
]

// How customers first came to us: share of orders and of sign-ups, share of marketing spend, and
// whether the spend is paid media.
export const channels = [
  { id: 'marketplace', share: 0.22, spend: 0.18, paidMedia: true },
  { id: 'paid_search', share: 0.3, spend: 0.46, paidMedia: true },
  { id: 'email', share: 0.18, spend: 0.08, paidMedia: false },
  { id: 'organic', share: 0.3, spend: 0.28, paidMedia: false },
]

// Where the order was placed. A store order has no platform (null in the data), the last cell.
export const platforms = [
  { id: 'web', share: 0.55 },
  { id: 'ios', share: 0.27 },
  { id: 'android', share: 0.18 },
]
export const STORE = platforms.length

/** Orders a weekday brings, Sunday first: online, and in a store. */
const weekly = {
  online: [1.08, 1.06, 1, 0.98, 0.96, 0.93, 0.99],
  store: [0.55, 0.85, 0.9, 0.95, 1, 1.2, 1.55],
}

/** The cells of a grain, and the markets, products, channels and platforms of each. */
export type Grain = 'order' | 'market_channel' | 'market'

export const grainSize: Record<Grain, number> = {
  order: markets.length * products.length * channels.length * (platforms.length + 1),
  market_channel: markets.length * channels.length,
  market: markets.length,
}

/** An order cell's parts: market, product, channel and platform (STORE for a store order). */
export function orderCell(cell: number) {
  const places = platforms.length + 1
  return {
    market: Math.floor(cell / (products.length * channels.length * places)),
    product: Math.floor(cell / (channels.length * places)) % products.length,
    channel: Math.floor(cell / places) % channels.length,
    platform: cell % places,
  }
}

export const marketChannelCell = (cell: number) => ({
  market: Math.floor(cell / channels.length),
  channel: cell % channels.length,
})

/** The season of a product on a day: the months' values joined by straight lines. */
export function season(product: number, n: number): number {
  const date = new Date(n * DAY_MS)
  const month = date.getUTCMonth()
  const days = new Date(Date.UTC(date.getUTCFullYear(), month + 1, 0)).getUTCDate()
  // Each month's value sits at its middle; between two middles the line runs straight.
  const at = month + (date.getUTCDate() - 0.5) / days - 0.5
  const from = Math.floor(at)
  const values = products[product]!.season
  const a = values[(from + 12) % 12]!
  const b = values[(from + 13) % 12]!
  return a + (b - a) * (at - from)
}

/** The gentle growth: 5 percent a year from the first day. */
export const trend = (n: number) => 1 + (0.05 * (n - dayNumber(FIRST_DAY))) / 365

// Noise streams: one per kind of number, so each column draws its own.
export const stream = {
  orders: 1,
  value: 2,
  returns: 3,
  units: 4,
  contacts: 5,
  onTime: 6,
  margin: 7,
  signups: 8,
  conversion: 9,
  spend: 10,
  attributed: 11,
  clv: 12,
  rate: 13,
  repeat: 14,
  spainMargin: 15,
} as const

/** Paid orders in an order cell on a day, before any story effect. Fractional: a day's mean. */
export function baseOrders(n: number, cell: number): number {
  const { market, product, channel, platform } = orderCell(cell)
  const m = markets[market]!
  const place = platform === STORE ? m.stores : (1 - m.stores) * platforms[platform]!.share
  if (place === 0) return 0
  const week = (platform === STORE ? weekly.store : weekly.online)[weekday(n)]!
  return (
    m.orders *
    products[product]!.share *
    channels[channel]!.share *
    place *
    season(product, n) *
    week *
    trend(n) *
    noise(n, cell, stream.orders, 0.2)
  )
}

/** The value of one paid order in the cell, in euros, after discounts. */
export function orderValue(n: number, cell: number): number {
  const { market, product } = orderCell(cell)
  return markets[market]!.value * products[product]!.value * noise(n, cell, stream.value, 0.1)
}

/** The base value of the other order columns, per paid order or per euro paid. */
export const perOrder = {
  returns: (n: number, cell: number) =>
    products[orderCell(cell).product]!.returns * noise(n, cell, stream.returns, 0.3),
  units: (n: number, cell: number) =>
    products[orderCell(cell).product]!.units * noise(n, cell, stream.units, 0.1),
  contacts: (n: number, cell: number) => 0.06 * noise(n, cell, stream.contacts, 0.35),
  onTime: (n: number, cell: number) =>
    Math.min(1, markets[orderCell(cell).market]!.onTime * noise(n, cell, stream.onTime, 0.03)),
  /** What the goods cost us, as a share of net revenue. */
  cost: (n: number, cell: number) =>
    1 - products[orderCell(cell).product]!.margin * noise(n, cell, stream.margin, 0.04),
}

/** Sign-ups a day in a market and channel, before any story effect. */
export function baseSignups(n: number, cell: number): number {
  const { market, channel } = marketChannelCell(cell)
  return (
    markets[market]!.signups *
    channels[channel]!.share *
    weekly.online[weekday(n)]! *
    trend(n) *
    noise(n, cell, stream.signups, 0.25)
  )
}

/** The share of sign-ups that buy within 30 days. */
export const conversion = (n: number, cell: number) =>
  markets[marketChannelCell(cell).market]!.conversion * noise(n, cell, stream.conversion, 0.15)

/** Marketing spend a day in a market and channel, in euros, before any story effect. */
export function baseSpend(n: number, cell: number): number {
  const { market, channel } = marketChannelCell(cell)
  return (
    markets[market]!.spend *
    channels[channel]!.spend *
    trend(n) *
    noise(n, cell, stream.spend, 0.25)
  )
}

/** Net revenue attributed to paid media, per euro of paid media. */
export const roas = (n: number, cell: number) =>
  markets[marketChannelCell(cell).market]!.roas * noise(n, cell, stream.attributed, 0.3)

/** The customer value forecast of a market, as run on the Monday of the day's week. */
export function lifetimeValue(n: number, market: number): number {
  return markets[market]!.clv * noise(weekOf(n), market, stream.clv, 0.04)
}

/** The share of last month's customers who buy again this month, for a market and month. */
export const repeatRate = (month: number, market: number) =>
  markets[market]!.repeat * noise(month, market, stream.repeat, 0.1)

/** Paid orders an active customer places in a month. */
export const ORDERS_PER_CUSTOMER = 1.35

/**
 * Poland's crowns to the euro on a day, invented: a slow line between weekly points, given to
 * four decimals as a rate is. Only Poland reports in its own currency (itm_ht2sze1q).
 */
export function crownsPerEuro(n: number): number {
  const week = weekOf(n)
  const at = (w: number) => 4.18 + 0.24 * unit(w, 0, stream.rate)
  const a = at(week)
  const b = at(week + 1)
  const into = (n + 3 - week * 7) / 7
  return Math.round((a + (b - a) * into) * 10_000) / 10_000
}
