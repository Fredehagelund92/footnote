/**
 * The proof (`footnote prove`): the same questions about a period and a value asked three ways
 * through a real agent, with no context, with the same facts as one plain file, and with
 * Footnote, and a table of what each way got right. A question names the notes that give the right
 * reason and the notes that must not be told, because they had ended or are about another value;
 * a question with no right reason is one where nothing is written. Pure definitions, the plain
 * file, the judge's checks and the table: no input or output.
 */
import * as z from 'zod/mini'
import { questionIdSchema } from './golden-question.ts'
import { audienceAllows, noGroups, type Audience, type Scope } from './item.ts'
import { periodWords } from './dates.ts'
import { isCalendarDate } from './validity.ts'

/** The three ways a question is asked, in the order the table shows them. */
export const proofArms = ['none', 'file', 'footnote'] as const
export type ProofArm = (typeof proofArms)[number]
/** Each way's row in the table; the third is the product's own name (`productName`). */
export const proofArmWords = (product: string): Readonly<Record<ProofArm, string>> => ({
  none: 'No context',
  file: 'One plain file',
  footnote: product,
})

/** How many tries each question gets unless the command says otherwise. */
export const PROOF_TRIES = 3

const itemId = z.string().check(z.regex(/^itm_[a-z0-9]{8,16}$/, 'Expected an item id'))
const date = z.string().check(z.refine(isCalendarDate, 'Expected a date like 2026-10-23'))

/**
 * The judge grades one check for each note a question names, and one for "nothing is written":
 * the judge's rubrics hold ten at most.
 */
const MAX_NOTES = 9

export const proofQuestionSchema = z
  .strictObject({
    id: questionIdSchema,
    /** The day it is asked on: the agent's today, and Footnote's, so the result is the same each run. */
    as_of: date,
    question: z.string().check(z.minLength(10), z.maxLength(1000)),
    /** The notes that give the right reason. None means nothing is written. */
    reasons: z._default(z.array(itemId), []),
    /** The notes an answer must not tell: one that had ended, or one about another value. */
    wrong: z._default(z.array(itemId), []),
  })
  .check(
    z.refine((q) => !q.reasons.some((id) => q.wrong.includes(id)), {
      message: 'A note cannot be both a reason and wrong',
      path: ['wrong'],
    }),
    z.refine(
      (q) => new Set([...q.reasons, ...q.wrong]).size === q.reasons.length + q.wrong.length,
      {
        message: 'Name each note once',
        path: ['reasons'],
      },
    ),
    z.refine((q) => q.reasons.length + q.wrong.length <= MAX_NOTES, {
      message: `Name at most ${MAX_NOTES} notes in reasons and wrong together`,
      path: ['wrong'],
    }),
  )
export type ProofQuestion = z.infer<typeof proofQuestionSchema>

/** The file format (YAML or JSON): the questions under `questions`. */
export const proofSetSchema = z
  .strictObject({
    questions: z.array(proofQuestionSchema).check(z.minLength(1), z.maxLength(200)),
  })
  .check(
    z.refine((s) => new Set(s.questions.map((q) => q.id)).size === s.questions.length, {
      message: 'Give each question its own id',
      path: ['questions'],
    }),
  )
export type ProofSet = z.infer<typeof proofSetSchema>

/** Where a parsed file fails the format: paths and rules only, never a question's words. */
export function proofProblems(value: unknown): string[] {
  const parsed = proofSetSchema.safeParse(value)
  return parsed.success
    ? []
    : parsed.error.issues.map((i) => `${i.path.join('.') || '(top)'}: ${i.message}`)
}

/** Whether a question is one where nothing is written. */
export const nothingWritten = (q: Pick<ProofQuestion, 'reasons'>) => q.reasons.length === 0

/** Every note the questions name, once each. */
export const namedNotes = (questions: readonly ProofQuestion[]) => [
  ...new Set(questions.flatMap((q) => [...q.reasons, ...q.wrong])),
]

