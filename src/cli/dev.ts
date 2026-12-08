/**
 * `footnote dev`: the demo from this checkout's source, on this checkout's own PostgreSQL, in one
 * terminal. Each part starts only once the one before it has answered: preflight, PostgreSQL, the
 * database (db/prepare.ts, in this process), the service (`node --watch`), the web app (Vite in
 * http mode), and then the real question (`footnote check`). It says ready only after the check.
 *
 * The service and Vite are this command's own children: each in a process group of its own, so a
 * Ctrl+C in the terminal reaches footnote alone, which then stops them in order. Their output goes
 * to a log each in .footnote/dev, which this command prints with a label per line, and which
 * `footnote logs` reads. A run's record (dev.owner.json) names every process it started by id,
 * start time and command, so `footnote down` and the next run stop only those, even after a crash.
 * It never touches a port, process or database it did not make: a taken port is named, never
 * freed.
 */
import { type ChildProcess, execFile, spawn } from 'node:child_process'
import { link, mkdir, open, rm, stat, writeFile } from 'node:fs/promises'
import { connect } from 'node:net'
import { join } from 'node:path'
import { promisify } from 'node:util'
import { check, type CheckResult, demoPerson } from './check.ts'
import { addresses, type Prepared, prepareDatabase, rolePasswords } from './dev-database.ts'
import { cubeLine, nodeLine, packagesLine } from './doctor.ts'
import type { Live } from './live.ts'
import {
  type Build,
  type Cluster,
  ensurePrograms,
  findPrograms,
  inspect,
  isOwned,
  portFree,
  PostgresError,
  processInfo,
  readJson,
  readPassword,
  start,
  stop,
  tail,
  writeJson,
} from './postgres.ts'

const run = promisify(execFile)

export type Part = 'service' | 'web'

/** A process a run started: its id, its start time and a mark on its command line. */
export type Owned = { pid: number; started: string; marker: string }

export type DevRecord = {
  /** The footnote dev command itself. */
  pid: number
  started: string
  ports: Ports
  /** This run started PostgreSQL, and so stops it. */
  postgres: boolean
  children: Partial<Record<Part, Owned>>
}

export type Ports = { service: number; web: number }

export type DevFiles = {
  /** The ports this checkout keeps: dev.json. */
  settings: string
  /** Who runs, while it runs: dev.owner.json. */
  owner: string
  logs: Record<Part, string>
}

export function devFiles(cluster: Cluster): DevFiles {
  return {
    settings: join(cluster.home, 'dev.json'),
    owner: join(cluster.home, 'dev.owner.json'),
    logs: { service: join(cluster.home, 'service.log'), web: join(cluster.home, 'web.log') },
  }
}

export const names: Record<Part, string> = { service: 'the service', web: 'the web app' }

// ---------------------------------------------------------------------------------------------
// Ports.

/** The ports people know first, then a range of this checkout's own. */
const DEFAULTS: Ports = { service: 3000, web: 5173 }

/**
 * Nothing answers at the port on this computer, on IPv4 or IPv6: people open `localhost`, which
 * may reach either.
 */
export async function portOpen(port: number): Promise<boolean> {
  if (!(await portFree(port))) return false
  return new Promise<boolean>((done) => {
    const socket = connect({ port, host: '::1' })
    socket.setTimeout(1_000)
    socket.once('connect', () => {
      socket.destroy()
      done(false)
    })
    socket.once('timeout', () => {
      socket.destroy()
      done(true)
    })
    socket.once('error', () => done(true))
  })
}

/** The first port that is open from the default, then from this checkout's own place in a range. */
async function choose(part: Part, cluster: Cluster, avoid: number[]): Promise<number> {
  const offset = Number.parseInt(cluster.marker.slice(-4), 16) % 800
  const from = { service: 3100, web: 5200 }[part] + offset
  for (const port of [DEFAULTS[part], ...Array.from({ length: 50 }, (_, i) => from + i)])
    if (!avoid.includes(port) && (await portOpen(port))) return port
  throw new PostgresError(
    `No port from ${from} to ${from + 49} is free for ${names[part]}: keep one with footnote dev --${part}-port <port>.`,
  )
}

const portTaken = (part: Part, port: number) =>
  `Port ${port}, which this checkout keeps for ${names[part]}, is in use by another program. footnote did not start it and will not stop it. Free it (${process.platform === 'win32' ? `netstat -ano | findstr :${port}` : `lsof -nP -iTCP:${port} -sTCP:LISTEN`} shows which program has it), or keep another: footnote dev --${part}-port <port>.`

