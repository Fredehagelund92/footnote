import * as z from 'zod/mini'
import { contentDigest } from '../../domain/canonical.ts'
import {
  defineRuntime,
  SourceError,
  type CheckStep,
  type FolderTree,
  type RuntimeContext,
  type RuntimeMessage,
} from '../../domain/connector-runtime.ts'
import { qualifiedUser, signedToken, signingKey, type SigningKey } from './key-pair.ts'
import { manifest } from './manifest.ts'
import { isSemanticView, mapDefinitions, type Mapped, type ViewDocument } from './mapping.ts'
import { quoted, SqlApi } from './sql-api.ts'
import {
  accountOfAddress,
  listViewsStatement,
  readViewStatement,
  sendableName,
  showColumns,
} from './unverified.ts'

/*
  Snowflake's runtime (docs/contributing/connector-contract.md, "Interface 3.0"). It reads each
  semantic view's YAML by one of two routes, then the worker parses it and the pure mapping makes
  it into definitions:

  - Live, from the account: SHOW SEMANTIC VIEWS in the schema the settings name, then
    SYSTEM$READ_YAML_FROM_SEMANTIC_VIEW for each, through the SQL API, signed with the user's key.
    When every view's YAML is as the last read found it, the read ends there, unchanged.
  - From files a pipeline exported: every .yaml or .yml file directly in a folder of a Git
    repository (`ctx.git`), or of the folder whoever runs the server named (`ctx.folder`).

  The key goes to the account address only, inside a token that lasts under an hour, and is never
  kept, logged or put in a step. Snowflake's messages never cross: a failure is a code.
*/

interface Config {
  location?: string
  address?: string
  user?: string
  database?: string
  schema?: string
  role?: string
  warehouse?: string
  account?: string
  repository?: string
  ref?: string
  folder?: string
  username?: string
}

/** The largest YAML file a folder read takes, and the most bytes and files in all. */
const FILE_BYTES_MAX = 5_000_000
const FOLDER_BYTES_MAX = 20_000_000
const FILES_MAX = 1_000
/** The most views a live read reads: one statement each. */
const VIEWS_MAX = 500
/**
 * What a read's cursor was written by: a cursor of another reader reads again, so a change to the
 * mapping is never kept from by unchanged views.
 */
const READER = `${manifest.id}/${manifest.version}/${manifest.markVersion}`

const plural = (n: number, one: string, many = `${one}s`) =>
  `${n.toLocaleString('en')} ${n === 1 ? one : many}`

const own = (code: string) => `${manifest.id}.${code}`

/** The view's YAML texts, read, and the warnings of those that could not be. */
interface Texts {
  /** Each text, with the file it came from, or the view's name when read from Snowflake. */
  texts: { text: string; file: string | null; label: string }[]
  warnings: Extract<RuntimeMessage, { type: 'warning' }>[]
}

// ---------------------------------------------------------------------------------------------
// Live, from the account

/** The private key from the secret, or a failure that says what is wrong with it. */
async function keyOf(context: RuntimeContext<Config>): Promise<SigningKey> {
  const text = context.secret('privateKey')
  if (text === null)
    throw new SourceError({ code: 'secret_missing', target: 'privateKey', class: 'config' })
  const key = await signingKey(text)
  if (typeof key === 'string')
    throw new SourceError({
      code: own(
        key === 'encrypted' ? 'key_encrypted' : key === 'pkcs1' ? 'key_pkcs1' : 'not_a_key',
      ),
      target: 'privateKey',
      class: 'config',
    })
  return key
}

/** The account a token names: the setting, or the address's first label. */
const accountOf = (config: Config) =>
  config.account || accountOfAddress(new URL(config.address ?? '').hostname)

/** A session with the account, signing one token for the piece of work. */
function sessionOf(context: RuntimeContext<Config>, key: SigningKey): SqlApi {
  let token: Promise<string> | null = null
  return new SqlApi(
    context,
    context.config.address ?? '',
    () =>
      (token ??= signedToken(key, {
        account: accountOf(context.config),
        user: context.config.user ?? '',
        now: context.now(),
      })),
  )
}

