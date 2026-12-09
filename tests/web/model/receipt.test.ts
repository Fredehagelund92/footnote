import { describe, expect, it } from 'vitest'
import { receiptOf, receiptText, type ReceiptNote } from '@/model/receipt'

const note = (over: Partial<ReceiptNote> = {}): ReceiptNote => ({
  checked: '2026-07-02',
  by: 'Jon Abara',
  due: false,
  since: null,
  ...over,
})
const said = (notes: ReceiptNote[]) => receiptText(receiptOf(notes) ?? [])

describe('the receipt of an answer', () => {
  it('is nothing for an answer that cites no note', () => {
    expect(receiptOf([])).toBeNull()
  })

  it('names who checked one note and when', () => {
    expect(said([note()])).toBe('From 1 note, checked by Jon Abara on 2 Jul 2026.')
  })

  it('says the day alone when the library does not name who checked it', () => {
    expect(said([note({ by: null })])).toBe('From 1 note, checked on 2 Jul 2026.')
  })

  it('gives the oldest check of several, the weakest link, and who made it', () => {
    expect(
      said([
        note({ checked: '2026-07-11', by: 'Sofia Brandt' }),
        note({ checked: '2025-08-20', by: 'Tomas Eriksen' }),
        note({ checked: '2026-04-29' }),
      ]),
    ).toBe('From 3 notes. Oldest check 20 Aug 2025, by Tomas Eriksen.')
  })

  it('says a note never checked is not checked yet, and leaves it out of the oldest', () => {
    expect(said([note({ checked: null, by: null })])).toBe('From 1 note, not checked yet.')
    expect(said([note(), note({ checked: null, by: null })])).toBe(
      'From 2 notes. Oldest check 2 Jul 2026, by Jon Abara. 1 not checked yet.',
    )
  })

  it('counts the notes that need a recheck and says since when, the earliest day', () => {
    expect(
      said([
        note({ due: true, since: '2026-10-07' }),
        note({ due: true, since: '2026-10-02' }),
        note(),
      ]),
    ).toBe('2 of 3 notes. Needs a recheck since 2 Oct.')
  })

  it('adds the year to a day that is not this year', () => {
    expect(said([note({ due: true, since: '2025-10-02' })])).toBe(
      '1 of 1 note. Needs a recheck since 2 Oct 2025.',
    )
  })

  it('says only that a recheck is needed when no day is known', () => {
    expect(said([note({ due: true })])).toBe('1 of 1 note. Needs a recheck.')
  })

  it('marks the day an overdue note fell due as late, and a name or a day as strong', () => {
    expect(receiptOf([note({ due: true, since: '2026-10-02' })])).toEqual([
      '1 of 1 note. ',
      { late: 'Needs a recheck since 2 Oct.' },
    ])
    expect(receiptOf([note()])).toContainEqual({ strong: 'Jon Abara' })
  })
})
