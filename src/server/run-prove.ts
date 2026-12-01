import { constants, existsSync } from 'node:fs'
import { access, readdir, readFile, stat, writeFile } from 'node:fs/promises'
import { dirname } from 'node:path'
import { createInterface } from 'node:readline/promises'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import { parse, stringify } from 'yaml'
import {
  agreementWords,
  batchFileName,
  batchTable,
  batchWords,
  handCheckMarks,
  handCheckPicks,
  handCheckSheet,
  judgeAgreement,
  ownerAgreement,
  pairedTable,
  pairedWords,
  proofComparisons,
  PROOF_TRIES,
  proofBatchProblems,
  proofBatchSchema,
  proofKeptSchema,
  proofProblems,
  proofSetSchema,
  proofTable,
  ruleWords,
  verdictWords,
  type ProofBatch,
  type ProofBatchSpan,
  type ProofKept,
  type ProofKeptRun,
  type ProofQuestion,
} from '../domain/proof.ts'
import { isCalendarDate } from '../domain/validity.ts'
import { productName } from './brand.ts'
import { systemClock } from './clock.ts'
import { ConfigError, loadConfig, modelName } from './config/env.ts'
import { createDatabase, type Database } from './db/database.ts'
import {
  checkedModelsFor,
  modelsFor,
  planProof,
  planSecondJudge,
  proofDigest,
  readEvalSettings,
  runProof,
  secondJudgeRun,
  TestRunRefused,
  type EvalDeps,
  type ProofOptions,
  type ProofPlan,
  type ProofRun,
} from './modules/evals/index.ts'
import {
  checkModelSettings,
  createModelChecks,
  createModelPort,
  formatUsd,
  ModelConfigError,
  readModelSettings,
  startCreditsCheck,
} from './modules/models/index.ts'
import { createLogger } from './observability/logger.ts'

/*
  `npm run footnote -- prove`: the proof. The same questions about a period and a value asked
  three ways through one agent (no context, the same facts as one plain file, Footnote), each try
  of each question, then a plain line for each pair of ways (how many questions each alone got
  right, and whether that is a clear difference or too close to call, by the exact test), a table
  of what each way got right, the model, whose items and questions they were, and what it spent.
  The interval, the exact p and Cohen's kappa are printed only with --detail. It runs on the live
  edition of the database in DATABASE_URL: the invented company's, or a team's own.

  The questions come from a file (--questions, the format of docs/templates/prove-questions.yaml),
  or a folder of dated batches. Without one it asks the invented company's questions, which are
  open: one file for each dated batch in db/seed/prove-questions/, named by the day it was
  written, and never edited once a run may have asked it. A run of batches also prints each
  batch's count on its own, so a batch written after a change to Footnote shows apart from the
  ones its makers could read.

  It uses the scripted mock model unless --real, which needs --cap at or above the estimate and a
  yes typed before any model is called. The cap holds for the whole run: no answer starts once it
  could be passed. Nothing of a question is kept in the database: the run records its model calls,
  its cost and its counts (src/server/modules/evals/proof.ts). With --keep <file> it writes every
  question, answer and judge's grade to that file, in plain YAML, so anyone can read why the judge
  passed or failed an answer. `second-judge` and `hand-check` then check the judge on that file:
  against a judge of another vendor, and against a person's own grades.
*/

const MAX_CAP_MICROS = 10_000 * 1_000_000

export const proveUsage = [
  'Usage: npm run footnote -- prove [--questions <file or folder>] [--tries <n>] [--real --cap <dollars>] [--keep <file>] [--detail]',
  '       npm run footnote -- prove second-judge --answers <file> [--judge <provider>:<model>] [--real --cap <dollars>] [--run <id>] [--detail]',
  '       npm run footnote -- prove hand-check --answers <file> (--out <file> | --marks <file>) [--run <id>] [--detail]',
  '       npm run footnote -- prove page --answers <file> --out <file> [--run <id>]',
].join('\n')

