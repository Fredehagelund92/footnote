import { storageKey } from '@/lib/brand'

// The agents Connect an agent has a switch for, in the order it shows them, and which one the
// person said is theirs: the Connect your AI bar and the page share it, so Steps opens on it.
// Each one's steps were checked against its maker's own help page (docs/help/connect-an-agent.md).

export type Client = 'claude-app' | 'claude-code' | 'cursor' | 'chatgpt' | 'other'

export type ClientInfo = {
  id: Client
  /** Its name in the switch and the menu. */
  name: string
  /** What the bar's copy hands it: the prompt a coding agent runs, or the address an app takes. */
  copies: 'prompt' | 'address'
  /** The name the agent reports when it signs in, which the live line waits for. */
  agent: string
}

export const CLIENTS: readonly ClientInfo[] = [
  { id: 'claude-app', name: 'Claude', copies: 'address', agent: 'Claude' },
  { id: 'claude-code', name: 'Claude Code', copies: 'prompt', agent: 'Claude Code' },
  { id: 'cursor', name: 'Cursor', copies: 'prompt', agent: 'Cursor' },
  { id: 'chatgpt', name: 'ChatGPT', copies: 'address', agent: 'ChatGPT' },
  { id: 'other', name: 'Other agents', copies: 'prompt', agent: 'Codex' },
]

export const isClient = (v: unknown): v is Client => CLIENTS.some((c) => c.id === v)

const KEY = storageKey('connect-client')

/** The agent the person chose last on this device, or Claude's app. */
export function readClient(): Client {
  try {
    const v = localStorage.getItem(KEY)
    return isClient(v) ? v : 'claude-app'
  } catch {
    return 'claude-app'
  }
}

export function saveClient(c: Client) {
  try {
    localStorage.setItem(KEY, c)
  } catch {
    // Remembering the choice is a convenience only.
  }
}
