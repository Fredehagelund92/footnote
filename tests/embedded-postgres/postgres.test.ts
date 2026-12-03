import { execFileSync, spawn } from 'node:child_process'
import { access, mkdtemp, readdir, readFile, rm, stat } from 'node:fs/promises'
import { createServer, type Server } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import pg from 'pg'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { run } from '../../src/cli/commands.ts'
import {
  buildFor,
  cacheDir,
  clusterIn,
  findPrograms,
  portFree,
  processInfo,
} from '../../src/cli/postgres.ts'

/*
  footnote db on the real, pinned PostgreSQL 18, in a checkout made for the test: the download
  (into the user's cache, or FOOTNOTE_CACHE_DIR), a start on loopback with no Unix socket, the
  extensions and the uuidv7() Footnote's migrations use, a doctor with every line ok, a port another
  program holds named and left alone, a server footnote did not start left alone, a crash cleaned
  up, and a clean stop. Everything started here is stopped by its recorded process id.
  npm run test:embedded-postgres; CI runs it on Linux and macOS.
*/

let scratch: string
const checkouts: string[] = []

async function footnote(checkout: string, ...argv: string[]) {
  const out: string[] = []
  const err: string[] = []
  const code = await run(argv, {
    stdout: (text) => out.push(text),
    stderr: (text) => err.push(text),
    env: process.env,
    checkout,
  })
  return { code, out: out.join(''), err: err.join('') }
}

async function newCheckout(): Promise<string> {
  const checkout = await mkdtemp(join(scratch, 'checkout-'))
  checkouts.push(checkout)
  return checkout
}

const status = async (checkout: string) =>
  JSON.parse((await footnote(checkout, 'db', 'status', '--json')).out) as {
    state: string
    port: number
    pid?: number
  }

/** The superuser's password of the checkout the tests start, read from its file. */
let password = ''

async function query<T extends pg.QueryResultRow>(
  port: number,
  sql: string,
  as = password,
): Promise<T[]> {
  const client = new pg.Client({
    host: '127.0.0.1',
    port,
    user: 'postgres',
    database: 'postgres',
    password: as,
  })
  await client.connect()
  try {
    return (await client.query<T>(sql)).rows
  } finally {
    await client.end()
  }
}

const exists = (path: string) =>
  access(path).then(
    () => true,
    () => false,
  )

async function gone(pid: number) {
  for (let i = 0; i < 200 && (await processInfo(pid)); i++)
    await new Promise((done) => setTimeout(done, 50))
  return (await processInfo(pid)) === null
}

/** The port taken: postmaster.pid is written before the server binds it, so a port is held only a moment later. */
async function held(port: number) {
  for (let i = 0; i < 200 && (await portFree(port)); i++)
    await new Promise((done) => setTimeout(done, 50))
  return !(await portFree(port))
}

beforeAll(async () => {
  scratch = await mkdtemp(join(tmpdir(), 'footnote-embedded-'))
})

afterAll(async () => {
  for (const checkout of checkouts) await footnote(checkout, 'db', 'stop')
  await rm(scratch, { recursive: true, force: true })
})

