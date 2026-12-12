import { randomBytes } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import type { AddressInfo } from 'node:net'
import { parse, stringify } from 'yaml'

/*
  A Databricks workspace on this machine for tests: the few parts of Unity Catalog's REST API the
  metric views connector uses (a catalog, its schemas, a schema's tables, paged) and the OAuth
  token endpoint of a service principal, over plain http on 127.0.0.1. It answers in the shapes
  Databricks documents and a public sample shows (tests/fixtures/databricks-metric-views), and it
  is as strict as the documentation: at most 50 tables a page, every list paged with
  `next_page_token`, a page that may be empty and still name the next one.

  Its client ID, OAuth secret, personal access token and tokens are invented when it starts and
  live in memory only. Every request is recorded, so a test can prove where the secret went, that
  only the token endpoint was ever posted to, and that nothing else was written.
*/

/** One table as Unity Catalog lists it. */
export type TableInfo = Record<string, unknown> & {
  catalog_name: string
  schema_name: string
  name: string
}

/** The invented tables of tests/fixtures/databricks-metric-views, as Unity Catalog lists them. */
export const fixtureTables = (): TableInfo[] =>
  JSON.parse(
    readFileSync(
      new URL('../../fixtures/databricks-metric-views/tables.json', import.meta.url),
      'utf8',
    ),
  ) as TableInfo[]

export interface DatabricksRequest {
  method: string
  path: string
  authorization: string | null
  body: string
}

interface Planned {
  path: RegExp
  status: number
  retryAfter?: string
  body?: unknown
  times: number
}

