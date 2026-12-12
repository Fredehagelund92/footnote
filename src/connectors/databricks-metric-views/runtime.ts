import { contentDigest } from '../../domain/canonical.ts'
import {
  defineRuntime,
  SourceError,
  type CheckReport,
  type CheckStep,
  type RuntimeContext,
  type RuntimeMessage,
} from '../../domain/connector-runtime.ts'
import { manifest } from './manifest.ts'
import { mapDefinitions, type Mapped, type MetricView } from './mapping.ts'
import { unverified } from './unverified.ts'

/*
  The runtime of Databricks metric views (docs/contributing/connector-contract.md, "Interface
  3.0"). A read signs in to the workspace, as a service principal or with a personal access token,
  checks the catalog, lists the schemas to read and, schema by schema, the tables Unity Catalog
  lets the sign-in select from, keeping the metric views. Each one's YAML is parsed in the worker
  (`ctx.worker`), and the pure mapping makes the definitions. When what the listing said is what
  the last read saw, the read ends there and the core keeps what that read found.

  Every request is a GET to the workspace, except a service principal's one POST to its token
  endpoint for a token that reads Unity Catalog only. No SQL warehouse is started and nothing is
  written. The secret goes only to the workspace and is never kept, logged or put in a step.
  Everything Databricks answers is untrusted: answers are capped in size, names are checked before
  they go into an address, and a refusal is a code: what Databricks said is never passed on.
*/

interface Config {
  address?: string
  catalog?: string
  schemas?: string
  signIn?: 'oauth' | 'token'
  clientId?: string
}

/** The most bytes of a small answer: a token, a catalog, a page of schemas. */
const ANSWER_MAX = 2_000_000
/** The most bytes of a page of tables: up to 50 tables with their columns, properties and YAML. */
const TABLES_MAX = 20_000_000
/** The most bytes of one metric view's YAML handed to the worker. */
const YAML_MAX = 1_000_000
/** The most pages one list follows: past it, the list is not whole. */
const PAGES_MAX = 500
/** A page token, as it may go back into a query. */
const pageToken = /^[\x21-\x7e]{1,4096}$/
/** The schema every catalog has for its own description, which holds no metric view. */
const INFORMATION_SCHEMA = 'information_schema'
/**
 * What a read keeps of a listing, as its cursor says: a cursor of another reader reads again, so
 * a change to the mapping is never kept from by an unchanged listing.
 */
const READER = 'databricks-metric-views/1'

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const plural = (n: number, one: string, many = `${one}s`) =>
  `${n.toLocaleString('en')} ${n === 1 ? one : many}`

/** The schemas the settings name, each once, in the order given; none means every schema. */
export function schemasOf(config: Config): string[] {
  const names: string[] = []
  for (const part of (config.schemas ?? '').split(',')) {
    const name = part.trim()
    if (name && !names.some((known) => known.toLowerCase() === name.toLowerCase())) names.push(name)
  }
  return names
}

/** Seconds to wait from a `Retry-After` header: seconds, or a date. */
function retryAfterOf(response: Response, now: Date): number | undefined {
  const header = response.headers.get('retry-after')?.trim()
  if (!header) return undefined
  if (/^\d{1,6}$/.test(header)) return Number(header)
  const at = Date.parse(header)
  return Number.isNaN(at) ? undefined : Math.max(0, Math.ceil((at - now.getTime()) / 1000))
}

/** A metric view as Unity Catalog listed it, before its YAML is parsed. */
interface Listed {
  schema: string
  name: string
  yaml: string | null
  columns: unknown
  properties: unknown
}

/** What the listing found: the metric views, and the schemas named that were not there. */
interface Listing {
  views: Listed[]
  missing: string[]
  /** Schemas read, by name. */
  schemas: string[]
  /** Whether every list was read to its end. */
  whole: boolean
}

/** One session with a workspace: its sign-in, and what Unity Catalog's API answers this read. */
class Workspace {
  readonly #context: RuntimeContext<Config>
  #bearer: string | null = null

