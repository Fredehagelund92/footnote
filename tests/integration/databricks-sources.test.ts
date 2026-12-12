import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'
import { Writable } from 'node:stream'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { SourceCheck, SourceSettings } from '../../src/contract/sources.ts'
import { buildApp } from '../../src/server/app.ts'
import { systemClock } from '../../src/server/clock.ts'
import {
  ConnectorRegistry,
  connectorSyncJob,
  createWorkspaceSources,
  openLocalSecretStore,
} from '../../src/server/modules/connectors/index.ts'
import { createLogger } from '../../src/server/observability/logger.ts'
import {
  databricksHost,
  fixtureTables,
  withNetRevenue,
  type DatabricksHost,
} from '../server/connectors/databricks-server.ts'
import { idleJobs } from '../server/idle-jobs.ts'
import { accept, foundation, people, publish, version } from './fixtures.ts'
import { apiDatabase, queueReads, testDatabase, transaction } from './support.ts'

/*
  Databricks metric views end to end on the real service and PostgreSQL 18, with a fake workspace
  on this machine: an admin tests a catalog and adds it, the OAuth secret stays in the secret store
  and the token it is traded for nowhere, and the sources' job reads it through the connector's
  runtime, its worker and the definitions pipeline. A listing that has not changed is not mapped
  again. A changed calculation flags the live items that rely on it and on what is built on it, a
  metric view that left marks them, a read that could not read everything marks nothing gone, and
  a read never publishes (I-2).
*/

const { client, url } = testDatabase()
const database = apiDatabase(url)
const logged: string[] = []
const logger = createLogger({
  level: 'trace',
  destination: new Writable({
    write(chunk: Buffer, _encoding, done) {
      logged.push(chunk.toString())
      done()
    },
  }),
})
const clock = systemClock('2026-12-11')
const secretsDir = await mkdtemp(join(tmpdir(), 'footnote-databricks-'))
const store = await openLocalSecretStore(join(secretsDir, 'store'))
const registry = new ConnectorRegistry([], { secrets: store })
const app = buildApp({
  database,
  jobs: idleJobs(),
  sources: registry,
  workspaceSources: createWorkspaceSources({ secrets: store, registry }),
  logger,
  clock,
  devPeople: Object.keys(people).map((name) => ({
    name,
    email: `${name}@example.test`,
    roles: [],
  })),
})
let workspace: DatabricksHost
type Who = keyof typeof people
const headers: Partial<Record<Who, Record<string, string>>> = {}

const call = (method: 'GET' | 'POST' | 'PUT', path: string, who: Who, payload?: object) =>
  app.inject({
    method,
    url: '/api/v1' + path,
    headers: { ...headers[who], 'idempotency-key': randomUUID() },
    ...(payload ? { payload } : {}),
  })
const ok = async <T>(
  response: Promise<{ statusCode: number; body: string; json: <U>() => U }>,
  status = 200,
) => {
  const r = await response
  expect(r.statusCode, r.body).toBe(status)
  return r.json<T>()
}

/** One run of the sources' job, with these sources made due. */
async function read(...ids: string[]) {
  await queueReads(client, ids)
  const result = (await connectorSyncJob(registry, { clock }).run({
    database,
    logger,
    signal: new AbortController().signal,
  })) as { connectors: Record<string, Record<string, unknown>> }
  return result.connectors
}

/** What a read could publish, decide or suggest: none of it moves. */
const published = async () =>
  (
    await client.query(
      `select (select max(seq) from editions)::text as editions,
              (select count(*) from item_versions)::text as versions,
              (select count(*) from item_version_service)::text as served,
              (select count(*) from decisions)::text as decisions,
              (select count(*) from proposals)::text as proposals`,
    )
  ).rows[0] as Record<string, string>

/** What the database keeps of sources, as text: rows, the history log, retries, snapshots. */
async function rows(): Promise<string> {
  const rows: string[] = []
  for (const table of [
    'connectors',
    'audit_log',
    'idempotency_keys',
    'connector_snapshots',
    'definitions',
    'outbox_events',
  ])
    rows.push(JSON.stringify((await client.query(`select * from ${table}`)).rows))
  return rows.join('\n')
}

