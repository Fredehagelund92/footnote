import type { ItemKind } from './item.ts'
import { concepts } from './words.ts'

/*
  The seven tools of the MCP server as people read them, and the kinds as agents read them: plain
  lists that import only the glossary, so the public site can publish them as they are
  (site/lib/lists.ts) with none of the app's packages. The rules an agent follows are in
  mcp-text.ts, which gives these again.
*/

/** The seven tools of the MCP server, by the ids agents call them (docs/product.md, section 10). */
export const agentToolNames = [
  'get_context',
  'find_context',
  'read_context',
  'report',
  'write_draft',
  'read_draft',
  'send_draft',
] as const
export type AgentToolName = (typeof agentToolNames)[number]

/** The glossary's words the tools use with people. */
const fact = concepts.contextItem.name
const facts = `${fact}s`
const notToConclude = concepts.dontConclude.name

/**
 * Each tool as people read it (FR-407): a title an agent shows when it calls the tool, what it does,
 * what it takes and what it returns. One list, which the tool descriptions, Settings, the Connect
 * page and the docs read (docs/product.md section 10). A tool's description for the model starts
 * with its `what`.
 */
export const AGENT_TOOLS: readonly {
  name: AgentToolName
  /** The plain name: shown first, with the exact tool name small beside it. */
  title: string
  what: string
  takes: string
  returns: string
}[] = [
  {
    name: 'get_context',
    title: 'Get context for a question',
    what: 'The context that applies to a question about a metric, with one sentence to relay.',
    takes: 'The question, or its metrics, dimension values and dates.',
    returns: `The answer line, the ${facts} that apply, and one sentence to relay.`,
  },
  {
    name: 'find_context',
    title: 'Find or list context',
    what: `Find ${facts} and definitions by words, or list them by kind or domain.`,
    takes: 'A few words, a kind or a domain, all optional.',
    returns: `Each ${fact}'s title and summary, never its text, and each definition's meaning, a page at a time.`,
  },
  {
    name: 'read_context',
    title: `Read a ${fact} or a definition`,
    what: `One ${fact} or one definition in full, with its links.`,
    takes: `A ${fact}, or a definition by its name.`,
    returns: `A ${fact}'s text, source, check date, ${notToConclude} line and what it links to and from; a definition's words, owner, family and the ${facts} about it.`,
  },
  {
    name: 'report',
    title: 'Tell the owner',
    what: 'Tell the owner something is missing, wrong or unclear.',
    takes: 'What is wrong, after the person says yes.',
    returns: 'That it was sent, and to which owner.',
  },
  {
    name: 'write_draft',
    title: 'Write a draft',
    what: "Write or change a draft of the person's own. It is never sent.",
    takes: 'The words and what they apply to, or the fields to change in a draft.',
    returns:
      'The draft, its revision and its link, and each field the person changed since the agent read it.',
  },
  {
    name: 'read_draft',
    title: 'Read a draft',
    what: "Read a draft of the person's own as it is now, with what changed.",
    takes: 'The draft, and the revision the agent read last.',
    returns: "Each field, who changed it last and when, and the draft's revision.",
  },
  {
    name: 'send_draft',
    title: 'Send a draft',
    what: "Send a draft of the person's own to the owner, after the person says yes.",
    takes: 'The draft, and the revision the person said yes to.',
    returns:
      "That it waits in the owner's Inbox, or that it was published with the owner's permission to publish without review.",
  },
]

/** A tool's title and the line people read about it. */
export const toolWords: Readonly<Record<AgentToolName, { title: string; line: string }>> =
  Object.fromEntries(
    AGENT_TOOLS.map((tool) => [tool.name, { title: tool.title, line: tool.what }]),
  ) as Record<AgentToolName, { title: string; line: string }>

/**
 * A kind as agents read it (docs/product.md, section 7): the label, in lower case. The stored
 * names stay the earlier ones.
 */
export const agentKinds: Readonly<Record<ItemKind, string>> = {
  event: 'event',
  issue: 'warning',
  note: 'rule',
  guide: 'guide',
}