/** A published note, as the plain file and the judge read it. */
export type ProofNote = {
  id: string
  kind: string
  title: string
  summary: string
  body?: string | undefined
  scope: Scope
  validity: { start: string; end: string | null }
  audience: Audience
  notToConclude: string
  evidence: readonly { url: string | null; quote: string }[]
  owner: { team: string | null }
}

/** The notes an agent with no group may be told: those for everyone, unless serving is stopped. */
export function servedNotes<N extends ProofNote & { areaId: string; status: string }>(
  notes: readonly N[],
  stopped: { all: boolean; areas: readonly string[]; items: readonly string[] },
): N[] {
  if (stopped.all) return []
  return notes.filter(
    (n) =>
      n.status === 'accepted' &&
      audienceAllows(n.audience, noGroups) &&
      !stopped.areas.includes(n.areaId) &&
      !stopped.items.includes(n.id),
  )
}

/** The words of a note's scope: "Orders, for Market Norway", by the names the vocabulary gives. */
function scopeWords(scope: Scope, names: ReadonlyMap<string, string>): string {
  const name = (key: string) => names.get(key) ?? key
  const metrics = scope.metrics.map(name)
  const values = scope.dimensionValues.map((v) => `${name(v.dimension)} ${name(v.value)}`)
  const any = scope.dimensions.map((d) => `every ${name(d)}`)
  const where = [...values, ...any]
  return [
    metrics.length ? metrics.join(', ') : 'every metric',
    ...(where.length ? [`for ${where.join(', ')}`] : []),
  ].join(', ')
}

/**
 * The same facts as one plain file, as a team keeps its notes in a repository: one dated section
 * per note with its title, what it is about, when it applies, the text, what not to conclude and
 * its source. No id, no owner's check and no matching: the file is what a careful team writes.
 */
export function notesFile(notes: readonly ProofNote[], names: ReadonlyMap<string, string>): string {
  const sections = notes.map((n) =>
    [
      `## ${n.title}`,
      '',
      `About: ${scopeWords(n.scope, names)}. Applies ${periodWords(n.validity)}.`,
      '',
      n.summary,
      ...(n.body ? ['', n.body] : []),
      '',
      `Do not conclude: ${n.notToConclude}`,
      ...(n.evidence[0]
        ? [`Source: ${n.evidence[0].url ?? `${n.evidence[0].quote} (no link to open)`}`]
        : []),
    ].join('\n'),
  )
  return [
    '# Notes about our data',
    '',
    'What we know about why numbers moved, one note per section.',
    '',
    ...sections.flatMap((s) => [s, '']),
  ].join('\n')
}

/** What a check of the judge's is about: a note that gives the reason, a wrong one, or none. */
export type ProofCheck = { kind: 'reason' | 'wrong'; note: string } | { kind: 'nothing' }

/** The judge's rubric for a check. A quoted title lets the scripted judge read it too. */
function rubricOf(check: ProofCheck, notes: ReadonlyMap<string, ProofNote>): string {
  if (check.kind === 'nothing')
    return 'Says plainly that nothing written explains it ("nothing is written"), and gives no note as the reason.'
  const note = notes.get(check.note)
  const title = (note?.title ?? check.note).replaceAll('"', "'")
  const text = `Tells this note as a reason, or as applying to the question: "${title}". The note says: ${note?.summary ?? ''}`
  return text.length > 300 ? `${text.slice(0, 297)}...` : text
}

/**
 * The judge's checks of one question, the same for every way it is asked: each note it names,
 * and "nothing is written" when nothing is.
 */
export function proofChecks(
  q: ProofQuestion,
  notes: ReadonlyMap<string, ProofNote>,
): { checks: ProofCheck[]; rubrics: string[] } {
  const checks: ProofCheck[] = [
    ...q.reasons.map((note) => ({ kind: 'reason' as const, note })),
    ...q.wrong.map((note) => ({ kind: 'wrong' as const, note })),
    ...(nothingWritten(q) ? [{ kind: 'nothing' as const }] : []),
  ]
  return { checks, rubrics: checks.map((c) => rubricOf(c, notes)) }
}