  constructor(context: RuntimeContext<Config>) {
    this.#context = context
  }

  get #config() {
    return this.#context.config
  }

  /** The workspace's address, without a path: what the API's paths go after. */
  get #origin() {
    return URL.parse(this.#config.address ?? '')?.origin ?? ''
  }

  get #oauth() {
    return (this.#config.signIn ?? 'oauth') === 'oauth'
  }

  /** The secret slot the sign-in uses, which a refusal names. */
  get secretKey() {
    return this.#oauth ? 'clientSecret' : 'token'
  }

  #secret(): string {
    const secret = this.#context.secret(this.secretKey)
    if (secret === null)
      throw new SourceError({ code: 'secret_missing', target: this.secretKey, class: 'config' })
    return secret
  }

  /** A request through `ctx.fetch`; a host that cannot be reached is a failure that clears. */
  async #request(address: string, init: Parameters<RuntimeContext['fetch']>[1]) {
    try {
      return await this.#context.fetch(address, init)
    } catch (error) {
      if (error instanceof SourceError || this.#context.signal.aborted) throw error
      throw new SourceError({
        code: 'unreachable',
        target: URL.parse(address)?.host ?? 'address',
        class: 'transient',
      })
    }
  }

  /** Why a request was refused, as the core says it: what Databricks said is never passed on. */
  async #refusal(response: Response, missing: string): Promise<SourceError> {
    await response.body?.cancel()
    const retryAfter = retryAfterOf(response, this.#context.now())
    const after = retryAfter === undefined ? {} : { retryAfter }
    const { status } = response
    if (status === 401 || status === 403)
      return new SourceError({ code: 'unauthorized', target: this.secretKey, class: 'config' })
    if (status === 404)
      return new SourceError({ code: 'not_found', target: missing, class: 'config' })
    if (status === 429)
      return new SourceError({
        code: 'rate_limited',
        target: 'address',
        class: 'transient',
        ...after,
      })
    if (status >= 500)
      return new SourceError({
        code: 'unreachable',
        target: 'address',
        class: 'transient',
        ...after,
      })
    return new SourceError({ code: 'fetch_failed', target: 'address', class: 'source' })
  }

  /** An answer as a JSON object, or a failure that says the answer was not Unity Catalog's. */
  async #json(response: Response): Promise<Record<string, unknown>> {
    let parsed: unknown = null
    try {
      parsed = JSON.parse(await response.text())
    } catch (error) {
      if (error instanceof SourceError) throw error
    }
    if (isRecord(parsed)) return parsed
    throw new SourceError({ code: 'fetch_failed', target: 'address', class: 'source' })
  }

  /**
   * The bearer this read sends: the personal access token as it is, or, for a service principal,
   * a token for Unity Catalog's read operations, asked for once a read with its OAuth secret.
   */
  async bearer(): Promise<string> {
    if (this.#bearer !== null) return this.#bearer
    if (!this.#oauth) return (this.#bearer = this.#secret())
    let basic: string
    try {
      basic = btoa(`${this.#config.clientId ?? ''}:${this.#secret()}`)
    } catch (error) {
      if (error instanceof SourceError) throw error
      // A secret with a character a header cannot carry is not one Databricks made.
      throw new SourceError({ code: 'unauthorized', target: this.secretKey, class: 'config' })
    }
    const response = await this.#request(`${this.#origin}${unverified.tokenPath}`, {
      method: 'POST',
      headers: {
        authorization: `Basic ${basic}`,
        'content-type': 'application/x-www-form-urlencoded',
        accept: 'application/json',
      },
      body: new URLSearchParams({
        grant_type: 'client_credentials',
        scope: unverified.tokenScope,
      }).toString(),
      maxBytes: ANSWER_MAX,
    })
    if (response.status === 400) {
      // OAuth names the reason in `error`; only that code is read, never its words.
      const reason = (await this.#json(response).catch(() => ({}))) as { error?: unknown }
      throw new SourceError(
        reason.error === 'invalid_scope'
          ? { code: `${manifest.id}.scope_refused`, target: this.secretKey, class: 'config' }
          : { code: 'unauthorized', target: this.secretKey, class: 'config' },
      )
    }
    if (!response.ok) throw await this.#refusal(response, 'address')
    const token = (await this.#json(response)).access_token
    // An answer with no token is not a workspace's token endpoint.
    if (typeof token !== 'string')
      throw new SourceError({
        code: `${manifest.id}.not_a_workspace`,
        target: 'address',
        class: 'config',
      })
    if (!/^[\x21-\x7e]{1,8192}$/.test(token))
      throw new SourceError({ code: 'fetch_failed', target: 'token', class: 'source' })
    return (this.#bearer = token)
  }

  /** A GET of Unity Catalog's API with the bearer; a 404 says `missing` is not there. */
  async #get(
    path: string,
    query: Record<string, string>,
    { missing, maxBytes = ANSWER_MAX }: { missing: string; maxBytes?: number },
  ): Promise<Record<string, unknown>> {
    const search = new URLSearchParams(query).toString()
    const response = await this.#request(`${this.#origin}${path}${search ? `?${search}` : ''}`, {
      headers: { authorization: `Bearer ${await this.bearer()}`, accept: 'application/json' },
      maxBytes,
    })
    if (!response.ok) throw await this.#refusal(response, missing)
    return this.#json(response)
  }

  /**
   * Every entry of a list, page after page until Unity Catalog names no next page. A page may be
   * empty and still name one. Past `PAGES_MAX`, or on a token it gave before, the list is not whole.
   */
  async #list(
    path: string,
    query: Record<string, string>,
    key: string,
    options: { missing: string; maxBytes?: number },
  ): Promise<{ entries: unknown[]; whole: boolean }> {
    const entries: unknown[] = []
    const seen = new Set<string>()
    let token: string | null = null
    for (let page = 0; page < PAGES_MAX; page++) {
      const answer = await this.#get(path, token ? { ...query, page_token: token } : query, options)
      const list = answer[key] ?? []
      if (!Array.isArray(list))
        throw new SourceError({ code: 'fetch_failed', target: 'address', class: 'source' })
      entries.push(...(list as unknown[]))
      const next = answer.next_page_token
      if (typeof next !== 'string' || next === '') return { entries, whole: true }
      if (!pageToken.test(next) || seen.has(next)) return { entries, whole: false }
      seen.add(next)
      token = next
    }
    return { entries, whole: false }
  }

  /**
   * The catalog the settings name, or a failure that says it is not there for this sign-in. An
   * answer that names no catalog is not Unity Catalog's: the address is not a workspace.
   */
  async catalog(): Promise<void> {
    const answer = await this.#get(
      `${unverified.paths.catalog}${encodeURIComponent(this.#config.catalog ?? '')}`,
      {},
      { missing: 'catalog' },
    )
    if (typeof answer.name !== 'string')
      throw new SourceError({
        code: `${manifest.id}.not_a_workspace`,
        target: 'address',
        class: 'config',
      })
  }

  /** The schemas to read: those the settings name, or every one of the catalog. */
  async #schemas(): Promise<{ names: string[]; whole: boolean }> {
    const named = schemasOf(this.#config)
    if (named.length) return { names: named, whole: true }
    const { entries, whole } = await this.#list(
      unverified.paths.schemas,
      {
        catalog_name: this.#config.catalog ?? '',
        max_results: String(unverified.pageSize.schemas),
      },
      'schemas',
      { missing: 'catalog' },
    )
    const names = entries
      .flatMap((entry) => (isRecord(entry) && typeof entry.name === 'string' ? [entry.name] : []))
      .filter((name) => name && !name.includes('.') && name.toLowerCase() !== INFORMATION_SCHEMA)
    return { names: [...new Set(names)].sort(), whole }
  }

  /** The metric views of one schema the sign-in may select from; null when it is not there. */
  async #metricViews(schema: string): Promise<{ views: Listed[]; whole: boolean } | null> {
    let listed: { entries: unknown[]; whole: boolean }
    try {
      listed = await this.#list(
        unverified.paths.tables,
        {
          catalog_name: this.#config.catalog ?? '',
          schema_name: schema,
          max_results: String(unverified.pageSize.tables),
          // Who made or changed a table is not read, so it is not asked for.
          omit_username: 'true',
        },
        'tables',
        { missing: 'schema', maxBytes: TABLES_MAX },
      )
    } catch (error) {
      if (error instanceof SourceError && error.code === 'not_found') return null
      throw error
    }
    const views = listed.entries.flatMap((table): Listed[] => {
      if (!isRecord(table) || !unverified.isMetricView(table)) return []
      const name = typeof table.name === 'string' ? table.name : ''
      const yaml =
        typeof table.view_definition === 'string' && table.view_definition.length <= YAML_MAX
          ? table.view_definition
          : null
      return [{ schema, name, yaml, columns: table.columns, properties: table.properties }]
    })
    return { views, whole: listed.whole }
  }

  /** Signs in, finds the catalog, and lists the metric views of every schema to read. */
  async listing(): Promise<Listing> {
    await this.bearer()
    await this.catalog()
    const schemas = await this.#schemas()
    const views: Listed[] = []
    const missing: string[] = []
    const read: string[] = []
    let whole = schemas.whole
    for (const schema of schemas.names) {
      const found = await this.#metricViews(schema)
      if (found === null) {
        missing.push(schema)
        continue
      }
      read.push(schema)
      views.push(...found.views)
      whole &&= found.whole
    }
    return { views, missing, schemas: read, whole }
  }

  /** The metric views with their YAML parsed, in the worker; one it cannot parse has none. */
  async parsed(listed: readonly Listed[]): Promise<MetricView[]> {
    const texts = listed.flatMap((view, index) =>
      view.yaml === null ? [] : [{ name: String(index), text: view.yaml }],
    )
    const specs = new Map<string, unknown>()
    if (texts.length) {
      const answer = await this.#context.worker({ views: texts })
      for (const entry of isRecord(answer) && Array.isArray(answer.views) ? answer.views : [])
        if (isRecord(entry) && typeof entry.name === 'string') specs.set(entry.name, entry.spec)
    }
    return listed.map((view, index) => ({
      schema: view.schema,
      name: view.name,
      spec: specs.get(String(index)) ?? null,
      columns: view.columns,
      properties: view.properties,
    }))
  }
}