/** Every place a secret could leak to, as text: what the database keeps, and the logs. */
const kept = async () => [await rows(), ...logged].join('\n')

/** The flags on an item's live version, by name. */
const flags = async (item: string) =>
  (
    await client.query<{ flag: string }>(
      "select flag::text from v_overlay_on where item_id = $1 and kind = 'flag_on' order by flag",
      [item],
    )
  ).rows.map((row) => row.flag)

/** The marks and gone state of every definition. */
const marks = async () =>
  (
    await client.query<Record<string, unknown>>(
      'select ref, change_mark, missing_since_snapshot from definitions order by ref',
    )
  ).rows

/** A live Finance note that relies on a definition, at the mark it has now. */
async function noteOn(ref: string, title: string) {
  const [{ mark }] = (
    await client.query<{ mark: string }>(
      'select change_mark as mark from definitions where ref = $1',
      [ref],
    )
  ).rows as [{ mark: string }]
  return transaction(client, async () => {
    const v = await version(client, { area: 'finance', owner: people.owner, title })
    await client.query('insert into item_version_refs values ($1, $2, $3)', [v.id, ref, mark])
    await accept(client, v.id)
    await publish(client, v.id)
    return v.item
  })
}

const config = () => ({
  address: workspace.address,
  catalog: 'larchwood',
  signIn: 'oauth',
  clientId: workspace.clientId,
})

beforeAll(async () => {
  await foundation(client)
  for (const name of Object.keys(people) as Who[]) {
    const response = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/sign-in',
      headers: { origin: 'http://localhost', 'x-footnote-csrf': 'dev-sign-in' },
      payload: { email: `${name}@example.test` },
    })
    expect(response.statusCode, response.body).toBe(200)
    headers[name] = {
      origin: 'http://localhost',
      cookie: response.cookies.map((c) => `${c.name}=${c.value}`).join('; '),
      'x-footnote-csrf': response.json<{ csrfToken: string }>().csrfToken,
    }
  }
  workspace = await databricksHost()
}, 120_000)
afterAll(async () => {
  await app.close()
  await workspace.close()
  await rm(secretsDir, { recursive: true, force: true })
})

let sourceId = ''