/** Starts the fake workspace with the fixture's tables, or the ones given. */
export async function databricksHost({
  tables = fixtureTables(),
  pageSize = 2,
}: { tables?: TableInfo[]; pageSize?: number } = {}) {
  const clientId = randomBytes(16)
    .toString('hex')
    .replace(/(.{8})(.{4})(.{4})(.{4})/, '$1-$2-$3-$4-')
  const clientSecret = `dose${randomBytes(16).toString('hex')}`
  const pat = `dapi${randomBytes(16).toString('hex')}`
  /** The OAuth tokens it gave, with the scope each reads. */
  const tokens = new Map<string, string>()
  const requests: DatabricksRequest[] = []
  const planned: Planned[] = []
  /** Schemas with no table, which a catalog may have too. */
  const emptySchemas = new Set(['staging'])
  /** Whether it answers as something that is not a workspace. */
  let alien = false
  let held = tables

  const send = (res: ServerResponse, status: number, body: unknown, headers = {}) => {
    res.writeHead(status, { 'content-type': 'application/json', ...headers })
    res.end(JSON.stringify(body))
  }
  const error = (res: ServerResponse, status: number, code: string) =>
    send(res, status, { error_code: code, message: `${code} (fake)`, details: [] })
  const bodyOf = async (req: IncomingMessage) => {
    const chunks: Buffer[] = []
    for await (const chunk of req) chunks.push(chunk as Buffer)
    return Buffer.concat(chunks).toString('utf8')
  }
  const refused = (res: ServerResponse, path: string) => {
    const plan = planned.find((candidate) => candidate.times > 0 && candidate.path.test(path))
    if (!plan) return false
    plan.times -= 1
    send(
      res,
      plan.status,
      plan.body ?? { error_code: 'PLANNED', message: 'Planned refusal' },
      plan.retryAfter ? { 'retry-after': plan.retryAfter } : {},
    )
    return true
  }
  const catalogs = () => new Set(held.map((table) => table.catalog_name))
  const schemasOf = (catalog: string) =>
    [
      ...new Set([
        ...held.filter((t) => t.catalog_name === catalog).map((t) => t.schema_name),
        ...emptySchemas,
        'information_schema',
      ]),
    ].sort()
  /** One page of a list: `max_results` entries from a page token, the next token, or none. */
  const page = <T>(list: T[], url: URL, most: number) => {
    const asked = Number(url.searchParams.get('max_results') ?? 0)
    const size = Math.min(asked > 0 ? asked : most, pageSize)
    const from = Number(url.searchParams.get('page_token')?.replace(/^p/, '') ?? 0)
    const items = list.slice(from, from + size)
    const next = from + size
    return { items, next: next < list.length ? `p${next}` : null }
  }

  const server = createServer((req, res) => {
    void (async () => {
      const url = new URL(req.url ?? '/', 'http://workspace')
      const body = await bodyOf(req)
      requests.push({
        method: req.method ?? '',
        path: url.pathname + url.search,
        authorization: req.headers.authorization ?? null,
        body,
      })
      if (refused(res, url.pathname)) return
      if (alien) return send(res, 200, { hello: 'world' })

      if (url.pathname === '/oidc/v1/token') {
        if (req.method !== 'POST') return error(res, 405, 'METHOD_NOT_ALLOWED')
        const expected = `Basic ${Buffer.from(`${clientId}:${clientSecret}`).toString('base64')}`
        if (req.headers.authorization !== expected)
          return send(res, 401, {
            error: 'invalid_client',
            error_description: 'Client authentication failed',
          })
        const form = new URLSearchParams(body)
        if (form.get('grant_type') !== 'client_credentials')
          return send(res, 400, { error: 'unsupported_grant_type' })
        const scope = form.get('scope') ?? 'all-apis'
        if (!['all-apis', 'unity-catalog', 'unity-catalog:read'].includes(scope))
          return send(res, 400, { error: 'invalid_scope' })
        const token = `eyJ${randomBytes(24).toString('hex')}`
        tokens.set(token, scope)
        return send(res, 200, { access_token: token, token_type: 'Bearer', expires_in: 3600 })
      }

      const bearer = /^Bearer (.+)$/.exec(req.headers.authorization ?? '')?.[1]
      if (!bearer || (bearer !== pat && !tokens.has(bearer)))
        return error(res, 401, 'UNAUTHENTICATED')
      // A token for Unity Catalog's read operations may only read.
      if (req.method !== 'GET') return error(res, 403, 'PERMISSION_DENIED')

      const catalog = /^\/api\/2\.1\/unity-catalog\/catalogs\/([^/]+)$/.exec(url.pathname)
      if (catalog) {
        const name = decodeURIComponent(catalog[1]!)
        if (!catalogs().has(name)) return error(res, 404, 'CATALOG_DOES_NOT_EXIST')
        return send(res, 200, { name, owner: 'data-platform', created_at: 1_764_000_000_000 })
      }
      const catalogName = url.searchParams.get('catalog_name') ?? ''
      if (url.pathname === '/api/2.1/unity-catalog/schemas') {
        if (!catalogs().has(catalogName)) return error(res, 404, 'CATALOG_DOES_NOT_EXIST')
        const asked = Number(url.searchParams.get('max_results') ?? 0)
        if (asked > 1000) return error(res, 400, 'INVALID_PARAMETER_VALUE')
        const { items, next } = page(schemasOf(catalogName), url, 1000)
        return send(res, 200, {
          schemas: items.map((name) => ({
            name,
            catalog_name: catalogName,
            full_name: `${catalogName}.${name}`,
          })),
          ...(next ? { next_page_token: next } : {}),
        })
      }
      if (url.pathname === '/api/2.1/unity-catalog/tables') {
        const schema = url.searchParams.get('schema_name') ?? ''
        if (!catalogs().has(catalogName)) return error(res, 404, 'CATALOG_DOES_NOT_EXIST')
        if (!schemasOf(catalogName).includes(schema))
          return error(res, 404, 'SCHEMA_DOES_NOT_EXIST')
        const asked = Number(url.searchParams.get('max_results') ?? 0)
        if (asked > 50 || asked < 0) return error(res, 400, 'INVALID_PARAMETER_VALUE')
        const list = held.filter((t) => t.catalog_name === catalogName && t.schema_name === schema)
        // Every list starts with an empty page that names the next one, as the reference allows.
        if (!url.searchParams.get('page_token') && list.length)
          return send(res, 200, { next_page_token: 'p0' })
        const { items, next } = page(list, url, 50)
        const omit = url.searchParams.get('omit_username') === 'true'
        return send(res, 200, {
          ...(items.length
            ? {
                tables: items.map((t) =>
                  omit
                    ? t
                    : { ...t, owner: 'someone@example.test', created_by: 'someone@example.test' },
                ),
              }
            : {}),
          ...(next ? { next_page_token: next } : {}),
        })
      }
      error(res, 404, 'ENDPOINT_NOT_FOUND')
    })()
  })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  const address = `http://127.0.0.1:${(server.address() as AddressInfo).port}`

  return {
    /** The workspace address, as a source's settings name it. */
    address,
    clientId,
    clientSecret,
    /** A personal access token it takes. */
    pat,
    requests,
    tokens,
    /** Serves other tables from now on. */
    setTables(next: TableInfo[]) {
      held = next
    },
    /** Answers every request as something that is not a workspace. */
    alien(on = true) {
      alien = on
    },
    /** Refuses the next `times` requests to a path with a status. */
    refuse(
      path: RegExp,
      status: number,
      { times = 1, retryAfter, body }: { times?: number; retryAfter?: string; body?: unknown } = {},
    ) {
      planned.push({ path, status, times, ...(retryAfter ? { retryAfter } : {}), body })
    },
    async close() {
      server.closeAllConnections()
      await new Promise<void>((resolve) => server.close(() => resolve()))
    },
  }
}

export type DatabricksHost = Awaited<ReturnType<typeof databricksHost>>

