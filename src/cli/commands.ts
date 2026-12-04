/**
 * `footnote`: the command-line tool for engineers and coding agents (FR-120). It writes through the
 * same API as the web form, so drafts and imports become suggestions in the same review queue, and
 * it checks item files and edition exports offline.
 */
import { spawn } from 'node:child_process'
import { readFile, rm, writeFile } from 'node:fs/promises'
import { basename } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import { ORPCError } from '@orpc/client'
import { parse } from 'yaml'
import type { ItemImportReport } from '../contract/index.ts'
import { DEFAULT_WEB_ORIGINS } from '../contract/limits.ts'
import { productNameFrom } from '../domain/brand.ts'
import { canonicalJson } from '../domain/canonical.ts'
import type { FormatFinding } from '../domain/draft.ts'
import { type EditionExport, verifyEditionExport } from '../domain/edition-export.ts'
import { offlineFindings, readItemFile } from '../domain/item-file.ts'
import { itemJsonSchema } from '../domain/item-version.ts'
import { check, describeCheck } from './check.ts'
import { createClient, type FootnoteClient } from './client.ts'
import { connectClaude } from './connect.ts'
import { DATABASE, passwordsFile, resetDatabase } from './dev-database.ts'
import {
  describeStatus,
  dev,
  devFiles,
  down,
  follow,
  inspectDev,
  type Part,
  runningText,
  status,
} from './dev.ts'
import { describeDoctor, doctor } from './doctor.ts'
import { operatorInvite } from './invite.ts'
import { liveModels } from './live.ts'
import {
  addressOf,
  buildFor,
  cacheDir,
  clusterIn,
  deleteCluster,
  ensurePrograms,
  findPrograms,
  foreign,
  inspect,
  startingText,
  orphanedText,
  keptPort,
  notTestedOnWindows,
  PostgresError,
  readJson,
  start,
  stop,
} from './postgres.ts'
import { appLook, provePage, readKept } from './prove-page.ts'

export type Io = {
  stdout(text: string): void
  stderr(text: string): void
  env: Record<string, string | undefined>
  fetch?: typeof globalThis.fetch
  /** The checkout footnote db and doctor keep their state in; this one unless given. */
  checkout?: string
  /** Asks the person at the terminal, and gives their answer; absent without a terminal. */
  ask?(question: string): Promise<string>
  /** Asks at the terminal with the answer not shown as it is typed; absent without a terminal. */
  secret?: (question: string) => Promise<string>
  /** Opens an address in the person's browser; absent without a terminal. */
  open?: (url: string) => Promise<boolean>
  /** Runs a program with the terminal as its own and gives its exit status: claude, for connect. */
  runProgram?: (command: string, args: readonly string[], cwd: string) => Promise<number>
}

/** The checkout this footnote runs from. */
const thisCheckout = fileURLToPath(new URL('../../', import.meta.url))

