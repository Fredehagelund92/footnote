import { parse } from 'yaml'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { builtInConnectors } from '../../../src/connectors/index.ts'
import {
  aggregateOf,
  mapDefinitions,
  measureNamesOf,
  refPart,
  type MetricView,
} from '../../../src/connectors/databricks-metric-views/mapping.ts'
import { schemasOf } from '../../../src/connectors/databricks-metric-views/runtime.ts'
import { unverified } from '../../../src/connectors/databricks-metric-views/unverified.ts'
import {
  registerConnectors,
  type StoredSource,
} from '../../../src/server/modules/connectors/index.ts'
import { SourceReadError } from '../../../src/server/modules/connectors/types.ts'
import {
  databricksHost,
  fixtureTables,
  type DatabricksHost,
  type TableInfo,
} from './databricks-server.ts'

/*
  Databricks metric views: the pure mapping on metric views written here, and the runtime
  against a fake workspace on this machine, through the core as the definitions pipeline runs it:
  where the secret and the token go and what they ask for, how the lists are paged, what an
  unchanged listing reads, and how it takes each refusal. The conformance kit covers the rest
  (conformance.test.ts).
*/

let workspace: DatabricksHost
const connector = registerConnectors(
  builtInConnectors.filter((module) => module.manifest.id === 'databricks-metric-views'),
  [],
)[0]!

const source = (
  config: Record<string, unknown> = {},
  secrets: Record<string, string> = { clientSecret: workspace.clientSecret },
): StoredSource => ({
  id: 'databricks',
  name: 'Databricks',
  config: {
    address: workspace.address,
    catalog: 'larchwood',
    signIn: 'oauth',
    clientId: workspace.clientId,
    ...config,
  },
  secrets,
})
function withToken(config: Record<string, unknown> = {}): StoredSource {
  const { clientId: _clientId, ...rest } = source({ signIn: 'token', ...config }).config
  return { ...source(), config: rest, secrets: { token: workspace.pat } }
}
const read = (stored: StoredSource = source(), cursor: string | null = null) =>
  connector.source(stored).read({ cursor })
const failure = async (work: Promise<unknown>) => {
  try {
    await work
  } catch (error) {
    if (error instanceof SourceReadError) return error
    throw error
  }
  throw new Error('It did not fail')
}

beforeAll(async () => {
  workspace = await databricksHost()
})
beforeEach(() => {
  workspace.requests.length = 0
  workspace.setTables(fixtureTables())
})
afterAll(() => workspace.close())

/**
 * A metric view written here: its YAML, and columns made from it as Unity Catalog makes them, with
 * what a test adds to a column (`spark` goes into its `type_json.metadata`).
 */
function view(yaml: string, columns: Record<string, Record<string, unknown>> = {}): MetricView {
  const spec = parse(yaml) as {
    fields?: { name: string; expr: string }[]
    dimensions?: { name: string; expr: string }[]
    measures?: { name: string; expr: string }[]
  }
  const members = [
    ...[...(spec.fields ?? []), ...(spec.dimensions ?? [])].map((m) => ({
      ...m,
      type: 'dimension',
    })),
    ...(spec.measures ?? []).map((m) => ({ ...m, type: 'measure' })),
  ]
  return {
    schema: 'sales',
    name: 'orders_metrics',
    spec,
    columns: members.map((member) => {
      const { spark = {}, ...column } = columns[member.name] ?? {}
      return {
        name: member.name,
        type_name: 'STRING',
        type_json: JSON.stringify({
          name: member.name,
          type: 'string',
          metadata: {
            'metric_view.type': member.type,
            'metric_view.expr': member.expr,
            ...(spark as object),
          },
        }),
        ...column,
      }
    }),
    properties: {},
  }
}

