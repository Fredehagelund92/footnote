import { describe, expect, it } from 'vitest'
import { answerStates, replyStatuses } from '../../src/domain/answer-state.ts'
import { itemKinds } from '../../src/domain/item.ts'
import { concepts, kinds } from '../../src/domain/words.ts'
import { toolNames } from '../../src/server/mcp/tools.ts'
import { lists, listJson } from '../lib/lists.ts'
import { llmsFiles } from '../lib/llms.ts'
import { readSettings } from '../lib/settings.ts'

/*
  The app's own lists as JSON beside llms.txt (lib/lists.ts): each says what the app says, read from
  the list the app reads, and llms.txt links each one.
*/

const read = (file: string) => JSON.parse(listJson(file)) as Record<string, unknown>

describe("the app's lists as JSON", () => {
  it('start with what they hold, as llms.txt says it', () => {
    for (const list of lists) expect(read(list.file).about).toBe(list.line)
  })

  it('give the tools the server has, each once, with what each does, takes and returns', () => {
    const { tools } = read('tools.json') as { tools: Record<string, string>[] }
    expect(tools.map((t) => t.name).sort()).toEqual([...toolNames].sort())
    for (const tool of tools)
      expect(Object.keys(tool).sort()).toEqual(['name', 'returns', 'takes', 'title', 'what'])
  })

  it("give the six answer states, each with the status an agent reads and people's words", () => {
    const { states } = read('answer-states.json') as { states: Record<string, string>[] }
    expect(states.map((s) => s.state).sort()).toEqual([...answerStates].sort())
    for (const state of states) expect(replyStatuses).toContain(state.status)
  })

  it('give the four kinds, by the name an agent uses and the value stored', () => {
    const { kinds: listed } = read('kinds.json') as { kinds: Record<string, string>[] }
    expect(listed.map((k) => k.stored).sort()).toEqual([...itemKinds].sort())
    for (const kind of listed) {
      expect(kind.name).toBe(kind.label!.toLowerCase())
      expect(kind.hint).toBe(kinds[kind.stored as keyof typeof kinds].hint)
    }
  })

  it('give every word of the glossary once', () => {
    const { words } = read('glossary.json') as { words: { name: string }[] }
    expect(words.map((w) => w.name)).toEqual(Object.values(concepts).map((c) => c.name))
    expect(new Set(words.map((w) => w.name)).size).toBe(words.length)
  })

  it('are each linked from llms.txt, beside it', () => {
    const index = llmsFiles(readSettings({ SITE_URL: 'https://example.com/footnote' })).index
    for (const list of lists)
      expect(index).toContain(
        `- [${list.title}](https://example.com/footnote/docs/${list.file}): ${list.line}`,
      )
  })
})