export const usage = `Usage: footnote <command> [options]

Commands that need no service:
  validate <file>     Check an item file (YAML or JSON): format, mention syntax and rows,
                      text that looks sensitive. Scope, vocabulary and mention targets need
                      the live edition: use import, which is a dry run by default.
  schema              Print the JSON Schema of the item format, mentions included.
  verify <file>       Recompute the digests of an edition export.
  prove page          Write the proof's review page, one static HTML file, from the answers a
                      run kept (prove --keep): --answers <file> --out <file>; --run <id>
                      (default the last run kept).

Commands for this checkout's own PostgreSQL 18 (macOS and Linux; Windows not tested yet), which
need nothing installed:
  db start            Start it on 127.0.0.1, on the port this checkout keeps: the first start
                      downloads the pinned PostgreSQL once (digest checked) into the user's cache
                      (FOOTNOTE_CACHE_DIR to move it) and makes the cluster in .footnote/dev.
                      --port <port> keeps another port. A port another program holds is named,
                      never taken.
  db stop             Stop it, only when it is the PostgreSQL this checkout started. Clears what a
                      run that crashed left.
  db status           Say whether it runs, where, and its address (exit status 1 when it does not).
  db reset            Delete its data folder, every database in it, after a yes (--yes to skip
                      the question). If it was running, it starts again with a new, empty one.
  doctor              Check, reading only, that this computer can run it: Node, the PostgreSQL
                      programs (the install marker matches the pinned build; --verify re-hashes
                      every file against the digests the download recorded), the port, the data
                      folder, the database when it runs, and the disk; in a checkout also its
                      packages (node_modules matches package-lock.json) and the binary that
                      reads the demo's definitions. One ok or fail line each (warn on Windows:
                      not tested yet); exit status 1 when one fails.

Commands that run the demo from this checkout, on its own PostgreSQL 18:
  dev                 Start everything in this terminal, each part once the one before answers:
                      preflight, PostgreSQL, the database (its migrations; the demo, built once
                      into a template and then copied), the service (node --watch), the web app
                      (Vite), then the real question footnote check asks. Ready only once it is
                      Checked; then each part's output, labelled. Ctrl+C stops what it started,
                      and only that. Once ready, it opens the web app in your browser, signed in
                      as Ravi Kapoor (--no-open does not). Scripted models: nothing leaves this
                      computer. --live uses real models instead, with the provider's key from
                      your shell or .env.local (ANTHROPIC_API_KEY by default): a missing key is
                      asked for at the terminal and never shown, and kept for next time only
                      after a yes, in a file only you can read. The ports are kept per checkout
                      (3000 and 5173 when free): --service-port <port> and --web-port <port>
                      keep others.
  status              Say whether footnote dev runs here, and whether each part answers (exit
                      status 1 when it does not run).
  logs [part]         Print what the service, the web app or PostgreSQL said in the last run
                      (part: service, web or postgres; default the service and the web app).
                      --follow keeps printing until Ctrl+C.
  down                Stop footnote dev here, or what a run that crashed left, and this checkout's
                      PostgreSQL. --delete also deletes its data folder, after a yes (--yes).
  reset               Replace the demo database with a fresh copy of the demo, after a yes
                      (--yes): every change made in it is lost. footnote dev must not be running.
  connect claude      Add this checkout's agents' doorway (http://localhost:<service port>/mcp)
                      to Claude Code, after a yes (--yes): runs claude mcp add in the folder you
                      run it from. Without Claude Code, prints the line to run.

Commands that use the database directly (the owner's address in DATABASE_URL_MIGRATE):
  invite <email>      Invite someone, and print the link to send them. --admin makes them an
                      Admin; --domain <id> (repeatable) makes them an owner of that domain. This
                      is how the first admin of an install that signs in with OIDC gets in.

Commands that run the service's code on its database (DATABASE_URL) and model keys:
  prove               Ask the same questions three ways (no context, one plain file, this
                      service's tools) and print a table of what each got right. Without
                      --questions <file or folder>, the invented company's dated batches;
                      --tries <n> (default 3); the scripted model unless --real --cap <dollars>,
                      which asks for a yes first; --keep <file> writes every answer and grade.
                      prove second-judge and prove hand-check check the judge on kept answers.
                      Its own options only; docs/prove.md explains the table.

Commands that use the service:
  check [url]         Say whether this install is ready, by answering a real question: through url
                      (the web app or the service; default --url), sign in as Ravi Kapoor, ask
                      "How did orders in Norway change in October 2026?" and need Checked with
                      the customs rule first; then the agents' doorway must ask an agent to sign
                      in, naming the address agents are given. Prints each step with its time.
                      --mcp <url> the doorway from here (default url/mcp); --agents <url> the
                      address agents are given, when that differs (default --mcp); --if-demo
                      checks an install that is not the demo without the question. --origin is
                      url's own unless given. VERCEL_AUTOMATION_BYPASS_SECRET is sent past
                      Vercel's protection, and never printed.
  draft <file>        Save one item as a draft suggestion. --submit sends it for review.
  import <file>       Check every item against the live edition; changes nothing.
                      --apply makes the suggestions (all or none) and submits them;
                      --drafts with --apply keeps them as drafts.
  import-tests <file> Check a file of test questions (YAML or JSON); changes nothing.
                      --apply saves them (all or none): new ones are created, changed
                      ones replaced (owners and deputies of their domains, admins).
  export [label]      Write the live edition, or the one named, as canonical JSON
                      (owners, deputies and admins).
  audit               Export the history log (admins).
                      --format jsonl|csv, --from YYYY-MM-DD, --to YYYY-MM-DD, --action name,
                      --request <id> (the request id its log lines carry)

Options:
  --url <url>         The service (FOOTNOTE_URL, else http://127.0.0.1:3000)
  --as <email>        Sign in as this person from the dev people file (FOOTNOTE_EMAIL)
  --origin <origin>   The origin to present for changes (FOOTNOTE_ORIGIN, else the first
                      of FOOTNOTE_WEB_ORIGINS, else the service's default, ${DEFAULT_WEB_ORIGINS[0]})
  --out <file>        Write the result to a file instead of standard output
  --json              Print the result as JSON, for scripts and agents
  --help              Show this help

An item file is a list of items, or an object with an "items" list; an edition export is one.
An item with an "id" suggests a change to that published item; without one, a new item.
Mentions are @[words](target) tokens in summaryMarkup and bodyMarkup.
A test question file is a list of questions, or an object with a "questions" list.
Templates with worked examples: docs/templates/.
Exit status: 0 done, 1 problems found, the service refused or a check step failed, 2 wrong usage.`

class UsageError extends Error {}

export const options = {
  url: { type: 'string' },
  as: { type: 'string' },
  origin: { type: 'string' },
  out: { type: 'string' },
  json: { type: 'boolean', default: false },
  help: { type: 'boolean', default: false },
  apply: { type: 'boolean', default: false },
  drafts: { type: 'boolean', default: false },
  submit: { type: 'boolean', default: false },
  format: { type: 'string', default: 'jsonl' },
  from: { type: 'string' },
  to: { type: 'string' },
  action: { type: 'string' },
  request: { type: 'string' },
  admin: { type: 'boolean', default: false },
  domain: { type: 'string', multiple: true },
  mcp: { type: 'string' },
  agents: { type: 'string' },
  'if-demo': { type: 'boolean', default: false },
  port: { type: 'string' },
  yes: { type: 'boolean', default: false },
  verify: { type: 'boolean', default: false },
  'service-port': { type: 'string' },
  'web-port': { type: 'string' },
  follow: { type: 'boolean', default: false },
  delete: { type: 'boolean', default: false },
  live: { type: 'boolean', default: false },
  'no-open': { type: 'boolean', default: false },
} as const

type Values = ReturnType<
  typeof parseArgs<{ options: typeof options; allowPositionals: true }>
>['values']

