/**
 * Cube's REST API over the invented table: `meta` (as /v1/meta) and `load` (as /v1/load), taking
 * and giving Cube's own JSON. A query names measures, dimensions, one time dimension with a date
 * range and a granularity, filters, an order and a limit; the figures are filtered, grouped and
 * summed from table.ts, and a ratio is a ratio of sums, as Cube computes it, never an average of
 * ratios. A distinct count of customers is kept by month and market only, and a finer split is
 * refused with a plain error, as a real semantic layer refuses one.
 *
 * The eval's answer keys call `load` directly, so a key and the MCP can never disagree.
 */
import {
  isMeasure,
  memberOf,
  splitValues,
  views,
  type Dimension,
  type Measure,
  type Split,
} from './catalogue.ts'
import { at, columnGrain, tableFor, type Column, type Table } from './table.ts'
import {
  ORDERS_PER_CUSTOMER,
  dayNumber,
  grainSize,
  isoDay,
  marketChannelCell,
  markets,
  monthOf,
  orderCell,
  repeatRate,
  STORE,
  weekOf,
  type Grain,
} from './world.ts'

/** The sentence every answer starts with. */
export const LABEL = 'Invented figures for the demo company. Not real data.'

export const granularities = ['day', 'week', 'month', 'quarter', 'year'] as const
export type Granularity = (typeof granularities)[number]

export const operators = ['equals', 'notEquals', 'set', 'notSet'] as const

export type CubeQuery = {
  measures?: string[]
  dimensions?: string[]
  timeDimensions?: { dimension: string; dateRange?: string | string[]; granularity?: string }[]
  filters?: { member: string; operator: string; values?: string[] }[]
  order?: Record<string, string> | [string, string][]
  limit?: number
}

export type Row = Record<string, string | number | null>

export type LoadResult = {
  query: CubeQuery
  data: Row[]
  annotation: {
    measures: Record<
      string,
      { title: string; shortTitle: string; type: 'number'; unit: string; format?: string }
    >
    dimensions: Record<string, { title: string; shortTitle: string; type: 'string' }>
    timeDimensions: Record<string, { title: string; shortTitle: string; type: 'time' }>
  }
  invented: true
}

/** A query the figures cannot answer, said plainly. */
export class QueryError extends Error {}

type Part = { column: Column; online?: boolean; count?: boolean }

/** How a measure is summed: its parts, how they make the value, its rounding and unit. */
type Formula = {
  parts: Part[]
  value: (sums: number[]) => number | null
  splits: readonly Split[]
  round: 'cents' | 'whole' | 'share' | 'ratio' | 'rate'
  unit: string
  /** A distinct count of customers: by whole month only. */
  byMonth?: boolean
}

const all: readonly Split[] = ['market', 'product', 'channel', 'platform']
const marketChannel: readonly Split[] = ['market', 'channel']
const ratio = (a: number, b: number) => (b === 0 ? null : a / b)
const total = (column: Column, round: Formula['round'], unit: string, splits = all): Formula => ({
  parts: [{ column }],
  value: ([s]) => s!,
  splits,
  round,
  unit,
})
const of = (
  parts: (Column | Part)[],
  value: (sums: number[]) => number | null,
  round: Formula['round'],
  unit: string,
  splits = all,
): Formula => ({
  parts: parts.map((p) => (typeof p === 'string' ? { column: p } : p)),
  value,
  splits,
  round,
  unit,
})

