import { describe, expect, it } from 'vitest'
import { topicFor } from '../../../src/domain/gap-reports.ts'
import { leftOver } from '../../../src/domain/scope.ts'
import type { Term } from '../../../src/domain/vocabulary.ts'
import { scopeOf } from '../../../src/server/mcp/service.ts'
import type { ServingBundle } from '../../../src/server/modules/editions/types.ts'
import { larchwoodMetricArea, larchwoodTerms } from './topics-lab.ts'

/*
  The topics stress test (29 November 2026) as regression tests: its scenarios, each call read by
  get_context's own reader (`scopeOf`) and kept as the gateway keeps it (`topicFor`, with the
  Partly read bit). A topic is the exact scope, so what matters is which calls share a key.
  INVENTED DATA ONLY: the Larchwood names of the topics lab.
*/

const TODAY = '2026-11-27'
const bundleOf = (terms: readonly Term[], areas: readonly string[]) =>
  ({ terms, areas: areas.map((name) => ({ name })) }) as unknown as ServingBundle
const larchwood = bundleOf(larchwoodTerms, ['Sales', 'Marketing', 'Customer value', 'Paid media'])

/** The topic key a get_context call keeps, or null when it could not be read. */
function keyOf(
  question: string,
  { bundle = larchwood, metricArea = larchwoodMetricArea, today = TODAY } = {},
): string | null {
  const { scope } = scopeOf({ question }, bundle, today)
  return scope.status === 'resolved'
    ? topicFor(scope.scope, metricArea, leftOver(scope) > 0).key
    : null
}
/** How many calls each topic gets: a scenario's calls, as the topic counts keep them. */
function tally(calls: readonly [question: string, times: number, today?: string][]) {
  const counts = new Map<string | null, number>()
  for (const [question, times, today] of calls) {
    const key = keyOf(question, today ? { today } : {})
    counts.set(key, (counts.get(key) ?? 0) + times)
  }
  return Object.fromEntries([...counts].map(([key, n]) => [key ?? 'could not be read', n]))
}

describe('the stress test scenarios (F1, Partly read)', () => {
  it('1: one meaning in many wordings keeps the ones that dropped a word apart', () => {
    expect(
      tally([
        ['What was the on-time shipping rate in Sweden in July 2026?', 2],
        ['Sweden on-time shipping rate July 2026', 1],
        ['How was on-time shipping in Sweden in July 2026?', 1],
        ['Swedish on-time shipping rate, July 2026', 2],
        ['on-time shipping rate in Swden in July 2026', 1],
        ['Share of parcels delivered on time in Sweden in July 2026', 1],
        ['Leveringer i tide i Sverige i juli 2026', 1],
      ]),
    ).toEqual({
      '|metric:on_time_shipping_rate|val:market/sweden|2026-07': 4,
      // "Swedish" is a language's word: the reader says nothing about it, so the bit cannot either.
      '|metric:on_time_shipping_rate||2026-07': 2,
      '|metric:on_time_shipping_rate||2026-07|partly': 1,
      '||val:market/sweden|2026-07|partly': 1,
      'could not be read': 1,
    })
  })

  it('2: five places that read alike no longer add up to the clean topic', () => {
    // Before, one topic of 5 that opened a card "asked 8 times" with scenario 1's calls.
    expect(
      tally([
        ['On-time shipping rate in Denmark in June 2026', 1],
        ['On-time shipping rate in Jordan in June 2026', 1],
        ['On-time shipping rate in the Nordics in June 2026', 1],
        ['On-time shipping rate in all markets in June 2026', 1],
        ['On-time shipping rate in Germnay in June 2026', 1],
      ]),
    ).toEqual({
      '|metric:on_time_shipping_rate||2026-06': 1,
      '|metric:on_time_shipping_rate||2026-06|partly': 4,
    })
  })

  it('3: two questions in one call are one topic, every word read (F5 asks agents not to)', () => {
    expect(
      tally([
        ['Support contacts in Canada and customer lifetime value in Mexico in May 2026', 3],
        ['Customer lifetime value in Canada and support contacts in Mexico in May 2026', 3],
      ]),
    ).toEqual({
      '|metric:customer_lifetime_value,metric:support_contacts|val:market/canada,val:market/mexico|2026-05': 6,
    })
  })

  it('4 and 5: one subject in several shapes stays in exact sets, each read in full', () => {
    expect(
      tally([
        ['Conversion rate in Sweden in April 2026', 3],
        ['Conversion rate and online share in Sweden in April 2026', 3],
        ['Online share in Sweden in April 2026', 3],
      ]),
    ).toEqual({
      'area_marketing|metric:conversion_rate|val:market/sweden|2026-04': 3,
      '|metric:conversion_rate,metric:online_share|val:market/sweden|2026-04': 3,
      'area_sales|metric:online_share|val:market/sweden|2026-04': 3,
    })
    expect(
      tally([
        ['Gross sales in Germany on iOS from marketplace in March 2026', 2],
        ['Marketplace gross sales on iOS in Germany, March 2026', 2],
        ['Gross sales in Germany on iOS in March 2026', 2],
        ['Gross sales in Germany from marketplace in March 2026', 2],
        ['Gross sales in Germany in March 2026', 2],
      ]),
    ).toEqual({
      'area_sales|metric:gross_sales|val:channel/marketplace,val:market/germany,val:platform/ios|2026-03': 4,
      'area_sales|metric:gross_sales|val:market/germany,val:platform/ios|2026-03': 2,
      'area_sales|metric:gross_sales|val:channel/marketplace,val:market/germany|2026-03': 2,
      'area_sales|metric:gross_sales|val:market/germany|2026-03': 2,
    })
  })

  it('6: the same question across a month edge is two months of one scope', () => {
    expect(
      tally([
        ['First-time buyers in France yesterday', 3, '2026-12-01'],
        ['First-time buyers in France yesterday', 3, '2026-12-02'],
      ]),
    ).toEqual({
      'area_customer_value|metric:first_time_buyers|val:market/france|2026-11': 3,
      'area_customer_value|metric:first_time_buyers|val:market/france|2026-12': 3,
    })
  })

  it('7: one clear question asked six times is one clean topic of six', () => {
    expect(tally([['Units per order in Canada in February 2026', 6]])).toEqual({
      'area_sales|metric:units_per_order|val:market/canada|2026-02': 6,
    })
  })
})