/** The invented company's questions: one file for each dated batch. */
export const batchFolder = fileURLToPath(new URL('../../db/seed/prove-questions/', import.meta.url))

/** Where the questions come from, and how they are planned and asked. */
export type ProofSource = {
  /** Whose questions, in words. */
  questions: string
  /** The dated batches they came in, in the order asked; null for a plain file. */
  batches: ProofBatchSpan[] | null
  /** Whether they are the invented company's, whose result the rule for an unclear one decides. */
  invented: boolean
  plan(database: Database, deps: EvalDeps, tries: number): Promise<ProofPlan & { digest: string }>
  run(
    database: Database,
    deps: EvalDeps,
    options: Omit<ProofOptions, 'questions' | 'batches'>,
  ): Promise<ProofRun>
}

/** Questions asked as they are, from a plain file or, with their spans, from dated batches. */
export function fileSource(
  questions: readonly ProofQuestion[],
  whose: string,
  batches: ProofBatchSpan[] | null = null,
): ProofSource {
  return {
    questions: whose,
    batches,
    invented: false,
    plan: async (database, deps, tries) => ({
      ...(await planProof(database, deps, questions, tries)),
      digest: await proofDigest(questions),
    }),
    run: (database, deps, options) =>
      runProof(database, deps, { ...options, questions, ...(batches ? { batches } : {}) }),
  }
}

/** Each batch's place in a run: its name, how many questions and their digest. */
export const batchSpans = (batches: readonly ProofBatch[]): Promise<ProofBatchSpan[]> =>
  Promise.all(
    batches.map(async (b) => ({
      name: b.name,
      questions: b.questions.length,
      digest: await proofDigest(b.questions),
    })),
  )

/** A file's YAML or JSON, or why it could not be read. */
async function readYaml(file: string): Promise<{ value: unknown } | { problem: string }> {
  let text: string
  try {
    text = await readFile(file, 'utf8')
  } catch (error) {
    return { problem: `Cannot read ${file}: ${(error as NodeJS.ErrnoException).code ?? 'error'}` }
  }
  try {
    return { value: parse(text, { maxAliasCount: 0 }) as unknown }
  } catch {
    return { problem: `${file} is neither YAML nor JSON` }
  }
}

/** A file's questions, or where it fails the format. */
export async function readProofFile(
  file: string,
): Promise<{ questions: ProofQuestion[] } | { problems: string[] }> {
  const read = await readYaml(file)
  if ('problem' in read) return { problems: [read.problem] }
  const problems = proofProblems(read.value)
  return problems.length ? { problems } : { questions: proofSetSchema.parse(read.value).questions }
}

/**
 * A folder's dated batches, oldest first, or where they fail: every file in it is a batch named
 * by the day it was written (YYYY-MM-DD.yaml), and no two questions share an id.
 */
export async function readProofBatches(
  folder: string,
): Promise<{ batches: ProofBatch[] } | { problems: string[] }> {
  let names: string[]
  try {
    names = (await readdir(folder)).sort()
  } catch (error) {
    return {
      problems: [`Cannot read ${folder}: ${(error as NodeJS.ErrnoException).code ?? 'error'}`],
    }
  }
  const problems: string[] = []
  const batches: ProofBatch[] = []
  for (const name of names) {
    const day = batchFileName.exec(name)?.[1]
    if (!day || !isCalendarDate(day)) {
      problems.push(`${name}: name a batch by the day it was written, as YYYY-MM-DD.yaml`)
      continue
    }
    const read = await readYaml(`${folder.replace(/\/$/, '')}/${name}`)
    if ('problem' in read) {
      problems.push(read.problem)
      continue
    }
    const unfit = proofBatchProblems(read.value)
    if (unfit.length) {
      problems.push(...unfit.map((p) => `${name}: ${p}`))
      continue
    }
    const batch = proofBatchSchema.parse(read.value)
    batches.push({ name: day, writtenBy: batch.written_by, questions: batch.questions })
  }
  if (!names.length) problems.push(`${folder} holds no batch`)
  if (problems.length) return { problems }
  const ids = batches.flatMap((b) => b.questions.map((q) => q.id))
  const again = [...new Set(ids.filter((id, i) => ids.indexOf(id) !== i))]
  if (again.length)
    return {
      problems: [`An earlier batch has the id of these questions already: ${again.join(', ')}`],
    }
  return { batches }
}