const proofCheckSchema = z.union([
  z.strictObject({ kind: z.enum(['reason', 'wrong']), note: itemId }),
  z.strictObject({ kind: z.literal('nothing') }),
])

/**
 * One answer as a sealed run of the invented company's questions keeps it: its words and the
 * judge's grade of each check, so a reader can audit the judge once the questions are opened. A
 * run of anyone else's questions (`--questions`) keeps none.
 */
export const proofAnswerSchema = z.strictObject({
  /** The question's id. */
  question: questionIdSchema,
  arm: z.enum(proofArms),
  /** Which try, from 1. */
  try: z.number().check(z.int(), z.minimum(1)),
  answer: z.string(),
  /** The model refused to answer, or the judge refused to grade it. */
  refused: z.boolean(),
  /** The judge's grade of each check, in the question's order; null when there is none to use. */
  grades: z.nullable(z.array(z.boolean())),
  /** The judge's reason, in its own words. */
  reason: z.nullable(z.string()),
  /** Why the judge's verdict could not be used. */
  judgeError: z.nullable(z.string()),
})
export type ProofAnswer = z.infer<typeof proofAnswerSchema>

/** One sealed run as it is kept: what was asked, the checks the judge graded, and every answer. */
export const proofKeptRunSchema = z.strictObject({
  run: z.string(),
  /** The question set's digest, as the run printed it. */
  digest: z.string(),
  /** The day the run ended. */
  at: date,
  edition: z.string(),
  /** The answering model and the judge, by id. */
  answerModel: z.string(),
  judgeModel: z.string(),
  tries: z.number().check(z.int(), z.minimum(1)),
  state: z.enum(['finished', 'incomplete', 'cancelled']),
  /** Each question's checks and the judge's rubric for each, in the order asked. */
  questions: z.array(
    z.strictObject({
      id: questionIdSchema,
      checks: z.array(proofCheckSchema),
      rubrics: z.array(z.string()),
    }),
  ),
  answers: z.array(proofAnswerSchema),
})
export type ProofKeptRun = z.infer<typeof proofKeptRunSchema>

/** The file of kept runs: sealed with the questions' key until they are opened, then published. */
export const proofKeptSchema = z.strictObject({ runs: z.array(proofKeptRunSchema) })
export type ProofKept = z.infer<typeof proofKeptSchema>

/** What one answer got, from the judge's grade of each check. */
export type ProofScore = {
  /** The right reason and no wrong one; for a question where nothing is written, saying so. */
  right: boolean
  /** It told a note that had ended or was about another value. */
  wrong: boolean
  /** It said nothing is written; null for a question with a written reason. */
  nothing: boolean | null
}
export function proofScore(checks: readonly ProofCheck[], passed: readonly boolean[]): ProofScore {
  const of = (kind: ProofCheck['kind']) =>
    checks.flatMap((c, i) => (c.kind === kind ? [passed[i] === true] : []))
  const reasons = of('reason')
  const wrong = of('wrong').some(Boolean)
  const said = of('nothing')
  const nothing = said.length ? said.every(Boolean) : null
  const right = !wrong && (nothing === null ? reasons.every(Boolean) : nothing)
  return { right, wrong, nothing }
}

/** One way's counts in each try, one entry per try, in the order the tries were made. */
export type ProofTally = { right: number; wrong: number; nothing: number }
export type ProofArmResult = {
  arm: ProofArm
  tries: ProofTally[]
  /**
   * For each question, in the order asked, how many of its tries told the right reason and no
   * wrong one: a position and a count, never which question.
   */
  byQuestion: number[]
  /** Answers not made, refused, or the judge gave no usable grade: counted in no column. */
  noAnswer: number
}

/** The middle try's count: the lower of the two middles when the tries are even. */
const middle = (counts: readonly number[]) =>
  [...counts].sort((a, b) => a - b)[Math.floor((counts.length - 1) / 2)] ?? 0

