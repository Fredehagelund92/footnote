import { describe, expect, it } from 'vitest'
import {
  firstSentence,
  namedValues,
  toLookAt,
  writingChecks,
  type CheckId,
  type CheckInput,
} from '@/lib/writing-checks'
import type { Vocabulary } from '@/api'
import type { Definition } from '@/lib/definitions'

const ORDERS =
  'The value of orders customers completed and paid for, in euros at the daily rate. Cancelled orders and failed payments are left out.'

const base: CheckInput = {
  text: '',
  where: [{ kind: 'metric', name: 'Orders' }],
  valid: {},
  kind: 'note',
  meanings: [{ name: 'Orders', meaning: ORDERS, tool: 'Cube' }],
  values: [
    { name: 'Norway', dimension: 'Market', names: ['Norge'] },
    { name: 'Spain', dimension: 'Market', names: [] },
    { name: 'Email', dimension: 'Channel', names: [] },
  ],
  today: '2026-12-04',
}

const check = (id: CheckId, input: Partial<CheckInput>) =>
  writingChecks({ ...base, ...input }).find((c) => c.id === id)!

describe('writing checks', () => {
  it('read nothing while there is no text, and come in the order they are read', () => {
    expect(writingChecks({ ...base, text: '  ' })).toEqual([])
    expect(writingChecks({ ...base, text: 'Orders in Norway stopped.' }).map((c) => c.id)).toEqual([
      'definition',
      'time',
      'values',
      'recheck',
      'first',
    ])
  })

  it('say a first sentence reads like a definition when it repeats the meaning', () => {
    const echo = check('definition', {
      text: 'Orders is the value of completed, paid orders in euros. Since May it leaves out gift cards.',
    })
    expect(echo.state).toBe('look')
    expect(echo.advice).toBe(
      'The first sentence repeats what Orders means in Cube. Say what is true beyond it: a change, a quirk or a rule.',
    )
    expect(echo.lights).toEqual({ sentence: true, words: [] })
    // Most of its words are the meaning's, without the definition's way of opening.
    expect(
      check('definition', { text: 'Completed and paid orders, in euros at the daily rate.' }).state,
    ).toBe('look')
  })

  it('leave a first sentence that says something beyond the meaning', () => {
    for (const text of [
      'Online sales to Norway stopped on 4 August 2026.',
      'Orders from Norway count only paid orders since the payment provider changed.',
    ])
      expect(check('definition', { text }).state).toBe('fine')
    expect(check('definition', { text: 'Anything at all.', meanings: [] }).advice).toBe(
      'Nothing it applies to has a meaning to compare it with.',
    )
  })

  it('say a vague time word has no date, until the text or When gives one', () => {
    const vague = check('time', { text: 'Orders went up recently, and again last week.' })
    expect(vague.state).toBe('look')
    expect(vague.title).toBe('“Recently” has no date')
    expect(vague.lights.words).toEqual(['recently', 'last week'])
    expect(vague.field).toBe('when')
    expect(check('time', { text: 'Orders went up recently, on 3 May 2026.' }).state).toBe('fine')
    expect(
      check('time', { text: 'Orders went up recently.', valid: { from: '2026-05-03' } }).state,
    ).toBe('fine')
    expect(check('time', { text: 'Orders went up.' }).title).toBe('No time word without a date')
  })

  it('tell "now" from "for now", and a word from part of a word', () => {
    expect(
      check('time', { text: 'Returns are now counted on the refund day.' }).lights.words,
    ).toEqual(['now'])
    expect(check('time', { text: 'For now, returns wait. Nobody knows the date.' }).state).toBe(
      'fine',
    )
    expect(check('time', { text: 'Todays orders.' }).state).toBe('fine')
    // Whichever day it is: no date is missing.
    expect(check('time', { text: "Yesterday's orders are always short." }).state).toBe('fine')
  })

  it('name a value the text gives that Applies to leaves out, by any of its names', () => {
    const left = check('values', { text: 'Orders in Spain and Norge fell.' })
    expect(left.state).toBe('look')
    expect(left.title).toBe('Names Spain and Norway, but Applies to doesn’t')
    expect(left.lights.words).toEqual(['Spain', 'Norge'])
    expect(left.add).toEqual(['Spain', 'Norway'])
  })

  it('leave a value Applies to has, by itself or by its whole dimension, and a word in other case', () => {
    const where: CheckInput['where'] = [
      { kind: 'metric', name: 'Orders' },
      { kind: 'value', name: 'Norway', dimension: 'Market' },
    ]
    expect(check('values', { text: 'Norway orders fell.', where }).state).toBe('fine')
    expect(
      check('values', {
        text: 'Spain orders fell.',
        where: [{ kind: 'dimension', name: 'Market' }],
      }).state,
    ).toBe('fine')
    // "email" the word is not Email the channel.
    expect(check('values', { text: 'Customers got an email.' }).state).toBe('fine')
  })

  it('note words that say it will change on an item with no last day', () => {
    const passing = check('recheck', { text: 'For now, refunds are counted late.' })
    expect(passing.state).toBe('note')
    expect(passing.title).toBe('No date to check it again')
    expect(passing.lights.words).toEqual(['For now'])
    expect(passing.advice).toBe(
      '“For now” says it will change, and agents get it until then. Give When its last day if you know it. If not, its owner checks it again 90 days after it is published.',
    )
    expect(
      check('recheck', { text: 'Refunds are late until further notice.', kind: 'issue' }).advice,
    ).toContain('its owner is asked if it is still going on, soon after it starts.')
  })

  it('say when it is checked again otherwise, and never claim a date it lacks', () => {
    expect(check('recheck', { text: 'Refunds count on the refund day.' }).title).toBe(
      'Checked again in 90 days',
    )
    expect(
      check('recheck', { text: 'Refunds count on the refund day.', reviewDate: '2027-03-01' })
        .title,
    ).toBe('Checked again on 1 Mar 2027')
    const ends = check('recheck', {
      text: 'For now, refunds are late.',
      valid: { from: '2026-12-01', until: '2026-12-20' },
    })
    expect(ends.state).toBe('fine')
    expect(ends.title).toBe('Ends on 20 Dec 2026')
  })

  it('measure the first sentence against what agents read first', () => {
    const fits = check('first', { text: 'Orders fell. Then they rose.' })
    expect(fits.state).toBe('fine')
    expect(fits.advice).toBe('12 of 280 characters.')
    const long = check('first', { text: `${'word '.repeat(60)}end.` })
    expect(long.state).toBe('look')
    expect(long.advice).toBe('It has 304 characters, and agents read 280 first. End it sooner.')
  })

  it('count the checks worth a look or worth knowing', () => {
    const checks = writingChecks({
      ...base,
      text: 'Orders is the value of completed, paid orders in euros. It went up recently in Spain. For now it holds.',
    })
    expect(checks.map((c) => c.state)).toEqual(['look', 'look', 'look', 'note', 'fine'])
    expect(toLookAt(checks)).toBe(4)
  })
})

