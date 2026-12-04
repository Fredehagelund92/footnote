import { itemText, type ReadableItem, type TopicCount } from '../ask-eval/graders.ts'
import type { ReaderWorld } from '../ask-eval/run.ts'
import { ADMIN, disclosure } from './ask-disclosure.ts'
import type { askWorld } from './ask-world.ts'

/*
  What the graders know of each person on the demo week, read once a person from the real
  service: the items they may read, the titles of those they may not, what they may see of each
  topic agents asked about, and the names card Ask's prompt carries for them.
*/

export function readersOf(world: ReturnType<typeof askWorld>) {
  const { expectedRows } = disclosure((name) => world.as(name))
  const readers = new Map<string, Promise<ReaderWorld>>()

  /** What the graders know of a person: what they may read, and what they may see of each topic. */
  return (name: string) => {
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
}
