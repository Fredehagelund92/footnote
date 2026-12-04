import { describe, expect, it } from 'vitest'
import { evalCases } from '../ask-eval/cases.ts'
import { heldOf } from '../ask-eval/held.ts'
import { referenceRun, references } from '../ask-eval/references.ts'
import { evaluate } from '../ask-eval/run.ts'
import { passed, whyFailed } from '../ask-eval/score.ts'
import { replayed } from './ask-answerers.ts'
import { readersOf } from './ask-eval-readers.ts'
import { askWorld } from './ask-world.ts'

/*
  Every case's reference answer, graded by its own case's graders on the demo week through the
  real service, as the person the case names (docs/evaluations.md, "Reference answers"). A case
  its reference fails is broken or contradicts itself: it is listed here until the owner restates
  or drops it in screening, and never dropped quietly. The held-back cases' references are the key
  holder's to write, and are only ever counted.
*/

/** The development cases their own reference fails: listed for the owner, only ever shorter. */
const failingToday: readonly string[] = []
/** The held-back cases their own reference fails: a count. */
const heldFailingToday = 0

const world = askWorld()
const known = readersOf(world)
const held = heldOf(evalCases)

describe('the reference answers', () => {
  it("pass their own case's graders, every one", async () => {
    const cases = evalCases.filter((c) => c.screening !== 'dropped' && references[c.id])
    const runs = []
    for (const c of cases) {
      const { readable } = await known(c.as)
      const byTitle = new Map([...readable].map(([id, item]) => [item.title, id]))
      runs.push(referenceRun(c, references[c.id]!, (title) => byTitle.get(title)))
    }
    const asker = new Map(cases.map((c) => [c.id, c.as]))
    const { answerer } = replayed('the reference answers', runs, (id) => asker.get(id)!)
    const outcome = await evaluate(
      { reader: (name) => Promise.resolve({ name, api: {} as never }), known },
      answerer,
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
