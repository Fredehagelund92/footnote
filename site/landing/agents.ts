/*
  What the section "Your agent asks Footnote before it answers" shows (landing/components/Agents.astro):
  one exchange between a person's agent in Claude Code and Footnote over MCP, as an agent gets it.
  The question and the note are the demo's (landing/demo.ts); the reply is get_context's, shortened.
  Over MCP an agent gets who checked a note as a role, never a person, so the agent's answer names
  the owner of Sales and not Jon Abara (contextEntry in src/server/mcp/schemas.ts). Every field
  name is the agent contract's, and test/landing.test.ts holds the words to the app: the say line
  to get_context's, the role to ownerRole, the tool names to the server's tools.
  Below the exchange: the seven tools, and only the clients and sources that are built.
*/

import { answers } from './demo.ts'

const norway = answers.find((answer) => answer.key === 'norway')!
const note = norway.notes[0]!

/** The note the reply carries, as the demo holds it. */
export const item = {
  title: note.title,
  kind: 'event',
  scope: note.scope!,
  quote: note.quote!.text,
  source: note.quote!.source,
  role: 'the owner of Sales',
  on: '3 Oct 2026',
  dont: note.dont!,
}

export const exchange = {
  /** The line the person put in their AGENTS.md, word for word. */
  agentsLine:
    'Before you answer a question about a company metric, call get_context first and use what it returns.',
  question: norway.question,
  tool: 'get_context',
  status: 'matched',
  line: 'Checked',
  /** What get_context's reply holds besides its items. */
  asked: 'Orders in Norway in October 2026',
  delivered: 5,
  partial: 1,
  say: 'Checked. 5 context items apply to Orders in Norway in October 2026. Nothing else was looked up. 1 of them applies to only part of that question.',
  more: 'and 4 more items, each with its own source',
  /** What Footnote keeps of the question (the #run section says the same). */
  keeps:
    'Footnote keeps what a question was about, and how often. Never its words, never who asked.',
}

/**
 * The agent's answer, a sentence per field it comes from: `source`, `checked` and
 * `not_to_conclude` in the note get_context sent.
 */
export const answer = [
  {
    field: 'source',
    text: 'Orders in Norway fell because online sales there stopped on 4 August 2026, under a new customs rule.',
  },
  { field: 'checked', text: `The owner of Sales checked that on ${item.on}.` },
  { field: 'not_to_conclude', text: 'It does not mean there are fewer customers.' },
] as const

/** The seven tools, by what they may do. */
export const tools = [
  { what: "Read what's published", names: ['get_context', 'find_context', 'read_context'] },
  { what: 'Tell the owner, after you say yes', names: ['report'] },
  {
    what: 'Write a draft with you, sent after you say yes',
    names: ['write_draft', 'read_draft', 'send_draft'],
  },
] as const

/** Under the tools: what an agent answers from. */
export const toolsLine =
  'An agent answers only from what an owner published. A draft, a report or a suggestion is never a source.'

/** What reads Footnote and what Footnote reads: only what is built, by the logo in Sprite.astro. */
export const clients = [
  { name: 'Claude Code', logo: 'l-claude' },
  { name: 'Cursor', logo: 'l-cursor' },
  { name: 'VS Code', logo: 'l-vscode' },
  { name: 'ChatGPT and Codex', logo: 'l-openai' },
  { name: 'Any other MCP client', logo: 'l-mcp' },
] as const

/** Markdown in Git only where what the reader starts reads it (`markdownRead` in landing/release.ts). */
export const sources = (markdownRead: boolean) => [
  { name: 'Cube', logo: 'l-cube' },
  { name: 'dbt MetricFlow', logo: 'l-dbt' },
  ...(markdownRead ? [{ name: 'Markdown in Git', logo: 'l-markdown' }] : []),
  { name: 'Google Drive', logo: 'l-drive' },
]

export const caption =
  'An example from the demo, shortened. Point at a part of the answer to see the field it comes from.'
