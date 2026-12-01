import { AGENT_TOOLS, agentKinds } from '../../src/domain/agent-tools.ts'
import { ANSWER_LINES } from '../../src/domain/answer-state.ts'
import { concepts, kinds } from '../../src/domain/words.ts'

/*
  The app's own lists as JSON, beside llms.txt, for anyone who builds an agent or a tool on it: the
  agent tools, the six answer states, the four kinds and the glossary. Each is written from the
  one list the app, the MCP server and the docs read, never from a copy, so it says what the build
  it came with says. llms.txt links each one (lib/llms.ts).
*/

export type List = {
  /** Its file beside llms.txt. */
  file: string
  /** Its title in llms.txt. */
  title: string
  /** What it holds, in llms.txt and in the file's own `about`. */
  line: string
  /** The file's contents, before it is written as JSON. */
  data: () => Record<string, unknown>
}

export const lists: readonly List[] = [
  {
    file: 'tools.json',
    title: 'Agent tools',
    line: 'The seven tools an agent can call over MCP: what each does, takes and returns.',
    data: () => ({ tools: AGENT_TOOLS }),
  },
  {
    file: 'answer-states.json',
    title: 'Answer states',
    line: 'The six answer states every answer starts with: the status an agent reads, the words people read, what each means and what to do.',
    data: () => ({ states: ANSWER_LINES }),
  },
  {
    file: 'kinds.json',
    title: 'Kinds',
    line: 'The four kinds of context item: the name an agent uses, the label people read, a hint and the value stored.',
    data: () => ({
      kinds: Object.entries(kinds).map(([stored, words]) => ({
        name: agentKinds[stored as keyof typeof agentKinds],
        label: words.label,
        hint: words.hint,
        stored,
      })),
    }),
  },
  {
    file: 'glossary.json',
    title: 'Glossary',
    line: 'Each word people read, what it means, and the words the code and the API keep for it.',
    data: () => ({
      words: Object.values(concepts).map((concept) => ({
        name: concept.name,
        definition: concept.definition,
        codeNames: concept.internal,
        ...('only' in concept ? { only: concept.only } : {}),
      })),
    }),
  },
]

/** A list as the file serves it: its own line first, then its entries. */
export function listJson(file: string): string {
  const list = lists.find((l) => l.file === file)
  if (!list) throw new Error(`No list "${file}".`)
  return `${JSON.stringify({ about: list.line, ...list.data() }, null, 2)}\n`
}
