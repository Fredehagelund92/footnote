import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { stringify } from 'yaml'
import type { ItemImportReport, LibraryIndex } from '../../src/contract/index.ts'
import type { ReviewSheet } from '../../src/contract/review-path.ts'
import type { ProposalRecord } from '../../src/contract/proposals.ts'
import type { Draft } from '../../src/domain/draft.ts'
import { buildApp } from '../../src/server/app.ts'
import { systemClock } from '../../src/server/clock.ts'
import { createLogger } from '../../src/server/observability/logger.ts'
import { idleJobs } from '../server/idle-jobs.ts'
import { foundation, people } from './fixtures.ts'
import { createEditionSource } from '../../src/server/modules/editions/index.ts'
import { createToolService } from '../../src/server/mcp/service.ts'
import { apiDatabase, servingPool, testDatabase, transaction } from './support.ts'

/*
  A driver (FR-150): what moves a metric, as its owner's dated claim. It comes in through an item
  file like any item, its title is the sentence its fields make, it starts as Always and always has
  a check date, it clashes with a published driver about the same two metrics where dates and place
  overlap until its owner says how the two relate (FR-225), and no agent is ever given one.
*/

const { client, url } = testDatabase()
const app = buildApp({
  database: apiDatabase(url),
  logger: createLogger({ level: 'silent' }),
  jobs: idleJobs(),
  clock: systemClock('2026-10-08'),
  devPeople: Object.keys(people).map((name) => ({
    name,
    email: `${name}@example.test`,
    roles: [],
  })),
})

type Who = keyof typeof people
const headers: Partial<Record<Who, Record<string, string>>> = {}
async function call<T>(method: 'GET' | 'POST', path: string, who: Who, payload?: object) {
  const response = await app.inject({
    method,
    url: '/api/v1' + path,
    headers: { ...headers[who], 'idempotency-key': randomUUID() },
    ...(payload ? { payload } : {}),
  })
  return { status: response.statusCode, body: response.json<T>() }
}
async function ok<T>(method: 'GET' | 'POST', path: string, who: Who, payload?: object) {
  const response = await call<T>(method, path, who, payload)
  expect(response.status, JSON.stringify(response.body)).toBe(200)
  return response.body
}
const importFile = (items: unknown[], dryRun = true) =>
  ok<ItemImportReport>('POST', '/imports', 'owner', { content: stringify(items), dryRun })

function driver(extra: Draft = {}): Draft {
  return {
    kind: 'driver',
    areaId: 'finance',
    moves: { from: 'metric:sessions', to: 'metric:orders', way: 'same', part: false },
    summary: 'More visits bring more orders within the week.',
    scope: {
      metrics: [],
      dimensions: [],
      dimensionValues: [{ dimension: 'dim:market', value: 'val:market/norway' }],
    },
    evidence: [
      {
        url: 'https://wiki.example/visits',
        quote: 'Orders follow visits by a few days.',
        date: '2026-10-01',
      },
    ],
    ...extra,
  }
}

/** Imports one entry as the owner, and returns its proposal. */
async function suggest(entry: Draft) {
  const report = await importFile([entry], false)
  expect(report.counts.errors, JSON.stringify(report.entries)).toBe(0)
  return ok<ProposalRecord>('GET', `/proposals/${report.entries[0]!.proposalId}`, 'owner')
}

beforeAll(async () => {
  await transaction(client, async () => {
    await foundation(client)
    await client.query(`insert into vocab_terms(key,kind) values
      ('metric:sessions','metric'),('val:market/spain','dimension_value')`)
    await client.query(`insert into definitions (ref,connector_id,kind,name,change_mark)
      values ('demo:sessions','demo','metric','Sessions','1')`)
    const [{ seq }] = (
      await client.query<{ seq: string }>("select edition_open('bootstrap',null) as seq")
    ).rows as [{ seq: string }]
    for (const [key, name, area, ref] of [
      ['metric:orders', 'Orders', 'finance', 'demo:orders'],
      ['metric:sessions', 'Sessions', 'finance', 'demo:sessions'],
      ['dim:market', 'Market', null, null],
      ['val:market/norway', 'Norway', null, null],
      ['val:market/spain', 'Spain', null, null],
    ]) {
      const term = await client.query<{ id: string }>(
        `with v as (insert into vocab_term_versions (term_key,version_no,name,area_id,content_digest) values($1,1,$2,$3,sha256(convert_to($1,'UTF8'))) returning id), r as (insert into vocab_term_refs (version_id,definition_ref) select id,$4 from v where $4::text is not null) select id from v`,
        [key, name, area, ref],
      )
      await client.query(
        "insert into vocab_term_service(term_key,version_id,editions) values($1,$2,int8range($3,null,'[)'))",
        [key, term.rows[0]!.id, seq],
      )
    }
    await client.query('select edition_seal($1)', [seq])
    await client.query('select edition_publish($1)', [seq])
  })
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
})
afterAll(() => app.close())

