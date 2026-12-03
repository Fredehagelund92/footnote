/**
 * `footnote db`: a PostgreSQL 18 of this checkout's own, with nothing else installed. The server's
 * programs are the npm platform packages `@embedded-postgres/<platform>` (zonky's builds of the
 * ordinary `initdb`, `pg_ctl` and `postgres`), pinned to one version and its registry digest,
 * downloaded once into the user's cache and checked before anything is unpacked. Each checkout
 * keeps its cluster in `.footnote/dev/postgres`, on a loopback port it keeps, with no Unix socket.
 * Every login needs a password (scram-sha-256): the superuser's is made at random with the cluster
 * and kept in a file only this user can read, so no one else on the computer can connect.
 *
 * It never touches a PostgreSQL or a process it did not start. A start records the server's process
 * id, its start time and a marker on its command line (cluster_name), and a stop signals only a
 * process that still matches all three, so a crash or a reused process id is cleaned up from the
 * files alone. A port another program holds is named, never taken. macOS and Linux are proven;
 * Windows runs with the same checks and no POSIX signals (a stop is pg_ctl's), and says it has
 * not been tested.
 */
import { execFile, spawn } from 'node:child_process'
import { createHash, randomBytes } from 'node:crypto'
import { createWriteStream, realpathSync } from 'node:fs'
import {
  access,
  constants,
  link,
  mkdir,
  readdir,
  readFile,
  readlink,
  rename,
  rm,
  stat,
  statfs,
  symlink,
  writeFile,
} from 'node:fs/promises'
import { connect, createServer } from 'node:net'
import { homedir } from 'node:os'
import { dirname, join, relative, resolve, win32 } from 'node:path'
import { Readable, Transform } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import { promisify } from 'node:util'
import pg from 'pg'

const run = promisify(execFile)

/**
 * The pinned build. Its PostgreSQL is the shipped image's (compose.yaml: postgres:18.6), and each
 * digest is the npm registry's `dist.integrity` of that platform's package at this version.
 */
export const pinned = {
  version: '18.6.0-beta.19',
  server: '18.6',
  integrity: {
    'darwin-arm64':
      'sha512-FHuiAR1sQUw8J6M+UVFlzd1D8oP4rlL+16Zgd1STqCCzWmO6dFjXBCEQ2I1JaGVQKOE85NlCjNNKuy8RiIrsqw==',
    'darwin-x64':
      'sha512-ipQDDcoc72moknp3QHP3sgj90/ZG6IqBhN9mdd1eOfBEwJUJXESfuoyNiTwUc4PoNDmnx51nRqQwzxoKMUwSTw==',
    'linux-x64':
      'sha512-U7sqNsI2M5OPAClnptT05bGSnos4IESgUesNytwvgXQ9L4GKY1mnJciXab6CE1pWm3Kes4/UrsZVJJZKBMFZbw==',
    'linux-arm64':
      'sha512-mDNZiZkT+Wyxh+BD8HH1n603ircuVLSbQT2bVQeC0D7vk7zPO+54RNRUuC7H0RyTlU6l4FxOxjE6D1Yun1JgMg==',
    'windows-x64':
      'sha512-fp8d8f+6WfJQftX0D+l1vUTLPwCN5hlhV/g/KI5zDBwHURmta6ph3/kJeEOVirtbczO/pKQlqM4cELB2c7Sp7Q==',
  } as Record<string, string>,
}

export type Build = {
  /** `darwin-arm64`, as the package is named. */
  platform: string
  version: string
  /** What `postgres --version` must say. */
  server: string
  url: string
  integrity: string
}

export class PostgresError extends Error {
  override name = 'PostgresError'
}

/** Said on Windows, where footnote db runs but has had no end-to-end run yet; null elsewhere. */
export const notTestedOnWindows = (platform: string = process.platform) =>
  platform === 'win32'
    ? 'footnote db has not been tested on Windows yet. It tracks the server by its process id alone, never sends a signal, stops it with pg_ctl, and says so when it cannot prove a clean stop.'
    : null

const exe = (program: string) => (process.platform === 'win32' ? `${program}.exe` : program)

/** The pinned build for this computer, or why there is none. */
export function buildFor(platform: string, arch: string): Build | { unsupported: string } {
  const name = `${platform === 'win32' ? 'windows' : platform}-${arch}`
  const integrity = pinned.integrity[name]
  if (!integrity)
    return {
      unsupported: `footnote db has no PostgreSQL build for ${name}: it runs on macOS and Linux (arm64 and x64) and Windows (x64).`,
    }
  return {
    platform: name,
    version: pinned.version,
    server: pinned.server,
    url: `https://registry.npmjs.org/@embedded-postgres/${name}/-/${name}-${pinned.version}.tgz`,
    integrity,
  }
}