/**
 * The ports this checkout keeps for the service and the web app: the ones given, else the ones it
 * kept, else the first open ones, kept from now on. A kept port another program holds is named.
 */
export async function devPorts(
  cluster: Cluster,
  given: Partial<Ports> = {},
): Promise<{ ports: Ports; kept: boolean }> {
  const files = devFiles(cluster)
  const kept = await readJson<Partial<Ports>>(files.settings)
  const ports = { ...kept, ...given }
  for (const part of ['service', 'web'] as const) {
    const port = ports[part]
    if (port === undefined) continue
    if (!(await portOpen(port))) throw new PostgresError(portTaken(part, port))
  }
  ports.service ??= await choose('service', cluster, [ports.web ?? 0])
  ports.web ??= await choose('web', cluster, [ports.service])
  if (ports.service === ports.web)
    throw new PostgresError(`The service and the web app cannot share port ${ports.web}.`)
  const chosen = ports as Ports
  if (kept?.service !== chosen.service || kept.web !== chosen.web)
    await writeJson(files.settings, chosen)
  return { ports: chosen, kept: kept?.service === chosen.service && kept.web === chosen.web }
}

// ---------------------------------------------------------------------------------------------
// The children's settings.

/**
 * Settings of the person's shell (or .env.local) that would point a part elsewhere: a database,
 * a port, a model provider and its key, another sign-in or other definitions. footnote dev sets
 * its own, so none of these reaches the service or the web app.
 */
const OWN =
  /^(PG|DATABASE_URL|MCP_|CUBE_|SEED_|E2E_|ANTHROPIC_|OPENAI_|VERCEL_AI_GATEWAY_|VITE_)|^(TEST_DATABASE_URL|MODELS|NODE_ENV|HOST|PORT)$/
/**
 * footnote's own settings it passes on: the product's name and the install's label, and the lab
 * switch that tells agents drivers, which `off` keeps this demo from (see `serviceEnv`).
 */
const PASSED = new Set([
  'FOOTNOTE_PRODUCT_NAME',
  'FOOTNOTE_PROFILE_LABEL',
  'FOOTNOTE_SUPPORT_EMAIL',
  'FOOTNOTE_LAB_DRIVERS',
])

function passedOn(env: Record<string, string | undefined>): Record<string, string> {
  const kept: Record<string, string> = {}
  for (const [key, value] of Object.entries(env))
    if (value !== undefined && !OWN.test(key) && (!key.startsWith('FOOTNOTE_') || PASSED.has(key)))
      kept[key] = value
  return kept
}

export type Wiring = {
  checkout: string
  cluster: Cluster
  ports: Ports
  database: { api: string; serve: string }
}

/**
 * The service's settings: the demo, this checkout's ports and database, and scripted models, or
 * with --live the real ones and their keys.
 */
export function serviceEnv(
  env: Record<string, string | undefined>,
  wiring: Wiring,
  live: Live | null = null,
) {
  const { home } = wiring.cluster
  return {
    ...passedOn(env),
    // This is the demo, where agents are told drivers unless the shell says `off`; the service runs
    // as development here, so it is never refused.
    FOOTNOTE_LAB_DRIVERS: env.FOOTNOTE_LAB_DRIVERS || 'on',
    NODE_ENV: 'development',
    HOST: '127.0.0.1',
    PORT: String(wiring.ports.service),
    DATABASE_URL: wiring.database.api,
    DATABASE_URL_SERVE: wiring.database.serve,
    MCP_RESOURCE_URL: `http://localhost:${wiring.ports.service}/mcp`,
    FOOTNOTE_WEB_ORIGINS: `http://localhost:${wiring.ports.web},http://127.0.0.1:${wiring.ports.web}`,
    MODELS: 'mock',
    CUBE_MODEL_DIR: join(wiring.checkout, 'db', 'seed', 'cube'),
    MCP_DEV_KEY_FILE: join(home, 'mcp-dev-key.pem'),
    FOOTNOTE_OAUTH_SIGNING_KEY_FILE: join(home, 'oauth-key.pem'),
    FOOTNOTE_SECRETS_DIR: join(home, 'secrets'),
    ...live?.env,
  }
}

/** The web app's settings: http mode, forwarding /api/v1 to this checkout's service. */
export function webEnv(env: Record<string, string | undefined>, ports: Ports) {
  return {
    ...passedOn(env),
    VITE_API_MODE: 'http',
    FOOTNOTE_API_URL: `http://127.0.0.1:${ports.service}`,
  }
}

/**
 * Each part's command, and the mark its command line carries: the absolute path of the script it
 * runs, which names this checkout.
 */
