import { readFileSync, writeFileSync } from 'node:fs'
import { basename } from 'node:path'
import { describe, expect, it } from 'vitest'
import { evalCases } from './ask-eval/cases.ts'
import { figuresCases } from './ask-eval/figures-cases.ts'
import { compare, printComparison, runsOf } from './ask-eval/compare.ts'
import { heldOf } from './ask-eval/held.ts'
import { screeningReport } from './ask-eval/screening.ts'

/*
  What `npm run eval:ask-harness -- --screening` and `-- --compare <before> <after>` print, on the
  cases as they are, with no database or model (scripts/ask-eval.ts runs this file with
  ASK_EVAL_SCREENING or ASK_EVAL_COMPARE set and prints what it writes to ASK_EVAL_OUT). In every
  build it holds that the screening report names no held-back case.
*/

const held = heldOf(evalCases)
const out = process.env.ASK_EVAL_OUT

describe('the screening report on the cases as they are', () => {
  it('names no held-back case and quotes none of their questions', () => {
    const text = screeningReport(evalCases, held)
    const back = evalCases.filter((c) => held.has(c.id))
    expect(back.filter((c) => new RegExp(`\\b${c.id}\\b`).test(text)).length).toBe(0)
    expect(
      back.filter((c) => c.turns.some((t) => t.ask.length >= 12 && text.includes(t.ask))).length,
    ).toBe(0)
    if (process.env.ASK_EVAL_SCREENING && out) writeFileSync(out, JSON.stringify({ text }))
  })
})

const files = process.env.ASK_EVAL_COMPARE?.split('\n')
/** The cases the two runs asked: Ask's, or the figures harness's (`npm run eval:figures -- --compare`). */
const compared = process.env.ASK_EVAL_COMPARE_SET === 'figures' ? figuresCases : evalCases

describe.runIf(!!files)('two runs compared', () => {
  it('gives each difference with its margin, and held-back cases only as counts', () => {
    const [before, after] = files!
    const text = printComparison(
      compare(
        runsOf(readFileSync(before!, 'utf8')),
        runsOf(readFileSync(after!, 'utf8')),
        compared,
        heldOf(compared),
      ),
      { before: basename(before!), after: basename(after!) },
    )
    writeFileSync(out!, JSON.stringify({ text }))
  })
})
