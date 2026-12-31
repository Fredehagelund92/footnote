import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { dateMisfit, misfitWords, type DateFitInput } from '../../../src/domain/date-fit.ts'
import type { ItemKind } from '../../../src/domain/item.ts'
import { anyDate, shiftDate } from '../../../src/domain/validity.ts'

/** "2026-10-01 to 2026-10-31", "2026-10-14", "2026-10-01 on", or null for "-" and "always". */
function daysOf(words: string): { from: string; until: string | null } | null {
  const days = /^(\d{4}-\d\d-\d\d)(?: to (\d{4}-\d\d-\d\d)| (on))?$/.exec(words)
  if (days) return { from: days[1]!, until: days[3] ? null : (days[2] ?? days[1]!) }
  if (words === '-' || words === 'always') return null
  throw new Error(`Not days: ${words}`)
}

/** The invented notes, with the right answer of each (date-fit-notes.txt says how to read them). */
const notes = readFileSync(new URL('./date-fit-notes.txt', import.meta.url), 'utf8')
  .split('\n')
  .filter((line) => line && !line.startsWith('#'))
  .map((line) => {
    const [answer = '', on = '', title = '', text = '', more = ''] = line.split(' | ')
    const dates = daysOf(on)
    const said = new Map(more.split(' ').map((part) => part.split('=') as [string, string]))
    const fiscal = said.get('fiscal')?.split('-').map(Number)
    const input: DateFitInput = {
      title,
      text,
      validity: dates
        ? { start: dates.from, end: dates.until && shiftDate(dates.until, 1) }
        : anyDate,
      kind: (said.get('kind') ?? 'event') as ItemKind,
      written: said.get('written') ?? '2026-12-30',
      fiscalYearStart: fiscal ? { month: fiscal[0]!, day: fiscal[1]! } : null,
    }
    return { title, text, input, answer: daysOf(answer), missed: said.has('missed') }
  })

describe('the notes', () => {
  it.each(notes)('$title: $text', ({ input, answer, missed }) => {
    expect(dateMisfit(input)?.speaksOf ?? null).toEqual(missed ? null : answer)
  })
})

const about = (text: string, more: Partial<DateFitInput> = {}): DateFitInput => ({
  title: 'Orders in Norway',
  text,
  validity: { start: '2026-12-30', end: null },
  written: '2026-12-30',
  fiscalYearStart: null,
  ...more,
})
const words = (input: DateFitInput) => {
  const misfit = dateMisfit(input)
  return misfit && misfitWords(misfit)
}

describe('the hint in words', () => {
  it('names the time as the text does, and the day the dates start', () => {
    const misfit = dateMisfit(about('Orders fell by a third in October.'))!
    expect(misfitWords(misfit)).toBe('This says October, but your dates start on 30 December.')
    expect(misfitWords(misfit, 'its')).toBe(
      'This says October, but its dates start on 30 December.',
    )
  })

  it('says which month "last month" is, and the year of the start when it is another one', () => {
    expect(words(about('Orders fell by a third last month.'))).toBe(
      'This says last month (November 2026), but your dates start on 30 December.',
    )
    expect(words(about('Orders fell by a third in October 2025.'))).toBe(
      'This says October 2025, but your dates start on 30 December 2026.',
    )
  })
})

describe('what it needs to know', () => {
  it('reads only a time with its year when nobody knows the day of writing', () => {
    expect(words(about('Orders fell by a third in October.', { written: null }))).toBeNull()
    expect(words(about('Orders fell by a third last month.', { written: null }))).toBeNull()
    expect(words(about('Orders fell by a third in October 2026.', { written: null }))).toBe(
      'This says October 2026, but your dates start on 30 December.',
    )
  })

  it("reads a fiscal quarter only on the workspace's calendar, and Q3 only where the year starts in January", () => {
    const fiscal = 'Orders fell by a third in fiscal Q1 2026.'
    const april = { fiscalYearStart: { month: 4, day: 1 } }
    expect(dateMisfit(about(fiscal))).toBeNull()
    expect(dateMisfit(about('Orders fell by a third in Q3 2026.'))?.speaksOf).toEqual({
      from: '2026-07-01',
      until: '2026-09-30',
    })
    // Which Q3 is meant, nobody said.
    expect(dateMisfit(about('Orders fell by a third in Q3 2026.', april))).toBeNull()
  })

  it('leaves dates to come alone, against the day they are chosen on', () => {
    const later = { validity: { start: '2027-01-04', end: null } }
    expect(dateMisfit(about('Orders fell by a third in October.', later))).toBeNull()
    expect(
      dateMisfit(about('Orders fell by a third in October.', { ...later, today: '2027-01-04' })),
    ).not.toBeNull()
  })

  it('is quick on any text, and says nothing of a text or a sentence too long to be about one time', () => {
    const long = [
      'october 2026: was ',
      'fell in october 2026 than ',
      ': ',
      'was notedly ',
      'aed',
      'was first in october 2026 because ',
      '. In October 2026 orders fell',
      ' ',
      '1/2/2026 ',
    ]
    const started = performance.now()
    for (const part of long) {
      const text = part.repeat(Math.floor(4_900 / part.length))
      dateMisfit(about(text))
      dateMisfit(about(`Orders fell in October 2026 ${text}`))
    }
    // About 0.1 s together: far from what a busy machine makes of it.
    expect(performance.now() - started).toBeLessThan(5_000)
    expect(
      dateMisfit(about(`Orders fell in October, ${'and fell, '.repeat(80)}and rose.`)),
    ).toBeNull()
  })
})
