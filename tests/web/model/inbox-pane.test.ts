import { describe, expect, it } from 'vitest'
import { cards } from '@/api/mock/data/inbox'
import { reviewFor, reviews } from '@/api/mock/data/review'
import {
  agentItems,
  agentItemsWords,
  askedHistoryWords,
  closesInPane,
  follows,
  paneState,
  primaryLabel,
  reviewFollows,
} from '@/model/inbox-pane'
import type { Review } from '@/model/review'

// What the Inbox pane says before anyone opens the review, for every kind of card in the demo:
// the state on its chip, the name of its one button, the words beside that button, and which
// items agents get today and after the decision.

const card = (id: string) => cards.find((c) => c.id === id)!
const r = (id: string) => reviewFor(id)!
const pane = (id: string) => ({
  state: paneState(card(id), reviewFor(id)),
  primary: primaryLabel(card(id), reviewFor(id)),
  follows: follows(card(id), reviewFor(id)),
})

describe('the state on the chip', () => {
  it("is the card's own word, and Conflict for a suggestion that clashes with live context", () => {
    expect(pane('sug-ines').state).toEqual({
      label: 'Suggestion',
      icon: 'suggestion',
      tone: 'neutral',
    })
    expect(pane('sug-sofia-clash').state).toEqual({
      label: 'Overlaps',
      icon: 'conflict',
      tone: 'warn',
    })
    expect(pane('gap-spain').state.label).toBe('Nothing written yet')
    expect(pane('gap-germany').state.label).toBe('Nothing written yet')
    expect(pane('flag-germany').state.label).toBe('Reported')
    expect(pane('look-sales').state.label).toBe('Needs a look')
    expect(pane('alert-orders-norway').state.label).toBe('Alert')
    expect(pane('check-returns').state.label).toBe('Needs a recheck')
  })

  it('is tinted only where something needs care', () => {
    const tinted = cards.filter((c) => paneState(c, reviewFor(c.id)).tone === 'warn')
    expect(tinted.map((c) => c.id)).toEqual(['sug-sofia-clash'])
  })
})

describe('the one button', () => {
  it('names the decision a review opens', () => {
    expect(pane('sug-ines').primary).toBe('Review')
    expect(pane('sug-sofia-clash').primary).toBe("Compare with what's published")
    expect(pane('gap-spain').primary).toBe('Check the first version')
  })

  it("keeps a card's own action when there is no review", () => {
    expect(pane('gap-germany').primary).toBe('Write context')
    expect(pane('check-returns').primary).toBe('Still true')
    expect(pane('look-sales').primary).toBe('Open in Quality')
    expect(pane('alert-orders-norway').primary).toBe('Open the topic')
    expect(pane('flag-germany').primary).toBe('Open the context item')
  })
})

describe('the words beside the button', () => {
  it('say what follows from it', () => {
    expect(pane('sug-ines').follows).toBe('12 questions a week would get the new words')
    expect(pane('drive-marketplace').follows).toBe('6 questions a week would get the new answer')
    expect(pane('sug-sofia-clash').follows).toBe('Unless you choose, nothing published changes')
    expect(pane('gap-spain').follows).toBe('Compare the 2 details with the source, then publish')
    expect(pane('sug-agent').follows).toMatch(
      /^Compare the \d+ details with the source, then publish$/,
    )
    expect(pane('sug-lars-retire').follows).toBe('Nothing changes for agents')
    expect(pane('sug-ines-format').follows).toBe('Agents keep the same answer')
    expect(pane('gap-germany').follows).toBe('The editor opens on Orders, Germany')
    expect(pane('check-returns').follows).toBe('It counts as checked today, by you')
    expect(pane('look-sales').follows).toBe('Quality shows before and now for each')
  })

  it('never say a zero count (copy rule 2.11)', () => {
    for (const x of reviews) {
      const none: Review = { ...x, tryIt: { ...x.tryIt, reach: 0 } }
      expect(reviewFollows(none), x.id).not.toMatch(/\b0\b/)
    }
    const once: Review = { ...r('sug-ines'), tryIt: { ...r('sug-ines').tryIt, reach: 1 } }
    expect(reviewFollows(once)).toBe('1 question a week would get the new words')
    const none: Review = { ...r('sug-ines'), tryIt: { ...r('sug-ines').tryIt, reach: 0 } }
    expect(reviewFollows(none)).toBe('Agents would get the new words')
  })

  it('say a change gives agents new words, even where the answer line stays the same', () => {
    // The service's line counts the items that apply, which a change leaves as it is.
    const ines = r('sug-ines')
    const counted = { state: 'grounded' as const, text: '6 context items apply to Units sold.' }
    expect(
      reviewFollows({ ...ines, tryIt: { ...ines.tryIt, before: counted, after: counted } }),
    ).toBe('12 questions a week would get the new words')
  })

  it('are short enough to read beside a button', () => {
    for (const c of cards) {
      const words = follows(c, reviewFor(c.id))
      if (words) expect(words.split(' ').length, c.id).toBeLessThanOrEqual(10)
    }
  })

  it('say nothing opens beside the list on a phone, where the item is a screen of its own', () => {
    expect(pane('flag-germany').follows).toBe('It opens beside the list, with the report')
    expect(follows(card('flag-germany'), undefined, true)).toBe('It opens with the report')
  })
})

