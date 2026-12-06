import { randomUUID } from 'node:crypto'
import { beforeAll, expect, it } from 'vitest'
import type { Catalogue } from '../../src/contract/catalogue.ts'
import type { HeldValues, ValuePage } from '../../src/contract/values.ts'
import type { Vocabulary } from '../../src/domain/item.ts'
import { buildApp } from '../../src/server/app.ts'
import { systemClock } from '../../src/server/clock.ts'
import { createLogger } from '../../src/server/observability/logger.ts'
import { idleJobs } from '../server/idle-jobs.ts'
import { foundation, people } from './fixtures.ts'
import { apiDatabase, testDatabase, transaction } from './support.ts'

/*
  A dimension of 100,000 values, as a large organisation's campaigns can be (the big values scout,
  way A): the vocabulary and the catalogue send its count, never its values, and its page reads
  them from the service 50 at a time, by words, the named ones or the rest A to Z, as fast as for a
  small one. A pasted list is checked against all of them in one read.
*/

const VALUES = 100_000
/** Generous for a busy computer: each read takes a fraction of it. */
const BUDGET_MS = 10_000

const { client, url } = testDatabase()
const app = buildApp({
  database: apiDatabase(url),
  logger: createLogger({ level: 'silent' }),
  jobs: idleJobs(),
  clock: systemClock('2026-10-08'),
  devPeople: [{ name: 'author', email: 'author@example.test', roles: [] }],
})
let headers: Record<string, string> = {}
const get = async (path: string) => {
  const started = performance.now()
  const r = await app.inject({ method: 'GET', url: '/api/v1' + path, headers })
  expect(r.statusCode, r.body).toBe(200)
  return { body: r.body, ms: performance.now() - started }
}

const markets = ['Canada', 'Denmark', 'Norway', 'Spain', 'Sweden']
const events = ['Black Friday', 'Clearance', 'Spring Sale', 'Summer Trail', 'Welcome Back']

beforeAll(async () => {
  await foundation(client)
  await transaction(client, async () => {
    const [{ seq }] = (
      await client.query<{ seq: string }>("select edition_open('bootstrap',null) as seq")
    ).rows as [{ seq: string }]
    // Market, event, year and a number: "Norway Black Friday 2025 00042".
    await client.query(
      `with dimension as (
         insert into vocab_terms(key,kind) values ('dim:campaign','dimension') returning key),
       named as (
         select 'val:campaign/c' || lpad(i::text, 6, '0') as key,
                ($2::text[])[1 + i % 5] || ' ' || ($3::text[])[1 + (i / 5) % 5] || ' '
                  || (2023 + (i / 25) % 4) || ' ' || lpad(i::text, 5, '0') as name
           from generate_series(0, $1 - 1) i),
       terms as (
         insert into vocab_terms(key,kind) select key,'dimension_value' from named returning key),
       versions as (
         insert into vocab_term_versions (term_key,version_no,name,parent_key,content_digest)
         select key,1,name,'dim:campaign',sha256(convert_to(key,'UTF8')) from named
         union all
         select 'dim:campaign',1,'Campaign',null,sha256(convert_to('dim:campaign','UTF8'))
         returning id,term_key)
       insert into vocab_term_service(term_key,version_id,editions)
       select term_key,id,int8range($4,null,'[)') from versions`,
      [VALUES, markets, events, seq],
    )
    await client.query('select edition_seal($1)', [seq])
    await client.query('select edition_publish($1)', [seq])
  })
  // As autovacuum does on a real install after so many rows.
  await client.query('analyze vocab_terms, vocab_term_versions, vocab_term_service')
  const response = await app.inject({
    method: 'POST',
    url: '/api/v1/auth/sign-in',
    headers: { origin: 'http://localhost', 'x-footnote-csrf': 'dev-sign-in' },
    payload: { email: 'author@example.test' },
  })
  expect(response.statusCode, response.body).toBe(200)
  headers = {
    origin: 'http://localhost',
    cookie: response.cookies.map((c) => `${c.name}=${c.value}`).join('; '),
    'x-footnote-csrf': response.json<{ csrfToken: string }>().csrfToken,
  }
  expect(Object.keys(people).length).toBeGreaterThan(0)
}, 600_000)

it('sends the count of 100,000 values in the vocabulary and the catalogue, never the values', async () => {
  const vocabulary = await get('/vocabulary')
  const campaign = JSON.parse(vocabulary.body) as Vocabulary
  expect(campaign.dimensions).toEqual([
    { id: 'campaign', name: 'Campaign', count: VALUES, values: [] },
  ])
  expect(vocabulary.body.length).toBeLessThan(5_000)
  expect(vocabulary.ms).toBeLessThan(BUDGET_MS)
  const catalogue = await get('/catalogue')
  const term = (JSON.parse(catalogue.body) as Catalogue).terms.find((t) => t.key === 'dim:campaign')
  // The catalogue lists only dimensions with a definition: this one has none, so it is counted
  // only where the vocabulary sends it.
  expect(term?.values ?? []).toEqual([])
  expect(catalogue.body.length).toBeLessThan(50_000)
  expect(catalogue.ms).toBeLessThan(BUDGET_MS)
}, 60_000)

it('pages 100,000 values by words, A to Z and from far in, 50 at a time', async () => {
  const page = async (query: string) => {
    const read = await get(`/vocabulary/values/page?dimension=dim:campaign&${query}`)
    expect(read.ms).toBeLessThan(BUDGET_MS)
    return JSON.parse(read.body) as ValuePage
  }
  const found = await page('q=norway black 2025')
  expect(found).toMatchObject({ count: 1_000, total: VALUES, nextCursor: '50' })
  expect(found.values).toHaveLength(50)
  expect(found.values.every((v) => v.name.startsWith('Norway Black Friday 2025'))).toBe(true)
  const rest = await page('list=rest')
  expect(rest).toMatchObject({ count: VALUES, nextCursor: '50' })
  expect(rest.values[0]!.name).toBe('Canada Black Friday 2023 00000')
  const far = await page('list=rest&cursor=99950')
  expect(far.values).toHaveLength(50)
  expect(far.nextCursor).toBeNull()
  expect(await page('q=norwy')).toMatchObject({
    count: 0,
    didYouMean: { q: 'Norway', count: 20_000 },
  })
}, 120_000)

it('checks a pasted list of 500 against 100,000 values in one read', async () => {
  const values = Array.from({ length: 500 }, (_, i) => ({
    // Every other line is a campaign there already: number 52, 152, 252 and on are Norway's.
    name:
      i % 2
        ? `New campaign ${i}`
        : `Norway Black Friday 2025 ${String(52 + 50 * i).padStart(5, '0')}`,
  }))
  const started = performance.now()
  const r = await app.inject({
    method: 'POST',
    url: '/api/v1/vocabulary/values/held',
    headers: { ...headers, 'idempotency-key': randomUUID() },
    payload: { dimension: 'dim:campaign', values },
  })
  expect(r.statusCode, r.body).toBe(200)
  expect(performance.now() - started).toBeLessThan(BUDGET_MS)
  const held = r.json<HeldValues>().values
  expect(held).toHaveLength(250)
  expect(held.every((h) => h.name.startsWith('Norway Black Friday 2025'))).toBe(true)
}, 60_000)
