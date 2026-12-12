import { expect, it } from 'vitest'
import type { LoopTurn } from '@contract/answer'
import { loadDemo } from '../../../db/seed/demo.ts'
import { generateItems } from '../../../db/seed/fixtures/items.ts'
import { loadStory } from '../../../db/seed/story.ts'
import exampleAnswers from '../../../src/web/api/mock/data/loop-answers-examples.json' with { type: 'json' }
import { testDatabase } from '../../integration/support.ts'
import { answerOf, installAnswers } from './demo-examples.ts'

/*
  The browser demo answers Ask's example questions with turns recorded on this demo
  (ask-demo-examples.test.ts), so a reader who asks them in the browser and on a local install gets
  the same answer: here, on a demo installed on 7 December 2026 with its story, each still answers
  as recorded, in the same state, with as many items applying and the same items in the same
  order. A change to the seed or to how the service answers that moves one fails here; record the
  turns again.
*/

const { client, url } = testDatabase()
const installDay = '2026-12-07'

it(
  "answers Ask's example questions as the browser demo shows them",
  { timeout: 600_000 },
  async () => {
    await client.query('reset role')
    await loadDemo(client, { items: generateItems() }, installDay)
    await loadStory(url, new Date(`${installDay}T15:00:00Z`))
    const turns = await installAnswers(url, installDay)
    const recorded = exampleAnswers as unknown as Record<string, LoopTurn>
    expect(Object.keys(turns)).toEqual(Object.keys(recorded))
    for (const [question, turn] of Object.entries(turns))
      expect(answerOf(turn), question).toEqual(answerOf(recorded[question]!))
  },
)