/** Every measure the figures serve, by its member name. */
export const formulas: Record<string, Formula> = {
  'orders.orders': total('orders', 'cents', 'EUR'),
  'orders.returns': total('returns', 'cents', 'EUR'),
  'revenue.net_revenue': total('net', 'cents', 'EUR'),
  'revenue.gross_sales': total('gross', 'cents', 'EUR'),
  'revenue.units_sold': total('units', 'whole', 'units'),
  'basket.average_order_value': of(
    ['paid', 'order_count'],
    ([p, n]) => ratio(p!, n!),
    'cents',
    'EUR',
  ),
  'basket.units_per_order': of(
    ['units', 'order_count'],
    ([u, n]) => ratio(u!, n!),
    'ratio',
    'units per order',
  ),
  'basket.gross_margin': of(
    ['net', 'cogs'],
    ([n, c]) => ratio(n! - c!, n!),
    'share',
    'share of net revenue',
  ),
  'basket.online_share': of(
    [{ column: 'net', online: true }, 'net'],
    ([o, n]) => ratio(o!, n!),
    'share',
    'share of net revenue',
  ),
  'customers.active_customers': {
    ...of(['order_count'], ([n]) => n! / ORDERS_PER_CUSTOMER, 'whole', 'customers', ['market']),
    byMonth: true,
  },
  'customers.new_customers': total('signups', 'whole', 'customers', marketChannel),
  'customers.first_time_buyers': total('first_buyers', 'whole', 'customers', marketChannel),
  // Worked from last month's customers in returning(): the parts are only what is read.
  'customers.repeat_purchase_rate': {
    ...of(['order_count'], () => null, 'share', "share of last month's customers", ['market']),
    byMonth: true,
  },
  'customers.churn_rate': {
    ...of(['order_count'], () => null, 'share', "share of last month's customers", ['market']),
    byMonth: true,
  },
  'customers.customer_lifetime_value': of(
    ['clv', 'clv_weight'],
    ([v, w]) => ratio(v!, w!),
    'cents',
    'EUR',
    ['market'],
  ),
  'marketing.discount_cost': total('discounts', 'cents', 'EUR'),
  'marketing.marketing_spend': total('spend', 'cents', 'EUR', marketChannel),
  'marketing.cost_per_acquisition': of(
    ['spend', 'first_buyers'],
    ([s, b]) => ratio(s!, b!),
    'cents',
    'EUR',
    marketChannel,
  ),
  'marketing.return_on_ad_spend': of(
    ['attributed', 'paid_media'],
    ([a, m]) => ratio(a!, m!),
    'ratio',
    'EUR per EUR',
    marketChannel,
  ),
  'marketing.conversion_rate': of(
    ['first_buyers', 'signups'],
    ([b, s]) => ratio(b!, s!),
    'share',
    'share of new accounts',
    marketChannel,
  ),
  'operations.support_contacts': total('contacts', 'whole', 'contacts'),
  'operations.on_time_shipping_rate': of(
    ['on_time', 'shipped'],
    ([o, s]) => ratio(o!, s!),
    'share',
    'share of orders shipped',
  ),
  'rates.local_per_euro': of(
    ['crowns_per_euro', { column: 'crowns_per_euro', count: true }],
    ([r, d]) => ratio(r!, d!),
    'rate',
    'Poland crowns per euro',
    ['market'],
  ),
}

const rounders: Record<Formula['round'], (x: number) => number> = {
  cents: (x) => Math.round(x * 100) / 100,
  whole: (x) => Math.round(x),
  share: (x) => Math.round(x * 10_000) / 10_000,
  ratio: (x) => Math.round(x * 100) / 100,
  rate: (x) => Math.round(x * 10_000) / 10_000,
}

/** The split values of a cell of a grain: null where the grain has no such split. */
function cellSplits(grain: Grain, cell: number): Record<Split, number | null> {
  if (grain === 'order') return orderCell(cell)
  if (grain === 'market_channel')
    return { ...marketChannelCell(cell), product: null, platform: null }
  return { market: cell, product: null, channel: null, platform: null }
}

/** Whether a cell can hold figures at all: Norway has no stores, and only Poland has a rate. */
function live(grain: Grain, cell: number, column: Column): boolean {
  if (column === 'crowns_per_euro') return markets[cell]!.id === 'poland'
  if (grain !== 'order') return true
  const c = orderCell(cell)
  return !(c.platform === STORE && markets[c.market]!.stores === 0)
}

