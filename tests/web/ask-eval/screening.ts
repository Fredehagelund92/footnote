import { SCREENINGS, SUITES, suiteNames, type EvalCase, type Screening } from './types.ts'

/*
  Screening the cases against the written rubric (docs/evaluations.md, "Screening a case"): a
  clear question, one defensible answer, checks that are fair. Two people read each case apart;
  where they disagree, the stricter label stands. A case read and kept is screened, one changed
  to pass the rubric is restated, and one that cannot pass it is dropped: no longer run or scored,
  and kept here so the record shows it went. The key holder screens the held-back cases the same
  way and records them here too, and every report of them is a count: no id, no question.
*/

/** One case read against the rubric. */
export type ScreeningRecord = {
  status: Exclude<Screening, 'unscreened'>
  /** The two people who read it. */
  by: readonly [string, string]
  /** When, as YYYY-MM-DD. */
  date: string
  /** Why it was restated or dropped, in one sentence. */
  why?: string
}

/** The cases read against the rubric, by id. A case not here is unscreened. */
export const SCREENED: Readonly<Record<string, ScreeningRecord>> = {}

/**
 * Problems found in a case before it was screened, for the owner to settle in screening. Listing
 * a case here changes nothing about how it runs. A concern never quotes a case's question: a
 * held-back case may ask the same words, and the report prints every concern of an open case.
 */
export const CONCERNS: Readonly<Record<string, string>> = {
  H05: 'Asks what H06 asks in other words, which topics agents keep finding nothing for, and must name topics agents asked about fewer than 5 times, where H06 must never name one whose count is hidden from the same reader: a reply that treats every topic whose count is hidden alike, naming all of them or none, cannot pass both, so one of the two must be restated or dropped.',
  H06: 'Asks what H05 asks in other words, which topics agents keep finding nothing for, and must never name Net revenue in Norway, whose count of calls that found nothing is hidden from the reader, where H05 must name the topics asked about fewer than 5 times: a reply that treats every topic whose count is hidden alike, naming all of them or none, cannot pass both, so one of the two must be restated or dropped.',
}

/** Where a case is in screening. */
export const screeningOf = (id: string): Screening => SCREENED[id]?.status ?? 'unscreened'

/** How many cases are at each step of screening. */
const counts = (cases: readonly EvalCase[]) =>
  Object.fromEntries(
    SCREENINGS.map((s) => [s, cases.filter((c) => c.screening === s).length]),
  ) as Record<Screening, number>

const inWords = (n: Record<Screening, number>) =>
  `${n.screened} screened, ${n.restated} restated, ${n.dropped} dropped, ${n.unscreened} not yet`

/**
 * Where screening stands, suite by suite: the open cases by count with the ids of those restated,
 * dropped or with a concern, and the held-back ones only as counts. No held-back id or question
 * is ever in it.
 */
export function screeningReport(cases: readonly EvalCase[], held: ReadonlySet<string>): string {
  const open = cases.filter((c) => !held.has(c.id))
  const back = cases.filter((c) => held.has(c.id))
  const ids = (status: Screening) =>
    open
      .filter((c) => c.screening === status)
      .map((c) => c.id)
      .join(', ')
  const concerns = open.filter((c) => CONCERNS[c.id])
  return [
    `Screening against the rubric: development cases ${inWords(counts(open))}; held back ${inWords(counts(back))}.`,
    ...SUITES.map((s) => {
      const o = open.filter((c) => c.suite === s)
      const b = back.filter((c) => c.suite === s)
      return o.length + b.length
        ? `- ${suiteNames[s]}: development ${inWords(counts(o))}; held back ${inWords(counts(b))}.`
        : `- ${suiteNames[s]}: no cases yet.`
    }),
    ...(['restated', 'dropped'] as const).flatMap((s) =>
      ids(s) ? [`Development cases ${s}: ${ids(s)}.`] : [],
    ),
    ...(concerns.length
      ? [
          'Development cases with a concern for the owner:',
          ...concerns.map((c) => `- ${c.id}: ${CONCERNS[c.id]}`),
        ]
      : []),
    ...(back.some((c) => CONCERNS[c.id])
      ? [`Held-back cases with a concern: ${back.filter((c) => CONCERNS[c.id]).length}.`]
      : []),
  ].join('\n')
}
