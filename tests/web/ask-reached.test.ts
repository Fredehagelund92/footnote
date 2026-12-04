import { describe, expect, it } from 'vitest'
import { evalCases } from './ask-eval/cases.ts'
import { heldOf } from './ask-eval/held.ts'
import { turnNeeds } from './ask-eval/needs.ts'
import { itemsGiven, printReached, reachedOf, turnReached } from './ask-eval/reached.ts'
import { demoLibrary } from './http/demo-week.ts'

/*
  The retrieval measure's labels and arithmetic (docs/evaluations.md, "What reached the model"):
  only development cases are labelled, every label names an item the demo week publishes, and an
  item reaches the model whole, only by title, or not at all.
*/

describe('the labels of what each turn needs', () => {
  it('label development cases only, never a held-back one', () => {
    const held = heldOf(evalCases)
    // A count, so a mistake names no held-back case.
    expect(turnNeeds.filter((n) => held.has(n.case)).length).toBe(0)
  })

  it('name a turn each case has, once', () => {
    for (const n of turnNeeds) {
      const c = evalCases.find((e) => e.id === n.case)
      expect(c, n.case).toBeDefined()
      expect(n.turn, n.case).toBeLessThan(c!.turns.length)
    }
    const keys = turnNeeds.map((n) => `${n.case}#${n.turn}`)
    expect(new Set(keys).size).toBe(keys.length)
  })

  it('name items the demo week publishes, by title', () => {
    const published = new Set(
      demoLibrary()
        .filter((i) => i.status === 'accepted' && !i.archivedAt)
        .map((i) => i.title),
    )
    for (const n of turnNeeds) {
      expect(n.items.length, n.case).toBeGreaterThan(0)
      for (const title of n.items) expect(published.has(title), `${n.case}: ${title}`).toBe(true)
    }
  })
})

describe('what reached the model', () => {
  const read = (result: unknown) => ({ tool: 'get_context', result })

  it('counts an item given whole, one only named below the cut, and never the lists of ids', () => {
    const given = itemsGiven([
      read({
        items: [{ id: 'itm_aaaa1111', title: 'A' }],
        rest: [
          { id: 'itm_bbbb2222', title: 'B' },
          { id: 'itm_aaaa1111', title: 'A' },
        ],
        ids: ['itm_aaaa1111', 'itm_bbbb2222', 'itm_cccc3333'],
        names: [{ id: 'itm_dddd4444', name: 'D' }],
      }),
      read({ item: { id: 'itm_eeee5555', title: 'E' } }),
      read({ error: 'No item is called that.', ids: [] }),
    ])
    expect([...given.whole].sort()).toEqual(['itm_aaaa1111', 'itm_eeee5555'])
    expect([...given.named]).toEqual(['itm_bbbb2222'])
  })

  it('meets a need with any copy of its title, and says what was not given', () => {
    const ids: Record<string, string[]> = {
      Twice: ['itm_twice001', 'itm_twice002'],
      Named: ['itm_named001'],
      Gone: ['itm_gone0001'],
    }
    const turn = turnReached(
      { case: 'X1', turn: 0, items: ['Twice', 'Named', 'Gone'] },
      [
        read({
          items: [{ id: 'itm_twice002' }, { id: 'itm_other001' }, { id: 'itm_other002' }],
          rest: [{ id: 'itm_named001' }],
        }),
      ],
      (t) => ids[t] ?? [],
    )
    expect(turn).toEqual({
      case: 'X1',
      turn: 0,
      needs: ['Twice', 'Named', 'Gone'],
      reached: ['Twice'],
      namedOnly: ['Named'],
      missing: ['Gone'],
      given: 4,
      neededGiven: 2,
    })
    const whole = turnReached(
      { case: 'X2', turn: 1, items: ['Twice'] },
      [read({ item: { id: 'itm_twice001' } })],
      (t) => ids[t] ?? [],
    )
    const measured = reachedOf([turn, whole])
    expect(measured).toEqual({
      turns: 2,
      turnsReached: 1,
      items: 4,
      itemsReached: 2,
      itemsNamedOnly: 1,
      given: 5,
      neededGiven: 3,
      givenMedian: 2.5,
      givenMost: 4,
      short: [{ case: 'X1', turn: 0, namedOnly: ['Named'], missing: ['Gone'] }],
    })
    expect(printReached('on a test', measured)).toBe(
      [
        'What reached the model, on a test:',
        "- The needed items reached the model whole in 1 of 2 turns (context recall 50%); 2 of 4 needed items reached it whole, and 1 more only by title, below a read's cut.",
        '- 3 of the 5 items given to the model in those turns were needed (context precision 60%); a turn gave 2.5 items at the median and 4 at most.',
        '- X1 turn 1: "Named" only by title; "Gone" did not reach it',
      ].join('\n'),
    )
  })
})
