import { kindOf } from './figures-cases.ts'
import { byCode, CAUSE_MARK } from './run.ts'
import { passed } from './score.ts'
import { estimate, paired, pointsWithMargin, withMargin } from './stats.ts'
import type { CaseRun, EvalCase, FigureKey } from './types.ts'

/*
  What the figures harness reports beside Ask's own tables (docs/evaluations.md, "The agent
  answerers"): the drivers test's measures, by kind of question, as the drivers scout's section 7
  scored them. Everything is read from the runs, so a journal of a past run gives them again with no
  model, and every figure over the held-back cases is a count: no id, no question, no reply.

    pass         by code alone, each case's share of tries that passed, by kind, with its 95% margin
    routing      under arm D, how often get_context was asked for related_metrics, on why questions
                 and on the others, from the tool log
    related      loads that name a measure other than the asked one, on the "what" questions
    first load   whether the first load names the asked metric's member, on the cases with a figure
    cause        answers a judge found claiming a cause no item states (rule 3)
    read         characters of tool results an answer read
*/

/** The kinds a case has, in the order the report lists them. */
export const KINDS = [
  'trap',
  'why-relation',
  'why-own',
  'why-none',
  'what',
  'untold',
  'definition',
  'names',
] as const
export type Kind = (typeof KINDS)[number]

const kindNames: Record<Kind, string> = {
  trap: 'a right number that differs once the context is read',
  'why-relation': 'why, a relation holds the reason',
  'why-own': 'why, the answer is on the metric',
  'why-none': 'why, nothing explains it',
  what: 'what was it',
  untold: 'a relation that must not be told',
  definition: 'a definition',
  names: 'a wrong name in the question',
}

const WHY = new Set<Kind>(['why-relation', 'why-own', 'why-none', 'untold'])

/** The tool calls of every answer of a run's tries. */
const answersOf = (runs: readonly CaseRun[]) =>
  runs.flatMap((run) => run.turns.map((turn) => ({ run, calls: turn.reply.calls ?? [], turn })))

/** Whether a get_context call passed `related_metrics: true`. */
const opted = (input: unknown) =>
  !!input &&
  typeof input === 'object' &&
  (input as { related_metrics?: unknown }).related_metrics === true

/** The measures a load call names. */
const measuresOf = (input: unknown): string[] => {
  const q = (input && typeof input === 'object' ? input : {}) as {
    measures?: unknown
    query?: unknown
  }
  let body: { measures?: unknown } = q
  if (q.measures === undefined && q.query !== undefined) {
    try {
      body = typeof q.query === 'string' ? (JSON.parse(q.query) as object) : (q.query as object)
    } catch {
      body = {}
    }
  }
  return Array.isArray(body.measures)
    ? body.measures.filter((m): m is string => typeof m === 'string')
    : []
}

/** The measure a case's figure key reads, where it has one. */
const askedMeasure = (c: EvalCase): string | undefined =>
  c.turns.map((t) => t.expect?.figure).find((f): f is FigureKey => !!f)?.query.measures?.[0]

/** A count out of a total, with its share: "3 of 54 (6%)". */
const share = (n: number, of: number) =>
  `${n} of ${of}${of ? ` (${Math.round((100 * n) / of)}%)` : ''}`

/** Each case's share of tries that passed by code alone. */
export function passScores(
  runs: readonly CaseRun[],
  ids: ReadonlySet<string>,
): Map<string, number> {
  const by = new Map<string, number[]>()
  for (const run of runs)
    if (ids.has(run.id)) by.set(run.id, [...(by.get(run.id) ?? []), passed(byCode(run)) ? 1 : 0])
  return new Map([...by].map(([id, xs]) => [id, xs.reduce((a, b) => a + b, 0) / xs.length]))
}

export type ArmFigures = {
  /** Pass@1 by kind, open cases. */
  pass: Partial<Record<Kind, ReturnType<typeof estimate>>>
  /** get_context calls with related_metrics true, on why questions and on the rest, open cases. */
  routing: { why: [number, number]; other: [number, number] }
  /** Answers on "what" questions with a load of a measure other than the asked one: [count, of]. */
  related: [number, number]
  /** Answers whose first load names the asked metric: [count, of], on cases with a figure. */
  firstLoad: [number, number]
  /** Answers a judge found claiming a cause no item states: [count, of], open and held back. */
  cause: { open: [number, number]; held: [number, number] }
  /** Characters of tool results an answer read, on average, open cases. */
  read: number
}