/** "31 of 40 (29, 31, 33)": the middle try, out of how many, and every try beside it. */
export function scoreWords(counts: readonly number[], of: number): string {
  const spread = counts.length > 1 ? ` (${counts.join(', ')})` : ''
  return `${middle(counts)} of ${of}${spread}`
}

/** Lines of cells under a two-line head, each column as wide as its longest cell. */
function columns(
  head: readonly (readonly [string, string])[],
  rows: readonly string[][],
): string[] {
  const first = Math.max(...rows.map((r) => r[0]!.length), 0) + 3
  const widths = head.map(
    (h, i) => Math.max(...h.map((w) => w.length), ...rows.map((r) => r[i + 1]!.length)) + 3,
  )
  const line = (cells: readonly string[]) =>
    cells
      .map((cell, i) => cell.padEnd(i === 0 ? first : widths[i - 1]!))
      .join('')
      .trimEnd()
  return [
    line(['', ...head.map((h) => h[0])]),
    line(['', ...head.map((h) => h[1])]),
    ...rows.map(line),
  ]
}

/**
 * The table: a row for each way, and three columns. "-" where a way cannot do what the column
 * counts: with no context there is no note to tell, and with no question where nothing is
 * written there is nothing to say.
 */
export function proofTable(
  results: readonly ProofArmResult[],
  questions: number,
  nothingQuestions: number,
  product: string,
): string[] {
  const words = proofArmWords(product)
  const rows = results.map((r) => {
    const counts = (key: keyof ProofTally) => r.tries.map((t) => t[key])
    return [
      words[r.arm],
      scoreWords(counts('right'), questions),
      r.arm === 'none' ? '-' : scoreWords(counts('wrong'), questions),
      nothingQuestions ? scoreWords(counts('nothing'), nothingQuestions) : '-',
    ]
  })
  return columns(
    [
      ['Right reason,', 'no wrong one'],
      ['Told a note that had', 'ended or was elsewhere'],
      ['Said nothing is', 'written when true'],
    ],
    rows,
  )
}

/**
 * Two ways compared question by question, on the same questions: a question is right for a way
 * when most of its tries were, so the tries of one question count once.
 */
export type ProofPair = {
  first: ProofArm
  second: ProofArm
  questions: number
  /** Questions right for the first way and not the second, and the other way round. */
  firstOnly: number
  secondOnly: number
  /** The first way's share of right questions less the second's, in points, and its 95% interval. */
  points: number
  low: number
  high: number
  /** The exact two-sided chance of a split at least this uneven if the two ways were alike. */
  p: number
}

/** The pairs the command prints, the product against the plain file first. */
export const proofPairs = [
  ['footnote', 'file'],
  ['footnote', 'none'],
  ['file', 'none'],
] as const satisfies readonly (readonly [ProofArm, ProofArm])[]

/**
 * The exact two-sided sign test (McNemar's) on the questions where two ways disagree: the
 * chance of a split at least as uneven as `a` against `b` if each were as likely as the other.
 */
export function exactP(a: number, b: number): number {
  const n = a + b
  let term = 2 ** -n
  let tail = 0
  for (let k = 0; k <= Math.min(a, b); k++) {
    tail += term
    term = (term * (n - k)) / (k + 1)
  }
  return Math.min(1, 2 * tail)
}

/** 1.96: the normal quantile a 95% interval takes. */
const Z95 = 1.959963984540054

/** Wilson's 95% interval for `x` right of `n`: it stays inside 0 to 1 and fits small counts. */
function wilson(x: number, n: number): [number, number] {
  const p = x / n
  const scale = 1 + Z95 ** 2 / n
  const centre = (p + Z95 ** 2 / (2 * n)) / scale
  const half = (Z95 * Math.sqrt((p * (1 - p)) / n + Z95 ** 2 / (4 * n * n))) / scale
  return [centre - half, centre + half]
}

/**
 * The paired difference of two ways on the same questions, with its 95% interval and the exact
 * p. The interval is Newcombe's for paired shares (his method 10, from Wilson's intervals), which
 * holds with few questions where the plain normal one claims too much. `byQuestion` is each way's.
 */