export function commands(
  checkout: string,
  ports: Ports,
): Record<Part, { argv: string[]; marker: string }> {
  const main = join(checkout, 'src', 'server', 'main.ts')
  const vite = join(checkout, 'node_modules', 'vite', 'bin', 'vite.js')
  return {
    service: { argv: ['--watch', main], marker: main },
    web: {
      argv: [vite, '--port', String(ports.web), '--strictPort', '--host', '127.0.0.1'],
      marker: vite,
    },
  }
}

// ---------------------------------------------------------------------------------------------
// The record of a run, and what it owns.

export type DevState =
  | { state: 'running'; record: DevRecord }
  /** No run; `left` is what a run that crashed left running, which it owns. */
  | { state: 'stopped'; record: DevRecord | null; left: Part[] }

/** Whether footnote dev runs in this checkout, and what a crashed run left. Reads only. */
export async function inspectDev(cluster: Cluster): Promise<DevState> {
  const record = await readJson<DevRecord>(devFiles(cluster).owner)
  if (!record) return { state: 'stopped', record: null, left: [] }
  if ((await processInfo(record.pid))?.started === record.started)
    return { state: 'running', record }
  const left: Part[] = []
  for (const part of ['service', 'web'] as const) {
    const child = record.children[part]
    if (child && isOwned(await processInfo(child.pid), child)) left.push(part)
  }
  return { state: 'stopped', record, left }
}

export const runningText = (pid: number) =>
  `footnote dev runs in this checkout already (process ${pid}). footnote status says where; footnote down stops it.`

/** Takes the record as an exclusive claim, as footnote db's start does: whole, or not at all. */
async function claim(cluster: Cluster, record: DevRecord): Promise<void> {
  const file = devFiles(cluster).owner
  await mkdir(cluster.home, { recursive: true })
  const mine = `${file}.${process.pid}`
  await writeFile(mine, JSON.stringify(record, null, 2) + '\n')
  try {
    for (let attempt = 0; ; attempt++) {
      try {
        await link(mine, file)
        return
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== 'EEXIST' || attempt > 0) throw error
        const state = await inspectDev(cluster)
        if (state.state === 'running') throw new PostgresError(runningText(state.record.pid))
        await stopLeft(state)
        await rm(file, { force: true })
      }
    }
  } finally {
    await rm(mine, { force: true })
  }
}

/** Stops what a crashed run left running, part by part, when it is still the process recorded. */
async function stopLeft(state: DevState): Promise<Part[]> {
  if (state.state !== 'stopped' || !state.record) return []
  for (const part of (['web', 'service'] as const).filter((p) => state.left.includes(p)))
    await stopOwned(state.record.children[part]!)
  return state.left
}

const alive = (group: number) => {
  try {
    process.kill(-group, 0)
    return true
  } catch {
    return false
  }
}

const pause = (ms: number) => new Promise((done) => setTimeout(done, ms))

/**
 * Stops a child, only while it is the process recorded: its whole process group gets SIGINT, and
 * SIGKILL when it has not ended within the time given. On Windows, which has no process groups,
 * taskkill ends its tree.
 */
export async function stopOwned(child: Owned, timeoutMs = 15_000): Promise<boolean> {
  if (!isOwned(await processInfo(child.pid), child)) return false
  if (process.platform === 'win32') {
    await run('taskkill', ['/pid', String(child.pid), '/T', '/F'], { windowsHide: true }).catch(
      () => undefined,
    )
    return true
  }
  const signal = (name: NodeJS.Signals) => {
    try {
      process.kill(-child.pid, name)
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ESRCH') throw error
    }
  }
  signal('SIGINT')
  const began = performance.now()
  while (alive(child.pid) && performance.now() - began < timeoutMs) await pause(50)
  // The group is still the child's own: its id is not given out again while any of it runs.
  if (alive(child.pid)) signal('SIGKILL')
  return true
}

// ---------------------------------------------------------------------------------------------
// The service's output, as printed.

type LogLine = {
  level?: number
  msg?: string
  reqId?: string
  req?: { method?: string; path?: string }
  res?: { statusCode?: number }
  responseTime?: number
  job?: string
  err?: { message?: string }
}

/**
 * Reads the service's log in words, a line at a time: a request as `GET /api/v1/inbox 200
 * (14 ms)` on the line that ends it (the line that opens it names the method and the path), a
 * warning or error with its level, anything else as its message. A job that succeeds, which the
 * runner logs every few seconds, says nothing. Lines that are not the service's JSON pass as they
 * are: node --watch saying it restarts.
 */
