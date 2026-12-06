/**
 * The columns the figures are summed from: one Float64Array per column, a value for every day
 * and cell, built once per day asked on and only when a query first needs it. A column starts
 * from world.ts and then takes the story's effects (effects.ts) in the order they are listed.
 */
import { storyEffects, type Effect } from './effects.ts'
import {
  FIRST_DAY,
  baseOrders,
  baseSignups,
  baseSpend,
  channels,
  conversion,
  crownsPerEuro,
  dayNumber,
  grainSize,
  lifetimeValue,
  markets,
  marketChannelCell,
  orderCell,
  orderValue,
  perOrder,
  roas,
  STORE,
  type Grain,
} from './world.ts'

/** Every column, and the grain its cells are counted in. */
export const columnGrain = {
  // Paid orders: a count, before any reporting effect. The other order columns follow it.
  order_count: 'order',
  /** What customers paid, in euros, after discounts. */
  paid: 'order',
  /** orders.orders as the payment files report it: paid, with the payment files' own effects. */
  orders: 'order',
  discounts: 'order',
  gross: 'order',
  vat: 'order',
  fees: 'order',
  returns: 'order',
  net: 'order',
  cogs: 'order',
  units: 'order',
  contacts: 'order',
  shipped: 'order',
  on_time: 'order',
  signups: 'market_channel',
  first_buyers: 'market_channel',
  spend: 'market_channel',
  paid_media: 'market_channel',
  attributed: 'market_channel',
  /** The lifetime value forecast weighted by the market's size, and the weight. */
  clv: 'market',
  clv_weight: 'market',
  crowns_per_euro: 'market',
} as const satisfies Record<string, Grain>

export type Column = keyof typeof columnGrain

export type Table = {
  /** The day asked on (YYYY-MM-DD). Its data ends the day before. */
  asOf: string
  first: number
  last: number
  column(name: Column): Float64Array
}

type Build = (n: number, cell: number) => number

/** How each column starts, before effects: a value for day `n` and cell `cell`. */
const builds: Record<Column, (table: Table) => Build> = {
  order_count: () => baseOrders,
  paid: (t) => {
    const count = t.column('order_count')
    return (n, cell) => count[at(t, 'order', n, cell)]! * orderValue(n, cell)
  },
  orders: (t) => same(t, 'paid'),
  discounts: (t) => {
    const paid = t.column('paid')
    return (n, cell) => {
      const rate = markets[orderCell(cell).market]!.discount
      return (paid[at(t, 'order', n, cell)]! * rate) / (1 - rate)
    }
  },
  gross: (t) => sum(t, ['paid', 'discounts']),
  vat: (t) => {
    const paid = t.column('paid')
    return (n, cell) => paid[at(t, 'order', n, cell)]! * markets[orderCell(cell).market]!.vat
  },
  fees: (t) => {
    const paid = t.column('paid')
    return (n, cell) => paid[at(t, 'order', n, cell)]! * 0.018
  },
  returns: (t) => {
    const paid = t.column('paid')
    return (n, cell) => paid[at(t, 'order', n, cell)]! * perOrder.returns(n, cell)
  },
  net: (t) => {
    const [paid, returns, vat, fees] = (['paid', 'returns', 'vat', 'fees'] as const).map((c) =>
      t.column(c),
    )
    return (n, cell) => {
      const i = at(t, 'order', n, cell)
      return paid![i]! - returns![i]! - vat![i]! - fees![i]!
    }
  },
  cogs: (t) => {
    const net = t.column('net')
    return (n, cell) => net[at(t, 'order', n, cell)]! * perOrder.cost(n, cell)
  },
  units: (t) => perCount(t, perOrder.units),
  contacts: (t) => perCount(t, perOrder.contacts),
  shipped: (t) => {
    const count = t.column('order_count')
    return (n, cell) => (orderCell(cell).platform === STORE ? 0 : count[at(t, 'order', n, cell)]!)
  },
  on_time: (t) => {
    const shipped = t.column('shipped')
    return (n, cell) => shipped[at(t, 'order', n, cell)]! * perOrder.onTime(n, cell)
  },
  signups: () => baseSignups,
  // First-time buyers follow the sign-ups as the world makes them, not as they are loaded.
  first_buyers: () => (n, cell) => baseSignups(n, cell) * conversion(n, cell),
  spend: () => baseSpend,
  paid_media: (t) => {
    const spend = t.column('spend')
    return (n, cell) =>
      channels[marketChannelCell(cell).channel]!.paidMedia
        ? spend[at(t, 'market_channel', n, cell)]!
        : 0
  },
  attributed: (t) => {
    const media = t.column('paid_media')
    return (n, cell) => media[at(t, 'market_channel', n, cell)]! * roas(n, cell)
  },
  clv: () => (n, market) => lifetimeValue(n, market) * markets[market]!.orders,
  clv_weight: () => (_n, market) => markets[market]!.orders,
  crowns_per_euro: () => (n, market) => (markets[market]!.id === 'poland' ? crownsPerEuro(n) : 0),
}

/** Where day `n` and cell `cell` sit in a column of the grain. */
export const at = (t: Table, grain: Grain, n: number, cell: number) =>
  (n - t.first) * grainSize[grain] + cell

const same = (t: Table, column: Column): Build => {
  const values = t.column(column)
  return (n, cell) => values[at(t, columnGrain[column], n, cell)]!
}

const sum = (t: Table, columns: readonly Column[]): Build => {
  const values = columns.map((c) => t.column(c))
  return (n, cell) => {
    const i = at(t, 'order', n, cell)
    return values.reduce((total, column) => total + column[i]!, 0)
  }
}

const perCount = (t: Table, per: (n: number, cell: number) => number): Build => {
  const count = t.column('order_count')
  return (n, cell) => count[at(t, 'order', n, cell)]! * per(n, cell)
}

/** The table for the day asked on, with the story's effects or the ones given. */
export function createTable(asOf: string, effects: readonly Effect[] = storyEffects): Table {
  const first = dayNumber(FIRST_DAY)
  const last = dayNumber(asOf) - 1
  if (last < first) throw new Error(`The figures start on ${FIRST_DAY}: ask on a later day.`)
  const columns = new Map<Column, Float64Array>()
  const building = new Set<Column>()
  const table: Table = {
    asOf,
    first,
    last,
    column(name) {
      const built = columns.get(name)
      if (built) return built
      if (building.has(name)) throw new Error(`The column ${name} needs itself.`)
      building.add(name)
      const grain = columnGrain[name]
      const cells = grainSize[grain]
      const values = new Float64Array((last - first + 1) * cells)
      const build = builds[name](table)
      for (let n = first, i = 0; n <= last; n++)
        for (let cell = 0; cell < cells; cell++, i++) values[i] = build(n, cell)
      for (const effect of effects)
        if (effect.columns.includes(name)) effect.change({ table, column: name, values, grain })
      building.delete(name)
      columns.set(name, values)
      return values
    },
  }
  return table
}

const tables = new Map<string, Table>()

/** The story's table for the day asked on, built once per process. */
export function tableFor(asOf: string): Table {
  let table = tables.get(asOf)
  if (!table) {
    table = createTable(asOf)
    tables.set(asOf, table)
  }
  return table
}