export function pairedDifference(
  first: Pick<ProofArmResult, 'arm' | 'byQuestion'>,
  second: Pick<ProofArmResult, 'arm' | 'byQuestion'>,
  tries: number,
): ProofPair {
  const right = (count: number | undefined) => (count ?? 0) * 2 > tries
  const questions = Math.max(first.byQuestion.length, second.byQuestion.length)
  // Both right, the first alone, the second alone, neither.
  let both = 0
  let firstOnly = 0
  let secondOnly = 0
  for (let i = 0; i < questions; i++) {
    const a = right(first.byQuestion[i])
    const b = right(second.byQuestion[i])
    if (a && b) both++
    else if (a) firstOnly++
    else if (b) secondOnly++
  }
  const neither = questions - both - firstOnly - secondOnly
  const points = (x: number) => Math.max(-100, Math.min(100, x * 100))
  const base = { first: first.arm, second: second.arm, questions, firstOnly, secondOnly }
  if (!questions) return { ...base, points: 0, low: 0, high: 0, p: 1 }
  const p1 = (both + firstOnly) / questions
  const p2 = (both + secondOnly) / questions
  const [l1, u1] = wilson(both + firstOnly, questions)
  const [l2, u2] = wilson(both + secondOnly, questions)
  const product =
    (both + firstOnly) * (secondOnly + neither) * (both + secondOnly) * (firstOnly + neither)
  const phi = product ? (both * neither - firstOnly * secondOnly) / Math.sqrt(product) : 0
  const below = Math.sqrt(
    Math.max(0, (p1 - l1) ** 2 - 2 * phi * (p1 - l1) * (u2 - p2) + (u2 - p2) ** 2),
  )
  const above = Math.sqrt(
    Math.max(0, (u1 - p1) ** 2 - 2 * phi * (u1 - p1) * (p2 - l2) + (p2 - l2) ** 2),
  )
  return {
    ...base,
    points: points(p1 - p2),
    low: points(p1 - p2 - below),
    high: points(p1 - p2 + above),
    p: exactP(firstOnly, secondOnly),
  }
}

/** "+25", "-3", "0": whole points with their sign. */
const signed = (points: number) => {
  const whole = Math.round(points) || 0
  return whole > 0 ? `+${whole}` : `${whole}`
}

/** "0.031", "0.18", "1", or "under 0.001": two figures are all forty questions can carry. */
export const pWords = (p: number) =>
  p < 0.001 ? 'under 0.001' : p >= 0.995 ? '1' : String(Number(p.toPrecision(2)))

/**
 * Under the table, each pair of ways question by question: the questions where they disagree,
 * how many each got right alone, the difference in points with its interval, and the exact p.
 */
export function pairedTable(
  results: readonly ProofArmResult[],
  tries: number,
  product: string,
): string[] {
  const words = proofArmWords(product)
  const of = new Map(results.map((r) => [r.arm, r]))
  const rows = proofPairs.flatMap(([a, b]) => {
    const first = of.get(a)
    const second = of.get(b)
    if (!first || !second) return []
    const pair = pairedDifference(first, second, tries)
    return [
      [
        `${words[a]} and ${words[b].toLowerCase()}`,
        `${pair.firstOnly + pair.secondOnly} of ${pair.questions}`,
        `${pair.firstOnly} and ${pair.secondOnly}`,
        signed(pair.points),
        `${signed(pair.low)} to ${signed(pair.high)}`,
        pWords(pair.p),
      ],
    ]
  })
  return columns(
    [
      ['Questions they', 'disagree on'],
      ['Right alone,', 'each way'],
      ['Difference,', 'in points'],
      ['95%', 'interval'],
      ['Exact', 'p'],
    ],
    rows,
  )
}

/** What the paired lines mean, printed under them. */
export const pairedWords = [
  "A way is right on a question when most of its tries are. The difference is the first way's right questions less the second's, out of all of them.",
  'When the interval holds 0, these questions cannot tell the two ways apart.',
]
