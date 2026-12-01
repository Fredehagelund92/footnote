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

const questionsSchema = z.array(proofQuestionSchema).check(
  z.minLength(1),
  z.maxLength(200),
  z.refine((questions) => new Set(questions.map((q) => q.id)).size === questions.length, {
    message: 'Give each question its own id',
  }),
)

/** The file format (YAML or JSON): the questions under `questions`. */
export const proofSetSchema = z.strictObject({ questions: questionsSchema })
export type ProofSet = z.infer<typeof proofSetSchema>

/**
 * A dated batch of the invented company's questions: the format of a question file, and who wrote
 * them, in words. Its file is named by the day it was written, and is never edited once a run may
 * have asked it, so a batch written after a change to Footnote tests that change fairly.
 */
export const proofBatchSchema = z.strictObject({
  written_by: z.string().check(z.minLength(10), z.maxLength(600)),
  questions: questionsSchema,
})

/** A batch's file name: the day it was written, as YYYY-MM-DD.yaml. */
export const batchFileName = /^(\d{4}-\d{2}-\d{2})\.yaml$/

/** A batch as a run asks it: its name (the day it was written), who wrote it and its questions. */
export type ProofBatch = { name: string; writtenBy: string; questions: ProofQuestion[] }

/** A batch's place in a run: its name, how many questions it adds, in order, and their digest. */
export type ProofBatchSpan = { name: string; questions: number; digest: string }

const issueWords = (issues: readonly z.core.$ZodIssue[]) =>
  issues.map((i) => `${i.path.join('.') || '(top)'}: ${i.message}`)

/** Where a parsed file fails the format: paths and rules only, never a question's words. */
export function proofProblems(value: unknown): string[] {
  const parsed = proofSetSchema.safeParse(value)
  return parsed.success ? [] : issueWords(parsed.error.issues)
}

/** Where a parsed batch fails its format, the same way. */
export function proofBatchProblems(value: unknown): string[] {
  const parsed = proofBatchSchema.safeParse(value)
  return parsed.success ? [] : issueWords(parsed.error.issues)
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

/** A second judge's grade of one answer's checks, as the first judge's is kept. */
const proofGradeSchema = z.strictObject({
  grades: z.nullable(z.array(z.boolean())),
  reason: z.nullable(z.string()),
  judgeError: z.nullable(z.string()),
})

/**
 * One answer as a run kept it (`--keep`): its words and the judge's grade of each check, so a
 * reader can audit the judge. The answers of the invented company's funded run are published with
 * its result.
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
  /** The second judge's grade of the same checks (`secondJudge`), once it has graded them. */
  second: z.optional(proofGradeSchema),
  /** The owner's own grade of each check, for an answer picked for the hand check. */
  owner: z.optional(z.array(z.boolean())),
})
export type ProofAnswer = z.infer<typeof proofAnswerSchema>

const batchSpanSchema = z.strictObject({
  name: z.string(),
  questions: z.number().check(z.int(), z.minimum(1)),
  digest: z.string(),
})

/** One run as it is kept: what was asked, the checks the judge graded, and every answer. */
export const proofKeptRunSchema = z.strictObject({
  run: z.string(),
  /** The question set's digest, as the run printed it. */
  digest: z.string(),
  /** The dated batches the questions came in, in the order asked; none for a plain file. */
  batches: z.optional(z.array(batchSpanSchema)),
  /** Set when they were the invented company's batches, whose result the rule decides. */
  invented: z.optional(z.literal(true)),
  /** The day the run ended. */
  at: date,
  edition: z.string(),
  /** The answering model and the judge, by id. */
  answerModel: z.string(),
  judgeModel: z.string(),
  /** The second judge, from another model family, once it has graded the answers. */
  secondJudge: z.optional(z.string()),
  tries: z.number().check(z.int(), z.minimum(1)),
  state: z.enum(['finished', 'incomplete', 'cancelled']),
  /** Each question, its checks and the judge's rubric for each, in the order asked. */
  questions: z.array(
    z.strictObject({
      id: questionIdSchema,
      question: z.string(),
      /** The day it was asked on; runs kept before it was written have none. */
      as_of: z.optional(date),
      checks: z.array(proofCheckSchema),
      rubrics: z.array(z.string()),
    }),
  ),
  answers: z.array(proofAnswerSchema),
})
export type ProofKeptRun = z.infer<typeof proofKeptRunSchema>