/** A metric view's YAML, edited. */
function withYaml(table: TableInfo, edit: (spec: Record<string, unknown>) => unknown): TableInfo {
  if (typeof table.view_definition !== 'string' || table.table_type !== 'METRIC_VIEW') return table
  const spec = parse(table.view_definition) as Record<string, unknown>
  return { ...table, view_definition: stringify(edit(spec), { lineWidth: 0 }) }
}

type Member = Record<string, unknown>
type Column = Record<string, unknown> & { name: string; type_json: string }
const sparkOf = (column: Column) =>
  (JSON.parse(column.type_json) as { metadata: Record<string, unknown> }).metadata

/**
 * The same metric views in another form, meaning the same: in another catalog, as YAML written
 * by hand (`fields`, keys in another order, the words on each member as the YAML 1.1 spec writes
 * them) and with the columns keeping only their type, in reverse order, with the plain tables gone.
 */
export function reformattedTables(tables: TableInfo[], catalog = 'larchwood_test'): TableInfo[] {
  return tables
    .filter((table) => table.table_type === 'METRIC_VIEW')
    .reverse()
    .map((table) => {
      const columns = table.columns as Column[]
      const words = new Map(
        columns.map((column) => {
          const spark = sparkOf(column)
          const semantic = JSON.parse((spark.semantic_metadata as string | undefined) ?? '{}') as {
            display_name?: string
            synonyms?: string[]
            format?: Record<string, Record<string, unknown>>
          }
          const [type, options] = Object.entries(semantic.format ?? {})[0] ?? []
          return [
            column.name,
            {
              ...(semantic.display_name ? { display_name: semantic.display_name } : {}),
              ...(column.comment ? { comment: column.comment } : {}),
              ...(semantic.synonyms ? { synonyms: semantic.synonyms } : {}),
              ...(type ? { format: { ...options, type } } : {}),
            },
          ]
        }),
      )
      const moved = withYaml(table, (spec) => {
        const member = (entry: Member) => {
          const reversed = Object.fromEntries(Object.entries(entry).reverse())
          return { ...words.get(entry.name as string), ...reversed }
        }
        const { dimensions, measures, ...rest } = spec as {
          dimensions?: Member[]
          measures?: Member[]
          version?: unknown
        }
        return {
          measures: measures?.map(member),
          fields: dimensions?.map(member),
          ...Object.fromEntries(Object.entries(rest).reverse()),
          version: typeof rest.version === 'number' ? rest.version.toFixed(1) : '1.1',
        }
      })
      const recatalog = (text: string) => text.replaceAll('larchwood.', `${catalog}.`)
      return {
        ...moved,
        catalog_name: catalog,
        full_name: recatalog(String(table.full_name)),
        view_definition: recatalog(String(moved.view_definition)),
        properties: Object.fromEntries(
          Object.entries(table.properties as Record<string, string>).map(([k, v]) => [
            k,
            recatalog(v),
          ]),
        ),
        updated_at: Number(table.updated_at) + 86_400_000,
        columns: [...columns].reverse().map((column) => {
          const spark = sparkOf(column)
          const kept = {
            'metric_view.type': spark['metric_view.type'],
            'metric_view.expr': spark['metric_view.expr'],
            ...(spark['metric_view.window']
              ? { 'metric_view.window': spark['metric_view.window'] }
              : {}),
          }
          const { comment: _comment, metadata: _metadata, ...rest } = column
          return {
            ...rest,
            type_json: JSON.stringify({ ...JSON.parse(column.type_json), metadata: kept }),
          }
        }),
      }
    })
}

/** The metric views with revenue worked out another way, net of discounts. */
export function withNetRevenue(tables: TableInfo[]): TableInfo[] {
  const net = 'SUM(source.amount_eur - source.discount_eur)'
  return tables.map((table) => {
    if (table.name !== 'orders_metrics') return table
    const changed = withYaml(table, (spec) => ({
      ...spec,
      measures: (spec.measures as Member[]).map((m) =>
        m.name === 'revenue' ? { ...m, expr: net } : m,
      ),
    }))
    return {
      ...changed,
      columns: (table.columns as Column[]).map((column) => {
        if (column.name !== 'revenue') return column
        const parsed = JSON.parse(column.type_json) as { metadata: Record<string, unknown> }
        parsed.metadata['metric_view.expr'] = net
        return { ...column, type_json: JSON.stringify(parsed) }
      }),
    }
  })
}

/** The metric views with one more, whose YAML is not YAML a reader can parse. */
export function withUnreadableMetricView(tables: TableInfo[]): TableInfo[] {
  const orders = tables.find((table) => table.name === 'orders_metrics')!
  return [
    ...tables,
    {
      ...orders,
      name: 'broken_metrics',
      full_name: 'larchwood.sales.broken_metrics',
      view_definition: 'version: 1.1\nmeasures: [\n  - name: revenue\n',
    },
  ]
}
