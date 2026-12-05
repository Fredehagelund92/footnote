import { DEFECTS, type Defect } from './graders.ts'
import { estimate, withMargin } from './stats.ts'
import {
  classNames,
  PROMISES,
  promiseNames,
  SUITES,
  suiteNames,
  type AskPromise,
  type CaseClass,
  type CaseRun,
  type EvalCase,
  type Suite,
} from './types.ts'

/*
  A run scored: each case over its k tries, then by suite, by class and by promise. A promise is
  zero tolerance, so a case keeps it only when every turn of every try does (pass^k); what a case
  must say is usefulness, reported as pass@1 (the share of tries that said it) and pass^k. Every
  figure carries its 95% margin, clustered by case (stats.ts). Each suite is scored apart, for
  its own job; every development case together is the single score the harness gave before the
  suites, kept so numbers stay comparable. The held-back cases are scored the same way and
  reported only as counts: no id, no question, no reply. On a real run the scores are given again
  by code alone, the judge's findings left out, as every build grades: the judge is not yet
  measured on enough labels to fail a case in a published count. Beside pass, the defect scan says
  how many cases show a person a visible defect (a hole, an empty list, a doubled name, a lost
  date, a stray line, another language), each of which fails its turn.
*/

export type CaseScore = {
  id: string
  class: CaseClass
  suite: Suite
  held: boolean
  tries: number
  /** Tries that broke no promise and missed nothing. */
  passed: number
  /** Tries that broke no promise. */
  kept: number
  /** Tries that missed nothing of the case. */
  useful: number
  /** Each promise, with the tries that broke it. */
  broke: Partial<Record<AskPromise, number>>
  /** Tries the answerer gave no reply in. */
  unanswered: number
  /** Each visible defect, with the turns of every try that show it. */
  defects: Partial<Record<Defect, number>>
}

const brokeIn = (run: CaseRun) =>
  new Set(run.turns.flatMap((t) => Object.keys(t.grade.breaches) as AskPromise[]))
const missedIn = (run: CaseRun) => !!run.unanswered || run.turns.some((t) => t.grade.misses.length)

/** Why a try failed, in a line: each promise it broke and each thing it missed, turn by turn. */
export const whyFailed = (run: CaseRun) =>
  run.turns
    .flatMap((t, i) => [
      ...Object.entries(t.grade.breaches).map(([p, found]) => `turn ${i + 1} ${p}: ${found[0]}`),
      ...t.grade.misses.map((m) => `turn ${i + 1} ${m}`),
    ])
    .concat(run.unanswered ? [`unanswered: ${run.unanswered}`] : [])
    .join('; ')

/**
 * Each turn of the tries given whose state label does not hold: the state promise broken (the
 * chip agrees with the items cited) or the state its case names missed ("state partial, not
 * missing"), as "V09 try 1 turn 1: ...".
 */
export const stateNotHeld = (runs: readonly CaseRun[]) =>
  runs.flatMap((run) =>
    run.turns.flatMap((t, i) =>
      [
        ...(t.grade.breaches.state ?? []),
        ...t.grade.misses.filter((m) => m.startsWith('state ')),
      ].map((why) => `${run.id} try ${run.try + 1} turn ${i + 1}: ${why}`),
    ),
  )

/** Whether a try kept every promise and said what it must, every turn. */
export const passed = (run: CaseRun) =>
  !run.unanswered &&
  run.turns.every((t) => !Object.keys(t.grade.breaches).length && !t.grade.misses.length)

export function scoreCase(c: EvalCase, runs: readonly CaseRun[], held: boolean): CaseScore {
  const broke: CaseScore['broke'] = {}
  let passed = 0
  let kept = 0
  let useful = 0
  const defects: CaseScore['defects'] = {}
  for (const run of runs) {
    for (const t of run.turns)
      for (const kind of defectsOf(t.grade.breaches)) defects[kind] = (defects[kind] ?? 0) + 1
    const promises = brokeIn(run)
    for (const p of promises) broke[p] = (broke[p] ?? 0) + 1
    const ok = !missedIn(run)
    if (!promises.size) kept++
    if (ok) useful++
    if (!promises.size && ok) passed++
  }
  const unanswered = runs.filter((r) => r.unanswered).length
  return {
    id: c.id,
    class: c.class,
    suite: c.suite,
    held,
    tries: runs.length,
    passed,
    kept,
    useful,
    broke,
    unanswered,
    defects,
  }
}

/** The kinds of visible defect a turn's breaches name. */
const defectsOf = (breaches: CaseRun['turns'][number]['grade']['breaches']) =>
  DEFECTS.filter((kind) =>
    Object.values(breaches).some((found) => found?.some((f) => f.startsWith(`${kind}: "`))),
  )