const ORDERS = `version: 1.1
source: main.sales.orders
joins:
  - name: customer
    source: main.sales.customers
    on: source.customer_id = customer.customer_id
  - name: store
    source: main.sales.stores
    on: source.store_id = store.store_id
filter: status <> 'test'
dimensions:
  - name: region
    expr: customer.region
  - name: channel
    expr: source.channel
  - name: order_date
    expr: DATE(source.ordered_at)
measures:
  - name: revenue
    expr: SUM(source.amount)
  - name: orders
    expr: COUNT(1)
  - name: aov
    expr: MEASURE(revenue) / MEASURE(orders)
  - name: revenue_7d
    expr: SUM(source.amount)
    window:
      - order: order_date
        range: trailing 7 day
        semiadditive: last
`
const marks = async (...views: MetricView[]) =>
  Object.fromEntries(
    (await mapDefinitions(views, 'main')).definitions.map((d) => [
      d.ref.split('.').at(-1)!,
      d.changeMark,
    ]),
  )
const moved = (before: Record<string, string>, after: Record<string, string>) =>
  Object.keys(before)
    .filter((key) => before[key] !== after[key])
    .sort()

describe('names', () => {
  it('writes each name as one part of a ref that can be read back, without regard to case', () => {
    expect(refPart('revenue')).toBe('revenue')
    expect(refPart('Total Revenue')).toBe('total-20revenue')
    expect(refPart('total revenue')).toBe(refPart('TOTAL REVENUE'))
    expect(refPart('a-b')).toBe('a-2db')
    expect(refPart('Umsatz €')).toBe('umsatz-20-e2-82-ac')
  })

  it('reads the measures a calculation names, quoted or not, and none in a text', () => {
    expect(measureNamesOf('MEASURE(revenue) / measure( `Order Count` )')).toEqual([
      'revenue',
      'Order Count',
    ])
    expect(measureNamesOf("CASE WHEN x = 'MEASURE(revenue)' THEN 1 END")).toEqual([])
    expect(measureNamesOf('MEASURE(revenue) + MEASURE(Revenue)')).toEqual(['revenue'])
  })

  it('names the aggregate a measure is only when its calculation is that one call', () => {
    expect(aggregateOf('SUM(source.amount)')).toBe('sum')
    expect(aggregateOf("count(1) FILTER (WHERE region = 'EU')")).toBe('count')
    expect(aggregateOf('SUM(a) / SUM(b)')).toBeNull()
    expect(aggregateOf('MEASURE(revenue) / MEASURE(orders)')).toBeNull()
    expect(aggregateOf("SUM(CASE WHEN x = ')' THEN 1 END)")).toBe('sum')
    expect(aggregateOf('percentile(amount, 0.5)')).toBeNull()
  })

  it('reads the schemas the settings name, each once, and none as every schema', () => {
    expect(schemasOf({ schemas: ' sales, marketing ,Sales,, ' })).toEqual(['sales', 'marketing'])
    expect(schemasOf({})).toEqual([])
  })
})