export function serviceReader(): (line: string) => string | null {
  const opened = new Map<string, string>()
  return (line) => {
    let entry: LogLine
    try {
      entry = JSON.parse(line) as LogLine
    } catch {
      return line
    }
    if (typeof entry !== 'object' || entry === null) return line
    if (entry.msg === 'incoming request' && entry.reqId && entry.req) {
      opened.set(entry.reqId, `${entry.req.method} ${entry.req.path}`)
      // A request that never ends is not kept for ever.
      if (opened.size > 1000) opened.delete(opened.keys().next().value!)
      return null
    }
    const level = entry.level ?? 30
    if (entry.msg === 'request completed' && entry.res) {
      const request = (entry.reqId && opened.get(entry.reqId)) || 'a request'
      if (entry.reqId) opened.delete(entry.reqId)
      return `${request} ${entry.res.statusCode}${entry.responseTime === undefined ? '' : ` (${Math.round(entry.responseTime)} ms)`}`
    }
    if (entry.job && level < 40 && entry.msg === 'job succeeded') return null
    const said = [entry.msg, entry.job, entry.err?.message].filter(Boolean).join(': ')
    return level >= 50 ? `error ${said}` : level >= 40 ? `warn ${said}` : said
  }
}

// eslint-disable-next-line no-control-regex
const ANSI = /\u001b\[[0-9;?]*[A-Za-z]/g

/**
 * Reads the parts' logs as printed, a line at a time: the part's name, then what it said, without
 * the terminal's colours. Null for a line that says nothing.
 */
export function labeller(): (part: Part | 'postgres', line: string) => string | null {
  const service = serviceReader()
  return (part, line) => {
    const said = part === 'service' ? service(line) : line.replace(ANSI, '').trim()
    if (said === null || !said.trim()) return null
    return `${part.padEnd(9)}${said}`
  }
}

/**
 * Prints what is written to the logs from their current end, a line at a time with its label,
 * until the signal ends it.
 */
export async function follow(
  logs: Partial<Record<Part | 'postgres', string>>,
  print: (line: string) => void,
  signal: AbortSignal,
  options: { fromStart?: boolean; from?: Partial<Record<Part | 'postgres', number>> } = {},
): Promise<void> {
  const labelled = labeller()
  const at = new Map<string, { offset: number; rest: string }>()
  for (const [part, file] of Object.entries(logs) as [Part | 'postgres', string][])
    at.set(part, {
      offset: options.fromStart ? 0 : (options.from?.[part] ?? (await size(file))),
      rest: '',
    })
  const read = async () => {
    for (const [part, file] of Object.entries(logs) as [Part | 'postgres', string][]) {
      const place = at.get(part)!
      const length = await size(file)
      if (length < place.offset) place.offset = 0
      if (length === place.offset) continue
      const handle = await open(file, 'r')
      try {
        const buffer = Buffer.alloc(length - place.offset)
        await handle.read(buffer, 0, buffer.length, place.offset)
        place.offset = length
        const lines = (place.rest + buffer.toString('utf8')).split('\n')
        place.rest = lines.pop() ?? ''
        for (const line of lines) {
          const shown = labelled(part, line)
          if (shown !== null) print(shown)
        }
      } finally {
        await handle.close()
      }
    }
  }
  while (!signal.aborted) {
    await read()
    await Promise.race([pause(200), new Promise((done) => signal.addEventListener('abort', done))])
  }
  await read()
}

async function size(file: string): Promise<number> {
  try {
    return (await stat(file)).size
  } catch {
    return 0
  }
}

// ---------------------------------------------------------------------------------------------
// footnote dev.

export type DevOptions = {
  checkout: string
  cluster: Cluster
  build: Build
  cache: string
  env: Record<string, string | undefined>
  ports: Partial<Ports>
  /** The product's name, as people read it. */
  product: string
  print: (line: string) => void
  /** Ends the run: Ctrl+C, or footnote down from another terminal. */
  signal: AbortSignal
  fetch?: typeof globalThis.fetch
  /** Real models (--live), and where questions and answers go; null for the scripted ones. */
  live?: Live | null
  /** Opens an address in the person's browser; absent without a terminal, or with --no-open. */
  open?(url: string): Promise<boolean>
}

type Step = { ok: boolean; name: string; said: string; ms?: number }

/** A gate's line: ok or fail, its name, what it found and how long it took. */
export function stepLine(step: Step): string {
  const time = step.ms === undefined ? '' : ` (${(step.ms / 1000).toFixed(1)} s)`
  return `${(step.ok ? 'ok' : 'fail').padEnd(6)}${step.name.padEnd(15)}${step.said}${time}`
}

class GateFailed extends Error {}
class Stopped extends Error {}

const seconds = (ms: number) => `${(ms / 1000).toFixed(ms < 10_000 ? 1 : 0)} s`

/** Names in a line: "a", "a and b", "a, b and c". */
const listed = (names: readonly string[]) =>
  names.length < 2 ? (names[0] ?? '') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`

async function where(checkout: string): Promise<string> {
  try {
    const git = (...args: string[]) =>
      run('git', ['-C', checkout, ...args]).then(({ stdout }) => stdout.trim())
    return ` (${await git('rev-parse', '--abbrev-ref', 'HEAD')}, ${await git('rev-parse', '--short=8', 'HEAD')})`
  } catch {
    return ''
  }
}

/** The database step's words: what the schema and the demo are now. */
function databaseSaid(prepared: Prepared): Step[] {
  const schema =
    prepared.copied && prepared.applied === 0
      ? `${prepared.migrations} migrations, as the demo has them`
      : prepared.applied === 0
        ? `${prepared.migrations} migrations, nothing new`
        : `${prepared.migrations} migrations, ${prepared.applied} applied now`
  const demo = !prepared.copied
    ? 'kept from last time; footnote reset gives a fresh one'
    : prepared.demo.built
      ? `built once into ${prepared.demo.template} in ${seconds(prepared.demo.ms)} (${prepared.demo.loaded}), then copied`
      : `copied from ${prepared.demo.template}`
  return [
    { ok: true, name: 'Database', said: `footnote, as its own roles: ${schema}`, ms: prepared.ms },
    { ok: true, name: 'Demo', said: demo },
  ]
}

/** Waits until `ready` says so, failing as soon as `failed` names why, or at the time limit. */
async function waitUntil(
  ready: () => Promise<boolean>,
  failed: () => Promise<string | null>,
  timeoutMs: number,
  signal: AbortSignal,
): Promise<string | null> {
  const began = performance.now()
  for (;;) {
    const why = await failed()
    if (why) return why
    if (signal.aborted) throw new Stopped()
    if (await ready()) return null
    if (performance.now() - began > timeoutMs) return `no answer within ${timeoutMs / 1000} s`
    await pause(250)
  }
}

const answers = (fetch: typeof globalThis.fetch, url: string) =>
  fetch(url, { signal: AbortSignal.timeout(5_000), redirect: 'manual' }).then(
    async (response) => {
      await response.body?.cancel()
      return response.status === 200
    },
    () => false,
  )

/** The check's steps as gate lines. */
function checkSteps(result: CheckResult): Step[] {
  const label = {
    service: 'App answers',
    'sign-in': 'Sign-in',
    question: 'Real question',
    agents: 'Agents',
  }
  return result.steps.map((step) => ({
    ok: step.ok,
    name: label[step.step],
    said: step.said,
    ms: step.ms,
  }))
}

/**
 * Runs the demo from this checkout until the signal: each gate in order, ready only after the real
 * question, then the parts' output with a label per line. Stops what it started, and only that.
 * Returns the exit status.
 */
export async function dev(options: DevOptions): Promise<number> {
  const { cluster, checkout, print, signal } = options
  const send = options.fetch ?? globalThis.fetch
  const files = devFiles(cluster)
  const began = performance.now()
  const me = await processInfo(process.pid)
  const record: DevRecord = {
    pid: process.pid,
    started: me?.started ?? '',
    ports: { service: 0, web: 0 },
    postgres: false,
    children: {},
  }
  const children: Partial<Record<Part, ChildProcess>> = {}
  const stopped = new AbortController()
  const stopping = AbortSignal.any([signal, stopped.signal])
  /** A part that stopped by itself, and how: set by its exit event. */
  const ended: { part?: Part; said?: string } = {}

  print(`footnote dev, from this checkout${await where(checkout)}`)
  print('')
  const gate = (step: Step) => {
    print(stepLine(step))
    if (!step.ok) throw new GateFailed()
  }
  const step = async <T>(work: Promise<T>): Promise<T> => {
    // A gate ends at Ctrl+C even when its work does not: the work's own end is then ignored.
    work.catch(() => undefined)
    return Promise.race([
      work,
      new Promise<never>((_, fail) => {
        if (signal.aborted) fail(new Stopped())
        signal.addEventListener('abort', () => fail(new Stopped()), { once: true })
      }),
    ])
  }

  await claim(cluster, record)
  const save = () => writeJson(files.owner, record)
  let code: number
  try {
    // 0. Preflight: reads only.
    const pre = await step(preflight(options))
    gate(pre.step)
    const ports = pre.ports
    record.ports = ports
    await save()

    // 1. PostgreSQL, this checkout's own.
    let postgres: Step
    const programs = await step(
      ensurePrograms(options.cache, options.build, {
        ...(options.fetch ? { fetch: options.fetch } : {}),
        say: (line) => print(`      ${line}`),
      }),
    )
    try {
      const started = await start(cluster, programs)
      record.postgres = !started.already
      await save()
      if (signal.aborted) throw new Stopped()
      postgres = {
        ok: true,
        name: 'PostgreSQL',
        said: `${started.server}, this checkout's own, ${started.already ? 'running already' : started.initialised ? 'a new cluster, started' : 'started'} on 127.0.0.1:${started.port}`,
        ms: started.ms,
      }
    } catch (error) {
      if (!(error instanceof PostgresError)) throw error
      postgres = { ok: false, name: 'PostgreSQL', said: error.message }
    }
    gate(postgres)
    const state = await inspect(cluster)
    if (state.state !== 'running') throw new PostgresError('PostgreSQL stopped while starting.')
    const port = state.owner.port

    // 2. The database, by db/prepare.ts in this process; the demo from its template.
    let prepared: Prepared
    try {
      prepared = await prepareDatabase(cluster, port, checkout, (line) => print(`      ${line}`))
      if (signal.aborted) throw new Stopped()
    } catch (error) {
      if (error instanceof Stopped) throw error
      gate({ ok: false, name: 'Database', said: (error as Error).message })
      throw error
    }
    for (const line of databaseSaid(prepared)) gate(line)

    // 3. The service, and 4. the web app: owned children, each logging to its file.
    const prepare = await import('../../db/prepare.ts')
    const passwords = await rolePasswords(cluster)
    const urls = addresses(port, await readPassword(cluster), passwords, prepare.localRoles)
    const wiring: Wiring = {
      checkout,
      cluster,
      ports,
      database: { api: urls.api, serve: urls.serve },
    }
    const argv = commands(checkout, ports)
    const launch = async (part: Part, env: Record<string, string>) => {
      const log = await open(files.logs[part], 'w')
      try {
        const child = spawn(process.execPath, argv[part].argv, {
          cwd: checkout,
          env,
          stdio: ['ignore', log.fd, log.fd],
          detached: process.platform !== 'win32',
          windowsHide: true,
        })
        await new Promise<void>((done, fail) => child.once('spawn', done).once('error', fail))
        children[part] = child
        const info = await processInfo(child.pid!)
        record.children[part] = {
          pid: child.pid!,
          started: info?.started ?? '',
          marker: argv[part].marker,
        }
        await save()
        child.once('exit', (exitCode, exitSignal) => {
          if (stopping.aborted) return
          ended.part = part
          ended.said = `${names[part]} stopped by itself (${exitSignal ?? `exit status ${exitCode}`})`
          stopped.abort()
        })
      } finally {
        await log.close()
      }
    }
    const exited = () => Promise.resolve(ended.said ?? null)
    const fromLog = async (part: Part, pattern: RegExp) => {
      const end = await tail(files.logs[part], 200)
      return pattern.test(end) ? `${names[part]} failed to start` : null
    }
    const service = `http://127.0.0.1:${ports.service}`
    const web = `http://127.0.0.1:${ports.web}`

    let at = performance.now()
    await launch('service', serviceEnv(options.env, wiring, options.live ?? null))
    let why = await step(
      waitUntil(
        () => answers(send, `${service}/health/ready`),
        async () => (await exited()) ?? (await fromLog('service', /^Failed running /m)),
        180_000,
        signal,
      ),
    )
    if (why) await showLog('service', files, print)
    gate({
      ok: !why,
      name: 'Service',
      said: why ? `${service}/health/ready: ${why}` : `${service} /health/ready`,
      ms: performance.now() - at,
    })

    at = performance.now()
    await launch('web', webEnv(options.env, ports))
    why = await step(
      waitUntil(
        async () =>
          (await answers(send, `${web}/`)) && (await answers(send, `${web}/api/v1/auth/methods`)),
        exited,
        120_000,
        signal,
      ),
    )
    if (why) await showLog('web', files, print)
    gate({
      ok: !why,
      name: 'Web app',
      said: why
        ? `http://localhost:${ports.web}: ${why}`
        : `http://localhost:${ports.web} forwards /api/v1 to the service`,
      ms: performance.now() - at,
    })

    // 5. The real question, through the web app, as people will ask it.
    const result = await step(
      check({
        url: web,
        origin: `http://localhost:${ports.web}`,
        mcp: `${service}/mcp`,
        agents: `http://localhost:${ports.service}/mcp`,
        ifDemo: false,
        fetch: send,
      }),
    )
    // With real models the question goes to the provider: a key it refuses fails here, so a
    // kept key's file is named.
    const kept = options.live?.kept
    for (const line of checkSteps(result)) {
      if (!line.ok && kept && line.name === 'Real question') {
        print(stepLine(line))
        print(
          `      footnote dev --live read ${listed(kept.variables)} from ${kept.file}: delete that file, or set the key in your shell or .env.local, to use another.`,
        )
        throw new GateFailed()
      }
      gate(line)
    }

    // What the parts say from here is printed: the browser's first requests included.
    const from = { service: await size(files.logs.service), web: await size(files.logs.web) }
    const address = `http://localhost:${ports.web}`
    const ready = `${options.product} is ready in ${seconds(performance.now() - began)}`
    print('')
    print(
      (await options.open?.(address))
        ? `${ready}. Opened ${address} as ${demoPerson.name}.`
        : `${ready}: open ${address}, where the demo signs you in as ${demoPerson.name}.`,
    )
    print(
      `Agents connect to http://localhost:${ports.service}/mcp: footnote connect claude adds it to Claude Code.`,
    )
    print(
      options.live
        ? `Real models: questions and answers go to ${listed(options.live.to)}. Ctrl+C stops what this started.`
        : 'Scripted models: nothing leaves this computer. Ctrl+C stops what this started.',
    )
    print('')
    await follow(files.logs, print, stopping, { from })
    if (ended.part) {
      print(`${ended.said}. The end of its log:`)
      await showLog(ended.part, files, print)
    }
    code = ended.part ? 1 : 0
  } catch (error) {
    if (error instanceof GateFailed || error instanceof Stopped)
      code = error instanceof Stopped && !ended.part ? 0 : 1
    else if (error instanceof PostgresError) {
      print(error.message)
      code = 1
    } else throw error
  } finally {
    print('')
    print(await stopRun(cluster, options, record, children))
    await rm(files.owner, { force: true })
  }
  return code
}

