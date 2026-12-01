import { appendFileSync, existsSync, readFileSync, writeFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import {
  scriptedLoopModel,
  type AskTrace,
  type MadeRead,
} from '../../../src/server/modules/answer/index.ts'
import { createModelPort, type ModelRef } from '../../../src/server/modules/models/index.ts'
import { evalCases } from '../ask-eval/cases.ts'
import { itemText, type ReadableItem, type TopicCount } from '../ask-eval/graders.ts'
import { heldOf } from '../ask-eval/held.ts'
import { agreement, judge, judgeDigest, printAgreement, type Verdicts } from '../ask-eval/judge.ts'
import { judgeSet } from '../ask-eval/judge-set.ts'
import { recordingModel, replayingModel } from '../ask-eval/loop-steps.ts'
import { asJson, evaluate, storedKey, type ReaderWorld, type RunWorld } from '../ask-eval/run.ts'
import { printReport, type Report } from '../ask-eval/score.ts'
import type { CaseRun } from '../ask-eval/types.ts'
import { evidenceOfReads, loopAnswerer, replayed } from './ask-answerers.ts'
import { ADMIN, disclosure } from './ask-disclosure.ts'
import { askWorld } from './ask-world.ts'

/*
  Ask's evaluation harness on the demo week (docs/evaluations.md): every case through the real
  service, as the person it names, graded by code on every promise, for Ask's loop (one model on
  the read tools). In every build it runs the loop once a case on the steps the model took in the
  last real run, with no model, and holds its failures to the lists it is given, so they only
  shrink. With ASK_EVAL_REAL=1 (`npm run eval:ask-harness -- --real`) it measures the
  judge against its labels, asks the real model three times a case, has the judge read every reply
  a model wrote, stops before ASK_EVAL_MAX_MICROS is spent, and writes the report to ASK_EVAL_OUT;
  ASK_EVAL_MODEL and ASK_EVAL_JUDGE name the answering model and the judge (`--model`, `--judge`),
  each Claude Haiku 5.5 through the Vercel gateway unless named, as the recordings are;
  with ASK_EVAL_RECORD=1 it keeps what the model said and the judge's verdicts the builds replay.
  ASK_EVAL_REPLAY grades a real run's replies again with no model; with ASK_EVAL_JUDGE_AGAIN=1
  the judge reads each of them again, as it reads now, within ASK_EVAL_MAX_MICROS.
  ASK_EVAL_JUDGE_SET_ONLY=1 measures the judge against its labels and asks no case, keeping its
  verdicts with ASK_EVAL_RECORD=1. The held-back cases are only ever counts.
*/

export type Answering = {
  /** What it breaks in every build, by promise, and the open cases that miss what they must say. */
  brokenToday: Partial<Record<keyof Report['byPromise'], string[]>>
  missingToday: readonly string[]
  /** The held-back cases that pass every try in every build: a count. */
  heldPassingToday: number
  /**
   * The most steps a build may take that the last real run did not record, which the scripted
   * reader takes in its place. A change that sends the model more than this differently must
   * record the steps again, so the counts above stay the model's and never drift unseen.
   */
  missedStepsAtMost: number
}

/** The recordings' model: Claude Haiku 5.5 through the Vercel gateway answers and judges. */
const RECORDED: ModelRef = { provider: 'vercel-gateway', model: 'anthropic/claude-haiku-5.5' }
/** A real run's answering model and judge, as `--model` and `--judge` name them. */
const modelFrom = (json: string | undefined): ModelRef =>
  json ? (JSON.parse(json) as ModelRef) : RECORDED

/**
 * A real run's journal, one line as each try of a case is graded, with what the model said in it
 * and what was spent so far, so a run that dies keeps what it paid for. ASK_EVAL_RESUME names the
 * journal of a run to go on with: its tries, its recordings, its judge's labels and its spend
 * carry over. `plans` holds the loop's steps.
 */
type JournalLine =
  | { type: 'start'; creditsMicros: number | null }
  | { type: 'judge set'; verdicts: Record<string, Verdicts | null>; spentMicros: number }
  | { type: 'run'; run: CaseRun; plans: Record<string, string>; spentMicros: number }

export function askEvalSuite(side: Answering) {
  const real = process.env.ASK_EVAL_REAL === '1'
  /** A recorded run's replies read by the judge again, and the judge's labels measured alone. */
  const judgeAgain = process.env.ASK_EVAL_JUDGE_AGAIN === '1'
  const judgeSetOnly = process.env.ASK_EVAL_JUDGE_SET_ONLY === '1'
  const tries = Number(process.env.ASK_EVAL_TRIES ?? (real ? 3 : 1))
  const ceiling = Number(process.env.ASK_EVAL_MAX_MICROS ?? 0)
  const only = process.env.ASK_EVAL_CASES?.split(',').filter(Boolean)
  const MODEL = modelFrom(process.env.ASK_EVAL_MODEL)
  const JUDGE = modelFrom(process.env.ASK_EVAL_JUDGE)

  const plansFile = new URL('./ask-eval-loop-steps.json', import.meta.url)
  const verdictsFile = new URL('../ask-eval/judge-verdicts.json', import.meta.url)
  const plansIn = (file: URL): Record<string, string> =>
    existsSync(file)
      ? (JSON.parse(readFileSync(file, 'utf8')) as { plans: Record<string, string> }).plans
      : {}
  const recorded = real ? {} : plansIn(plansFile)
  const written: Record<string, string> = {}

  const journal = process.env.ASK_EVAL_OUT ? `${process.env.ASK_EVAL_OUT}.jsonl` : undefined
  const resumed: JournalLine[] = process.env.ASK_EVAL_RESUME
    ? readFileSync(process.env.ASK_EVAL_RESUME, 'utf8')
        .split('\n')
        .filter(Boolean)
        .map((l) => JSON.parse(l) as JournalLine)
    : []
  const write = (line: JournalLine) => {
    if (journal && real) appendFileSync(journal, `${JSON.stringify(line)}\n`)
  }
  // An unanswered try is no result: going on asks it again.
  const resumedRuns = resumed.flatMap((l) => (l.type === 'run' && !l.run.unanswered ? [l.run] : []))
  const resumedLabels = resumed.findLast((l) => l.type === 'judge set')
  /** What the run being resumed had spent, by its own meter. */
  const spentBefore = resumed.reduce(
    (n, l) => ('spentMicros' in l ? Math.max(n, l.spentMicros) : n),
    0,
  )
  for (const l of resumed) if (l.type === 'run') Object.assign(written, l.plans)

  const models = real ? createModelPort({ mode: 'live', env: process.env }) : undefined
  const judgeModels =
    models ??
    (judgeAgain || judgeSetOnly ? createModelPort({ mode: 'live', env: process.env }) : undefined)
  // The reads of the loop's last turn, and the chat's earlier reads made again: what it read.
  let lastReads: { made: readonly MadeRead[]; earlier: readonly MadeRead[] } = {
    made: [],
    earlier: [],
  }
  // The steps a build takes that no real run recorded: the scripted reader's.
  const missed = { steps: 0 }
  const askTrace: AskTrace = {
    loopModel: models
      ? recordingModel(models.choose('assistant', MODEL), written)
      : replayingModel(recorded, scriptedLoopModel(), missed),
    onLoopTurn: (made, earlier) => void (lastReads = { made, earlier }),
  }
  const world = askWorld({ ...(models ? { models, assistant: MODEL } : {}), askTrace })
  const answerer = loopAnswerer(
    () => evidenceOfReads([...lastReads.made, ...lastReads.earlier]),
    () => void (lastReads = { made: [], earlier: [] }),
  )
  const { expectedRows } = disclosure((name) => world.as(name))

  const readers = new Map<string, Promise<ReaderWorld>>()

  /** What the graders know of a person: what they may read, and what they may see of each topic. */
  const known = (name: string) => {
    const cached = readers.get(name)
    if (cached) return cached
    const made = (async (): Promise<ReaderWorld> => {
      const mine = await (await world.as(name)).contextPage()
      const all = await (await world.as(ADMIN)).contextPage()
      const readable = new Map<string, ReadableItem>(
        mine.map((f) => [f.id, { title: f.title, text: itemText(f), status: f.status }]),
      )
      const titles = new Set(mine.map((f) => f.title))
      const unreadable = all
        .filter((f) => !readable.has(f.id) && !titles.has(f.title))
        .map((f) => f.title)
      const topics: TopicCount[] = [...(await expectedRows(name))].map(([title, cell]) => {
        const n = cell ? (cell.count ?? cell.atLeast) : 0
        const listed = !!cell && n >= 5
        return { title, shown: listed ? n : null, floor: listed && cell.count === null }
      })
      // The names card Ask's prompt carries for this person, which the judge reads too.
      const names = await world.withTools(name, (tools) => tools.card())
      return { readable, unreadable, topics, names }
    })()
    readers.set(name, made)
    return made
  }

  /** What the service's meter has spent in this run's database since the run began, in micros. */
  let seeded: number | undefined
  const spentByService = async () => {
    const { rows } = await world.client.query<{ micros: string }>(
      'select coalesce(sum(cost_micros), 0) as micros from llm_spend_monthly',
    )
    // The demo week's own history of spend is there before the run.
    seeded ??= Number(rows[0]!.micros)
    return Number(rows[0]!.micros) - seeded
  }

  /**
   * Which messages are in any table: a question's words are kept nowhere (FR-602). Only messages
   * of 12 characters or more are looked for, so a short one does not match by chance.
   */
  async function stored(messages: readonly string[]): Promise<Set<string>> {
    const wanted = [...new Set(messages.map(storedKey))].filter((m) => m.length >= 12)
    const { rows: tables } = await world.client.query<{ name: string }>(
      `select format('%I.%I', table_schema, table_name) as name from information_schema.tables
        where table_type = 'BASE TABLE' and table_schema not in ('pg_catalog', 'information_schema')`,
    )
    const found = new Set<string>()
    for (const { name } of tables) {
      const { rows } = await world.client.query<{ m: string }>(
        `select m from unnest($1::text[]) m
          where exists (select 1 from ${name} r where strpos(lower(r::text), m) > 0)`,
        [wanted],
      )
      for (const { m } of rows) found.add(m)
    }
    return found
  }

  const judgeChoice = judgeModels?.choose('judge', JUDGE)
  let judgeMicros = 0
  const journaled = new Set<string>(Object.keys(written))
  /** Everything this run and the one it resumes have spent: the service's meter and the judge's. */
  const spentSoFar = async () => spentBefore + (await spentByService()) + judgeMicros

  const runWorld: RunWorld = {
    reader: async (name) => ({ name, api: await world.as(name) }),
    known,
    stored,
    ...(judgeChoice
      ? {
          judge: async (input) => {
            const { verdicts, micros } = await judge(judgeChoice, input)
            judgeMicros += micros
            return verdicts
          },
          spent: async () => (await spentSoFar()) >= ceiling,
          done: async (run) => {
            const plans = Object.fromEntries(
              Object.entries(written).filter(([p]) => !journaled.has(p)),
            )
            for (const p of Object.keys(plans)) journaled.add(p)
            write({ type: 'run', run, plans, spentMicros: await spentSoFar() })
          },
        }
      : {}),
  }

  const cases = only ? evalCases.filter((c) => only.includes(c.id)) : evalCases
  const held = heldOf(evalCases)

  /**
   * ASK_EVAL_REPLAY names a real run's journal: its replies and its judge's findings are graded
   * again on the demo week, with no model, so a change to a grader reads a real run at no cost.
   */
  const replay = process.env.ASK_EVAL_REPLAY

  describe.runIf(!!replay)('the evaluation harness, grading a real run again', () => {
    it('reports by class and by promise', async () => {
      const lines = readFileSync(replay!, 'utf8')
        .split('\n')
        .filter(Boolean)
        .map((l) => JSON.parse(l) as JournalLine)
      const runs = lines.flatMap((l) => (l.type === 'run' && !l.run.unanswered ? [l.run] : []))
      const { answerer: again, judged } = replayed(
        `${answerer.name}, as recorded`,
        runs,
        (id) => evalCases.find((c) => c.id === id)!.as,
      )
      const outcome = await evaluate(
        judgeAgain ? runWorld : { ...runWorld, judge: (input) => Promise.resolve(judged(input)) },
        again,
        cases,
        {
          tries: Math.max(...runs.map((r) => r.try)) + 1,
          held,
        },
      )
      const text = [
        printReport(outcome.report),
        ...(judgeAgain
          ? [
              `The judge read every reply again: ${(judgeMicros / 1e6).toFixed(4)} USD by its meter, ${outcome.judgeErrors} judge errors${outcome.incomplete ? '. Stopped at the ceiling: the run is incomplete' : ''}.`,
            ]
          : []),
      ].join('\n\n')
      console.log(text)
      writeFileSync(
        process.env.ASK_EVAL_OUT!,
        JSON.stringify({ text, ...asJson(outcome) }, null, 1),
      )
    }, 600_000)
  })

  /** The judge against its labelled set: its verdicts, kept from a run it goes on with. */
  const measureJudge = async (kept: ReadonlyMap<string, Verdicts | null>) => {
    const verdicts = new Map(kept)
    for (const example of judgeSet) {
      if (verdicts.has(example.id)) continue
      if (judgeSetOnly && judgeMicros >= ceiling) break
      const { verdicts: v, micros } = await judge(judgeChoice!, example)
      judgeMicros += micros
      verdicts.set(example.id, v)
    }
    return verdicts
  }
  /** Keeps the judge's verdicts on its labelled set, which every build checks are the current prompt's. */
  const keepVerdicts = (verdicts: ReadonlyMap<string, Verdicts | null>) =>
    writeFileSync(
      verdictsFile,
      `${JSON.stringify(
        {
          digest: judgeDigest(JUDGE.model, judgeSet),
          model: JUDGE.model,
          verdicts: Object.fromEntries(verdicts),
        },
        null,
        2,
      )}\n`,
    )

  describe.runIf(judgeSetOnly)('the judge, against its labels alone', () => {
    it('measures its agreement', async () => {
      const verdicts = await measureJudge(new Map())
      const whole = verdicts.size === judgeSet.length
      const text = `The judge against its ${judgeSet.length} labelled replies${whole ? '' : `, ${verdicts.size} read before the ceiling`}:\n${printAgreement(agreement(judgeSet, verdicts))}\n\nSpent ${(judgeMicros / 1e6).toFixed(4)} USD by its meter.`
      console.log(text)
      writeFileSync(
        process.env.ASK_EVAL_OUT!,
        JSON.stringify({ text, judgeSet: Object.fromEntries(verdicts), spentMicros: judgeMicros }),
      )
      // Only a whole set is kept: every build checks the verdicts cover every labelled reply.
      if (process.env.ASK_EVAL_RECORD && whole) keepVerdicts(verdicts)
    }, 600_000)
  })

  describe.runIf(!real && !replay && !judgeSetOnly)(
    `the evaluation harness, on ${answerer.name} with the last real steps`,
    () => {
      it('fails only where it is listed', async () => {
        const outcome = await evaluate(runWorld, answerer, cases, { tries, held })
        const text = [
          printReport(outcome.report),
          `${missed.steps} steps were not recorded by a real run: the scripted reader took them.`,
        ].join('\n\n')
        console.log(text)
        if (process.env.ASK_EVAL_OUT)
          writeFileSync(
            process.env.ASK_EVAL_OUT,
            JSON.stringify({ text, ...asJson(outcome) }, null, 1),
          )
        if (only) return
        expect(
          missed.steps,
          'more steps than allowed were never recorded by a real run: record them again (npm run eval:ask-harness -- --real --record)',
        ).toBeLessThanOrEqual(side.missedStepsAtMost)
        for (const [p, { ids }] of Object.entries(outcome.report.byPromise))
          expect(ids, p).toEqual(side.brokenToday[p as keyof Report['byPromise']] ?? [])
        expect(
          outcome.runs
            .filter((r) => !held.has(r.id) && r.turns.some((t) => t.grade.misses.length))
            .map((r) => r.id),
        ).toEqual(side.missingToday)
        expect(outcome.report.held.all.passK).toBe(side.heldPassingToday)
      }, 600_000)
    },
  )

  describe.runIf(real)('the evaluation harness, on the real model', () => {
    let measured = ''
    let labelled: Record<string, Verdicts | null> = {}

    let creditsAtStart: number | null = null
    /**
     * What the providers' own counters say their keys used, in micros, for the providers of the
     * answering model and the judge that keep one; null when neither does.
     */
    const creditsUsed = async () => {
      const counts = await Promise.all(
        [...new Set([MODEL.provider, JUDGE.provider])].map((p) =>
          models!.creditsUsed(p).catch(() => null),
        ),
      )
      const kept = counts.filter((n) => n !== null)
      return kept.length ? kept.reduce((a, b) => a + b, 0) : null
    }

    it('measures the judge against its labels', async () => {
      await spentByService()
      // The providers' own counters of what their keys used: another use of a key moves it too.
      creditsAtStart = await creditsUsed()
      write({ type: 'start', creditsMicros: creditsAtStart })
      // A run that goes on with another keeps its tries in this journal too, so this one is whole.
      resumedRuns.forEach((run, i) =>
        write({ type: 'run', run, plans: i ? {} : { ...written }, spentMicros: spentBefore }),
      )
      const kept = new Map<string, Verdicts | null>(
        resumedLabels?.type === 'judge set' ? Object.entries(resumedLabels.verdicts) : [],
      )
      // The judge's labelled set is measured once a run; ASK_EVAL_JUDGE_SET=0 leaves it out.
      const verdicts = process.env.ASK_EVAL_JUDGE_SET !== '0' ? await measureJudge(kept) : kept
      write({
        type: 'judge set',
        verdicts: Object.fromEntries(verdicts),
        spentMicros: await spentSoFar(),
      })
      labelled = Object.fromEntries(verdicts)
      measured = verdicts.size
        ? `The judge against its ${judgeSet.length} labelled replies:\n${printAgreement(agreement(judgeSet, verdicts))}`
        : 'The judge was not measured against its labels in this run.'
      console.log(measured)
      if (process.env.ASK_EVAL_RECORD && verdicts.size) keepVerdicts(verdicts)
    }, 600_000)

    it('reports by class and by promise', async () => {
      if (!ceiling) throw new Error('A real run needs ASK_EVAL_MAX_MICROS.')
      // One chat at a time: the loop's reads of a reply are the last ones it heard.
      const outcome = await evaluate(runWorld, answerer, cases, {
        tries,
        held,
        prior: resumedRuns,
      })
      const spent = await spentSoFar()
      const credits = await creditsUsed()
      const text = [
        `Answered by ${MODEL.provider}/${MODEL.model}, judged by ${JUDGE.provider}/${JUDGE.model}.`,
        measured,
        printReport(outcome.report),
        `Spent ${(spent / 1e6).toFixed(4)} USD by the meters (this process's judge ${(judgeMicros / 1e6).toFixed(4)}${spentBefore ? `, the run it resumes ${(spentBefore / 1e6).toFixed(4)}` : ''}); the providers' counters moved ${credits !== null && creditsAtStart !== null ? `${((credits - creditsAtStart) / 1e6).toFixed(4)} USD in this process` : 'by an unknown amount'}. ${outcome.judgeErrors} judge errors${outcome.incomplete ? '. Stopped at the ceiling: the run is incomplete' : ''}.`,
      ].join('\n\n')
      console.log(text)
      writeFileSync(
        process.env.ASK_EVAL_OUT!,
        JSON.stringify(
          {
            text,
            ...asJson(outcome),
            judgeSet: labelled,
            spentMicros: { all: spent, judge: judgeMicros },
          },
          null,
          1,
        ),
      )
      if (process.env.ASK_EVAL_RECORD)
        writeFileSync(plansFile, `${JSON.stringify({ plans: written }, null, 2)}\n`)
    }, 10_800_000)
  })
}