describe('the mapping', () => {
  it('keeps the name as written, and gives it a ref Footnote can hold', async () => {
    const { definitions } = await mapDefinitions(
      [
        view(
          ORDERS.replace('name: revenue\n', 'name: Total Revenue\n').replace(
            'MEASURE(revenue)',
            'MEASURE(`Total Revenue`)',
          ),
        ),
      ],
      'main',
    )
    const total = definitions.find((d) => d.name === 'sales.orders_metrics.Total Revenue')!
    expect(total.ref).toBe('databricks:sales.orders_metrics.total-20revenue')
    // The measure built on it names it by its ref.
    expect(definitions.find((d) => d.name.endsWith('.aov'))!.calc!.refs).toEqual([
      total.ref,
      'databricks:sales.orders_metrics.orders',
    ])
  })

  it('reads fields under fields or dimensions, and both versions, the same', async () => {
    const fields = await marks(view(ORDERS.replace('dimensions:', 'fields:')))
    expect(fields).toEqual(await marks(view(ORDERS)))
    const { warnings } = await mapDefinitions(
      [view(ORDERS.replace('version: 1.1', 'version: 0.1'))],
      'main',
    )
    expect(warnings.map((w) => w.code)).not.toContain('databricks-metric-views.unknown_version')
  })

  it('reads a version it does not know as far as it can, and says so', async () => {
    const { definitions, warnings, complete } = await mapDefinitions(
      [view(`${ORDERS.replace('version: 1.1', 'version: 2.0')}future_key: { a: 1 }\n`)],
      'main',
    )
    expect(definitions).toHaveLength(7)
    expect(complete).toBe(true)
    expect(warnings).toContainEqual({
      type: 'warning',
      code: 'databricks-metric-views.unknown_version',
      target: 'sales.orders_metrics',
    })
  })

  it('gives the same marks whether the words are in the YAML or on the columns', async () => {
    const onColumns = view(ORDERS, {
      revenue: {
        comment: 'Order value.',
        spark: {
          semantic_metadata: JSON.stringify({
            display_name: 'Revenue',
            synonyms: ['sales'],
            format: { currency: { currency_code: 'EUR' } },
          }),
        },
      },
    })
    const ownMetadata = view(ORDERS, {
      revenue: {
        comment: 'Order value.',
        metadata: {
          display_name: 'Revenue',
          synonyms: ['sales'],
          format: { number_currency: { currency_code: 'EUR' } },
        },
      },
    })
    const inYaml = view(
      ORDERS.replace(
        '  - name: revenue\n',
        '  - name: revenue\n    display_name: Revenue\n    comment: Order value.\n    synonyms: [sales]\n    format: { type: currency, currency_code: EUR }\n',
      ),
    )
    const first = await marks(onColumns)
    expect(await marks(ownMetadata)).toEqual(first)
    expect(await marks(inYaml)).toEqual(first)
    expect(first.revenue).not.toBe((await marks(view(ORDERS))).revenue)
  })

  it('moves every measure for a changed filter, and no field', async () => {
    const before = await marks(view(ORDERS))
    const after = await marks(
      view(ORDERS.replace("status <> 'test'", "status NOT IN ('test', 'void')")),
    )
    expect(moved(before, after)).toEqual(['aov', 'orders', 'revenue', 'revenue_7d'])
  })

  it('moves a field for a join it goes through, and only it', async () => {
    const before = await marks(view(ORDERS))
    const after = await marks(
      view(
        ORDERS.replace(
          'source.customer_id = customer.customer_id',
          'source.buyer_id = customer.customer_id',
        ),
      ),
    )
    expect(moved(before, after)).toEqual(['region'])
    // A join nobody's calculation goes through moves nothing.
    const store = await marks(
      view(ORDERS.replace('source.store_id = store.store_id', 'source.shop_id = store.store_id')),
    )
    expect(moved(before, store)).toEqual([])
  })

  it('moves a window measure for its window, and for the field it orders by', async () => {
    const before = await marks(view(ORDERS))
    expect(
      moved(before, await marks(view(ORDERS.replace('trailing 7 day', 'trailing 14 day')))),
    ).toEqual(['revenue_7d'])
    expect(
      moved(
        before,
        await marks(view(ORDERS.replace('DATE(source.ordered_at)', 'DATE(source.shipped_at)'))),
      ),
    ).toEqual(['order_date', 'revenue_7d'])
  })

  it('moves a mark for its title, description and format, never for its other names', async () => {
    const before = await marks(view(ORDERS))
    const semantic = (value: object) =>
      view(ORDERS, { revenue: { spark: { semantic_metadata: JSON.stringify(value) } } })
    expect(moved(before, await marks(semantic({ synonyms: ['sales', 'turnover'] })))).toEqual([])
    expect(moved(before, await marks(semantic({ display_name: 'Net revenue' })))).toEqual([
      'revenue',
    ])
    expect(
      moved(before, await marks(semantic({ format: { currency: { currency_code: 'USD' } } }))),
    ).toEqual(['revenue'])
  })

  it('leaves the catalog its source names out of every mark', async () => {
    const other = (
      await mapDefinitions([view(ORDERS.replaceAll('main.sales', 'dev.sales'))], 'dev')
    ).definitions
    const main = (await mapDefinitions([view(ORDERS)], 'main')).definitions
    expect(other.map((d) => [d.ref, d.changeMark])).toEqual(main.map((d) => [d.ref, d.changeMark]))
  })

  it('reads measures built on each other in a ring without looping', async () => {
    const ring = ORDERS.replace('expr: COUNT(1)', 'expr: MEASURE(aov) * 2')
    const { definitions } = await mapDefinitions([view(ring)], 'main')
    expect(definitions).toHaveLength(7)
  })

  it('leaves out a metric view it cannot read, and the read is in part', async () => {
    const broken: MetricView = { ...view(ORDERS), name: 'broken', spec: null }
    const empty: MetricView = { ...view(ORDERS), name: 'empty', columns: [] }
    const { definitions, warnings, complete } = await mapDefinitions(
      [broken, empty, view(ORDERS)],
      'main',
    )
    expect(complete).toBe(false)
    expect(definitions).toHaveLength(7)
    expect(warnings.filter((w) => w.code.endsWith('unreadable_view')).map((w) => w.target)).toEqual(
      ['sales.broken', 'sales.empty'],
    )
  })

  it('leaves out a name with a dot, and keeps one of two names that differ only in case', async () => {
    const odd = view(ORDERS.replace('name: channel', 'name: "sales.channel"'))
    const twice = view(ORDERS)
    ;(twice.columns as object[]).push({ ...(twice.columns as object[])[0]!, name: 'REGION' })
    const { definitions, warnings } = await mapDefinitions([odd], 'main')
    expect(definitions.map((d) => d.name)).not.toContain('sales.orders_metrics.sales.channel')
    expect(warnings.map((w) => w.code)).toContain('databricks-metric-views.unkept_name')
    const second = await mapDefinitions([twice], 'main')
    expect(second.definitions).toHaveLength(7)
    expect(second.warnings).toContainEqual({
      type: 'warning',
      code: 'databricks-metric-views.same_name',
      target: 'sales.orders_metrics.REGION',
    })
  })

  it('takes a member from its column when the YAML lists it under a wildcard', async () => {
    const wildcard = view(ORDERS)
    wildcard.spec = parse(
      ORDERS.replace('  - name: channel\n    expr: source.channel\n', '  - expr: source.*\n'),
    )
    const { definitions } = await mapDefinitions([wildcard], 'main')
    expect(definitions.map((d) => d.name)).toContain('sales.orders_metrics.channel')
  })
})

