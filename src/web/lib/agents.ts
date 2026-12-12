import claude from '@/assets/logos/claude.svg'
import cursor from '@/assets/logos/cursor.svg'
import openai from '@/assets/logos/openai.svg'
import vscode from '@/assets/logos/vscode.svg'
import { ASK_FIRST_LINE, claudeCodeCommand, promptOf, promptParts } from '@/lib/agent-prompt'
import { MCP_URL, SLUG } from '@/lib/brand'
import type { AgentId } from '@/lib/connect'
import { friendlyAgentName } from '@domain/app-family'
import { AGENT_TOOLS, finishDraftPrompt, toolGroups, writeContextPrompt } from '@domain/mcp-text'

// How an agent connects, one switch per agent (lib/connect-clients.ts). A coding agent gets one
// prompt: it adds the server, writes the Ask-first line into the project's instructions file and
// says how to sign in. Claude's app and ChatGPT take the address as a connector. Quick links where
// a client has a real one (Cursor, VS Code), and every agent's steps by hand. The product's name
// appears only inside commands and the address. Logos are Simple Icons (CC0).

export const ADDRESS = MCP_URL

export const CLAUDE_CODE_COMMAND = claudeCodeCommand()
export const PROMPT_PARTS = promptParts()
export const PROMPT = promptOf(PROMPT_PARTS)

/**
 * The words that start writing context with an agent, about a topic (metrics, values and dates,
 * never the words anyone asked): the MCP server's write_context prompt says the same.
 */
export const writePrompt = (topic?: string) => writeContextPrompt(topic)
/** The words that go on with one of the person's own drafts, by its id. */
export const finishPrompt = (draftId: string) => finishDraftPrompt(draftId)

/**
 * Claude's app on a new chat with `prompt` in its box, for the person to read and send (Open Claude
 * Desktop with a link, 30 June 2026: about 14,000 characters, on macOS, Windows and Linux).
 */
export const claudeAppLink = (prompt: string) =>
  `claude://claude.ai/new?q=${encodeURIComponent(prompt)}`

/** Cursor's install link: the server's name and a base64 config with its address. */
export const cursorLink = (name = SLUG, url = ADDRESS) =>
  `cursor://anysphere.cursor-deeplink/mcp/install?name=${encodeURIComponent(name)}&config=${encodeURIComponent(btoa(JSON.stringify({ url })))}`

/** VS Code's install link: the server as URL-encoded JSON. */
export const vscodeLink = (name = SLUG, url = ADDRESS) =>
  `vscode:mcp/install?${encodeURIComponent(JSON.stringify({ name, url }))}`

export type Step = { what: string; copy?: string }

export type AgentGuide = {
  id: AgentId
  /** The name a connected row and the live line use. */
  name: string
  logo: string
  /** Each agent's steps by hand, the last one always the sign-in. */
  steps: Step[]
}

const instructions = (file: string): Step => ({
  what: `Add this line to ${file}, so it checks first:`,
  copy: ASK_FIRST_LINE,
})

/**
 * Each agent's steps by hand, for the MCP server at `address`, as its maker's own help page gave
 * them on 28 November 2026 (the sources are in docs/help/connect-an-agent.md).
 */