/** Where downloads are kept, outside any checkout: FOOTNOTE_CACHE_DIR, else the user's cache. */
export function cacheDir(
  env: Record<string, string | undefined>,
  platform: string = process.platform,
  home: string = homedir(),
): string {
  if (env.FOOTNOTE_CACHE_DIR) return resolve(env.FOOTNOTE_CACHE_DIR)
  if (platform === 'darwin') return join(home, 'Library', 'Caches', 'footnote')
  return join(env.XDG_CACHE_HOME || join(home, '.cache'), 'footnote')
}

/** The folder one build's programs are unpacked into: `bin`, `lib` and `share`. */
export const programsDir = (cache: string, build: Build) =>
  join(cache, 'postgres', `${build.version}-${build.platform}`)

const MARK = 'footnote-build.json'
const PROGRAMS = ['initdb', 'pg_ctl', 'postgres'] as const

/** The digest of what was read, in the registry's form: `sha512-<base64>`. */
function hashing() {
  const hash = createHash('sha512')
  const through = new Transform({
    transform(chunk: Buffer, _encoding, done) {
      hash.update(chunk)
      done(null, chunk)
    },
  })
  return { through, digest: () => `sha512-${hash.digest('base64')}` }
}

export type Programs = { dir: string; server: string }

/** Every file under a folder, by path inside it: a file's sha512, or a link's target. */
async function fileDigests(root: string, folder = root): Promise<Record<string, string>> {
  const digests: Record<string, string> = {}
  for (const entry of (await readdir(folder, { withFileTypes: true })).sort((a, b) =>
    a.name < b.name ? -1 : 1,
  )) {
    const full = join(folder, entry.name)
    const name = relative(root, full)
    if (name === MARK) continue
    if (entry.isDirectory()) Object.assign(digests, await fileDigests(root, full))
    else if (entry.isSymbolicLink()) digests[name] = `link:${await readlink(full)}`
    else
      digests[name] = `sha512-${createHash('sha512')
        .update(await readFile(full))
        .digest('base64')}`
  }
  return digests
}

/**
 * Re-hashes every file of the unpacked build against the list its download recorded, and names
 * each one that is missing, changed or not in the list. Empty when all match. Reads only.
 */
export async function verifyPrograms(cache: string, build: Build): Promise<string[]> {
  const dir = programsDir(cache, build)
  let recorded: Record<string, string> | undefined
  try {
    recorded = (JSON.parse(await readFile(join(dir, MARK), 'utf8')) as { files?: typeof recorded })
      .files
  } catch {
    return [`${dir} has no readable ${MARK}`]
  }
  if (!recorded)
    return [`${dir} recorded no file digests: delete it, and footnote db start downloads it again`]
  const found = await fileDigests(dir)
  return [
    ...Object.keys(recorded)
      .filter((name) => !(name in found))
      .map((name) => `${name} is missing`),
    ...Object.keys(recorded)
      .filter((name) => name in found && found[name] !== recorded[name])
      .map((name) => `${name} has changed`),
    ...Object.keys(found)
      .filter((name) => !(name in recorded))
      .map((name) => `${name} is not part of the build`),
  ]
}

/**
 * The build's programs, when they are unpacked, marked as this build and its digest, and say the
 * pinned PostgreSQL when asked their version; or why not. Reads only.
 */
export async function findPrograms(
  cache: string,
  build: Build,
): Promise<Programs | { missing: string }> {
  const dir = programsDir(cache, build)
  let mark: { version?: string; platform?: string; integrity?: string }
  try {
    mark = JSON.parse(await readFile(join(dir, MARK), 'utf8')) as typeof mark
  } catch {
    return { missing: `not downloaded yet (${dir})` }
  }
  if (
    mark.version !== build.version ||
    mark.platform !== build.platform ||
    mark.integrity !== build.integrity
  )
    return {
      missing: `${dir} is not the pinned build: delete it, and footnote db start downloads it again`,
    }
  for (const program of PROGRAMS)
    try {
      await access(join(dir, 'bin', exe(program)), constants.X_OK)
    } catch {
      return {
        missing: `${dir} has no ${program}: delete it, and footnote db start downloads it again`,
      }
    }
  let said: string
  try {
    said = (await run(join(dir, 'bin', exe('postgres')), ['--version'], { env: postgresEnv() }))
      .stdout
  } catch (error) {
    return {
      missing: `postgres in ${dir} does not run: ${(error as Error).message.split('\n')[0]}`,
    }
  }
  const server = /\(PostgreSQL\) (\d+\.\d+)/.exec(said)?.[1]
  if (server !== build.server)
    return { missing: `postgres in ${dir} says ${said.trim()}, not ${build.server}` }
  return { dir, server }
}

