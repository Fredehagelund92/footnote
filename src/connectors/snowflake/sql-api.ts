import { SourceError, type RuntimeContext } from '../../domain/connector-runtime.ts'
import { manifest } from './manifest.ts'
import { errorCodes } from './unverified.ts'

/*
  Snowflake's SQL API, as far as this connector speaks it (developer-guide/sql-api): a statement
  is a POST to `/api/v2/statements` on the account address, with a key-pair token. Snowflake
  answers 200 with the first partition of the result, or 202 while it is still running, to be
  asked again at the statement's address; a result in more than one partition gives the others,
  gzipped, at `?partition=<n>`. Every value comes as text, and a column is found by its name.

  Only fixed statements are sent, never one a setting or an answer could change the meaning of,
  and nothing is ever written. Everything Snowflake answers is untrusted: answers are capped, the
  addresses it gives are checked before they are asked, and its messages never cross, only a code.
*/

/** A result: its columns, by name in lower case, and its rows of text or null. */
export interface Result {
  columns: string[]
  rows: (string | null)[][]
}

/** The most bytes of one answer, once unzipped: a result partition, or one large view's YAML. */
const ANSWER_MAX = 20_000_000
/** The most bytes one read takes from the account in all, once unzipped: many large views. */
const READ_MAX = 100_000_000
/** The most partitions a result is read in: far more than a list of views or one YAML takes. */
const PARTITIONS_MAX = 50
/** How long Snowflake may run a statement, in seconds, before it cancels it. */
const STATEMENT_SECONDS = 60
/** The first wait before asking about a running statement again, and the longest, in ms. */
const POLL_FIRST_MS = 200
const POLL_MOST_MS = 5_000

const statementPath = /^\/api\/v2\/statements\/[0-9A-Za-z-]{1,100}$/
const handlePattern = /^[0-9A-Za-z-]{1,100}$/

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

/** Seconds to wait from a `Retry-After` header, when it gives seconds. */
const retryAfterOf = (response: Response) => {
  const header = response.headers.get('retry-after')?.trim()
  return header && /^\d{1,6}$/.test(header) ? { retryAfter: Number(header) } : {}
}

/** Waits, or stops when the read is stopped. */
const wait = (ms: number, signal: AbortSignal) =>
  new Promise<void>((resolve) => {
    const timer = setTimeout(done, ms)
    signal.addEventListener('abort', done, { once: true })
    function done() {
      clearTimeout(timer)
      signal.removeEventListener('abort', done)
      resolve()
    }
  })

/** One session with an account: the statements of one piece of work, with one token. */
export class SqlApi {
  readonly #context: RuntimeContext<{ role?: string; warehouse?: string }>
  readonly #origin: string
  readonly #token: () => Promise<string>
  /** The bytes this session has taken so far, once unzipped. */
  #taken = 0

  constructor(
    context: RuntimeContext<{ role?: string; warehouse?: string }>,
    address: string,
    token: () => Promise<string>,
  ) {
    this.#context = context
    this.#origin = new URL(address).origin
    this.#token = token
  }

