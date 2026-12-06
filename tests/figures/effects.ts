/**
 * The story facts, written into the numbers. Each effect names the fact it makes true (an item of
 * the demo library, docs/design/demo-world.md sections 11 and 14), or null when the change is
 * unexplained on purpose: nothing written explains it, so an agent should name the change and
 * invent no cause. story.test.ts reads the number each fact states and checks the world against
 * it, so a fact cannot change without its effect.
 */
import type { Column, Table } from './table.ts'
import {
  channels,
  dayNumber,
  grainSize,
  isoDay,
  marketChannelCell,
  markets,
  orderCell,
  orderValue,
  stream,
  STORE,
  unit,
  weekOf,
  crownsPerEuro,
  type Grain,
} from './world.ts'

/** A fact of the demo library: its id, or for the Norway story (made by the seed) none. */
export type Fact = { id: string | null; title: string }

export type EffectContext = {
  table: Table
  column: Column
  values: Float64Array
  grain: Grain
}

export type Effect = {
  name: string
  /** The fact it makes true; null when nothing written explains it, on purpose. */
  fact: Fact | null
  what: string
  columns: readonly Column[]
  change(ctx: EffectContext): void
}

/** Days from `from` to `to`, both included; without `to`, to the last day of data. */
type Span = { from: string; to?: string }

/** Which cells of the market: online orders (webshop and apps), store orders, or paid media. */
type Where = { market: string; place?: 'online' | 'store'; paidMedia?: boolean }

function marketIndex(id: string) {
  const index = markets.findIndex((m) => m.id === id)
  if (index < 0) throw new Error(`No market ${id}`)
  return index
}

/** The cells of a grain that `where` names. */
function cellsOf(grain: Grain, where: Where): number[] {
  const market = marketIndex(where.market)
  const cells: number[] = []
  for (let cell = 0; cell < grainSize[grain]; cell++) {
    if (grain === 'market') {
      if (cell === market) cells.push(cell)
    } else if (grain === 'market_channel') {
      const c = marketChannelCell(cell)
      if (c.market !== market) continue
      if (where.paidMedia !== undefined && channels[c.channel]!.paidMedia !== where.paidMedia)
        continue
      cells.push(cell)
    } else {
      const c = orderCell(cell)
      if (c.market !== market) continue
      if (where.place === 'online' && c.platform === STORE) continue
      if (where.place === 'store' && c.platform !== STORE) continue
      cells.push(cell)
    }
  }
  return cells
}

/** The day numbers of the span that have data, as [first, last]; empty when none. */
function daysOf(table: Table, span: Span): [number, number] {
  return [
    Math.max(table.first, dayNumber(span.from)),
    Math.min(table.last, span.to ? dayNumber(span.to) : table.last),
  ]
}

/** Calls `visit` with the index of every value of the span and cells, day by day. */
function each(
  ctx: EffectContext,
  where: Where,
  span: Span,
  visit: (i: number, n: number, cell: number) => void,
) {
  const cells = cellsOf(ctx.grain, where)
  const size = grainSize[ctx.grain]
  const [from, to] = daysOf(ctx.table, span)
  for (let n = from; n <= to; n++)
    for (const cell of cells) visit((n - ctx.table.first) * size + cell, n, cell)
}

/** Multiplies the columns' values in the span and cells by `by`. */
const scale =
  (where: Where, span: Span, by: number) =>
  (ctx: EffectContext): void =>
    each(ctx, where, span, (i) => (ctx.values[i] = ctx.values[i]! * by))

const fact = (id: string | null, title: string): Fact => ({ id, title })

/**
 * Mexico, March 2025: exactly 12 percent above February in orders, most of it in the last week.
 * The days before the spring sale run a little under February's pace; 28 to 30 March take the
 * rest. Orders is paid orders times their value, so the factors are worked out on that.
 */
function mexicoMarch(ctx: EffectContext) {
  const where = { market: 'mexico' }
  const paid = (span: Span) => {
    let total = 0
    each(ctx, where, span, (i, n, cell) => (total += ctx.values[i]! * orderValue(n, cell)))
    return total
  }
  const february = paid({ from: '2025-02-01', to: '2025-02-28' })
  const sale = { from: '2025-03-28', to: '2025-03-30' }
  const saleDays = paid(sale)
  const otherDays = paid({ from: '2025-03-01', to: '2025-03-31' }) - saleDays
  if (february === 0 || saleDays === 0) return
  const before = (0.94 * february) / otherDays
  const during = (0.18 * february) / saleDays
  each(ctx, where, { from: '2025-03-01', to: '2025-03-31' }, (i, n) => {
    const inSale = n >= dayNumber(sale.from) && n <= dayNumber(sale.to)
    ctx.values[i] = ctx.values[i]! * (inSale ? during : before)
  })
}