async function showLog(part: Part, files: DevFiles, print: (line: string) => void) {
  const end = await tail(files.logs[part], 20)
  const labelled = labeller()
  for (const line of end.split('\n')) {
    const shown = labelled(part, line)
    if (shown !== null) print(shown)
  }
}

/** Preflight, reading only: Node, the packages, Cube, the ports, and that models are scripted. */
async function preflight(options: DevOptions): Promise<{ step: Step; ports: Ports }> {
  const problems: string[] = []
  const node = await nodeLine({ checkout: options.checkout, node: process.versions.node })
  if (!node.ok) problems.push(`Node ${node.said}`)
  for (const line of [await packagesLine(options.checkout), await cubeLine(options.checkout)])
    if (line && !line.ok) problems.push(line.said)
  let ports: Ports = { service: 0, web: 0 }
  try {
    ports = (await devPorts(options.cluster, options.ports)).ports
  } catch (error) {
    if (!(error instanceof PostgresError)) throw error
    problems.push(error.message)
  }
  return {
    ports,
    step: problems.length
      ? { ok: false, name: 'Preflight', said: problems.join('\n' + ' '.repeat(21)) }
      : {
          ok: true,
          name: 'Preflight',
          said: `Node ${process.versions.node}, packages match the lockfile, definitions readable, ports ${ports.web} and ${ports.service} free, ${options.live ? `real models (${listed(options.live.to)})` : 'scripted models'}`,
        },
  }
}