describe('a read', () => {
  it('signs in as the service principal, and posts nothing but the token request', async () => {
    const snapshot = await read()
    expect(snapshot.definitions).toHaveLength(19)
    const [post, ...rest] = workspace.requests
    expect(post).toMatchObject({ method: 'POST', path: unverified.tokenPath })
    expect(post!.authorization).toBe(
      `Basic ${Buffer.from(`${workspace.clientId}:${workspace.clientSecret}`).toString('base64')}`,
    )
    expect(Object.fromEntries(new URLSearchParams(post!.body))).toEqual({
      grant_type: 'client_credentials',
      scope: 'unity-catalog:read',
    })
    const [token] = [...workspace.tokens.keys()].slice(-1)
    expect(workspace.tokens.get(token!)).toBe('unity-catalog:read')
    for (const request of rest) {
      expect(request.method).toBe('GET')
      expect(request.authorization).toBe(`Bearer ${token}`)
      expect(request.body).toBe('')
    }
  })

  it('lists every schema but the catalog’s own description, page by page', async () => {
    await read()
    const paths = workspace.requests.map((r) => r.path)
    expect(paths[1]).toBe('/api/2.1/unity-catalog/catalogs/larchwood')
    expect(paths.filter((p) => p.startsWith('/api/2.1/unity-catalog/schemas'))).toEqual([
      '/api/2.1/unity-catalog/schemas?catalog_name=larchwood&max_results=1000',
      '/api/2.1/unity-catalog/schemas?catalog_name=larchwood&max_results=1000&page_token=p2',
    ])
    const tables = paths.filter((p) => p.startsWith('/api/2.1/unity-catalog/tables'))
    expect(tables.some((p) => p.includes('schema_name=information_schema'))).toBe(false)
    expect(tables.some((p) => p.includes('schema_name=staging'))).toBe(true)
    // Four tables in sales, two a page, after an empty first page that names the next.
    expect(tables.filter((p) => p.includes('schema_name=sales'))).toEqual([
      '/api/2.1/unity-catalog/tables?catalog_name=larchwood&schema_name=sales&max_results=50&omit_username=true',
      '/api/2.1/unity-catalog/tables?catalog_name=larchwood&schema_name=sales&max_results=50&omit_username=true&page_token=p0',
      '/api/2.1/unity-catalog/tables?catalog_name=larchwood&schema_name=sales&max_results=50&omit_username=true&page_token=p2',
    ])
  })

  it('reads only the schemas the settings name', async () => {
    const snapshot = await read(source({ schemas: 'marketing' }))
    expect(new Set(snapshot.definitions.map((d) => d.name.split('.')[0]))).toEqual(
      new Set(['marketing']),
    )
    expect(
      workspace.requests.some((r) => r.path.startsWith('/api/2.1/unity-catalog/schemas')),
    ).toBe(false)
  })

  it('says a schema that is not there, and marks nothing gone', async () => {
    const snapshot = await read(source({ schemas: 'marketing, finance' }))
    expect(snapshot.complete).toBe(false)
    expect(snapshot.warnings).toContainEqual({
      code: 'databricks-metric-views.schema_not_found',
      target: 'finance',
    })
  })

  it('signs in with a personal access token, and posts nothing', async () => {
    const snapshot = await read(withToken())
    expect(snapshot.definitions).toHaveLength(19)
    for (const request of workspace.requests) {
      expect(request.method).toBe('GET')
      expect(request.authorization).toBe(`Bearer ${workspace.pat}`)
    }
  })

  it('ends a read of an unchanged listing without parsing anything, and reads a change whole', async () => {
    const first = await read()
    const again = await read(source(), first.cursor)
    expect(again).toMatchObject({ unchanged: true, complete: true, definitions: [] })
    workspace.setTables(fixtureTables().filter((table) => table.name !== 'returns_metrics'))
    const next = await read(source(), first.cursor)
    expect(next.unchanged).toBeUndefined()
    expect(next.complete).toBe(true)
    expect(next.definitions.some((d) => d.name.startsWith('sales.returns_metrics.'))).toBe(false)
  })

  it('leaves no cursor after a read in part, so the next read of the same listing reads again', async () => {
    workspace.setTables(
      fixtureTables().map((table) =>
        table.name === 'returns_metrics' ? { ...table, view_definition: 'measures: [' } : table,
      ),
    )
    const first = await read()
    expect(first.complete).toBe(false)
    expect(first.cursor).toBeFalsy()
    const again = await read(source(), first.cursor)
    expect(again.unchanged).toBeUndefined()
    expect(again.complete).toBe(false)
    expect(again.warnings.map((w) => w.code)).toContain('databricks-metric-views.unreadable_view')
  })

  it('reads again under a cursor of another reader', async () => {
    const other = await read(source(), JSON.stringify({ reader: 'cube-cloud/1', build: 'x' }))
    expect(other.unchanged).toBeUndefined()
  })

  it('leaves alone every table that is not a metric view', async () => {
    const plain = fixtureTables().map((table): TableInfo =>
      table.table_type === 'METRIC_VIEW'
        ? { ...table, table_type: 'VIEW', securable_kind: 'TABLE_VIEW' }
        : table,
    )
    workspace.setTables(plain)
    expect((await read()).definitions).toEqual([])
  })

  it('knows a metric view by its kind when Unity Catalog leaves its type out', async () => {
    workspace.setTables(
      fixtureTables().map(({ table_type: _type, ...table }) => table as TableInfo),
    )
    expect((await read()).definitions).toHaveLength(19)
  })
})