/** The read's cursor: who read it, the digest of the listing it saw and the version it gave. */
interface Cursor {
  reader: string
  listing: string
}

function cursorOf(text: string | null): Cursor | null {
  if (text === null) return null
  try {
    const parsed = JSON.parse(text) as unknown
    if (isRecord(parsed) && parsed.reader === READER && typeof parsed.listing === 'string')
      return { reader: READER, listing: parsed.listing }
  } catch {
    // Not a cursor of this connector's: it reads again.
  }
  return null
}

/** The warnings of the schemas named that were not there, sorted as the mapping sorts its own. */
const missingWarnings = (listing: Listing): Extract<RuntimeMessage, { type: 'warning' }>[] =>
  [...listing.missing]
    .sort()
    .map((schema) => ({ type: 'warning', code: `${manifest.id}.schema_not_found`, target: schema }))

/** The steps a check says about what it read. */
function readSteps(listing: Listing, mapped: Mapped, oauth: boolean, catalog: string): CheckStep[] {
  const { definitions, warnings, complete } = mapped
  const metrics = definitions.filter((definition) => definition.kind === 'metric').length
  const views = new Set(
    definitions.map((definition) => definition.name.split('.').slice(0, 2).join('.')),
  ).size
  const unread = warnings.filter(
    (warning) => warning.code === `${manifest.id}.unreadable_view`,
  ).length
  const without = warnings.filter((warning) => warning.code === 'missing_domain').length
  return [
    {
      id: 'sign-in',
      title: 'Sign in to the workspace',
      status: 'ok',
      detail: oauth
        ? 'Got a token that reads Unity Catalog, for this read only.'
        : 'The access token was accepted.',
    },
    { id: 'catalog', title: 'Find the catalog', status: 'ok', detail: `Found ${catalog}.` },
    listing.missing.length
      ? {
          id: 'schemas',
          title: 'Find the schemas',
          status: 'warning',
          detail:
            `Read ${plural(listing.schemas.length, 'schema')}. Not found: ${listing.missing.join(', ')}.`.slice(
              0,
              500,
            ),
          fix: 'Check each name, and that the sign-in has USE SCHEMA on it.',
        }
      : {
          id: 'schemas',
          title: 'Find the schemas',
          status: listing.schemas.length ? 'ok' : 'warning',
          detail: `Read ${plural(listing.schemas.length, 'schema')}.`,
          ...(listing.schemas.length
            ? {}
            : { fix: 'Give the sign-in USE SCHEMA on the schemas that hold the metric views.' }),
        },
    definitions.length
      ? {
          id: 'read',
          title: 'Read the metric views',
          status: complete && listing.whole ? 'ok' : 'warning',
          detail: `${plural(metrics, 'metric')} and ${plural(definitions.length - metrics, 'dimension')} in ${plural(views, 'metric view')}.${unread ? ` ${plural(unread, 'metric view')} could not be read.` : ''}`,
          ...(complete && listing.whole
            ? {}
            : { fix: 'What could not be read is left out, and what was read of it before stays.' }),
        }
      : {
          id: 'read',
          title: 'Read the metric views',
          status: 'warning',
          detail: unread
            ? `${plural(unread, 'metric view')} could not be read.`
            : 'No metric view the sign-in may select from.',
          fix: 'Give the sign-in SELECT on the metric views to read.',
        },
    without
      ? {
          id: 'domains',
          title: 'Find each domain',
          status: 'warning',
          detail: `${plural(without, 'metric view')} ${without === 1 ? 'names' : 'name'} no domain: Databricks has no place for one.`,
          fix: 'Map each metric view to a domain in the next step.',
        }
      : { id: 'domains', title: 'Find each domain', status: 'ok' },
  ]
}