  /** A request to the account through `ctx.fetch`; a host it cannot reach is a failure that clears. */
  async #request(path: string, init: Parameters<RuntimeContext['fetch']>[1] = {}) {
    const headers = {
      authorization: `Bearer ${await this.#token()}`,
      'x-snowflake-authorization-token-type': 'KEYPAIR_JWT',
      accept: 'application/json',
      ...init.headers,
    }
    try {
      return await this.#context.fetch(`${this.#origin}${path}`, {
        ...init,
        headers,
        maxBytes: ANSWER_MAX,
      })
    } catch (error) {
      if (error instanceof SourceError || this.#context.signal.aborted) throw error
      throw new SourceError({ code: 'unreachable', target: 'address', class: 'transient' })
    }
  }

  /** The failure of an answer, or of a read, over its cap: as the core's own fetch says it. */
  #tooLarge = () => new SourceError({ code: 'unreadable_file', target: 'address', class: 'source' })

  /**
   * An answer's body as JSON, unzipped when Snowflake says it is; null when it is not JSON. The
   * core caps the bytes that arrive; an unzipped answer is capped again here, as it may be far
   * larger, and so is all a read takes.
   */
  async #json(response: Response): Promise<unknown> {
    let text: string
    try {
      const encoding = response.headers.get('content-encoding')?.trim().toLowerCase()
      if (encoding === 'gzip' && response.body) {
        let unzipped = 0
        const tooLarge = this.#tooLarge
        const capped = new TransformStream<Uint8Array, Uint8Array>({
          transform(chunk, controller) {
            unzipped += chunk.byteLength
            if (unzipped > ANSWER_MAX) controller.error(tooLarge())
            else controller.enqueue(chunk)
          },
        })
        text = await new Response(
          response.body.pipeThrough(new DecompressionStream('gzip')).pipeThrough(capped),
        ).text()
      } else if (encoding && encoding !== 'identity') {
        await response.body?.cancel()
        return null
      } else text = await response.text()
    } catch (error) {
      if (error instanceof SourceError) throw error
      return null
    }
    this.#taken += text.length
    if (this.#taken > READ_MAX) throw this.#tooLarge()
    try {
      return JSON.parse(text) as unknown
    } catch {
      return null
    }
  }

  /** Why Snowflake refused, as a code: what it said is never passed on. */
  async #refusal(response: Response, target: string): Promise<SourceError> {
    const { status } = response
    if (status === 422) {
      const body = await this.#json(response)
      const code = isRecord(body) && typeof body.code === 'string' ? body.code : ''
      if (errorCodes.notFound.has(code))
        return new SourceError({ code: 'not_found', target, class: 'config' })
      if (errorCodes.noWarehouse.has(code))
        return new SourceError({
          code: `${manifest.id}.warehouse_needed`,
          target: 'warehouse',
          class: 'config',
        })
      return new SourceError({
        code: `${manifest.id}.statement_refused`,
        target,
        class: 'source',
      })
    }
    await response.body?.cancel()
    if (status === 401 || status === 403)
      return new SourceError({ code: 'unauthorized', target: 'privateKey', class: 'config' })
    if (status === 404)
      return new SourceError({ code: 'not_found', target: 'address', class: 'config' })
    if (status === 408) return new SourceError({ code: 'timed_out', target, class: 'transient' })
    if (status === 429)
      return new SourceError({
        code: 'rate_limited',
        target: 'address',
        class: 'transient',
        ...retryAfterOf(response),
      })
    if (status >= 500)
      return new SourceError({
        code: 'unreachable',
        target: 'address',
        class: 'transient',
        ...retryAfterOf(response),
      })
    return new SourceError({ code: 'fetch_failed', target: 'address', class: 'source' })
  }

  /** Runs one statement and gives its whole result. `target` names what it reads, for a failure. */
  async statement(statement: string, target: string): Promise<Result> {
    const { role, warehouse } = this.#context.config
    let response = await this.#request('/api/v2/statements', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        statement,
        timeout: STATEMENT_SECONDS,
        ...(role ? { role: identifierValue(role) } : {}),
        ...(warehouse ? { warehouse: identifierValue(warehouse) } : {}),
      }),
    })
    if (response.status === 202) {
      // Still running: asked again at the statement's own address, on this account only, until
      // it answers or the read's time is up. While it runs, the address answers 202 or 429.
      const body = await this.#json(response)
      const path =
        isRecord(body) && typeof body.statementStatusUrl === 'string'
          ? body.statementStatusUrl
          : (response.headers.get('location') ?? '')
      if (!statementPath.test(path))
        throw new SourceError({ code: 'fetch_failed', target, class: 'source' })
      let delay = POLL_FIRST_MS
      do {
        await wait(delay, this.#context.signal)
        if (this.#context.signal.aborted)
          throw new SourceError({ code: 'timed_out', target, class: 'transient' })
        delay = Math.min(delay * 2, POLL_MOST_MS)
        response = await this.#request(path)
        if (response.status === 202 || response.status === 429) await response.body?.cancel()
      } while (response.status === 202 || response.status === 429)
    }
    if (response.status !== 200) throw await this.#refusal(response, target)
    return this.#result(await this.#json(response), target)
  }

  /** The rows of a result, with the partitions after the first. */
  async #result(body: unknown, target: string): Promise<Result> {
    const unread = () => new SourceError({ code: 'fetch_failed', target, class: 'source' })
    if (!isRecord(body) || !isRecord(body.resultSetMetaData)) throw unread()
    const meta = body.resultSetMetaData
    const columns = Array.isArray(meta.rowType)
      ? meta.rowType.map((column) =>
          isRecord(column) && typeof column.name === 'string' ? column.name.toLowerCase() : '',
        )
      : []
    const rows = rowsOf(body.data)
    if (rows === null) throw unread()
    const partitions = Array.isArray(meta.partitionInfo) ? meta.partitionInfo.length : 1
    if (partitions > PARTITIONS_MAX) throw unread()
    if (partitions > 1) {
      const handle = typeof body.statementHandle === 'string' ? body.statementHandle : ''
      if (!handlePattern.test(handle)) throw unread()
      for (let partition = 1; partition < partitions; partition++) {
        const response = await this.#request(`/api/v2/statements/${handle}?partition=${partition}`)
        if (response.status !== 200) throw await this.#refusal(response, target)
        const page = await this.#json(response)
        const more = rowsOf(isRecord(page) ? page.data : null)
        if (more === null) throw unread()
        rows.push(...more)
      }
    }
    return { columns, rows }
  }
}

/** A result's rows: each a list of text or null; null when it is not that. */
function rowsOf(data: unknown): (string | null)[][] | null {
  if (!Array.isArray(data)) return null
  const rows: (string | null)[][] = []
  for (const row of data) {
    if (!Array.isArray(row)) return null
    rows.push(row.map((cell) => (typeof cell === 'string' ? cell : null)))
  }
  return rows
}

/**
 * A role or warehouse as the SQL API's fields take it: the name as Snowflake stores it, which an
 * unquoted identifier has in capitals and a quoted one as written.
 */
export function identifierValue(name: string): string {
  const quoted = /^"(.*)"$/s.exec(name)
  return quoted ? quoted[1]!.replaceAll('""', '"') : name.toUpperCase()
}

/** A name as it goes in a statement's text: always quoted, so its case is exactly its own. */
export const quoted = (name: string) => `"${name.replaceAll('"', '""')}"`