describe('footnote db on the real PostgreSQL 18', () => {
  let checkout: string
  let port: number

  it('downloads the pinned build once, makes the cluster and starts it on loopback only', async () => {
    checkout = await newCheckout()
    const started = await footnote(checkout, 'db', 'start')
    expect(started.err).not.toMatch(/Error/)
    expect(started.code).toBe(0)
    expect(started.out).toMatch(
      /^Started this checkout's PostgreSQL 18\.6 on 127\.0\.0\.1:(\d+) \(process \d+\) in [\d.]+ s, with a new, empty cluster\.\nAddress: postgres:\/\/postgres@127\.0\.0\.1:\d+\/postgres, its password in .*postgres\.password\n/,
    )
    ;({ port } = await status(checkout))
    password = (await readFile(clusterIn(checkout).password, 'utf8')).trim()
    const [settings] = await query<{ listen: string; socket: string; version: string }>(
      port,
      "select current_setting('listen_addresses') listen, current_setting('unix_socket_directories') socket, current_setting('server_version') version",
    )
    expect(settings).toEqual({ listen: '127.0.0.1', socket: '', version: '18.6' })
    // The data folder is the checkout's; the programs are in the cache, outside it.
    expect(await readdir(join(checkout, '.footnote', 'dev'))).toEqual(
      expect.arrayContaining(['postgres', 'postgres.json', 'postgres.log', 'postgres.owner.json']),
    )
    const build = buildFor(process.platform, process.arch)
    if ('unsupported' in build) throw new Error(build.unsupported)
    expect(await findPrograms(cacheDir(process.env), build)).toMatchObject({ server: '18.6' })
  })

  it('lets no one in without the password, which only this user can read and nothing prints', async () => {
    expect(password).toMatch(/^[\w-]{32}$/)
    // Windows has no POSIX file modes.
    if (process.platform !== 'win32') {
      expect((await stat(clusterIn(checkout).password)).mode & 0o777).toBe(0o600)
    }
    await expect(query(port, 'select 1', 'not-the-password')).rejects.toThrow(
      /password authentication failed for user "postgres"/,
    )
    const said = [
      await footnote(checkout, 'db', 'status'),
      await footnote(checkout, 'db', 'status', '--json'),
      await footnote(checkout, 'doctor', '--json'),
    ]
    for (const { out, err } of said) expect(out + err).not.toContain(password)
  })

  it('has what Footnote’s migrations use: btree_gist, pg_trgm and uuidv7()', async () => {
    await query(
      port,
      'create extension if not exists btree_gist; create extension if not exists pg_trgm',
    )
    const [row] = await query<{ id: string }>(port, 'select uuidv7()::text id')
    expect(row!.id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-7/)
  })

  it('passes every doctor check while it runs', async () => {
    const doctor = await footnote(checkout, 'doctor')
    expect(doctor.out).toContain(
      `ok    Database     postgres://postgres@127.0.0.1:${port}/postgres answers: PostgreSQL 18.6`,
    )
    expect(doctor.out).toContain('Every check passed.')
    expect(doctor.code).toBe(0)
  })

  it('says it runs already, on the same port, when started again', async () => {
    const again = await footnote(checkout, 'db', 'start')
    expect(again.code).toBe(0)
    expect(again.out).toContain(`runs already on 127.0.0.1:${port}`)
  })

  it('names a port another program holds, and leaves that program alone', async () => {
    const other = await newCheckout()
    const holder: Server = createServer()
    await new Promise<void>((done) => holder.listen(0, '127.0.0.1', done))
    const held = (holder.address() as { port: number }).port
    try {
      const refused = await footnote(other, 'db', 'start', '--port', String(held))
      expect(refused.code).toBe(1)
      expect(refused.err).toContain(
        `Port ${held} on 127.0.0.1 is in use by another program. footnote did not start it and will not stop it.`,
      )
      expect(holder.listening).toBe(true)
      expect((await status(other)).state).toBe('stopped')
      // Refused before anything was made: no cluster, and the port is not kept.
      expect(await readdir(clusterIn(other).home).catch(() => [])).toEqual([])
    } finally {
      await new Promise((done) => holder.close(done))
    }
  })

  it('cleans up after a crash, and starts again', async () => {
    const { pid } = await status(checkout)
    process.kill(pid!, 'SIGKILL')
    expect(await gone(pid!)).toBe(true)
    expect(await status(checkout)).toMatchObject({ state: 'stopped', port })

    const restarted = await footnote(checkout, 'db', 'start')
    expect(restarted.code).toBe(0)
    expect(restarted.err).toContain(
      `(process ${pid}) had stopped without footnote: cleared what it left.`,
    )
    const now = await status(checkout)
    expect(now).toMatchObject({ state: 'running', port })
    expect(now.pid).not.toBe(pid)
    expect(await query(port, 'select 1 as one')).toEqual([{ one: 1 }])
  })

  it('stops cleanly: the process ends, the port is free, the record is gone, the data is kept', async () => {
    const { pid } = await status(checkout)
    const stopped = await footnote(checkout, 'db', 'stop')
    expect(stopped.code).toBe(0)
    expect(stopped.out).toMatch(
      new RegExp(
        `^Stopped this checkout's PostgreSQL \\(process ${pid}\\) in [\\d.]+ s\\. Its data is kept\\.\\n$`,
      ),
    )
    expect(await processInfo(pid!)).toBeNull()
    await expect(query(port, 'select 1')).rejects.toThrow()
    await expect(stat(clusterIn(checkout).owner)).rejects.toThrow()
    expect(await readdir(clusterIn(checkout).data)).toContain('PG_VERSION')
  })

  it('leaves a PostgreSQL it did not start alone, even on its own data folder', async () => {
    const cluster = clusterIn(checkout)
    const build = buildFor(process.platform, process.arch)
    if ('unsupported' in build) throw new Error(build.unsupported)
    const programs = await findPrograms(cacheDir(process.env), build)
    if (!('dir' in programs)) throw new Error(programs.missing)
    const pgCtl = join(programs.dir, 'bin', process.platform === 'win32' ? 'pg_ctl.exe' : 'pg_ctl')
    execFileSync(
      pgCtl,
      [
        'start',
        '-D',
        cluster.data,
        '-l',
        join(scratch, 'foreign.log'),
        '-w',
        '-s',
        '-o',
        `-p ${port} -c listen_addresses=127.0.0.1${process.platform === 'win32' ? '' : " -c unix_socket_directories=''"}`,
      ],
      { stdio: 'ignore' },
    )
    try {
      for (const action of ['start', 'stop']) {
        const refused = await footnote(checkout, 'db', action)
        expect(refused.code).toBe(1)
        expect(refused.err).toMatch(
          /(?:^|\n)A PostgreSQL that footnote did not start \(process \d+\) is using .*\. footnote leaves it alone/,
        )
      }
      await footnote(checkout, 'doctor')
      expect(await query(port, 'select 1 as one')).toEqual([{ one: 1 }])
    } finally {
      execFileSync(pgCtl, ['stop', '-D', cluster.data, '-m', 'fast', '-s'], { stdio: 'ignore' })
    }
  })

  it('stops a server whose start was cut short before it was recorded, and frees its port', async () => {
    const cluster = clusterIn(checkout)
    const commands = pathToFileURL(join(import.meta.dirname, '../../src/cli/commands.ts')).href
    const child = spawn(
      process.execPath,
      [
        '--input-type=module',
        '-e',
        `import { run } from ${JSON.stringify(commands)}
process.exitCode = await run(['db', 'start'], { stdout() {}, stderr() {}, env: process.env, checkout: ${JSON.stringify(checkout)} })`,
      ],
      { env: process.env, cwd: checkout, stdio: 'ignore' },
    )
    const exited = new Promise((done) => child.on('exit', done))
    for (let i = 0; i < 6000 && !(await exists(join(cluster.data, 'postmaster.pid'))); i++)
      await new Promise((done) => setTimeout(done, 5))
    const recording = JSON.parse(await readFile(cluster.owner, 'utf8')) as { starting?: boolean }
    expect(recording.starting).toBe(true)
    child.kill('SIGKILL')
    await exited
    const found = await status(checkout)
    expect(found).toMatchObject({ state: 'orphaned' })
    expect(await processInfo(found.pid!)).not.toBeNull()
    expect(await held(port)).toBe(true)

    const stopped = await footnote(checkout, 'db', 'stop')
    expect(stopped.code).toBe(0)
    expect(stopped.out).toContain(`orphaned PostgreSQL (process ${found.pid})`)
    expect(await gone(found.pid!)).toBe(true)
    expect(await portFree(port)).toBe(true)
    expect(await status(checkout)).toMatchObject({ state: 'stopped' })
  })
})
