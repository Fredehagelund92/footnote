import { describe, expect, it } from 'vitest'
import { dateHintOf } from '@/lib/date-hint'
import type { WhenValue } from '@/lib/when'

// The hint beside When: what it says, and for which dates. Which texts get one is
// tests/server/domain/date-fit.test.ts.

const from = (day: string): WhenValue => ({ mode: 'from', from: day, until: '' })
const hint = (text: string, when: WhenValue, more = {}) =>
  dateHintOf({
    title: 'Orders in Norway',
    text,
    kind: 'note',
    written: '2026-12-30',
    fiscalYearStart: null,
    when,
    ...more,
  })
const fell = 'Orders in Norway fell by a third in October because the site was down.'
const says = 'This says October, but your dates start on 30 December.'

describe('the hint beside When', () => {
  it('says the time the text speaks of and the day the dates start', () => {
    expect(hint(fell, from('2026-12-30'))).toBe(says)
    expect(hint(fell, { mode: 'ongoing', from: '2026-12-30', until: '' })).toBe(says)
    expect(hint(fell, { mode: 'day', from: '2026-12-30', until: '2026-12-30' })).toBe(says)
  })

  it('is gone once the dates or the text fit', () => {
    expect(hint(fell, { mode: 'between', from: '2026-10-01', until: '2026-10-31' })).toBeNull()
    expect(hint(fell, from('2026-10-01'))).toBeNull()
    expect(hint('Orders fell because the site was down.', from('2026-12-30'))).toBeNull()
  })

  it('says nothing for Always, an end alone, or dates still to pick', () => {
    expect(hint(fell, { mode: 'always', from: '', until: '' })).toBeNull()
    expect(hint(fell, { mode: 'until', from: '', until: '2026-12-31' })).toBeNull()
    expect(hint(fell, from(''))).toBeNull()
    expect(hint(fell, { mode: 'between', from: '2026-12-01', until: '' })).toBeNull()
  })

  it('reads a draft from the day it was written, against the day its dates are chosen', () => {
    const text = 'Orders in Norway fell last month because the site was down.'
    const draft = { written: '2026-11-28', today: '2026-12-02' }
    expect(hint(text, from('2026-12-02'), draft)).toBe(
      'This says last month (October 2026), but your dates start on 2 December.',
    )
    expect(hint(text, from('2026-12-03'), draft), 'dates to come').toBeNull()
  })
})
