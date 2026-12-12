/*
  What the section "Your agent asks Footnote before it answers" lists under its two chats
  (landing/components/Agents.astro; the chats are landing/chats.ts): the seven tools by what they
  may do, and only the clients and sources that are built. test/landing.test.ts holds the tools to
  the server's.
*/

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

export const sources = [
  { name: 'Cube', logo: 'l-cube' },
  { name: 'dbt MetricFlow', logo: 'l-dbt' },
  { name: 'Snowflake', logo: 'l-snowflake' },
  { name: 'Databricks', logo: 'l-databricks' },
  { name: 'Markdown in Git', logo: 'l-markdown' },
  { name: 'Google Drive', logo: 'l-drive' },
]
