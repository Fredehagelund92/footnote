// Connecting an agent, as the page sees it. After a copy or a quick link the page looks every
// 3 seconds whether an agent signed in; after 2 minutes it shows what usually goes wrong, and after
// 10 minutes it stops waiting until Keep waiting. In the demo an agent signs in 8 seconds after the
// copy (the mock binding plays it), and its review flag ?connect= shows each state.

import type { AgentKind, AgentToolName } from '@domain/agents'
import { friendlyAgentName } from '@domain/app-family'
import type { Policy } from './policies'

export const CHECK_MS = 3_000
export const HINT_MS = 120_000
export const STOP_MS = 600_000
/** When the demo's agent signs in after a copy (the mock binding); the page sees it at the next check. */
export const MOCK_SIGN_IN_MS = 8_000

/** What the demo adds to Connected, so nobody takes its pretend agent for a real one. */
export const DEMO_AGENT_NOTE = 'A pretend agent signed in.'

export type LivePhase = 'idle' | 'waiting' | 'hint' | 'connected' | 'timeout' | 'declined'
export const LIVE_PHASES: LivePhase[] = [
  'idle',
  'waiting',
  'hint',
  'connected',
  'timeout',
  'declined',
]

/** The first check at or after a moment: what the page knows lags what happened by up to one check. */
export const seenAt = (ms: number) => Math.ceil(ms / CHECK_MS) * CHECK_MS

/** Where a wait stands, `elapsed` after it began; `signIn` is when the agent signed in, if it does. */
export function phaseAt(elapsed: number, signIn?: number): Exclude<LivePhase, 'idle' | 'declined'> {
  if (signIn !== undefined && signIn < STOP_MS && elapsed >= seenAt(signIn)) return 'connected'
  if (elapsed >= STOP_MS) return 'timeout'
  if (elapsed >= HINT_MS) return 'hint'
  return 'waiting'
}

/** The agents the page has steps for. */
export type AgentId =
  'claude-code' | 'claude-app' | 'cursor' | 'vscode' | 'codex' | 'chatgpt' | 'other'

/* ---------- What the live line says ---------- */

/** How a wait began: it decides which agent the demo signs in, and what the live line says to do. */
export type Via = 'prompt' | AgentId

export const WAIT_HINT: Record<Via, string> = {
  prompt:
    'Paste the prompt into your agent, then approve the connection in the browser when it asks.',
  'claude-code':
    'Run the command in a terminal, then type /mcp in Claude Code and choose the server.',
  'claude-app':
    'In Claude, open Customize, then Connectors, and add a custom connector with the address.',
  cursor: 'Install it in Cursor, then approve the connection in the browser.',
  vscode: 'Install it in VS Code, then approve the connection in the browser.',
  codex: 'Run the two commands in a terminal, then approve the connection in the browser.',
  chatgpt: 'In ChatGPT, open Plugins and add a custom MCP server with the address.',
  other: 'Add the address to your agent, then approve the connection in the browser.',
}

/**
 * The live line's two lines, per state. Connected names the agent as it reported itself, and the
 * person. Before a wait begins it says how many agents are connected already (`connected`, the
 * ones Connected agents lists for this person), so it never says Not connected yet above them.
 */
export function liveCopy(
  phase: LivePhase,
  via: Via,
  agent: string,
  me: string,
  connected = 0,
): { title: string; body?: string } {
  switch (phase) {
    case 'idle':
      return connected > 0
        ? {
            title: connected === 1 ? '1 agent is connected' : `${connected} agents are connected`,
            body: 'To connect another, follow its steps. This page says Connected when it signs in.',
          }
        : {
            title: 'Not connected yet',
            body: 'Once your agent signs in, this page says Connected. It looks every few seconds.',
          }
    case 'waiting':
      return { title: 'Waiting for your agent to connect…', body: WAIT_HINT[via] }
    case 'hint':
      return {
        title: 'Still waiting. Nothing has signed in yet.',
        body: 'It keeps waiting for a few more minutes. What usually helps:',
      }
    case 'connected':
      return { title: `Connected: ${friendlyAgentName(agent) ?? 'your agent'}, ${me}` }
    case 'timeout':
      return {
        title: 'Stopped waiting after 10 minutes. Nothing has signed in.',
        body: 'What usually helps, before you keep waiting:',
      }
    case 'declined':
      return {
        title: 'The connection was declined in the browser. Nothing is connected.',
        body: 'Try again, and choose Allow when the browser asks.',
      }
  }
}

