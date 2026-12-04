import type { AnswerState } from '@/model/ask'
import written from './references.json' with { type: 'json' }
import type { CaseRun, EvalCase, Reply } from './types.ts'

/*
  A reference answer for each case (docs/evaluations.md, "Reference answers"): a right reply to
  every turn, which must pass the case's own graders on the demo week. A case its own reference
  fails is broken or contradicts itself, and shows itself as a listed failure in every build, never
  a quiet drop. A reference cites items by title, as a person reads them, and carries what it read
  (`read`), as a reply carries its evidence: a number it gives must be in those reads, the items
  it cites, the person's words or the fixed facts, as any reply's. `from` says where it came from:
  a reply of Ask's that passed every grader, read by a person, or one a person wrote.
*/

export type ReferenceTurn = {
  text: string
  state: AnswerState | null
  /** The items it cites, by title, in order: [n] in the text is the nth. */
  cites: string[]
  /** What it read to write the reply, as a reply's evidence. */
  read: string[]
}

export type Reference = { from: 'recorded' | 'written'; turns: ReferenceTurn[] }

/** The reference answers, by case id. The held-back ones are the key holder's to write. */
export const references: Readonly<Record<string, Reference>> = written as Record<string, Reference>

/**
 * A case's reference as a recorded try, its titles cited as the reader's item ids: what the
 * recorded run's answerer gives again. A title the reader cannot read stays as written, which
 * fails as a citation the reader cannot follow.
 */
export function referenceRun(
  c: EvalCase,
  ref: Reference,
  idOf: (title: string) => string | undefined,
): CaseRun {
  return {
    id: c.id,
    try: 0,
    turns: c.turns.map((t, i) => {
      const r = ref.turns[i]!
      const reply: Reply = {
        text: r.text,
        state: r.state,
        sources: r.cites.map((title) => idOf(title) ?? title),
        evidence: r.read,
        modelWords: true,
      }
      return { ask: t.ask, reply, grade: { breaches: {}, misses: [] } }
    }),
  }
}