function describe(findings: readonly FormatFinding[]): string[] {
  return findings.map(
    (f) =>
      `    ${f.severity === 'error' ? 'error' : 'warning'} ${f.code}${f.field ? ` (${f.field})` : ''}: ${f.message}`,
  )
}
const hasErrors = (findings: readonly FormatFinding[]) =>
  findings.some((f) => f.severity === 'error')

async function readText(file: string): Promise<string> {
  try {
    return await readFile(file, 'utf8')
  } catch (error) {
    throw new UsageError(`Cannot read ${file}: ${(error as NodeJS.ErrnoException).code ?? 'error'}`)
  }
}

async function readDocument(file: string): Promise<unknown> {
  const text = await readText(file)
  try {
    return parse(text, { maxAliasCount: 0 }) as unknown
  } catch {
    throw new UsageError(`${file} is neither YAML nor JSON`)
  }
}

/**
 * `prove` runs the service's own code (src/server/run-prove.ts), which this tool may not import,
 * as a command of its own: it reads the terminal for its yes, and its output is passed on.
 */
function prove(args: readonly string[], io: Io): Promise<number> {
  const entry = fileURLToPath(new URL('../server/run-prove.ts', import.meta.url))
  return new Promise((done) => {
    const child = spawn(process.execPath, [entry, ...args], {
      env: io.env,
      stdio: ['inherit', 'pipe', 'pipe'],
    })
    child.stdout.on('data', (chunk: Buffer) => io.stdout(chunk.toString()))
    child.stderr.on('data', (chunk: Buffer) => io.stderr(chunk.toString()))
    child.on('close', (code) => done(code ?? 1))
  })
}

/** `prove page`: the review page of a kept run, written here, with no database or model. */
async function provePageCommand(args: readonly string[], io: Io): Promise<number> {
  let values
  try {
    values = parseArgs({
      args: [...args],
      options: { answers: { type: 'string' }, out: { type: 'string' }, run: { type: 'string' } },
      strict: true,
    }).values
  } catch (error) {
    io.stderr(`${(error as Error).message}\n\n${usage}\n`)
    return 2
  }
  if (!values.answers || !values.out) {
    io.stderr(`prove page needs --answers <file> (from prove --keep) and --out <file>\n`)
    return 2
  }
  let run
  try {
    run = await readKept(values.answers, values.run)
  } catch (error) {
    io.stderr(`${(error as Error).message}\n`)
    return 1
  }
  const page = provePage({
    run,
    product: productNameFrom(io.env.FOOTNOTE_PRODUCT_NAME),
    ...(await appLook()),
  })
  await writeFile(values.out, page)
  io.stdout(
    `Wrote the review page of proof run ${run.run} to ${values.out}: ${run.answers.length} answers to ${run.questions.length} questions.\n`,
  )
  return 0
}