const errors = (report: ItemImportReport) =>
  report.entries.map((e) => e.findings.filter((f) => f.severity === 'error').map((f) => f.code))

describe('a driver in an item file', () => {
  it('is checked like any item, and refused where it does not say which metric moves which', async () => {
    const report = await importFile([
      driver(),
      driver({ moves: { from: 'metric:orders', to: 'metric:orders', way: 'same', part: false } }),
      driver({ moves: { from: 'metric:gone', to: 'metric:orders', way: 'same', part: false } }),
      driver({
        scope: { metrics: ['metric:orders'], dimensions: [], dimensionValues: [] },
      }),
      { ...driver(), moves: undefined },
      { ...driver(), kind: 'note' },
    ])
    expect(errors(report)).toEqual([
      [],
      ['format'],
      ['unknown_metric'],
      ['format'],
      ['format'],
      ['format'],
    ])
  })

  it('takes the sentence its fields make as its title, starts as Always and always has a check date', async () => {
    const p = await suggest(driver({ title: 'Typed by hand', reviewDate: null }))
    expect(p.draft).toMatchObject({
      kind: 'driver',
      title: 'Higher Sessions, higher Orders',
      validity: { start: '1900-01-01', end: null },
      // 90 days after the service's today: a driver's check date cannot be switched off.
      reviewDate: '2027-01-06',
      // Both metrics' definitions, so a change to either flags it (CON-209).
      references: ['demo:orders', 'demo:sessions'],
    })
    const ended = await suggest(
      driver({
        moves: { from: 'metric:sessions', to: 'metric:orders', way: 'opposite', part: true },
        validity: { start: '2026-01-01', end: '2026-06-01' },
        reviewDate: null,
        scope: {
          metrics: [],
          dimensions: [],
          dimensionValues: [{ dimension: 'dim:market', value: 'val:market/spain' }],
        },
      }),
    )
    expect(ended.draft).toMatchObject({
      title: 'Higher Sessions, lower Orders',
      validity: { start: '2026-01-01', end: '2026-06-01' },
      reviewDate: '2027-01-06',
    })
  })

  it('cannot be stored without a check date, nor with half of what it says', async () => {
    await expect(
      transaction(client, () =>
        client.query(
          `insert into item_versions (item_id,version_no,area_id,title,summary,risk,claim,created_via,
             valid_from,valid_until,review_date,content_digest,core_digest,kind,moves_from,moves_to,moves_way,moves_part,proposer_id)
           values ('itm_target0001',99,'finance','x','x','normal','fact_only','form','2026-01-01','2026-02-01',null,
             decode(repeat('00',32),'hex'),decode(repeat('00',32),'hex'),'driver','metric:a','metric:b','same',false,$1)`,
          [people.owner],
        ),
      ),
    ).rejects.toThrow(/item_versions_driver_review_check/)
    await expect(
      transaction(client, () =>
        client.query(
          `insert into item_versions (item_id,version_no,area_id,title,summary,risk,claim,created_via,
             valid_from,review_date,content_digest,core_digest,kind,moves_from,proposer_id)
           values ('itm_target0001',99,'finance','x','x','normal','fact_only','form','2026-01-01','2026-12-01',
             decode(repeat('00',32),'hex'),decode(repeat('00',32),'hex'),'note','metric:a',$1)`,
          [people.owner],
        ),
      ),
    ).rejects.toThrow(/item_versions_moves_check/)
  })
})