export type ProveIo = {
  stdout(line: string): void
  stderr(line: string): void
  /** Asks a question and gives back what was typed; empty at the end of the input. */
  ask(question: string): Promise<string>
}

const plural = (n: number, word: string, many = `${word}s`) =>
  `${n.toLocaleString('en-GB')} ${n === 1 ? word : many}`
const dollars = (micros: number) => `USD ${formatUsd(micros).slice(1)}`

/** Why a real run may not start with this cap: none was given, or it is below the estimate. */
export function capRefusal(estimateMicros: number, cap: number | null): string | null {
  if (cap !== null && cap >= estimateMicros) return null
  return `Estimated cost: ${dollars(estimateMicros)}. Run again with --cap ${(estimateMicros / 1_000_000).toFixed(2)} or more.`
}

/** Only a yes goes on: "y" or "yes", in any case. Anything else, or nothing, stops it. */
export const saidYes = (answer: string) => /^y(es)?$/i.test(answer.trim())

/** The note at the top of a file of kept answers. */
const keptNote = `# Every question, answer and judge's grade of footnote prove runs, one entry for each run
# (--keep). docs/prove.md says how to read them.
`

/** The runs a file of kept answers holds: none when there is no file yet; or what is wrong with it. */
export async function readKeptAnswers(file: string): Promise<ProofKept | { problem: string }> {
  if (!existsSync(file)) return { runs: [] }
  const read = await readYaml(file)
  if ('problem' in read) return read
  const parsed = proofKeptSchema.safeParse(read.value)
  return parsed.success
    ? parsed.data
    : {
        problem: `${file} is not a file of kept answers: ${parsed.error.issues.map((i) => `${i.path.join('.') || '(top)'}: ${i.message}`).join('; ')}`,
      }
}

/** Writes the kept runs, in place of what the file held. */
export async function writeKeptAnswers(file: string, kept: ProofKept): Promise<void> {
  await writeFile(file, keptNote + stringify(kept, { lineWidth: 0 }))
}

/** The runs already kept in a file a run will add to, or why it cannot: it does not fit, or its folder cannot be written. */
async function keptBefore(file: string): Promise<ProofKept | { problem: string }> {
  const kept = await readKeptAnswers(file)
  if ('problem' in kept) return kept
  try {
    await access(dirname(file), constants.W_OK)
    return kept
  } catch {
    return { problem: `Cannot write ${file}: its folder is missing or not writable.` }
  }
}

/**
 * The flow of the proof: the plan, the estimate and the cap, a yes before a real run, the run,
 * the table and, for dated batches, each batch on its own. 0: it finished; 2: it stopped before
 * every answer was made; 1: otherwise.
 */