/** Stops what this run started, web app first, and says what it stopped and what it left. */
async function stopRun(
  cluster: Cluster,
  options: Pick<DevOptions, 'cache' | 'build'>,
  record: DevRecord,
  children: Partial<Record<Part, ChildProcess>>,
): Promise<string> {
  const began = performance.now()
  const done: string[] = []
  for (const part of ['web', 'service'] as const) {
    children[part]?.removeAllListeners('exit')
    const child = record.children[part]
    if (child && (await stopOwned(child))) done.push(names[part])
  }
  let left = ''
  if (record.postgres) {
    const found = await findPrograms(options.cache, options.build)
    try {
      await stop(cluster, 'dir' in found ? { programs: found } : {})
      done.push('PostgreSQL')
    } catch (error) {
      if (!(error instanceof PostgresError)) throw error
      left = ` ${error.message}`
    }
  } else if ((await inspect(cluster)).state === 'running')
    left = ' PostgreSQL ran before footnote dev, so it is left running: footnote db stop stops it.'
  if (!done.length) return `Nothing was started, so nothing was stopped.${left}`
  return `Stopped ${listed(done)} in ${seconds(performance.now() - began)}. Your data is kept. Nothing else was touched.${left}`
}

// ---------------------------------------------------------------------------------------------
// footnote down, status and logs.

