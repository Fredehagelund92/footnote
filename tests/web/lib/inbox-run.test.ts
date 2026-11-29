// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest'
import {
  keepRun,
  readRun,
  RUN_END,
  runAfter,
  runCard,
  runFirst,
  runOrder,
  runTally,
  type Run,
} from '@/lib/inbox-run'

// Go through: a run over the cards the list showed, one at a time, with an end.

const run: Run = { ids: ['a', 'b', 'c', 'd'], label: 'Needs me' }
const needing = (...ids: string[]) => new Set(ids)

describe('a run', () => {
  beforeEach(() => localStorage.clear())

  it('is kept under its token, so a reload finds the same cards in the same order', () => {
    keepRun('t1', run)
    expect(readRun('t1')).toEqual(run)
    expect(readRun('t2')).toBeUndefined()
  })

  it('keeps only the last ten runs', () => {
    for (let i = 0; i < 12; i++) keepRun(`t${i}`, { ids: [`c${i}`], label: 'Needs me' })
    expect(readRun('t0')).toBeUndefined()
    expect(readRun('t1')).toBeUndefined()
    expect(readRun('t11')).toEqual({ ids: ['c11'], label: 'Needs me' })
  })

  it('reads nothing from a kept value it does not understand', () => {
    localStorage.setItem('footnote.inbox.runs', '{"not":"a list"}')
    expect(readRun('t1')).toBeUndefined()
    localStorage.setItem('footnote.inbox.runs', '[{"token":"t1","ids":[1],"label":"x"}]')
    expect(readRun('t1')).toBeUndefined()
  })

  it('steps through the cards that still need you, and keeps the card on show in its place', () => {
    expect(runOrder(run, needing('a', 'c', 'd'))).toEqual(['a', 'c', 'd'])
    expect(runOrder(run, needing('a', 'd'), 'c')).toEqual(['a', 'c', 'd'])
  })

  it('goes on after a decision to the next card that needs you, and past the last to the end', () => {
    expect(runAfter(run, needing('a', 'b', 'c', 'd'), 'a')).toBe('b')
    expect(runAfter(run, needing('a', 'c', 'd'), 'a')).toBe('c')
    // A card passed before stays behind: the end offers it again.
    expect(runAfter(run, needing('a', 'b'), 'c')).toBe(RUN_END)
    expect(runAfter(run, needing('b'), undefined)).toBe('b')
    expect(runFirst(run, needing())).toBe(RUN_END)
  })

  it('shows the card in the address, or the next one when it was decided elsewhere', () => {
    expect(runCard(run, needing('a', 'b', 'c', 'd'), 'b')).toBe('b')
    // Published in the review, then back: the run goes on from where that card was.
    expect(runCard(run, needing('a', 'c', 'd'), 'b')).toBe('c')
    expect(runCard(run, needing('a', 'c'), undefined)).toBe('a')
    expect(runCard(run, needing('a', 'c'), 'x')).toBe('a')
    expect(runCard(run, needing('a'), RUN_END)).toBe(RUN_END)
    expect(runCard(run, needing(), 'a')).toBe(RUN_END)
  })

  it('ends with the cards done and the cards that still need you', () => {
    expect(runTally(run, needing('b', 'd', 'z'))).toEqual({ done: 2, left: ['b', 'd'] })
  })
})
