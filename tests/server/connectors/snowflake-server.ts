import { createHash, createPublicKey, generateKeyPairSync, randomUUID, verify } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import type { AddressInfo } from 'node:net'
import { gzipSync } from 'node:zlib'

/*
  Snowflake's SQL API on this machine for tests: `POST /api/v2/statements` and
  `GET /api/v2/statements/{handle}`, over plain http on 127.0.0.1, as Snowflake's SQL API docs
  describe them, answering the two statements the connector sends (SHOW SEMANTIC VIEWS and
  SYSTEM$READ_YAML_FROM_SEMANTIC_VIEW) from YAML it is given. The answers take the documented
  shapes: a ResultSet with `resultSetMetaData.rowType` and `data` as text, a QueryStatus for a 202,
  a QueryFailureStatus for a 422, and later partitions gzipped.

  Its key pair is invented when it starts and lives in memory only. A request must carry a
  key-pair token (RS256) whose issuer is `<ACCOUNT>.<USER>.SHA256:<fingerprint>` of its public
  key, as Snowflake checks it; anything else is 401. Every request is recorded, so a test can prove
  where the token went and that nothing but the two read statements was sent.
*/

export const ACCOUNT = 'EXAMPLE-ACCOUNT'
export const USER = 'FOOTNOTE_SVC'
export const DATABASE = 'ANALYTICS'
export const SCHEMA = 'SEMANTIC'

/** A fixture view's YAML, by file name in tests/fixtures/snowflake. */
export const fixtureYaml = (path: string) =>
  readFileSync(new URL(`../../fixtures/snowflake/${path}`, import.meta.url), 'utf8')

export interface SnowflakeRequest {
  method: string
  path: string
  authorization: string | null
  body: string
  /** The statement a POST sent. */
  statement: string | null
}

/** An invented RSA key pair: the private key as Snowflake users keep it, and its fingerprint. */
export function inventedKey() {
  const { privateKey, publicKey } = generateKeyPairSync('rsa', {
    modulusLength: 2048,
    publicKeyEncoding: { type: 'spki', format: 'der' },
    privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
  })
  // As Snowflake's docs compute it with OpenSSL: the SHA-256 of the DER public key, in base64.
  const fingerprint = `SHA256:${createHash('sha256').update(publicKey).digest('base64')}`
  return { privateKey, publicKey, fingerprint }
}

const decodePart = (part: string) =>
  JSON.parse(Buffer.from(part, 'base64url').toString('utf8')) as Record<string, unknown>

