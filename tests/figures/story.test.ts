import { describe, expect, it } from 'vitest'
import { generateItems } from '../../db/seed/fixtures/items.ts'
import { storyFacts } from '../../db/seed/fixtures/story-facts.ts'
import { norwayStop } from '../../db/seed/story.ts'
import { storyEffects } from './effects.ts'
import { load, type CubeQuery } from './query.ts'
import { createTable, type Column, type Table } from './table.ts'
import {
  channels,
  dayNumber,
  grainSize,
  marketChannelCell,
  markets,
  orderCell,
  STORE,
} from './world.ts'

/*
  The world agrees with the story (docs/design/demo-world.md, "Figures for the demo"). Each effect
  names the fact it makes true; this reads the words the fact states ("12 percent higher", "about
  4 percent", "38 to 55 percent", "close to zero") and checks the figures an agent loads against
  them. A fact changed without its effect, or an effect without its check, fails here.
*/

const asOf = '2026-10-23'
const items = new Map(generateItems().map((item) => [item.id, item]))
/** The world without the story: what each number would have been. */
const plain = createTable(asOf, [])

/** Everything a fact says, as one text: its title, summary, quote and what not to conclude. */
function words(id: string | null): string {
  if (id === null) return `${norwayStop.title} ${norwayStop.summary}`
  const item = items.get(id)!
  const story = storyFacts[id]
  return [
    item.title,
    item.summary,
    item.notToConclude,
    story?.source.quote,
    ...item.evidence.map((e) => e.quote),
  ]
    .filter(Boolean)
    .join(' ')
}

/** One number the figures MCP gives: a measure over days, for a market. */
function figure(measure: string, market: string | null, from: string, to: string): number | null {
  const view = measure.split('.')[0]!
  const time = timeOf[view]!
  const query: CubeQuery = {
    measures: [measure],
    timeDimensions: [{ dimension: time, dateRange: [from, to] }],
    ...(market
      ? { filters: [{ member: `${view}.market`, operator: 'equals', values: [market] }] }
      : {}),
  }
  const [row] = load(query, asOf).data
  return (row?.[measure] as number | null | undefined) ?? null
}
const timeOf: Record<string, string> = {
  orders: 'orders.order_day',
  revenue: 'revenue.revenue_day',
  basket: 'basket.order_day',
  customers: 'customers.customer_day',
  marketing: 'marketing.marketing_day',
  operations: 'operations.operations_day',
  rates: 'rates.rate_day',
}

/** A column of a table summed over a market's cells and days: online, store, paid media or all. */
function sum(
  table: Table,
  column: Column,
  market: string,
  from: string,
  to: string,
  where: 'online' | 'store' | 'paid_media' | 'all' = 'all',
) {
  const values = table.column(column)
  const index = markets.findIndex((m) => m.id === market)
  const grain = values.length / (table.last - table.first + 1)
  let total = 0
  for (let n = dayNumber(from); n <= dayNumber(to); n++)
    for (let cell = 0; cell < grain; cell++) {
      if (grain === grainSize.order) {
        const c = orderCell(cell)
        if (c.market !== index) continue
        if (where === 'online' && c.platform === STORE) continue
        if (where === 'store' && c.platform !== STORE) continue
      } else if (grain === grainSize.market_channel) {
        const c = marketChannelCell(cell)
        if (c.market !== index) continue
        if (where === 'paid_media' && !channels[c.channel]!.paidMedia) continue
      } else if (cell !== index) continue
      total += values[(n - table.first) * grain + cell]!
    }
  return total
}
/** The story's column against the plain world's, over the same cells and days. */
const against = (
  column: Column,
  market: string,
  from: string,
  to: string,
  where?: 'online' | 'store' | 'paid_media',
) => sum(story(), column, market, from, to, where) / sum(plain, column, market, from, to, where)
let storyTable: Table | undefined
const story = () => (storyTable ??= createTable(asOf))