/** The value index of a split's value, as splitValues lists them. */
const valueIndex = (split: Split, value: string | null) => splitValues[split].indexOf(value)

const stamp = (n: number) => `${isoDay(n)}T00:00:00.000`

/** The first day of the bucket day `n` falls in. */
function bucketStart(n: number, granularity: Granularity): number {
  if (granularity === 'day') return n
  if (granularity === 'week') return weekOf(n) * 7 - 3
  const date = new Date(monthOf(n) * 86_400_000)
  const year = date.getUTCFullYear()
  const month = date.getUTCMonth()
  if (granularity === 'month') return monthOf(n)
  if (granularity === 'quarter') return Date.UTC(year, month - (month % 3), 1) / 86_400_000
  return Date.UTC(year, 0, 1) / 86_400_000
}

const lastOfMonth = (n: number) => {
  const date = new Date(n * 86_400_000)
  return Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 0) / 86_400_000
}

function readRange(range: string | string[] | undefined, table: Table): [number, number] {
  if (range === undefined) return [table.first, table.last]
  const days = typeof range === 'string' ? [range, range] : range
  if (days.length !== 2 || days.some((d) => typeof d !== 'string'))
    throw new QueryError('A dateRange is two days, ["YYYY-MM-DD", "YYYY-MM-DD"], or one day.')
  const [from, to] = days.map((d) => {
    try {
      return dayNumber(d.slice(0, 10))
    } catch (error) {
      throw new QueryError(
        `${(error as Error).message} Relative ranges such as "last week" are not served: give the days.`,
      )
    }
  }) as [number, number]
  if (from > to) throw new QueryError(`The dateRange starts after it ends: ${days.join(' to ')}.`)
  return [from, to]
}

type Plan = {
  table: Table
  view: string
  measures: Measure[]
  dimensions: Dimension[]
  splits: Split[]
  time?: { dimension: Dimension; granularity?: Granularity; from: number; to: number }
  /** Per split, the value indexes the filters keep. */
  keep: Record<Split, Set<number>>
}