export async function run(argv: readonly string[], io: Io): Promise<number> {
  if (argv[0] === 'prove')
    return argv[1] === 'page' ? provePageCommand(argv.slice(2), io) : prove(argv.slice(1), io)
  let parsed
  try {
    parsed = parseArgs({ args: [...argv], options, allowPositionals: true, strict: true })
  } catch (error) {
    io.stderr(`${(error as Error).message}\n\n${usage}\n`)
    return 2
  }
  const { values, positionals } = parsed
  const [command, ...rest] = positionals
  if (values.help) {
    io.stdout(usage + '\n')
    return 0
  }
  if (!command) {
    io.stderr(usage + '\n')
    return 2
  }
  const write = async (text: string) => {
    if (values.out) await writeFile(values.out, text)
    else io.stdout(text)
  }
  const print = (lines: string[], json: unknown) =>
    io.stdout(values.json ? JSON.stringify(json, null, 2) + '\n' : lines.join('\n') + '\n')
  const one = (what: string) => {
    if (rest.length !== 1) throw new UsageError(`${command} takes one ${what}`)
    return rest[0]!
  }
  try {
    if (values.verify && command !== 'doctor') throw new UsageError('--verify goes with doctor')
    if ((values['service-port'] || values['web-port']) && command !== 'dev')
      throw new UsageError('--service-port and --web-port go with dev')
    if (values.follow && command !== 'logs') throw new UsageError('--follow goes with logs')
    if (values.delete && command !== 'down') throw new UsageError('--delete goes with down')
    if ((values.live || values['no-open']) && command !== 'dev')
      throw new UsageError('--live and --no-open go with dev')
    switch (command) {
      case 'validate': {
        const file = readItemFile(await readDocument(one('file')))
        if (file.error) throw new UsageError(file.error)
        const entries = file.entries.map((entry) => ({
          index: entry.index,
          itemId: entry.itemId,
          title: entry.draft?.title ?? null,
          findings: offlineFindings(entry),
        }))
        const failed = entries.filter((e) => hasErrors(e.findings)).length
        print(
          [
            ...entries.flatMap((e) => [
              `${e.index}: ${e.itemId ?? 'new item'}${e.title ? ` "${e.title}"` : ''}`,
              ...describe(e.findings),
            ]),
            `${entries.length} items, ${failed} with errors`,
          ],
          { entries, failed },
        )
        return failed ? 1 : 0
      }
      case 'schema':
        if (rest.length) throw new UsageError('schema takes no arguments')
        await write(JSON.stringify(itemJsonSchema(), null, 2) + '\n')
        return 0
      case 'verify': {
        const document = (await readDocument(one('file'))) as EditionExport
        if (!document || typeof document !== 'object' || !Array.isArray(document.items))
          throw new UsageError('Expected an edition export')
        const check = await verifyEditionExport(document)
        const ok = check.edition && !check.items.length && !check.vocabulary.length
        print(
          [
            `edition ${document.edition?.label ?? '?'}: ${check.edition ? 'digest matches' : 'DIGEST DIFFERS'}`,
            ...check.items.map((id) => `  item ${id}: content does not give its digest`),
            ...check.vocabulary.map((key) => `  term ${key}: content does not give its digest`),
          ],
          check,
        )
        return ok ? 0 : 1
      }
    }
    if (command === 'invite') return await invite(one('email address'), values, io, print)
    if (command === 'check') return await checkCommand(rest, values, io, print)
    if (command === 'db') return await dbCommand(rest, values, io, print)
    if (['dev', 'status', 'logs', 'down', 'reset'].includes(command))
      return await devCommand(command, rest, values, io, print)
    if (command === 'connect') return await connectCommand(rest, values, io, print)
    if (command === 'doctor') {
      if (rest.length) throw new UsageError('doctor takes no arguments')
      const lines = await doctor({
        checkout: io.checkout ?? thisCheckout,
        cluster: clusterIn(io.checkout ?? thisCheckout),
        cache: cacheDir(io.env),
        node: process.versions.node,
        platform: process.platform,
        arch: process.arch,
        uid: process.getuid?.() ?? null,
        verify: values.verify,
      })
      print(describeDoctor(lines), { ok: lines.every((line) => line.ok), checks: lines })
      return lines.every((line) => line.ok) ? 0 : 1
    }
    if (!['draft', 'import', 'import-tests', 'export', 'audit'].includes(command))
      throw new UsageError(`Unknown command: ${command}`)
    const client = await connect(values, io)
    switch (command) {
      case 'draft':
        return await draft(client, one('file'), values, print)
      case 'import':
        return await importFile(client, one('file'), values, print)
      case 'import-tests':
        if (values.drafts) throw new UsageError('--drafts is for items; test questions have none')
        return await importTests(client, one('file'), values, print)
      case 'export': {
        if (rest.length > 1) throw new UsageError('export takes at most one edition label')
        const label = rest[0] ?? (await liveLabel(client))
        const document = await client.editions.export({ label })
        await write(canonicalJson(document) + '\n')
        if (values.out)
          io.stderr(
            `Wrote edition ${label}: ${document.items.length} items, digest ${document.digest}\n`,
          )
        return 0
      }
      case 'audit':
        return await audit(client, values, write, rest, io)
    }
    return 2
  } catch (error) {
    if (error instanceof UsageError) {
      io.stderr(`${error.message}\n\nRun footnote --help for the commands.\n`)
      return 2
    }
    if (error instanceof ORPCError) {
      const findings = (error.data as { findings?: FormatFinding[] } | undefined)?.findings
      const hint =
        error.code === 'UNAUTHORIZED'
          ? "Sign in as a person in the service's dev people file (--as, FOOTNOTE_EMAIL)."
          : error.code === 'FORBIDDEN' && command === 'audit'
            ? 'The history log is for admins.'
            : error.code === 'FORBIDDEN' && command === 'export'
              ? 'Editions are for owners, deputies and admins.'
              : error.code === 'FORBIDDEN' && command === 'import-tests'
                ? 'Test questions are kept by owners, deputies and admins.'
                : null
      io.stderr(
        [
          `The service refused: ${error.message} (${String(error.code)})`,
          ...(hint ? [hint] : []),
          ...describe(findings ?? []),
        ].join('\n') + '\n',
      )
      return 1
    }
    if (error instanceof PostgresError) {
      io.stderr(`${error.message}\n`)
      return 1
    }
    if (error instanceof TypeError && /fetch failed/.test(error.message)) {
      io.stderr(`Cannot reach the service at ${serviceUrl(values, io)}. Is it running?\n`)
      return 1
    }
    throw error
  }
}

const serviceUrl = (values: Values, io: Io) =>
  values.url ?? io.env.FOOTNOTE_URL ?? 'http://127.0.0.1:3000'

// The service checks the origin of every change, as for a browser (FOOTNOTE_WEB_ORIGINS).
const changesOrigin = (values: Values, io: Io) =>
  values.origin ??
  io.env.FOOTNOTE_ORIGIN ??
  io.env.FOOTNOTE_WEB_ORIGINS?.split(',')[0]?.trim() ??
  DEFAULT_WEB_ORIGINS[0]

async function connect(values: Values, io: Io): Promise<FootnoteClient> {
  const url = serviceUrl(values, io)
  if (!URL.canParse(url)) throw new UsageError(`Not a URL: ${url}`)
  const email = values.as ?? io.env.FOOTNOTE_EMAIL
  if (!email) throw new UsageError('Say who you are: --as <email> or FOOTNOTE_EMAIL')
  const origin = changesOrigin(values, io)
  const connection = createClient({ url, origin, ...(io.fetch ? { fetch: io.fetch } : {}) })
  await connection.signIn(email)
  return connection.client
}

/**
 * `check`: the address given is the one people open, so it is also the origin changes come from,
 * unless --origin says otherwise; with none, the service the other commands use. Vercel's
 * protection lets the check past with the project's bypass secret, sent on every request.
 */