/**
 * The build's programs, downloaded first when they are missing: the package is read from the
 * registry while its digest is taken, and unpacked only when the digest is the pinned one. It is
 * unpacked beside its folder and moved in whole, so a download stopped half way leaves nothing a
 * later start would take for the programs.
 */
export async function ensurePrograms(
  cache: string,
  build: Build,
  options: { fetch?: typeof globalThis.fetch; say?: (line: string) => void } = {},
): Promise<Programs & { downloaded: boolean }> {
  const found = await findPrograms(cache, build)
  if ('dir' in found) return { ...found, downloaded: false }
  const dir = programsDir(cache, build)
  await mkdir(dirname(dir), { recursive: true })
  const tarball = `${dir}.${process.pid}.tgz`
  const partial = `${dir}.${process.pid}.partial`
  try {
    const response = await (options.fetch ?? globalThis.fetch)(build.url)
    if (!response.ok || !response.body)
      throw new PostgresError(
        `The download of PostgreSQL ${build.server} failed: ${build.url} answered ${response.status}`,
      )
    const size = Number(response.headers.get('content-length'))
    options.say?.(
      `Downloading PostgreSQL ${build.server} for ${build.platform}${size ? ` (${Math.round(size / 1e6)} MB)` : ''}, once, into ${dirname(dir)}`,
    )
    const { through, digest } = hashing()
    await pipeline(Readable.fromWeb(response.body), through, createWriteStream(tarball))
    const got = digest()
    if (got !== build.integrity)
      throw new PostgresError(
        `The download of PostgreSQL ${build.server} does not match its pinned digest, so nothing was unpacked. ${build.url} gave ${got}; the pinned one is ${build.integrity}.`,
      )
    await rm(partial, { recursive: true, force: true })
    await mkdir(partial)
    await run('tar', ['-xzf', tarball, '-C', partial, '--strip-components=2', 'package/native'])
    await linkLibraries(partial)
    await writeFile(
      join(partial, MARK),
      JSON.stringify({
        version: build.version,
        platform: build.platform,
        integrity: build.integrity,
        files: await fileDigests(partial),
      }) + '\n',
    )
    try {
      await rename(partial, dir)
    } catch (error) {
      // Another start downloaded the same build at the same time, and moved its copy in first
      // (Windows says EPERM, not ENOTEMPTY): fine when that copy is whole, else the error stands.
      if (!('dir' in (await findPrograms(cache, build)))) throw error
    }
  } finally {
    await rm(tarball, { force: true })
    await rm(partial, { recursive: true, force: true })
  }
  const programs = await findPrograms(cache, build)
  if ('missing' in programs)
    throw new PostgresError(`PostgreSQL ${build.server}: ${programs.missing}`)
  return { ...programs, downloaded: true }
}

/**
 * npm packages carry no symbolic links, so the Linux packages list theirs in pg-symlinks.json
 * (paths from the package's root, under native/); each is made relative, as the package's own
 * install script makes it.
 */
