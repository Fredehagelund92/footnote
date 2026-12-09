import { describe, expect, it } from 'vitest'
import { cards } from '@/api/mock/data/inbox'
import type { Inbox } from '@/api'
import {
  countBy,
  cutGroups,
  dueScope,
  firstShown,
  GROUP_FIRST,
  groupOf,
  inboxRows,
  isQuietGap,
  INBOX_GROUPS,
  nextInList,
  nextShown,
  placeInGroup,
  rowId,
  shownAfterMore,
  startsFolded,
} from '@/lib/inbox-rows'

// The Inbox's order of need: what people wait on first (a mention of you, a suggestion), the
// chores after, and a long run of checks folded until it is wanted.

const jon = { name: 'Jon Abara' }
const inbox = (extra: Partial<Inbox> = {}): Inbox => ({
  cards: cards.map((c) => ({ ...c, for: jon.name })),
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

describe('the order of the groups', () => {
  it('puts Mentioned you and Suggestions before every chore', () => {
    const ids = INBOX_GROUPS.map((g) => g.id)
    expect(ids.slice(0, 3)).toEqual(['names', 'mention', 'suggestion'])
  })

  it('names the group of unanswered topics Nothing written yet, never a lone Not found', () => {
    expect(INBOX_GROUPS.find((g) => g.id === 'gap')?.label).toBe('Nothing written yet')
  })

  it('lists a suggestion before a Nothing written yet card, whatever order the read gave', () => {
    const { rows } = inboxRows(inbox(), jon.name, {})
    const groups = rows.map(groupOf)
    const firstChore = groups.findIndex((g) => g !== 'mention' && g !== 'suggestion')
    expect(groups.indexOf('suggestion')).toBe(0)
    expect(groups.lastIndexOf('suggestion')).toBeLessThan(firstChore)
  })
})

describe('the groups that start folded', () => {
  it('folds Needs a recheck above 10 and no other group', () => {
    expect(startsFolded('check', 11)).toBe(true)
    expect(startsFolded('check', 10)).toBe(false)
    expect(startsFolded('suggestion', 200)).toBe(false)
    expect(startsFolded('gap', 200)).toBe(false)
  })
})

describe('a group shows its first few', () => {
  const { rows } = inboxRows(inbox(), jon.name, {})
  const suggestions = rows.filter((r) => groupOf(r) === 'suggestion')

  it('draws the first six of each group and keeps the rest back for Show more', () => {
    expect(suggestions.length).toBeGreaterThan(GROUP_FIRST)
    const { drawn, hidden } = cutGroups(rows, () => GROUP_FIRST)
    expect(drawn.filter((r) => groupOf(r) === 'suggestion')).toEqual(
      suggestions.slice(0, GROUP_FIRST),
    )
    expect(hidden.get('suggestion')).toBe(suggestions.length - GROUP_FIRST)
    // A short group shows whole, with nothing kept back.
    expect(hidden.get('gap')).toBe(0)
  })

  it('draws every row when the limit is lifted, as a search does', () => {
    expect(cutGroups(rows, () => Infinity).drawn).toEqual(rows)
  })

  it('says how far a group must show to draw a row', () => {
    const last = suggestions.at(-1)!
    expect(placeInGroup(rows, rowId(last))).toEqual({
      group: 'suggestion',
      n: suggestions.length,
    })
    expect(placeInGroup(rows, 'no-such-card')).toBeUndefined()
  })
})

describe('the card after a decision', () => {
  const order = ['a', 'b', 'c', 'd']

  it('is the next one down the list on screen that needs you', () => {
    expect(nextInList(order, 'b', new Set(['a', 'b', 'c', 'd']))).toBe('c')
    // A done card in All is passed over.
    expect(nextInList(order, 'b', new Set(['a', 'b', 'd']))).toBe('d')
  })

  it('goes back up the list when nothing below needs you', () => {
    expect(nextInList(order, 'd', new Set(['b', 'd']))).toBe('b')
  })

  it('never leaves the list on screen: a card a search hides is not opened', () => {
    // The search shows a and b; c needs you too, but is not on screen.
    expect(nextInList(['a', 'b'], 'b', new Set(['a', 'b', 'c']))).toBe('a')
    expect(nextInList(['b'], 'b', new Set(['b', 'c']))).toBeUndefined()
  })

  it('opens the first that needs you when no card is on show', () => {
    expect(nextInList(order, undefined, new Set(['c']))).toBe('c')
  })
})

describe('dueScope', () => {
  it('names every domain for an admin and the owned ones for an owner', () => {
    expect(dueScope({ admin: true })).toBe('in all domains')
    expect(dueScope({ admin: false })).toBe('in your domains')
  })
})

describe('a suggestion an owner closed', () => {
  const closedRow = {
    id: 'p-closed',
    for: jon.name,
    title: 'Retention window',
    waitingFor: 'Mira Voss, owner of Support',
    domain: 'support',
    sent: 'Today',
    card: 'p-closed',
    closed: { by: 'Mira Voss', when: 'Today', reason: 'Out of date.' },
  }
  const withClosed = (opened: Record<string, boolean>) =>
    inboxRows(inbox({ cards: [], waiting: [closedRow], opened }), jon.name, {})

  it('needs the sender until they open it, and not after', () => {
    expect(withClosed({}).needing).toHaveLength(1)
    expect(withClosed({ 'p-closed': true }).needing).toHaveLength(0)
  })

  it('stays a row under All but is not one waiting on others', () => {
    const rows = withClosed({ 'p-closed': true })
    expect(rows.rows).toHaveLength(1)
    expect(rows.waiting).toHaveLength(0)
  })

  it('counts a suggestion still waiting on an owner', () => {
    const { closed: _closed, ...open } = closedRow
    const rows = inboxRows(inbox({ cards: [], waiting: [open] }), jon.name, {})
    expect(rows.waiting).toHaveLength(1)
  })
})

describe('how much of a group shows before Show more', () => {
  it('draws a group of nine or fewer whole, and the first six of a longer one', () => {
    expect(firstShown(7, true)).toBe(7)
    expect(firstShown(9, true)).toBe(9)
    expect(firstShown(10, true)).toBe(GROUP_FIRST)
    expect(firstShown(200, true)).toBe(GROUP_FIRST)
  })

  it('never leaves a single row behind a Show more, in a group or in a list with no groups', () => {
    expect(firstShown(26, false)).toBe(26)
    expect(firstShown(27, false)).toBe(25)
    expect(nextShown(11)).toBe(11)
    expect(nextShown(12)).toBe(10)
    expect(nextShown(3)).toBe(3)
    expect(shownAfterMore(17, 6)).toBe(17)
    expect(shownAfterMore(30, 6)).toBe(16)
  })

  it('counts the rows of each part of a list once', () => {
    const counts = countBy(['a', 'b', 'a', 'c', 'a'], (x) => x)
    expect([...counts]).toEqual([
      ['a', 3],
      ['b', 1],
      ['c', 1],
    ])
  })
})

describe('the gaps, in the order of demand', () => {
  const gapCard = (id: string, times: number | null, total: number | null, told = 0) => {
    const base = cards.find((c) => c.type === 'gap')!
    return {
      ...base,
      id,
      for: jon.name,
      gap: {
        ...base.gap!,
        times,
        told,
        history: { ...base.gap!.history, total },
      },
    }
  }

  it('lists the most asked first, then this week, and a gap nobody asked about this week last', () => {
    const feed = inbox({
      cards: [
        gapCard('quiet-big', 0, 90),
        gapCard('few', 5, 6),
        gapCard('many', 3, 30),
        gapCard('many-now', 8, 30),
        gapCard('hidden', null, null),
      ],
    })
    const { rows } = inboxRows(feed, jon.name, {})
    expect(rows.map(rowId)).toEqual(['many-now', 'many', 'few', 'hidden', 'quiet-big'])
    expect(rows.filter(isQuietGap).map(rowId)).toEqual(['quiet-big'])
  })

  it('keeps a gap someone told the owners about out of the quiet ones', () => {
    const { rows } = inboxRows(inbox({ cards: [gapCard('told', 0, 4, 2)] }), jon.name, {})
    expect(rows.some(isQuietGap)).toBe(false)
  })
})