/** The schema as the settings name it, for a step or a failure. */
const schemaOf = (config: Config) => `${config.database ?? ''}.${config.schema ?? ''}`

/** The views of the schema the role can see, by their names as Snowflake stores them. */
async function viewsOf(api: SqlApi, config: Config) {
  const result = await api.statement(
    listViewsStatement(config.database ?? '', config.schema ?? ''),
    schemaOf(config),
  )
  const at = (column: string) => result.columns.indexOf(column)
  const [name, database, schema] = [
    at(showColumns.name),
    at(showColumns.database),
    at(showColumns.schema),
  ]
  if (name < 0 || database < 0 || schema < 0)
    throw new SourceError({ code: 'fetch_failed', target: schemaOf(config), class: 'source' })
  const views = result.rows.flatMap((row) => {
    const [n, d, s] = [row[name], row[database], row[schema]]
    return n && d && s ? [{ name: n, database: d, schema: s }] : []
  })
  views.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0))
  if (views.length > VIEWS_MAX)
    throw new SourceError({ code: 'too_many_records', target: schemaOf(config), class: 'source' })
  return views
}

/** Each view's YAML, read from the account; a view Snowflake would not give is left out. */
async function liveTexts(context: RuntimeContext<Config>, api: SqlApi): Promise<Texts> {
  const found: Texts = { texts: [], warnings: [] }
  for (const view of await viewsOf(api, context.config)) {
    const label = view.name.slice(0, 200)
    if (![view.database, view.schema, view.name].every(sendableName)) {
      // A name no statement should carry: Snowflake is never asked for it.
      found.warnings.push({ type: 'warning', code: own('unreadable_view'), target: label })
      continue
    }
    const name = `${quoted(view.database)}.${quoted(view.schema)}.${quoted(view.name)}`
    try {
      const result = await api.statement(readViewStatement(name), label)
      const text = result.rows[0]?.[0]
      if (typeof text !== 'string')
        throw new SourceError({ code: 'fetch_failed', target: label, class: 'source' })
      found.texts.push({ text, file: null, label })
    } catch (error) {
      // A view refused or gone since the listing is left out; a refused key or a lost account is not.
      if (
        !(error instanceof SourceError) ||
        !['not_found', 'fetch_failed', own('statement_refused')].includes(error.code)
      )
        throw error
      found.warnings.push({ type: 'warning', code: own('unreadable_view'), target: label })
    }
  }
  return found
}

// ---------------------------------------------------------------------------------------------
// From files

const yamlFile = /^[^/]+\.ya?ml$/i

/** Each YAML file directly in the folder; one over the caps is left out, with a warning. */
async function folderTexts(tree: FolderTree): Promise<Texts> {
  const found: Texts = { texts: [], warnings: [] }
  const files = (await tree.files()).filter((file) => yamlFile.test(file.path))
  if (files.length > FILES_MAX)
    throw new SourceError({ code: 'too_many_records', target: 'folder', class: 'source' })
  let bytes = 0
  for (const file of files) {
    bytes += file.size
    const text =
      file.size > FILE_BYTES_MAX || bytes > FOLDER_BYTES_MAX ? null : await tree.text(file.path)
    if (text === null)
      found.warnings.push({ type: 'warning', code: 'unreadable_file', target: file.path })
    else found.texts.push({ text, file: file.path, label: file.path })
  }
  return found
}

/**
 * The work, on the folder whoever runs the server named (`ctx.folder`), or on one commit of the
 * repository the settings name (`ctx.git`), with the commit's id; null on the folder.
 */
function onTree<T>(
  context: RuntimeContext<Config>,
  work: (tree: FolderTree, commit: string | null) => Promise<T>,
): Promise<T> {
  if (context.folder) return work(context.folder, null)
  return context.git(
    {
      repository: context.config.repository ?? '',
      ref: context.config.ref ?? '',
      folder: context.config.folder ?? '',
      ...(context.secret('token') === null ? {} : { secret: 'token' }),
      ...(context.config.username ? { username: context.config.username } : {}),
    },
    (tree) => work(tree, tree.commit),
  )
}

// ---------------------------------------------------------------------------------------------
// Both routes