/* ---------- The connected agents, shared by the page, the dialog and the live line ---------- */

/**
 * One row of Connected agents: an agent, by its name (FR-420). An app a person signed in with acts
 * for them (`who`); an access key an admin made names no person, and `who` is who made it. Each of
 * `tools` is switched on or off for this agent by an admin (`on`), and the agent may have it at all
 * (`allowed`) only when the person allowed it at connection and, for the draft tools, it is no
 * access key. A tool works only when both hold. `used` is Never for a key no agent used yet.
 */
export type Connected = {
  /** The agent's own id: one per app and person, or per access key. */
  id: string
  kind: AgentKind
  agent: string
  who: string
  /** Where an app came from, as a host; absent for an access key. */
  host?: string
  since: string
  used: string
  fresh?: boolean
  tools: { tool: AgentToolName; on: boolean; allowed: boolean }[]
  /** Who last switched a tool, and on what day; absent while every switch is as it started. */
  setBy?: { name: string; on: string }
  /** Its suggestions in the last 30 days, and the latest few. */
  sent: number
  recent: { id: string; title: string; state: string; on: string }[]
  /** Where it publishes without review: its policies that are on (FR-421). Never for a key. */
  policies: Policy[]
}

/** What an access key is called when it has no name of its own. */
export const ACCESS_KEY = 'Access key'

/** Which tools are on for every agent (Tools and access keys), by name; a tool not named is on. */
type Workspace = Readonly<Record<string, boolean>>

/** The tools an agent may call now: switched on, allowed, and not off for every agent (`workspace`). */
export const toolsOn = (r: Pick<Connected, 'tools'>, workspace: Workspace) =>
  r.tools.filter((t) => t.on && t.allowed && workspace[t.tool] !== false).map((t) => t.tool)

/** What an agent's row says of its tools: "All 7 tools", "6 of 7 tools" or "Off". */
export function toolsLine(r: Pick<Connected, 'tools'>, workspace: Workspace) {
  const on = toolsOn(r, workspace).length
  const all = r.tools.filter((t) => t.allowed).length
  return on === 0 ? 'Off' : on === all ? `All ${all} tools` : `${on} of ${all} tools`
}

/** What an agent's Details say over its list of tools: "5 of 7 on", counting every tool it lists. */
export const toolsCount = (r: Pick<Connected, 'tools'>, workspace: Workspace) =>
  `${toolsOn(r, workspace).length} of ${r.tools.length} on`

/** When a row was last used, as its line ends: "Last used: Today", or "Never used" for a new key. */
export const usedLine = (r: Pick<Connected, 'used'>) =>
  r.used === 'Never' ? 'Never used' : `Last used: ${r.used}`

/** What Connected agents says above its rows: "3 agents people have connected, and 1 access key." */
export function connectedLine(rows: readonly Connected[]) {
  const keys = rows.filter((r) => r.kind === 'key').length
  const agents = rows.length - keys
  const parts = [
    ...(agents ? [`${agents} ${agents === 1 ? 'agent' : 'agents'} people have connected`] : []),
    ...(keys ? [`${keys} access ${keys === 1 ? 'key' : 'keys'}`] : []),
  ]
  const line = parts.join(', and ')
  return line ? `${line.charAt(0).toUpperCase()}${line.slice(1)}.` : 'None yet.'
}

/** What Connected agents says above the rows of someone who isn't an admin: only their own. */
export function ownLine(rows: readonly Connected[]) {
  const n = rows.length
  if (!n) return 'None yet. An agent you connect shows here.'
  return `${n === 1 ? '1 agent' : `${n} agents`} you connected. Only you and the admins see ${n === 1 ? 'it' : 'them'}.`
}

/** The hint beside Create an access key: how many there are, and where they are listed. */
export function keysHint(rows: readonly Connected[]) {
  const keys = rows.filter((r) => r.kind === 'key').length
  return keys ? `${keys} ${keys === 1 ? 'key' : 'keys'}, in Connected agents above.` : 'None yet.'
}
