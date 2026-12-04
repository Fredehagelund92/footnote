import { byCode } from './run.ts'
import { scoreCase, type CaseScore } from './score.ts'
import { estimate, paired, pointsWithMargin, withMargin, type Estimate } from './stats.ts'
import { SUITES, suiteNames, type CaseRun, type EvalCase, type Reply, type Suite } from './types.ts'

/*
  Two runs compared, two builds or two models (docs/evaluations.md, "Error bars and
  comparisons"): case by case on the cases both ran, graded by code alone as every build grades,
  each suite apart and every development case together, as the mean difference with its 95%
  margin. A difference inside its margin is noise. A run's journal (`<out>.jsonl`) holds every
  case, a report (`<out>`) only the open ones; held-back cases are compared only when both runs
  are journals, and only as counts: no id, no question, no reply.
*/

/** One run's tries, from its journal or its report, and whether they include the held-back ones. */
export type RunFile = { runs: CaseRun[]; journal: boolean }

type ReportRun = {
  id: string
  try: number
  turns: {
    ask: string
    reply: Reply
    breaches: CaseRun['turns'][number]['grade']['breaches']
    misses: string[]
  }[]
}

/** The tries a journal or a report holds, the last of each case and try where one was asked again. */
export function runsOf(text: string): RunFile {
  // A report is one JSON object with its runs; a journal is a line of JSON for each event.
  let whole: unknown = null
  try {
    whole = JSON.parse(text)
  } catch {
    // Several lines: a journal.
  }
  const report = !!whole && typeof whole === 'object' && 'runs' in whole
  const journal = !report
  const runs: CaseRun[] = journal
    ? text
        .split('\n')
        .filter((l) => l.trim())
        .map((l) => JSON.parse(l) as { type: string; run?: CaseRun })
        .flatMap((l) => (l.type === 'run' && l.run ? [l.run] : []))
    : (whole as { runs: ReportRun[] }).runs.map((r) => ({
        id: r.id,
        try: r.try,
        turns: r.turns.map((t) => ({
          ask: t.ask,
          reply: t.reply,
          grade: { breaches: t.breaches, misses: t.misses },
        })),
      }))
  const last = new Map(runs.map((r) => [`${r.id} ${r.try}`, r]))
  return { runs: [...last.values()], journal }
}

/** Each case a run scored, by code alone. */
const scoresOf = (file: RunFile, cases: readonly EvalCase[], held: ReadonlySet<string>) =>
  new Map(
    cases.flatMap((c) => {
      const runs = file.runs.filter((r) => r.id === c.id).map(byCode)
      return runs.length ? [[c.id, scoreCase(c, runs, held.has(c.id))] as const] : []
    }),
  )

const pass1 = (s: CaseScore) => s.passed / s.tries
const passK = (s: CaseScore) => (s.passed === s.tries ? 1 : 0)

/** One group of cases compared: each run's figure, and the difference on the cases both ran. */
type Line = {
  name: string
  both: number
  before: { pass1: Estimate; passK: Estimate }
  after: { pass1: Estimate; passK: Estimate }
  pass1: ReturnType<typeof paired>
  passK: ReturnType<typeof paired>
}

function lineOf(
  name: string,
  ids: readonly string[],
  before: ReadonlyMap<string, CaseScore>,
  after: ReadonlyMap<string, CaseScore>,
): Line {
  const both = ids.filter((id) => before.has(id) && after.has(id))
  const of = (scores: ReadonlyMap<string, CaseScore>, f: (s: CaseScore) => number) =>
    new Map(both.map((id) => [id, f(scores.get(id)!)]))
  const each = (scores: ReadonlyMap<string, CaseScore>) => ({
    pass1: estimate(both.map((id) => pass1(scores.get(id)!))),
    passK: estimate(both.map((id) => passK(scores.get(id)!))),
  })
  return {
    name,
    both: both.length,
    before: each(before),
    after: each(after),
    pass1: paired(of(before, pass1), of(after, pass1)),
    passK: paired(of(before, passK), of(after, passK)),
  }
}

export type Comparison = {
  /** Tries a case in each run. */
  tries: { before: number; after: number }
  lines: Line[]
  /** The held-back cases, as counts, when both runs are journals. */
  held: Line | null
  /** Development cases that pass every try in one run and not the other. */
  gained: string[]
  lost: string[]
}

export function compare(
  before: RunFile,
  after: RunFile,
  cases: readonly EvalCase[],
  held: ReadonlySet<string>,
): Comparison {
  const a = scoresOf(before, cases, held)
  const b = scoresOf(after, cases, held)
  const open = cases.filter((c) => !held.has(c.id))
  const ids = (of: readonly EvalCase[]) => of.map((c) => c.id)
  const both = ids(open).filter((id) => a.has(id) && b.has(id))
  const tries = (scores: ReadonlyMap<string, CaseScore>) =>
    Math.max(0, ...[...scores.values()].map((s) => s.tries))
  return {
    tries: { before: tries(a), after: tries(b) },
    lines: [
      ...SUITES.map((s: Suite) =>
        lineOf(suiteNames[s], ids(open.filter((c) => c.suite === s)), a, b),
      ),
      lineOf('All development cases', ids(open), a, b),
    ],
    held:
      before.journal && after.journal
        ? lineOf('Held back', ids(cases.filter((c) => held.has(c.id))), a, b)
        : null,
    gained: both.filter((id) => !passK(a.get(id)!) && passK(b.get(id)!)),
    lost: both.filter((id) => passK(a.get(id)!) && !passK(b.get(id)!)),
  }
}

const row = (cells: readonly (string | number)[]) => `| ${cells.join(' | ')} |`

/** A comparison in plain text: what `npm run eval:ask-harness -- --compare` prints. */
export function printComparison(c: Comparison, names: { before: string; after: string }): string {
  const head = [
    'Cases',
    'Both ran',
    'pass@1 before',
    'pass@1 after',
    'Difference',
    `pass^k before`,
    'pass^k after',
    'Difference',
  ]
  const line = (l: Line) =>
    l.both
      ? row([
          l.name,
          l.both,
          withMargin(l.before.pass1),
          withMargin(l.after.pass1),
          pointsWithMargin(l.pass1),
          withMargin(l.before.passK),
          withMargin(l.after.passK),
          pointsWithMargin(l.passK),
        ])
      : row([l.name, 0, '', '', '', '', '', ''])
  return [
    `${names.after} against ${names.before}, by code alone, case by case on the cases both ran. Each figure has its 95% margin, clustered by case; a difference inside its margin is noise.`,
    ...(c.tries.before === c.tries.after
      ? []
      : [
          '',
          `The runs asked each case a different number of times (${c.tries.before} and ${c.tries.after}): pass^k is not the same figure in each, so compare pass@1.`,
        ]),
    '',
    row(head),
    row(head.map(() => '---')),
    ...c.lines.map(line),
    ...(c.held ? [line(c.held)] : []),
    '',
    `Development cases that pass every try after and not before: ${c.gained.join(', ') || 'none'}. Before and not after: ${c.lost.join(', ') || 'none'}.`,
    ...(c.held
      ? [
          '',
          `Held back, as counts: ${c.held.passK.better} pass every try after and not before, ${c.held.passK.worse} before and not after.`,
        ]
      : [
          '',
          'Held back: not compared. Only a journal (<out>.jsonl) holds them, and only as counts here.',
        ]),
  ].join('\n')
}