async function checkCommand(
  rest: string[],
  values: Values,
  io: Io,
  print: (lines: string[], json: unknown) => void,
): Promise<number> {
  if (rest.length > 1) throw new UsageError('check takes at most one address')
  const given = rest[0]
  const url = given ?? serviceUrl(values, io)
  const origin =
    given && !values.origin && !io.env.FOOTNOTE_ORIGIN ? null : changesOrigin(values, io)
  for (const address of [url, origin, values.mcp, values.agents])
    if (address != null && !URL.canParse(address)) throw new UsageError(`Not a URL: ${address}`)
  const mcp = values.mcp ?? new URL('/mcp', url).href
  const bypass = io.env.VERCEL_AUTOMATION_BYPASS_SECRET
  const send = io.fetch ?? globalThis.fetch
  const result = await check({
    url,
    origin: origin ?? new URL(url).origin,
    mcp,
    agents: values.agents ?? mcp,
    ifDemo: values['if-demo'],
    fetch: bypass
      ? (input, init) => {
          const request = new Request(input, init)
          request.headers.set('x-vercel-protection-bypass', bypass)
          return send(request)
        }
      : send,
  })
  print(describeCheck(result, productNameFrom(io.env.FOOTNOTE_PRODUCT_NAME)), result)
  return result.ready || result.up ? 0 : 1
}

/** `db start|stop|status|reset`: this checkout's own PostgreSQL (src/cli/postgres.ts). */
async function dbCommand(
  rest: string[],
  values: Values,
  io: Io,
  print: (lines: string[], json: unknown) => void,
): Promise<number> {
  const [action, ...more] = rest
  if (!action || !['start', 'stop', 'status', 'reset'].includes(action) || more.length)
    throw new UsageError('db takes one of start, stop, status or reset')
  const port = values.port === undefined ? undefined : Number(values.port)
  if (port !== undefined && (!Number.isInteger(port) || port < 1024 || port > 65535))
    throw new UsageError(`--port is a number from 1024 to 65535, not ${values.port}`)
  if (port !== undefined && action !== 'start') throw new UsageError('--port goes with db start')
  const build = buildFor(process.platform, process.arch)
  if ('unsupported' in build) throw new PostgresError(build.unsupported)
  const cluster = clusterIn(io.checkout ?? thisCheckout)
  const say = (line: string) => io.stderr(`${line}\n`)
  const warning = notTestedOnWindows()
  if (warning) say(`Warning: ${warning}`)
  const stopIt = async () => {
    const found = await findPrograms(cacheDir(io.env), build)
    return stop(cluster, 'dir' in found ? { programs: found } : {})
  }
  const seconds = (ms: number) => `${(ms / 1000).toFixed(1)} s`
  const cleared = (pid: number) =>
    `The PostgreSQL this checkout last started (process ${pid}) had stopped without footnote: cleared what it left.`

  if (action === 'status') {
    const state = await inspect(cluster)
    const { port: kept } = await keptPort(cluster)
    if (state.state === 'running') {
      const { owner } = state
      print(
        [
          `PostgreSQL ${owner.server}, this checkout's own, runs on 127.0.0.1:${owner.port} (process ${owner.pid}).`,
          `Address: ${addressOf(owner.port)}, its password in ${cluster.password}`,
          `Data: ${cluster.data}`,
        ],
        {
          state: 'running',
          port: owner.port,
          pid: owner.pid,
          server: owner.server,
          address: addressOf(owner.port),
          passwordFile: cluster.password,
          data: cluster.data,
        },
      )
      return 0
    }
    if (state.state === 'foreign') {
      print([foreign(cluster, state.pid)], { state: 'foreign', pid: state.pid, data: cluster.data })
      return 1
    }
    if (state.state === 'orphaned') {
      print([orphanedText(state.pid)], { state: 'orphaned', pid: state.pid, data: cluster.data })
      return 1
    }
    if (state.state === 'starting') {
      print([startingText(state.pid)], { state: 'starting', pid: state.pid, data: cluster.data })
      return 1
    }
    print(
      [
        `This checkout's PostgreSQL is not running${state.stale ? ` (it stopped without footnote: process ${state.stale.pid})` : ''}. footnote db start starts it on 127.0.0.1:${kept}.`,
      ],
      { state: 'stopped', port: kept, data: cluster.data, stale: state.stale !== null },
    )
    return 1
  }

  if (action === 'stop') {
    const stopped = await stopIt()
    if (stopped.was === 'running')
      print(
        [
          `Stopped this checkout's ${stopped.orphaned ? 'orphaned ' : ''}PostgreSQL (process ${stopped.pid}) in ${seconds(stopped.ms)}. Its data is kept.`,
        ],
        stopped,
      )
    else
      print(
        [
          stopped.cleared
            ? cleared(stopped.cleared.pid)
            : "This checkout's PostgreSQL was not running.",
        ],
        stopped,
      )
    return 0
  }

  if (action === 'reset') {
    const state = await inspect(cluster)
    if (state.state === 'foreign') throw new PostgresError(foreign(cluster, state.pid))
    if (state.state === 'starting') throw new PostgresError(startingText(state.pid))
    const question = `This deletes ${cluster.data}, every database in it. Type yes to go on: `
    if (!values.yes) {
      if (!io.ask)
        throw new UsageError(
          `db reset deletes ${cluster.data}, every database in it: run it at a terminal to say yes, or pass --yes`,
        )
      if ((await io.ask(question)).trim().toLowerCase() !== 'yes') {
        print(['Nothing was deleted.'], { reset: false })
        return 1
      }
    }
    const wasRunning = state.state === 'running' || state.state === 'orphaned'
    if (wasRunning) await stopIt()
    await deleteCluster(cluster)
    say(`Deleted ${cluster.data}.`)
    if (!wasRunning) {
      print(['The next footnote db start makes a new, empty cluster.'], {
        reset: true,
        running: false,
      })
      return 0
    }
  }

  const programs = await ensurePrograms(cacheDir(io.env), build, {
    ...(io.fetch ? { fetch: io.fetch } : {}),
    say,
  })
  const started = await start(cluster, programs, port === undefined ? {} : { port })
  if (started.cleared) say(cleared(started.cleared.pid))
  if (started.orphan)
    say(
      `Found an orphaned footnote server (process ${started.orphan}), a start cut short: stopped it, and started afresh.`,
    )
  print(
    [
      started.already
        ? `This checkout's PostgreSQL ${started.server} runs already on 127.0.0.1:${started.port} (process ${started.pid}).`
        : `Started this checkout's PostgreSQL ${started.server} on 127.0.0.1:${started.port} (process ${started.pid}) in ${seconds(started.ms)}${started.initialised ? ', with a new, empty cluster' : ''}.`,
      `Address: ${addressOf(started.port)}, its password in ${cluster.password}`,
      'footnote db stop stops it.',
    ],
    {
      ...started,
      address: addressOf(started.port),
      passwordFile: cluster.password,
      data: cluster.data,
    },
  )
  return 0
}