describe('a published driver', () => {
  let first = ''

  it('is published like any item, listed in the library and read with what it says', async () => {
    const p = await suggest(driver())
    const sheet = await ok<ReviewSheet>('GET', `/review/${p.id}/sheet`, 'owner')
    expect(sheet.clashes).toEqual([])
    // Its review names its two metrics, which way and how its owner knows (D3).
    expect(sheet.fields.after?.moves).toEqual({
      from: 'Sessions',
      to: 'Orders',
      way: 'same',
      how: 'believed',
    })
    await ok('POST', `/review/${p.id}/publish`, 'owner', { id: p.id, revision: p.revision })
    first = p.itemId!
    const library = await ok<LibraryIndex>('GET', '/library', 'owner')
    // The index says what it moves, which a metric's page draws its tree from; no other item has it.
    expect(library.items.find((i) => i.id === first)).toMatchObject({
      kind: 'driver',
      status: 'accepted',
      title: 'Higher Sessions, higher Orders',
      moves: { from: 'metric:sessions', to: 'metric:orders', way: 'same', part: false },
      chips: ['Norway'],
    })
    expect(library.items.filter((i) => i.moves).map((i) => i.id)).toEqual([first])
    const page = await ok<{ item: { moves: unknown } }>('GET', `/items/${first}/page`, 'author')
    expect(page.item.moves).toEqual({
      from: 'metric:sessions',
      to: 'metric:orders',
      way: 'same',
      part: false,
    })
  })

  it('is checked again with the others picked on Drivers, once opened (FR-139)', async () => {
    const check = () =>
      ok<{ done: string[] }>('POST', '/items/bulk', 'owner', {
        action: 'check',
        rows: [first],
      })
    expect((await check()).done).toEqual([])
    await ok('POST', `/items/${first}/read`, 'owner', {})
    expect((await check()).done).toEqual([first])
  })

  it('is never what agents get', async () => {
    // Each read's items, by id, in the live edition.
    const ids = async (read: string, column = 'item_id') =>
      (
        await client.query<{ id: string }>(
          `select ${column} as id from ${read}((select seq from live_edition))`,
        )
      ).rows.map((r) => r.id)
    expect(await ids('serving_items')).not.toContain(first)
    expect(await ids('serving_links', 'from_item')).not.toContain(first)
    expect(await ids('serving_reviews')).not.toContain(first)
    expect(await ids('serving_drivers')).toEqual([first])
  })

  it('is told to agents beside their context: counted always, given on related_metrics: true', async () => {
    const pool = servingPool(url)
    try {
      const source = createEditionSource(pool)
      const bundle = await source.bundle()
      expect(bundle.items.map((i) => i.id)).not.toContain(first)
      expect(bundle.drivers).toMatchObject([
        {
          id: first,
          kind: 'driver',
          title: 'Higher Sessions, higher Orders',
          moves: { from: 'metric:sessions', to: 'metric:orders', way: 'same', part: false },
          validity: { start: '1900-01-01', end: null },
          scope: {
            metrics: [],
            dimensionValues: [{ dimension: 'dim:market', value: 'val:market/norway' }],
          },
          evidence: [{ url: 'https://wiki.example/visits' }],
          review: { acceptedAs: 'owner', withoutReview: false },
        },
      ])
      const execute = createToolService(
        source,
        { write: () => Promise.resolve(), reportGap: () => Promise.resolve(null) } as never,
        () => new Date('2026-10-08T12:00:00Z'),
      )
      const ask = (input: Record<string, unknown>) =>
        execute(
          'get_context',
          { question: 'Orders in Norway in October 2026', ...input },
          { client: 'test', scopes: ['read'], caller: 'agent', canSelectEdition: false },
          100000,
          () => {},
        )
      // Without related_metrics the reply says how many drivers there are, and gives none.
      const counted = (await ask({})).structuredContent
      expect(counted).not.toHaveProperty('drivers')
      expect(counted.drivers_available).toMatchObject({ count: 1 })
      expect(
        (await ask({ related_metrics: false })).structuredContent.drivers_available,
      ).toMatchObject({ count: 1 })
      // With it, the drivers and no count line.
      const given = (await ask({ related_metrics: true })).structuredContent
      expect(given).not.toHaveProperty('drivers_available')
      expect(given).toMatchObject({
        drivers: { moved_by: [{ id: first, metric: 'Sessions', how: 'believed' }], moves: [] },
      })
    } finally {
      await pool.end()
    }
  })

  it('holds another driver about the same two metrics until its owner says how they relate', async () => {
    // The other way round, with dates that overlap and a place that takes in Norway.
    const p = await suggest(
      driver({
        moves: { from: 'metric:orders', to: 'metric:sessions', way: 'opposite', part: false },
        validity: { start: '2026-01-01', end: null },
        scope: { metrics: [], dimensions: [], dimensionValues: [] },
      }),
    )
    const sheet = await ok<ReviewSheet>('GET', `/review/${p.id}/sheet`, 'owner')
    expect(sheet.clashes).toEqual([
      {
        itemId: first,
        title: 'Higher Sessions, higher Orders',
        summary: 'More visits bring more orders within the week.',
        relation: null,
      },
    ])
    const held = await call<{ message: string }>('POST', `/review/${p.id}/publish`, 'owner', {
      id: p.id,
      revision: p.revision,
    })
    expect(held.status).toBe(422)
    expect(held.body.message).toContain('Higher Sessions, higher Orders')
    // Its Ready line speaks of drivers, and of both holding unless the owner says otherwise.
    expect(sheet.readiness.text).toBe(
      'A published driver says something about the same two metrics, where and when this one holds. Unless you choose, both hold.',
    )
    expect(sheet.fields.after?.moves).toEqual({
      from: 'Orders',
      to: 'Sessions',
      way: 'opposite',
      how: 'believed',
    })
    await ok('POST', `/review/${p.id}/publish`, 'owner', {
      id: p.id,
      revision: p.revision,
      relations: [{ itemId: first, relation: 'disagrees' }],
    })
  })

  it('leaves a driver about other metrics, another place or other dates alone', async () => {
    // Spain, where the first holds not, and in 2025, before the one for every market starts.
    const elsewhere = await suggest(
      driver({
        validity: { start: '2025-01-01', end: '2026-01-01' },
        scope: {
          metrics: [],
          dimensions: [],
          dimensionValues: [{ dimension: 'dim:market', value: 'val:market/spain' }],
        },
      }),
    )
    expect(
      (await ok<ReviewSheet>('GET', `/review/${elsewhere.id}/sheet`, 'owner')).clashes,
    ).toEqual([])
    // An ordinary item about Orders in Norway is no clash with a driver, nor a driver with it.
    const note = await suggest({
      kind: 'note',
      areaId: 'finance',
      summary: 'Orders in Norway are counted when paid.',
      scope: {
        metrics: ['metric:orders'],
        dimensions: [],
        dimensionValues: [{ dimension: 'dim:market', value: 'val:market/norway' }],
      },
      validity: { start: '2026-01-01', end: null },
      evidence: driver().evidence!,
    })
    expect((await ok<ReviewSheet>('GET', `/review/${note.id}/sheet`, 'owner')).clashes).toEqual([])
  })

  it('stays a driver: it becomes no other kind, and no other item replaces it or disagrees with it', async () => {
    const { moves: _moves, ...rest } = driver()
    const report = await importFile([
      { ...rest, id: first, kind: 'note' },
      {
        kind: 'note',
        areaId: 'finance',
        summary: 'Orders are counted when paid.',
        scope: { metrics: ['metric:orders'], dimensions: [], dimensionValues: [] },
        validity: { start: '2026-01-01', end: null },
        evidence: driver().evidence!,
        replaces: [first],
      },
    ])
    expect(errors(report)[0]).toContain('driver_kind')
    expect(errors(report)[1]).toEqual(['item_reference'])
  })
})

describe('a driver with no source', () => {
  it("is taken and published as its owner's claim: its summary says why (FR-150)", async () => {
    // Spain in 2025, where and when no published driver about the same two metrics holds.
    const entry = driver({
      evidence: [],
      validity: { start: '2025-01-01', end: '2026-01-01' },
      scope: {
        metrics: [],
        dimensions: [],
        dimensionValues: [{ dimension: 'dim:market', value: 'val:market/spain' }],
      },
    })
    expect(errors(await importFile([entry]))).toEqual([[]])
    const p = await suggest(entry)
    await ok('POST', `/review/${p.id}/publish`, 'owner', { id: p.id, revision: p.revision })
    const library = await ok<LibraryIndex>('GET', '/library', 'owner')
    expect(library.items.find((i) => i.id === p.itemId)).toMatchObject({
      kind: 'driver',
      status: 'accepted',
    })
    // Any other kind still needs one.
    const note = await importFile([
      {
        kind: 'note',
        areaId: 'finance',
        summary: 'Orders are counted when paid.',
        scope: { metrics: ['metric:orders'], dimensions: [], dimensionValues: [] },
        validity: { start: '2026-01-01', end: null },
        evidence: [],
      },
    ])
    expect(errors(note)).toEqual([['format']])
  })
})
