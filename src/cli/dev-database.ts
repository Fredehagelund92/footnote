/**
 * `footnote dev`'s database on this checkout's own PostgreSQL (src/cli/postgres.ts): the database
 * `footnote`, prepared by db/prepare.ts in this process. The demo is built once into a template
 * database named by the newest migration and a digest of the migrations and the seed
 * (`footnote_demo_0039_<digest>`), then copied, so a fresh demo (`footnote reset`) takes
 * seconds, not the minutes a build takes. A template is marked as one only once its demo is
 * whole, so a build cut short is made again, never copied. Footnote's roles get passwords of this
 * checkout's own, kept beside the superuser's in a file only this user can read, since the server
 * asks every sign-in for one.
 */
import { createHash, randomBytes } from 'node:crypto'
import { readdir, readFile, rm, writeFile } from 'node:fs/promises'
import { join, relative } from 'node:path'
import pg from 'pg'
import { type Cluster, PostgresError, readPassword } from './postgres.ts'

/** The database the service runs on. */
export const DATABASE = 'footnote'
const TEMPLATE = 'footnote_demo_'

/** db/prepare.ts, loaded only by the commands that prepare the database: it brings the seed. */
const prepareModule = () => import('../../db/prepare.ts')

export type DemoKey = {
  /** The newest migration's number, as in 0039. */
  head: string
  /** sha256 of every migration and every file of the seed, by path and contents. */
  digest: string
  /** The template database's name. */
  template: string
}

async function filesUnder(root: string, folder = root): Promise<string[]> {
  const files: string[] = []
  for (const entry of await readdir(folder, { withFileTypes: true })) {
    const full = join(folder, entry.name)
    if (entry.isDirectory()) files.push(...(await filesUnder(root, full)))
    else if (entry.isFile()) files.push(full)
  }
  return files
}

/** The template the demo of this checkout's migrations and seed is kept in. */
export async function demoKey(checkout: string): Promise<DemoKey> {
  const migrations = join(checkout, 'db', 'migrations')
  const names = (await readdir(migrations)).filter((name) => name.endsWith('.sql')).sort()
  const head = names.at(-1)?.slice(0, 4)
  if (!head) throw new PostgresError(`${migrations} holds no migration`)
  const hash = createHash('sha256')
  for (const folder of [migrations, join(checkout, 'db', 'seed')])
    for (const file of (await filesUnder(folder)).sort()) {
      const contents = await readFile(file)
      hash.update(`${relative(checkout, file)}\0${contents.length}\0`).update(contents)
    }
  const digest = hash.digest('hex')
  return { head, digest, template: `${TEMPLATE}${head}_${digest.slice(0, 12)}` }
}

export type Passwords = Record<'owner' | 'api' | 'serve' | 'readonly', string>

/** The roles' passwords file: made once, readable by this user only (0600). */
export const passwordsFile = (cluster: Cluster) => join(cluster.home, 'roles.json')

/** The roles' passwords, made the first time they are asked for. */
export async function rolePasswords(cluster: Cluster): Promise<Passwords> {
  const file = passwordsFile(cluster)
  try {
    const kept = JSON.parse(await readFile(file, 'utf8')) as Partial<Passwords>
    if (kept.owner && kept.api && kept.serve && kept.readonly) return kept as Passwords
  } catch {
    // None yet, or unreadable: made again below, and given to the roles on the next prepare.
  }
  const made = Object.fromEntries(
    ['owner', 'api', 'serve', 'readonly'].map((kind) => [
      kind,
      randomBytes(24).toString('base64url'),
    ]),
  ) as Passwords
  await rm(file, { force: true })
  await writeFile(file, JSON.stringify(made, null, 2) + '\n', { mode: 0o600 })
  return made
}

/** The addresses each part signs in with, passwords included: never printed. */
export function addresses(
  port: number,
  superuser: string,
  passwords: Passwords,
  roles: Record<keyof Passwords, string>,
) {
  const at = (user: string, password: string, database: string) =>
    `postgres://${encodeURIComponent(user)}:${encodeURIComponent(password)}@127.0.0.1:${port}/${database}`
  return {
    superuser: (database = 'postgres') => at('postgres', superuser, database),
    owner: (database = DATABASE) => at(roles.owner, passwords.owner, database),
    api: at(roles.api, passwords.api, DATABASE),
    serve: at(roles.serve, passwords.serve, DATABASE),
  }
}

async function withClient<T>(url: string, use: (client: pg.Client) => Promise<T>): Promise<T> {
  const client = new pg.Client({ connectionString: url, connectionTimeoutMillis: 10_000 })
  await client.connect()
  try {
    return await use(client)
  } finally {
    await client.end()
  }
}

const quoted = (name: string) => `"${name.replaceAll('"', '""')}"`

type Databases = { name: string; template: boolean }[]
const databases = (client: pg.Client) =>
  client
    .query<{ name: string; template: boolean }>(
      'select datname as name, datistemplate as template from pg_database',
    )
    .then((result) => result.rows as Databases)

async function dropDatabase(client: pg.Client, name: string): Promise<void> {
  await client.query(`alter database ${quoted(name)} with is_template false allow_connections true`)
  await client.query(`drop database ${quoted(name)}`)
}

