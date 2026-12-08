import { describe, expect, it } from 'vitest'
import { DEMO_DAY, keyOf, valueOf } from './ask-eval/figure-key.ts'
import { figuresCases } from './ask-eval/figures-cases.ts'
import type { FigureKey } from './ask-eval/types.ts'
import type { CubeQuery } from '../figures/query.ts'

/*
  The answer keys of the figures harness (tests/web/ask-eval/figure-key.ts): worked out by the data
  tool's own code, so a key and the figures an agent loads can never disagree, and each case's key
  states what its story says.
*/

const orders = (market: string, from: string, to: string): CubeQuery => ({
  measures: ['orders.orders'],
  timeDimensions: [{ dimension: 'orders.order_day', dateRange: [from, to] }],
  filters: [{ member: 'orders.market', operator: 'equals', values: [market] }],
})

describe('a figure key', () => {
  it('reads the value the data tool gives, and a percent change against another period', () => {
    const march = orders('mexico', '2025-03-01', '2025-03-31')
    const february = orders('mexico', '2025-02-01', '2025-02-28')
    const value = keyOf({ query: march, give: 'value', within: { relative: 0.01 } })
    expect(value).toBeGreaterThan(0)
    // The fact says Mexico's orders in March 2025 are 12 percent above February's.
    const change = keyOf({
      query: march,
      against: february,
      give: 'percent_change',
      within: { points: 0.5 },
    })
    expect(change).toBeCloseTo(12, 1)
    expect(
      keyOf({ query: march, against: february, give: 'change', within: { relative: 0.01 } }),
    ).toBeCloseTo(value - valueOf(february, DEMO_DAY), 5)
    expect(
      keyOf({ query: march, against: february, give: 'share', within: { points: 1 } }),
    ).toBeCloseTo(112, 0)
  })

  it('reads the plain world where a case asks for what the number would have been', () => {
    const week = orders('france', '2026-05-12', '2026-05-18')
    const story = keyOf({ query: week, give: 'value', within: { relative: 0.1 } })
    const plain = keyOf({ query: week, give: 'value', world: 'plain', within: { relative: 0.1 } })
    // The week was booked twice, about 1.9 times.
    expect(story / plain).toBeGreaterThan(1.7)
    expect(story / plain).toBeLessThan(2.1)
  })

  it('says a share as a person says it, and reads the day asked on', () => {
    const margin: CubeQuery = {
      measures: ['basket.gross_margin'],
      timeDimensions: [{ dimension: 'basket.order_day', dateRange: ['2026-10-12', '2026-10-18'] }],
      filters: [{ member: 'basket.market', operator: 'equals', values: ['spain'] }],
    }
    const key: FigureKey = { query: margin, give: 'value', within: { points: 0.3 }, scale: 100 }
    const percent = keyOf(key)
    expect(percent).toBeGreaterThan(30)
    expect(percent).toBeLessThan(70)
    expect(keyOf(key, '2026-11-01')).toBe(percent)
    // Its data ends the day before: asking on the first day of the range has none of it.
    expect(() =>
      keyOf({ ...key, query: orders('spain', '2026-10-12', '2026-10-18') }, '2026-10-12'),
    ).toThrow()
  })

  it('refuses a query that gives no single number, and a change with no period to compare', () => {
    expect(() =>
      keyOf({
        query: {
          measures: ['orders.orders'],
          timeDimensions: [
            {
              dimension: 'orders.order_day',
              dateRange: ['2026-10-01', '2026-10-07'],
              granularity: 'day',
            },
          ],
        },
        give: 'value',
        within: { relative: 0.01 },
      }),
    ).toThrow(/one row/)
    expect(() =>
      keyOf({
        query: orders('spain', '2026-10-01', '2026-10-07'),
        give: 'change',
        within: { points: 1 },
      }),
    ).toThrow(/names the period/)
  })

  it('works out for every case that has one', () => {
    for (const c of figuresCases) {
      const figure = c.turns[0]!.expect?.figure
      if (figure) expect(Number.isFinite(keyOf(figure, c.asOf)), c.id).toBe(true)
    }
  })

  it('states the story where a case is about what an agent loads, and says it was not mistaken', () => {
    const byId = (id: string) => figuresCases.find((c) => c.id === id)!.turns[0]!.expect!.figure!
    // Norway's orders after the stop, against before it: almost nothing is left.
    expect(keyOf(byId('N06'))).toBeLessThan(-95)
    // Spain's unexplained week: about 22 percent lower.
    expect(keyOf(byId('N09'))).toBeLessThan(-18)
    expect(keyOf(byId('N09'))).toBeGreaterThan(-28)
    // The United Kingdom's week: about 30 percent higher.
    expect(keyOf(byId('N08'))).toBeGreaterThan(24)
    expect(keyOf(byId('N08'))).toBeLessThan(36)
  })
})