describe('what agents will say, item by item', () => {
  it("lists the items of the review's Try it, for every suggestion and every drafted Nothing written yet card", () => {
    for (const c of cards.filter((c) => reviewFor(c.id))) {
      const a = agentItems(reviewFor(c.id))!
      expect(a, c.id).toBeDefined()
      expect(a.after, c.id).toBe(r(c.id).tryIt.after.items!.length)
    }
  })

  it('marks the new item, the one with new words and the archived one, changed ones first', () => {
    const fresh = agentItems(r('sug-sofia-clash'))!
    expect(fresh.items[0]).toMatchObject({
      title: 'Norway orders leave out store credit from 1 November 2026',
      change: 'new',
    })
    expect(fresh.items.slice(1).every((i) => !i.change)).toBe(true)
    expect(agentItems(r('sug-ines'))!.items).toEqual([
      expect.objectContaining({ title: 'Units sold excludes test accounts', change: 'reworded' }),
    ])
    expect(agentItems(r('drive-marketplace'))).toMatchObject({ today: 0, after: 1 })
  })

  it('says the answer line only when the decision changes it to a warning, never Checked', () => {
    expect(agentItems(r('sug-sofia-clash'))!.state).toBe('conflict')
    // A draft nobody compared with its source is not vouched for.
    expect(agentItems(r('gap-spain'))!.state).toBeUndefined()
    expect(agentItems(r('sug-agent'))!.state).toBeUndefined()
    expect(agentItems(r('sug-ines'))!.state).toBeUndefined()
  })

  it('says in a few words what changes, by the topic when Try it has one', () => {
    expect(agentItemsWords(agentItems(r('sug-ines'))!)).toBe(
      'The same 1 item, this one with new words',
    )
    expect(agentItemsWords(agentItems(r('drive-marketplace'))!)).toBe('1 item instead of none')
    const topic = (x: Review): Review => ({
      ...x,
      tryIt: { ...x.tryIt, question: 'Orders in Spain' },
    })
    expect(agentItemsWords(agentItems(topic(r('sug-sofia-clash')))!)).toBe(
      'Orders in Spain: 4 items instead of 3',
    )
    const gone = r('sug-lars-retire')
    expect(
      agentItemsWords(
        agentItems({
          ...topic(gone),
          retire: { ...gone.retire!, withdrawn: undefined },
          tryIt: {
            ...topic(gone).tryIt,
            before: { ...gone.tryIt.before, items: [{ id: 'a', title: 'A', kind: 'note' }] },
            after: { ...gone.tryIt.after, items: [] },
          },
        })!,
      ),
    ).toBe('Orders in Spain: nothing instead of 1 item')
  })

  it('is left out where there is no pair: alerts, check dates, reports, saved questions', () => {
    for (const id of [
      'alert-orders-norway',
      'check-returns',
      'check-margin',
      'flag-germany',
      'look-sales',
      'gap-germany',
    ])
      expect(agentItems(reviewFor(id)), id).toBeUndefined()
  })
})

describe('a suggestion to archive its sender took back', () => {
  it('says so on its chip, and closes in the pane', () => {
    expect(pane('sug-lars-retire')).toEqual({
      state: { label: 'Withdrawn', icon: 'withdrawn', tone: 'neutral' },
      primary: 'Close the suggestion',
      follows: 'Nothing changes for agents',
    })
    expect(closesInPane(r('sug-lars-retire'))).toBe(true)
    // Written against an earlier version, it is closed with a reason, on the review.
    expect(closesInPane({ ...r('sug-lars-retire'), stale: true })).toBe(false)
  })

  it('says what archiving does, never that agents get a new answer', () => {
    const lars = r('sug-lars-retire')
    expect(reviewFollows({ ...lars, retire: { ...lars.retire!, withdrawn: undefined } })).toBe(
      'Agents stop getting it once you archive it',
    )
  })
})

describe('how often agents asked, on a Nothing written yet card', () => {
  const history = (id: string) => askedHistoryWords(card(id).gap!.history)

  it('says the total since the first day and the last day, with their years', () => {
    expect(history('gap-returns')).toMatchObject({
      lead: 'Agents found nothing 27+ times since 2 Sept 2026.',
      last: 'The last time was 8 Oct 2026.',
      from: 'Week of 31 Aug 2026',
    })
    expect(history('gap-germany')).toMatchObject({
      lead: 'Agents found nothing 6 times since 20 Oct 2026.',
      last: 'The last time was 22 Oct 2026.',
    })
  })

  it('reads each week out, a hidden one as fewer than 5 and never as none', () => {
    expect(history('gap-returns')!.weeks).toBe(
      'Agents found nothing, by week from Monday: week of 31 Aug 2026, 6; week of 7 Sept 2026, 9; ' +
        'week of 14 Sept 2026, 7; week of 21 Sept 2026, none; week of 28 Sept 2026, 5; ' +
        'week of 5 Oct 2026, fewer than 5; week of 12 Oct 2026, none; this week, none.',
    )
    expect(history('gap-returns')!.key).toBe(
      'Each bar is a week, from Monday. A dashed bar is fewer than 5. A week with none has no bar.',
    )
    expect(history('gap-germany')!.key).toBe('Each bar is a week, from Monday.')
  })

  it('hides a small total, and says nothing where agents never found nothing', () => {
    const quiet = card('gap-germany').gap!.history
    // Under the minimum, as a floor, in the order people ask it; asked on one day, said once.
    expect(askedHistoryWords({ ...quiet, total: null })).toMatchObject({
      lead: 'Agents asked fewer than 5 times since 20 Oct 2026, and found nothing.',
      last: 'The last time was 22 Oct 2026.',
    })
    expect(askedHistoryWords({ ...quiet, total: null, last: quiet.first })).toMatchObject({
      lead: 'Agents asked fewer than 5 times, on 20 Oct 2026, and found nothing.',
      last: undefined,
    })
    expect(askedHistoryWords({ ...quiet, total: 0 })).toBeUndefined()
  })
})