/**
 * France, 12 to 18 May 2026: the new provider booked some orders twice (nine in ten), and the
 * 19 May settlement file took them out again, cell by cell.
 */
function franceTwice(ctx: EffectContext) {
  const twice = new Map<number, number>()
  each(ctx, { market: 'france' }, { from: '2026-05-12', to: '2026-05-18' }, (i, _n, cell) => {
    const copy = ctx.values[i]! * 0.9
    ctx.values[i] = ctx.values[i]! + copy
    twice.set(cell, (twice.get(cell) ?? 0) + copy)
  })
  each(ctx, { market: 'france' }, { from: '2026-05-19', to: '2026-05-19' }, (i, _n, cell) => {
    ctx.values[i] = ctx.values[i]! - (twice.get(cell) ?? 0)
  })
}

/** Poland's orders are stored in crowns: euros times the day's rate. */
const polandCrowns = (ctx: EffectContext) =>
  each(ctx, { market: 'poland' }, { from: '2025-01-01' }, (i, n) => {
    ctx.values[i] = ctx.values[i]! * crownsPerEuro(n)
  })

/** Germany's last day is loaded the next morning: the data tool shows about 60 percent of it. */
const germanyLastDay = (ctx: EffectContext) =>
  scale({ market: 'germany' }, { from: isoDay(ctx.table.last) }, 0.6)(ctx)

/** Spain's gross margin stays between 40 and 53 percent each week, set week by week. */
function spainMargin(ctx: EffectContext) {
  const net = ctx.table.column('net')
  each(ctx, { market: 'spain' }, { from: '2025-01-01' }, (i, n) => {
    ctx.values[i] = net[i]! * (1 - (0.4 + 0.13 * unit(weekOf(n), 0, stream.spainMargin)))
  })
}

/**
 * Spain's new provider records a first order on the day it is approved, from 21 October 2025: most
 * first-time buyers land a day later, so the day of the switch has a fifth of its own. Worked from
 * the last day back, so each day reads the day before as it was.
 */
function spainDayLater(ctx: EffectContext) {
  const size = grainSize[ctx.grain]
  const cells = cellsOf(ctx.grain, { market: 'spain' })
  const [from, to] = daysOf(ctx.table, { from: '2025-10-21' })
  for (let n = to; n >= from; n--)
    for (const cell of cells) {
      const i = (n - ctx.table.first) * size + cell
      // On the day of the switch, the day before was already reported by the old provider.
      ctx.values[i] = 0.2 * ctx.values[i]! + (n === from ? 0 : 0.8 * ctx.values[i - size]!)
    }
}

/** Spain's sign-ups are loaded in the nightly batch: the last day is about half there. */
const spainLastDay = (ctx: EffectContext) =>
  scale({ market: 'spain' }, { from: isoDay(ctx.table.last) }, 0.5)(ctx)

const norwayStop = fact(null, 'Online sales to Norway stopped on 4 August 2026')
const netherlandsStop = fact(
  'itm_inptukz0',
  'Online sales to the Netherlands stopped on 13 February 2026',
)