/**
 * Stops footnote dev in this checkout: the running command (it stops its own parts), or what a
 * crashed run left; then this checkout's PostgreSQL. Says what it stopped.
 */
export async function down(
  cluster: Cluster,
  options: Pick<DevOptions, 'cache' | 'build'>,
  timeoutMs = 60_000,
): Promise<string[]> {
  const said: string[] = []
  const state = await inspectDev(cluster)
  if (state.state === 'running') {
    const { pid, started } = state.record
    process.kill(pid, 'SIGTERM')
    const began = performance.now()
    while ((await processInfo(pid))?.started === started) {
      if (performance.now() - began > timeoutMs)
        throw new PostgresError(
          `footnote dev (process ${pid}) did not stop within ${timeoutMs / 1000} s: press Ctrl+C in its terminal.`,
        )
      await pause(100)
    }
    said.push(`Stopped footnote dev (process ${pid}) and the parts it started.`)
  } else {
    const left = await stopLeft(state)
    if (left.length)
      said.push(
        `Stopped ${left.map((part) => names[part]).join(' and ')}, left running by a footnote dev that ended without stopping them.`,
      )
    else said.push('footnote dev was not running.')
    await rm(devFiles(cluster).owner, { force: true })
  }
  const found = await findPrograms(options.cache, options.build)
  const stopped = await stop(cluster, 'dir' in found ? { programs: found } : {})
  said.push(
    stopped.was === 'running'
      ? `Stopped this checkout's PostgreSQL (process ${stopped.pid}). Its data is kept.`
      : "This checkout's PostgreSQL was not running.",
  )
  return said
}

