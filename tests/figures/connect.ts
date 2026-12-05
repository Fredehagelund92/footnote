/**
 * `npm run figures:connect`: Claude Code holds the figures MCP next to Footnote's, for the local
 * demo (tests/figures/README.md). After `footnote connect claude`, it runs `claude mcp add` for
 * the figures after a yes, in the folder the person ran it from (Claude Code's own default keeps
 * it for that folder), as `footnote connect claude` does (src/cli/connect.ts). When Claude Code is
 * not installed it prints the line to run once it is. It adds no key and needs none.
 */
import { spawn } from 'node:child_process'
import { createInterface } from 'node:readline/promises'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import { onPath, shown, type ConnectIo } from '../../src/cli/connect.ts'
import { SERVER_NAME } from './server.ts'

/** The stdio entry, by its full path: Claude Code starts it from wherever it runs. */
export const entry = fileURLToPath(new URL('./stdio.ts', import.meta.url))

/** The command that adds the figures to Claude Code: this Node, on the stdio entry. */
export const figuresAdd = (node: string, script = entry) => [
  'mcp',
  'add',
  SERVER_NAME,
  '--',
  node,
  script,
]

export type FiguresConnectResult =
  | { connected: true }
  | { connected: false; reason: 'not-installed' | 'declined' | 'failed' | 'no-terminal' }

/**
 * Adds the figures to Claude Code, after a yes (or `yes` given), in `folder`. Says the command it
 * runs before it runs it, and the line to run when it does not.
 */
export async function connectFigures(
  node: string,
  folder: string,
  io: ConnectIo,
  yes: boolean,
): Promise<FiguresConnectResult> {
  const argv = figuresAdd(node)
  const line = shown(argv)
  const claude = await onPath('claude', io.env)
  if (!claude) {
    io.say('Claude Code is not installed here: there is no claude command. Once it is, run:')
    io.say(`  ${line}`)
    return { connected: false, reason: 'not-installed' }
  }
  if (!yes) {
    if (!io.ask) {
      io.say('No terminal to say yes at: run npm run figures:connect -- --yes, or run this line:')
      io.say(`  ${line}`)
      return { connected: false, reason: 'no-terminal' }
    }
    io.say(`This adds the invented figures for the demo to Claude Code, for ${folder}:`)
    io.say(`  ${line}`)
    if ((await io.ask('Type yes to go on: ')).trim().toLowerCase() !== 'yes') {
      io.say('Nothing was changed.')
      return { connected: false, reason: 'declined' }
    }
  } else io.say(`Running: ${line}`)
  const status = await io.runProgram(claude, argv, folder)
  if (status !== 0) {
    io.say(
      `claude mcp add did not add it (exit status ${status}). If Claude Code has a server named ${SERVER_NAME} already, claude mcp remove ${SERVER_NAME} removes it; then run npm run figures:connect again.`,
    )
    return { connected: false, reason: 'failed' }
  }
  io.say(
    `Claude Code starts ${SERVER_NAME} from ${folder}: invented figures for the demo company, not real data. With footnote dev running and footnote connect claude done, ask it a question from tests/figures/README.md.`,
  )
  return { connected: true }
}

async function ask(question: string): Promise<string> {
  const rl = createInterface({ input: process.stdin, output: process.stderr })
  try {
    return await new Promise<string>((done) => {
      rl.once('close', () => done(''))
      rl.question(question).then(done, () => done(''))
    })
  } finally {
    rl.close()
  }
}

function runProgram(command: string, args: readonly string[], cwd: string): Promise<number> {
  return new Promise((done) => {
    const child = spawn(command, [...args], { cwd, stdio: 'inherit' })
    child.once('error', () => done(127))
    child.once('exit', (code) => done(code ?? 1))
  })
}

if (import.meta.main) {
  const { values } = parseArgs({ options: { yes: { type: 'boolean', default: false } } })
  const result = await connectFigures(
    process.execPath,
    // npm run starts in the checkout, and says where the person was in INIT_CWD.
    process.env.INIT_CWD || process.cwd(),
    {
      env: process.env,
      say: (line) => console.log(line),
      ...(process.stdin.isTTY ? { ask } : {}),
      runProgram,
    },
    values.yes,
  )
  process.exitCode = result.connected ? 0 : 1
}
