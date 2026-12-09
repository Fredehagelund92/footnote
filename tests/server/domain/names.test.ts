import { describe, expect, it } from 'vitest'
import { nameCases } from './names-cases.ts'
import { readName, rightKey } from './names-read.ts'

/**
 * The names suite: every bad name an agent wrote for a metric, dimension or value in the labelled
 * set, read by the engine with no model and no database. `now` in names-cases.ts is what the
 * engine does with each today. A change to how names are read moves the cases it helps from one
 * outcome to a better one in that file, so a review sees what it fixed, and a case that gets worse
 * fails here.
 */
const rank = { named: 0, list: 1, listed: 2, first: 3, placed: 3, read: 4 } as const

describe('bad names, read with no model', () => {
  it.each(nameCases.map((c) => [`${c[0]}: ${c[1]} (${c[2]})`, c] as const))('%s', (_, row) => {
    expect(readName(row)).toBe(row[4])
  })

  it('reads every typo, plural, case and form as the one right name, first', () => {
    const wrong = nameCases.filter(
      ([, , kind, , now]) =>
        ['typo', 'plural', 'case', 'form'].includes(kind) && rank[now] < rank.first,
    )
    expect(wrong).toEqual([])
  })

  it('never reads a name as a different one', () => {
    // A name that resolves must be the right one: only a refusal may offer a wrong name.
    const wrongRead = nameCases.filter(
      (row) => readName(row) === 'read' && rightKey(row[3]) === null,
    )
    expect(wrongRead).toEqual([])
  })

  it('offers no name for a word that names nothing, except as a list', () => {
    const offered = nameCases.filter(([, , kind, want]) => kind === 'nothing' && 'none' in want)
    // These are the gaps the suite keeps in view: a false friend ('headcount' offers Discount cost)
    // is `named`, a bare list is `list`. Neither is a right name, so neither may read as `first`.
    expect(offered.every((row) => rank[readName(row)] <= rank.list)).toBe(true)
  })
})
