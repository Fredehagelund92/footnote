import { EventEmitter } from 'node:events'
import { chmod, mkdir, mkdtemp, rm, stat, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { run, type Io } from '../../src/cli/commands.ts'
import { claudeAdd, onPath } from '../../src/cli/connect.ts'
import { devFiles, serviceEnv } from '../../src/cli/dev.ts'
import {
  configDir,
  DEFAULT_PROVIDER,
  destinations,
  keepKey,
  keysFile,
  liveModels,
  liveProviders,
  missingKey,
  providerKeys,
  readKeys,
} from '../../src/cli/live.ts'
import { clusterIn } from '../../src/cli/postgres.ts'
import { browserCommand, readHidden } from '../../src/cli/terminal.ts'
import { defaultModel, modelProviders } from '../../src/server/modules/models/providers.ts'

/*
  footnote dev's finishing touches without a service: --live's model keys (asked for unseen, kept
  only after a yes, for this user only), footnote connect claude, the hidden question at the
  terminal, and the browser's opener. tests/embedded-postgres/dev.test.ts runs the parts for real.
*/

let scratch: string
beforeAll(async () => {
  scratch = await mkdtemp(join(tmpdir(), 'footnote-finishing-'))
})
afterAll(async () => {
  await rm(scratch, { recursive: true, force: true })
})

const KEY = 'sk-ant-api03-not-a-real-key-7f3a'

describe("--live's providers and keys", () => {
  it('asks for the variables the service reads, for the provider it uses when nothing says', () => {
    expect(DEFAULT_PROVIDER).toBe(defaultModel.provider)
    for (const [name, entry] of Object.entries(providerKeys)) {
      const served = modelProviders.find((p) => p.name === name)!
      expect(served, name).toBeDefined()
      expect({ key: entry.key, token: entry.token, address: entry.address }).toEqual({
        key: served.apiKeyEnv,
        token: served.authTokenEnv,
        address: served.baseUrlEnv,
      })
      expect(entry.operator).toBe(served.operator)
      expect(!!entry.keyOptional).toBe(!!served.keyOptionalWhenPrivate)
    }
  })

  it("finds the providers of the one-line start's models, and which has no key", () => {
    expect(liveProviders({})).toEqual(['anthropic'])
    expect(
      liveProviders({
        FOOTNOTE_MODEL: 'vercel-gateway:anthropic/claude-sonnet-5.5',
        FOOTNOTE_JUDGE_MODEL: 'openai:gpt-oss:20b',
      }),
    ).toEqual(['vercel-gateway', 'openai'])
    expect(missingKey({}, ['anthropic'])).toEqual({
      provider: 'anthropic',
      variable: 'ANTHROPIC_API_KEY',
      operator: 'Anthropic',
    })
    expect(missingKey({ ANTHROPIC_AUTH_TOKEN: 't' }, ['anthropic'])).toBeNull()
    // A server of its own may take no key; a provider footnote does not know is the service's.
    expect(missingKey({ OPENAI_BASE_URL: 'http://127.0.0.1:11434/v1' }, ['openai'])).toBeNull()
    expect(missingKey({}, ['someone-else'])).toBeNull()
    expect(
      destinations({ ANTHROPIC_BASE_URL: 'https://gw.example.com/v1' }, ['anthropic']),
    ).toEqual(['the server at gw.example.com'])
  })

  it("keeps a key in the person's own folder, for them only, beside the others", async () => {
    const env = { FOOTNOTE_CONFIG_DIR: join(scratch, 'config') }
    const file = keysFile(env)
    expect(file).toBe(join(scratch, 'config', 'model-keys.env'))
    await keepKey(file, 'VERCEL_AI_GATEWAY_API_KEY', 'vck-1')
    await keepKey(file, 'ANTHROPIC_API_KEY', KEY)
    expect(await readKeys(file)).toEqual({
      VERCEL_AI_GATEWAY_API_KEY: 'vck-1',
      ANTHROPIC_API_KEY: KEY,
    })
    if (process.platform !== 'win32') {
      expect((await stat(file)).mode & 0o777).toBe(0o600)
      expect((await stat(join(scratch, 'config'))).mode & 0o777).toBe(0o700)
    }
    // Only a provider's variables are read back, so the file cannot set anything else.
    await writeFile(file, `NODE_OPTIONS=--require ./evil.js\nANTHROPIC_API_KEY=${KEY}\n`)
    expect(await readKeys(file)).toEqual({ ANTHROPIC_API_KEY: KEY })
    await expect(keepKey(file, 'NODE_OPTIONS', 'x')).rejects.toThrow()
  })

  it("puts the settings in the person's system folders", () => {
    expect(configDir({}, 'darwin', '/Users/me')).toBe(
      '/Users/me/Library/Application Support/footnote',
    )
    expect(configDir({}, 'linux', '/home/me')).toBe('/home/me/.config/footnote')
    expect(configDir({ XDG_CONFIG_HOME: '/xdg' }, 'linux', '/home/me')).toBe('/xdg/footnote')
  })

  it('asks for a missing key unseen, and keeps it only after a yes', async () => {
    const env = { FOOTNOTE_CONFIG_DIR: join(scratch, 'ask') }
    const said: string[] = []
    const questions: string[] = []
    const live = await liveModels({
      env,
      say: (line) => said.push(line),
      secret: (question) => {
        questions.push(question)
        return Promise.resolve(`  ${KEY}\n`)
      },
      ask: (question) => {
        questions.push(question)
        return Promise.resolve('no')
      },
    })
    expect(live).toEqual({ env: { MODELS: 'live', ANTHROPIC_API_KEY: KEY }, to: ['Anthropic'] })
    expect(questions[0]).toBe(
      'footnote dev --live needs ANTHROPIC_API_KEY, the Anthropic key. Paste it here (it is not shown): ',
    )
    expect(said).toEqual(['ANTHROPIC_API_KEY is used for this run only.'])
    expect(await readKeys(keysFile(env))).toEqual({})

    const kept = await liveModels({
      env,
      say: (line) => said.push(line),
      secret: () => Promise.resolve(KEY),
      ask: () => Promise.resolve('yes'),
    })
    expect(kept).toMatchObject({ env: { ANTHROPIC_API_KEY: KEY } })
    expect(await readKeys(keysFile(env))).toEqual({ ANTHROPIC_API_KEY: KEY })
    // Kept, it is not asked for again; the shell's own key wins over the kept one.
    const again = await liveModels({ env, say: () => undefined })
    expect(again).toMatchObject({
      env: { ANTHROPIC_API_KEY: KEY },
      kept: { file: keysFile(env), variables: ['ANTHROPIC_API_KEY'] },
    })
    const shell = await liveModels({
      env: { ...env, ANTHROPIC_API_KEY: 'from-shell' },
      say: () => undefined,
    })
    expect(shell).toMatchObject({ env: { ANTHROPIC_API_KEY: 'from-shell' } })
    expect(shell).not.toHaveProperty('kept')
    // Nothing said carries the key.
    for (const line of [...said, ...questions]) expect(line).not.toContain(KEY)
  })

  it('refuses without a terminal, naming the variable, and with no key given', async () => {
    const env = { FOOTNOTE_CONFIG_DIR: join(scratch, 'none') }
    expect(await liveModels({ env, say: () => undefined })).toEqual({
      refused:
        'footnote dev --live needs ANTHROPIC_API_KEY, the Anthropic key, and there is no terminal to ask for it: set it in your shell or .env.local, or run footnote dev --live at a terminal.',
    })
    expect(
      await liveModels({ env, say: () => undefined, secret: () => Promise.resolve('') }),
    ).toEqual({
      refused: 'No key was given, so nothing was started. ANTHROPIC_API_KEY is not set.',
    })
  })

  it("gives the service the real models' variables only with --live", () => {
    const wiring = {
      checkout: '/work/footnote',
      cluster: clusterIn('/work/footnote'),
      ports: { service: 3100, web: 5200 },
      database: {
        api: 'postgres://a@127.0.0.1:1/footnote',
        serve: 'postgres://s@127.0.0.1:1/footnote',
      },
    }
    const shell = {
      ANTHROPIC_API_KEY: KEY,
      FOOTNOTE_MODEL: 'anthropic:claude-haiku-4-5',
      MODELS: 'live',
    }
    const scripted = serviceEnv(shell, wiring)
    expect(scripted.MODELS).toBe('mock')
    expect(scripted).not.toHaveProperty('ANTHROPIC_API_KEY')
    expect(scripted).not.toHaveProperty('FOOTNOTE_MODEL')
    const live = serviceEnv(shell, wiring, {
      env: { MODELS: 'live', ANTHROPIC_API_KEY: KEY, FOOTNOTE_MODEL: 'anthropic:claude-haiku-4-5' },
      to: ['Anthropic'],
    })
    expect(live).toMatchObject({
      MODELS: 'live',
      ANTHROPIC_API_KEY: KEY,
      FOOTNOTE_MODEL: 'anthropic:claude-haiku-4-5',
    })
  })

  it('refuses footnote dev --live without a terminal before anything starts, never printing a key', async () => {
    const checkout = await mkdtemp(join(scratch, 'checkout-'))
    const out: string[] = []
    const code = await run(['dev', '--live'], {
      stdout: (text) => out.push(text),
      stderr: (text) => out.push(text),
      env: { FOOTNOTE_CONFIG_DIR: join(scratch, 'empty'), OPENAI_API_KEY: KEY },
      checkout,
    })
    expect(code).toBe(1)
    expect(out.join('')).toContain('footnote dev --live needs ANTHROPIC_API_KEY')
    expect(out.join('')).not.toContain(KEY)
    await expect(stat(devFiles(clusterIn(checkout)).owner)).rejects.toThrow()
  })

  it('takes --live and --no-open with dev only', async () => {
    const out: string[] = []
    const io: Io = { stdout: () => undefined, stderr: (text) => out.push(text), env: {} }
    expect(await run(['status', '--live'], io)).toBe(2)
    expect(out.join('')).toContain('--live and --no-open go with dev')
  })
})

describe('footnote connect claude', () => {
  async function setUp(options: { claude: boolean; ports?: boolean }) {
    const checkout = await mkdtemp(join(scratch, 'connect-'))
    const bin = join(checkout, 'bin')
    await mkdir(bin)
    if (options.claude) {
      await writeFile(join(bin, 'claude'), '#!/bin/sh\nexit 0\n')
      await chmod(join(bin, 'claude'), 0o755)
    }
    if (options.ports !== false) {
      await mkdir(clusterIn(checkout).home, { recursive: true })
      await writeFile(devFiles(clusterIn(checkout)).settings, '{"service":3104,"web":5204}\n')
    }
    const ran: { command: string; args: readonly string[]; cwd: string }[] = []
    const out: string[] = []
    const io = (answer?: string, status = 0): Io => ({
      stdout: (text) => out.push(text),
      stderr: (text) => out.push(text),
      env: { PATH: bin, INIT_CWD: '/work/my-project' },
      checkout,
      ...(answer === undefined ? {} : { ask: () => Promise.resolve(answer) }),
      runProgram: (command, args, cwd) => {
        ran.push({ command, args, cwd })
        return Promise.resolve(status)
      },
    })
    return { bin, ran, out, io }
  }
  const address = 'http://localhost:3104/mcp'

  it("adds this checkout's doorway to Claude Code after a yes, in the folder footnote was run from", async () => {
    const { bin, ran, out, io } = await setUp({ claude: true })
    expect(await run(['connect', 'claude'], io('yes'))).toBe(0)
    expect(ran).toEqual([
      { command: join(bin, 'claude'), args: claudeAdd(address), cwd: '/work/my-project' },
    ])
    expect(claudeAdd(address)).toEqual(['mcp', 'add', '--transport', 'http', 'footnote', address])
    expect(out.join('')).toContain(`claude mcp add --transport http footnote ${address}`)
    expect(out.join('')).toContain(`Claude Code connects to ${address} from /work/my-project.`)
  })

  it('changes nothing without a yes, and asks for one at a terminal or --yes', async () => {
    const declined = await setUp({ claude: true })
    expect(await run(['connect', 'claude'], declined.io('no'))).toBe(1)
    expect(declined.ran).toEqual([])
    expect(declined.out.join('')).toContain('Nothing was changed.')

    const script = await setUp({ claude: true })
    expect(await run(['connect', 'claude'], script.io())).toBe(2)
    expect(script.ran).toEqual([])
    expect(script.out.join('')).toContain('run it at a terminal to say yes, or pass --yes')
    expect(await run(['connect', 'claude', '--yes'], script.io())).toBe(0)
    expect(script.ran).toHaveLength(1)
  })

  it('prints the line to run when Claude Code is not installed', async () => {
    const { ran, out, io } = await setUp({ claude: false })
    expect(await run(['connect', 'claude', '--yes'], io())).toBe(1)
    expect(ran).toEqual([])
    expect(out.join('')).toContain('Claude Code is not installed here')
    expect(out.join('')).toContain(`  claude mcp add --transport http footnote ${address}`)
  })

  it("says what to do when claude refuses, and when footnote dev has not chosen this checkout's ports", async () => {
    const refused = await setUp({ claude: true })
    expect(await run(['connect', 'claude', '--yes'], refused.io(undefined, 1))).toBe(1)
    expect(refused.out.join('')).toContain('claude mcp remove footnote removes it')

    const fresh = await setUp({ claude: true, ports: false })
    expect(await run(['connect', 'claude', '--yes'], fresh.io())).toBe(1)
    expect(fresh.out.join('')).toContain('footnote dev has not run in this checkout yet')
    expect(await run(['connect', 'cursor'], fresh.io())).toBe(2)
  })

  it('finds a program on the PATH only when it may run', async () => {
    const { bin } = await setUp({ claude: true })
    await writeFile(join(bin, 'plain'), 'not a program')
    expect(await onPath('claude', { PATH: bin }, 'linux')).toBe(join(bin, 'claude'))
    expect(await onPath('plain', { PATH: bin }, 'linux')).toBeNull()
    expect(await onPath('claude', {}, 'linux')).toBeNull()
  })
})

/** A terminal's input that a test types into. */
class Keys extends EventEmitter {
  raw: boolean[] = []
  setRawMode(mode: boolean) {
    this.raw.push(mode)
    return this
  }
  setEncoding() {
    return this
  }
  resume() {
    return this
  }
  pause() {
    return this
  }
  type(text: string) {
    this.emit('data', text)
  }
}

describe('the hidden question', () => {
  it('shows the question and nothing of what is typed, then leaves the terminal as it was', async () => {
    const keys = new Keys()
    const shown: string[] = []
    const answer = readHidden('Key: ', keys, { write: (text: string) => shown.push(text) })
    keys.type('sk-an')
    keys.type('t-x\u007f1')
    keys.type('\r')
    expect(await answer).toBe('sk-ant-1')
    expect(shown).toEqual(['Key: ', '\n'])
    expect(keys.raw).toEqual([true, false])
    expect(keys.listenerCount('data')).toBe(0)
  })

  it("takes a paste whole without its terminal's brackets, and gives nothing at Ctrl+C", async () => {
    const paste = new Keys()
    const pasted = readHidden('Key: ', paste, { write: () => undefined })
    paste.type(`\u001b[200~${KEY}\u001b[201~\r`)
    expect(await pasted).toBe(KEY)

    const cancel = new Keys()
    const cancelled = readHidden('Key: ', cancel, { write: () => undefined })
    cancel.type('sk-\u0003')
    expect(await cancelled).toBe('')
  })
})

describe("the browser's opener", () => {
  it("passes the address as one argument to each system's opener, through no shell", () => {
    const url = 'http://localhost:5173/'
    expect(browserCommand(url, 'darwin')).toEqual({ command: 'open', args: [url] })
    expect(browserCommand(url, 'linux')).toEqual({ command: 'xdg-open', args: [url] })
    expect(browserCommand(url, 'win32')).toEqual({
      command: 'rundll32',
      args: ['url.dll,FileProtocolHandler', url],
    })
  })
})