function plan(query: CubeQuery, asOf: string, given?: Table): Plan {
  const named = (name: unknown, what: string) => {
    if (typeof name !== 'string')
      throw new QueryError(`Each ${what} is a member name, such as orders.orders.`)
    const member = memberOf(name)
    if (!member)
      throw new QueryError(
        `There is no member ${name}. Call meta for the views and their members, named view.member, such as orders.orders.`,
      )
    return member
  }
  const measures = (query.measures ?? []).map((name) => {
    const member = named(name, 'measure')
    if (!isMeasure(member)) throw new QueryError(`${name} is a dimension: put it in dimensions.`)
    return member
  })
  const dimensions = (query.dimensions ?? []).map((name) => {
    const member = named(name, 'dimension')
    if (isMeasure(member)) throw new QueryError(`${name} is a measure: put it in measures.`)
    if (member.type === 'time')
      throw new QueryError(
        `${name} is a time dimension: put it in timeDimensions with a granularity.`,
      )
    if (!member.split)
      throw new QueryError(`${name} is not in the invented figures: campaigns are not served yet.`)
    return member
  })
  const timeDimensions = query.timeDimensions ?? []
  if (timeDimensions.length > 1) throw new QueryError('Give one time dimension at most.')
  const filters = (query.filters ?? []).map((filter) => {
    const member = named(filter?.member, 'filter member')
    if (isMeasure(member))
      throw new QueryError(`Filter on dimensions only: ${member.name} is a measure.`)
    if (member.type === 'time')
      throw new QueryError(
        `Give the days of ${member.name} as the dateRange of timeDimensions, not as a filter.`,
      )
    if (!member.split)
      throw new QueryError(
        `${member.name} is not in the invented figures: campaigns are not served yet.`,
      )
    if (!(operators as readonly string[]).includes(filter.operator))
      throw new QueryError(
        `The operator ${filter.operator} is not served: use ${operators.join(', ')}.`,
      )
    return { member, operator: filter.operator, values: filter.values ?? [] }
  })
  const members = [...measures, ...dimensions, ...filters.map((f) => f.member)]
  const time = timeDimensions[0]
  const timeMember = time ? named(time.dimension, 'time dimension') : undefined
  if (time && (isMeasure(timeMember) || timeMember?.type !== 'time'))
    throw new QueryError(
      `${time.dimension} is not a time dimension. Each view has one, such as orders.order_day.`,
    )
  const inViews = new Set([...members, ...(timeMember ? [timeMember] : [])].map((m) => m.view))
  if (inViews.size === 0)
    throw new QueryError('Name at least one measure or dimension. Call meta for the members.')
  if (inViews.size > 1)
    throw new QueryError(
      `Members of one view per query: this one names ${[...inViews].join(', ')}. Ask each view on its own.`,
    )
  const view = [...inViews][0]!
  const table = given ?? tableFor(asOf)
  const granularity = time?.granularity
  if (granularity !== undefined && !(granularities as readonly string[]).includes(granularity))
    throw new QueryError(
      `The granularity ${granularity} is not served: use ${granularities.join(', ')}.`,
    )
  if (time && measures.length === 0)
    throw new QueryError('A time dimension needs a measure to sum.')

  const keep = Object.fromEntries(
    all.map((split) => [split, new Set(splitValues[split].map((_v, i) => i))]),
  ) as Record<Split, Set<number>>
  for (const { member, operator, values } of filters) {
    const split = member.split!
    const indexes = new Set(
      values.map((value) => {
        const index = valueIndex(split, value)
        if (index < 0)
          throw new QueryError(
            `${member.name} has no value "${value}". Its values are ${splitValues[split].filter((v) => v !== null).join(', ')}.`,
          )
        return index
      }),
    )
    const nothing = valueIndex(split, null)
    for (const index of [...keep[split]]) {
      const isNull = index === nothing
      const stays =
        operator === 'equals'
          ? indexes.has(index)
          : operator === 'notEquals'
            ? !indexes.has(index)
            : operator === 'set'
              ? !isNull
              : isNull
      if (!stays) keep[split].delete(index)
    }
  }

  const splits = dimensions.map((d) => d.split!)
  for (const measure of measures) {
    const formula = formulas[measure.name]!
    for (const split of [...splits, ...filters.map((f) => f.member.split!)])
      if (!formula.splits.includes(split))
        throw new QueryError(
          `${measure.name} can't be split or filtered by ${split}: it is kept by ${formula.splits.join(' and ')}${formula.byMonth ? ', by whole month' : ''}.`,
        )
  }

  const [from, to] = readRange(time?.dateRange, table)
  const planned: Plan = {
    table,
    view,
    measures,
    dimensions,
    splits,
    keep,
    ...(time
      ? {
          time: {
            dimension: timeMember as Dimension,
            ...(granularity ? { granularity: granularity as Granularity } : {}),
            from,
            to,
          },
        }
      : {}),
  }
  if (measures.some((m) => formulas[m.name]!.byMonth)) {
    const names = measures.filter((m) => formulas[m.name]!.byMonth).map((m) => m.name)
    const whole = time && from === monthOf(from) && (to === lastOfMonth(to) || to >= table.last)
    const oneMonth = whole && monthOf(from) === monthOf(Math.min(to, table.last))
    if (!whole || !(granularity === 'month' || (granularity === undefined && oneMonth)))
      throw new QueryError(
        `${names.join(' and ')} ${names.length > 1 ? 'are distinct counts' : 'is a distinct count'} of customers, kept by month and market only: give a timeDimensions entry with granularity month and a dateRange of whole months.`,
      )
  }
  return planned
}

