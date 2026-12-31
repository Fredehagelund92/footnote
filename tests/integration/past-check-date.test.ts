import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { stringify } from 'yaml'
import type { ItemImportReport } from '../../src/contract/admin.ts'
import type { SettledConflict } from '../../src/contract/conflicts.ts'
import type { ItemBulkResult, ItemPage, PublishItemResult } from '../../src/contract/context.ts'
import type { ProposalRecord } from '../../src/contract/proposals.ts'
import type { Draft } from '../../src/domain/draft.ts'
import { buildApp } from '../../src/server/app.ts'
import { systemClock } from '../../src/server/clock.ts'
import { createLogger } from '../../src/server/observability/logger.ts'
import { idleJobs } from '../server/idle-jobs.ts'
import { foundation, people } from './fixtures.ts'
import { apiDatabase, testDatabase, transaction } from './support.ts'

/*
  A check date that has already passed when an owner publishes what they wrote themselves (FR-135):
  the item is published with a new check date, counted from that day, and the answer says so. Every
  way an owner meets it is here once: a suggestion sent through the API, an imported file, the
  editor, a suggestion that waited too long, and a change to an item that is due for a check.
*/

const { client, url } = testDatabase()
const TODAY = '2026-10-08'
/** 90 days after TODAY: the workspace's default. */
const NEXT = '2027-01-06'
let today = TODAY
const app = buildApp({
  database: apiDatabase(url),
  logger: createLogger({ level: 'silent' }),
  jobs: idleJobs(),
  clock: { ...systemClock(TODAY), today: () => today },
  devPeople: Object.keys(people).map((name) => ({
    name,
    email: `${name}@example.test`,
    roles: [],
  })),
})

type Who = keyof typeof people
const headers: Record<string, Record<string, string>> = {}
const call = (method: 'GET' | 'POST', path: string, who: Who, payload?: object) =>
  app.inject({
    method,
    url: '/api/v1' + path,
    headers: { ...headers[who], 'idempotency-key': randomUUID() },
    ...(payload ? { payload } : {}),
  })
async function ok<T>(method: 'GET' | 'POST', path: string, who: Who, payload?: object) {
  const response = await call(method, path, who, payload)
  expect(response.statusCode, response.body).toBe(200)
  return response.json<T>()
}

/** A market of its own for each item, so no item clashes with another. */
const markets = Array.from({ length: 40 }, (_, i) => `m${String(i).padStart(2, '0')}`)
let nextMarket = 0

