import { describe, expect, it } from 'vitest'
import { aboutTheSameThing, sharedPoints } from '../../../src/domain/same-thing.ts'

// Whether a live item is about the same thing as a suggestion (FR-225, decided 3 December 2026):
// only then does it clash, so the Inbox, the review and the publish check name the same items.
// The texts are the seeded demo's, where the owner first saw every item of a topic flagged.

const spain = 'Orders in Spain'
const cardPayments =
  'Card payments in Spain failed from 14 to 16 October 2026\nCard payments in Spain failed for most customers from 14 to 16 October 2026 while the payment provider moved to a new data centre. Orders in Spain for those three days are low.'

describe('an item about the same thing', () => {
  it('shares words of its own past the topic both are answered for', () => {
    const norway = 'Orders in Norway'
    const mine =
      'Norway orders leave out store credit from 1 November 2026\nFrom 1 November 2026, orders in Norway leave out store credit and gift cards.'
    const theirs =
      'Norway orders count store credit\nOrders in Norway include orders paid with store credit and gift cards.'
    expect(sharedPoints(mine, theirs, norway)).toEqual(['stor', 'credit', 'gift', 'card'])
    expect(aboutTheSameThing(mine, theirs, norway)).toBe(true)
  })

  it('is not one that only applies to the same metric and place', () => {
    for (const theirs of [
      'A change to the returns rules in Spain took effect on 21 July 2025, which also changed how returns are counted in the weekly reports',
      'Orders are booked in the currency of each market\nOrders in every market are booked in its own currency and turned into euros at the rate of the day.',
      'What to rule out before explaining a jump in Orders\nBefore you explain a jump in Orders, rule out late data and anything booked twice.',
    ])
      expect(aboutTheSameThing(cardPayments, theirs, spain), theirs).toBe(false)
  })

  it('counts neither stop words, counts nor spans, nor the words of the topic', () => {
    expect(
      sharedPoints(
        'Orders in Spain fell for two weeks this year',
        'Orders in Spain rose for two weeks this year',
        spain,
      ),
    ).toEqual([])
  })

  it('counts a month: two items about Spain in March are about the same month', () => {
    const denmark = 'Orders in Denmark'
    expect(
      aboutTheSameThing(
        'Spain March fell\nOrders in Spain fell in March 2026.',
        'Spain March is normal\nOrders in Spain were normal in March 2026.',
        denmark,
      ),
    ).toBe(true)
  })

  it('meets a word in another form by its stem', () => {
    expect(
      sharedPoints('The payment provider failed', 'Payments fail at the provider', ''),
    ).toEqual(['payment', 'provider', 'fail'])
  })
})