export type StatusPart = { part: 'postgres' | Part; ok: boolean; said: string }

/** What runs in this checkout and whether each part answers. Reads only. */
export async function status(
  cluster: Cluster,
  fetch: typeof globalThis.fetch = globalThis.fetch,
): Promise<{
  running: boolean
  pid: number | null
  /** Parts a run that crashed left running. */
  left: Part[]
  ports: Ports | null
  parts: StatusPart[]
}> {
  const state = await inspectDev(cluster)
  const kept = await readJson<Ports>(devFiles(cluster).settings)
  const ports = state.record?.ports.service ? state.record.ports : kept
  const parts: StatusPart[] = []
  const postgres = await inspect(cluster)
  parts.push(
    postgres.state === 'running'
      ? {
          part: 'postgres',
          ok: true,
          said: `${postgres.owner.server} on 127.0.0.1:${postgres.owner.port} (process ${postgres.owner.pid})`,
        }
      : { part: 'postgres', ok: false, said: 'not running' },
  )
  for (const part of ['service', 'web'] as const) {
    const child = state.record?.children[part]
    const owned = child && isOwned(await processInfo(child.pid), child)
    if (!owned || !ports) {
      parts.push({ part, ok: false, said: 'not running' })
      continue
    }
    const url =
      part === 'service'
        ? `http://127.0.0.1:${ports.service}/health/ready`
        : `http://127.0.0.1:${ports.web}/`
    const shown =
      part === 'service' ? `http://127.0.0.1:${ports.service}` : `http://localhost:${ports.web}`
    parts.push(
      (await answers(fetch, url))
        ? { part, ok: true, said: `${shown} answers (process ${child.pid})` }
        : { part, ok: false, said: `${shown} does not answer (process ${child.pid})` },
    )
  }
  return {
    running: state.state === 'running',
    pid: state.state === 'running' ? state.record.pid : null,
    left: state.state === 'stopped' ? state.left : [],
    ports,
    parts,
  }
}

export function describeStatus(result: Awaited<ReturnType<typeof status>>): string[] {
  const titles = { postgres: 'PostgreSQL', service: 'Service', web: 'Web app' }
  const lines = [
    result.running
      ? `footnote dev runs in this checkout (process ${result.pid}).`
      : result.left.length
        ? `footnote dev is not running in this checkout, but a run that ended without stopping them left ${result.left.map((part) => names[part]).join(' and ')} running: footnote down stops them.`
        : `footnote dev is not running in this checkout.${result.ports ? ` footnote dev starts it on http://localhost:${result.ports.web}.` : ''}`,
    ...result.parts.map(
      (part) => `${(part.ok ? 'ok' : '--').padEnd(6)}${titles[part.part].padEnd(13)}${part.said}`,
    ),
  ]
  if (result.running && result.ports)
    lines.push(
      `Open http://localhost:${result.ports.web}. footnote logs shows what the parts say; footnote down stops them.`,
    )
  return lines
}