describe('the first sentence', () => {
  it('ends at the first stop that ends a sentence', () => {
    expect(firstSentence('Orders fell. Then they rose.')).toBe('Orders fell.')
    expect(firstSentence('Did orders fall? Yes.')).toBe('Did orders fall?')
    expect(firstSentence('No stop at all')).toBe('No stop at all')
  })

  it('reads past a number and a shortening', () => {
    expect(firstSentence('Orders rose 4.5 times, e.g. in Norway. Then fell.')).toBe(
      'Orders rose 4.5 times, e.g. in Norway.',
    )
  })
})

describe('the values a text may name', () => {
  it('take the vocabulary by key, with the names Definitions keeps for each', () => {
    const vocabulary: Vocabulary = {
      metrics: [],
      dimensions: [
        {
          id: 'market',
          name: 'Market',
          values: 'Norway',
          valueNames: ['Norway'],
          valueIds: ['norway'],
          definition: '',
        },
      ],
    }
    const definitions = [
      {
        name: 'Market',
        type: 'dimension',
        definition: '',
        synced: true,
        sourceNames: [],
        updated: '',
        values: [
          { name: 'Norway', aliases: ['Norge'], writtenAs: ['NO'] },
          { name: 'Iceland', aliases: [], writtenAs: [] },
        ],
      },
    ] as Definition[]
    expect(namedValues(vocabulary, definitions)).toEqual([
      { name: 'Norway', dimension: 'Market', names: ['Norge', 'NO'], key: 'val:market/norway' },
      { name: 'Iceland', dimension: 'Market', names: [] },
    ])
  })
})