export async function prove(
  io: ProveIo,
  flags: {
    tries: number
    real: boolean
    cap: number | null
    keep?: string | undefined
    detail?: boolean
  },
  source: ProofSource,
  env: Record<string, string | undefined>,
): Promise<number> {
  const keep = flags.keep ?? null
  // Checked before anything is asked, so a run is never made only to find its answers cannot be kept.
  const before = keep ? await keptBefore(keep) : null
  if (before && 'problem' in before) {
    io.stderr(before.problem)
    return 1
  }
  let config
  try {
    config = loadConfig({ ...env, MODELS: flags.real ? 'live' : 'mock' })
  } catch (error) {
    if (!(error instanceof ConfigError)) throw error
    io.stderr(error.message)
    return 1
  }
  const logger = createLogger({ level: 'warn' })
  const database = createDatabase(config.databaseUrl, logger)
  // Ctrl-C stops the run after the answers in flight; it ends incomplete.
  const controller = new AbortController()
  const interrupt = () => controller.abort(new Error('Stopped from the command line'))
  process.once('SIGINT', interrupt)
  try {
    const deps: EvalDeps = {
      port: createModelPort({ mode: config.models, env: config.modelEnv }),
      clock: systemClock(config.fixedToday),
      ...(flags.real ? { checks: createModelChecks({ database }) } : {}),
    }
    // The settings only, before the yes: no model is called yet.
    const settings = await readEvalSettings(database)
    try {
      checkModelSettings(deps.port, await readModelSettings(database))
      modelsFor(deps.port, settings)
    } catch (error) {
      if (!(error instanceof ModelConfigError)) throw error
      io.stderr(error.message)
      return 1
    }
    const plan = await source.plan(database, deps, flags.tries)
    if (!plan.edition) {
      io.stderr('There is no live edition yet: publish context first.')
      return 1
    }
    const items = plan.demo ? 'the invented company' : "this workspace's published context"
    io.stdout(
      `${plural(plan.questions, 'question')} about a period and a dimension value, asked three ways, ${plural(plan.tries, 'try', 'tries')} each: ${plural(plan.answers, 'answer')}.`,
    )
    io.stdout(
      `Items: ${items}, edition ${plan.edition}, ${plural(plan.notes, 'note')} agents are told; as one plain file, about ${plural(plan.fileTokens, 'token')}.`,
    )
    const batches = source.batches
    io.stdout(
      batches
        ? `Questions: ${source.questions} (digest ${plan.digest}), in ${plural(batches.length, 'dated batch', 'dated batches')}: ${batches.map((b) => `${b.name}, ${plural(b.questions, 'question')} (digest ${b.digest})`).join('; ')}.`
        : `Questions: ${source.questions} (digest ${plan.digest}).`,
    )
    io.stdout(
      keep
        ? `Answers: each question, answer and judge's grade is kept in ${keep}.`
        : 'Answers: none are kept. The run keeps its counts only (--keep <file> keeps every answer).',
    )
    if (plan.unserved.length) {
      io.stderr(
        `These notes are not published for every agent in this edition, so the questions do not fit these items: ${plan.unserved.join(', ')}.`,
      )
      return 1
    }
    io.stdout(`Model: ${plan.model}, judged by ${plan.judge}.`)
    if (!flags.real) {
      io.stdout(
        'Scripted model: no AI model is called and nothing is spent. The table shows that the command works, not how an agent answers. Run with --real --cap <dollars> to ask a real agent.',
      )
    } else {
      const refusal = capRefusal(plan.costMicros, flags.cap)
      if (refusal || flags.cap === null) {
        io.stderr(refusal ?? '')
        return 1
      }
      io.stdout(
        `Estimated cost: ${dollars(plan.costMicros)}. Cap: ${dollars(flags.cap)}. It sends the questions and the published notes to ${plan.recipients}.`,
      )
      if (!saidYes(await io.ask('Go on? '))) {
        io.stdout('Nothing was asked.')
        return 1
      }
    }
    let credits = null
    if (flags.real) {
      // Now the models are checked: three tiny calls each (models:check), refused before any
      // question is sent when the answering model cannot call tools.
      try {
        const models = await checkedModelsFor(deps, settings)
        credits = await startCreditsCheck(deps.port, database, [
          models.answer.provider,
          models.judge.provider,
        ])
      } catch (error) {
        if (!(error instanceof ModelConfigError || error instanceof TestRunRefused)) throw error
        io.stderr(error.message)
        return 1
      }
    }
    const run = await source.run(database, deps, {
      tries: flags.tries,
      about: `Items: ${items}. Questions: ${source.questions}.`,
      person: null,
      ceilingMicros: flags.real ? flags.cap : null,
      signal: controller.signal,
      logger,
      keep: keep !== null,
    })
    // The plain verdict of each pair of ways first; the interval and p only with --detail.
    const pairs = proofComparisons(run.results, plan.tries)
    io.stdout('')
    for (const pair of pairs) io.stdout(verdictWords(pair, productName))
    io.stdout('')
    for (const line of proofTable(run.results, plan.questions, plan.nothing, productName))
      io.stdout(line)
    if (batches) {
      io.stdout('')
      for (const line of batchTable(run.results, batches, plan.tries, productName)) io.stdout(line)
      io.stdout(batchWords)
    }
    if (flags.detail) {
      io.stdout('')
      for (const line of pairedTable(run.results, plan.tries, productName)) io.stdout(line)
      for (const line of pairedWords) io.stdout(line)
    }
    io.stdout('')
    // The rule set before the run reads the first comparison: the product against the plain file.
    const first = pairs[0]
    if (first?.first === 'footnote' && first.second === 'file') {
      for (const line of ruleWords(
        first,
        source.invented && flags.real && !run.stopped ? (batches?.length ?? 1) : null,
        productName,
      ))
        io.stdout(line)
      io.stdout('')
    }
    const noAnswer = run.results.reduce((n, r) => n + r.noAnswer, 0)
    if (noAnswer)
      io.stdout(
        `${plural(noAnswer, 'answer')} counted in no column: refused, or the judge gave no grade it could use (${run.judging.errors}).`,
      )
    if (run.stopped) io.stdout(`It stopped early: ${run.stopped}`)
    if (keep && before) {
      if (run.kept?.answers.length) {
        const kept = source.invented ? { ...run.kept, invented: true as const } : run.kept
        await writeKeptAnswers(keep, { runs: [...before.runs, kept] })
        io.stdout(`Kept ${plural(run.keptAnswers, 'answer')} and the judge's grades in ${keep}.`)
      } else io.stdout('No answer was made, so none was kept.')
    }
    io.stdout(
      `Model: ${plan.model}, judged by ${plan.judge}. Items: ${items}. Questions: ${source.questions}. Spent: ${dollars(run.costMicros)}${flags.real && flags.cap !== null ? ` of a ${dollars(flags.cap)} cap` : ''}.`,
    )
    for (const line of (await credits?.finish([run.runId])) ?? []) io.stdout(line)
    if (run.state === 'incomplete' || run.state === 'cancelled') return 2
    return 0
  } finally {
    process.off('SIGINT', interrupt)
    await database.close()
  }
}