/** The file of kept runs, one entry for each run, in plain YAML. */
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

/** Whether a question is right for a way: most of its tries were. */
const rightOnMost = (count: number, tries: number) => count * 2 > tries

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
  const right = (count: number | undefined) => rightOnMost(count ?? 0, tries)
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
 * With --detail, each pair of ways question by question: the questions where they disagree, how
 * many each got right alone, the difference in points with its interval, and the exact p.
 */
export function pairedTable(
  results: readonly ProofArmResult[],
  tries: number,
  product: string,
): string[] {
  const words = proofArmWords(product)
  const rows = proofComparisons(results, tries).map((pair) => [
    `${words[pair.first]} and ${words[pair.second].toLowerCase()}`,
    `${pair.firstOnly + pair.secondOnly} of ${pair.questions}`,
    `${pair.firstOnly} and ${pair.secondOnly}`,
    signed(pair.points),
    `${signed(pair.low)} to ${signed(pair.high)}`,
    pWords(pair.p),
  ])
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

/** Under this exact p a difference is clear; at it or above, too close to call. */
export const CLEAR_P = 0.05

/**
 * What a comparison shows, read by the exact test, which works however few the questions are:
 * ahead or behind when the split of the questions they disagree on is clear, unclear otherwise.
 * About three to one is clear on forty questions: 14 against 4 is, 13 against 5 is not.
 */
export type ProofVerdict = 'ahead' | 'behind' | 'unclear'
export const proofVerdict = (
  pair: Pick<ProofPair, 'firstOnly' | 'secondOnly' | 'p'>,
): ProofVerdict =>
  pair.p >= CLEAR_P ? 'unclear' : pair.firstOnly > pair.secondOnly ? 'ahead' : 'behind'

const capital = (words: string) => words.charAt(0).toUpperCase() + words.slice(1)
const questionWords = (n: number) => `${n} ${n === 1 ? 'question' : 'questions'}`

/**
 * The plain line for a pair of ways, printed first: how many questions each alone got right, and
 * whether that is a clear difference or too close to call. The interval and p stay behind it.
 */
export function verdictWords(
  pair: Pick<ProofPair, 'first' | 'second' | 'firstOnly' | 'secondOnly' | 'p'>,
  product: string,
): string {
  const words = proofArmWords(product)
  const said = proofVerdict(pair) === 'unclear' ? 'too close to call' : 'a clear difference'
  return `${capital(words[pair.first])} alone was right on ${questionWords(pair.firstOnly)}, ${words[pair.second].toLowerCase()} alone on ${pair.secondOnly}: ${said}.`
}

/** Each pair of ways the command compares, the product against the plain file first. */
export function proofComparisons(
  results: readonly Pick<ProofArmResult, 'arm' | 'byQuestion'>[],
  tries: number,
): ProofPair[] {
  const of = new Map(results.map((r) => [r.arm, r]))
  return proofPairs.flatMap(([a, b]) => {
    const first = of.get(a)
    const second = of.get(b)
    return first && second ? [pairedDifference(first, second, tries)] : []
  })
}

/**
 * Which part of the rule for an unclear result applies, in words. The rule was set before the
 * invented company's first funded run (docs/prove.md) and reads the first comparison, the product
 * against the plain file: a clear result is published as it is; one too close to call on the
 * first batch gets a second batch of about 40, written after the run, and a run on both; one too
 * close to call on two batches or more is published as it is. `batches` is how many dated batches
 * of the invented company's the run asked, or null for anyone's own questions, which get no rule,
 * only what more questions could do.
 */
export function ruleWords(
  pair: Pick<ProofPair, 'firstOnly' | 'secondOnly' | 'p'>,
  batches: number | null,
  product: string,
): string[] {
  const between = `between ${product} and the plain file`
  if (proofVerdict(pair) !== 'unclear')
    return [
      `Result: a clear difference ${between}.`,
      ...(batches === null ? [] : ['By the rule set before the run, it is published as it is.']),
    ]
  const lead = `Result: too close to call ${between}.`
  if (batches === null) return [lead, 'More questions could tell the two ways apart.']
  return batches > 1
    ? [
        lead,
        'By the rule set before the run, it is published as too close to call. A batch added later tests a later change, not this result again.',
      ]
    : [
        lead,
        'By the rule set before the run, a second batch of about 40 questions is written after this run, and the proof runs again on both batches together.',
      ]
}

/**
 * The table's results again from a kept run: each answer's score from the first judge's grades,
 * counted by way, try and question as the run counted them.
 */
export function resultsFromKept(run: ProofKeptRun): ProofArmResult[] {
  const checks = checksOf(run)
  const place = new Map(run.questions.map((q, i) => [q.id, i]))
  return proofArms.map((arm) => {
    const result: ProofArmResult = {
      arm,
      tries: Array.from({ length: run.tries }, () => ({ right: 0, wrong: 0, nothing: 0 })),
      byQuestion: run.questions.map(() => 0),
      noAnswer: 0,
    }
    for (const a of run.answers) {
      if (a.arm !== arm) continue
      if (!a.grades) {
        result.noAnswer++
        continue
      }
      const score = proofScore(checks.get(a.question) ?? [], a.grades)
      const tally = result.tries[a.try - 1]
      if (!tally) continue
      if (score.right) {
        tally.right++
        result.byQuestion[place.get(a.question) ?? 0]!++
      }
      if (score.wrong) tally.wrong++
      if (score.nothing) tally.nothing++
    }
    return result
  })
}

/** What the paired lines mean, printed under them with --detail. */
export const pairedWords = [
  "A way is right on a question when most of its tries are. The difference is the first way's right questions less the second's, out of all of them.",
  `A difference is clear when the exact p is under ${CLEAR_P}, and too close to call when it is not.`,
]

/**
 * Each dated batch on its own, under the comparison: how many of its questions each way got right
 * on most of its tries. A batch written after a change to Footnote shows apart from the batches
 * the people who made the change could read.
 */
export function batchTable(
  results: readonly ProofArmResult[],
  batches: readonly Pick<ProofBatchSpan, 'name' | 'questions'>[],
  tries: number,
  product: string,
): string[] {
  const words = proofArmWords(product)
  let end = 0
  const rows = batches.map((batch) => {
    const start = end
    end += batch.questions
    return [
      `Batch ${batch.name}`,
      ...results.map((r) => {
        const right = r.byQuestion.slice(start, end).filter((n) => rightOnMost(n, tries)).length
        return `${right} of ${batch.questions}`
      }),
    ]
  })
  // One line of heads: the ways' names.
  return columns(
    results.map((r) => [words[r.arm], ''] as const),
    rows,
  ).filter((_, i) => i !== 1)
}

/** What the batch lines mean, printed under them. */
export const batchWords =
  "A batch's count is its questions each way got right on most of its tries. A batch is named by the day it was written."

/** How often two graders of the same answers agree. */
export type Agreement = {
  /** Answers both graded. */
  answers: number
  /** Of them, the answers both give the same score: right, or not. */
  sameScore: number
  /** Agreement on the score beyond what chance gives (Cohen's kappa); null when it cannot be told. */
  kappa: number | null
  checks: number
  /** Checks both grade alike. */
  sameChecks: number
}

/** The agreement of two graders, from each answer's checks and the two grades of them. */
export function agreement(
  graded: readonly {
    checks: readonly ProofCheck[]
    a: readonly boolean[]
    b: readonly boolean[]
  }[],
): Agreement {
  let sameScore = 0
  let rightA = 0
  let rightB = 0
  let checks = 0
  let sameChecks = 0
  for (const { checks: of, a, b } of graded) {
    const scoreA = proofScore(of, a).right
    const scoreB = proofScore(of, b).right
    if (scoreA === scoreB) sameScore++
    if (scoreA) rightA++
    if (scoreB) rightB++
    for (let i = 0; i < of.length; i++) {
      checks++
      if (a[i] === b[i]) sameChecks++
    }
  }
  const n = graded.length
  const seen = n ? sameScore / n : 0
  const chance = n ? (rightA / n) * (rightB / n) + (1 - rightA / n) * (1 - rightB / n) : 1
  return {
    answers: n,
    sameScore,
    kappa: n && chance < 1 ? (seen - chance) / (1 - chance) : null,
    checks,
    sameChecks,
  }
}

/** Each kept question's checks, by its id. */
const checksOf = (run: ProofKeptRun) => new Map(run.questions.map((q) => [q.id, q.checks]))

/** The two judges of a run against each other, on the answers both could grade. */
export function judgeAgreement(run: ProofKeptRun): Agreement {
  const checks = checksOf(run)
  return agreement(
    run.answers.flatMap((a) =>
      a.grades && a.second?.grades
        ? [{ checks: checks.get(a.question) ?? [], a: a.grades, b: a.second.grades }]
        : [],
    ),
  )
}

/** A judge against the owner's own grades, on the answers the owner graded by hand. */
export function ownerAgreement(run: ProofKeptRun, judge: 'first' | 'second'): Agreement {
  const checks = checksOf(run)
  return agreement(
    run.answers.flatMap((a) => {
      const grades = judge === 'first' ? a.grades : a.second?.grades
      return a.owner && grades
        ? [{ checks: checks.get(a.question) ?? [], a: grades, b: a.owner }]
        : []
    }),
  )
}

/** A number from 0 to 1 for each call, the same series for the same seed (mulberry32). */
function seeded(seed: string): () => number {
  let state = 2166136261
  for (const char of seed) state = Math.imul(state ^ char.charCodeAt(0), 16777619)
  return () => {
    state = (state + 0x6d2b79f5) | 0
    let t = Math.imul(state ^ (state >>> 15), 1 | state)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** How many answers the hand check adds at random, besides those the judges disagree on. */
export const HAND_CHECK_RANDOM = 10

/**
 * The answers the owner grades by hand, by their place in the run: every answer the two judges
 * grade differently (or only one could grade), then `random` more of the others a judge graded,
 * drawn the same way for the same run, so a second look picks the same ones.
 */
export function handCheckPicks(
  run: ProofKeptRun,
  random = HAND_CHECK_RANDOM,
): { picks: number[]; differ: number } {
  const disagree: number[] = []
  const rest: number[] = []
  run.answers.forEach((a, i) => {
    if (!a.grades && !a.second?.grades) return
    const differ =
      !a.grades ||
      !a.second?.grades ||
      a.grades.length !== a.second.grades.length ||
      a.grades.some((g, k) => g !== a.second!.grades![k])
    if (a.second && differ) disagree.push(i)
    else rest.push(i)
  })
  const next = seeded(run.run)
  for (let i = rest.length - 1; i > 0; i--) {
    const j = Math.floor(next() * (i + 1))
    ;[rest[i], rest[j]] = [rest[j]!, rest[i]!]
  }
  return {
    picks: [...disagree, ...rest.slice(0, random)].sort((a, b) => a - b),
    differ: disagree.length,
  }
}

/** "0.93", or "not known" when there is too little to tell. */
const kappaWords = (kappa: number | null) => (kappa === null ? 'not known' : kappa.toFixed(2))
const percent = (part: number, whole: number) =>
  whole ? ` (${Math.round((part / whole) * 100)}%)` : ''

/** How often two graders agree, by name; with `detail`, also Cohen's kappa. */
export function agreementWords(
  a: Agreement,
  first: string,
  second: string,
  detail = false,
): string[] {
  if (!a.answers) return [`${first} and ${second} graded no answer in common.`]
  return [
    `${first} and ${second} give the same score to ${a.sameScore} of ${a.answers} answers${percent(a.sameScore, a.answers)}, and the same grade to ${a.sameChecks} of ${a.checks} checks${percent(a.sameChecks, a.checks)}.`,
    ...(detail
      ? [`Agreement beyond chance (Cohen's kappa, 1 is full, 0 is chance): ${kappaWords(a.kappa)}.`]
      : []),
  ]
}

/** The owner's grade of a check in the hand check: yes or no, or left blank. */
const ownerMark = z.nullable(z.union([z.boolean(), z.enum(['yes', 'no'])]))

/**
 * The hand check's sheet, as the owner gives it back: each picked answer by its place in the run,
 * with the owner's grade of each check. The words around them are read by people, not here.
 */
export const handCheckSchema = z.object({
  run: z.string(),
  answers: z.array(
    z.object({
      n: z.number().check(z.int(), z.minimum(1)),
      checks: z.array(z.object({ owner: z._default(ownerMark, null) })),
    }),
  ),
})

/**
 * The sheet the owner grades: each picked answer with its question and each check's rubric, and
 * a blank to write yes or no in. The judges' grades are left out, so they do not lead the owner.
 */
export function handCheckSheet(run: ProofKeptRun, picks: readonly number[], product: string) {
  const words = proofArmWords(product)
  const rubrics = new Map(run.questions.map((q) => [q.id, q.rubrics]))
  const asked = new Map(run.questions.map((q) => [q.id, q.question]))
  return {
    run: run.run,
    answers: picks.map((i) => {
      const a = run.answers[i]!
      return {
        n: i + 1,
        question: a.question,
        asked: asked.get(a.question) ?? '',
        way: words[a.arm],
        try: a.try,
        answer: a.answer,
        checks: (rubrics.get(a.question) ?? []).map((rubric) => ({ rubric, owner: null })),
      }
    }),
  }
}

/**
 * The owner's grades from a sheet they filled in, by each answer's place in the run, or what is
 * wrong with it. An answer left wholly blank is not graded; one graded in part is a problem.
 */
export function handCheckMarks(
  value: unknown,
  run: ProofKeptRun,
): { marks: Map<number, boolean[]> } | { problems: string[] } {
  const parsed = handCheckSchema.safeParse(value)
  if (!parsed.success)
    return {
      problems: parsed.error.issues.map((i) => `${i.path.join('.') || '(top)'}: ${i.message}`),
    }
  if (parsed.data.run !== run.run) return { problems: ['run: The sheet is for another run'] }
  const checks = checksOf(run)
  const marks = new Map<number, boolean[]>()
  const problems: string[] = []
  for (const [k, sheet] of parsed.data.answers.entries()) {
    const answer = run.answers[sheet.n - 1]
    if (!answer) {
      problems.push(`answers.${k}.n: No answer has this place in the run`)
      continue
    }
    const owner = sheet.checks.map((c) =>
      c.owner === null ? null : c.owner === true || c.owner === 'yes',
    )
    if (owner.every((m) => m === null)) continue
    if (owner.length !== (checks.get(answer.question)?.length ?? 0) || owner.includes(null))
      problems.push(`answers.${k}.checks: Write yes or no for every check of the answer`)
    else marks.set(sheet.n - 1, owner as boolean[])
  }
  return problems.length ? { problems } : { marks }
}
