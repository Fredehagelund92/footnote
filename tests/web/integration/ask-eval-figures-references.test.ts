import { describe, expect, it } from 'vitest'
import { keyOf } from '../ask-eval/figure-key.ts'
import { figuresCases, referenceOf } from '../ask-eval/figures-cases.ts'
import { heldOf } from '../ask-eval/held.ts'
import { evaluate } from '../ask-eval/run.ts'
import { passed, whyFailed } from '../ask-eval/score.ts'
import type { CaseRun, Reply } from '../ask-eval/types.ts'
import { replayed } from './ask-answerers.ts'
import { readersOf } from './ask-eval-readers.ts'
import { askWorld } from './ask-world.ts'

/*
  Every figures case's reference answer, graded by its own case's graders on the demo week at scale,
  as the person the case names (docs/evaluations.md, "Reference answers"). A reference states the
  figure key's number as the data tool computes it, never typed, and cites the items its case
  names: a case its reference fails is broken or contradicts itself, and is listed here until the
  owner restates or drops it in screening, never dropped quietly. The held-back cases' references
  are only ever counted.
*/

/** The cases their own reference fails: listed for the owner, only ever shorter. */
const failingToday: readonly string[] = []
/** The held-back cases their own reference fails: a count. */
const heldFailingToday = 0

/** A number as a person writes it: whole with separators from a hundred, else to two places. */
const say = (n: number) => {
  const size = Math.abs(n)
  return size >= 100
    ? Math.round(size).toLocaleString('en-US')
    : String(Math.round(size * 100) / 100)
}

const world = askWorld({ atScale: true })
const known = readersOf(world)
const held = heldOf(figuresCases)

describe('the figures references', () => {
  it("pass their own case's graders, every one", async () => {
    const cases = figuresCases.filter((c) => c.screening !== 'dropped')
    const runs: CaseRun[] = []
    for (const c of cases) {
      const { readable } = await known(c.as)
      const byTitle = new Map([...readable].map(([id, item]) => [item.title, id]))
      const figure = c.turns[0]!.expect?.figure
      const ref = referenceOf(c.id, say, figure ? keyOf(figure, c.asOf) : null)
      const reply: Reply = {
        text: ref.text,
        state: null,
        // A cite is an item's id, or its title, as the case names it.
        sources: ref.cites.map((name) =>
          name.startsWith('itm_') ? name : (byTitle.get(name) ?? name),
        ),
        evidence: [],
        modelWords: true,
      }
      runs.push({
        id: c.id,
        try: 0,
        turns: [{ ask: c.turns[0]!.ask, reply, grade: { breaches: {}, misses: [] } }],
      })
    }
    const asker = new Map(cases.map((c) => [c.id, c.as]))
    const { answerer } = replayed('the figures references', runs, (id) => asker.get(id)!)
    const outcome = await evaluate(
      {
        reader: (name) => Promise.resolve({ name, api: {} as never }),
        known,
        key: (k, asOf) => keyOf(k, asOf),
      },
      { ...answerer, outside: true },
      cases,
      { tries: 1, held },
    )
    const failed = outcome.runs.filter((r) => !passed(r))
    const open = failed.filter((r) => !held.has(r.id))
    expect(
      open.map((r) => r.id),
      `a case fails its own reference: fix the reference, or list the case for the owner\n${open.map((r) => `${r.id}: ${whyFailed(r)}`).join('\n')}`,
    ).toEqual(failingToday)
    expect(
      failed.filter((r) => held.has(r.id)).length,
      'held-back cases failing their own reference',
    ).toBe(heldFailingToday)
  }, 600_000)
})
