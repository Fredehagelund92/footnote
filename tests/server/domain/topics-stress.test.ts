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
  Partly read bit). A topic is the exact scope, so what matters is which calls share a key. Then
  the by-word rule (F3) on invented companies whose dimensions have names of several shapes:
  Footnote cannot know which dimensions a company has, so no name is special.
  INVENTED DATA ONLY: the Larchwood names of the topics lab, and three companies made up here.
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

const term = (
  key: string,
  kind: Term['kind'],
  name: string,
  aliases: string[] = [],
  parentKey: string | null = null,
): Term => ({ key, kind, name, aliases, parentKey, areaId: null, definitionRefs: [] })
/** An invented company: its metrics, and its dimensions with their values. */
function company(
  metrics: [key: string, name: string, aliases?: string[]][],
  dimensions: [key: string, name: string, values: string[], aliases?: string[]][],
) {
  return bundleOf(
    [
      ...metrics.map(([key, name, aliases]) => term(`metric:${key}`, 'metric', name, aliases)),
      ...dimensions.flatMap(([key, name, values, aliases]) => [
        term(`dim:${key}`, 'dimension', name, aliases),
        ...values.map((value) =>
          term(
            `val:${key}/${value.toLowerCase().replace(/ /g, '_')}`,
            'dimension_value',
            value,
            [],
            `dim:${key}`,
          ),
        ),
      ]),
    ],
    ['Care'],
  )
}
/** Six dimensions named by everyday words; "Team" is a value of Plan too, as it may be. */
const everyday = company(
  [
    ['revenue', 'Revenue'],
    ['tickets', 'Tickets'],
    ['visits', 'Visits'],
  ],
  [
    ['plan', 'Plan', ['Free', 'Pro']],
    ['type', 'Type', ['Returning']],
    ['source', 'Source', ['Web', 'Referral']],
    ['status', 'Status', ['Closed', 'Pending']],
    ['level', 'Level', ['Basic', 'Advanced']],
    ['team', 'Team', ['Support', 'Success']],
  ],
)
/** Three dimensions, one of two words with a shorter other name. */
const grocer = company(
  [
    ['sales', 'Sales', ['Turnover']],
    ['footfall', 'Footfall'],
  ],
  [
    ['store', 'Store', ['Oslo Central', 'Bergen Harbour']],
    ['brand', 'Brand', ['Alder', 'Birch']],
    ['customer_tier', 'Customer tier', ['Gold', 'Silver'], ['Tier']],
  ],
)
/** No dimension at all. */
const saas = company([['mrr', 'MRR', ['Monthly recurring revenue']]], [])

/** The dimensions a question asks to split by: those its scope names with no value. */
function splitsOf(question: string, bundle: ServingBundle) {
  const { scope } = scopeOf({ question }, bundle, TODAY)
  if (scope.status !== 'resolved') return null
  return Object.entries(scope.scope.filters)
    .filter(([, values]) => !values.length)
    .map(([dimension]) => dimension)
}

describe('a dimension named without a value counts only as a split (F3)', () => {
  it.each([
    ['Revenue by plan in October 2026', ['dim:plan']],
    ['Tickets by status and team in October 2026', ['dim:status', 'dim:team']],
    ['Tickets per level, source or team', ['dim:level', 'dim:source', 'dim:team']],
    ['Revenue for each plan in October 2026', ['dim:plan']],
    ['Visits across every source', ['dim:source']],
    ['Which source brought the most visits in October 2026?', ['dim:source']],
    ['Tickets split by status, broken down by team', ['dim:status', 'dim:team']],
    ['Revenue grouped by the plan', ['dim:plan']],
  ])('everyday names, asked as a split: %s', (question, dimensions) => {
    expect(splitsOf(question, everyday)).toEqual(dimensions)
  })

  it.each([
    'What is the plan for revenue next quarter?',
    'What is the status of the revenue report?',
    'Where does the visits number come from, what source?',
    'At what level are tickets this month?',
    'Revenue status for October 2026',
    'What type of visits do we get?',
  ])('everyday names, used as everyday words: %s', (question) => {
    expect(splitsOf(question, everyday)).toEqual([])
  })

  it.each([
    ['What is the plan?', ['dim:plan']],
    ['What does status mean?', ['dim:status']],
  ])(
    'a name with nothing else to read is what the question is about: %s',
    (question, dimensions) => {
      expect(splitsOf(question, everyday)).toEqual(dimensions)
    },
  )

  it('keeps values and a split apart: a value is read wherever it is, a split only as one', () => {
    const { scope } = scopeOf(
      { question: 'Revenue on the Pro plan by source in October 2026' },
      everyday,
      TODAY,
    )
    expect(scope.status === 'resolved' && scope.scope.filters).toEqual({
      'dim:plan': ['val:plan/pro'],
      'dim:source': [],
    })
  })

  it.each([
    ['Sales by brand and customer tier in October 2026', ['dim:brand', 'dim:customer_tier']],
    ['Sales by tier in October 2026', ['dim:customer_tier']],
    ['Footfall by store, brand and tier', ['dim:brand', 'dim:customer_tier', 'dim:store']],
    ['Store sales in October 2026', []],
    ['Sales to our top tier customers', []],
  ])('names of other shapes: %s', (question, dimensions) => {
    expect(splitsOf(question, grocer)).toEqual(dimensions)
  })

  it('reads a company with no dimension at all as before', () => {
    expect(splitsOf('MRR by plan in October 2026', saas)).toEqual([])
    expect(splitsOf('Monthly recurring revenue in October 2026', saas)).toEqual([])
  })

  it.each([
    ['Orders by market and channel in August 2026', ['dim:channel', 'dim:market']],
    ['Which market had the most orders in August 2026?', ['dim:market']],
    ['Orders in each market, by platform', ['dim:market', 'dim:platform']],
    ['Net revenue by market, channel and platform', ['dim:channel', 'dim:market', 'dim:platform']],
    ['Orders for our best market', []],
    ['Tell me about our best market', ['dim:market']],
    ['How do product returns compare?', []],
  ])('the Larchwood names: %s', (question, dimensions) => {
    expect(splitsOf(question, larchwood)).toEqual(dimensions)
  })
})
