import { spawn } from 'node:child_process'
import { appendFile, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { createServer, type Server } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { run } from '../../src/cli/commands.ts'
import { demoKey } from '../../src/cli/dev-database.ts'
import {
  commands,
  devFiles,
  devPorts,
  down,
  follow,
  inspectDev,
  labeller,
  type DevRecord,
  portOpen,
  serviceEnv,
  serviceReader,
  stepLine,
  stopOwned,
  webEnv,
} from '../../src/cli/dev.ts'
import { cubeLine, packagesLine } from '../../src/cli/doctor.ts'
import { buildFor, clusterIn, processInfo, type Build } from '../../src/cli/postgres.ts'

/*
  `footnote dev`, `status`, `logs`, `down` and `reset` without a real PostgreSQL: what reaches the
  service and the web app, the ports a checkout keeps, the demo's template key, the labelled
  output, and the ownership rules that keep a stop off any process footnote dev did not start.
  tests/embedded-postgres/dev.test.ts prepares the real database.
*/

let scratch: string
beforeAll(async () => {
  scratch = await mkdtemp(join(tmpdir(), 'footnote-dev-'))
})
afterAll(async () => {
  await rm(scratch, { recursive: true, force: true })
})

const newCheckout = () => mkdtemp(join(scratch, 'checkout-'))

async function listening(host = '127.0.0.1'): Promise<{ server: Server; port: number }> {
  const server = createServer()
  await new Promise<void>((done) => server.listen(0, host, done))
  return { server, port: (server.address() as { port: number }).port }
}
const close = (server: Server) => new Promise((done) => server.close(done))

describe('what the parts are given', () => {
  const wiring = {
    checkout: '/work/footnote',
    cluster: clusterIn('/work/footnote'),
    ports: { service: 3100, web: 5200 },
    database: {
      api: 'postgres://context_layer_api:a@127.0.0.1:54321/footnote',
      serve: 'postgres://context_layer_serve:s@127.0.0.1:54321/footnote',
    },
  }
  const shell = {
    PATH: '/usr/bin',
    HOME: '/home/me',
    DATABASE_URL: 'postgres://someone@shared:5432/prod',
    DATABASE_URL_MIGRATE: 'postgres://owner@shared:5432/prod',
    PGPASSWORD: 'secret',
    MODELS: 'live',
    ANTHROPIC_API_KEY: 'sk-ant-secret',
    OPENAI_API_KEY: 'sk-secret',
    FOOTNOTE_AUTH: 'oidc',
    FOOTNOTE_SERVER_FOLDERS: '{"dbt-metricflow":"/mine"}',
    CUBE_MODEL_DIR: '/my/model',
    FOOTNOTE_PRODUCT_NAME: 'Acme Facts',
    FOOTNOTE_LAB_DRIVERS: 'on',
    PORT: '9999',
    NODE_ENV: 'production',
  }

  it('tells agents drivers on the demo, unless the shell says off', () => {
    const { FOOTNOTE_LAB_DRIVERS: _on, ...quiet } = shell
    expect(serviceEnv(quiet, wiring)).toMatchObject({ FOOTNOTE_LAB_DRIVERS: 'on' })
    expect(serviceEnv({ ...quiet, FOOTNOTE_LAB_DRIVERS: '' }, wiring)).toMatchObject({
      FOOTNOTE_LAB_DRIVERS: 'on',
    })
    expect(serviceEnv({ ...quiet, FOOTNOTE_LAB_DRIVERS: 'off' }, wiring)).toMatchObject({
      FOOTNOTE_LAB_DRIVERS: 'off',
    })
  })

  it("runs the service as the demo on this checkout's database, ports and scripted models", () => {
    const env = serviceEnv(shell, wiring)
    expect(env).toMatchObject({
      PATH: '/usr/bin',
      HOME: '/home/me',
      NODE_ENV: 'development',
      HOST: '127.0.0.1',
      PORT: '3100',
      DATABASE_URL: wiring.database.api,
      DATABASE_URL_SERVE: wiring.database.serve,
      MCP_RESOURCE_URL: 'http://localhost:3100/mcp',
      FOOTNOTE_WEB_ORIGINS: 'http://localhost:5200,http://127.0.0.1:5200',
      MODELS: 'mock',
      CUBE_MODEL_DIR: '/work/footnote/db/seed/cube',
      FOOTNOTE_PRODUCT_NAME: 'Acme Facts',
      // The drivers lab is on in the demo, which runs as development.
      FOOTNOTE_LAB_DRIVERS: 'on',
      FOOTNOTE_SECRETS_DIR: '/work/footnote/.footnote/dev/secrets',
    })
    // Nothing of the shell's points it at another database, provider, sign-in or definitions.
    for (const key of [
      'DATABASE_URL_MIGRATE',
      'PGPASSWORD',
      'ANTHROPIC_API_KEY',
      'OPENAI_API_KEY',
      'FOOTNOTE_AUTH',
      'FOOTNOTE_SERVER_FOLDERS',
    ])
      expect(env).not.toHaveProperty(key)
  })

  it('runs the web app in http mode, forwarding /api/v1 to the service', () => {
    const env = webEnv(shell, wiring.ports)
    expect(env).toMatchObject({
      VITE_API_MODE: 'http',
      FOOTNOTE_API_URL: 'http://127.0.0.1:3100',
      FOOTNOTE_PRODUCT_NAME: 'Acme Facts',
    })
    expect(env).not.toHaveProperty('DATABASE_URL')
    expect(env).not.toHaveProperty('ANTHROPIC_API_KEY')
  })

  it("names this checkout on each part's command line, and binds Vite to loopback", () => {
    const { service, web } = commands('/work/footnote', wiring.ports)
    expect(service).toEqual({
      argv: ['--watch', '/work/footnote/src/server/main.ts'],
      marker: '/work/footnote/src/server/main.ts',
    })
    expect(web.argv).toEqual([
      '/work/footnote/node_modules/vite/bin/vite.js',
      '--port',
      '5200',
      '--strictPort',
      '--host',
      '127.0.0.1',
    ])
    expect(web.marker).toBe(web.argv[0])
  })
})

describe('the ports a checkout keeps', () => {
  it('chooses open ones once and keeps them, and names a kept one another program takes', async () => {
    const checkout = await newCheckout()
    const cluster = clusterIn(checkout)
    const first = await devPorts(cluster)
    expect(first.kept).toBe(false)
    expect(first.ports.service).not.toBe(first.ports.web)
    expect(JSON.parse(await readFile(devFiles(cluster).settings, 'utf8'))).toEqual(first.ports)
    expect(await devPorts(cluster)).toEqual({ ports: first.ports, kept: true })

    const { server, port } = await listening()
    try {
      await writeFile(devFiles(cluster).settings, JSON.stringify({ ...first.ports, web: port }))
      await expect(devPorts(cluster)).rejects.toThrow(
        `Port ${port}, which this checkout keeps for the web app, is in use by another program. footnote did not start it and will not stop it.`,
      )
      await expect(devPorts(cluster)).rejects.toThrow('footnote dev --web-port <port>')
    } finally {
      await close(server)
    }
  })

  it('keeps the ports given, and refuses one port for both parts', async () => {
    const cluster = clusterIn(await newCheckout())
    const { server, port } = await listening()
    await close(server)
    expect((await devPorts(cluster, { web: port })).ports.web).toBe(port)
    expect((await devPorts(cluster)).ports.web).toBe(port)
    await expect(devPorts(cluster, { service: port })).rejects.toThrow(
      `The service and the web app cannot share port ${port}.`,
    )
  })

  it('takes a port answered on IPv6 only for taken: people open localhost', async () => {
    let six: { server: Server; port: number }
    try {
      six = await listening('::1')
    } catch {
      return // No IPv6 loopback on this computer.
    }
    try {
      expect(await portOpen(six.port)).toBe(false)
    } finally {
      await close(six.server)
    }
  })
})

describe("the demo's template", () => {
  async function checkoutWith(files: Record<string, string>) {
    const checkout = await newCheckout()
    for (const [path, contents] of Object.entries(files)) {
      await mkdir(join(checkout, path, '..'), { recursive: true })
      await writeFile(join(checkout, path), contents)
    }
    return checkout
  }
  const files = {
    'db/migrations/0001_schema.sql': 'create table a ();',
    'db/migrations/0002_more.sql': 'create table b ();',
    'db/migrations/latest.txt': '0002_more.sql',
    'db/seed/demo.ts': 'export {}',
    'db/seed/cube/orders.yml': 'cubes: []',
  }

  it('is named by the newest migration and a digest of the migrations and the seed', async () => {
    const key = await demoKey(await checkoutWith(files))
    expect(key.head).toBe('0002')
    expect(key.template).toBe(`footnote_demo_0002_${key.digest.slice(0, 12)}`)
    expect(key.template.length).toBeLessThanOrEqual(63)
    expect((await demoKey(await checkoutWith(files))).template).toBe(key.template)
  })

  it('changes with a new migration, a changed migration or a changed seed file', async () => {
    const base = (await demoKey(await checkoutWith(files))).template
    const changed = [
      { ...files, 'db/migrations/0003_new.sql': 'select 1;' },
      { ...files, 'db/migrations/0002_more.sql': 'create table c ();' },
      { ...files, 'db/seed/cube/orders.yml': 'cubes: [orders]' },
    ]
    for (const next of changed)
      expect((await demoKey(await checkoutWith(next))).template).not.toBe(base)
  })
})

describe('the output, labelled', () => {
  it("says the service's requests and warnings in words, and leaves out routine jobs", () => {
    const read = serviceReader()
    const line = (entry: object) => read(JSON.stringify(entry))
    expect(
      line({
        level: 30,
        reqId: 'r1',
        req: { method: 'GET', path: '/api/v1/inbox' },
        msg: 'incoming request',
      }),
    ).toBeNull()
    expect(
      line({
        level: 30,
        reqId: 'r1',
        res: { statusCode: 200 },
        responseTime: 13.7,
        msg: 'request completed',
      }),
    ).toBe('GET /api/v1/inbox 200 (14 ms)')
    expect(
      line({ level: 30, reqId: 'r9', res: { statusCode: 500 }, msg: 'request completed' }),
    ).toBe('a request 500')
    expect(line({ level: 30, job: 'outbox.relay', msg: 'job succeeded' })).toBeNull()
    expect(
      line({ level: 50, job: 'gaps.detect', msg: 'job failed', err: { message: 'boom' } }),
    ).toBe('error job failed: gaps.detect: boom')
    expect(line({ level: 30, msg: 'job runner started' })).toBe('job runner started')
    expect(line({ level: 40, msg: 'slow' })).toBe('warn slow')
    expect(read("Restarting 'src/server/main.ts'")).toBe("Restarting 'src/server/main.ts'")
  })

  it("labels each part's lines, without the terminal's colours", () => {
    const labelled = labeller()
    expect(labelled('web', '\u001b[32m  VITE v8 ready\u001b[39m')).toBe('web      VITE v8 ready')
    expect(
      labelled('service', JSON.stringify({ msg: 'incoming request', reqId: 'x', req: {} })),
    ).toBeNull()
    expect(labelled('web', '   ')).toBeNull()
    expect(stepLine({ ok: true, name: 'Service', said: 'http://127.0.0.1:3000', ms: 3012 })).toBe(
      'ok    Service        http://127.0.0.1:3000 (3.0 s)',
    )
    expect(stepLine({ ok: false, name: 'Preflight', said: 'Run: npm ci' })).toBe(
      'fail  Preflight      Run: npm ci',
    )
  })

  it('prints what the logs hold, and what is written to them while it follows', async () => {
    const folder = await newCheckout()
    const service = join(folder, 'service.log')
    const web = join(folder, 'web.log')
    await writeFile(service, JSON.stringify({ level: 30, msg: 'listening' }) + '\npartial')
    await writeFile(web, '')
    const printed: string[] = []
    const stop = new AbortController()
    const following = follow({ service, web }, (line) => printed.push(line), stop.signal, {
      fromStart: true,
    })
    await new Promise((done) => setTimeout(done, 300))
    // Appended, as the parts write: a file rewritten while it is read looks cut short.
    await appendFile(service, ' line\n')
    await appendFile(web, 'page reload src/web/routes/ask.tsx\n')
    await new Promise((done) => setTimeout(done, 400))
    stop.abort()
    await following
    expect(printed).toEqual([
      'service  listening',
      'service  partial line',
      'web      page reload src/web/routes/ask.tsx',
    ])
  })

  it('prints from the place given: a request opened before it follows keeps its method and path', async () => {
    const folder = await newCheckout()
    const service = join(folder, 'service.log')
    const before = JSON.stringify({ level: 30, msg: 'listening' }) + '\n'
    const opened = {
      level: 30,
      reqId: 'r1',
      req: { method: 'GET', path: '/api/v1/inbox' },
      msg: 'incoming request',
    }
    await writeFile(service, before + JSON.stringify(opened) + '\n')
    const printed: string[] = []
    const stop = new AbortController()
    const following = follow({ service }, (line) => printed.push(line), stop.signal, {
      from: { service: before.length },
    })
    await appendFile(
      service,
      JSON.stringify({
        level: 30,
        reqId: 'r1',
        res: { statusCode: 200 },
        responseTime: 14,
        msg: 'request completed',
      }) + '\n',
    )
    await new Promise((done) => setTimeout(done, 400))
    stop.abort()
    await following
    expect(printed).toEqual(['service  GET /api/v1/inbox 200 (14 ms)'])
  })
})

describe('what footnote dev owns', () => {
  const build = buildFor(process.platform, process.arch) as Build

  /** A stand-in part: a process group of its own whose command line carries the marker. */
  async function standIn(marker: string) {
    const child = spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)', marker], {
      detached: true,
      stdio: 'ignore',
    })
    await new Promise((done) => child.once('spawn', done))
    const info = await processInfo(child.pid!)
    return { child, owned: { pid: child.pid!, started: info!.started, marker } }
  }
  const gone = async (pid: number) => {
    for (let i = 0; i < 100 && (await processInfo(pid)); i++)
      await new Promise((done) => setTimeout(done, 50))
    return (await processInfo(pid)) === null
  }

  it.skipIf(process.platform === 'win32')(
    'stops a part only while it is the process recorded: its id, start time and marker',
    async () => {
      const { owned } = await standIn('footnote-dev-test-marker-a')
      try {
        expect(await stopOwned({ ...owned, started: 'another time' })).toBe(false)
        expect(await stopOwned({ ...owned, marker: 'not-on-its-line' })).toBe(false)
        expect(await processInfo(owned.pid)).not.toBeNull()
        expect(await stopOwned(owned)).toBe(true)
        expect(await gone(owned.pid)).toBe(true)
      } finally {
        try {
          process.kill(owned.pid)
        } catch {
          // Stopped above.
        }
      }
    },
  )

  it.skipIf(process.platform === 'win32')(
    'stops what a crashed run left, and nothing else, on footnote down',
    async () => {
      const checkout = await newCheckout()
      const cluster = clusterIn(checkout)
      const left = await standIn(join(checkout, 'src', 'server', 'main.ts'))
      const other = await standIn('another-checkout/src/server/main.ts')
      try {
        const record: DevRecord = {
          pid: 999_999_999,
          started: 'long ago',
          ports: { service: 3100, web: 5200 },
          postgres: true,
          children: {
            service: left.owned,
            web: {
              ...other.owned,
              marker: join(checkout, 'node_modules', 'vite', 'bin', 'vite.js'),
            },
          },
        }
        await mkdir(cluster.home, { recursive: true })
        await writeFile(devFiles(cluster).owner, JSON.stringify(record))
        expect(await inspectDev(cluster)).toEqual({ state: 'stopped', record, left: ['service'] })
        expect(await down(cluster, { cache: join(scratch, 'cache'), build })).toEqual([
          'Stopped the service, left running by a footnote dev that ended without stopping them.',
          "This checkout's PostgreSQL was not running.",
        ])
        expect(await gone(left.owned.pid)).toBe(true)
        expect(await processInfo(other.owned.pid)).not.toBeNull()
        expect(await inspectDev(cluster)).toEqual({ state: 'stopped', record: null, left: [] })
      } finally {
        for (const pid of [left.owned.pid, other.owned.pid])
          try {
            process.kill(pid)
          } catch {
            // Gone already.
          }
      }
    },
  )
})

