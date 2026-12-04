import { describe, expect, it } from 'vitest'
import { atOf, cards } from '@/api/mock/data/inbox'
import type { Inbox } from '@/api'
import { inboxRows, INBOX_GROUPS, rowId, VIEW_PARAMS, type InboxRow } from '@/lib/inbox-rows'
import {
  arrange,
  inboxFacet,
  passesView,
  shape,
  viewRowsOf,
  waitedWords,
  type ViewRow,
} from '@/lib/inbox-view'
import { INBOX_VIEW, type InboxDisplay } from '@/lib/list-view'
import { chipsFrom, INBOX_FIELD_KEYS, INBOX_KIND_KEYS } from '@/lib/obs-chips'
import type { InboxCard } from '@/model/inbox'

// The Inbox as the person shows it: chips narrow the rows by domain, kind and how long they have
// waited, and Display groups and orders what is left. A view only narrows: what needs the person
// past it is counted.

const me = 'Jon Abara'
const DAY = 86_400_000
const today = Date.parse('2026-10-23T00:00:00Z')
const card = (id: string, extra: Partial<InboxCard>): InboxCard => ({
  ...cards[0]!,
  id,
  for: me,
  suggestion: undefined,
  source: undefined,
  ...extra,
})
const inbox = (list: InboxCard[], extra: Partial<Inbox> = {}): Inbox => ({
  cards: list,
  waiting: [],
  sent: [],
  done: {},
  opened: {},
  reviewed: {},
  week: { asked: 0, askedAtLeast: 0, askedToday: false, found: 0, nothing: 0, mostAbout: null },
  mentions: [],
  later: {},
  ...extra,
})
const LIST = [
  card('s1', { type: 'suggestion', domain: 'sales', at: '2026-10-23T09:12:00Z' }),
  card('s2', { type: 'suggestion', domain: 'marketing', at: '2026-10-20T10:00:00Z' }),
  card('g1', { type: 'gap', domain: 'sales', at: '2026-09-02T09:00:00Z' }),
  card('c1', { type: 'check', domain: 'marketing', at: '2026-10-02T09:00:00Z' }),
  card('f1', { type: 'flag', domain: 'sales' }),
]
const rowsOf = (list = LIST, extra?: Partial<Inbox>) => inboxRows(inbox(list, extra), me, {}).rows
const domainOf = (r: InboxRow) => (r.kind === 'card' ? r.card.domain : undefined)
const view = (rows = rowsOf()) => viewRowsOf(rows, domainOf, today)
const names = { sales: 'Sales', marketing: 'Marketing' } as Record<string, string>
const display = (d: Partial<InboxDisplay> = {}): InboxDisplay => ({
  group: 'kind',
  sort: 'need',
  rows: 'fit',
  time: 'came',
  ...d,
})
const ids = (rows: readonly InboxRow[]) => rows.map(rowId)
const q = (s: string) => new URLSearchParams(s)

describe('how long a card has waited', () => {
  it('counts whole days by the service day, and a card with no time has none', () => {
    const by = new Map(view().map((r) => [rowId(r.row), r]))
    expect(by.get('s1')).toMatchObject({ days: 0, waited: 'today' })
    expect(by.get('s2')).toMatchObject({ days: 3, waited: 'week' })
    expect(by.get('g1')).toMatchObject({ days: 51, waited: 'longer' })
    expect(by.get('f1')).toMatchObject({ days: undefined, waited: undefined })
  })

  it('reads a card from later than the service day as today, never as a negative wait', () => {
    const [r] = view(rowsOf([card('x', { at: new Date(today + 3 * DAY).toISOString() })]))
    expect(r).toMatchObject({ days: 0, waited: 'today' })
  })

  it('says it in a word or two', () => {
    expect([0, 1, 6, 13, 14, 51].map(waitedWords)).toEqual([
      'Today',
      '1 day',
      '6 days',
      '13 days',
      '2 weeks',
      '7 weeks',
    ])
  })

  it('gives every card of the demo a time from its words', () => {
    expect(atOf('Today, 09:12')).toBe('2026-10-23T09:12:00Z')
    expect(atOf('Yesterday, 16:40')).toBe('2026-10-22T16:40:00Z')
    expect(atOf('This week')).toBe('2026-10-20T09:00:00Z')
    expect(atOf('Since 2 Oct')).toBe('2026-10-02T09:00:00Z')
    expect(atOf('Tue 20 Oct')).toBe('2026-10-20T09:00:00Z')
    expect(atOf('28 Nov 2025')).toBe('2025-11-28T09:00:00Z')
  })
})

