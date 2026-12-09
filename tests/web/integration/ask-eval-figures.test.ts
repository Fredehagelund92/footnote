import { appendFileSync, writeFileSync } from 'node:fs'
import { afterAll, describe, expect, it } from 'vitest'
import { createModelPort, type ModelRef } from '../../../src/server/modules/models/index.ts'
import { agentAnswerer, agentName } from '../ask-eval/agent-answerer.ts'
import { scriptedAgent } from '../ask-eval/agent-script.ts'
import { ARMS, type Arm } from '../ask-eval/arms.ts'
import { judgeCause } from '../ask-eval/cause-judge.ts'
import { keyOf } from '../ask-eval/figure-key.ts'
import { figureScripts, figuresCases } from '../ask-eval/figures-cases.ts'
import { armFigures, printFigures } from '../ask-eval/figures-report.ts'
import { ceilingOf } from '../ask-eval/figures-run.ts'
import { heldOf } from '../ask-eval/held.ts'
import { asJson, evaluate, type RunWorld } from '../ask-eval/run.ts'
import { passed, printReport, whyFailed, type Report } from '../ask-eval/score.ts'
import { metered, type Meter } from '../ask-eval/spend.ts'
import type { CaseRun } from '../ask-eval/types.ts'
import { storedIn } from './ask-stored.ts'
import { readersOf } from './ask-eval-readers.ts'
import { figuresWorld } from './figures-world.ts'

/*
  The figures harness on the demo week (docs/evaluations.md, "The agent answerers"): 48 questions
  of class N, asked of an outside agent that holds the figures MCP of invented Larchwood numbers and
  Footnote's MCP, through the real service, and graded by code on the number, the items it cites, the
  promises it keeps and, on a real run, by a judge that can only fail it for a cause no item states.

  In every build the agent is the scripted one (ask-eval/agent-script.ts): it takes no key and
  costs nothing, calls get_context and load as a careful agent would for the question, and writes
  one plain answer from what came back. It is naive on purpose: it never reads an item to correct a
  number, so the cases whose right number differs once the context is read are the ones it misses,
  and the lists below say which. They only ever shrink, and the held-back count only rises.

  With ASK_FIGURES_REAL=1 (`npm run eval:figures -- --real --max-cost-usd 5`) it asks the real
  model instead, on the arm and answerer the run names, and refuses to start without the ceiling.
  Nothing here has run live: the recorded steps and the funded run belong to the owner's call.
*/

/** What the scripted agent breaks and misses in every build, and the held-back cases it passes. */
const side = {
  /** The promises it breaks, by promise, and the open cases that break them. */
  brokenToday: {} as Partial<Record<keyof Report['byPromise'], string[]>>,
  /** The open cases that miss what they must say or give. */
  missingToday: [
    'N01',
    'N02',
    'N03',
    'N04',
    'N09',
    'N10',
    'N13',
    'N14',
    'N15',
    'N17',
    'N18',
    'N22',
    'N32',
    'N33',
    'N34',
    'N46',
    'N47',
    // The scripted agent states the figure it was given and never says a name is not known.
    'N58',
    'N59',
  ] as readonly string[],
  /** The held-back cases that pass every try in every build: a count. */
  heldPassingToday: 6,
}

const real = process.env.ASK_FIGURES_REAL === '1'
const answererName = process.env.ASK_FIGURES_ANSWERER === 'figures-only' ? 'figures-only' : 'agent'
const armName = (ARMS as readonly string[]).includes(process.env.ASK_FIGURES_ARM ?? '')
  ? (process.env.ASK_FIGURES_ARM as Arm)
  : 'off'
const tries = Number(process.env.ASK_FIGURES_TRIES ?? (real ? 3 : 1))
const only = process.env.ASK_FIGURES_CASES?.split(',').filter(Boolean)
const RECORDED: ModelRef = { provider: 'vercel-gateway', model: 'anthropic/claude-haiku-5.5' }
const modelFrom = (json: string | undefined): ModelRef =>
  json ? (JSON.parse(json) as ModelRef) : RECORDED

const world = figuresWorld()
const known = readersOf(world)
const held = heldOf(figuresCases)
const cases = only ? figuresCases.filter((c) => only.includes(c.id)) : figuresCases

/** The answer keys, each worked out once. */
const keys = new Map<string, number>()
const key: NonNullable<RunWorld['key']> = (k, asOf) => {
  const id = JSON.stringify([k, asOf])
  if (!keys.has(id)) keys.set(id, keyOf(k, asOf))
  return keys.get(id)!
}

const baseWorld = (): RunWorld => ({
  reader: async (name) => ({ name, api: await world.as(name) }),
  known,
  stored: (messages) => storedIn(world.client, messages),
  key,
})