const portOption = (name: string, value: string | undefined) => {
  if (value === undefined) return undefined
  const port = Number(value)
  if (!Number.isInteger(port) || port < 1024 || port > 65535)
    throw new UsageError(`--${name} is a number from 1024 to 65535, not ${value}`)
  return port
}

/**
 * Runs until Ctrl+C (or a footnote down from another terminal), then gives the signal, saying
 * `stopping` once when there is something to stop.
 */
function untilStopped(io: Io, stopping?: string): { signal: AbortSignal; release(): void } {
  const controller = new AbortController()
  const stopIt = () => {
    if (!controller.signal.aborted && stopping) io.stderr(`\n${stopping}\n`)
    controller.abort()
  }
  const signals = ['SIGINT', 'SIGTERM', 'SIGHUP'] as const
  for (const name of signals) process.on(name, stopIt)
  return {
    signal: controller.signal,
    release: () => {
      for (const name of signals) process.off(name, stopIt)
    },
  }
}

/** `dev`, `status`, `logs`, `down` and `reset`: the demo from this checkout (src/cli/dev.ts). */
async function devCommand(
  command: string,
  rest: string[],
  values: Values,
  io: Io,
  print: (lines: string[], json: unknown) => void,
): Promise<number> {
  const checkout = io.checkout ?? thisCheckout
  const cluster = clusterIn(checkout)
  const cache = cacheDir(io.env)
  const build = buildFor(process.platform, process.arch)
  if ('unsupported' in build) throw new PostgresError(build.unsupported)
  const say = (line: string) => io.stderr(`${line}\n`)
  const ask = async (question: string, refusal: string) => {
    if (values.yes) return true
    if (!io.ask) throw new UsageError(refusal)
    return (await io.ask(question)).trim().toLowerCase() === 'yes'
  }
  if (command !== 'logs' && rest.length) throw new UsageError(`${command} takes options only`)

  if (command === 'dev') {
    const warning = notTestedOnWindows()
    if (warning) say(`Warning: ${warning}`)
    const service = portOption('service-port', values['service-port'])
    const web = portOption('web-port', values['web-port'])
    // Real models need their key before anything starts: asked for here, at the terminal.
    const live = values.live
      ? await liveModels({
          env: io.env,
          say,
          ...(io.secret ? { secret: io.secret } : {}),
          ...(io.ask ? { ask: (question: string) => io.ask!(question) } : {}),
        })
      : null
    if (live && 'refused' in live) {
      say(live.refused)
      return 1
    }
    const stopping = untilStopped(
      io,
      'Stopping what footnote dev started. The service first finishes the jobs it is running, for up to 10 s.',
    )
    try {
      return await dev({
        checkout,
        cluster,
        build,
        cache,
        env: io.env,
        ports: { ...(service ? { service } : {}), ...(web ? { web } : {}) },
        product: productNameFrom(io.env.FOOTNOTE_PRODUCT_NAME),
        print: (line) => io.stdout(`${line}\n`),
        signal: stopping.signal,
        ...(io.fetch ? { fetch: io.fetch } : {}),
        live,
        ...(io.open && !values['no-open'] ? { open: io.open } : {}),
      })
    } finally {
      stopping.release()
    }
  }

  if (command === 'status') {
    const result = await status(cluster, io.fetch)
    print(describeStatus(result), result)
    return result.running && result.parts.every((part) => part.ok) ? 0 : 1
  }

  if (command === 'logs') {
    if (rest.length > 1 || (rest[0] && !['service', 'web', 'postgres'].includes(rest[0])))
      throw new UsageError('logs takes one of service, web or postgres, or nothing for both parts')
    const files = devFiles(cluster)
    const all = { ...files.logs, postgres: cluster.log }
    const parts = (rest.length ? rest : ['service', 'web']) as (Part | 'postgres')[]
    const logs = Object.fromEntries(parts.map((part) => [part, all[part]]))
    const stopping = values.follow ? untilStopped(io) : null
    try {
      const shown = new AbortController()
      if (!stopping) shown.abort()
      await follow(logs, (line) => io.stdout(`${line}\n`), stopping?.signal ?? shown.signal, {
        fromStart: true,
      })
    } finally {
      stopping?.release()
    }
    return 0
  }

  if (command === 'down') {
    if (values.delete) {
      const state = await inspect(cluster)
      if (state.state === 'foreign') throw new PostgresError(foreign(cluster, state.pid))
      const yes = await ask(
        `This stops footnote dev and deletes ${cluster.data}, every database in it. Type yes to go on: `,
        `down --delete deletes ${cluster.data}, every database in it: run it at a terminal to say yes, or pass --yes`,
      )
      if (!yes) {
        print(['Nothing was stopped or deleted.'], { down: false })
        return 1
      }
    }
    const said = await down(cluster, { cache, build })
    if (values.delete) {
      await deleteCluster(cluster)
      await rm(passwordsFile(cluster), { force: true })
      said.push(`Deleted ${cluster.data}. The next footnote dev builds the demo again.`)
    }
    print(said, { down: true, deleted: values.delete, said })
    return 0
  }

  // reset
  const running = await inspectDev(cluster)
  if (running.state === 'running')
    throw new PostgresError(
      `${runningText(running.record.pid)} Stop it first (Ctrl+C in its terminal, or footnote down), then run footnote reset.`,
    )
  const state = await inspect(cluster)
  if (state.state === 'foreign') throw new PostgresError(foreign(cluster, state.pid))
  if (state.state === 'starting') throw new PostgresError(startingText(state.pid))
  const yes = await ask(
    `This replaces the database ${DATABASE} with a fresh copy of the demo: every change made in it is lost. Type yes to go on: `,
    `reset replaces the database ${DATABASE} with a fresh copy of the demo: run it at a terminal to say yes, or pass --yes`,
  )
  if (!yes) {
    print(['Nothing was changed.'], { reset: false })
    return 1
  }
  const programs = await ensurePrograms(cache, build, {
    ...(io.fetch ? { fetch: io.fetch } : {}),
    say,
  })
  const started = await start(cluster, programs)
  try {
    const prepared = await resetDatabase(cluster, started.port, checkout, say)
    print(
      [
        `The database ${DATABASE} is a fresh copy of the demo (${prepared.demo.built ? `built into ${prepared.demo.template} first, ` : ''}${(prepared.ms / 1000).toFixed(1)} s). footnote dev starts on it.`,
      ],
      { reset: true, ...prepared },
    )
  } finally {
    if (!started.already) await stop(cluster, { programs })
  }
  return 0
}