describe('a Databricks catalog', () => {
  it('is tested with what a read would hold, and the test keeps nothing', async () => {
    const before = await rows()
    const check = await ok<SourceCheck>(
      call('POST', '/sources/test', 'admin', {
        type: 'databricks-metric-views',
        config: config(),
        secrets: { clientSecret: workspace.clientSecret },
      }),
    )
    expect(check).toMatchObject({ ok: true, complete: true, metrics: 10, dimensions: 9 })
    expect(check.steps.map((step) => [step.id, step.status])).toEqual([
      ['sign-in', 'ok'],
      ['catalog', 'ok'],
      ['schemas', 'ok'],
      ['read', 'ok'],
      ['domains', 'warning'],
    ])
    expect(JSON.stringify(check)).not.toContain(workspace.clientSecret)
    const refused = await ok<SourceCheck>(
      call('POST', '/sources/test', 'admin', {
        type: 'databricks-metric-views',
        config: config(),
        secrets: { clientSecret: 'dose-not-the-secret' },
      }),
    )
    expect(refused).toMatchObject({
      ok: false,
      warnings: [{ code: 'unauthorized', target: 'clientSecret' }],
    })
    expect(await rows()).toBe(before)
  }, 120_000)

  it('is added and read through the definitions pipeline, and publishes nothing', async () => {
    const before = await published()
    const added = await ok<SourceSettings>(
      call('POST', '/sources', 'admin', {
        type: 'databricks-metric-views',
        name: 'Larchwood metric views',
        config: config(),
        secrets: { clientSecret: workspace.clientSecret },
        reason: 'Read the metric views of the larchwood catalog',
      }),
      201,
    )
    sourceId = added.id
    expect(added).toMatchObject({
      type: 'databricks-metric-views',
      secrets: [
        { key: 'clientSecret', set: true },
        { key: 'token', set: false },
      ],
    })
    expect((await read(sourceId))[sourceId]).toMatchObject({ status: 'ok', definitionsSeen: 19 })
    const refs = (
      await client.query<{ ref: string }>(
        'select ref from definitions where connector_id = $1 order by ref',
        [sourceId],
      )
    ).rows.map((row) => row.ref)
    expect(refs).toContain('databricks:sales.orders_metrics.revenue')
    expect(refs).toContain('databricks:sales.orders_metrics.eu-20revenue')
    expect(await published()).toEqual(before)
  }, 120_000)

  it('keeps its OAuth secret in the secret store, and the token nowhere', async () => {
    const text = await kept()
    expect(text).not.toContain(workspace.clientSecret)
    for (const token of workspace.tokens.keys()) expect(text).not.toContain(token)
    const [{ ref }] = (
      await client.query<{ ref: string }>(
        'select secret_ref as ref from connectors where id = $1',
        [sourceId],
      )
    ).rows as [{ ref: string }]
    expect(await store.read(ref)).toEqual({ clientSecret: workspace.clientSecret })
  })

  it('lists an unchanged catalog again and maps nothing, and changes nothing', async () => {
    const before = await marks()
    workspace.requests.length = 0
    expect((await read(sourceId))[sourceId]).toMatchObject({ status: 'ok' })
    expect(workspace.requests.every((r) => r.method === 'GET' || r.path === '/oidc/v1/token')).toBe(
      true,
    )
    expect(await marks()).toEqual(before)
  }, 120_000)

  it('flags the live items that rely on a changed calculation, and on what is built on it', async () => {
    const revenue = await noteOn(
      'databricks:sales.orders_metrics.revenue',
      'Revenue is booked on shipping',
    )
    const average = await noteOn(
      'databricks:sales.orders_metrics.average_order_value',
      'Average order value leaves out gift cards',
    )
    const orders = await noteOn(
      'databricks:sales.orders_metrics.order_count',
      'Orders count each split shipment once',
    )
    const before = await published()
    workspace.setTables(withNetRevenue(fixtureTables()))
    expect((await read(sourceId))[sourceId]).toMatchObject({ status: 'ok', definitionsSeen: 19 })
    expect(await flags(revenue)).toEqual(['needs_check'])
    expect(await flags(average)).toEqual(['needs_check'])
    expect(await flags(orders)).toEqual([])
    expect(await published()).toEqual(before)
  }, 180_000)

  it('marks nothing gone when it cannot read a metric view, and marks it once it left', async () => {
    const returns = await noteOn(
      'databricks:sales.returns_metrics.returned_value',
      'Returned value counts store returns too',
    )
    const unreadable = withNetRevenue(fixtureTables()).map((table) =>
      table.name === 'returns_metrics' ? { ...table, view_definition: 'measures: [' } : table,
    )
    workspace.setTables(unreadable)
    expect((await read(sourceId))[sourceId]).toMatchObject({ status: 'partial' })
    expect(await flags(returns)).toEqual([])
    const [kept] = (
      await client.query<{ missing: boolean }>(
        "select missing_since_snapshot is not null as missing from definitions where ref = 'databricks:sales.returns_metrics.returned_value'",
      )
    ).rows
    expect(kept).toEqual({ missing: false })

    workspace.setTables(
      withNetRevenue(fixtureTables()).filter((table) => table.name !== 'returns_metrics'),
    )
    expect((await read(sourceId))[sourceId]).toMatchObject({ status: 'ok', definitionsSeen: 16 })
    expect(await flags(returns)).toEqual(['source_missing'])
  }, 180_000)

  it('changes nothing when Databricks refuses the secret, and says it needs a new one', async () => {
    const before = await marks()
    workspace.refuse(/^\/oidc\/v1\/token$/, 401)
    workspace.setTables(fixtureTables())
    expect((await read(sourceId))[sourceId]).toMatchObject({ status: 'failed' })
    const [failed] = (
      await client.query<{ warnings: unknown }>(
        `select warnings from connector_snapshots where connector_id = $1
          order by fetched_at desc limit 1`,
        [sourceId],
      )
    ).rows
    expect(failed!.warnings).toEqual([{ code: 'unauthorized', target: 'clientSecret' }])
    expect(await marks()).toEqual(before)
  }, 120_000)
})
