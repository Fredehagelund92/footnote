import { describe, expect, it } from 'vitest'
import { askedTotals, askedWeeks, listedTopics, visibleTotal } from '../../../src/domain/gaps.ts'
import {
  readerDomains,
  readerSubjects,
  zeroCounts,
  type ViewScope,
} from '../../../src/domain/observability.ts'
import { worldBundle } from './case-world.ts'

// One rule for a count a person may see (FR-614, FR-620), wherever Ask states one: every display
// rule the app has, each held on Ask's own answers. A count under the minimum is hidden, a floor
// shows where a page shows one, and no count is shown that gives a hidden one away by subtraction.

const topic = (subject: string, calls: number, nothing: number, month = '2026-10') => ({
  id: `${subject} ${month}`,
  domain: 'area_a' as string | null,
  subject,
  month,
  counts: { ...zeroCounts(), grounded: calls - nothing, missing: nothing },
})

const DAY = '2026-10-22'
const dayOf = (topics: readonly ReturnType<typeof topic>[]) =>
  topics.map((t) => ({ day: DAY, domain: t.domain, counts: t.counts }))

/** What a reader has of these topics. */
const asReader = (
  topics: ReturnType<typeof topic>[],
  reader: ViewScope = { admin: true, areas: [] },
  owners: Record<string, ViewScope[]> = {},
) => readerSubjects({ topics, days: dayOf(topics), dates: [DAY], minimum: 5, reader, owners })

describe('the one source of what agents asked', () => {
  it('hides a count from one to under the minimum, and never lists it', () => {
    const [small] = asReader([topic('small', 3, 0), topic('big', 40, 0)])
    expect(small).toMatchObject({ count: null, atLeast: 0 })
    expect(listedTopics([small!], 5)).toEqual([])
  })

  it('keeps zero and what the view shows, and never reads a hidden count as zero', () => {
    const subjects = asReader([topic('a', 20, 0), topic('b', 21, 7), topic('c', 22, 2)])
    const found = (key: string) => subjects.find((s) => s.key === key)!
    expect(found('a').nothing).toBe(0)
    expect(found('c').nothing).toBeNull()
  })

  it('gives a person their own page, and any other topic its owners’ strictest view', () => {
    const topics = [
      topic('sales', 14, 0),
      { ...topic('small', 8, 0), domain: 'area_b' },
      { ...topic('other', 40, 0), domain: 'area_b' },
    ]
    const owner: ViewScope = { admin: false, areas: ['area_a'] }
    const broad: ViewScope = { admin: false, areas: ['area_a', 'area_b'] }
    const owners = { area_a: [owner], area_b: [broad] }
    const page = asReader(topics, owner, owners)
    const nobody = asReader(topics, { admin: false, areas: [] }, owners)
    const of = (rows: typeof page, key: string) => rows.find((s) => s.key === key)!
    expect(of(nobody, 'sales')).toEqual(of(page, 'sales'))
    expect(of(nobody, 'other').count ?? of(nobody, 'other').atLeast).toBeLessThanOrEqual(40)
  })

  it('takes the strictest of several owners: a floor over an exact count, hidden over both', () => {
    const topics = [topic('a', 14, 0), topic('b', 6, 0), { ...topic('c', 30, 0), domain: 'area_b' }]
    const narrow: ViewScope = { admin: false, areas: ['area_a'] }
    const broad: ViewScope = { admin: false, areas: ['area_a', 'area_b'] }
    const views = (scope: ViewScope) => asReader(topics, scope)
    const strict = asReader(topics, { admin: false, areas: [] }, { area_a: [narrow, broad] })
    for (const s of strict) {
      if (s.domain !== 'area_a') continue
      for (const scope of [narrow, broad]) {
        const own = views(scope).find((v) => v.key === s.key)!
        expect(s.count ?? s.atLeast).toBeLessThanOrEqual(own.count ?? own.atLeast)
      }
    }
  })

  it('reads a topic no one owns as the administrators see it', () => {
    const topics = [{ ...topic('a', 30, 0), domain: null }, topic('b', 30, 0)]
    const [nobody] = asReader(topics, { admin: false, areas: [] }, {})
    const [admin] = asReader(topics)
    expect(nobody).toEqual(admin)
  })

  it('shows no count at all in a view that reads under the minimum', () => {
    const only = [topic('a', 4, 0)]
    expect(asReader(only)[0]).toMatchObject({ count: null, atLeast: 0, nothing: null })
  })

  it('leaves a month out of a subject when a view hides it', () => {
    const subjects = asReader([topic('a', 20, 0), topic('a', 3, 0, '2026-09'), topic('b', 40, 0)])
    expect(subjects.find((s) => s.key === 'a')).toMatchObject({ months: ['2026-10'] })
  })

  it('leaves the total of a week as it was: only over shown parts', () => {
    expect(visibleTotal(14, 12, 5)).toBeNull()
    expect(visibleTotal(17, 12, 5)).toBe(17)
  })
})