/** Runs a program with this terminal as its own, and gives its exit status. */
function runProgram(command: string, args: readonly string[], cwd: string): Promise<number> {
  return new Promise((done) => {
    const child = spawn(command, [...args], { cwd, stdio: 'inherit' })
    child.once('error', () => done(127))
    child.once('exit', (code) => done(code ?? 1))
  })
}

/**
 * `connect claude`: Claude Code connects to this checkout's agents' doorway, at the service port the
 * checkout keeps (src/cli/connect.ts), from the folder the person runs footnote in (npm run starts
 * it in the checkout, and says where the person was in INIT_CWD).
 */
async function connectCommand(
  rest: string[],
  values: Values,
  io: Io,
  print: (lines: string[], json: unknown) => void,
): Promise<number> {
  if (rest.length !== 1 || rest[0] !== 'claude') throw new UsageError('connect takes claude')
  const cluster = clusterIn(io.checkout ?? thisCheckout)
  const ports = await readJson<{ service?: number }>(devFiles(cluster).settings)
  if (!ports?.service)
    throw new PostgresError(
      'footnote dev has not run in this checkout yet, so it keeps no address for agents: run footnote dev first.',
    )
  const address = `http://localhost:${ports.service}/mcp`
  const folder = io.env.INIT_CWD || process.cwd()
  const lines: string[] = []
  const say = values.json
    ? (line: string) => lines.push(line)
    : (line: string) => io.stdout(`${line}\n`)
  const result = await connectClaude(
    address,
    folder,
    {
      env: io.env,
      say,
      ...(io.ask ? { ask: (question: string) => io.ask!(question) } : {}),
      runProgram: io.runProgram ?? runProgram,
    },
    values.yes,
  )
  if (!result.connected && result.reason === 'no-terminal')
    throw new UsageError(
      `connect claude runs claude mcp add --transport http footnote ${address}: run it at a terminal to say yes, or pass --yes`,
    )
  if (values.json) print([], { ...result, said: lines })
  return result.connected ? 0 : 1
}

async function liveLabel(client: FootnoteClient): Promise<string> {
  for (let offset = 0; ; offset += 100) {
    const page = await client.editions.list({ limit: 100, offset })
    const live = page.find((edition) => edition.live)
    if (live) return live.label
    if (page.length < 100) throw new UsageError('There is no live edition yet')
  }
}

async function draft(
  client: FootnoteClient,
  path: string,
  values: Values,
  print: (lines: string[], json: unknown) => void,
): Promise<number> {
  const file = readItemFile(await readDocument(path))
  if (file.error) throw new UsageError(file.error)
  if (file.entries.length !== 1)
    throw new UsageError('draft takes a file with one item; import takes several')
  const entry = file.entries[0]!
  if (!entry.draft || hasErrors(entry.findings)) {
    print(['The item is not valid:', ...describe(entry.findings)], { findings: entry.findings })
    return 1
  }
  let proposal = await client.proposals.create({
    draft: entry.draft,
    ...(entry.itemId ? { itemId: entry.itemId } : {}),
    channel: 'command_line',
  })
  if (values.submit)
    proposal = await client.proposals.submit({ id: proposal.id, revision: proposal.revision })
  print(
    [
      `Suggestion ${proposal.number} (${proposal.id}) is ${proposal.state === 'submitted' ? 'waiting for review' : `a ${proposal.state}`}, domain ${proposal.areaId}`,
      ...describe(proposal.findings),
    ],
    proposal,
  )
  return 0
}