export const guidesFor = (address = ADDRESS): AgentGuide[] => [
  {
    id: 'claude-code',
    name: 'Claude Code',
    logo: claude,
    steps: [
      { what: 'Run this in a terminal:', copy: claudeCodeCommand(address) },
      instructions('CLAUDE.md if the project has one, otherwise AGENTS.md'),
      {
        what: 'In Claude Code, type /mcp, choose the server you added, and approve the connection in the browser that opens.',
      },
    ],
  },
  {
    id: 'claude-app',
    name: 'Claude',
    logo: claude,
    steps: [
      { what: 'Copy the address:', copy: address },
      {
        what: 'In Claude, open Customize, then Connectors. Press + Add, then Add custom connector.',
      },
      { what: 'Give it a name, paste the address, and press Continue.' },
      {
        what: 'Keep Sign in now and the sign-in Claude recommends, press Add, and approve the connection in the browser.',
      },
      {
        what: "Claude's app has no instructions file. To have it check first in every chat of a Project, paste this line into the Project's instructions:",
        copy: ASK_FIRST_LINE,
      },
    ],
  },
  {
    id: 'cursor',
    name: 'Cursor',
    logo: cursor,
    steps: [
      {
        what: 'Add this to .cursor/mcp.json:',
        copy: `{ "mcpServers": { "${SLUG}": { "url": "${address}" } } }`,
      },
      instructions('AGENTS.md'),
      {
        what: 'In Cursor, open Customize, then MCPs, and follow its sign-in prompt to approve the connection in the browser.',
      },
    ],
  },
  {
    id: 'chatgpt',
    name: 'ChatGPT',
    logo: openai,
    steps: [
      { what: 'Copy the address:', copy: address },
      { what: 'In ChatGPT on the web, open Plugins. Press +, then Add custom MCP server.' },
      { what: 'Give it a name, paste the address under Connection, and choose OAuth.' },
      {
        what: 'Tick I understand and want to continue, press Create as a plugin, and approve the connection in the browser.',
      },
    ],
  },
  {
    id: 'vscode',
    name: 'VS Code',
    logo: vscode,
    steps: [
      {
        what: 'Add this to .mcp.json in the folder you work in:',
        copy: `{ "mcpServers": { "${SLUG}": { "type": "http", "url": "${address}" } } }`,
      },
      instructions('AGENTS.md'),
      {
        what: "In the chat's server actions, press Authenticate, and approve the connection in the browser.",
      },
    ],
  },
  {
    id: 'codex',
    name: 'Codex',
    logo: openai,
    steps: [
      { what: 'Run this in a terminal:', copy: `codex mcp add ${SLUG} --url ${address}` },
      instructions('AGENTS.md'),
      {
        what: 'Then run this, and approve the connection in the browser it opens:',
        copy: `codex mcp login ${SLUG}`,
      },
    ],
  },
  {
    id: 'other',
    name: 'Your agent',
    logo: openai,
    steps: [
      { what: 'Copy the address:', copy: address },
      { what: 'Add it where your agent lists its connectors or MCP servers, over HTTP.' },
      {
        what: 'Approve the connection in the browser when it asks. If the agent reads an instructions file, add this line to it:',
        copy: ASK_FIRST_LINE,
      },
    ],
  },
]

export const GUIDES = guidesFor()

export const guide = (id: AgentId) => GUIDES.find((g) => g.id === id)!

/** A connected agent's logo, by the name it reported when it signed in. */
export function logoFor(agent: string) {
  if (/^Claude/.test(agent)) return claude
  if (agent === 'Cursor') return cursor
  if (agent === 'VS Code') return vscode
  return openai
}

/**
 * An agent as a person says it, mid-sentence: an app by the name people know it by, and "your
 * agent" for a program that reported only a technical name, such as a proxy. An access key keeps
 * the name an admin gave it.
 */
export const agentInSentence = (a: { kind?: 'app' | 'key'; agent: string }) =>
  a.kind === 'key' ? a.agent : (friendlyAgentName(a.agent) ?? 'your agent')

/** The same at the start of a sentence, or alone as a name: "Your agent". */
export const agentName = (a: { kind?: 'app' | 'key'; agent: string }) => {
  const named = agentInSentence(a)
  return named === 'your agent' ? 'Your agent' : named
}

/**
 * The tools an agent can call, with what each does in plain words, and the kinds Settings groups
 * them under: Settings and the docs list the same.
 */
export { AGENT_TOOLS, toolGroups }

/** The tools a connected agent can call on connecting, as the live line names them. */
export const TOOL_NAMES = AGENT_TOOLS.map((t) => t.name)

/* ---------- What the live line says ---------- */

/** What usually goes wrong, shown after 2 minutes and when waiting stops. */
export const CHECKS = [
  'Paste the prompt into your agent and press Enter.',
  'Say yes when the agent asks to run the command.',
  'Approve the connection in the browser, or ask your agent how to sign in.',
  'If it says the server already exists, ask it to remove the old one and try again.',
]