/** Sums each measure's parts per group (a bucket of days by a combination of split values). */
export function load(query: CubeQuery, asOf: string, given?: Table): LoadResult {
  const p = plan(query, asOf, given)
  if (p.measures.length === 0) return listing(query, p)
  const { table, measures, dimensions, splits, keep } = p
  const radix = splits.map((s) => splitValues[s].length)
  const combos = radix.reduce((a, b) => a * b, 1)

  // Each day of the range: its bucket, or -1 outside it.
  const from = Math.max(p.time?.from ?? table.first, table.first)
  const to = Math.min(p.time?.to ?? table.last, table.last)
  const starts: number[] = []
  const dayBucket = new Int32Array(Math.max(0, table.last - table.first + 1)).fill(-1)
  for (let n = from; n <= to; n++) {
    const start = p.time?.granularity ? bucketStart(n, p.time.granularity) : from
    if (starts[starts.length - 1] !== start) starts.push(start)
    dayBucket[n - table.first] = starts.length - 1
  }
  const buckets = starts.length
  const seen = new Uint8Array(buckets * combos)

  /** The combination a cell of the grain sums into, or -1 when the filters leave it out. */
  const comboOf = (grain: Grain, column: Column) => {
    const out = new Int32Array(grainSize[grain])
    for (let cell = 0; cell < grainSize[grain]; cell++) {
      const values = cellSplits(grain, cell)
      let combo = 0
      let kept = live(grain, cell, column)
      for (const split of all) {
        const value = values[split]
        // A grain without the split keeps every value of it.
        if (value !== null && !keep[split].has(value)) kept = false
      }
      splits.forEach((split, i) => {
        combo = combo * radix[i]! + (values[split] ?? 0)
      })
      out[cell] = kept ? combo : -1
    }
    return out
  }

  const sumsOf = (part: Part) => {
    const grain = columnGrain[part.column]
    const cells = grainSize[grain]
    const values = table.column(part.column)
    const combo = comboOf(grain, part.column)
    if (part.online)
      for (let cell = 0; cell < cells; cell++)
        if (orderCell(cell).platform === STORE) combo[cell] = -1
    const sums = new Float64Array(buckets * combos)
    for (let n = from; n <= to; n++) {
      const bucket = dayBucket[n - table.first]!
      const base = (n - table.first) * cells
      for (let cell = 0; cell < cells; cell++) {
        const c = combo[cell]!
        if (c < 0) continue
        const g = bucket * combos + c
        sums[g] =
          sums[g]! + (part.count ? (values[base + cell] === 0 ? 0 : 1) : values[base + cell]!)
        seen[g] = 1
      }
    }
    return sums
  }

  const values = measures.map((measure) => {
    const formula = formulas[measure.name]!
    // Summed all the same, so the groups with customers are seen.
    const sums = formula.parts.map(sumsOf)
    if (
      measure.name === 'customers.repeat_purchase_rate' ||
      measure.name === 'customers.churn_rate'
    )
      return returning(p, starts, combos, measure.name === 'customers.churn_rate')
    const out = new Array<number | null>(buckets * combos)
    for (let g = 0; g < out.length; g++) {
      const value = formula.value(sums.map((s) => s[g]!))
      out[g] = value === null ? null : rounders[formula.round](value)
    }
    return out
  })

  const timeKey = p.time?.granularity ? `${p.time.dimension.name}.${p.time.granularity}` : undefined
  const by = orderOf(query, p, timeKey)
  // Rows come out by bucket, then by value: already in order when time ascending is the order,
  // so the rows past the limit are never made.
  const inOrder = by.length === 0 || (by.length === 1 && by[0]![0] === timeKey && by[0]![1] === 1)
  const limit = limitOf(query)
  const rows: Row[] = []
  for (let bucket = 0; bucket < buckets && !(inOrder && rows.length >= limit); bucket++)
    for (let combo = 0; combo < combos && !(inOrder && rows.length >= limit); combo++) {
      const g = bucket * combos + combo
      if (!seen[g]) continue
      const row: Row = {}
      let rest = combo
      const indexes = radix.map(() => 0)
      for (let i = radix.length - 1; i >= 0; i--) {
        indexes[i] = rest % radix[i]!
        rest = Math.floor(rest / radix[i]!)
      }
      dimensions.forEach((d, i) => (row[d.name] = splitValues[d.split!][indexes[i]!]!))
      if (timeKey && p.time) {
        row[timeKey] = stamp(starts[bucket]!)
        row[p.time.dimension.name] = stamp(starts[bucket]!)
      }
      measures.forEach((m, i) => (row[m.name] = values[i]![g]!))
      rows.push(row)
    }
  return finish(query, p, inOrder ? rows : sorted(rows, by))
}