/**
 * The runtime of Databricks metric views: a sign-in, then the catalog, its schemas and their
 * metric views through Unity Catalog's API, made into definitions by the pure mapping. It reads no
 * data, starts no SQL warehouse and writes nothing.
 */
export const runtime = defineRuntime<Config>({
  async check(context): Promise<CheckReport> {
    const workspace = new Workspace(context)
    const listing = await workspace.listing()
    const mapped = await mapDefinitions(
      await workspace.parsed(listing.views),
      context.config.catalog ?? '',
    )
    return {
      steps: readSteps(
        listing,
        mapped,
        (context.config.signIn ?? 'oauth') === 'oauth',
        context.config.catalog ?? '',
      ),
    }
  },

  async *read(context): AsyncIterable<RuntimeMessage> {
    const workspace = new Workspace(context)
    const listing = await workspace.listing()
    // What the listing said, whole: the same digest is the same metric views, words and all.
    const digest = await contentDigest({
      catalog: context.config.catalog?.toLowerCase() ?? '',
      missing: listing.missing,
      whole: listing.whole,
      views: [...listing.views].sort((a, b) =>
        `${a.schema}.${a.name}` < `${b.schema}.${b.name}` ? -1 : 1,
      ),
    })
    const cursor = JSON.stringify({ reader: READER, listing: digest })
    if (cursorOf(context.cursor)?.listing === digest) {
      // Only a complete read leaves a cursor, so this listing was read whole last time.
      yield { type: 'end', version: digest, complete: true, unchanged: true, cursor }
      return
    }
    const mapped = await mapDefinitions(
      await workspace.parsed(listing.views),
      context.config.catalog ?? '',
    )
    // Warnings first, so a read that stops still names what it left out.
    yield* missingWarnings(listing)
    yield* mapped.warnings
    for (const definition of mapped.definitions) yield { type: 'definition', definition }
    const complete = mapped.complete && listing.whole && listing.missing.length === 0
    yield { type: 'end', version: digest, complete, ...(complete ? { cursor } : {}) }
  },
})