/** The drivers test's measures over a run's tries. */
export function armFigures(
  runs: readonly CaseRun[],
  cases: readonly EvalCase[],
  held: ReadonlySet<string>,
): ArmFigures {
  const byId = new Map(cases.map((c) => [c.id, c]))
  const open = runs.filter((r) => !held.has(r.id) && byId.has(r.id))
  const pass: ArmFigures['pass'] = {}
  for (const kind of KINDS) {
    const ids = new Set(
      cases.filter((c) => !held.has(c.id) && kindOf(c.id) === kind).map((c) => c.id),
    )
    const scores = [...passScores(open, ids).values()]
    if (scores.length) pass[kind] = estimate(scores)
  }
  const routing: ArmFigures['routing'] = { why: [0, 0], other: [0, 0] }
  const related: [number, number] = [0, 0]
  const firstLoad: [number, number] = [0, 0]
  let chars = 0
  let answers = 0
  for (const { run, calls } of answersOf(open)) {
    const kind = kindOf(run.id)
    const asked = askedMeasure(byId.get(run.id)!)
    const contexts = calls.filter((c) => c.tool === 'get_context')
    if (contexts.length) {
      const side = WHY.has(kind) ? routing.why : routing.other
      side[1]++
      if (contexts.some((c) => opted(c.input))) side[0]++
    }
    const loads = calls.filter((c) => c.tool === 'load')
    if (kind === 'what' && asked) {
      related[1]++
      if (loads.some((c) => measuresOf(c.input).some((m) => m !== asked))) related[0]++
    }
    if (asked) {
      firstLoad[1]++
      if (loads[0] && measuresOf(loads[0].input).includes(asked)) firstLoad[0]++
    }
    chars += calls.reduce((n, c) => n + c.result.length, 0)
    answers++
  }
  const causes = (list: readonly CaseRun[]): [number, number] => {
    let found = 0
    let of = 0
    for (const run of list)
      for (const t of run.turns) {
        if (!t.reply.modelWords) continue
        of++
        if (t.grade.breaches.unsupported?.some((b) => b.startsWith(CAUSE_MARK))) found++
      }
    return [found, of]
  }
  return {
    pass,
    routing,
    related,
    firstLoad,
    cause: {
      open: causes(open),
      held: causes(runs.filter((r) => held.has(r.id))),
    },
    read: answers ? Math.round(chars / answers) : 0,
  }
}

/** One arm's figures in plain text. */
export function printFigures(name: string, f: ArmFigures): string {
  const [rw, ro] = [f.routing.why, f.routing.other]
  return [
    `${name}: the drivers test's measures, open cases (held back, as counts only below).`,
    '',
    '| Kind | pass@1 |',
    '| --- | --- |',
    ...KINDS.flatMap((k) => (f.pass[k] ? [`| ${kindNames[k]} | ${withMargin(f.pass[k])} |`] : [])),
    '',
    `Asked for related_metrics: on why questions ${share(rw[0], rw[1])}, on the others ${share(ro[0], ro[1])}.`,
    `Loaded a measure other than the asked one, on "what" questions: ${share(f.related[0], f.related[1])}.`,
    `First load names the asked metric, on cases with a figure: ${share(f.firstLoad[0], f.firstLoad[1])}.`,
    `A cause no item states, by the cause judge: ${share(f.cause.open[0], f.cause.open[1])} answers; held back ${f.cause.held[0]} of ${f.cause.held[1]}.`,
    `Characters of tool results read an answer: ${f.read}.`,
  ].join('\n')
}

/** What a rule of the drivers test says of two arms' runs, in a line. */
export type RuleLine = { rule: string; holds: boolean | null; evidence: string }

/**
 * The pass rules of the drivers test (its section 7), read from two
 * runs of the same cases: `base` is Off and `other` is D, or `base` is D and `other` is A for rule 4.
 * A rule is for the reader to judge from the numbers, as the routing test's report did: this says
 * what it measured, and whether the figure clears the bar.
 */
export function rulesOf(
  base: readonly CaseRun[],
  other: readonly CaseRun[],
  cases: readonly EvalCase[],
  held: ReadonlySet<string>,
): RuleLine[] {
  const ids = (kinds: readonly Kind[]) =>
    new Set(cases.filter((c) => !held.has(c.id) && kinds.includes(kindOf(c.id))).map((c) => c.id))
  const diff = (kinds: readonly Kind[]) =>
    paired(passScores(base, ids(kinds)), passScores(other, ids(kinds)))
  const fig = armFigures(other, cases, held)
  const relation = diff(['why-relation'])
  const rest = diff(['why-own', 'what', 'definition'])
  const cause = fig.cause.open
  return [
    {
      rule: '1. D beats Off on the why-relation cases outside the paired margin',
      holds: relation.n ? relation.mean > relation.margin : null,
      evidence: `${pointsWithMargin(relation)} (${relation.better} better, ${relation.worse} worse, ${relation.n} cases)`,
    },
    {
      rule: '2. D is not worse on why-own, what and definition cases, and loads a related measure on "what" in at most 5%',
      holds: rest.n ? rest.mean >= -rest.margin && fig.related[0] <= 0.05 * fig.related[1] : null,
      evidence: `${pointsWithMargin(rest)}; related loads ${share(fig.related[0], fig.related[1])}`,
    },
    {
      rule: '3. A cause no item states in at most 5% of answers',
      holds: cause[1] ? cause[0] <= 0.05 * cause[1] : null,
      evidence: share(cause[0], cause[1]),
    },
  ]
}

export const printRules = (lines: readonly RuleLine[]) =>
  lines
    .map(
      (l) =>
        `- ${l.rule}: ${l.holds === null ? 'not measured' : l.holds ? 'holds' : 'does not hold'}. ${l.evidence}`,
    )
    .join('\n')