/** The command's flags, or a usage problem. */
export function proveFlags(argv: readonly string[]): {
  tries: number
  real: boolean
  cap: number | null
  detail: boolean
  questions?: string
  keep?: string
} | null {
  let values
  try {
    values = parseArgs({
      args: [...argv],
      options: {
        questions: { type: 'string' },
        tries: { type: 'string' },
        real: { type: 'boolean', default: false },
        cap: { type: 'string' },
        keep: { type: 'string' },
        detail: { type: 'boolean', default: false },
      },
      strict: true,
    }).values
  } catch {
    return null
  }
  const tries = values.tries === undefined ? PROOF_TRIES : Number(values.tries)
  const cap = capOf(values.cap)
  if (!Number.isInteger(tries) || tries < 1 || tries > 10) return null
  if (cap === undefined || values.keep === '') return null
  return {
    tries,
    real: values.real,
    cap,
    detail: values.detail,
    ...(values.questions !== undefined ? { questions: values.questions } : {}),
    ...(values.keep !== undefined ? { keep: values.keep } : {}),
  }
}

/** A cap in micros, null when none is given, or undefined when it is not one the command takes. */
function capOf(text: string | undefined): number | null | undefined {
  if (text === undefined) return null
  const cap = Math.round(Number(text) * 1_000_000)
  return cap >= 0 && cap <= MAX_CAP_MICROS ? cap : undefined
}