describe('a refusal', () => {
  it('says a refused OAuth secret needs a new one', async () => {
    const error = await failure(read(source({}, { clientSecret: 'dose-wrong' })))
    expect(error.warnings[0]).toEqual({ code: 'unauthorized', target: 'clientSecret' })
    expect(error.errorClass).toBe('config')
  })

  it('says an OAuth secret whose scopes leave out Unity Catalog', async () => {
    workspace.refuse(/^\/oidc\/v1\/token$/, 400, { body: { error: 'invalid_scope' } })
    const error = await failure(read())
    expect(error.warnings[0]).toEqual({
      code: 'databricks-metric-views.scope_refused',
      target: 'clientSecret',
    })
    expect(error.errorClass).toBe('config')
  })

  it('says a refused personal access token needs a new one', async () => {
    const error = await failure(read(source({ signIn: 'token' }, { token: 'dapi-wrong' })))
    expect(error.warnings[0]).toEqual({ code: 'unauthorized', target: 'token' })
  })

  it('says a sign-in without the grants is refused', async () => {
    workspace.refuse(/\/tables$/, 403)
    const error = await failure(read())
    expect(error.warnings[0]).toEqual({ code: 'unauthorized', target: 'clientSecret' })
  })

  it('says a catalog that is not there is for an admin to fix', async () => {
    const error = await failure(read(source({ catalog: 'nowhere' })))
    expect(error.warnings[0]).toEqual({ code: 'not_found', target: 'catalog' })
    expect(error.errorClass).toBe('config')
  })

  it('waits as long as Databricks asks when it gets too many requests', async () => {
    workspace.refuse(/\/tables$/, 429, { retryAfter: '30' })
    const error = await failure(read())
    expect(error.warnings[0]).toEqual({ code: 'rate_limited', target: 'address' })
    expect(error).toMatchObject({ errorClass: 'transient', retryAfter: 30 })
  })

  it('tries again later when Databricks fails', async () => {
    workspace.refuse(/\/schemas$/, 503)
    const error = await failure(read())
    expect(error.warnings[0]).toEqual({ code: 'unreachable', target: 'address' })
    expect(error.errorClass).toBe('transient')
  })

  it('says an address that is not a workspace', async () => {
    workspace.alien()
    try {
      const error = await failure(read(withToken()))
      expect(error.warnings[0]).toEqual({
        code: 'databricks-metric-views.not_a_workspace',
        target: 'address',
      })
      expect(error.errorClass).toBe('config')
    } finally {
      workspace.alien(false)
    }
  })

  it('passes on none of what Databricks says about a failure', async () => {
    workspace.refuse(/\/tables$/, 400, {
      body: { error_code: 'BAD', message: 'secret-words-here' },
    })
    const error = await failure(read())
    expect(JSON.stringify(error.warnings)).not.toContain('secret-words-here')
  })
})