describe('the chips', () => {
  it('keep a row with one of a chip’s values, every chip together, and leave out with is not', () => {
    const rows = view()
    const kept = (s: string) =>
      rows.filter((r) => passesView(r, chipsFrom(q(s), INBOX_FIELD_KEYS))).map((r) => rowId(r.row))
    expect(kept('domain=sales')).toEqual(['s1', 'g1', 'f1'])
    expect(kept('domain=sales&kind=suggestion,gap')).toEqual(['s1', 'g1'])
    expect(kept('kind=!suggestion')).toEqual(['g1', 'f1', 'c1'])
    expect(kept('waited=longer')).toEqual(['g1', 'c1'])
    // A card with no time has no age: Waiting is not keeps it.
    expect(kept('waited=!longer')).toEqual(['s1', 's2', 'f1'])
  })

  it('read the Inbox’s own kinds and ages from the address, and drop any other', () => {
    expect(chipsFrom(q('kind=suggestion,note&waited=week,ever'), INBOX_FIELD_KEYS)).toEqual([
      { key: 'card', values: ['suggestion'] },
      { key: 'waited', values: ['week'] },
    ])
  })

  it('count each value over the rows the other chips let through, the most first', () => {
    const chips = chipsFrom(q('domain=sales&kind=gap'), INBOX_FIELD_KEYS)
    const kinds = inboxFacet(view(), chips, 'card', ['suggestion', 'gap', 'flag', 'check'])
    expect(kinds.map((f) => [f.value, f.topics])).toEqual([
      ['suggestion', 1],
      ['gap', 1],
      ['flag', 1],
      ['check', 0],
    ])
    const waited = inboxFacet(view(), [], 'waited', ['today', 'week', 'longer'])
    expect(waited.map((f) => f.topics)).toEqual([1, 1, 2])
  })
})

describe('Display', () => {
  const by = (d: Partial<InboxDisplay>) => arrange(view(), display(d), (id) => names[id])
  const heads = (a: ReturnType<typeof by>) => [...new Set(a.rows.map((r) => a.sectionOf(r).label))]

  it('groups by kind in the order of need, as the Inbox comes', () => {
    const a = by({})
    expect(heads(a)).toEqual(['Suggestions', 'Nothing written yet', 'Reported', 'Needs a recheck'])
    expect(ids(a.rows)).toEqual(['s1', 's2', 'g1', 'f1', 'c1'])
    expect(a.sectionOf(a.rows[4]!).group).toBe('check')
  })

  it('groups by domain A to Z, and by how long, the oldest first unless newest is asked', () => {
    expect(heads(by({ group: 'domain' }))).toEqual(['Marketing', 'Sales'])
    expect(heads(by({ group: 'waited' }))).toEqual([
      'Over a week',
      '1 to 7 days',
      'Today',
      'No time given',
    ])
    expect(heads(by({ group: 'waited', sort: 'newest' }))[0]).toBe('Today')
  })

  it('orders by time inside each group, a row with no time last', () => {
    expect(ids(by({ group: 'none', sort: 'oldest' }).rows)).toEqual(['g1', 'c1', 's2', 's1', 'f1'])
    expect(ids(by({ group: 'none', sort: 'newest' }).rows)).toEqual(['s1', 's2', 'c1', 'g1', 'f1'])
    expect(ids(by({ group: 'kind', sort: 'newest' }).rows)).toEqual(['s1', 's2', 'g1', 'f1', 'c1'])
  })

  it('has no headers with no grouping', () => {
    const a = by({ group: 'none' })
    expect(heads(a)).toEqual([''])
  })
})

describe('the view as a whole', () => {
  const o = {
    domainOf,
    domainName: (id: string) => names[id],
    opened: {},
    today,
  }

  it('counts what needs the person past the chips, never what the search leaves out', () => {
    const rows = rowsOf()
    const listed = rows.filter((r) => rowId(r) !== 's2')
    const s = shape(listed, rows, q('domain=sales'), o)
    expect(ids(s.rows)).toEqual(['s1', 'g1', 'f1'])
    expect(s.chips).toBe(1)
    expect(s.outside).toBe(2)
  })

  it('says how long a row waited only when Display says so, and lays rows out as asked', () => {
    const rows = rowsOf()
    const g1 = rows.find((r) => rowId(r) === 'g1')!
    expect(shape(rows, rows, q('group=none'), o).days(g1)).toBeUndefined()
    expect(shape(rows, rows, q('time=waited'), o).days(g1)).toBe('7 weeks')
    expect(shape(rows, rows, q('rows=two'), o).look?.meta).toBe('block')
    expect(shape(rows, rows, q('rows=fit'), o).look).toBeUndefined()
  })

  it('knows every param of the view, so a list with none of them is as it comes', () => {
    const fieldParams = ['domain', 'kind', 'waited', 'chips']
    expect([...VIEW_PARAMS].sort()).toEqual(
      [...fieldParams, ...Object.keys(INBOX_VIEW.display)].sort(),
    )
    expect(INBOX_VIEW.fields).toEqual(INBOX_FIELD_KEYS)
  })

  it('filters on every kind the Inbox groups by, a decided card by its own kind', () => {
    expect(INBOX_KIND_KEYS).toEqual(INBOX_GROUPS.map((g) => g.id).filter((g) => g !== 'done'))
    const rows = rowsOf(LIST, { done: { s1: { label: 'Published', at: 'Today' } } })
    const s1 = view(rows).find((r: ViewRow) => rowId(r.row) === 's1')!
    expect(s1.kind).toBe('suggestion')
  })
})