/** The worker's answer: each text's documents, or null for a text that is not YAML. */
const answerSchema = z.union([
  z.object({ ok: z.literal(true), texts: z.array(z.nullable(z.array(z.unknown()))) }),
  z.object({ ok: z.literal(false) }),
])

/**
 * The views the texts hold, parsed in the worker. A text that is not a semantic view's YAML is
 * left out with a warning, and the read is then in part; when none is one, the input is not
 * Snowflake's semantic views at all, and the read fails.
 */
async function viewsIn(
  context: RuntimeContext<Config>,
  { texts, warnings }: Texts,
  live: boolean,
): Promise<{ views: ViewDocument[]; warnings: Texts['warnings'] }> {
  const answer = answerSchema.safeParse(
    texts.length
      ? await context.worker({ texts: texts.map((entry) => entry.text) })
      : { ok: true, texts: [] },
  )
  if (!answer.success || !answer.data.ok)
    throw new SourceError({ code: 'invalid_output', target: 'worker', class: 'source' })
  const parsed = answer.data.texts
  const views: ViewDocument[] = []
  const left = [...warnings]
  texts.forEach((entry, at) => {
    const documents = (parsed[at] ?? []).filter(isSemanticView)
    if (!documents.length)
      left.push({
        type: 'warning',
        code: own(live ? 'unreadable_view' : 'not_a_semantic_view'),
        target: entry.label,
      })
    for (const document of documents) views.push({ document, file: entry.file })
  })
  if (!live && !views.length)
    throw new SourceError({
      code: own('not_a_semantic_view'),
      target: context.folder ? 'folder' : context.config.folder || 'repository',
      class: 'config',
    })
  return { views, warnings: left }
}

/** Whether the settings read the account: a server folder never does. */
const isLive = (context: RuntimeContext<Config>) =>
  !context.folder && context.config.location === 'account'

/** What a read found, mapped, with the warnings of what it could not read first. */
async function mapped(
  context: RuntimeContext<Config>,
  texts: Texts,
  live: boolean,
): Promise<Mapped> {
  const { views, warnings } = await viewsIn(context, texts, live)
  const read = await mapDefinitions(views)
  return {
    ...read,
    warnings: [...warnings, ...read.warnings],
    complete: read.complete && warnings.length === 0,
  }
}

/** The steps a check says about what the views hold. */
function readSteps(read: Mapped, live: boolean): CheckStep[] {
  const metrics = read.definitions.filter((definition) => definition.kind === 'metric').length
  const unread = read.warnings.filter((warning) =>
    [own('unreadable_view'), own('not_a_semantic_view'), 'unreadable_file'].includes(warning.code),
  ).length
  return [
    {
      id: 'read',
      title: 'Read the semantic views',
      status: read.complete && read.definitions.length ? 'ok' : 'warning',
      detail: `${plural(metrics, 'metric')} and ${plural(read.definitions.length - metrics, 'dimension')} in ${plural(read.views.length, 'semantic view')}.${unread ? ` ${plural(unread, live ? 'view' : 'file')} could not be read.` : ''}`,
      ...(read.complete && read.definitions.length
        ? {}
        : {
            fix: live
              ? 'Grant the role REFERENCES on the semantic views to read, and check the warnings below.'
              : 'Export each view with SYSTEM$READ_YAML_FROM_SEMANTIC_VIEW, one file a view, and check the warnings below.',
          }),
    },
    read.views.length
      ? {
          id: 'domains',
          title: 'Find each domain',
          status: 'warning',
          detail: `Snowflake names no domain, so each of the ${plural(read.views.length, 'view')} needs one.`,
          fix: 'Map each view to a domain in the next step.',
        }
      : { id: 'domains', title: 'Find each domain', status: 'skipped' },
  ]
}

/** The cursor of a live read: who read it, and the digest of every view's YAML. */
function lastVersion(cursor: string | null): string | null {
  if (cursor === null) return null
  try {
    const parsed = JSON.parse(cursor) as unknown
    if (
      typeof parsed === 'object' &&
      parsed !== null &&
      (parsed as { reader?: unknown }).reader === READER &&
      typeof (parsed as { version?: unknown }).version === 'string'
    )
      return (parsed as { version: string }).version
  } catch {
    // Not a cursor of this connector's: it reads again.
  }
  return null
}