describe('a check', () => {
  it('says how it signed in, the catalog, the schemas and what the metric views hold', async () => {
    const report = await connector.check(source())
    expect(report.steps.map((step) => [step.id, step.status, step.detail])).toEqual([
      ['sign-in', 'ok', 'Got a token that reads Unity Catalog, for this read only.'],
      ['catalog', 'ok', 'Found larchwood.'],
      ['schemas', 'ok', 'Read 3 schemas.'],
      ['read', 'ok', '10 metrics and 9 dimensions in 3 metric views.'],
      ['domains', 'warning', '3 metric views name no domain: Databricks has no place for one.'],
    ])
  })

  it('names the schemas it did not find', async () => {
    const report = await connector.check(withToken({ schemas: 'sales, finance' }))
    expect(report.steps[2]).toMatchObject({
      id: 'schemas',
      status: 'warning',
      detail: 'Read 1 schema. Not found: finance.',
    })
  })

  it('says when there is no metric view to read', async () => {
    workspace.setTables(fixtureTables().filter((table) => table.table_type !== 'METRIC_VIEW'))
    const report = await connector.check(source())
    expect(report.steps[3]).toMatchObject({
      id: 'read',
      status: 'warning',
      detail: 'No metric view the sign-in may select from.',
    })
  })
})
