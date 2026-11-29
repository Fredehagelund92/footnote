import { describe, expect, it } from 'vitest'
import { cards } from '@/api/mock/data/inbox'
import { ASK_SOMEONE, MORE_LINES, splitSecondary, UPDATE_IT } from '@/model/inbox'

// A card's foot holds three controls at most, one of them filled: the first secondary decision
// stays beside the primary, the rest go in a More menu (the third control), Archive last.

describe('a card foot', () => {
  it('keeps the first secondary beside the primary and puts the rest in More', () => {
    expect(splitSecondary([UPDATE_IT, 'Archive', ASK_SOMEONE])).toEqual({
      next: UPDATE_IT,
      more: [ASK_SOMEONE, 'Archive'],
    })
    expect(splitSecondary(['Not something we write down', ASK_SOMEONE])).toEqual({
      next: 'Not something we write down',
      more: [ASK_SOMEONE],
    })
  })

  it('shows one secondary as it is, with no More', () => {
    expect(splitSecondary(['Not a problem'])).toEqual({ next: 'Not a problem', more: [] })
    expect(splitSecondary([])).toEqual({ next: undefined, more: [] })
  })

  it('never shows more than three controls: the primary, one beside it, and More', () => {
    for (const c of cards) {
      const { next, more } = splitSecondary(c.secondary)
      const shown = 1 + (next ? 1 : 0) + (more.length ? 1 : 0)
      expect(shown, c.id).toBeLessThanOrEqual(3)
      // Everything the card offers is still offered, and none twice.
      expect([...(next ? [next] : []), ...more].sort(), c.id).toEqual([...c.secondary].sort())
    }
  })

  it('says in each More line what it does, in words the copy rules allow', () => {
    for (const label of [ASK_SOMEONE, 'Archive']) {
      const line = MORE_LINES[label]!
      // Hints are 14 words or fewer, whole sentences, no contractions, no em dash.
      expect(line.split(/\s+/).length, label).toBeLessThanOrEqual(14)
      expect(line, label).toMatch(/\.$/)
      expect(line, label).not.toMatch(/n't|'s|'re|'ll|—/)
    }
  })
})
