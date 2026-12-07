import { describe, expect, it } from 'vitest'
import { wordsToWrite } from '@/model/words-to-write'

/*
  What of a message to Ask Write context hands to writing help's box: the sentences that say how
  things are, in the person's own words, and never a question or a request to write.
*/

describe('what of a message to Ask is something to write down', () => {
  it('keeps what happened and leaves the request to write it', () => {
    expect(
      wordsToWrite(
        'Orders are currently not being processed due to a vendor issue. lets create context around that',
      ),
    ).toBe('Orders are currently not being processed due to a vendor issue.')
    expect(wordsToWrite('Churn rate counts only paid accounts. Can you write that down?')).toBe(
      'Churn rate counts only paid accounts.',
    )
  })

  it('keeps what a request to write says to write', () => {
    expect(wordsToWrite('Write down that the Oslo store closed on 3 Dec.')).toBe(
      'the Oslo store closed on 3 Dec.',
    )
    expect(wordsToWrite("Let's add a note: email campaigns paused from 1 Dec to 5 Dec")).toBe(
      'email campaigns paused from 1 Dec to 5 Dec',
    )
    expect(wordsToWrite('Can you write down that the Oslo store closed on 3 Dec?')).toBe(
      'the Oslo store closed on 3 Dec',
    )
    expect(wordsToWrite('Note that refunds take 14 days.')).toBe('refunds take 14 days.')
  })

  it('keeps a statement whose first word could ask, a rule, and a short form inside a sentence', () => {
    for (const said of [
      'May sales were low because of the strike.',
      'Do not compare Q3 with Q2, the warehouse moved.',
      'Note: Black Friday ran from 24 to 27 Nov. and the site was slow.',
      'List prices went up 5% on 1 Nov',
    ])
      expect(wordsToWrite(said)).toBe(said)
  })

  it('hands no question on, with or without its question mark', () => {
    for (const asked of [
      'How do I create my first context item?',
      'What is our EBITDA definition?',
      'Why did orders drop in Poland last week',
      'Orders in Norway?',
      'show me orders in norway.',
      'Is the Oslo store closed',
      'Hey, what happened to orders in Poland',
    ])
      expect(wordsToWrite(asked)).toBe('')
  })

  it('hands nothing on from a bare request to write, or a few words to search by', () => {
    for (const said of [
      'lets create my first context',
      'Write context',
      'orders in poland last week',
      'try again',
    ])
      expect(wordsToWrite(said)).toBe('')
  })
})