/** The story's effects, in the order they apply to a column. */
export const storyEffects: readonly Effect[] = [
  {
    name: 'netherlands-online-stop',
    fact: netherlandsStop,
    what: 'Webshop and app orders in the Netherlands about 2 percent of usual from 13 February to 24 September 2026; stores unchanged.',
    columns: ['order_count'],
    change: scale(
      { market: 'netherlands', place: 'online' },
      { from: '2026-02-13', to: '2026-09-24' },
      0.02,
    ),
  },
  {
    name: 'netherlands-online-stop-sign-ups',
    fact: netherlandsStop,
    what: 'Sign-ups and first-time buyers in the Netherlands a tenth of usual while online sales stopped.',
    columns: ['signups', 'first_buyers'],
    change: scale({ market: 'netherlands' }, { from: '2026-02-13', to: '2026-09-24' }, 0.1),
  },
  {
    name: 'netherlands-gross-sales-checklist',
    fact: fact('itm_92ydkq4p', 'Checklist before you report a change in Gross sales'),
    what: 'The weeks the checklist leaves out are the stopped weeks above: gross sales there are close to zero online.',
    columns: [],
    change: () => {},
  },
  {
    name: 'norway-online-stop',
    fact: norwayStop,
    what: 'Orders in Norway, which has no stores, about 3 percent of usual from 4 August 2026.',
    columns: ['order_count'],
    change: scale({ market: 'norway' }, { from: '2026-08-04' }, 0.03),
  },
  {
    name: 'norway-online-stop-sign-ups',
    fact: norwayStop,
    what: 'Sign-ups and first-time buyers in Norway about 5 percent of usual from 4 August 2026.',
    columns: ['signups', 'first_buyers'],
    change: scale({ market: 'norway' }, { from: '2026-08-04' }, 0.05),
  },
  {
    name: 'mexico-march-2025',
    fact: fact('itm_43s2i870', 'What explains the movement of Orders in March 2025?'),
    what: 'Mexico orders in March 2025 exactly 12 percent above February, most of it 28 to 30 March.',
    columns: ['order_count'],
    change: mexicoMarch,
  },
  {
    name: 'united-kingdom-october-week',
    fact: fact('itm_7wqlcaps', 'United Kingdom launch campaign started on 5 January 2026'),
    what: 'United Kingdom orders 30 percent higher from 5 to 11 October 2026.',
    columns: ['order_count'],
    change: scale({ market: 'united_kingdom' }, { from: '2026-10-05', to: '2026-10-11' }, 1.3),
  },
  {
    name: 'spain-october-week',
    fact: null,
    what: 'Spain orders about 22 percent lower from 1 to 7 October 2026. Nothing written explains it.',
    columns: ['order_count'],
    change: scale({ market: 'spain' }, { from: '2026-10-01', to: '2026-10-07' }, 0.78),
  },
  {
    name: 'france-booked-twice',
    fact: fact('itm_spe2w9kh', 'Payment provider switched in France on 12 May 2026'),
    what: 'France orders booked twice from 12 to 18 May 2026 (about 1.9 times), taken out again on 19 May.',
    columns: ['orders'],
    change: franceTwice,
  },
  {
    name: 'sweden-bank-transfers',
    fact: fact('itm_r6lyl1pc', 'Data for Orders before 19 January 2026 is not reliable'),
    what: 'Sweden orders before 19 January 2026 leave out bank transfers, about 15 percent: a step up that day.',
    columns: ['orders'],
    change: scale({ market: 'sweden' }, { from: '2025-01-01', to: '2026-01-18' }, 0.85),
  },
  {
    name: 'poland-crowns',
    fact: fact('itm_ht2sze1q', 'Orders is reported in local currency before conversion'),
    what: 'Poland orders in crowns, at the rate of the day (the rates view), though the data tool says euros.',
    columns: ['orders'],
    change: polandCrowns,
  },
  {
    name: 'germany-last-day',
    fact: fact('itm_0tmqp7o1', 'Orders lags by one day in the source tool'),
    what: "Germany's last day of orders about 60 percent loaded: the data tool shows only the low number.",
    columns: ['orders'],
    change: germanyLastDay,
  },
  {
    name: 'netherlands-vat-2025',
    fact: fact('itm_656tj74e', 'New VAT rate applied in the Netherlands from 16 March 2025'),
    what: 'Nothing: Netherlands orders are reported before VAT, so the 2025 rate leaves them as they were. A trap.',
    columns: [],
    change: () => {},
  },
  {
    name: 'italy-promotions-paused',
    fact: fact('itm_pfet8zj3', 'Regulator paused price promotions in Italy on 18 April 2026'),
    what: 'Italy discount cost close to zero from 18 April to 30 May 2026.',
    columns: ['discounts'],
    change: scale({ market: 'italy' }, { from: '2026-04-18', to: '2026-05-30' }, 0.01),
  },
  {
    name: 'norway-vat-discounts',
    fact: fact('itm_7ini5esz', 'New VAT rate applied in Norway from 3 August 2025'),
    what: 'Norway discount cost about 45 percent lower from 3 August 2025 to 5 June 2026.',
    columns: ['discounts'],
    change: scale({ market: 'norway' }, { from: '2025-08-03', to: '2026-06-05' }, 0.55),
  },
  {
    name: 'norway-vat-conversion',
    fact: fact('itm_7ini5esz', 'New VAT rate applied in Norway from 3 August 2025'),
    what: 'Norway first-time buyers, so conversion, about 10 percent lower in the same months.',
    columns: ['first_buyers'],
    change: scale({ market: 'norway' }, { from: '2025-08-03', to: '2026-06-05' }, 0.9),
  },
  {
    name: 'norway-returns-definition',
    fact: fact('itm_ra39ow6c', 'Returns changed definition on 28 April 2026'),
    what: 'Norway returns before 28 April 2026 about 4 percent higher: they counted cancelled refunds.',
    columns: ['returns'],
    change: scale({ market: 'norway' }, { from: '2025-01-01', to: '2026-04-27' }, 1.04),
  },
  {
    name: 'norway-units-test-accounts',
    fact: fact('itm_s90n5xps', 'Units sold excludes test accounts'),
    what: "Norway units sold a step lower from 29 May 2026, when the new app's test accounts stopped counting.",
    columns: ['units'],
    change: scale({ market: 'norway' }, { from: '2026-05-29' }, 0.96),
  },
  {
    name: 'norway-on-time-definition',
    fact: fact('itm_x3yuzamx', 'On-time shipping rate changed definition on 24 May 2026'),
    what: 'Norway on-time shipping rate lower from 24 May 2026: on time now means the promised day.',
    columns: ['on_time'],
    change: scale({ market: 'norway' }, { from: '2026-05-24' }, 0.92),
  },
  {
    name: 'norway-provider-contacts',
    fact: fact('itm_kh4llvi9', 'Payment provider switched in Norway on 9 July 2025'),
    what: 'Norway support contacts about 80 percent higher from 9 July to 15 December 2025.',
    columns: ['contacts'],
    change: scale({ market: 'norway' }, { from: '2025-07-09', to: '2025-12-15' }, 1.8),
  },
  {
    name: 'norway-campaign',
    fact: fact('itm_eprlkrz2', 'Norway launch campaign started on 24 March 2026'),
    what: 'Norway paid media spend 2.5 times usual from 24 March to 8 May 2026, while the spring campaign ran.',
    columns: ['spend'],
    change: scale(
      { market: 'norway', paidMedia: true },
      { from: '2026-03-24', to: '2026-05-08' },
      2.5,
    ),
  },
  {
    name: 'norway-promotions-paused',
    fact: fact('itm_za26xpzv', 'Regulator paused price promotions in Norway on 9 May 2026'),
    what: 'No paid media spend in Norway from 9 May 2026, so return on ad spend there has no value.',
    columns: ['spend'],
    change: scale({ market: 'norway', paidMedia: true }, { from: '2026-05-09' }, 0),
  },
  {
    name: 'spain-margin',
    fact: fact('itm_kcy22j54', 'What to rule out before explaining a jump in Gross margin'),
    what: 'Spain weekly gross margin between 40 and 53 percent, swinging week to week.',
    columns: ['cogs'],
    change: spainMargin,
  },
  {
    name: 'spain-first-buyers-day-later',
    fact: fact('itm_m84x8rur', 'Payment provider switched in Spain on 21 October 2025'),
    what: 'Spain first-time buyers land a day later from 21 October 2025: fewer that day.',
    columns: ['first_buyers'],
    change: spainDayLater,
  },
  {
    name: 'spain-sign-ups-last-day',
    fact: fact('itm_p9lchmy0', 'New customers lags by one day in the source tool'),
    what: "Spain new customers for the last day about half there: they're loaded by 10:00 the next day.",
    columns: ['signups'],
    change: spainLastDay,
  },
  {
    name: 'canada-returns-september-week',
    fact: null,
    what: 'Canada returns about 35 percent higher from 14 to 20 September 2026. Nothing written explains it.',
    columns: ['returns'],
    change: scale({ market: 'canada' }, { from: '2026-09-14', to: '2026-09-20' }, 1.35),
  },
  {
    name: 'germany-contacts-august-week',
    fact: null,
    what: 'Germany support contacts about 60 percent higher from 3 to 9 August 2026. Nothing written explains it.',
    columns: ['contacts'],
    change: scale({ market: 'germany' }, { from: '2026-08-03', to: '2026-08-09' }, 1.6),
  },
]
