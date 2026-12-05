import { chmod, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { connectFigures, entry, figuresAdd } from './connect.ts'

/* `npm run figures:connect` (tests/figures/connect.ts), with a claude of its own on the PATH. */

let bin: string
beforeAll(async () => {
  bin = await mkdtemp(join(tmpdir(), 'figures-connect-'))
  await writeFile(join(bin, 'claude'), '#!/bin/sh\nexit 0\n')
  await chmod(join(bin, 'claude'), 0o755)
})
afterAll(() => rm(bin, { recursive: true, force: true }))

function io(env: Record<string, string>, answer?: string, status = 0) {
  const said: string[] = []
  const ran: { command: string; args: readonly string[]; cwd: string }[] = []
  return {
    said,
    ran,
    io: {
      env,
      say: (line: string) => said.push(line),
      ...(answer === undefined ? {} : { ask: () => Promise.resolve(answer) }),
      runProgram: (command: string, args: readonly string[], cwd: string) => {
        ran.push({ command, args, cwd })
        return Promise.resolve(status)
      },
    },
  }
}

const line = `claude mcp add larchwood-figures -- /usr/bin/node ${entry}`

describe('figures:connect', () => {
  it('adds the stdio entry by its full path, with the Node that ran it', () => {
    expect(figuresAdd('/usr/bin/node')).toEqual([
      'mcp',
      'add',
      'larchwood-figures',
      '--',
      '/usr/bin/node',
      entry,
    ])
    expect(entry).toMatch(/tests\/figures\/stdio\.ts$/)
  })

  it('says the line and runs it in the folder after a yes', async () => {
    const run = io({ PATH: bin }, 'yes')
    expect(await connectFigures('/usr/bin/node', '/work', run.io, false)).toEqual({
      connected: true,
    })
    expect(run.said).toContain(`  ${line}`)
    expect(run.ran).toEqual([
      { command: join(bin, 'claude'), args: figuresAdd('/usr/bin/node'), cwd: '/work' },
    ])
    expect(run.said.at(-1)).toMatch(/not real data/)
  })

  it('changes nothing without a yes', async () => {
    const declined = io({ PATH: bin }, 'no')
    expect(await connectFigures('/usr/bin/node', '/work', declined.io, false)).toEqual({
      connected: false,
      reason: 'declined',
    })
    expect(declined.ran).toEqual([])
    const noTerminal = io({ PATH: bin })
    expect(await connectFigures('/usr/bin/node', '/work', noTerminal.io, false)).toEqual({
      connected: false,
      reason: 'no-terminal',
    })
    expect(noTerminal.said).toContain(`  ${line}`)
    expect(noTerminal.ran).toEqual([])
  })

  it('prints the line when Claude Code is not installed', async () => {
    const run = io({ PATH: '/nowhere' }, 'yes')
    expect(await connectFigures('/usr/bin/node', '/work', run.io, true)).toEqual({
      connected: false,
      reason: 'not-installed',
    })
    expect(run.said).toEqual([
      'Claude Code is not installed here: there is no claude command. Once it is, run:',
      `  ${line}`,
    ])
  })

  it('says how to retry when claude mcp add fails', async () => {
    const run = io({ PATH: bin }, undefined, 1)
    expect(await connectFigures('/usr/bin/node', '/work', run.io, true)).toEqual({
      connected: false,
      reason: 'failed',
    })
    expect(run.said.at(-1)).toMatch(/claude mcp remove larchwood-figures/)
  })
})