/**
 * The runtime of Snowflake semantic views: each view's YAML, read live through the SQL API or
 * from files, parsed in the worker and made into definitions by the pure mapping. It runs no
 * query on data, and writes nothing.
 */
export const runtime = defineRuntime<Config>({
  async check(context) {
    if (!isLive(context))
      return onTree(context, async (tree, commit) => ({
        steps: [
          {
            id: 'reach',
            title: 'Reach the files',
            status: 'ok',
            detail: commit
              ? `Read commit ${commit.slice(0, 7)} of ${context.config.ref ?? ''}.`
              : 'Read the folder on the server.',
          },
          ...readSteps(await mapped(context, await folderTexts(tree), false), false),
        ],
      }))
    let key: SigningKey
    try {
      key = await keyOf(context)
    } catch (error) {
      if (!(error instanceof SourceError) || error.code === 'secret_missing') throw error
      return {
        steps: [
          {
            id: 'key',
            title: 'Read the private key',
            status: 'failed',
            detail: manifest.warnings[error.code.slice(manifest.id.length + 1)]?.title,
            fix: manifest.warnings[error.code.slice(manifest.id.length + 1)]?.detail,
          },
        ],
      }
    }
    const keyStep: CheckStep = {
      id: 'key',
      title: 'Read the private key',
      status: 'ok',
      detail: `Its public key’s fingerprint is ${key.fingerprint}.`,
    }
    const api = sessionOf(context, key)
    let texts: Texts
    try {
      texts = await liveTexts(context, api)
    } catch (error) {
      if (!(error instanceof SourceError) || error.code !== 'unauthorized') throw error
      return {
        steps: [
          keyStep,
          {
            id: 'sign-in',
            title: 'Sign in to Snowflake',
            status: 'failed',
            detail: `Snowflake refused ${qualifiedUser(accountOf(context.config), context.config.user ?? '')}.`,
            fix: `Check the user and the account identifier, and that DESCRIBE USER shows RSA_PUBLIC_KEY_FP = ${key.fingerprint}.`,
          },
        ],
      }
    }
    return {
      steps: [
        keyStep,
        {
          id: 'sign-in',
          title: 'Sign in and list the views',
          status: texts.texts.length || texts.warnings.length ? 'ok' : 'warning',
          detail: `Found ${plural(texts.texts.length + texts.warnings.length, 'semantic view')} in ${schemaOf(context.config)}.`,
          ...(texts.texts.length || texts.warnings.length
            ? {}
            : {
                fix: 'Grant the role REFERENCES on the semantic views in this schema, and USAGE on the database and schema.',
              }),
        },
        ...readSteps(await mapped(context, texts, true), true),
      ],
    }
  },

  async *read(context): AsyncIterable<RuntimeMessage> {
    const live = isLive(context)
    let texts: Texts
    let commit: string | null = null
    if (live) texts = await liveTexts(context, sessionOf(context, await keyOf(context)))
    else
      ({ texts, commit } = await onTree(context, async (tree, at) => ({
        texts: await folderTexts(tree),
        commit: at,
      })))
    // The digest of what was read, view by view: the version, and what the next read compares.
    const digest = await contentDigest(texts.texts.map((entry) => [entry.label, entry.text]).sort())
    if (live && texts.warnings.length === 0 && lastVersion(context.cursor) === digest) {
      // Every view is as the last read found it: the core keeps what that read found.
      yield {
        type: 'end',
        version: digest,
        complete: true,
        unchanged: true,
        cursor: context.cursor!,
      }
      return
    }
    const { definitions, warnings, complete } = await mapped(context, texts, live)
    // Warnings first, so a read that stops still names what it left out.
    yield* warnings
    for (const definition of definitions) yield { type: 'definition', definition }
    yield {
      type: 'end',
      version: commit ?? digest,
      complete,
      ...(live && complete ? { cursor: JSON.stringify({ reader: READER, version: digest }) } : {}),
    }
  },
})