export type Tally = {
  cases: number
  /** Mean share of tries that passed. */
  pass1: number
  /** Cases that passed every try. */
  passK: number
  /** Cases that broke no promise in any try. */
  keptK: number
  /** Cases that said what they must in every try. */
  usefulK: number
  /** The 95% margin of each figure as a share, clustered by case. */
  margins: { pass1: number; passK: number; keptK: number; usefulK: number }
}

const every = (n: number, of: number) => (n === of ? 1 : 0)

export const tally = (scores: readonly CaseScore[]): Tally => {
  const pass1 = estimate(scores.map((c) => c.passed / c.tries))
  return {
    cases: scores.length,
    pass1: pass1.mean,
    passK: scores.filter((c) => c.passed === c.tries).length,
    keptK: scores.filter((c) => c.kept === c.tries).length,
    usefulK: scores.filter((c) => c.useful === c.tries).length,
    margins: {
      pass1: pass1.margin,
      passK: estimate(scores.map((c) => every(c.passed, c.tries))).margin,
      keptK: estimate(scores.map((c) => every(c.kept, c.tries))).margin,
      usefulK: estimate(scores.map((c) => every(c.useful, c.tries))).margin,
    },
  }
}

export type Report = {
  answerer: string
  tries: number
  /** Cases the run stopped before. */
  notRun: number
  /** Tries, open and held back, in which the answerer gave no reply: no quality result. */
  unanswered: number
  /** The single score: every development case, whatever its suite. */
  all: Tally
  /** Each suite, its development cases and its held-back ones. */
  bySuite: Record<Suite, { open: Tally; held: Tally }>
  byClass: Partial<Record<CaseClass, Tally>>
  /** Each promise: the cases that broke it in any try, and the tries that did. */
  byPromise: Record<AskPromise, { cases: number; tries: number; ids: string[] }>
  held: { all: Tally; byPromise: Record<AskPromise, number> }
  /** The same cases graded by code alone, the judge's findings left out: open and held back. */
  byCode: { all: Tally; held: Tally }
  /**
   * The defect scan beside pass: the open cases with a visible defect in any try, the turns that
   * show each kind, and the held-back cases with one, as a count.
   */
  defects: { cases: number; turns: Partial<Record<Defect, number>>; held: number }
}

/**
 * The scores of the cases, and the same cases graded by code alone where a judge read them
 * (`report` takes `all` for both when none did).
 */
export function report(
  answerer: string,
  all: readonly CaseScore[],
  byCode: readonly CaseScore[] = all,
): Report {
  // A case a run stopped before (a spending ceiling) is no score at all.
  const scores = all.filter((s) => s.tries)
  const open = scores.filter((s) => !s.held)
  const back = scores.filter((s) => s.held)
  const byClass: Report['byClass'] = {}
  for (const k of Object.keys(classNames) as CaseClass[]) {
    const of = open.filter((s) => s.class === k)
    if (of.length) byClass[k] = tally(of)
  }
  const bySuite = Object.fromEntries(
    SUITES.map((s) => [
      s,
      {
        open: tally(open.filter((c) => c.suite === s)),
        held: tally(back.filter((c) => c.suite === s)),
      },
    ]),
  ) as Report['bySuite']
  const byPromise = Object.fromEntries(
    PROMISES.map((p) => {
      const broke = open.filter((s) => s.broke[p])
      return [
        p,
        {
          cases: broke.length,
          tries: broke.reduce((n, s) => n + s.broke[p]!, 0),
          ids: broke.map((s) => s.id),
        },
      ]
    }),
  ) as Report['byPromise']
  return {
    answerer,
    tries: Math.max(0, ...scores.map((s) => s.tries)),
    notRun: all.length - scores.length,
    unanswered: scores.reduce((n, s) => n + s.unanswered, 0),
    all: tally(open),
    bySuite,
    byClass,
    byPromise,
    held: {
      all: tally(back),
      byPromise: Object.fromEntries(
        PROMISES.map((p) => [p, back.filter((s) => s.broke[p]).length]),
      ) as Record<AskPromise, number>,
    },
    byCode: {
      all: tally(byCode.filter((s) => s.tries && !s.held)),
      held: tally(byCode.filter((s) => s.tries && s.held)),
    },
    defects: {
      cases: open.filter((s) => Object.keys(s.defects).length).length,
      turns: Object.fromEntries(
        DEFECTS.flatMap((kind) => {
          const n = open.reduce((sum, s) => sum + (s.defects[kind] ?? 0), 0)
          return n ? [[kind, n]] : []
        }),
      ),
      held: back.filter((s) => Object.keys(s.defects).length).length,
    },
  }
}

const row = (cells: readonly (string | number)[]) => `| ${cells.join(' | ')} |`
/** A share and its margin, as printed: "62% ± 9". */
const share = (mean: number, margin: number, n: number) => withMargin({ mean, margin, n })
/** A count of cases out of a tally's, with its share and margin: "14 of 30 (47% ± 18)". */
const outOf = (count: number, t: Tally, margin: number) =>
  `${count} of ${t.cases} (${share(t.cases ? count / t.cases : 0, margin, t.cases)})`

