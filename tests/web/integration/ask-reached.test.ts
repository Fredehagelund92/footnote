import { readFileSync, writeFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { servedToAgents } from '@/model/items'
import {
  forModel,
  scriptedLoopModel,
  type MadeRead,
} from '../../../src/server/modules/answer/index.ts'
import { evalCases } from '../ask-eval/cases.ts'
import { replayingModel } from '../ask-eval/loop-steps.ts'
import { turnNeeds } from '../ask-eval/needs.ts'
import {
  printReached,
  reachedOf,
  turnReached,
  type GivenRead,
  type Reached,
} from '../ask-eval/reached.ts'
import { loopAnswerer } from './ask-answerers.ts'
import { askWorld } from './ask-world.ts'

/*
  What reached the model (docs/evaluations.md): retrieval measured on its own, with no model and
  no spend. On the demo week, Ask's loop answers every case a turn of which is labelled
  (needs.ts) on the steps the last real run's model took (ask-eval-loop-steps.json), and each
  labelled turn's reads, the chat's earlier reads made again included, are measured against the
  items it needs. A turn that took, or followed, a step no real run recorded is the scripted
  reader's and not the model's, so it is left out and counted. The same reads are then made again
  as the same person on the demo week among the demo's generated library, about 1,400 items more,
  which is the size a real company's library reaches: whether the needed items still reach the
  model when far more applies. That run is on request, with ASK_REACHED_AT_SCALE=1. A turn whose items are what a list of the library gives (`listed`)
  is measured on the demo week only. The figures are held here, as the held-back count is, so a
  change that moves them says so. With ASK_REACHED_OUT=<file> the run writes every labelled
  turn's measure there.
*/

/**
 * The figures in every build: changed with the change that moves them. `leftOut` counts the
 * labelled turns the scripted reader took a step of.
 */
const reachedToday: Record<'demoWeek' | 'atScale', Omit<Reached, 'short'> & { leftOut: number }> = {
  demoWeek: {
    // Two turns the scripted reader took now come after, or are, a turn the answer catalogue
    // answers, so they are measured: every needed item still reaches.
    turns: 66,
    turnsReached: 66,
    items: 105,
    itemsReached: 105,
    itemsNamedOnly: 0,
    // The answer catalogue's narrower reads moved this (all needed items still reach).
    given: 477,
    neededGiven: 113,
    givenMedian: 8.5,
    givenMost: 18,
    leftOut: 1,
  },
  atScale: {
    turns: 46,
    turnsReached: 42,
    items: 71,
    itemsReached: 66,
    itemsNamedOnly: 2,
    given: 1147,
    neededGiven: 70,
    givenMedian: 19,
    givenMost: 79,
    leftOut: 3,
  },
}

const plans = (
  JSON.parse(readFileSync(new URL('./ask-eval-loop-steps.json', import.meta.url), 'utf8')) as {
    plans: Record<string, string>
  }
).plans
const missed = { steps: 0 }
let lastReads: readonly MadeRead[] = []
const world = askWorld({
  askTrace: {
    loopModel: replayingModel(plans, scriptedLoopModel(), missed),
    onLoopTurn: (made, earlier) => void (lastReads = [...made, ...earlier]),
  },
})
/**
 * The library at scale takes minutes to seed and to read, so it runs on request
 * (`npm run eval:ask-reached`), and is held to its figures whenever it runs.
 */
const scaled = process.env.ASK_REACHED_AT_SCALE === '1'
const atScale = scaled ? askWorld({ atScale: true }) : null

/** A read as the model is given it. */
const given = (r: Pick<MadeRead, 'tool' | 'result'>): GivenRead => ({
  tool: r.tool,
  result: r.result && typeof r.result === 'object' ? forModel(r.result) : r.result,
})

/** The published items of the demo week by title: what a label names. */
const titles = new Map<string, string[]>()
const idsOf = (title: string) => titles.get(title) ?? []

/**
 * Each labelled turn's reads on the demo week, with who asked, and whether the scripted reader took
 * a step of it or of a turn before it: what is made again at scale.
 */
const recorded = new Map<string, { as: string; reads: MadeRead[]; scripted: boolean }>()
const keyOf = (c: string, turn: number) => `${c}#${turn}`

const labelledCases = [...new Set(turnNeeds.map((n) => n.case))].map((id) =>
  evalCases.find((c) => c.id === id)!,
)

describe('what reached the model', () => {
  it('on the demo week, on the last real run’s steps', async () => {
    const items = (await (await world.as('Jon Abara')).getLibrary()).items
    for (const f of items.filter(servedToAgents))
      titles.set(f.title, [...(titles.get(f.title) ?? []), f.id])
    const answerer = loopAnswerer(
      () => [],
      () => void (lastReads = []),
    )
    for (const c of labelledCases) {
      const chat = answerer.open({ name: c.as, api: await world.as(c.as) })
      const before = missed.steps
      for (const [turn, t] of c.turns.entries()) {
        await chat.send(t.ask)
        recorded.set(keyOf(c.id, turn), {
          as: c.as,
          reads: [...lastReads],
          scripted: missed.steps > before,
        })
      }
    }
    const kept = turnNeeds.filter((n) => !recorded.get(keyOf(n.case, n.turn))!.scripted)
    const turns = kept.map((n) =>
      turnReached(n, recorded.get(keyOf(n.case, n.turn))!.reads.map(given), idsOf),
    )
    const measured = reachedOf(turns)
    const leftOut = turnNeeds.length - kept.length
    console.log(
      `${printReached('on the demo week', measured)}\n${leftOut} labelled turns took or followed a step no real run recorded, ${missed.steps} steps in all: the scripted reader took them, so they are left out.`,
    )
    if (process.env.ASK_REACHED_OUT)
      writeFileSync(
        process.env.ASK_REACHED_OUT,
        JSON.stringify(
          { demoWeek: turns, leftOut: turnNeeds.filter((n) => !kept.includes(n)) },
          null,
          1,
        ),
      )
    const { short: _, ...figures } = measured
    expect({ ...figures, leftOut }).toEqual(reachedToday.demoWeek)
  }, 600_000)

  it.runIf(scaled)(
    'at scale, the same reads among the demo’s generated library',
    async () => {
      expect(recorded.size, 'the demo week’s reads are made first').toBeGreaterThan(0)
      const kept = turnNeeds.filter(
        (n) => !n.listed && !recorded.get(keyOf(n.case, n.turn))!.scripted,
      )
      const turns = []
      for (const n of kept) {
        const { as, reads } = recorded.get(keyOf(n.case, n.turn))!
        const again = await atScale!.withTools(as, async (tools) => {
          const made: GivenRead[] = []
          for (const r of reads)
            made.push(given({ tool: r.tool, result: await tools.run(r.tool, r.input) }))
          return made
        })
        turns.push(turnReached(n, again, idsOf))
      }
      const { count } = (await atScale!.withTools('Jon Abara', (tools) =>
        tools.run('records', { show: 'count' }),
      )) as { count: number }
      const measured = reachedOf(turns)
      console.log(printReached(`among ${count.toLocaleString('en-GB')} published items`, measured))
      if (process.env.ASK_REACHED_OUT) {
        const out = JSON.parse(readFileSync(process.env.ASK_REACHED_OUT, 'utf8')) as object
        writeFileSync(
          process.env.ASK_REACHED_OUT,
          JSON.stringify({ ...out, published: count, atScale: turns }, null, 1),
        )
      }
      const { short: _, ...figures } = measured
      const leftOut = turnNeeds.filter(
        (n) => !n.listed && recorded.get(keyOf(n.case, n.turn))!.scripted,
      ).length
      expect({ ...figures, leftOut }).toEqual(reachedToday.atScale)
    },
    600_000,
  )
})