describe('the weeks a Nothing written yet card draws', () => {
  const week = (week: string, calls: number) => ({ week, calls })

  it('draws the last 8 weeks since the first, a week of none as 0 and a small week hidden', () => {
    const { weeks } = askedWeeks(
      [week('2026-08-24', 12), week('2026-09-07', 9), week('2026-10-05', 3), week('2026-10-19', 6)],
      '2026-08-24',
      '2026-10-19',
      5,
    )
    expect(weeks).toEqual([
      { week: '2026-08-31', calls: 0 },
      { week: '2026-09-07', calls: 9 },
      { week: '2026-09-14', calls: 0 },
      { week: '2026-09-21', calls: 0 },
      { week: '2026-09-28', calls: 0 },
      { week: '2026-10-05', calls: null },
      { week: '2026-10-12', calls: 0 },
      { week: '2026-10-19', calls: 6 },
    ])
  })

  it('starts at the week of the first day, and ends this week', () => {
    expect(askedWeeks([week('2026-10-19', 6)], '2026-10-19', '2026-10-19', 5).weeks).toEqual([
      { week: '2026-10-19', calls: 6 },
    ])
    expect(askedWeeks([], '2026-10-05', '2026-10-19', 5).weeks).toEqual([
      { week: '2026-10-05', calls: 0 },
      { week: '2026-10-12', calls: 0 },
      { week: '2026-10-19', calls: 0 },
    ])
  })

  it('counts the total since the first day, a floor where a hidden week would show by subtraction', () => {
    const total = (...calls: number[]) =>
      askedWeeks(
        calls.map((c, i) => week(`2026-0${i + 1}-05`, c)),
        '2026-01-05',
        '2026-10-19',
        5,
      ).total
    // Weeks before the 8 drawn count too.
    expect(total(12, 6, 9)).toEqual({ calls: 27, atLeast: false })
    // A hidden 3 would be the total less the weeks shown: the shown weeks are a floor.
    expect(total(12, 3, 9)).toEqual({ calls: 21, atLeast: true })
    // Hidden weeks of 3 and 4 are 7 together, at least the minimum: the total gives neither away.
    expect(total(12, 3, 4)).toEqual({ calls: 19, atLeast: false })
    // Under the minimum in all, the total is hidden too, never none.
    expect(total(2, 1)).toEqual({ calls: null, atLeast: false })
    expect(total()).toEqual({ calls: 0, atLeast: false })
  })
})

describe('an item for another group, to a person', () => {
  it('is still told to an agent: get_context does not change', async () => {
    const { answer } = await import('../../../src/domain/answer.ts')
    const said = answer(
      worldBundle,
      { question: 'why did orders drop in Norway?' },
      {
        today: '2026-10-23',
      },
    )
    expect(said.forAnotherGroup).toBe(1)
    expect(said.say).toMatch(/for another group/)
  })
})

describe('the total asked and the topics left out, beside the domain totals', () => {
  const inD = (domain: string, subject: string, calls: number) => ({
    ...topic(subject, calls, 0),
    domain,
  })
  const topics = [inD('d1', 'big', 20), inD('d1', 'x', 3), inD('d1', 'y', 3), inD('d2', 'z', 3)]
  const owners = { d1: [{ admin: false, areas: ['d1'] }], d2: [{ admin: false, areas: ['d2'] }] }
  const views = (reader: ViewScope) => ({
    topics,
    days: dayOf(topics),
    dates: [DAY],
    minimum: 5,
    reader,
    owners,
  })
  const totalsFor = (reader: ViewScope) => {
    const v = views(reader)
    const subjects = readerSubjects(v)
    const listed = subjects.filter((s) => (s.count ?? s.atLeast) >= 5)
    const domains = readerDomains(v)
    return {
      domains,
      ...askedTotals(
        listed.map((s) => ({ domain: s.domain, size: s.count ?? s.atLeast })),
        subjects.filter((s) => !listed.includes(s)).reduce((n, s) => n + s.calls, 0),
        subjects.reduce((n, s) => n + s.calls, 0),
        domains,
        5,
      ),
    }
  }

  it('gives a reader with no page the totals of the domains whose owners show one', () => {
    expect(readerDomains(views({ admin: false, areas: [] }))).toEqual({ d1: 26 })
  })

  it('gives an owner their own domain total', () => {
    expect(readerDomains(views({ admin: false, areas: ['d1'] }))).toEqual({ d1: 26 })
  })

  it('leaves out a total and a hidden count that a domain total would work a 3 out of', () => {
    for (const reader of [
      { admin: false, areas: [] },
      { admin: false, areas: ['d1'] },
    ] as ViewScope[]) {
      expect(totalsFor(reader)).toMatchObject({ asked: null, hidden: null })
    }
  })

  it('keeps them when what is left is zero or at least the minimum', () => {
    expect(askedTotals([{ domain: 'd1', size: 20 }], 6, 26, { d1: 26 }, 5)).toEqual({
      asked: 26,
      hidden: 6,
    })
    expect(askedTotals([{ domain: 'd1', size: 20 }], 12, 32, { d1: 26 }, 5)).toEqual({
      asked: 32,
      hidden: 12,
    })
  })

  it('does not name a topic that a view the reader is held to does not show at all', () => {
    const quiet = [inD('d1', 'few', 2)]
    const [s] = readerSubjects({
      topics: quiet,
      days: dayOf(quiet),
      dates: [DAY],
      minimum: 5,
      reader: { admin: false, areas: ['d1'] },
      owners,
    })
    expect(s).toMatchObject({ seen: false, count: null, atLeast: 0 })
  })
})