describe('footnote dev, status, logs, down and reset, as typed', () => {
  async function footnote(checkout: string, ...argv: string[]) {
    const out: string[] = []
    const err: string[] = []
    const code = await run(argv, {
      stdout: (text) => out.push(text),
      stderr: (text) => err.push(text),
      env: { FOOTNOTE_CACHE_DIR: join(checkout, 'cache') },
      checkout,
    })
    return { code, out: out.join(''), err: err.join('') }
  }

  it('refuses wrong usage with exit status 2', async () => {
    const checkout = await newCheckout()
    for (const argv of [
      ['status', '--follow'],
      ['logs', 'database'],
      ['dev', '--web-port', '80'],
      ['status', '--service-port', '3001'],
      ['reset', '--delete'],
      ['down', 'now'],
    ])
      expect((await footnote(checkout, ...argv)).code).toBe(2)
  })

  it('says footnote dev is not running, with nothing to stop', async () => {
    const checkout = await newCheckout()
    const status = await footnote(checkout, 'status', '--json')
    expect(status.code).toBe(1)
    expect(JSON.parse(status.out)).toMatchObject({ running: false, pid: null })
    expect((await footnote(checkout, 'status')).out).toMatch(
      /^footnote dev is not running in this checkout\.\n-- {4}PostgreSQL {3}not running\n-- {4}Service {6}not running\n-- {4}Web app {6}not running\n$/,
    )
    const stopped = await footnote(checkout, 'down')
    expect(stopped.code).toBe(0)
    expect(stopped.out).toBe(
      "footnote dev was not running.\nThis checkout's PostgreSQL was not running.\n",
    )
  })

  it('prints the logs of the last run, labelled', async () => {
    const checkout = await newCheckout()
    const files = devFiles(clusterIn(checkout))
    await mkdir(join(checkout, '.footnote', 'dev'), { recursive: true })
    await writeFile(files.logs.service, JSON.stringify({ msg: 'listening' }) + '\n')
    await writeFile(files.logs.web, 'ready in 300 ms\n')
    expect((await footnote(checkout, 'logs')).out).toBe(
      'service  listening\nweb      ready in 300 ms\n',
    )
    expect((await footnote(checkout, 'logs', 'web')).out).toBe('web      ready in 300 ms\n')
  })

  it('deletes and replaces nothing without a yes', async () => {
    const checkout = await newCheckout()
    const reset = await footnote(checkout, 'reset')
    expect(reset.code).toBe(2)
    expect(reset.err).toContain('run it at a terminal to say yes, or pass --yes')
    const deleting = await footnote(checkout, 'down', '--delete')
    expect(deleting.code).toBe(2)
    expect(deleting.err).toContain('down --delete deletes')
  })
})