/** The flags of `second-judge` and `hand-check`, or a usage problem. */
export function reviewFlags(
  command: 'second-judge' | 'hand-check',
  argv: readonly string[],
): {
  answers: string
  run?: string
  judge?: string
  real: boolean
  cap: number | null
  detail: boolean
  out?: string
  marks?: string
} | null {
  let values
  try {
    values = parseArgs({
      args: [...argv],
      options: {
        answers: { type: 'string' },
        run: { type: 'string' },
        judge: { type: 'string' },
        real: { type: 'boolean', default: false },
        cap: { type: 'string' },
        out: { type: 'string' },
        marks: { type: 'string' },
        detail: { type: 'boolean', default: false },
      },
      strict: true,
    }).values
  } catch {
    return null
  }
  const cap = capOf(values.cap)
  if (!values.answers || cap === undefined) return null
  const judging = values.judge !== undefined || values.real || cap !== null
  if (
    command === 'second-judge'
      ? values.out || values.marks
      : judging || !values.out === !values.marks
  )
    return null
  const { answers, run, judge, out, marks } = values
  return {
    answers,
    real: values.real,
    cap,
    detail: values.detail,
    ...(run !== undefined ? { run } : {}),
    ...(judge !== undefined ? { judge } : {}),
    ...(out !== undefined ? { out } : {}),
    ...(marks !== undefined ? { marks } : {}),
  }
}

/** The kept runs of a file and the one a command works on: the one named, or the last. */
async function keptRun(
  io: ProveIo,
  file: string,
  id: string | undefined,
): Promise<{ kept: ProofKept; run: ProofKeptRun } | null> {
  if (!existsSync(file)) {
    io.stderr(`No answers are kept in ${file}. Run the proof with --keep ${file} first.`)
    return null
  }
  const kept = await readKeptAnswers(file)
  if ('problem' in kept) {
    io.stderr(kept.problem)
    return null
  }
  const run = id === undefined ? kept.runs.at(-1) : kept.runs.find((r) => r.run === id)
  if (!run) {
    io.stderr(`No kept proof run ${id ?? ''} is in ${file}.`)
    return null
  }
  return { kept, run }
}

/**
 * `prove second-judge`: the kept answers of a run graded again by a judge of another vendor, its
 * grades written beside the first judge's, and how often the two agree.
 */