/** Starts the fake SQL API, with the views of one schema. */
export async function snowflakeHost() {
  const key = inventedKey()
  const publicKey = createPublicKey({ key: key.publicKey, format: 'der', type: 'spki' })
  /** The views of ANALYTICS.SEMANTIC, by name as Snowflake stores it, with their YAML. */
  const views = new Map<string, string>()
  const requests: SnowflakeRequest[] = []
  /** Statements still running, by handle: how many more times each answers 202. */
  const running = new Map<string, { left: number; answer: unknown }>()
  /** Results kept for their later partitions, by handle. */
  const partitions = new Map<string, unknown[][][]>()
  const options = { async: false, partitionSize: 0, needsWarehouse: false, padding: 0 }
  const refusals: { pattern: RegExp; status: number; code?: string; times: number }[] = []

  const send = (res: ServerResponse, status: number, body: unknown, headers = {}) => {
    res.writeHead(status, { 'content-type': 'application/json', ...headers })
    res.end(JSON.stringify(body))
  }
  const bodyOf = async (req: IncomingMessage) => {
    const chunks: Buffer[] = []
    for await (const chunk of req) chunks.push(chunk as Buffer)
    return Buffer.concat(chunks).toString('utf8')
  }
  const failure = (code: string, message: string) => ({
    code,
    message,
    sqlState: '42000',
    statementHandle: randomUUID(),
  })

  /** Whether the token is a key-pair token of the invented key for the account's user. */
  const signedIn = (authorization: string | undefined, now: number) => {
    const token = /^Bearer (.+)$/.exec(authorization ?? '')?.[1]
    const [header, claims, signature] = token?.split('.') ?? []
    if (!header || !claims || !signature) return false
    try {
      if (decodePart(header).alg !== 'RS256') return false
      const valid = verify(
        'sha256',
        Buffer.from(`${header}.${claims}`),
        publicKey,
        Buffer.from(signature, 'base64url'),
      )
      const { iss, sub, iat, exp } = decodePart(claims)
      return (
        valid &&
        iss === `${ACCOUNT}.${USER}.${key.fingerprint}` &&
        sub === `${ACCOUNT}.${USER}` &&
        typeof iat === 'number' &&
        typeof exp === 'number' &&
        exp > iat &&
        exp - iat <= 3600 &&
        Math.abs(iat - now) < 3600
      )
    } catch {
      return false
    }
  }

  /** A ResultSet's first partition, keeping the rest for `?partition=<n>`. */
  const resultSet = (columns: string[], rows: string[][]) => {
    const handle = randomUUID()
    const size = options.partitionSize || rows.length || 1
    const parts: string[][][] = []
    for (let at = 0; at < rows.length; at += size) parts.push(rows.slice(at, at + size))
    if (!parts.length) parts.push([])
    partitions.set(handle, parts)
    return {
      resultSetMetaData: {
        numRows: rows.length,
        format: 'jsonv2',
        partitionInfo: parts.map((part) => ({ rowCount: part.length, uncompressedSize: 1000 })),
        rowType: columns.map((name) => ({
          name,
          database: '',
          schema: '',
          table: '',
          type: 'text',
          length: 16777216,
          precision: null,
          scale: null,
          nullable: true,
        })),
      },
      data: parts[0],
      code: '090001',
      statementStatusUrl: `/api/v2/statements/${handle}`,
      sqlState: '00000',
      statementHandle: handle,
      message: 'Statement executed successfully.',
      createdOn: Date.now(),
    }
  }

  /** What a statement answers: a result, or a failure with Snowflake's code. */
  const run = (statement: string, warehouse: unknown): { status: number; body: unknown } => {
    const show = /^SHOW SEMANTIC VIEWS IN SCHEMA (\S+)\.(\S+)$/.exec(statement)
    if (show) {
      const unquote = (name: string) =>
        /^".*"$/.test(name) ? name.slice(1, -1) : name.toUpperCase()
      if (unquote(show[1]!) !== DATABASE || unquote(show[2]!) !== SCHEMA)
        return {
          status: 422,
          body: failure(
            '002003',
            `SQL compilation error:\nSchema '${show[1]}.${show[2]}' does not exist or not authorized.`,
          ),
        }
      // The columns of the docs' example, in their order.
      const rows = [...views.keys()]
        .sort()
        .map((name) => [
          '1765411200.000000000',
          name,
          DATABASE,
          SCHEMA,
          '',
          'SEMANTIC_OWNER',
          'ROLE',
          null as unknown as string,
        ])
      return {
        status: 200,
        body: resultSet(
          [
            'created_on',
            'name',
            'database_name',
            'schema_name',
            'comment',
            'owner',
            'owner_role_type',
            'extension',
          ],
          rows,
        ),
      }
    }
    const read =
      /^SELECT SYSTEM\$READ_YAML_FROM_SEMANTIC_VIEW\('"((?:[^"]|"")+)"\."((?:[^"]|"")+)"\."((?:[^"]|"")+)"'\)$/.exec(
        statement,
      )
    if (read) {
      if (options.needsWarehouse && !warehouse)
        return {
          status: 422,
          body: failure('000606', 'No active warehouse selected in the current session.'),
        }
      const yaml = read[1] === DATABASE && read[2] === SCHEMA ? views.get(read[3]!) : undefined
      if (yaml === undefined)
        return {
          status: 422,
          body: failure(
            '002003',
            `SQL compilation error:\nObject '${read[3]}' does not exist or not authorized.`,
          ),
        }
      return {
        status: 200,
        body: resultSet([`SYSTEM$READ_YAML_FROM_SEMANTIC_VIEW('${read[0]}')`], [[yaml]]),
      }
    }
    return { status: 422, body: failure('001003', 'SQL compilation error: syntax error.') }
  }

  const server = createServer((req, res) => {
    void (async () => {
      const url = new URL(req.url ?? '/', 'http://snowflake')
      const body = await bodyOf(req)
      let statement: string | null = null
      if (req.method === 'POST')
        try {
          statement = String((JSON.parse(body) as { statement?: unknown }).statement)
        } catch {
          statement = null
        }
      requests.push({
        method: req.method ?? '',
        path: url.pathname + url.search,
        authorization: req.headers.authorization ?? null,
        body,
        statement,
      })
      const planned = refusals.find(
        (plan) => plan.times > 0 && plan.pattern.test(statement ?? url.pathname),
      )
      if (planned) {
        planned.times -= 1
        return send(
          res,
          planned.status,
          planned.code
            ? failure(planned.code, 'Planned refusal.')
            : { code: '390505', message: 'Planned refusal.' },
        )
      }
      if (!signedIn(req.headers.authorization, Math.floor(Date.now() / 1000)))
        return send(res, 401, { code: '390144', message: 'JWT token is invalid.' })
      if (req.method === 'POST' && url.pathname === '/api/v2/statements') {
        let input: { statement?: unknown; warehouse?: unknown }
        try {
          input = JSON.parse(body) as typeof input
        } catch {
          return send(res, 400, {
            code: '390142',
            message: 'Incoming request does not contain a valid payload.',
          })
        }
        const answer = run(String(input.statement), input.warehouse)
        if (options.async && answer.status === 200) {
          const handle = (answer.body as { statementHandle: string }).statementHandle
          running.set(handle, { left: 1, answer: answer.body })
          return send(res, 202, {
            code: '333334',
            message:
              'Asynchronous execution in progress. Use provided query id to perform query monitoring and management.',
            statementHandle: handle,
            statementStatusUrl: `/api/v2/statements/${handle}`,
          })
        }
        return send(res, answer.status, answer.body)
      }
      const status = /^\/api\/v2\/statements\/([0-9a-f-]+)$/.exec(url.pathname)
      if (req.method === 'GET' && status) {
        const handle = status[1]!
        const partition = url.searchParams.get('partition')
        if (partition !== null) {
          const rows = partitions.get(handle)?.[Number(partition)]
          if (!rows) return send(res, 404, { code: '390400', message: 'Not found.' })
          res.writeHead(200, { 'content-type': 'application/json', 'content-encoding': 'gzip' })
          // Spaces JSON reads past: a small gzip that unzips to as many bytes as a test asks.
          return res.end(
            gzipSync(`${JSON.stringify({ data: rows })}${' '.repeat(options.padding)}`),
          )
        }
        const pending = running.get(handle)
        if (!pending) return send(res, 404, { code: '390400', message: 'Not found.' })
        if (pending.left > 0) {
          pending.left -= 1
          return send(res, 202, {
            code: '333334',
            statementHandle: handle,
            statementStatusUrl: `/api/v2/statements/${handle}`,
          })
        }
        running.delete(handle)
        return send(res, 200, pending.answer)
      }
      send(res, 404, { code: '390400', message: 'Not found.' })
    })()
  })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  const address = `http://127.0.0.1:${(server.address() as AddressInfo).port}`

  return {
    /** The account address, as a source's settings name it. */
    address,
    privateKey: key.privateKey,
    fingerprint: key.fingerprint,
    requests,
    /** Serves a view, by its name as Snowflake stores it, with its YAML. */
    setView(name: string, yaml: string) {
      views.set(name, yaml)
    },
    dropView(name: string) {
      views.delete(name)
    },
    /** Answers each statement with 202 first, then the result at its status address. */
    answerLater(later = true) {
      options.async = later
    },
    /** Splits every result into partitions of `rows` rows. */
    partitionRows(rows: number) {
      options.partitionSize = rows
    },
    /** Pads each later partition with spaces, so it unzips to that many more bytes. */
    padPartitions(bytes: number) {
      options.padding = bytes
    },
    /** Refuses the export without a warehouse, as an account might. */
    requireWarehouse(required = true) {
      options.needsWarehouse = required
    },
    /** Refuses the next `times` requests whose statement or path matches. */
    refuse(
      pattern: RegExp,
      status: number,
      { code, times = 1 }: { code?: string; times?: number } = {},
    ) {
      refusals.push({ pattern, status, times, ...(code ? { code } : {}) })
    },
    async close() {
      server.closeAllConnections()
      await new Promise<void>((resolve) => server.close(() => resolve()))
    },
  }
}

export type SnowflakeHost = Awaited<ReturnType<typeof snowflakeHost>>
