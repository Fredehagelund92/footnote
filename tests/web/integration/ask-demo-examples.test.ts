import { writeFileSync } from 'node:fs'
import { afterAll, beforeAll, expect, it, vi } from 'vitest'
import { DEMO_TODAY } from '@/lib/today'
import { loadDemo } from '../../../db/seed/demo.ts'
import { generateItems } from '../../../db/seed/fixtures/items.ts'
import { loadStory } from '../../../db/seed/story.ts'
import { testDatabase } from '../../integration/support.ts'
import { installAnswers } from './demo-examples.ts'

/*
  The browser demo's answers to Ask's example questions (src/web/api/mock/data/loop-answers-examples.json):
  each asked on a new install's demo (loadDemo, then loadStory) installed on the browser demo's
  today, as a local install answers it (demo-examples.ts). So both answer each example alike: the
  same state, the same items in the same order, the same counts.

  The install's own items keep their ids, so the browser demo must hold each one a turn names
  (data/seed-items.json); those the story publishes with new ids each time, its items and its
  drivers, are named by the mock's ids for the same item, found by title. A turn that names an item
  the browser demo does not hold fails here, by its id.

  It seeds a whole demo, so it runs only when asked to write: with EXAMPLE_ANSWERS_OUT set, the
  turns are written there. tests/integration/seed-demo.test.ts holds the written turns to the seed
  on every run.
*/

const out = process.env.EXAMPLE_ANSWERS_OUT
const { client, url } = testDatabase()

/** The browser demo's world: its context items, with the drivers the seeded demo publishes. */
let world: { id: string; title: string }[] = []
beforeAll(async () => {
  vi.stubEnv('VITE_BROWSER_DEMO', 'on')
  vi.resetModules()
  world = (await import('@/api/mock/data/world')).facts
})
afterAll(() => {
  vi.unstubAllEnvs()
  vi.resetModules()
})

/** Every item a turn names with its title, anywhere in it. */
function named(value: unknown, into = new Map<string, string>()) {
  if (Array.isArray(value)) for (const v of value) named(v, into)
  else if (value && typeof value === 'object') {
    const { id, title } = value as { id?: unknown; title?: unknown }
    if (typeof id === 'string' && id.startsWith('itm_') && typeof title === 'string')
      into.set(id, title)
    for (const v of Object.values(value)) named(v, into)
  }
  return into
}

it.skipIf(!out)(
  "writes the seeded demo's answers to Ask's example questions",
  { timeout: 900_000 },
  async () => {
    await client.query('reset role')
    await loadDemo(client, { items: generateItems() }, DEMO_TODAY)
    await loadStory(url, new Date(`${DEMO_TODAY}T15:00:00Z`))
    const turns = await installAnswers(url, DEMO_TODAY)
    for (const [question, turn] of Object.entries(turns)) expect(turn.kind, question).toBe('answer')

    // The install's ids as the browser demo holds them.
    const generated = new Set(generateItems().map((i) => i.id))
    const held = new Set(world.map((f) => f.id))
    const byTitle = new Map(world.map((f) => [f.title, f.id]))
    const ids = new Map<string, string>()
    for (const [id, title] of named(turns))
      ids.set(id, held.has(id) || generated.has(id) ? id : (byTitle.get(title) ?? id))
    // The database stamps what the story publishes with its own clock, the day this runs; on an
    // install that day is its present, so the turns say the browser demo's.
    const recordedOn = new Date().toISOString().slice(0, 10)
    const json = JSON.stringify(turns, null, 2)
      .replace(/\bitm_[a-z0-9]+\b/g, (id) => ids.get(id) ?? id)
      .replaceAll(`"${recordedOn}"`, `"${DEMO_TODAY}"`)
    const missing = [...new Set(json.match(/\bitm_[a-z0-9_]+\b/g))].filter((id) => !held.has(id))
    expect(missing, 'items the browser demo must hold (data/seed-items.json)').toEqual([])
    writeFileSync(out!, `${json}\n`)
  },
)