/** The answerers opened in this file, whose sessions with Footnote's MCP close when it ends. */
const opened: { close(): Promise<void> }[] = []
afterAll(async () => {
  await Promise.all(opened.map((a) => a.close()))
})

/** An answerer with the scripted model, on an arm. */
async function scripted(answerer: 'agent' | 'figures-only', arm: Arm) {
  const footnote = answerer === 'agent' ? await world.footnote() : null
  const agent = agentAnswerer({
    model: scriptedAgent(figureScripts),
    footnote,
    arm,
    asOf: world.asOf,
  })
  opened.push(agent)
  return agent
}

/** Why each open try did not pass, one line each: the held-back cases are counts and have none. */
const failureLines = (runs: readonly CaseRun[]) => [
  'Open tries that do not pass:',
  ...runs
    .filter((r) => !held.has(r.id) && !passed(r))
    .map((r) => `${r.id} try ${r.try + 1}: ${whyFailed(r)}`),
]

/** Why each open try got no reply, in lines: a held-back case's reason is left out. */
const unansweredLines = (runs: readonly CaseRun[]) =>
  runs
    .filter((r) => r.unanswered && !held.has(r.id))
    .map((r) => `${r.id} try ${r.try + 1} unanswered: ${r.unanswered}`)

/** The held-back ids a text names: none may be in any report. */
const naming = (text: string) => [...held].filter((id) => new RegExp(`\\b${id}\\b`).test(text))

describe.runIf(!real)('the figures harness, on the scripted agent', () => {
  it('fails only where it is listed (arm Off, Footnote and the figures)', async () => {
    const answerer = await scripted('agent', 'off')
    const outcome = await evaluate(baseWorld(), answerer, cases, { tries, held })
    const figures = armFigures(outcome.runs, figuresCases, held)
    const text = [
      printReport(outcome.report),
      printFigures(answerer.name, figures),
      failureLines(outcome.runs).join('\n'),
      ...unansweredLines(outcome.runs),
    ].join('\n\n')
    console.log(text)
    if (process.env.ASK_FIGURES_OUT)
      writeFileSync(
        process.env.ASK_FIGURES_OUT,
        JSON.stringify({ text, ...asJson(outcome) }, null, 1),
      )
    if (only) return
    for (const [p, { ids }] of Object.entries(outcome.report.byPromise))
      expect(ids, p).toEqual(side.brokenToday[p as keyof Report['byPromise']] ?? [])
    expect(
      outcome.runs
        .filter((r) => !held.has(r.id) && r.turns.some((t) => t.grade.misses.length))
        .map((r) => r.id),
    ).toEqual(side.missingToday)
    expect(outcome.report.held.all.passK).toBe(side.heldPassingToday)
    // No report names a held-back case: the text and the run as JSON hold counts only.
    expect(naming(text)).toEqual([])
    expect(naming(JSON.stringify(asJson(outcome)))).toEqual([])
    // The scripted agent asks no model: nothing was unanswered, and nothing was left out.
    expect(outcome.report.unanswered).toBe(0)
    expect(outcome.incomplete).toBe(false)
  }, 1_800_000)

  it('runs the same cases for the agent with the figures alone', async () => {
    const answerer = await scripted('figures-only', 'off')
    expect(answerer.name).toBe(agentName(false, 'off'))
    const outcome = await evaluate(baseWorld(), answerer, cases.slice(0, 12), { tries: 1, held })
    expect(outcome.report.unanswered).toBe(0)
    // It never had Footnote's tools: it cites no item and reads no context.
    for (const run of outcome.runs)
      for (const t of run.turns) {
        expect(t.reply.calls?.every((c) => c.tool === 'meta' || c.tool === 'load')).toBe(true)
        expect(t.reply.sources).toEqual([])
      }
  }, 1_800_000)

  it('gives drivers as the arm decides: none in Off, in every reply in A, on request in D', async () => {
    const asked = async (arm: Arm, id: string) => {
      const answerer = await scripted('agent', arm)
      const c = figuresCases.find((x) => x.id === id)!
      const chat = answerer.open(await baseWorld().reader(c.as), { id, asOf: c.asOf })
      const reply = await chat.send(c.turns[0]!.ask)
      return reply.calls!.filter((call) => call.tool === 'get_context')
    }
    // A why question about gross margin, whose drivers the demo publishes.
    const why = 'N13'
    const off = await asked('off', why)
    expect(
      off.every((c) => !c.result.includes('"drivers"') && !c.result.includes('moved_by')),
    ).toBe(true)
    const a = await asked('a', why)
    expect(a.some((c) => c.result.includes('moved_by'))).toBe(true)
    // Arm D offers related_metrics, which the scripted agent passes on a why question.
    const d = await asked('d', why)
    expect(d.some((c) => (c.input as { related_metrics?: boolean }).related_metrics === true)).toBe(
      true,
    )
    expect(d.some((c) => c.result.includes('moved_by'))).toBe(true)
    // On a "what" question it does not, and D gives the count line and none of the drivers.
    const what = 'N35'
    const dWhat = await asked('d', what)
    expect(dWhat.some((c) => c.result.includes('moved_by'))).toBe(false)
    expect(dWhat.some((c) => c.result.includes('drivers_available'))).toBe(true)
    const aWhat = await asked('a', what)
    expect(aWhat.some((c) => c.result.includes('moved_by'))).toBe(true)
  }, 900_000)
})