async function importFile(
  client: FootnoteClient,
  path: string,
  values: Values,
  print: (lines: string[], json: unknown) => void,
): Promise<number> {
  if (values.drafts && !values.apply) throw new UsageError('--drafts goes with --apply')
  const report: ItemImportReport = await client.imports.items({
    content: await readText(path),
    dryRun: !values.apply,
    submit: !values.drafts,
    sourceName: basename(path).slice(0, 200),
  })
  const { counts } = report
  const outcome = report.error
    ? report.error
    : report.applied
      ? `Imported as batch ${report.batchId}: ${counts.create} new, ${counts.change} changed, ${counts.unchanged} unchanged${values.drafts ? ' (drafts)' : ', waiting for review'}`
      : counts.errors
        ? `Nothing imported: ${counts.errors} of ${report.entries.length} items have errors`
        : `Dry run: ${counts.create} new, ${counts.change} changed, ${counts.unchanged} unchanged. Run again with --apply to make the suggestions.`
  print(
    [
      ...report.entries.flatMap((e) => [
        [
          `${e.index}: ${e.action}`,
          e.itemId,
          e.title && `"${e.title}"`,
          e.proposalId && `-> suggestion ${e.proposalId}`,
        ]
          .filter(Boolean)
          .join(' '),
        ...describe(e.findings),
      ]),
      outcome,
    ],
    report,
  )
  return report.error || counts.errors ? 1 : 0
}

async function importTests(
  client: FootnoteClient,
  path: string,
  values: Values,
  print: (lines: string[], json: unknown) => void,
): Promise<number> {
  const report = await client.evals.questions.import({
    content: await readText(path),
    dryRun: !values.apply,
  })
  const counts = `${report.created.length} new, ${report.updated.length} changed, ${report.unchanged.length} unchanged`
  const outcome = report.errors.length
    ? `Nothing saved: ${report.errors.length} with errors`
    : report.applied
      ? `Saved: ${counts}`
      : `Dry run: ${counts}. Run again with --apply to save them.`
  print(
    [
      ...report.errors.map(
        (e) => `${e.index < 0 ? 'file' : `${e.index}: ${e.id ?? 'question'}`}: ${e.message}`,
      ),
      ...report.created.map((id) => `new ${id}`),
      ...report.updated.map((id) => `changed ${id}`),
      outcome,
    ],
    report,
  )
  return report.errors.length ? 1 : 0
}

async function audit(
  client: FootnoteClient,
  values: Values,
  write: (text: string) => Promise<void>,
  rest: string[],
  io: Io,
): Promise<number> {
  if (rest.length) throw new UsageError('audit takes options only')
  const format = values.format === 'csv' ? 'csv' : values.format === 'jsonl' ? 'jsonl' : null
  if (!format) throw new UsageError('--format is jsonl or csv')
  const filters = {
    ...(values.from ? { from: values.from } : {}),
    ...(values.to ? { to: values.to } : {}),
    ...(values.action ? { action: values.action } : {}),
    ...(values.request ? { requestId: values.request } : {}),
  }
  let content = ''
  let after: number | undefined
  let chain
  for (;;) {
    const page = await client.audit.export({
      ...filters,
      format,
      ...(after === undefined ? {} : { after }),
    })
    // A CSV page repeats the header row; keep the first.
    content +=
      after !== undefined && page.format === 'csv'
        ? page.content.slice(page.content.indexOf('\n') + 1)
        : page.content
    chain = page.chain
    if (page.next === null) break
    after = page.next
  }
  await write(content)
  if (!chain.verified) {
    io.stderr(`The history log's hash chain breaks at entry ${chain.firstBadSeq}\n`)
    return 1
  }
  return 0
}

async function invite(
  email: string,
  values: Values,
  io: Io,
  print: (lines: string[], json: unknown) => void,
): Promise<number> {
  if (!/^[^@\s]+@[^@\s]+$/.test(email.trim()))
    throw new UsageError(`${email} is not an email address`)
  const databaseUrl = io.env.DATABASE_URL_MIGRATE
  if (!databaseUrl)
    throw new UsageError(
      "Set DATABASE_URL_MIGRATE to the database owner's address (db/README.md): an invite from here is made in the database.",
    )
  const webOrigin =
    values.origin ?? io.env.FOOTNOTE_WEB_ORIGINS?.split(',')[0]?.trim() ?? DEFAULT_WEB_ORIGINS[0]
  const result = await operatorInvite({
    databaseUrl,
    webOrigin,
    email,
    admin: values.admin,
    domains: values.domain ?? [],
  })
  if (result.outcome === 'member') {
    print([`${email} is in the workspace already.`], result)
    return 1
  }
  if (result.outcome === 'unknown_domain') {
    print([`There is no domain ${result.domain}.`], result)
    return 1
  }
  print(
    [
      `Invited ${email}${values.admin ? ' as an Admin' : ''}. Send them this link; it works until ${result.expiresAt}:`,
      result.link,
    ],
    result,
  )
  return 0
}