beforeAll(async () => {
  await foundation(client)
  await transaction(client, async () => {
    await client.query(
      `insert into vocab_terms(key,kind) select 'val:market/'||m,'dimension_value'
         from unnest($1::text[]) m`,
      [markets],
    )
    await client.query(
      "insert into area_assignments (area_id,person_id,role) values ('marketing',$1,'owner')",
      [people.owner],
    )
    const [{ seq }] = (
      await client.query<{ seq: string }>("select edition_open('bootstrap',null) as seq")
    ).rows as [{ seq: string }]
    for (const [key, name, area] of [
      ['metric:orders', 'Orders', 'finance'],
      ['dim:market', 'Market', null],
      ...markets.map((m) => [`val:market/${m}`, `Market ${m}`, null]),
    ]) {
      const term = await client.query<{ id: string }>(
        `insert into vocab_term_versions (term_key,version_no,name,area_id,content_digest)
         values($1,1,$2,$3,sha256(convert_to($1,'UTF8'))) returning id`,
        [key, name, area],
      )
      await client.query(
        "insert into vocab_term_service(term_key,version_id,editions) values($1,$2,int8range($3,null,'[)'))",
        [key, term.rows[0]!.id, seq],
      )
    }
    await client.query('select edition_seal($1)', [seq])
    await client.query('select edition_publish($1)', [seq])
  })
  for (const name of Object.keys(people)) {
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

/** An older note, whose check date passed in March. */
function older(extra: Draft = {}): Draft {
  const market = markets[nextMarket++]!
  return {
    areaId: 'finance',
    kind: 'note',
    title: `Orders leave out test accounts in ${market}`,
    summary: 'Orders leave out the accounts our teams use to test the webshop.',
    scope: {
      metrics: ['metric:orders'],
      dimensions: [],
      dimensionValues: [{ dimension: 'dim:market', value: `val:market/${market}` }],
    },
    validity: { start: '2026-01-01', end: null },
    reviewDate: '2026-03-31',
    evidence: [
      {
        url: 'https://wiki.example/orders',
        quote: 'Test accounts are left out',
        date: '2026-01-01',
      },
    ],
    ...extra,
  }
}
async function submitted(who: Who, extra: Draft = {}) {
  const p = await ok<ProposalRecord>('POST', '/proposals', who, { draft: older(extra) })
  return ok<ProposalRecord>('POST', `/proposals/${p.id}/submit`, who, { revision: p.revision })
}
const publish = (p: { id: string; revision: number }, who: Who) =>
  ok<{ proposal: { state: string }; checkDate: string | null }>(
    'POST',
    `/review/${p.id}/publish`,
    who,
    { revision: p.revision },
  )
const page = async (item: string) =>
  (await ok<ItemPage>('GET', `/items/${item}/page`, 'author')).item
/** An item published while its check date was ahead, which has passed since. */
async function overdue(who: Who, extra: Draft = {}) {
  today = '2026-02-01'
  try {
    const r = await ok<PublishItemResult>('POST', '/items/publish', who, { draft: older(extra) })
    if (!r.published) throw new Error('not published')
    return r.itemId
  } finally {
    today = TODAY
  }
}

describe('publishing what you wrote yourself, with a check date that has passed', () => {
  it.each(['owner', 'admin'] as const)(
    'publishes a suggestion sent through the API, by its %s',
    async (who) => {
      const p = await submitted(who)
      expect(p.draft.reviewDate).toBe('2026-03-31')
      const done = await publish(p, who)
      expect(done).toMatchObject({ proposal: { state: 'accepted' }, checkDate: NEXT })
      expect(await page(p.itemId!)).toMatchObject({ reviewDate: NEXT, title: p.draft.title })
    },
  )

  it('publishes the notes of an imported file, sent for review', async () => {
    const { areaId: _area, ...note } = older()
    const report = await ok<ItemImportReport>('POST', '/imports', 'owner', {
      content: stringify([{ ...note, areaId: 'finance' }]),
      dryRun: false,
    })
    expect(report).toMatchObject({ applied: true, counts: { create: 1, errors: 0 } })
    const [entry] = report.entries
    const { proposal } = await ok<{ proposal: { id: string; revision: number } }>(
      'GET',
      `/review/${entry!.proposalId}/sheet`,
      'owner',
    )
    await publish(proposal, 'owner')
    expect(await page(entry!.itemId!)).toMatchObject({ reviewDate: NEXT })
  })

  it('publishes the drafts of an imported file together, from the list', async () => {
    const report = await ok<ItemImportReport>('POST', '/imports', 'owner', {
      content: stringify([older(), older({ reviewDate: '2027-03-30' })]),
      dryRun: false,
      submit: false,
    })
    const rows = report.entries.map((e) => e.proposalId!)
    const done = await ok<ItemBulkResult>('POST', '/items/bulk', 'owner', {
      action: 'publish',
      rows,
    })
    // Only the one whose date had passed is said to have a new one.
    expect(done).toMatchObject({
      done: rows,
      failed: [],
      skipped: [],
      checkDates: [{ id: rows[0], checkDate: NEXT }],
    })
  })

  it('publishes from the editor in one step', async () => {
    const r = await ok<PublishItemResult>('POST', '/items/publish', 'owner', { draft: older() })
    if (!r.published) throw new Error('not published')
    expect(r.checkDate).toBe(NEXT)
    expect(await page(r.itemId)).toMatchObject({ reviewDate: NEXT })
  })

  it('publishes a suggestion of your own that waited past its check date', async () => {
    today = '2026-02-01'
    let p: ProposalRecord
    try {
      p = await submitted('owner')
    } finally {
      today = TODAY
    }
    await publish(p, 'owner')
    expect(await page(p.itemId!)).toMatchObject({ reviewDate: NEXT })
  })

  it('publishes your change to an item that is due for a check', async () => {
    const itemId = await overdue('owner')
    const r = await ok<PublishItemResult>('POST', '/items/publish', 'owner', {
      draft: { summary: 'Orders leave out every account our teams test with.' },
      itemId,
    })
    expect(r).toMatchObject({ published: true, checkDate: NEXT })
    expect(await page(itemId)).toMatchObject({
      reviewDate: NEXT,
      summary: 'Orders leave out every account our teams test with.',
    })
  })

  it.each([
    ['kind', { kind: 'guide' }],
    ['domain', { areaId: 'marketing' }],
  ])('changes the %s of an item that is due for a check', async (action, change) => {
    const item = await overdue('owner')
    const done = await ok<ItemBulkResult>('POST', '/items/bulk', 'owner', {
      action,
      rows: [item],
      ...change,
    })
    expect(done).toMatchObject({
      done: [item],
      failed: [],
      checkDates: [{ id: item, checkDate: NEXT }],
    })
  })

  it('publishes the ones you have read together, and says which got a new date', async () => {
    const p = await submitted('owner')
    const ahead = await submitted('owner', { reviewDate: '2026-12-01' })
    for (const x of [p, ahead])
      await ok('POST', `/review/${x.id}/read`, 'owner', { itemVersionId: x.itemVersionId })
    const done = await ok<{ published: unknown[]; skipped: unknown[] }>(
      'POST',
      '/review/publish-read',
      'owner',
      { ids: [p.id, ahead.id] },
    )
    expect(done).toMatchObject({
      published: [
        { id: p.id, checkDate: NEXT },
        { id: ahead.id, checkDate: null },
      ],
      skipped: [],
    })
  })

  it('settles a conflict by publishing the item that is due for a check without its flag', async () => {
    const { scope } = older()
    const first = await overdue('owner', { scope })
    const second = await overdue('owner', {
      title: 'Orders count test accounts',
      summary: 'Orders include every account, also the ones our teams test with.',
      scope,
      conflicts: [first],
    })
    const done = await ok<SettledConflict>('POST', '/conflicts/settle', 'owner', {
      holderId: second,
      otherId: first,
      outcome: 'not_conflict',
      reason: 'They apply to different weeks.',
      versions: { holder: 1, other: 1 },
    })
    // Only the item that held the flag was published again.
    expect(done.checkDates).toEqual([{ id: second, checkDate: NEXT }])
    expect(await page(second)).toMatchObject({ reviewDate: NEXT })
    expect(await page(first)).toMatchObject({ reviewDate: '2026-03-31' })
  })

  it('leaves a check date that is still ahead, today included, as it was written', async () => {
    const p = await submitted('owner', { reviewDate: TODAY })
    expect((await publish(p, 'owner')).checkDate).toBeNull()
    expect(await page(p.itemId!)).toMatchObject({ reviewDate: TODAY })
  })

  it('keeps the old and the new check date with the decision, in its timeline and the history log', async () => {
    const p = await submitted('owner')
    await publish(p, 'owner')
    const moved = { before: '2026-03-31', after: NEXT }
    const { rows } = await client.query<{ data: object }>(
      `select data -> 'checkDate' as data from proposal_events where proposal_id = $1 and kind = 'decided'
       union all
       select details -> 'checkDate' from audit_log
        where subject_id = $1::text and action = 'decision.accept'`,
      [p.id],
    )
    expect(rows).toEqual([{ data: moved }, { data: moved }])
  })
})