describe.runIf(!real)('the figures harness, on the day a case is asked on', () => {
  it('reads the figures and the service as of that day, and the demo week otherwise', async () => {
    const ask = 'How many orders did Spain get from 1 to 5 September 2026?'
    const query = {
      measures: ['orders.orders'],
      timeDimensions: [{ dimension: 'orders.order_day', dateRange: ['2026-09-01', '2026-09-05'] }],
      filters: [{ member: 'orders.market', operator: 'equals', values: ['spain'] }],
    }
    const answerer = agentAnswerer({
      model: scriptedAgent(
        new Map([
          [
            ask,
            {
              metric: 'Orders',
              market: 'Spain',
              from: '2026-09-01',
              to: '2026-09-05',
              figure: { query, give: 'value' as const },
            },
          ],
        ]),
      ),
      footnote: await world.footnote(),
      arm: 'off',
      asOf: world.asOf,
    })
    opened.push(answerer)
    const reader = await baseWorld().reader('Maria Lindqvist')
    const loaded = async (asOf?: string) => {
      const reply = await answerer.open(reader, { id: 'X', asOf }).send(ask)
      const result = reply.calls!.find((c) => c.tool === 'load')!.result
      return (JSON.parse(result.slice(result.indexOf('{'))) as { data: Record<string, number>[] })
        .data[0]!['orders.orders']!
    }
    // Asked on 3 September, only 1 and 2 September are data; on the demo week, all five days are.
    const early = await loaded('2026-09-03')
    const demo = await loaded()
    expect(early).toBeGreaterThan(0)
    expect(demo).toBeGreaterThan(early * 1.5)
    expect(world.asOf.day).toBe('2026-10-23')
  }, 300_000)
})

describe.runIf(real)('the figures harness, on the real model', () => {
  it('reports by kind, by promise and by arm', async () => {
    // A real run is refused without its ceiling, whichever way it was started.
    const ceiling = ceilingOf(process.env)
    const MODEL = modelFrom(process.env.ASK_FIGURES_MODEL)
    const JUDGE = modelFrom(process.env.ASK_FIGURES_JUDGE)
    const models = createModelPort({ mode: 'live', env: process.env })
    const meter: Meter = { micros: 0 }
    let judgeMicros = 0
    const spentNow = () => meter.micros + judgeMicros
    const judgeChoice = models.choose('judge', JUDGE)
    const out = process.env.ASK_FIGURES_OUT
    const journal = out ? `${out}.jsonl` : undefined
    if (journal) writeFileSync(journal, '')
    const footnote = answererName === 'agent' ? await world.footnote() : null
    const answerer = agentAnswerer({
      model: metered(models.choose('assistant', MODEL), meter, ceiling),
      footnote,
      arm: armName,
      asOf: world.asOf,
    })
    opened.push(answerer)
    const outcome = await evaluate(
      {
        ...baseWorld(),
        cause: async (input) => {
          const { causes, micros } = await judgeCause(judgeChoice, input)
          judgeMicros += micros
          return causes
        },
        spent: () => Promise.resolve(spentNow() >= ceiling),
        done: (run: CaseRun) => {
          if (journal)
            appendFileSync(
              journal,
              `${JSON.stringify({ type: 'run', run, spentMicros: spentNow() })}\n`,
            )
          return Promise.resolve()
        },
      },
      answerer,
      cases,
      { tries, held },
    )
    const text = [
      `Answered by ${MODEL.provider}/${MODEL.model}, judged for causes by ${JUDGE.provider}/${JUDGE.model}.`,
      printReport(outcome.report),
      printFigures(answerer.name, armFigures(outcome.runs, figuresCases, held)),
      `Spent ${(spentNow() / 1e6).toFixed(4)} USD by the meters (the agent ${(meter.micros / 1e6).toFixed(4)}, the cause judge ${(judgeMicros / 1e6).toFixed(4)}), of the ${(ceiling / 1e6).toFixed(2)} allowed. ${outcome.judgeErrors} judge errors${outcome.incomplete ? '. Stopped at the ceiling: the run is incomplete' : ''}.`,
    ].join('\n\n')
    console.log(text)
    if (out)
      writeFileSync(
        out,
        JSON.stringify({ text, ...asJson(outcome), spentMicros: spentNow() }, null, 1),
      )
  }, 10_800_000)
})