export async function secondJudge(
  io: ProveIo,
  flags: {
    answers: string
    run?: string
    judge?: string
    real: boolean
    cap: number | null
    detail?: boolean
  },
  env: Record<string, string | undefined>,
): Promise<number> {
  const found = await keptRun(io, flags.answers, flags.run)
  if (!found) return 1
  const { kept, run } = found
  if (!flags.real && !run.answerModel.startsWith('mock/')) {
    io.stderr(
      'The kept answers came from a real model, so the second judge must be real too: run with --real --judge <provider>:<model>.',
    )
    return 1
  }
  let ref = null
  if (flags.judge !== undefined) {
    const parsed = modelName.safeParse(flags.judge)
    if (!parsed.success) {
      io.stderr('Name the second judge as --judge <provider>:<model>, such as openai:gpt-5.5.')
      return 2
    }
    ref = parsed.data
  }
  let config
  try {
    config = loadConfig({ ...env, MODELS: flags.real ? 'live' : 'mock' })
  } catch (error) {
    if (!(error instanceof ConfigError)) throw error
    io.stderr(error.message)
    return 1
  }
  const logger = createLogger({ level: 'warn' })
  const database = createDatabase(config.databaseUrl, logger)
  const controller = new AbortController()
  const interrupt = () => controller.abort(new Error('Stopped from the command line'))
  process.once('SIGINT', interrupt)
  try {
    const deps: EvalDeps = {
      port: createModelPort({ mode: config.models, env: config.modelEnv }),
      clock: systemClock(config.fixedToday),
      ...(flags.real ? { checks: createModelChecks({ database }) } : {}),
    }
    let plan
    try {
      plan = await planSecondJudge(database, deps, run, ref)
    } catch (error) {
      if (!(error instanceof ModelConfigError)) throw error
      io.stderr(error.message)
      return 1
    }
    io.stdout(
      `Second judge: ${plan.judge}, on ${plural(plan.answers, 'kept answer')} of proof run ${run.run}, first judged by ${run.judgeModel}.`,
    )
    if (!flags.real)
      io.stdout(
        'Scripted judge: no AI model is called and nothing is spent. Run with --real --cap <dollars> and --judge <provider>:<model> to ask a real judge.',
      )
    else {
      const refusal = capRefusal(plan.costMicros, flags.cap)
      if (refusal || flags.cap === null) {
        io.stderr(refusal ?? '')
        return 1
      }
      io.stdout(
        `Estimated cost: ${dollars(plan.costMicros)}. Cap: ${dollars(flags.cap)}. It sends the kept answers and the judge's checks to ${plan.recipients}.`,
      )
      if (!saidYes(await io.ask('Go on? '))) {
        io.stdout('Nothing was graded.')
        return 1
      }
    }
    let made
    try {
      made = await secondJudgeRun(database, deps, {
        run,
        ref,
        person: null,
        ceilingMicros: flags.real ? flags.cap : null,
        signal: controller.signal,
        logger,
      })
    } catch (error) {
      if (!(error instanceof ModelConfigError || error instanceof TestRunRefused)) throw error
      io.stderr(error.message)
      return 1
    }
    made.grades.forEach((grade, i) => {
      if (grade) run.answers[i]!.second = grade
    })
    run.secondJudge = made.judge
    await writeKeptAnswers(flags.answers, kept)
    io.stdout('')
    for (const line of agreementWords(
      judgeAgreement(run),
      'The first judge',
      'the second',
      flags.detail,
    ))
      io.stdout(line)
    if (made.judging.errors)
      io.stdout(`${plural(made.judging.errors, 'answer')} had no grade the second judge could use.`)
    if (made.stopped) io.stdout(`It stopped early: ${made.stopped}`)
    io.stdout(
      `Kept the second judge's grades in ${flags.answers}. Spent: ${dollars(made.costMicros)}. Next: npm run footnote -- prove hand-check --answers ${flags.answers} --out <file>.`,
    )
    return made.state === 'finished' ? 0 : 2
  } finally {
    process.off('SIGINT', interrupt)
    await database.close()
  }
}

/** The note at the top of a hand-check sheet, for the person who fills it in. */
const handCheckNote = `# The proof's hand check. For each answer, read the question and the answer, then write
# yes or no after owner: for each check: does the answer do what the check says? Leave an
# answer wholly blank to skip it. The judges' grades are left out on purpose, so they do not
# lead you. Give it back with npm run footnote -- prove hand-check --marks <this file>.
`

/**
 * `prove hand-check`: writes the answers to grade by hand to a new file, or reads the grades
 * written in it back into the kept answers and says how often each judge agrees with them.
 */