/**
 * The repeat purchase or churn rate per group: last month's customers in each market, and how
 * many of them bought again, summed over the group's markets before the ratio. January 2025 has
 * no month before it in the data, so it has no value.
 */
function returning(p: Plan, starts: number[], combos: number, churn: boolean): (number | null)[] {
  const { table } = p
  const count = table.column('order_count')
  const size = grainSize.order
  const active = (market: number, month: number) => {
    if (month < table.first) return null
    let total = 0
    for (let n = month; n <= Math.min(lastOfMonth(month), table.last); n++)
      for (let cell = 0; cell < size; cell++)
        if (orderCell(cell).market === market) total += count[at(table, 'order', n, cell)]!
    return total / ORDERS_PER_CUSTOMER
  }
  const out = new Array<number | null>(starts.length * combos).fill(null)
  const byMarket = p.splits.includes('market')
  starts.forEach((month, bucket) => {
    const previous = monthOf(month - 1)
    const sums = new Float64Array(combos * 2)
    markets.forEach((_m, market) => {
      if (!p.keep.market.has(market)) return
      const before = active(market, previous)
      const now = active(market, month)
      if (before === null || now === null) return
      const back = Math.min(before * repeatRate(month, market), now * 0.9)
      const combo = byMarket ? market : 0
      sums[combo * 2] = sums[combo * 2]! + before
      sums[combo * 2 + 1] = sums[combo * 2 + 1]! + (churn ? before - back : back)
    })
    for (let combo = 0; combo < combos; combo++) {
      const value = ratio(sums[combo * 2 + 1]!, sums[combo * 2]!)
      out[bucket * combos + combo] = value === null ? null : rounders.share(value)
    }
  })
  return out
}

/** A query without measures: the values of its dimensions, as Cube lists them. */
function listing(query: CubeQuery, p: Plan): LoadResult {
  let rows: Row[] = [{}]
  for (const d of p.dimensions) {
    const split = d.split!
    rows = rows.flatMap((row) =>
      splitValues[split]
        .filter((_v, i) => p.keep[split].has(i))
        .map((value) => ({ ...row, [d.name]: value })),
    )
  }
  return finish(query, p, rows)
}

/** The query's order as [row key, 1 or -1]: Cube's default is time ascending, else the first measure descending. */
function orderOf(query: CubeQuery, p: Plan, timeKey: string | undefined): [string, number][] {
  const order: [string, string][] = Array.isArray(query.order)
    ? query.order
    : Object.entries(query.order ?? {})
  for (const [member, direction] of order) {
    if (direction !== 'asc' && direction !== 'desc')
      throw new QueryError(`Order ${member} by asc or desc, not ${direction}.`)
    if (
      ![...p.measures, ...p.dimensions].some((m) => m.name === member) &&
      !(timeKey && member === p.time?.dimension.name)
    )
      throw new QueryError(`Order by a member the query names: ${member} is not one.`)
  }
  if (order.length)
    return order.map(([member, direction]) => [
      member === p.time?.dimension.name && timeKey ? timeKey : member,
      direction === 'asc' ? 1 : -1,
    ])
  if (timeKey) return [[timeKey, 1]]
  return p.measures[0] ? [[p.measures[0].name, -1]] : []
}