async function linkLibraries(dir: string): Promise<void> {
  let links: { source: string; target: string }[]
  try {
    links = JSON.parse(await readFile(join(dir, 'pg-symlinks.json'), 'utf8')) as typeof links
  } catch {
    return
  }
  const inside = (path: string) => {
    const full = resolve(dir, path.replace(/^native\//, ''))
    if (relative(dir, full).startsWith('..'))
      throw new PostgresError(`pg-symlinks.json names ${path}, outside the package`)
    return full
  }
  for (const { source, target } of links) {
    const from = inside(target)
    await rm(from, { force: true })
    await symlink(relative(dirname(from), inside(source)), from)
  }
}

/** The environment the programs run in: no PG* setting of the person's reaches them. */
function postgresEnv(): NodeJS.ProcessEnv {
  return Object.fromEntries(Object.entries(process.env).filter(([key]) => !key.startsWith('PG')))
}

// ---------------------------------------------------------------------------------------------
// This checkout's cluster.

export type Cluster = {
  /** `.footnote/dev` in the checkout. */
  home: string
  data: string
  log: string
  /** The superuser's password, readable by this user only (0600): postgres.password. */
  password: string
  /** The port this checkout keeps: postgres.json. */
  settings: string
  /** Who runs it, while it runs: postgres.owner.json. */
  owner: string
  /** On the server's command line, so its process can be told from any other. */
  marker: string
}

export function clusterIn(checkout: string): Cluster {
  const home = join(resolve(checkout), '.footnote', 'dev')
  const data = join(home, 'postgres')
  const id = createHash('sha256').update(data).digest('hex').slice(0, 12)
  return {
    home,
    data,
    log: join(home, 'postgres.log'),
    password: join(home, 'postgres.password'),
    settings: join(home, 'postgres.json'),
    owner: join(home, 'postgres.owner.json'),
    marker: `cluster_name=footnote-${id}`,
  }
}

/** The superuser's address, without its password (Cluster.password), so it can be printed. */
export const addressOf = (port: number, database = 'postgres') =>
  `postgres://postgres@127.0.0.1:${port}/${database}`

export type Owner = {
  pid: number
  /** The process's start time as the system tells it, so a reused process id is not taken for it. */
  started: string
  marker: string
  port: number
  data: string
  server: string
}

/** The record a start leaves before pg_ctl runs: who is starting the server, and where. */
export type Starting = {
  starting: true
  /** The footnote command that is starting it, so a start cut short can be told from one going on. */
  pid: number
  started: string
  marker: string
  port: number
  data: string
}

export type ProcessInfo = { started: string; command: string }

/** A process's start time and command line, or null when there is none with that id. */
export async function processInfo(pid: number): Promise<ProcessInfo | null> {
  if (!Number.isInteger(pid) || pid <= 0) return null
  if (process.platform === 'linux') {
    try {
      const stat = await readFile(`/proc/${pid}/stat`, 'utf8')
      // Field 22, after the command name in brackets, which may itself hold spaces.
      const started = stat.slice(stat.lastIndexOf(')') + 2).split(' ')[19] ?? ''
      const command = (await readFile(`/proc/${pid}/cmdline`, 'utf8')).split('\0').join(' ').trim()
      return { started, command }
    } catch {
      return null
    }
  }
  if (process.platform === 'win32') {
    try {
      const script = `$p = Get-CimInstance Win32_Process -Filter 'ProcessId=${pid}'; if ($p) { $p.CreationDate.ToString('o'); $p.CommandLine }`
      const [started, ...command] = (
        await run('powershell', ['-NoProfile', '-NonInteractive', '-Command', script], {
          windowsHide: true,
        })
      ).stdout
        .trim()
        .split(/\r?\n/)
      return started ? { started, command: command.join(' ').trim() } : null
    } catch {
      return null
    }
  }
  try {
    const env = { ...process.env, LC_ALL: 'C' }
    const started = (await run('ps', ['-o', 'lstart=', '-p', String(pid)], { env })).stdout.trim()
    const command = (await run('ps', ['-o', 'command=', '-p', String(pid)], { env })).stdout.trim()
    return started ? { started, command } : null
  } catch {
    return null
  }
}

/** The process is the server a start recorded: same id, same start time, the marker on its line. */
export function isOwned(
  info: ProcessInfo | null,
  owner: Pick<Owner, 'started' | 'marker'>,
): boolean {
  return !!info && info.started === owner.started && info.command.includes(owner.marker)
}

export type ClusterState =
  /** Not running. `stale` is a record a crashed run left, which the next start or stop clears. */
  | { state: 'stopped'; stale: Owner | null }
  | { state: 'running'; owner: Owner }
  /** A PostgreSQL footnote did not start, or has no record of, holds the data folder. */
  | { state: 'foreign'; pid: number; stale: Owner | null }
  /** Another footnote command is starting it now. */
  | { state: 'starting'; pid: number }
  /** A server of this checkout's own (its data folder and marker) that no record names: a start was cut short. */
  | { state: 'orphaned'; pid: number; started: string }

export async function readJson<T>(file: string): Promise<T | null> {
  try {
    return JSON.parse(await readFile(file, 'utf8')) as T
  } catch {
    return null
  }
}

export async function writeJson(file: string, value: unknown): Promise<void> {
  await mkdir(dirname(file), { recursive: true })
  await writeFile(`${file}.${process.pid}`, JSON.stringify(value, null, 2) + '\n')
  await rename(`${file}.${process.pid}`, file)
}

/** postmaster.pid's process id: the server's own lock on its data folder. */
async function lockPid(cluster: Cluster): Promise<number | null> {
  try {
    const pid = Number(
      (await readFile(join(cluster.data, 'postmaster.pid'), 'utf8')).split('\n')[0],
    )
    return Number.isInteger(pid) && pid > 0 ? pid : null
  } catch {
    return null
  }
}

/** A process that may be a PostgreSQL server: one whose program is named postgres. */
const mayBePostgres = (info: ProcessInfo) => /(^|[\\/"])postgres(\.exe)?("|\s|$)/.test(info.command)

/**
 * Whether a command line names this data folder. On Windows the same folder has several spellings
 * (8.3 short names, case, slashes, quotes), so both sides are normalised; elsewhere it is exact.
 */
function namesDataFolder(command: string, data: string): boolean {
  if (process.platform !== 'win32') return command.includes(data)
  const spell = (path: string) => win32.normalize(path).toLowerCase()
  const folders = new Set([data])
  try {
    folders.add(realpathSync.native(data))
  } catch {
    /* the folder is gone: only the given spelling can match */
  }
  const line = spell(command.replaceAll('"', '').replaceAll('/', '\\'))
  return [...folders].some((folder) => line.includes(spell(folder)))
}

/** What runs on this checkout's cluster. Reads only. */
export async function inspect(cluster: Cluster): Promise<ClusterState> {
  const record = await readJson<Owner | Starting>(cluster.owner)
  const starting = record && 'starting' in record ? record : null
  const owner = record && !('starting' in record) ? record : null
  if (owner && isOwned(await processInfo(owner.pid), owner)) return { state: 'running', owner }
  if (starting && (await processInfo(starting.pid))?.started === starting.started)
    return { state: 'starting', pid: starting.pid }
  const pid = await lockPid(cluster)
  const info = pid ? await processInfo(pid) : null
  if (pid && info && mayBePostgres(info)) {
    if (namesDataFolder(info.command, cluster.data) && info.command.includes(cluster.marker))
      return { state: 'orphaned', pid, started: info.started }
    return { state: 'foreign', pid, stale: owner }
  }
  return { state: 'stopped', stale: owner }
}

/**
 * What a crashed run left: the record, and postmaster.pid when its process id now belongs to a
 * process that is no PostgreSQL (PostgreSQL clears a lock whose process is gone itself, and
 * refuses to start while the id is in use by anything).
 */
async function clearLock(cluster: Cluster): Promise<void> {
  const pid = await lockPid(cluster)
  const info = pid ? await processInfo(pid) : null
  if (pid && info && !mayBePostgres(info))
    await rm(join(cluster.data, 'postmaster.pid'), { force: true })
}

async function clearStale(cluster: Cluster): Promise<void> {
  await clearLock(cluster)
  await rm(cluster.owner, { force: true })
}

/** The port a new checkout tries first, the same each time for the same folder: 54320 to 55319. */
export function firstPort(cluster: Cluster): number {
  return 54320 + (createHash('sha256').update(cluster.data).digest().readUInt32BE(0) % 1000)
}

/** The port this checkout keeps, or the one it would try first when it has none yet. */
export async function keptPort(cluster: Cluster): Promise<{ port: number; kept: boolean }> {
  const settings = await readJson<{ port?: number }>(cluster.settings)
  return settings?.port
    ? { port: settings.port, kept: true }
    : { port: firstPort(cluster), kept: false }
}

/**
 * Nothing listens on 127.0.0.1 at the port: it can be bound, and nothing answers there (a server
 * on every address can share a bind on macOS, but it answers).
 */
export async function portFree(port: number): Promise<boolean> {
  const bound = await new Promise<boolean>((done) => {
    const server = createServer()
    server.once('error', () => done(false))
    server.listen({ port, host: '127.0.0.1', exclusive: true }, () =>
      server.close(() => done(true)),
    )
  })
  if (!bound) return false
  return new Promise<boolean>((done) => {
    const socket = connect({ port, host: '127.0.0.1' })
    socket.setTimeout(1_000)
    socket.once('connect', () => {
      socket.destroy()
      done(false)
    })
    socket.once('timeout', () => {
      socket.destroy()
      done(false)
    })
    socket.once('error', () => done(true))
  })
}

/** Another footnote command is starting this checkout's PostgreSQL. */
export const startingText = (pid: number) =>
  `Another footnote db start (process ${pid}) is starting this checkout's PostgreSQL: wait for it, then run footnote db status.`

/** A server of this checkout's own that no record names. */
export const orphanedText = (pid: number) =>
  `An orphaned footnote server (process ${pid}) runs on this checkout's data folder: a start was cut short before it was recorded. footnote db stop stops it.`

/** A PostgreSQL footnote has no record of starting holds the data folder. */
export const foreign = (cluster: Cluster, pid: number) =>
  `A PostgreSQL that footnote did not start (process ${pid}) is using ${cluster.data}. footnote leaves it alone: stop it the way it was started.`

const portTaken = (port: number) =>
  `Port ${port} on 127.0.0.1 is in use by another program. footnote did not start it and will not stop it. Free the port (${process.platform === 'win32' ? `netstat -ano | findstr :${port}` : `lsof -nP -iTCP:${port} -sTCP:LISTEN`} shows which program has it), or keep another: footnote db start --port <port>.`

/** The first free port from this checkout's first one, which it then keeps. */
async function choosePort(cluster: Cluster): Promise<number> {
  const first = firstPort(cluster)
  for (let port = first; port < first + 50; port++) if (await portFree(port)) return port
  throw new PostgresError(
    `No port from ${first} to ${first + 49} is free on 127.0.0.1: keep one with footnote db start --port <port>.`,
  )
}

/** The server's version and that it answers, as its superuser. */
export async function ask(cluster: Cluster, port: number): Promise<string> {
  const client = new pg.Client({
    host: '127.0.0.1',
    port,
    user: 'postgres',
    database: 'postgres',
    password: await readPassword(cluster),
    connectionTimeoutMillis: 5_000,
  })
  await client.connect()
  try {
    const result = await client.query<{ server_version: string }>('show server_version')
    return result.rows[0]!.server_version
  } finally {
    await client.end()
  }
}

/** The superuser's password, which the cluster was made with. */
export async function readPassword(cluster: Cluster): Promise<string> {
  try {
    return (await readFile(cluster.password, 'utf8')).trim()
  } catch {
    throw new PostgresError(
      `${cluster.password} is missing, so footnote cannot sign in to its PostgreSQL: footnote db reset makes a new cluster with a new password.`,
    )
  }
}

export async function tail(file: string, lines = 15): Promise<string> {
  try {
    return (await readFile(file, 'utf8')).trimEnd().split('\n').slice(-lines).join('\n')
  } catch {
    return ''
  }
}

async function exists(path: string): Promise<boolean> {
  try {
    await stat(path)
    return true
  } catch {
    return false
  }
}

/**
 * Takes the record as an exclusive claim: it is made whole and then linked into place, so it
 * exists complete or not at all. Whoever finds it held by a live run reports that; a dead run's
 * record is cleared and the claim tried once more. Only the holder removes it.
 */
async function claim(cluster: Cluster, recording: Starting): Promise<void> {
  await mkdir(dirname(cluster.owner), { recursive: true })
  const mine = `${cluster.owner}.${process.pid}.${randomBytes(4).toString('hex')}`
  await writeFile(mine, JSON.stringify(recording, null, 2) + '\n')
  try {
    for (let attempt = 0; ; attempt++) {
      try {
        await link(mine, cluster.owner)
        return
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error
        const state = await inspect(cluster)
        if (state.state === 'starting') throw new PostgresError(startingText(state.pid))
        if (state.state === 'running') throw new PostgresError(startingText(state.owner.pid))
        if (attempt > 0)
          throw new PostgresError(
            `${cluster.owner} keeps being claimed by another footnote command: wait for it, then run footnote db status.`,
          )
        await rm(cluster.owner, { force: true })
      }
    }
  } finally {
    await rm(mine, { force: true })
  }
}

/**
 * A new cluster: made beside its folder and moved in whole, so a stopped `initdb` leaves no half
 * made data folder. The superuser is `postgres`; UTF-8 with the C locale, as the image's.
 */
async function initialise(cluster: Cluster, programs: Programs): Promise<void> {
  if (await exists(cluster.data))
    throw new PostgresError(
      `${cluster.data} holds files but no PostgreSQL cluster: move it away, and footnote db start makes a new one.`,
    )
  const making = `${cluster.data}.init`
  await rm(making, { recursive: true, force: true })
  await mkdir(cluster.home, { recursive: true, mode: 0o700 })
  await rm(cluster.password, { force: true })
  await writeFile(cluster.password, randomBytes(24).toString('base64url') + '\n', { mode: 0o600 })
  try {
    await run(
      join(programs.dir, 'bin', exe('initdb')),
      [
        '-D',
        making,
        '-U',
        'postgres',
        '--auth=scram-sha-256',
        `--pwfile=${cluster.password}`,
        '-E',
        'UTF8',
        '--no-locale',
        '--no-instructions',
      ],
      { env: postgresEnv() },
    )
  } catch (error) {
    await rm(making, { recursive: true, force: true })
    const said = (error as { stderr?: string }).stderr?.trim()
    throw new PostgresError(`initdb could not make the cluster${said ? `: ${said}` : ''}`)
  }
  await rename(making, cluster.data)
}

export type Started = {
  port: number
  pid: number
  server: string
  /** It was running already. */
  already: boolean
  /** It made the cluster now. */
  initialised: boolean
  /** A crashed run's record it cleared first. */
  cleared: Owner | null
  /** The orphaned server of this checkout it stopped first, and so started afresh. */
  orphan: number | null
  ms: number
}

/**
 * Starts this checkout's PostgreSQL, making its cluster on the first start, and records who runs
 * it. With `port`, the checkout keeps that port from now on.
 */
export async function start(
  cluster: Cluster,
  programs: Programs,
  options: { port?: number } = {},
): Promise<Started> {
  const began = performance.now()
  const state = await inspect(cluster)
  if (state.state === 'running') {
    if (options.port && options.port !== state.owner.port)
      throw new PostgresError(
        `It is running on port ${state.owner.port}: stop it first (footnote db stop) to move it to ${options.port}.`,
      )
    return {
      port: state.owner.port,
      pid: state.owner.pid,
      server: state.owner.server,
      already: true,
      initialised: false,
      cleared: null,
      orphan: null,
      ms: performance.now() - began,
    }
  }
  if (state.state === 'foreign') throw new PostgresError(foreign(cluster, state.pid))
  if (state.state === 'starting') throw new PostgresError(startingText(state.pid))
  if (state.state === 'orphaned') await stop(cluster, { programs })
  const me = await processInfo(process.pid)
  const recording: Starting = {
    starting: true,
    pid: process.pid,
    started: me?.started ?? '',
    marker: cluster.marker,
    port: 0,
    data: cluster.data,
  }
  await claim(cluster, recording)
  let port: number
  let initialised: boolean
  let pid: number | null
  let info: ProcessInfo | null
  try {
    await clearLock(cluster)
    const kept = await keptPort(cluster)
    port = options.port ?? (kept.kept ? kept.port : await choosePort(cluster))
    if (!(await portFree(port))) throw new PostgresError(portTaken(port))
    initialised = !(await exists(join(cluster.data, 'PG_VERSION')))
    // A cluster footnote cannot sign in to is not started.
    if (initialised) await initialise(cluster, programs)
    else await readPassword(cluster)
    if (!kept.kept || port !== kept.port) await writeJson(cluster.settings, { port })
    const settings = [
      `-p ${port}`,
      '-c listen_addresses=127.0.0.1',
      ...(process.platform === 'win32' ? [] : ["-c unix_socket_directories=''"]),
      `-c ${cluster.marker}`,
    ].join(' ')
    await writeJson(cluster.owner, { ...recording, port })
    try {
      // No pipes: the server inherits them and, on Windows, keeps them open, so a read of them
      // never ends. pg_ctl writes what it has to say to the log.
      await new Promise<void>((done, fail) => {
        spawn(
          join(programs.dir, 'bin', exe('pg_ctl')),
          ['start', '-D', cluster.data, '-l', cluster.log, '-w', '-t', '60', '-s', '-o', settings],
          { env: postgresEnv(), stdio: 'ignore', windowsHide: true },
        )
          .on('error', fail)
          .on('exit', (code) => (code === 0 ? done() : fail(new Error(`pg_ctl exited ${code}`))))
      })
    } catch {
      const log = await tail(cluster.log)
      throw new PostgresError(
        `PostgreSQL did not start.${log ? ` The end of ${cluster.log}:\n${log}` : ''}`,
      )
    }
    pid = await lockPid(cluster)
    info = pid ? await processInfo(pid) : null
    if (!pid || !info || !info.command.includes(cluster.marker)) {
      let stopped = true
      try {
        await pgCtlStop(cluster, programs, 60_000)
      } catch {
        stopped = false
      }
      throw new PostgresError(
        `PostgreSQL started, but its process could not be found to record it, so ${stopped ? 'it was stopped again' : 'it may still be running: footnote db stop stops it'}. See ${cluster.log}.`,
      )
    }
  } catch (error) {
    await rm(cluster.owner, { force: true })
    throw error
  }
  const owner: Owner = {
    pid,
    started: info.started,
    marker: cluster.marker,
    port,
    data: cluster.data,
    server: programs.server,
  }
  await writeJson(cluster.owner, owner)
  const server = await ask(cluster, port)
  return {
    port,
    pid,
    server,
    already: false,
    initialised,
    cleared: state.state === 'stopped' ? state.stale : null,
    orphan: state.state === 'orphaned' ? state.pid : null,
    ms: performance.now() - began,
  }
}

export type Stopped =
  | { was: 'running'; pid: number; orphaned: boolean; ms: number }
  | { was: 'stopped'; cleared: Owner | null }

async function pgCtlStop(cluster: Cluster, programs: Programs, timeoutMs: number): Promise<void> {
  await run(
    join(programs.dir, 'bin', exe('pg_ctl')),
    ['stop', '-D', cluster.data, '-m', 'fast', '-w', '-t', String(timeoutMs / 1000), '-s'],
    { env: postgresEnv(), windowsHide: true },
  )
}

/**
 * Stops this checkout's PostgreSQL with a fast shutdown (SIGINT: open sessions end, nothing is
 * lost), only when its process is the one recorded. Waits for it to end. Windows has no such
 * signal, so there pg_ctl stops it, which needs the programs; without them, or when it does not
 * end, the error says a clean stop is not proven.
 */
export async function stop(
  cluster: Cluster,
  options: { programs?: Programs; timeoutMs?: number } = {},
): Promise<Stopped> {
  const timeoutMs = options.timeoutMs ?? 60_000
  const began = performance.now()
  const state = await inspect(cluster)
  if (state.state === 'foreign') throw new PostgresError(foreign(cluster, state.pid))
  if (state.state === 'starting') throw new PostgresError(startingText(state.pid))
  if (state.state === 'stopped') {
    await clearStale(cluster)
    return { was: 'stopped', cleared: state.stale }
  }
  const owner =
    state.state === 'running'
      ? state.owner
      : { pid: state.pid, started: state.started, marker: cluster.marker }
  if (process.platform === 'win32') {
    const unproven = `PostgreSQL (process ${owner.pid}) may still be running: a clean stop is not proven on Windows.`
    if (!options.programs)
      throw new PostgresError(
        `${unproven} footnote cannot find the PostgreSQL programs to stop it.`,
      )
    try {
      await pgCtlStop(cluster, options.programs, timeoutMs)
    } catch {
      throw new PostgresError(`${unproven} See ${cluster.log}.`)
    }
  } else {
    try {
      process.kill(owner.pid, 'SIGINT')
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ESRCH') throw error
    }
  }
  while (isOwned(await processInfo(owner.pid), owner)) {
    if (performance.now() - began > timeoutMs)
      throw new PostgresError(
        `PostgreSQL (process ${owner.pid}) did not stop within ${timeoutMs / 1000} s. See ${cluster.log}.`,
      )
    await new Promise((done) => setTimeout(done, 50))
  }
  await rm(cluster.owner, { force: true })
  return {
    was: 'running',
    pid: owner.pid,
    orphaned: state.state === 'orphaned',
    ms: performance.now() - began,
  }
}

/** Deletes the cluster: its data folder, its log, its password and its record. The port is kept. */
export async function deleteCluster(cluster: Cluster): Promise<void> {
  const state = await inspect(cluster)
  if (state.state !== 'stopped') throw new PostgresError('Stop it first.')
  await rm(cluster.data, { recursive: true, force: true })
  await rm(`${cluster.data}.init`, { recursive: true, force: true })
  await rm(cluster.log, { force: true })
  await rm(cluster.password, { force: true })
  await rm(cluster.owner, { force: true })
}

/** The nearest folder that exists on the way to `path`: where a new one would be made. */
export async function nearestFolder(path: string): Promise<string> {
  let at = resolve(path)
  while (!(await exists(at)) && dirname(at) !== at) at = dirname(at)
  return at
}

/** The bytes free on the disk that holds `path`, or the nearest folder to it that exists. */
export async function freeBytes(path: string): Promise<number> {
  const disk = await statfs(await nearestFolder(path))
  return disk.bavail * disk.bsize
}