export type DemoBuilt = {
  /** The template was built now: the demo loaded into it, with how long that took. */
  built: boolean
  ms: number
  /** What the demo loaded, when it was built now. */
  loaded: string | null
}

/**
 * The demo's template, built when this checkout has none for its migrations and seed: the roles,
 * the migrations and the demo, as db/prepare.ts makes them, into a database of its own, which is
 * then marked as a template and closed to connections. Older templates are dropped.
 */
async function ensureTemplate(
  cluster: Cluster,
  port: number,
  key: DemoKey,
  say: (line: string) => void,
): Promise<DemoBuilt> {
  const began = performance.now()
  const prepare = await prepareModule()
  const passwords = await rolePasswords(cluster)
  const url = addresses(port, await readPassword(cluster), passwords, prepare.localRoles)
  const found = await withClient(url.superuser(), databases)
  const mine = found.find((database) => database.name === key.template)
  if (mine?.template) return { built: false, ms: performance.now() - began, loaded: null }
  await withClient(url.superuser(), async (client) => {
    // A template not marked as one is a build that was cut short: it is made again.
    if (mine) await dropDatabase(client, key.template)
  })
  say(
    `Building the demo once for migration ${key.head}: one to a few minutes, by how busy this computer is. Every copy after it takes seconds.`,
  )
  await prepare.migrateDatabase({
    bootstrapUrl: url.superuser(),
    migrateUrl: url.owner(key.template),
    rolePasswords: passwords,
  })
  const seeded = await prepare.seedDemoIfEmpty({
    seedUrl: url.superuser(key.template),
    cubeModelDir: prepare.demoModelDir,
  })
  if (typeof seeded === 'string')
    throw new PostgresError(`The demo did not load into ${key.template}: ${seeded}`)
  await withClient(url.superuser(), async (client) => {
    await client.query(
      `alter database ${quoted(key.template)} with is_template true allow_connections false`,
    )
    for (const old of found)
      if (old.name.startsWith(TEMPLATE) && old.name !== key.template)
        await dropDatabase(client, old.name)
  })
  return {
    built: true,
    ms: performance.now() - began,
    loaded: `${seeded.items.toLocaleString('en')} items, ${seeded.questions} test questions, ${seeded.story.suggestions} suggestions waiting`,
  }
}

export type Prepared = {
  /** The database was copied from the demo's template now. */
  copied: boolean
  /** The template, and whether it was built now. */
  demo: DemoBuilt & { template: string }
  /** Migrations applied to the database now. */
  applied: number
  /** Migrations in this checkout. */
  migrations: number
  ms: number
}

async function copyDemo(url: ReturnType<typeof addresses>, key: DemoKey, owner: string) {
  await withClient(url.superuser(), (client) =>
    client.query(
      `create database ${quoted(DATABASE)} template ${quoted(key.template)} owner ${quoted(owner)}`,
    ),
  )
}

/**
 * The database `footnote`, ready for the service: on the first run a copy of the demo, built into
 * its template first when there is none; on every run after, the same database, kept, with only
 * the new migrations applied. Then the roles' passwords and the grants, every time.
 */
export async function prepareDatabase(
  cluster: Cluster,
  port: number,
  checkout: string,
  say: (line: string) => void,
): Promise<Prepared> {
  const began = performance.now()
  const prepare = await prepareModule()
  const passwords = await rolePasswords(cluster)
  const url = addresses(port, await readPassword(cluster), passwords, prepare.localRoles)
  const key = await demoKey(checkout)
  const exists = (await withClient(url.superuser(), databases)).some((d) => d.name === DATABASE)
  let demo: DemoBuilt = { built: false, ms: 0, loaded: null }
  if (!exists) {
    demo = await ensureTemplate(cluster, port, key, say)
    await copyDemo(url, key, prepare.localRoles.owner)
  }
  const { applied } = await prepare.migrateDatabase({
    bootstrapUrl: url.superuser(),
    migrateUrl: url.owner(),
    rolePasswords: passwords,
  })
  return {
    copied: !exists,
    demo: { ...demo, template: key.template },
    applied,
    migrations: Number(key.head),
    ms: performance.now() - began,
  }
}

/**
 * A fresh demo: the database `footnote` dropped and copied again from the demo's template, which
 * is built first when this checkout's migrations or seed have changed since. Nothing may be
 * connected to it: the service is stopped first.
 */
export async function resetDatabase(
  cluster: Cluster,
  port: number,
  checkout: string,
  say: (line: string) => void,
): Promise<Prepared> {
  const prepare = await prepareModule()
  const url = addresses(
    port,
    await readPassword(cluster),
    await rolePasswords(cluster),
    prepare.localRoles,
  )
  await withClient(url.superuser(), async (client) => {
    try {
      await client.query(`drop database if exists ${quoted(DATABASE)}`)
    } catch (error) {
      if ((error as { code?: string }).code !== '55006') throw error
      throw new PostgresError(
        `Something is still connected to the database ${DATABASE} (${(error as Error).message}), so it was not deleted. Close it, then run footnote reset again.`,
      )
    }
  })
  return prepareDatabase(cluster, port, checkout, say)
}
