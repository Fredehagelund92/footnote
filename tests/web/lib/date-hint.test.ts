import { describe, expect, it } from 'vitest'
import { dateHintOf } from '@/lib/date-hint'
import type { WhenValue } from '@/lib/when'

// The hint beside When: what it says, and what its one press sets. Which texts get one is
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

describe('the hint beside When', () => {
  it('says the time the text speaks of and the day the dates start', () => {
    expect(hint(fell, from('2026-12-30'))).toEqual({
      words: 'This says October, but your dates start on 30 December.',
      fix: {
        when: { mode: 'between', from: '2026-10-01', until: '2026-10-31' },
        label: 'Use 1 to 31 Oct 2026',
      },
    })
  })

  it('offers the one day when the text names a day', () => {
    expect(hint('The site was down on 14 October.', from('2026-12-30'))?.fix).toEqual({
      when: { mode: 'day', from: '2026-10-14', until: '2026-10-14' },
      label: 'Use 14 Oct 2026',
    })
  })

  it('moves only the start of a time that goes on', () => {
    const since = 'The outlet stores were opened in September 2026.'
    expect(hint(since, from('2026-12-30'))?.fix).toEqual({
      when: { mode: 'from', from: '2026-09-01', until: '' },
      label: 'Start on 1 Sept 2026',
    })
    expect(
      hint(since, { mode: 'ongoing', from: '2026-12-30', until: '' })?.fix.when,
      'still going on',
    ).toEqual({ mode: 'ongoing', from: '2026-09-01', until: '' })
    expect(
      hint(since, { mode: 'between', from: '2026-12-01', until: '2026-12-31' })?.fix.when,
      'keeps its last day',
    ).toEqual({ mode: 'between', from: '2026-09-01', until: '2026-12-31' })
  })

  it('is gone once its dates are used', () => {
    for (const text of [
      fell,
      'The site was down on 14 October.',
      'The outlet stores were opened in September 2026.',
    ]) {
      const found = hint(text, from('2026-12-30'))
      expect(found, text).not.toBeNull()
      expect(hint(text, found!.fix.when), text).toBeNull()
    }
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
    expect(hint(text, from('2026-12-02'), draft)?.fix.when).toEqual({
      mode: 'between',
      from: '2026-10-01',
      until: '2026-10-31',
    })
    expect(hint(text, from('2026-12-03'), draft), 'dates to come').toBeNull()
  })
})
