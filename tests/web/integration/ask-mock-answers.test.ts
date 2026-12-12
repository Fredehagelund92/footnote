import { writeFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import type { LoopTurn } from '@contract/answer'
import { mockQuestions } from '@/api/mock/data/ask'
import mockAnswers from '@/api/mock/data/loop-answers.json'
import { facts } from '@/api/mock/data/world'
import { browserDemo, demoAsk } from '@/api/mock/browser-demo'
import seedItems from '@/api/mock/data/seed-items.json'
import { serverItemId } from '../http/demo-week.ts'
import { askWorld } from './ask-world.ts'

/*
  The mock's Ask answers (src/web/api/mock/data/loop-answers.json): each question the mock offers
  or seeds, asked on the demo week through the real service with no model key, so the scripted
  reader answers, as the keyless demo does. With LOOP_ANSWERS_OUT set, the turns are written there,
  by question, with each item by the mock's own id, so a citation opens the mock's item. Every
  question must come back as an answer the reader made, never one that stopped.

  With VITE_BROWSER_DEMO=on the demo week is the browser demo's, which tells the seeded demo's
  present: its store credit conflict is about the United Kingdom (src/web/api/mock/data/credit-market.ts),
  its returns note is not due, and it holds the seed's items that Ask's example questions read
  (data/seed-items.json). Only the answers that move with it are written: the turns that cite an
  item it changes or adds, there or in the mock's own answer (loop-answers-browser-demo.json,
  which the browser demo reads over the mock's own). Ask's example questions are left out: their
  turns are the seeded demo's own (ask-demo-examples.test.ts).
*/

const ML = 'Maria Lindqvist'
const world = askWorld()
/** The mock's id of each item the demo week holds. */
const mockIds = new Map(facts.map((f) => [serverItemId(f.id), f.id]))
const withMockIds = (turn: LoopTurn) =>
  JSON.stringify(turn).replace(/\bitm_[a-z0-9]+\b/g, (id) => mockIds.get(id) ?? id)
/** The items the browser demo changes or adds. */
const moved = ['itm_gift_', 'itm_ra39ow6c', ...seedItems.map((f) => f.id)]
/** A turn the browser demo answers differently, other than an example question's: one that cites a moved item, now or in the mock's own answers. */
const movesInBrowserDemo = (question: string, turn: LoopTurn) =>
  !(demoAsk.questions as readonly string[]).includes(question) &&
  [withMockIds(turn), JSON.stringify((mockAnswers as Record<string, LoopTurn>)[question])].some(
    (json) => moved.some((id) => json.includes(id)),
  )

describe("the mock's Ask answers", () => {
  const turns: Record<string, LoopTurn> = {}

  it.each(mockQuestions)('answers %s with the scripted reader', async (question) => {
    const api = await world.as(ML)
    const a = await api.ask({ question })
    expect(a.loop?.kind).not.toBe('stopped')
    turns[question] = a.loop!
  })

  it('writes the answers the mock gives, when asked to', () => {
    const out = process.env.LOOP_ANSWERS_OUT
    if (!out) return
    const written = browserDemo
      ? Object.fromEntries(
          Object.entries(turns).filter(([question, turn]) => movesInBrowserDemo(question, turn)),
        )
      : turns
    const json = JSON.stringify(written, null, 2).replace(
      /\bitm_[a-z0-9]+\b/g,
      (id) => mockIds.get(id) ?? id,
    )
    writeFileSync(out, `${json}\n`)
  })
})
