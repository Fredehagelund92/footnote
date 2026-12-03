import { mkdtemp, readFile, rm, stat } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import pg from 'pg'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { run } from '../../src/cli/commands.ts'
import {
  DATABASE,
  demoKey,
  passwordsFile,
  prepareDatabase,
  resetDatabase,
  rolePasswords,
} from '../../src/cli/dev-database.ts'
import { clusterIn } from '../../src/cli/postgres.ts'

/*
  footnote dev's database on the real PostgreSQL 18: the demo built once into its template by
  db/prepare.ts, copied into the database the service runs on, kept on the next run with only new
  migrations applied, Footnote's roles signing in with their own passwords, and a reset that copies
  a fresh demo without building it again. The state lives in a checkout made for the test; the
  migrations and the seed are this one's. npm run test:embedded-postgres; CI runs it on Linux and
  macOS.
*/

const code = fileURLToPath(new URL('../../', import.meta.url))
let checkout: string
let port: number
const cluster = () => clusterIn(checkout)

async function footnote(...argv: string[]) {
  const out: string[] = []
  const code = await run(argv, {
    stdout: (text) => out.push(text),
    stderr: () => undefined,
    env: process.env,
    checkout,
  })
  return { code, out: out.join('') }
}

async function as<T extends pg.QueryResultRow>(
  user: string,
  password: string,
  database: string,
  sql: string,
): Promise<T[]> {
  const client = new pg.Client({ host: '127.0.0.1', port, user, password, database })
  await client.connect()
  try {
    return (await client.query<T>(sql)).rows
  } finally {
    await client.end()
  }
}

const superuser = async <T extends pg.QueryResultRow>(sql: string, database = 'postgres') =>
  as<T>('postgres', (await readFile(cluster().password, 'utf8')).trim(), database, sql)

beforeAll(async () => {
  checkout = await mkdtemp(join(tmpdir(), 'footnote-dev-db-'))
  expect((await footnote('db', 'start')).code).toBe(0)
  port = (JSON.parse((await footnote('db', 'status', '--json')).out) as { port: number }).port
})

afterAll(async () => {
  await footnote('db', 'stop')
  await rm(checkout, { recursive: true, force: true })
})

describe("footnote dev's database on the real PostgreSQL 18", () => {
  it('builds the demo once into its template, and copies it into the database footnote', async () => {
    const said: string[] = []
    const prepared = await prepareDatabase(cluster(), port, code, (line) => said.push(line))
    const key = await demoKey(code)
    expect(prepared).toMatchObject({
      copied: true,
      applied: 0,
      migrations: Number(key.head),
      demo: { built: true, template: key.template },
    })
    expect(said).toEqual([
      `Building the demo once for migration ${key.head}: one to a few minutes, by how busy this computer is. Every copy after it takes seconds.`,
    ])
    const databases = await superuser<{ name: string; template: boolean; connect: boolean }>(
      "select datname as name, datistemplate as template, datallowconn as connect from pg_database where datname like 'footnote%' order by 1",
    )
    expect(databases).toEqual([
      { name: DATABASE, template: false, connect: true },
      { name: key.template, template: true, connect: false },
    ])
  }, 600_000)

  it("signs Footnote's roles in with passwords of this checkout's own, kept for this user only", async () => {
    const passwords = await rolePasswords(cluster())
    if (process.platform !== 'win32')
      expect((await stat(passwordsFile(cluster()))).mode & 0o777).toBe(0o600)
    const [demo] = await as<{ items: number; ravi: number }>(
      'context_layer_api',
      passwords.api,
      DATABASE,
      "select (select count(*)::int from items) as items, (select count(*)::int from people where email = 'per_ravi@example.test') as ravi",
    )
    expect(demo!.items).toBeGreaterThan(1000)
    expect(demo!.ravi).toBe(1)
    await expect(as('context_layer_serve', passwords.serve, DATABASE, 'select 1')).resolves.toEqual(
      [{ '?column?': 1 }],
    )
    await expect(as('context_layer_api', 'not-its-password', DATABASE, 'select 1')).rejects.toThrow(
      /password authentication failed/,
    )
  })

  it('keeps the database and its changes on the next run, and applies only new migrations', async () => {
    const { owner } = await rolePasswords(cluster())
    await as('context_layer_owner', owner, DATABASE, 'create table kept_between_runs (id int)')
    const again = await prepareDatabase(cluster(), port, code, () => undefined)
    expect(again).toMatchObject({ copied: false, applied: 0, demo: { built: false } })
    expect(
      await superuser(
        "select count(*)::int as n from pg_tables where tablename = 'kept_between_runs'",
        DATABASE,
      ),
    ).toEqual([{ n: 1 }])
  })

  it('resets to a fresh copy of the demo without building it again', async () => {
    const said: string[] = []
    const fresh = await resetDatabase(cluster(), port, code, (line) => said.push(line))
    expect(fresh).toMatchObject({ copied: true, applied: 0, demo: { built: false } })
    expect(said).toEqual([])
    expect(fresh.ms).toBeLessThan(30_000)
    expect(
      await superuser(
        "select count(*)::int as n from pg_tables where tablename = 'kept_between_runs'",
        DATABASE,
      ),
    ).toEqual([{ n: 0 }])
  })

  it('refuses to reset while something is connected to the database', async () => {
    const passwords = await rolePasswords(cluster())
    const client = new pg.Client({
      host: '127.0.0.1',
      port,
      user: 'context_layer_api',
      password: passwords.api,
      database: DATABASE,
    })
    await client.connect()
    try {
      await expect(resetDatabase(cluster(), port, code, () => undefined)).rejects.toThrow(
        `Something is still connected to the database ${DATABASE}`,
      )
    } finally {
      await client.end()
    }
  })
})