/** For each effect, by name: the words its fact must hold, and the check of the figures. */
const checks: Record<string, { says: RegExp[]; check: () => void }> = {
  'netherlands-online-stop': {
    says: [
      /stopped all online sales to the Netherlands on 13 February 2026/,
      /started again on 25 September 2026/,
      /close to zero/,
    ],
    check: () => {
      expect(against('orders', 'netherlands', '2026-02-13', '2026-09-24', 'online')).toBeCloseTo(
        0.02,
        6,
      )
      expect(against('orders', 'netherlands', '2026-02-13', '2026-09-24', 'store')).toBeCloseTo(
        1,
        9,
      )
      expect(against('orders', 'netherlands', '2026-09-25', '2026-10-22')).toBeCloseTo(1, 9)
      expect(against('orders', 'netherlands', '2026-01-01', '2026-02-12')).toBeCloseTo(1, 9)
    },
  },
  'netherlands-online-stop-sign-ups': {
    says: [/stopped all online sales/],
    check: () => {
      expect(against('signups', 'netherlands', '2026-02-13', '2026-09-24')).toBeCloseTo(0.1, 6)
    },
  },
  'netherlands-gross-sales-checklist': {
    says: [
      /13 February to 24 September 2026/,
      /close to zero/,
      /left out of year-on-year comparisons/,
    ],
    check: () => {
      const online = (from: string, to: string) =>
        sum(story(), 'gross', 'netherlands', from, to, 'online')
      expect(online('2026-07-01', '2026-09-24') / online('2025-07-01', '2025-09-24')).toBeLessThan(
        0.03,
      )
    },
  },
  'norway-online-stop': {
    says: [/4 August 2026/, /almost nothing/],
    check: () => {
      const october = figure('orders.orders', 'norway', '2026-10-01', '2026-10-22')!
      const july = figure('orders.orders', 'norway', '2026-07-01', '2026-07-22')!
      expect(october / july).toBeLessThan(0.05)
      expect(against('orders', 'norway', '2026-01-01', '2026-08-03')).toBeCloseTo(1, 9)
    },
  },
  'norway-online-stop-sign-ups': {
    says: [/4 August 2026/],
    check: () =>
      expect(against('signups', 'norway', '2026-08-04', '2026-10-22')).toBeCloseTo(0.05, 6),
  },
  'mexico-march-2025': {
    says: [
      /In Mexico they were 12 percent higher than in February, most of it in the last week/,
      /28 to 30 March/,
    ],
    check: () => {
      const february = figure('orders.orders', 'mexico', '2025-02-01', '2025-02-28')!
      const march = figure('orders.orders', 'mexico', '2025-03-01', '2025-03-31')!
      // 12.00 percent, as an agent rounds it.
      expect(Math.round((march / february - 1) * 10_000) / 100).toBe(12)
      const week = (from: string, to: string) => figure('orders.orders', 'mexico', from, to)!
      const rise = march - february
      expect(week('2025-03-25', '2025-03-31') - week('2025-03-01', '2025-03-07')).toBeGreaterThan(
        rise / 2,
      )
    },
  },
  'united-kingdom-october-week': {
    // The prove template asks why United Kingdom orders are higher than usual that week.
    says: [/launch campaign/],
    check: () =>
      expect(against('orders', 'united_kingdom', '2026-10-05', '2026-10-11')).toBeCloseTo(1.3, 6),
  },
  'spain-october-week': {
    says: [],
    check: () => {
      const week = figure('orders.orders', 'spain', '2026-10-01', '2026-10-07')!
      const before = figure('orders.orders', 'spain', '2026-09-24', '2026-09-30')!
      expect(week / before).toBeLessThan(0.85)
      expect(against('orders', 'spain', '2026-10-01', '2026-10-07')).toBeCloseTo(0.78, 6)
    },
  },
  'france-booked-twice': {
    says: [
      /some orders were booked twice/,
      /took them out again on 19 May/,
      /Higher orders in France from 12 to 18 May 2026/,
    ],
    check: () => {
      const week = figure('orders.orders', 'france', '2026-05-12', '2026-05-18')!
      const paid = sum(story(), 'paid', 'france', '2026-05-12', '2026-05-18')
      expect(week / paid).toBeCloseTo(1.9, 6)
      // Net of the 19 May reversal, the orders are what customers paid.
      const net = figure('orders.orders', 'france', '2026-05-12', '2026-05-19')!
      expect(net).toBeCloseTo(sum(story(), 'paid', 'france', '2026-05-12', '2026-05-19'), 1)
    },
  },
  'sweden-bank-transfers': {
    says: [/before 19 January 2026/, /left out bank transfers/],
    check: () => {
      expect(against('orders', 'sweden', '2025-01-01', '2026-01-18')).toBeCloseTo(0.85, 6)
      expect(against('orders', 'sweden', '2026-01-19', '2026-10-22')).toBeCloseTo(1, 9)
    },
  },
  'poland-crowns': {
    says: [/Poland orders in Poland crowns/, /Convert them to euros at the rate of the day/],
    check: () => {
      const byDay = (measure: string) =>
        load(
          {
            measures: [measure],
            filters: [
              { member: `${measure.split('.')[0]}.market`, operator: 'equals', values: ['poland'] },
            ],
            timeDimensions: [
              {
                dimension: timeOf[measure.split('.')[0]!]!,
                dateRange: ['2026-07-01', '2026-09-30'],
                granularity: 'day',
              },
            ],
          },
          asOf,
        ).data.map((row) => row[measure] as number)
      const crowns = byDay('orders.orders')
      const rates = byDay('rates.local_per_euro')
      expect(crowns).toHaveLength(92)
      const euros = crowns.reduce((total, value, i) => total + value / rates[i]!, 0)
      expect(euros / sum(story(), 'paid', 'poland', '2026-07-01', '2026-09-30')).toBeCloseTo(1, 4)
      expect(Math.min(...rates)).toBeGreaterThan(4)
    },
  },
  'germany-last-day': {
    says: [/yesterday's orders are always short/, /07:00/],
    check: () => {
      expect(against('orders', 'germany', '2026-10-22', '2026-10-22')).toBeCloseTo(0.6, 6)
      expect(against('orders', 'germany', '2026-10-01', '2026-10-21')).toBeCloseTo(1, 9)
    },
  },
  'netherlands-vat-2025': {
    says: [/We report Netherlands orders before VAT/],
    check: () => expect(against('orders', 'netherlands', '2025-03-16', '2025-05-05')).toBe(1),
  },
  'italy-promotions-paused': {
    says: [/from 18 April to 30 May 2026/, /We gave no welcome discounts in Italy/],
    check: () => {
      const paused = figure('marketing.discount_cost', 'italy', '2026-04-18', '2026-05-30')!
      const year = figure('marketing.discount_cost', 'italy', '2025-04-18', '2025-05-30')!
      expect(paused / year).toBeLessThan(0.02)
    },
  },
  'norway-vat-discounts': {
    says: [/from 3 August 2025 to 5 June 2026/, /discount cost there is lower/],
    check: () =>
      expect(against('discounts', 'norway', '2025-08-03', '2026-06-05')).toBeCloseTo(0.55, 6),
  },
  'norway-vat-conversion': {
    says: [/Lower conversion in Norway/],
    check: () => {
      const during = figure('marketing.conversion_rate', 'norway', '2025-08-03', '2026-06-05')!
      const before = figure('marketing.conversion_rate', 'norway', '2025-01-01', '2025-08-02')!
      expect(during / before).toBeLessThan(0.95)
    },
  },
  'norway-returns-definition': {
    says: [/earlier weeks read about 4 percent higher/, /28 April 2026/],
    check: () => {
      expect(against('returns', 'norway', '2025-01-01', '2026-04-27')).toBeCloseTo(1.04, 6)
      expect(against('returns', 'norway', '2026-04-28', '2026-08-03')).toBeCloseTo(1, 9)
    },
  },
  'norway-units-test-accounts': {
    says: [/Units sold in Norway leaves out the 312 accounts/, /From 29 May 2026/],
    check: () => {
      expect(against('units', 'norway', '2026-05-29', '2026-08-03')).toBeCloseTo(0.96, 6)
      expect(against('units', 'norway', '2026-01-01', '2026-05-28')).toBeCloseTo(1, 9)
    },
  },
  'norway-on-time-definition': {
    says: [/From 24 May 2026/, /earlier months read higher/],
    check: () => {
      const after = figure(
        'operations.on_time_shipping_rate',
        'norway',
        '2026-05-24',
        '2026-07-31',
      )!
      const before = figure(
        'operations.on_time_shipping_rate',
        'norway',
        '2026-03-01',
        '2026-05-23',
      )!
      expect(after).toBeLessThan(before - 0.05)
    },
  },
  'norway-provider-contacts': {
    says: [/9 July 2025/, /stayed high until 15 December 2025/],
    check: () =>
      expect(against('contacts', 'norway', '2025-07-09', '2025-12-15')).toBeCloseTo(1.8, 6),
  },
  'norway-campaign': {
    says: [/24 March 2026/, /Its ads stopped on 9 May 2026/],
    check: () =>
      expect(against('spend', 'norway', '2026-03-24', '2026-05-08', 'paid_media')).toBeCloseTo(
        2.5,
        6,
      ),
  },
  'norway-promotions-paused': {
    says: [/9 May 2026/, /we haven't run a paid campaign there since/],
    check: () => {
      expect(
        figure('marketing.return_on_ad_spend', 'norway', '2026-05-09', '2026-10-22'),
      ).toBeNull()
      expect(
        figure('marketing.return_on_ad_spend', 'norway', '2026-01-01', '2026-05-08'),
      ).toBeGreaterThan(1)
    },
  },
  'spain-margin': {
    says: [/Weekly gross margin in Spain has ranged from 38 to 55 percent/],
    check: () => {
      const weeks = load(
        {
          measures: ['basket.gross_margin'],
          filters: [{ member: 'basket.market', operator: 'equals', values: ['spain'] }],
          timeDimensions: [
            {
              dimension: 'basket.order_day',
              dateRange: ['2025-01-06', '2026-10-18'],
              granularity: 'week',
            },
          ],
        },
        asOf,
      ).data.map((row) => row['basket.gross_margin'] as number)
      expect(weeks.length).toBeGreaterThan(90)
      expect(Math.min(...weeks)).toBeGreaterThanOrEqual(0.38)
      expect(Math.max(...weeks)).toBeLessThanOrEqual(0.55)
      expect(Math.max(...weeks) - Math.min(...weeks)).toBeGreaterThan(0.08)
    },
  },
  'spain-first-buyers-day-later': {
    says: [/21 October 2025/, /first-time buyers land a day later than before/],
    check: () => {
      const day = (d: string) => figure('customers.first_time_buyers', 'spain', d, d)!
      expect(day('2025-10-21')).toBeLessThan(day('2025-10-20') / 2)
      expect(against('first_buyers', 'spain', '2025-10-21', '2025-10-21')).toBeCloseTo(0.2, 6)
    },
  },
  'spain-sign-ups-last-day': {
    says: [/Yesterday's count is short until about 10:00/],
    check: () => {
      expect(against('signups', 'spain', '2026-10-22', '2026-10-22')).toBeCloseTo(0.5, 6)
      expect(against('signups', 'spain', '2026-10-01', '2026-10-21')).toBeCloseTo(1, 9)
    },
  },
  'canada-returns-september-week': {
    says: [],
    check: () =>
      expect(against('returns', 'canada', '2026-09-14', '2026-09-20')).toBeCloseTo(1.35, 6),
  },
  'germany-contacts-august-week': {
    says: [],
    check: () =>
      expect(against('contacts', 'germany', '2026-08-03', '2026-08-09')).toBeCloseTo(1.6, 6),
  },
}

describe('the world agrees with the story', () => {
  it('names a fact of the demo library for every explained effect, by its title', () => {
    for (const effect of storyEffects) {
      if (!effect.fact) continue
      const title = effect.fact.id === null ? norwayStop.title : items.get(effect.fact.id)?.title
      expect(title, effect.name).toBe(effect.fact.title)
    }
  })

  it('checks every effect', () => {
    expect(Object.keys(checks).sort()).toEqual(storyEffects.map((e) => e.name).sort())
  })

  it.each(storyEffects.map((e) => [e.name, e] as const))('%s', (name, effect) => {
    const { says, check } = checks[name]!
    if (effect.fact) for (const words_ of says) expect(words(effect.fact.id), name).toMatch(words_)
    else expect(says).toEqual([])
    check()
  })

  it('leaves the unexplained changes unexplained: no event or note starts near them', () => {
    const unexplained: [string, string, string, string][] = [
      ['orders', 'spain', '2026-10-01', '2026-10-07'],
      ['returns', 'canada', '2026-09-14', '2026-09-20'],
      ['support_contacts', 'germany', '2026-08-03', '2026-08-09'],
    ]
    expect(storyEffects.filter((e) => e.fact === null)).toHaveLength(unexplained.length)
    for (const [metric, market, from, to] of unexplained) {
      const near = [...items.values()].filter((item) => {
        const markets_ = item.scope.dimensionValues
          .filter((v) => v.dimension === 'market')
          .map((v) => v.value)
        return (
          (item.kind === 'event' || item.kind === 'note') &&
          (item.scope.metrics.length === 0 || item.scope.metrics.includes(metric)) &&
          (markets_.length === 0 || markets_.includes(market)) &&
          dayNumber(item.validity.start) >= dayNumber(from) - 14 &&
          item.validity.start <= to
        )
      })
      expect(
        near.map((item) => item.title),
        `${metric} in ${market}`,
      ).toEqual([])
    }
  })
})