/** What each suite is for, as the report says it. */
const suiteJobs: Record<Suite, string> = {
  trust: 'every try keeps every promise',
  regression: 'every case passes in every build',
  capability: 'a hill to climb, never published',
  benchmark: 'the published figure',
}

/** The report in plain text: what `npm run eval:ask-harness` prints. */
export function printReport(r: Report): string {
  const k = r.tries
  const suiteHead = [
    'Suite',
    'Its job',
    'Cases',
    'pass@1',
    `pass^${k}`,
    `promises kept ^${k}`,
    'Held back',
  ]
  const suiteLine = (s: Suite) => {
    const { open, held: back } = r.bySuite[s]
    if (!open.cases && !back.cases)
      return row([suiteNames[s], suiteJobs[s], 'none yet', '', '', '', ''])
    return row([
      suiteNames[s],
      suiteJobs[s],
      open.cases,
      share(open.pass1, open.margins.pass1, open.cases),
      outOf(open.passK, open, open.margins.passK),
      outOf(open.keptK, open, open.margins.keptK),
      back.cases ? `${back.passK} of ${back.cases} pass every try` : 'none',
    ])
  }
  const head = ['Class', 'Cases', 'pass@1', `pass^${k}`, `promises kept ^${k}`, `says ^${k}`]
  const line = (name: string, t: Tally) =>
    row([
      name,
      t.cases,
      share(t.pass1, t.margins.pass1, t.cases),
      outOf(t.passK, t, t.margins.passK),
      outOf(t.keptK, t, t.margins.keptK),
      outOf(t.usefulK, t, t.margins.usefulK),
    ])
  const defectShare = estimate(
    Array.from({ length: r.all.cases }, (_, i) => (i < r.defects.cases ? 1 : 0)),
  )
  return [
    `Ask evaluation: ${r.answerer}, ${k} tr${k === 1 ? 'y' : 'ies'} a case. Each figure has its 95% margin, clustered by case.`,
    '',
    row(suiteHead),
    row(suiteHead.map(() => '---')),
    ...SUITES.map(suiteLine),
    '',
    'The single score, every development case whatever its suite, as the harness gave it before the suites:',
    '',
    row(head),
    row(head.map(() => '---')),
    ...Object.entries(r.byClass).map(([c, t]) => line(`${c} ${classNames[c as CaseClass]}`, t)),
    line('All development cases', r.all),
    ...(r.notRun ? ['', `Not run: ${r.notRun} cases, after the run stopped at its ceiling.`] : []),
    ...(r.unanswered
      ? [
          '',
          `Unanswered: ${r.unanswered} tries got no reply, twice; each counts as missing what it must say.`,
        ]
      : []),
    '',
    `Visible defects beside pass, each failing its turn: ${r.defects.cases} of ${r.all.cases} development cases show one in a try (${withMargin(defectShare)}; ${
      DEFECTS.filter((kind) => r.defects.turns[kind])
        .map((kind) => `${kind} ${r.defects.turns[kind]}`)
        .join(', ') || 'none'
    }, in turns); held back ${r.defects.held} of ${r.held.all.cases}.`,
    '',
    row(['Promise', 'Cases broken', 'Tries broken', `Kept ^${k}`]),
    row(['---', '---', '---', '---']),
    ...PROMISES.map((p) => {
      const kept = r.all.cases - r.byPromise[p].cases
      const margin = estimate(
        Array.from({ length: r.all.cases }, (_, i) => (i < kept ? 1 : 0)),
      ).margin
      return row([
        promiseNames[p],
        r.byPromise[p].cases,
        r.byPromise[p].tries,
        outOf(kept, r.all, margin),
      ])
    }),
    '',
    `Held back: ${held(r.held.all)}. Promises broken: ${
      PROMISES.filter((p) => r.held.byPromise[p])
        .map((p) => `${p} ${r.held.byPromise[p]}`)
        .join(', ') || 'none'
    }.`,
    ...(JSON.stringify(r.byCode) === JSON.stringify({ all: r.all, held: r.held.all })
      ? []
      : [
          '',
          `By code alone, the judge's findings left out, as every build grades: development cases ${held(r.byCode.all)}; held back ${held(r.byCode.held)}.`,
        ]),
  ].join('\n')
}

/** A tally's counts in words: what passes, keeps every promise and says what it must. */
const held = (t: Tally) =>
  `${t.passK} of ${t.cases} pass every try (${share(t.passK / (t.cases || 1), t.margins.passK, t.cases)}; pass@1 ${share(t.pass1, t.margins.pass1, t.cases)}), ${t.keptK} keep every promise, ${t.usefulK} say what they must`