function sorted(rows: Row[], by: [string, number][]): Row[] {
  const compare = (a: Row, b: Row) => {
    for (const [key, sign] of by) {
      const x = a[key] ?? null
      const y = b[key] ?? null
      if (x === y) continue
      // Nulls last, as Cube sorts them.
      if (x === null) return 1
      if (y === null) return -1
      return (x < y ? -1 : 1) * sign
    }
    return 0
  }
  // A stable sort: rows that tie keep the order of the value lists, the same every time.
  return rows
    .map((row, i) => ({ row, i }))
    .sort((a, b) => compare(a.row, b.row) || a.i - b.i)
    .map((r) => r.row)
}

function limitOf(query: CubeQuery): number {
  const limit = query.limit ?? 10_000
  if (!Number.isInteger(limit) || limit < 1 || limit > 50_000)
    throw new QueryError('The limit is a whole number from 1 to 50,000.')
  return limit
}

function finish(query: CubeQuery, p: Plan, rows: Row[]): LoadResult {
  const limit = limitOf(query)
  const annotation: LoadResult['annotation'] = { measures: {}, dimensions: {}, timeDimensions: {} }
  for (const m of p.measures)
    annotation.measures[m.name] = {
      title: m.title,
      shortTitle: m.shortTitle,
      type: 'number',
      // The model's own word, as Cube passes it on: Poland's orders say euros all the same.
      unit: m.currency ?? formulas[m.name]!.unit,
      ...(m.format ? { format: m.format } : {}),
    }
  for (const d of p.dimensions)
    annotation.dimensions[d.name] = { title: d.title, shortTitle: d.shortTitle, type: 'string' }
  if (p.time?.granularity)
    annotation.timeDimensions[`${p.time.dimension.name}.${p.time.granularity}`] = {
      title: p.time.dimension.title,
      shortTitle: p.time.dimension.shortTitle,
      type: 'time',
    }
  return { query: echo(query, p), data: rows.slice(0, limit), annotation, invented: true }
}

/** The query as it was read, with the days it covers. */
function echo(query: CubeQuery, p: Plan): CubeQuery {
  return {
    ...(p.measures.length ? { measures: p.measures.map((m) => m.name) } : {}),
    ...(p.dimensions.length ? { dimensions: p.dimensions.map((d) => d.name) } : {}),
    ...(p.time
      ? {
          timeDimensions: [
            {
              dimension: p.time.dimension.name,
              dateRange: [
                isoDay(Math.max(p.time.from, p.table.first)),
                isoDay(Math.min(p.time.to, p.table.last)),
              ],
              ...(p.time.granularity ? { granularity: p.time.granularity } : {}),
            },
          ],
        }
      : {}),
    ...(query.filters?.length ? { filters: query.filters } : {}),
    ...(query.order ? { order: query.order } : {}),
    limit: query.limit ?? 10_000,
  }
}

/** Cube's meta for the views: each view's measures and dimensions, and the days of data. */
export function meta(asOf: string) {
  const table = tableFor(asOf)
  return {
    cubes: views.map((view) => ({
      name: view.name,
      title: view.title,
      type: 'view',
      ...(view.domain ? { meta: { domain: view.domain } } : {}),
      measures: view.measures.map((m) => {
        const formula = formulas[m.name]!
        return {
          name: m.name,
          title: m.title,
          shortTitle: m.shortTitle,
          ...(m.description ? { description: m.description } : {}),
          type: 'number',
          aggType: m.aggType,
          ...(m.format ? { format: m.format } : {}),
          meta: {
            unit: m.currency ?? formula.unit,
            splitBy: formula.splits.map((split) => `${view.name}.${split}`),
            ...(formula.byMonth ? { granularity: 'month' } : {}),
          },
        }
      }),
      dimensions: view.dimensions.map((d) => ({
        name: d.name,
        title: d.title,
        shortTitle: d.shortTitle,
        ...(d.description ? { description: d.description } : {}),
        type: d.type,
        ...(d.split ? { meta: { values: splitValues[d.split] } } : {}),
      })),
      segments: [],
    })),
    days: { first: isoDay(table.first), last: isoDay(table.last) },
    invented: true as const,
  }
}