describe("footnote doctor's checks of a checkout", () => {
  it('passes the packages the lockfile names, and names each one that differs', async () => {
    const checkout = await newCheckout()
    expect(await packagesLine(checkout)).toBeNull()
    expect(await cubeLine(checkout)).toBeNull()
    await writeFile(
      join(checkout, 'package.json'),
      JSON.stringify({ dependencies: { a: '1.0.0' }, devDependencies: { b: '2.0.0' } }),
    )
    await writeFile(
      join(checkout, 'package-lock.json'),
      JSON.stringify({
        packages: {
          'node_modules/a': { version: '1.0.0' },
          'node_modules/b': { version: '2.0.0' },
        },
      }),
    )
    for (const [name, version] of [
      ['a', '1.0.0'],
      ['b', '1.9.0'],
    ]) {
      await mkdir(join(checkout, 'node_modules', name!), { recursive: true })
      await writeFile(
        join(checkout, 'node_modules', name!, 'package.json'),
        JSON.stringify({ version }),
      )
    }
    expect(await packagesLine(checkout)).toEqual({
      check: 'packages',
      ok: false,
      said: 'b is 1.9.0, the lockfile says 2.0.0. Run: npm ci',
    })
    await writeFile(
      join(checkout, 'node_modules', 'b', 'package.json'),
      JSON.stringify({ version: '2.0.0' }),
    )
    expect(await packagesLine(checkout)).toMatchObject({ ok: true })
    expect(await cubeLine(checkout)).toMatchObject({ check: 'cube', ok: false })
    expect((await cubeLine(checkout))!.said).toContain('npm rebuild @cubejs-backend/native')
  })
})