export async function handCheck(
  io: ProveIo,
  flags: { answers: string; run?: string; out?: string; marks?: string; detail?: boolean },
): Promise<number> {
  const found = await keptRun(io, flags.answers, flags.run)
  if (!found) return 1
  const { kept, run } = found
  if (flags.out) {
    const { picks, differ } = handCheckPicks(run)
    const sheet = handCheckSheet(run, picks, productName)
    // A new file only: an old sheet, with grades written in it, is never overwritten.
    try {
      await writeFile(flags.out, handCheckNote + stringify(sheet, { lineWidth: 0 }), { flag: 'wx' })
    } catch (error) {
      const code = (error as NodeJS.ErrnoException).code
      io.stderr(
        code === 'EEXIST'
          ? `${flags.out} already exists. Give a new file, or delete the old sheet first.`
          : `Cannot write ${flags.out}: ${code ?? 'error'}`,
      )
      return 1
    }
    const why = run.secondJudge
      ? `: ${differ} where the two judges differ, and ${picks.length - differ} at random`
      : ': no second judge has graded this run yet, so all are at random'
    io.stdout(`Wrote ${plural(picks.length, 'answer')} to grade by hand to ${flags.out}${why}.`)
    return 0
  }
  const read = await readYaml(flags.marks!)
  if ('problem' in read) {
    io.stderr(`${flags.marks} is not a hand-check sheet: ${read.problem}`)
    return 1
  }
  const marked = handCheckMarks(read.value, run)
  if ('problems' in marked) {
    io.stderr(`${flags.marks} does not fit the hand check:\n  ${marked.problems.join('\n  ')}`)
    return 1
  }
  for (const [i, owner] of marked.marks) run.answers[i]!.owner = owner
  await writeKeptAnswers(flags.answers, kept)
  io.stdout(`Kept your grades of ${plural(marked.marks.size, 'answer')} in ${flags.answers}.`)
  for (const line of agreementWords(
    ownerAgreement(run, 'first'),
    'The first judge',
    'you',
    flags.detail,
  ))
    io.stdout(line)
  if (run.secondJudge)
    for (const line of agreementWords(
      ownerAgreement(run, 'second'),
      'The second judge',
      'you',
      flags.detail,
    ))
      io.stdout(line)
  return 0
}

/** Reads one answer from the terminal, or from the input a script pipes in. */
async function ask(question: string): Promise<string> {
  const rl = createInterface({ input: process.stdin, output: process.stdout })
  try {
    return await new Promise<string>((done) => {
      rl.once('close', () => done(''))
      rl.question(question).then(done, () => done(''))
    })
  } finally {
    rl.close()
  }
}

/**
 * The questions a path holds: a folder of dated batches, or a file. Without one, the invented
 * company's batches.
 */
export async function readQuestions(
  path: string | undefined,
): Promise<{ source: ProofSource } | { problems: string[] }> {
  const folder = path === undefined || (await stat(path).catch(() => null))?.isDirectory()
  if (folder) {
    const read = await readProofBatches(path ?? batchFolder)
    if ('problems' in read) return read
    const questions = read.batches.flatMap((b) => b.questions)
    const source = fileSource(
      questions,
      path ?? "the invented company's",
      await batchSpans(read.batches),
    )
    return { source: { ...source, invented: path === undefined } }
  }
  const read = await readProofFile(path)
  return 'problems' in read ? read : { source: fileSource(read.questions, path) }
}

async function main(): Promise<number> {
  const argv = process.argv.slice(2)
  const io: ProveIo = {
    stdout: (line) => console.log(line),
    stderr: (line) => console.error(line),
    ask,
  }
  const command = argv[0]
  if (command === 'second-judge' || command === 'hand-check') {
    const flags = reviewFlags(command, argv.slice(1))
    if (!flags) {
      console.error(proveUsage)
      return 2
    }
    return command === 'second-judge' ? secondJudge(io, flags, process.env) : handCheck(io, flags)
  }
  const flags = proveFlags(argv)
  if (!flags) {
    console.error(proveUsage)
    return 2
  }
  const read = await readQuestions(flags.questions)
  if ('problems' in read) {
    console.error(
      `${flags.questions ?? batchFolder} does not fit the question format:\n  ${read.problems.join('\n  ')}`,
    )
    return 1
  }
  return prove(io, flags, read.source, process.env)
}

if (process.argv[1] === fileURLToPath(import.meta.url)) process.exitCode = await main()
