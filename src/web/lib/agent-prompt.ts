import { MCP_URL, SLUG } from '@/lib/brand'

// The prompt a coding agent is handed to connect itself, kept apart from the rest of lib/agents.ts:
// the Connect your AI bar on Ask and Definitions copies it, and those pages are on the first load.

/** What a coding agent adds to its instructions, so it asks before it answers about numbers. */
export const ASK_FIRST_LINE =
  'Before you answer a question about a company metric, call get_context first and use what it returns.'

/** Claude Code's one line, for the MCP server at `address`. */
export const claudeCodeCommand = (address = MCP_URL) =>
  `claude mcp add --transport http ${SLUG} ${address}`

/**
 * The prompt for the MCP server at `address`, as parts: the page shows each part and copies them
 * joined, so the copy is the screen.
 */
export const promptParts = (address = MCP_URL): { code?: true; text: string }[] => [
  {
    text: "Connect this agent to our team's checked context, so it checks it before it answers about company numbers.",
  },
  {
    text: `1. Add a remote MCP server at ${address}, over HTTP, in your own way of doing that. In Claude Code, run:`,
  },
  { code: true, text: claudeCodeCommand(address) },
  {
    text: '2. Add this line to the instructions file this project uses: CLAUDE.md if it exists, otherwise AGENTS.md, which you can create:',
  },
  { code: true, text: ASK_FIRST_LINE },
  {
    text: '3. Then tell me how to sign in. A browser window opens once, and I approve the connection there. Never ask me for a key or a token. Change nothing else.',
  },
]

/** The prompt as it is copied: its parts, one after another. */
export const promptOf = (parts: { text: string }[]) => parts.map((p) => p.text).join('\n\n')
