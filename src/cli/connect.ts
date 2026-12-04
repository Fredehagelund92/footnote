/**
 * `footnote connect claude`: Claude Code connects to the agents' doorway of this checkout's
 * footnote dev, at the address the checkout keeps. It runs `claude mcp add` after a yes, in the
 * folder the person ran footnote from (Claude Code's own default keeps it for that folder), and
 * when Claude Code is not installed it prints the line to run once it is. It adds no key: Claude
 * Code signs in through the doorway the first time it is used.
 */
import { constants } from 'node:fs'
import { access } from 'node:fs/promises'
import { delimiter, join } from 'node:path'

/** The name Claude Code knows the doorway by. */
export const SERVER_NAME = 'footnote'

/** The command that adds the doorway at `address` to Claude Code. */
export const claudeAdd = (address: string) => [
  'mcp',
  'add',
  '--transport',
  'http',
  SERVER_NAME,
  address,
]

/** The command as a person types it. */
export const shown = (argv: readonly string[]) => ['claude', ...argv].join(' ')

/** The program `name` on the PATH, or null: what the shell would run. */
export async function onPath(
  name: string,
  env: Record<string, string | undefined>,
  platform: string = process.platform,
): Promise<string | null> {
  const endings =
    platform === 'win32'
      ? (env.PATHEXT ?? '.EXE;.CMD;.BAT').split(';').map((e) => e.toLowerCase())
      : ['']
  for (const folder of (env.PATH ?? '').split(delimiter).filter(Boolean))
    for (const ending of endings) {
      const file = join(folder, name + ending)
      try {
        await access(file, platform === 'win32' ? constants.F_OK : constants.X_OK)
        return file
      } catch {
        // Not here.
      }
    }
  return null
}

export type ConnectIo = {
  env: Record<string, string | undefined>
  say(line: string): void
  /** Asks the person at the terminal; absent without one. */
  ask?(question: string): Promise<string>
  /** Runs a program with the terminal as its own, in `cwd`, and gives its exit status. */
  runProgram(command: string, args: readonly string[], cwd: string): Promise<number>
}

export type ConnectResult =
  | { connected: true; address: string }
  | { connected: false; address: string; reason: 'not-installed' | 'declined' | 'failed' }
  /** No terminal to say yes at, and no --yes. */
  | { connected: false; address: string; reason: 'no-terminal' }

/**
 * Adds this checkout's doorway to Claude Code, after a yes (or `yes` given), in `folder`. Says the
 * command it runs before it runs it, and the line to run when it does not.
 */
export async function connectClaude(
  address: string,
  folder: string,
  io: ConnectIo,
  yes: boolean,
): Promise<ConnectResult> {
  const argv = claudeAdd(address)
  const line = shown(argv)
  const claude = await onPath('claude', io.env)
  if (!claude) {
    io.say(`Claude Code is not installed here: there is no claude command. Once it is, run:`)
    io.say(`  ${line}`)
    return { connected: false, address, reason: 'not-installed' }
  }
  if (!yes) {
    if (!io.ask) return { connected: false, address, reason: 'no-terminal' }
    io.say(`This adds the agents' doorway of this checkout to Claude Code, for ${folder}:`)
    io.say(`  ${line}`)
    if ((await io.ask('Type yes to go on: ')).trim().toLowerCase() !== 'yes') {
      io.say('Nothing was changed.')
      return { connected: false, address, reason: 'declined' }
    }
  } else io.say(`Running: ${line}`)
  const status = await io.runProgram(claude, argv, folder)
  if (status !== 0) {
    io.say(
      `claude mcp add did not add it (exit status ${status}). If Claude Code has a server named ${SERVER_NAME} already, claude mcp remove ${SERVER_NAME} removes it; then run footnote connect claude again.`,
    )
    return { connected: false, address, reason: 'failed' }
  }
  io.say(
    `Claude Code connects to ${address} from ${folder}. The first time it uses ${SERVER_NAME}, it asks you to sign in (/mcp in Claude Code).`,
  )
  return { connected: true, address }
}
