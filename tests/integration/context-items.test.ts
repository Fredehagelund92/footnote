import { randomUUID } from 'node:crypto'
import pg from 'pg'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type {
  DeletedDraft,
  DraftFromText,
  ItemBulkResult,
  ItemChange,
  ItemPage,
  PublishItemResult,
  RelatedContext,
} from '../../src/contract/context.ts'
import type { LibraryIndex } from '../../src/contract/index.ts'
import type { Feed } from '../../src/contract/inbox.ts'
import type { ProposalRecord } from '../../src/contract/proposals.ts'
import type { Draft } from '../../src/domain/draft.ts'
import { anyDate } from '../../src/domain/validity.ts'
import { buildApp } from '../../src/server/app.ts'
import { identifier, localRoles } from '../../src/server/db/roles.ts'
import { systemClock } from '../../src/server/clock.ts'
import { coverAnswered } from '../../src/server/modules/gaps/answered.ts'
import { gapDetectionJob } from '../../src/server/modules/gaps/index.ts'
import { createLogger } from '../../src/server/observability/logger.ts'
import { idleJobs } from '../server/idle-jobs.ts'
import { foundation, people } from './fixtures.ts'
import { apiDatabase, besideEditionLock, testDatabase, transaction } from './support.ts'

/*
  Context over authenticated HTTP (golden plan P7): changes to many items at once with their skips
  and Undo (FR-139), a context item's page and history, restoring a version as a draft (FR-140),
  related context, publishing in one step as an owner (FR-137), a draft from pasted text, the
  deleted drafts, and the row security of what they keep. `owner` owns Finance, `stranger` owns
  Marketing, `admin` is an administrator and `author` a member. Support has no owner.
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

type Headers = { cookie: string; origin: string; 'x-footnote-csrf': string }
const headers: Record<string, Headers> = {}
type Who = keyof typeof people
const call = (method: 'GET' | 'POST', path: string, who: Who, payload?: object) =>
  app.inject({
    method,
    url: '/api/v1' + path,
    headers: { ...headers[who], 'idempotency-key': randomUUID() },
    ...(payload ? { payload } : {}),
  })
const ok = async <T>(response: Promise<{ statusCode: number; body: string; json: <U>() => U }>) => {
  const r = await response
  expect(r.statusCode, r.body).toBe(200)
  return r.json<T>()
}

/** A market of its own for each item, so no item clashes with another. */
const markets = Array.from({ length: 160 }, (_, i) => `m${String(i).padStart(2, '0')}`)
let nextMarket = 0

beforeAll(async () => {
  await foundation(client)
  await transaction(client, async () => {
    await client.query("insert into areas (id,name) values ('support','Support')")
    await client.query(
      "insert into area_assignments (area_id,person_id,role) values ('marketing',$1,'owner')",
      [people.stranger],
    )
    await client.query(
      `insert into vocab_terms(key,kind) select 'val:market/'||m,'dimension_value'
         from unnest($1::text[]) m`,
      [markets],
    )
    const [{ seq }] = (
      await client.query<{ seq: string }>("select edition_open('bootstrap',null) as seq")
    ).rows as [{ seq: string }]
    for (const [key, name, area] of [
      ['metric:orders', 'Orders', 'finance'],
      ['dim:market', 'Market', null],
      ['val:market/norway', 'Norway', null],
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
afterAll(async () => {
  await app.close()
})

function draft(extra: Draft = {}): Draft {
  const market = markets[nextMarket++]!
  return {
    areaId: 'finance',
    kind: 'note',
    title: `Units sold excludes test accounts in ${market}`,
    summary: 'Orders leave out the 312 accounts our teams use to test the webshop.',
    scope: {
      metrics: ['metric:orders'],
      dimensions: [],
      dimensionValues: [{ dimension: 'dim:market', value: `val:market/${market}` }],
    },
    validity: { start: '2026-01-01', end: null },
    evidence: [
      {
        url: 'https://wiki.example/units-sold',
        quote: 'Test accounts are left out',
        date: '2026-10-01',
      },
    ],
    ...extra,
  }
}

/** A context item published in one step by an owner (or an admin, for another domain). */
async function live(extra: Draft = {}, who: Who = 'owner') {
  const r = await ok<PublishItemResult>(
    call('POST', '/items/publish', who, { draft: draft(extra) }),
  )
  if (!r.published) throw new Error('not published')
  return r.itemId
}
/** A draft of the author's, never sent. */
async function aDraft(extra: Draft = {}, who: Who = 'author') {
  return (await ok<ProposalRecord>(call('POST', '/proposals', who, { draft: draft(extra) }))).id
}
const served = async (itemId: string) =>
  (
    await client.query<{ n: number | null; area: string; kind: string }>(
      `select version_no as n, area_id as area, kind::text as kind
         from serving_items((select seq from live_edition)) where item_id=$1`,
      [itemId],
    )
  ).rows[0] ?? null
const bulk = (who: Who, input: object) =>
  ok<ItemBulkResult>(call('POST', '/items/bulk', who, input))
const undo = (who: Who, token: string) => call('POST', '/decisions/undo', who, { token })
const indexRow = async (who: Who, id: string) =>
  (await ok<LibraryIndex>(call('GET', '/library', who))).items.find((i) => i.id === id)

describe('two owners editing one live item', () => {
  const base = 'Orders leave out the 312 accounts our teams use to test the webshop.'
  const summary = async (item: string) =>
    (await ok<ItemPage>(call('GET', `/items/${item}/page`, 'owner'))).item.summary

  it("refuses a Save from an older view, so the first owner's published sentence stays", async () => {
    const item = await live({ summary: base })
    // Both open the editor on version 1; the owner saves first.
    const first = await ok<PublishItemResult>(
      call('POST', '/items/publish', 'owner', {
        itemId: item,
        version: 1,
        draft: { summary: `${base} Stores were not covered.` },
      }),
    )
    expect(first).toMatchObject({ published: true })
    const second = await call('POST', '/items/publish', 'admin', {
      itemId: item,
      version: 1,
      draft: { summary: `${base} It ended on 30 June.` },
    })
    expect(second.statusCode).toBe(409)
    expect(second.json<{ message: string; data: unknown }>()).toMatchObject({
      message:
        'owner published a change to this context item after you opened it, so nothing was saved. Reload it to see their words; yours stay here.',
      data: { stale: { version: 2 } },
    })
    expect(await summary(item)).toBe(`${base} Stores were not covered.`)
    expect((await served(item))?.n).toBe(2)
    // Read again, from the version agents get now, the same words keep both.
    const both = await ok<PublishItemResult>(
      call('POST', '/items/publish', 'admin', {
        itemId: item,
        version: 2,
        draft: { summary: `${base} Stores were not covered. It ended on 30 June.` },
      }),
    )
    expect(both).toMatchObject({ published: true })
    expect(await summary(item)).toBe(`${base} Stores were not covered. It ended on 30 June.`)
  })

  it('refuses a suggestion from an older view too, and sends nothing to the owners', async () => {
    const item = await live({ summary: base })
    await ok(
      call('POST', '/items/publish', 'owner', {
        itemId: item,
        version: 1,
        draft: { summary: `${base} Stores were not covered.` },
      }),
    )
    const suggested = await call('POST', '/items/publish', 'author', {
      itemId: item,
      version: 1,
      draft: { summary: `${base} It ended on 30 June.` },
    })
    expect(suggested.statusCode).toBe(409)
    const open = await client.query(
      "select 1 from proposals where item_id = $1 and proposer_id = $2 and state = 'submitted'",
      [item, people.author],
    )
    expect(open.rowCount).toBe(0)
  })

  it('lets a Save through after a check, which changes no words', async () => {
    const item = await live({ summary: base })
    expect((await call('POST', `/items/${item}/read`, 'owner')).statusCode).toBe(200)
    expect((await bulk('owner', { action: 'check', rows: [item] })).done).toEqual([item])
    expect((await served(item))?.n).toBe(2)
    const saved = await ok<PublishItemResult>(
      call('POST', '/items/publish', 'admin', {
        itemId: item,
        version: 1,
        draft: { summary: `${base} It ended on 30 June.` },
      }),
    )
    expect(saved).toMatchObject({ published: true })
  })

  it('starts a change from the version agents get now when none is named', async () => {
    const item = await live({ summary: base })
    const r = await ok<PublishItemResult>(
      call('POST', '/items/publish', 'owner', {
        itemId: item,
        draft: { summary: `${base} Stores were not covered.` },
      }),
    )
    expect(r).toMatchObject({ published: true })
    expect(await summary(item)).toBe(`${base} Stores were not covered.`)
  })

  it('refuses a version of the item that does not exist, and saves nothing', async () => {
    const item = await live({ summary: base })
    const count = () => client.query('select 1 from proposals where item_id = $1', [item])
    const proposalsBefore = (await count()).rowCount
    const r = await call('POST', '/items/publish', 'owner', {
      itemId: item,
      version: 999,
      draft: { summary: `${base} Stores were not covered.` },
    })
    expect(r.statusCode).toBe(409)
    expect(await summary(item)).toBe(base)
    expect((await served(item))?.n).toBe(1)
    expect((await count()).rowCount).toBe(proposalsBefore)
  })

  it("refuses a draft opened before another owner's publish when its writer sends it", async () => {
    const mineDraft = draft({ summary: `${base} It ended on 30 June.` })
    const item = await live({ summary: base })
    const mine = await ok<ProposalRecord>(
      call('POST', '/proposals', 'admin', {
        itemId: item,
        draft: mineDraft,
      }),
    )
    await ok(
      call('POST', '/items/publish', 'owner', {
        itemId: item,
        version: 1,
        draft: { summary: `${base} Stores were not covered.` },
      }),
    )
    const sent = await call('POST', '/items/publish', 'admin', {
      draft: mineDraft,
      draftId: mine.id,
    })
    expect(sent.statusCode).toBe(409)
    expect(sent.json<{ data: unknown }>()).toMatchObject({ data: { stale: { version: 2 } } })
    expect(await summary(item)).toBe(`${base} Stores were not covered.`)
  })

  it('refuses a plain submit of a draft opened before the publish, and keeps the draft', async () => {
    const item = await live({ summary: base })
    const mine = await ok<ProposalRecord>(
      call('POST', '/proposals', 'author', {
        itemId: item,
        draft: { summary: `${base} It ended on 30 June.` },
      }),
    )
    await ok(
      call('POST', '/items/publish', 'owner', {
        itemId: item,
        version: 1,
        draft: { summary: `${base} Stores were not covered.` },
      }),
    )
    const sent = await call('POST', `/proposals/${mine.id}/submit`, 'author', {
      revision: mine.revision,
    })
    expect(sent.statusCode).toBe(409)
    const after = await ok<ProposalRecord>(call('GET', `/proposals/${mine.id}`, 'author'))
    expect(after.state).toBe('draft')
  })
})

describe('publishing in one step (FR-137)', () => {
  it("publishes an owner's draft at once, and Undo takes it back", async () => {
    const r = await ok<PublishItemResult>(
      call('POST', '/items/publish', 'owner', { draft: draft() }),
    )
    expect(r).toMatchObject({ published: true })
    if (!r.published) return
    expect((await served(r.itemId))?.n).toBe(1)
    expect((await undo('owner', r.undo.token)).statusCode).toBe(200)
    expect(await served(r.itemId)).toBeNull()
  })

  it('publishes a source with no link: one line that says who or what says so (FR-116)', async () => {
    const said = 'Pricing committee, 20 August 2026'
    const item = await live({ evidence: [{ url: null, quote: said, date: '2026-11-28' }] })
    expect((await served(item))?.n).toBe(1)
    const page = await ok<ItemPage>(call('GET', `/items/${item}/page`, 'owner'))
    expect(page.item.evidence).toEqual([{ url: null, quote: said, date: '2026-11-28' }])
    // A link is still an http or https address, and the line is never empty.
    for (const evidence of [
      [{ url: 'slack://pricing', quote: said, date: '2026-11-28' }],
      [{ url: null, quote: '', date: '2026-11-28' }],
    ]) {
      const refused = await call('POST', '/items/publish', 'owner', { draft: draft({ evidence }) })
      expect([400, 422], JSON.stringify(evidence)).toContain(refused.statusCode)
    }
  })

  it("sends anyone else's to the domain's owners, and changes nothing agents get", async () => {
    const r = await ok<PublishItemResult>(
      call('POST', '/items/publish', 'author', { draft: draft() }),
    )
    expect(r).toMatchObject({ published: false, ownerIds: [people.owner] })
    if (r.published) return
    const p = await ok<ProposalRecord>(call('GET', `/proposals/${r.proposalId}`, 'author'))
    expect(p.state).toBe('submitted')
  })

  it("never moves an item out of a domain the person doesn't own in one step", async () => {
    const item = await live()
    const r = await ok<PublishItemResult>(
      call('POST', '/items/publish', 'stranger', {
        itemId: item,
        version: (await served(item))!.n!,
        draft: { areaId: 'marketing', ownerId: people.stranger },
      }),
    )
    expect(r).toMatchObject({ published: false })
    expect(await served(item)).toMatchObject({ n: 1, area: 'finance' })
  })

  it("finishes the person's own draft and sends it as itself", async () => {
    const mine = await aDraft({}, 'owner')
    const r = await ok<PublishItemResult>(
      call('POST', '/items/publish', 'owner', { draft: draft(), draftId: mine }),
    )
    expect(r).toMatchObject({ published: true, proposalId: mine })
    expect(
      (
        await call('POST', '/items/publish', 'owner', {
          draft: draft(),
          draftId: '01a17d1c-0000-7000-8000-00000000dead',
        })
      ).statusCode,
    ).toBe(404)
  })

  it("never finds someone else's draft: an owner of its domain or an admin can't publish it", async () => {
    const theirs = await aDraft({}, 'author')
    const before = await ok<ProposalRecord>(call('GET', `/proposals/${theirs}`, 'author'))
    for (const who of ['owner', 'admin', 'stranger'] as const) {
      const refused = await call('POST', '/items/publish', who, { draft: draft(), draftId: theirs })
      expect(refused.statusCode, who).toBe(404)
      expect((await call('GET', `/proposals/${theirs}`, who)).statusCode, who).toBe(404)
    }
    const kept = await ok<ProposalRecord>(call('GET', `/proposals/${theirs}`, 'author'))
    expect(kept).toMatchObject({ state: 'draft', revision: before.revision, draft: before.draft })
  })

  it('answers a clash the editor left alone as unrelated, keeps the answers it gave, and leaves out answers for others', async () => {
    const { scope } = draft()
    const there = await live({ scope })
    const elsewhere = await live()
    const other = draft().scope
    const sibling = await live({ scope: other })
    const related = (proposalId: string) =>
      client
        .query<{ item_id: string; relation: string }>(
          'select item_id, relation::text from proposal_relations where proposal_id = $1',
          [proposalId],
        )
        .then((r) => r.rows)
    // The editor's panel reads an overlap left alone as unrelated: the service does too, so a
    // clash its panel never listed does not refuse the publish.
    const alone = await ok<PublishItemResult>(
      call('POST', '/items/publish', 'owner', { draft: draft({ scope }) }),
    )
    expect(alone).toMatchObject({ published: true })
    if (!alone.published) return
    expect(await related(alone.proposalId)).toEqual([{ item_id: there, relation: 'unrelated' }])
    const r = await ok<PublishItemResult>(
      call('POST', '/items/publish', 'owner', {
        draft: draft({ scope: other }),
        relations: [
          { itemId: sibling, relation: 'disagrees' },
          { itemId: elsewhere, relation: 'unrelated' },
        ],
      }),
    )
    expect(r).toMatchObject({ published: true })
    if (!r.published) return
    expect(await related(r.proposalId)).toEqual([{ item_id: sibling, relation: 'disagrees' }])
  })

  it('finds the clash of an item that holds from the beginning, as it does for one that starts today', async () => {
    // What the editor sends for "always": the service keeps a start for every item.
    const { scope } = draft()
    const there = await live({ scope })
    const r = await ok<PublishItemResult>(
      call('POST', '/items/publish', 'owner', {
        draft: draft({ scope, validity: { start: anyDate.start, end: null } }),
      }),
    )
    expect(r).toMatchObject({ published: true })
    if (!r.published) return
    const rows = await client.query<{ item_id: string }>(
      'select item_id from proposal_relations where proposal_id = $1',
      [r.proposalId],
    )
    expect(rows.rows.map((x) => x.item_id)).toEqual([there])
  })

  it('refuses a draft the checks refuse, and keeps nothing', async () => {
    const before = await client.query('select count(*)::int as n from proposals')
    const r = await call('POST', '/items/publish', 'owner', {
      draft: draft({ summary: 'Ask jo@example.test before you read these orders.' }),
    })
    expect(r.statusCode).toBe(422)
    expect((await client.query('select count(*)::int as n from proposals')).rows).toEqual(
      before.rows,
    )
  })
})

describe('publishing while a read or a submit holds the edition lock', () => {
  it.each(['whole', 'shared'] as const)(
    'publishes a saved draft from the editor, beside a %s edition lock',
    async (mode) => {
      const mine = await aDraft({}, 'owner')
      const r = await besideEditionLock(url, mode, () =>
        call('POST', '/items/publish', 'owner', { draft: draft(), draftId: mine }),
      )
      expect(r.statusCode, r.body).toBe(200)
      expect(r.json<PublishItemResult>()).toMatchObject({ published: true, proposalId: mine })
    },
  )

  it.each(['whole', 'shared'] as const)(
    'changes the kind of a live item, beside a %s edition lock',
    async (mode) => {
      const item = await live()
      const r = await besideEditionLock(url, mode, () =>
        call('POST', '/items/bulk', 'owner', { action: 'kind', rows: [item], kind: 'guide' }),
      )
      expect(r.statusCode, r.body).toBe(200)
      expect(r.json<ItemBulkResult>()).toMatchObject({ done: [item], failed: [] })
      expect(await served(item)).toMatchObject({ n: 2, kind: 'guide' })
    },
  )

  it.each(['whole', 'shared'] as const)(
    'publishes drafts from the Context list, beside a %s edition lock',
    async (mode) => {
      const mine = await aDraft({}, 'owner')
      const r = await besideEditionLock(url, mode, () =>
        call('POST', '/items/bulk', 'owner', { action: 'publish', rows: [mine] }),
      )
      expect(r.statusCode, r.body).toBe(200)
      expect(r.json<ItemBulkResult>()).toMatchObject({ done: [mine], sent: [], failed: [] })
    },
  )
})

describe('publishing from a Nothing written yet card (#201)', () => {
  /** A gap agents raised about orders in Finance, as the Inbox's Nothing written yet card shows it. */
  async function openGap() {
    const [{ id }] = (
      await client.query<{ id: string }>(
        `with t as (insert into topics (key,area_id,metric_keys,value_keys,month)
                    values ($1,'finance','{metric:orders}','{val:market/norway}','2026-10-01') returning id)
         select cl_gap_touch((select id from t),'missing',2::smallint,now(),null,1) as id`,
        [`test|${randomUUID()}`],
      )
    ).rows as [{ id: string }]
    return id
  }
  const gap = async (id: string) =>
    (
      await client.query<{ status: string; covered: boolean }>(
        `select status::text, resolved_edition_seq = (select seq from live_edition) as covered
           from gaps where id=$1`,
        [id],
      )
    ).rows[0]
  const needs = async (who: Who) =>
    (await ok<Feed>(call('GET', '/inbox/feed?tab=needs', who))).cards.map((c) => c.id)

  it("covers the gap it names, and the card leaves the owner's Inbox", async () => {
    const id = await openGap()
    expect(await needs('owner')).toContain(`gap:${id}`)
    const r = await ok<PublishItemResult>(
      call('POST', '/items/publish', 'owner', { draft: draft(), gapId: id }),
    )
    expect(r).toMatchObject({ published: true })
    expect(await gap(id)).toEqual({ status: 'resolved', covered: true })
    expect(await needs('owner')).not.toContain(`gap:${id}`)
  })

  it('opens the gap again when that publish is undone, and the card comes back', async () => {
    const id = await openGap()
    const r = await ok<PublishItemResult>(
      call('POST', '/items/publish', 'owner', { draft: draft(), gapId: id }),
    )
    if (!r.published) throw new Error('not published')
    expect((await undo('owner', r.undo.token)).statusCode).toBe(200)
    expect(await gap(id)).toEqual({ status: 'open', covered: null })
    expect(await needs('owner')).toContain(`gap:${id}`)
  })

  it('covers it once the suggestion sent from it is published, not before', async () => {
    const id = await openGap()
    const sent = await ok<ProposalRecord>(call('POST', '/proposals', 'author', { draft: draft() }))
    // An agent's draft for the card names its gap, as the drafting helper's does.
    const [linked] = (
      await client.query<{ revision: number }>(
        'update proposals set source_gap_id=$1 where id=$2 returning revision',
        [id, sent.id],
      )
    ).rows
    const submitted = await ok<ProposalRecord>(
      call('POST', `/proposals/${sent.id}/submit`, 'author', { revision: linked!.revision }),
    )
    expect(await gap(id)).toEqual({ status: 'open', covered: null })
    await ok(call('POST', `/review/${sent.id}/publish`, 'owner', { revision: submitted.revision }))
    expect(await gap(id)).toEqual({ status: 'resolved', covered: true })
  })

  it('leaves a gap that was set aside as it is', async () => {
    const id = await openGap()
    await ok(
      call('POST', '/inbox/cards/decide', 'owner', { card: `gap:${id}`, action: 'not_written' }),
    )
    await ok(call('POST', '/items/publish', 'owner', { draft: draft(), gapId: id }))
    expect(await gap(id)).toEqual({ status: 'wont_fix', covered: null })
  })

  it('refuses a gap the person does not manage, and keeps nothing', async () => {
    const before = await client.query('select count(*)::int as n from proposals')
    const id = await openGap()
    for (const who of ['author', 'stranger'] as const) {
      const r = await call('POST', '/items/publish', who, { draft: draft(), gapId: id })
      expect(r.statusCode, who).toBe(404)
    }
    expect((await client.query('select count(*)::int as n from proposals')).rows).toEqual(
      before.rows,
    )
  })
})

describe('a gap answered without its card (FR-609)', () => {
  // A month of their own: no other test's item holds in it.
  const month = { start: '2019-03-01', end: '2019-03-31' }
  const job = gapDetectionJob({ clock: systemClock('2026-10-08') })
  const run = () =>
    job.run({ database: apiDatabase(url) } as Parameters<typeof job.run>[0]) as Promise<{
      covered: number
    }>

  const about = (...values: string[]) => ({
    metrics: ['metric:orders'],
    dimensions: [],
    dimensionValues: values.map((value) => ({ dimension: 'dim:market', value })),
  })
  /** A missing gap about orders in markets of its own, with `reports` of something missing. */
  async function missing(reports = 0, count = 1) {
    const values = Array.from({ length: count }, () => `val:market/${markets[nextMarket++]!}`)
    const [{ id }] = (
      await client.query<{ id: string }>(
        `with t as (insert into topics (key,area_id,metric_keys,value_keys,month)
                    values ($1,'finance','{metric:orders}',$2,$3) returning id)
         select cl_gap_touch((select id from t),'missing',$4::smallint,now(),null,$5) as id`,
        [`test|${randomUUID()}`, values, month.start, reports ? 2 : 1, reports],
      )
    ).rows as [{ id: string }]
    return { id, values }
  }
  /** Published by an owner as the API does, with no gap named. */
  async function publish(values: string[], extra: Draft = {}) {
    const r = await ok<PublishItemResult>(
      call('POST', '/items/publish', 'owner', {
        draft: draft({ scope: about(...values), validity: month, ...extra }),
      }),
    )
    if (!r.published) throw new Error('not published')
    return r
  }
  const state = async (id: string) =>
    (await client.query<{ status: string }>('select status::text from gaps where id=$1', [id]))
      .rows[0]!.status
  const card = async (id: string) =>
    (await ok<Feed>(call('GET', '/inbox/feed?tab=needs', 'owner'))).cards.find(
      (c) => c.id === `gap:${id}`,
    )
  /** Agents ask about the same values in another month this week, and find nothing. */
  const askedIn = (values: string[], start: string) =>
    client.query(
      `with t as (insert into topics (key,area_id,metric_keys,value_keys,month)
                  values ($1,'finance','{metric:orders}',$2,$3) returning id)
       insert into topic_week_counts (topic_id,week,status,calls,no_item_calls)
       select id, date_trunc('week', now() at time zone 'UTC')::date, 'no_match', 1, 1 from t`,
      [`test|${randomUUID()}`, values, start],
    )
  const reports = async (id: string) =>
    (
      await client.query<{ reports: number }>(
        'select coalesce(sum(reports),0)::int as reports from gap_weekly_counts where gap_id=$1',
        [id],
      )
    ).rows[0]!.reports
  /** An agent's feedback that something is missing, about an answer that found nothing. */
  const feedback = (id: string) =>
    client.query(
      `with d as (insert into deliveries (client_label,edition_seq,overlay_seq,tool_schema_digest,topic_id,scope,status)
                  select 'claude-code', l.seq, 0, 'digest', g.topic_id, '{}', 'no_match'
                    from gaps g, live_edition l where g.id=$1 returning id)
       insert into feedback (delivery_id,verdict,client_label) select id, 'missing', 'claude-code' from d`,
      [id],
    )
  const moves = async (id: string) =>
    (
      await client.query<{ actor: string; to: string; reason: string }>(
        `select a.actor_kind as actor, a.details->>'to' as to, a.details->>'reason' as reason
           from audit_log a join gaps g on g.ref = a.subject_id
          where g.id=$1 and a.action='gap.status_changed' order by a.seq`,
        [id],
      )
    ).rows

  /** Until `n` connections to this database wait for an advisory lock. */
  const waiting = async (n: number) => {
    for (let tries = 0; ; tries++) {
      const { rows } = await client.query<{ n: number }>(
        `select count(*)::int as n from pg_locks where locktype='advisory' and not granted
            and database = (select oid from pg_database where datname = current_database())`,
      )
      if (rows[0]!.n >= n) return
      if (tries >= 200) throw new Error(`Never ${n} waiting`)
      await new Promise((resolve) => setTimeout(resolve, 50))
    }
  }
  /** An agent's report of something missing on the gap's topic, with its note. */
  const report = (on: Pick<typeof client, 'query'>, id: string, note: string) =>
    on.query(
      `select cl_gap_touch(topic_id,'missing',2::smallint,now(),null,1,$2,'report_gap') from gaps where id=$1`,
      [id, note],
    )
  /** Every gap on the topic of `id`, oldest first, with its notes. */
  const onTopic = async (id: string) =>
    (
      await client.query<{ id: string; status: string; notes: string[] }>(
        `select g.id::text, g.status::text,
                array(select n.note from gap_notes n where n.gap_id = g.id) as notes
           from gaps g where g.topic_id = (select topic_id from gaps where id=$1)
          order by g.id = $1 desc`,
        [id],
      )
    ).rows

  it('leaves the Inbox once agents are answered, once, and Undo brings it back', async () => {
    const gap = await missing()
    await run()
    expect(await card(gap.id)).toMatchObject({ written: false })

    const published = await publish(gap.values)
    // Until the job runs, the card stays, and no longer reads as if nothing were written.
    expect(await card(gap.id)).toMatchObject({ written: true })
    expect((await run()).covered).toBeGreaterThanOrEqual(1)
    expect(await state(gap.id)).toBe('resolved')
    expect(await card(gap.id)).toBeUndefined()
    expect(await run()).toMatchObject({ covered: 0 })
    expect(await moves(gap.id)).toEqual([
      { actor: 'system', to: 'resolved', reason: 'What agents get now answers it.' },
    ])

    expect((await undo('owner', published.undo.token)).statusCode).toBe(200)
    expect(await state(gap.id)).toBe('open')
    expect(await card(gap.id)).toMatchObject({ written: false })
  })

  it('stays covered when a publish is undone and another item still answers it', async () => {
    const gap = await missing()
    await publish(gap.values)
    const second = await publish(gap.values)
    await run()
    expect((await undo('owner', second.undo.token)).statusCode).toBe(200)
    expect(await state(gap.id)).toBe('resolved')
  })

  it('stays covered when an unrelated publish is undone after its own item was archived', async () => {
    const gap = await missing()
    const unrelated = await publish([`val:market/${markets[nextMarket++]!}`])
    const { itemId } = await publish(gap.values)
    await run()
    expect(await state(gap.id)).toBe('resolved')
    expect((await bulk('owner', { action: 'archive', rows: [itemId] })).done).toEqual([itemId])
    expect((await undo('owner', unrelated.undo.token)).statusCode).toBe(200)
    expect(await state(gap.id)).toBe('resolved')
    expect(await moves(gap.id)).toHaveLength(1)
  })

  it('keeps a topic only partly answered, and says something is written', async () => {
    const gap = await missing(0, 2)
    await publish(gap.values.slice(0, 1))
    await run()
    expect(await state(gap.id)).toBe('open')
    expect(await card(gap.id)).toMatchObject({ written: true })
  })

  it('keeps a gap somebody reported on although it is answered, and closes the same gap without one', async () => {
    const reported = await missing(1)
    const unreported = await missing()
    await publish(reported.values)
    await publish(unreported.values)
    await run()
    expect(await state(reported.id)).toBe('open')
    expect(await card(reported.id)).toMatchObject({ written: true })
    expect(await state(unreported.id)).toBe('resolved')
  })

  it('counts feedback that waits for the run as a report, before and after it is counted', async () => {
    const gap = await missing()
    await feedback(gap.id)
    await publish(gap.values)
    // Not counted yet: a check that runs without the detection still sees it.
    await coverAnswered(apiDatabase(url), '2026-10-08')
    expect([await reports(gap.id), await state(gap.id)]).toEqual([0, 'open'])
    // The run counts it first, then checks.
    await run()
    expect([await reports(gap.id), await state(gap.id)]).toEqual([1, 'open'])
  })

  it('waits for the latest month agents asked about, and closes once both are answered', async () => {
    const gap = await missing()
    await askedIn(gap.values, '2019-04-01')
    await publish(gap.values)
    await run()
    expect(await state(gap.id)).toBe('open')
    await publish(gap.values, { validity: { start: '2019-04-01', end: '2019-04-30' } })
    await run()
    expect(await state(gap.id)).toBe('resolved')
  })

  it('stays open when only the latest month asked about is answered, not its own', async () => {
    const gap = await missing()
    await askedIn(gap.values, '2019-04-01')
    await publish(gap.values, { validity: { start: '2019-04-01', end: '2019-04-30' } })
    await run()
    expect(await state(gap.id)).toBe('open')
  })

  it('leaves a gap of another type to its own card, and never says something is written', async () => {
    const { values } = await missing()
    const [{ id }] = (
      await client.query<{ id: string }>(
        `select cl_gap_touch(id,'incorrect',3::smallint,now()) as id from topics where value_keys=$1`,
        [values],
      )
    ).rows as [{ id: string }]
    await publish(values)
    await run()
    expect(await state(id)).toBe('open')
    expect(await card(id)).toMatchObject({ written: false })
  })

  it('runs beside a publish from a card without a deadlock, and both close their gap', async () => {
    const own = await missing()
    const other = await missing()
    // Both are answered already, so the job wants the very row the card's publish covers.
    await publish(own.values)
    await publish(other.values)
    // The publish stops at its first history entry, the job behind it; then both go on at once.
    await client.query('begin')
    let published: ReturnType<typeof call>
    let ran: ReturnType<typeof run>
    try {
      await client.query("select pg_advisory_xact_lock(hashtextextended('context_layer.audit', 0))")
      published = call('POST', '/items/publish', 'owner', {
        draft: draft({ scope: about(...own.values), validity: month }),
        gapId: own.id,
      })
      await waiting(1)
      ran = run()
      await waiting(2)
    } finally {
      await client.query('commit')
    }
    const [response, result] = await Promise.all([published, ran])
    expect(response.statusCode, response.body).toBe(200)
    expect(result.covered).toBeGreaterThanOrEqual(1)
    expect([await state(own.id), await state(other.id)]).toEqual(['resolved', 'resolved'])
  })

  it('puts a report that arrives while the job works on a new open gap, with its note', async () => {
    const gap = await missing()
    await publish(gap.values)
    const agent = new pg.Client({ connectionString: url })
    await agent.connect()
    try {
      // The job stops at its first history entry, with the gap picked and not yet covered.
      await client.query('begin')
      let ran: ReturnType<typeof run>
      let reported: ReturnType<typeof report>
      try {
        await client.query(
          "select pg_advisory_xact_lock(hashtextextended('context_layer.audit', 0))",
        )
        ran = run()
        await waiting(1)
        reported = report(agent, gap.id, 'Still nothing on returns.')
        await waiting(2)
      } finally {
        await client.query('commit')
      }
      await Promise.all([ran, reported])
    } finally {
      await agent.end()
    }
    expect(await onTopic(gap.id)).toMatchObject([
      { id: gap.id, status: 'resolved', notes: [] },
      { status: 'open', notes: ['Still nothing on returns.'] },
    ])
  })

  it('leaves a gap being reported on for the next run, which finds the report', async () => {
    const gap = await missing()
    await publish(gap.values)
    await transaction(client, async () => {
      await report(client, gap.id, 'Still nothing on returns.')
      await coverAnswered(apiDatabase(url), '2026-10-08')
    })
    await run()
    expect(await onTopic(gap.id)).toEqual([
      { id: gap.id, status: 'open', notes: ['Still nothing on returns.'] },
    ])
  })
})

describe('a change to many items at once (FR-139)', () => {
  it('acts on the rows it may, and says why it leaves the others alone', async () => {
    const mine = await live()
    const theirs = await live({ areaId: 'marketing' }, 'admin')
    const draftId = await aDraft({}, 'owner')
    const result = await bulk('owner', {
      action: 'archive',
      rows: [mine, theirs, draftId, 'itm_nothere001'],
    })
    expect(result.done).toEqual([mine])
    expect(result.skipped).toEqual([
      expect.objectContaining({ id: 'itm_nothere001', code: 'not_found' }),
      expect.objectContaining({
        id: theirs,
        code: 'not_allowed',
        why: 'owned by Marketing',
        message: 'Only owners of Marketing and admins can change it.',
      }),
      expect.objectContaining({ id: draftId, code: 'draft', why: 'a draft' }),
    ])
  })

  it('archives, takes them away from agents, and Undo puts exactly them back', async () => {
    const [a, b, keep] = [await live(), await live(), await live()]
    const r = await bulk('owner', { action: 'archive', rows: [a, b] })
    expect(r).toMatchObject({ done: [a, b], skipped: [], failed: [] })
    expect(r.change?.summary).toMatch(/^Archived “.*” and 1 more\.$/)
    expect(await served(a)).toBeNull()
    expect(await served(b)).toBeNull()
    expect((await served(keep))?.n).toBe(1)
    const changes = await ok<ItemChange[]>(call('GET', '/context/changes', 'owner'))
    expect(changes[0]).toMatchObject({ action: 'archived', personId: people.owner, undone: false })
    expect((await undo('owner', r.undo!.token)).statusCode).toBe(200)
    expect((await served(a))?.n).toBe(1)
    expect((await served(b))?.n).toBe(1)
    expect((await ok<ItemChange[]>(call('GET', '/context/changes', 'owner')))[0]?.undone).toBe(true)
    // Once only, and only by its maker.
    expect((await undo('owner', r.undo!.token)).statusCode).toBe(409)
    const again = await bulk('owner', { action: 'archive', rows: [a] })
    expect((await undo('admin', again.undo!.token)).statusCode).toBe(403)
  })

  it("deletes the person's own drafts only, lists them as deleted, and Undo brings them back", async () => {
    const mine = await live()
    const first = await aDraft({}, 'admin')
    const second = await aDraft({}, 'admin')
    const theirs = await aDraft()
    const r = await bulk('admin', { action: 'delete', rows: [first, second, mine, theirs] })
    expect(r.done).toEqual([first, second])
    expect(r.skipped).toEqual([
      // A draft is its writer's alone: an admin doesn't see a member's.
      expect.objectContaining({ id: theirs, code: 'not_found' }),
      expect.objectContaining({
        id: mine,
        code: 'published',
        message: 'Published items are archived, not deleted.',
      }),
    ])
    expect((await served(mine))?.n).toBe(1)
    expect((await call('GET', `/proposals/${first}`, 'admin')).statusCode).toBe(404)
    expect((await ok<ProposalRecord>(call('GET', `/proposals/${theirs}`, 'author'))).state).toBe(
      'draft',
    )
    const deleted = await ok<DeletedDraft[]>(call('GET', '/context/deleted', 'admin'))
    expect(deleted.find((d) => d.id === first)).toMatchObject({
      personId: people.admin,
      areaId: 'finance',
    })
    expect((await call('GET', '/context/deleted', 'owner')).statusCode).toBe(403)
    expect((await undo('admin', r.undo!.token)).statusCode).toBe(200)
    expect((await ok<ProposalRecord>(call('GET', `/proposals/${first}`, 'admin'))).state).toBe(
      'draft',
    )
    expect(
      (
        await client.query(
          "select actor_id::text as actor from proposal_events where proposal_id=$1 and kind='restored'",
          [first],
        )
      ).rows,
    ).toEqual([{ actor: people.admin }])
  })

  it('moves items into a domain the person may move into, and Undo moves them back', async () => {
    const item = await live()
    const refused = await call('POST', '/items/bulk', 'owner', {
      action: 'domain',
      rows: [item],
      areaId: 'marketing',
    })
    expect(refused.statusCode).toBe(403)
    expect(refused.json<{ message: string }>().message).toBe(
      'Only owners of Marketing and admins can move context into it.',
    )
    const r = await bulk('admin', { action: 'domain', rows: [item], areaId: 'marketing' })
    expect(r.done).toEqual([item])
    expect(await served(item)).toMatchObject({ n: 2, area: 'marketing' })
    expect(r.change?.summary).toMatch(/^Moved “.*” to Marketing\.$/)
    const same = await bulk('admin', { action: 'domain', rows: [item], areaId: 'marketing' })
    expect(same.skipped).toEqual([
      expect.objectContaining({ code: 'same_domain', message: 'It is in Marketing already.' }),
    ])
    expect((await undo('admin', r.undo!.token)).statusCode).toBe(200)
    expect(await served(item)).toMatchObject({ n: 1, area: 'finance' })
  })

  it('keeps a row a failure left as it was, and says why, beside the rows that went through', async () => {
    // Support has no owner, so a moved item has nobody to answer for it there.
    const [a, b] = [await live(), await live()]
    const r = await bulk('admin', { action: 'domain', rows: [a, b], areaId: 'support' })
    expect(r.done).toEqual([])
    expect(r.failed.map((f) => f.id)).toEqual([a, b])
    expect(r.failed[0]!.message).not.toBe('')
    expect(r).toMatchObject({ change: null, undo: null })
    expect(await served(a)).toMatchObject({ n: 1, area: 'finance' })
  })

  it('changes the kind of an item, which keeps its id and history', async () => {
    const item = await live()
    const r = await bulk('owner', { action: 'kind', rows: [item], kind: 'guide' })
    expect(r.done).toEqual([item])
    expect(await served(item)).toMatchObject({ n: 2, kind: 'guide' })
    expect((await indexRow('owner', item))?.kind).toBe('guide')
    const page = await ok<ItemPage>(call('GET', `/items/${item}/page`, 'owner'))
    expect(page.history[0]).toMatchObject({
      version: 2,
      kind: 'retyped',
      before: 'Rule',
      after: 'Guide',
      restorable: false,
    })
    expect(page.history.at(-1)).toMatchObject({ version: 1, kind: 'published', restorable: true })
    const same = await bulk('owner', { action: 'kind', rows: [item], kind: 'guide' })
    expect(same.skipped[0]).toMatchObject({
      code: 'same_kind',
      message: 'Its kind is Guide already.',
    })
    expect((await undo('owner', r.undo!.token)).statusCode).toBe(200)
    expect(await served(item)).toMatchObject({ n: 1, kind: 'note' })
  })

  it('names owners of an item who own its domain, and Undo gives back the owners it had', async () => {
    const item = await live()
    const set = await bulk('owner', {
      action: 'owner_set',
      rows: [item],
      personId: people.stranger,
    })
    expect(set.skipped[0]).toMatchObject({
      code: 'not_owner_there',
      why: "stranger doesn't own Finance",
      message: 'Only owners of Finance and admins can own its items.',
    })
    const added = await bulk('owner', { action: 'owner_add', rows: [item], personId: people.admin })
    expect(added.done).toEqual([item])
    expect((await indexRow('author', item))?.owners.sort()).toEqual(
      [people.admin, people.owner].sort(),
    )
    const again = await bulk('owner', { action: 'owner_add', rows: [item], personId: people.admin })
    expect(again.skipped[0]).toMatchObject({ code: 'already_owner' })
    const page = await ok<ItemPage>(call('GET', `/items/${item}/page`, 'author'))
    expect(page.history[0]).toMatchObject({ kind: 'owners', version: null })
    expect(page.canChange).toBe(false)
    expect((await undo('owner', added.undo!.token)).statusCode).toBe(200)
    expect((await indexRow('owner', item))?.owners).toEqual([])
  })

  it('marks as checked only the items the person opened, and records who checked them', async () => {
    const [opened, unopened] = [await live(), await live()]
    expect((await call('POST', `/items/${opened}/read`, 'admin')).statusCode).toBe(200)
    // The library says which items the person opened, and only theirs.
    expect((await indexRow('admin', opened))?.opened).toBe(true)
    expect((await indexRow('admin', unopened))?.opened).toBe(false)
    expect((await indexRow('owner', opened))?.opened).toBe(false)
    const r = await bulk('admin', { action: 'check', rows: [opened, unopened] })
    expect(r.done).toEqual([opened])
    expect(r.skipped).toEqual([
      expect.objectContaining({
        id: unopened,
        code: 'not_opened',
        message: 'Open it first: checking it means reading it.',
      }),
    ])
    expect(await served(opened)).toMatchObject({ n: 2 })
    expect((await indexRow('owner', opened))?.lastChecked?.personId).toBe(people.admin)
    expect((await call('POST', '/items/itm_nothere001/read', 'admin')).statusCode).toBe(404)
    expect((await undo('admin', r.undo!.token)).statusCode).toBe(200)
    expect(await served(opened)).toMatchObject({ n: 1 })
  })
})

describe('publishing many drafts at once (FR-139)', () => {
  const proposal = (who: Who, id: string) =>
    ok<ProposalRecord>(call('GET', `/proposals/${id}`, who))
  const drafts = async (who: Who) =>
    (
      await ok<{ rows: ProposalRecord[] }>(
        call('GET', '/proposals?state=draft&limit=100&offset=0', who),
      )
    ).rows

  it("publishes the person's own drafts at once, never someone else's, and Undo makes them drafts again", async () => {
    const own = await aDraft({}, 'owner')
    const theirs = await aDraft()
    const published = await live()
    const noSource = await aDraft({ evidence: [] }, 'owner')
    const r = await bulk('owner', {
      action: 'publish',
      rows: [own, theirs, published, noSource],
    })
    expect(r).toMatchObject({ done: [own], sent: [], failed: [] })
    expect(r.skipped).toEqual([
      // A member's draft is theirs alone: an owner of its domain doesn't see it.
      expect.objectContaining({ id: theirs, code: 'not_found' }),
      expect.objectContaining({ id: published, code: 'published' }),
      expect.objectContaining({ id: noSource, code: 'not_ready', why: 'not ready' }),
    ])
    expect(r.change?.summary).toMatch(/^Published “.*”\.$/)
    const item = (await proposal('owner', own)).itemId!
    expect((await served(item))?.n).toBe(1)
    // The member's draft and the one that failed the checks are still drafts.
    expect((await proposal('author', theirs)).state).toBe('draft')
    expect((await proposal('owner', noSource)).state).toBe('draft')
    const changes = await ok<ItemChange[]>(call('GET', '/context/changes', 'owner'))
    expect(changes[0]).toMatchObject({ action: 'published', personId: people.owner })

    // Undo takes it from agents, and it is a draft again, its writer's.
    expect((await undo('owner', r.undo!.token)).statusCode).toBe(200)
    expect(await served(item)).toBeNull()
    const unsent = await proposal('owner', own)
    expect(unsent.state).toBe('withdrawn')
    const back = (await drafts('owner')).find((d) => d.draft?.title === unsent.draft?.title)
    expect(back).toMatchObject({ state: 'draft', proposerId: people.owner })
  })

  it("sends a member's own drafts to the domain's owners, and Undo makes them drafts again", async () => {
    const mine = await aDraft()
    const r = await bulk('author', { action: 'publish', rows: [mine] })
    expect(r).toMatchObject({ done: [mine], sent: [mine], skipped: [], failed: [] })
    expect(r.change?.summary).toMatch(/^Sent “.*” to its domain's owners\.$/)
    const sent = await proposal('author', mine)
    expect(sent.state).toBe('submitted')
    expect(await served(sent.itemId!)).toBeNull()
    expect((await undo('author', r.undo!.token)).statusCode).toBe(200)
    expect((await proposal('author', mine)).state).toBe('withdrawn')
    expect((await drafts('author')).some((d) => d.draft?.title === sent.draft?.title)).toBe(true)
  })

  it('says a draft a Publish already took is published, not gone, and only for its writer', async () => {
    const mine = await aDraft({}, 'owner')
    const first = await bulk('owner', { action: 'publish', rows: [mine] })
    expect(first.done).toEqual([mine])
    // The same press again, from a list that had not caught up: nothing to do, nothing to undo.
    const again = await bulk('owner', { action: 'publish', rows: [mine] })
    expect(again).toMatchObject({ done: [], failed: [], change: null, undo: null })
    expect(again.skipped).toEqual([expect.objectContaining({ id: mine, code: 'published' })])
    const other = await bulk('stranger', { action: 'publish', rows: [mine] })
    expect(other.skipped).toEqual([expect.objectContaining({ id: mine, code: 'not_found' })])
  })

  it("never finds someone else's draft, and refuses too many at once", async () => {
    const theirs = await aDraft({}, 'owner')
    const r = await bulk('stranger', { action: 'publish', rows: [theirs] })
    expect(r.done).toEqual([])
    expect(r.skipped).toEqual([expect.objectContaining({ id: theirs, code: 'not_found' })])
    const many = Array.from({ length: 51 }, () => randomUUID())
    const refused = await call('POST', '/items/bulk', 'owner', { action: 'publish', rows: many })
    expect(refused.statusCode).toBe(422)
    expect(refused.body).toContain('Publish up to 50 drafts at once.')
  })
})

describe('the History log and the audience rule', () => {
  it('counts an item the reader may not see, never naming it', async () => {
    const [secret, open] = [await live({ title: 'A secret plan' }), await live()]
    const r = await bulk('owner', { action: 'kind', rows: [secret, open], kind: 'guide' })
    expect(r.done).toHaveLength(2)
    const owners = await bulk('owner', {
      action: 'owner_add',
      rows: [secret, open],
      personId: people.admin,
    })
    expect(owners.done).toHaveLength(2)
    // Versions are append-only, so the group goes on with their guards off, once written.
    await transaction(client, async () => {
      await client.query('alter table item_versions disable trigger user')
      await client.query(
        "update item_versions set audience_groups = '{finance_team}' where item_id = $1",
        [secret],
      )
      await client.query('alter table item_versions enable trigger user')
    })
    try {
      const changes = await ok<ItemChange[]>(call('GET', '/context/changes', 'author'))
      const change = changes.find((c) => c.id === r.change!.id)!
      expect(change.items.map((i) => i.id)).toEqual([open])
      expect(change).toMatchObject({ withheld: 1, summary: 'Changed 2 items.' })
      expect(JSON.stringify(changes)).not.toContain('A secret plan')
      const page = await ok<ItemPage>(call('GET', `/items/${open}/page`, 'author'))
      expect(page.history[0]).toMatchObject({
        kind: 'owners',
        after: 'Changed the owners of 2 items.',
      })
      expect(JSON.stringify(page)).not.toContain('A secret plan')
    } finally {
      await transaction(client, async () => {
        await client.query('alter table item_versions disable trigger user')
        await client.query('update item_versions set audience_groups = null where item_id = $1', [
          secret,
        ])
        await client.query('alter table item_versions enable trigger user')
      })
    }
  })
})

describe("a context item's page, history and related context", () => {
  it('reads the item, its row and its history, newest first', async () => {
    const item = await live()
    const page = await ok<ItemPage>(call('GET', `/items/${item}/page`, 'owner'))
    expect(page.item).toMatchObject({ id: item, kind: 'note', status: 'accepted' })
    expect(page).toMatchObject({ trust: 'current', check: null, owners: [], canChange: true })
    expect(page.chips).toContain('Orders')
    expect(page.lastChecked?.personId).toBe(people.owner)
    expect(page.history).toEqual([
      expect.objectContaining({ version: 1, kind: 'published', personId: people.owner }),
    ])
    expect((await call('GET', '/items/itm_nothere001/page', 'owner')).statusCode).toBe(404)
  })

  it('restores an earlier version as a draft, for an owner, and changes nothing agents get', async () => {
    const item = await live({ title: 'Webshop orders include store credit' })
    const edited = await ok<PublishItemResult>(
      call('POST', '/items/publish', 'owner', {
        itemId: item,
        version: (await served(item))!.n!,
        draft: { title: 'Webshop orders include store credit and gift cards' },
      }),
    )
    expect(edited.published).toBe(true)
    const page = await ok<ItemPage>(call('GET', `/items/${item}/page`, 'owner'))
    expect(page.history[0]).toMatchObject({
      version: 2,
      kind: 'wording',
      field: 'Title',
      before: 'Webshop orders include store credit',
      after: 'Webshop orders include store credit and gift cards',
    })
    const forbidden = await call('POST', `/items/${item}/restore-draft`, 'author', { version: 1 })
    expect(forbidden.statusCode).toBe(403)
    const now = await call('POST', `/items/${item}/restore-draft`, 'owner', { version: 2 })
    expect(now.statusCode).toBe(409)
    const r = await ok<{ proposalId: string }>(
      call('POST', `/items/${item}/restore-draft`, 'owner', { version: 1 }),
    )
    const p = await ok<ProposalRecord>(call('GET', `/proposals/${r.proposalId}`, 'owner'))
    expect(p).toMatchObject({ state: 'draft', action: 'change', itemId: item })
    expect(p.draft.title).toBe('Webshop orders include store credit')
    expect((await served(item))?.n).toBe(2)
  })

  it('follows what an item applies to, one step, as get_related does', async () => {
    const item = await live()
    const related = await ok<RelatedContext>(call('GET', `/items/${item}/related`, 'author'))
    expect(related.nodes).toContainEqual(
      expect.objectContaining({ type: 'metric', id: 'metric:orders', label: 'Orders' }),
    )
    expect((await call('GET', '/items/itm_nothere001/related', 'author')).statusCode).toBe(404)
  })

  it("names how each neighbour relates to the item itself, not to the item's other neighbours", async () => {
    const { scope } = draft()
    const other = await live({ scope })
    const r = await ok<PublishItemResult>(
      call('POST', '/items/publish', 'owner', {
        draft: draft({ scope }),
        relations: [{ itemId: other, relation: 'disagrees' }],
      }),
    )
    if (!r.published) throw new Error('not published')
    // Both apply to Orders: the other item's own link to it is not how it relates here.
    const related = await ok<RelatedContext>(call('GET', `/items/${r.itemId}/related`, 'author'))
    expect(related).toMatchObject({ areaId: 'finance' })
    expect(related.nodes).toContainEqual(
      expect.objectContaining({ type: 'item', id: other, relation: 'conflicts_with' }),
    )
    expect(related.nodes).toContainEqual(
      expect.objectContaining({ id: 'metric:orders', relation: 'applies_to', areaId: 'finance' }),
    )
  })

  it('names a replaced item by its title and domain for people', async () => {
    const { scope } = draft()
    const old = await live({ scope, title: 'Orders lag by two days in the source tool' })
    const r = await ok<PublishItemResult>(
      call('POST', '/items/publish', 'owner', {
        draft: draft({ scope }),
        relations: [{ itemId: old, relation: 'replaces' }],
      }),
    )
    if (!r.published) throw new Error('not published')
    const related = await ok<RelatedContext>(call('GET', `/items/${r.itemId}/related`, 'author'))
    expect(related.nodes[0]).toMatchObject({
      type: 'item',
      id: old,
      relation: 'replaces',
      label: 'Orders lag by two days in the source tool',
      areaId: 'finance',
      kind: 'note',
    })
    expect(related.nodes[0]!.status).not.toBe('current')
  })

  it('reads the related context of a metric or a dimension by its key', async () => {
    const item = await live()
    const related = await ok<RelatedContext>(
      call('GET', '/definitions/related?key=metric:orders', 'author'),
    )
    expect(related).toMatchObject({ areaId: 'finance' })
    expect(related.nodes).toContainEqual(
      expect.objectContaining({ type: 'item', id: item, relation: 'applies_to' }),
    )
    const missing = await call('GET', '/definitions/related?key=metric:nothing', 'author')
    expect(missing.statusCode).toBe(404)
    const notADefinition = await call('GET', `/definitions/related?key=item:${item}`, 'author')
    expect(notADefinition.statusCode).toBe(400)
  })
})

describe('a draft from pasted text', () => {
  it('reads the words, the kind and the dates by rule, and names what it guessed', async () => {
    const r = await ok<DraftFromText>(
      call('POST', '/drafts/from-text', 'author', {
        text: 'Orders in Norway paused from 3 October 2026 while the payment provider moved.',
      }),
    )
    expect(r.draft.summary).toBe(
      'Orders in Norway paused from 3 October 2026 while the payment provider moved.',
    )
    // Said in a sentence, it has no title of its own: its first sentence is the title to check.
    expect(r.draft.title).toBe(
      'Orders in Norway paused from 3 October 2026 while the payment provider moved.',
    )
    expect(r.unsure).toContain('title')
    expect(r.draft.validity?.start).toBe('2026-10-03')
    expect(r.draft.scope?.metrics).toContain('metric:orders')
    expect(r.unsure).toContain('kind')
    expect((await call('POST', '/drafts/from-text', 'author', { text: '   ' })).statusCode).toBe(
      422,
    )
  })
})

describe('row security of what Context keeps', () => {
  async function as<T>(who: Who, work: () => Promise<T>): Promise<T> {
    await client.query('begin')
    try {
      await client.query(`set local role ${identifier(localRoles.api)}`)
      await client.query("select set_config('cl.person_id', $1, true)", [people[who]])
      return await work()
    } finally {
      await client.query('rollback')
    }
  }
  const q = (sql: string, values: unknown[] = []) => client.query(sql, values)
  let item = ''
  beforeAll(async () => {
    item = await live()
  })

  it("names an item's owners only as an owner of its domain, and only people who own it", async () => {
    await as('author', async () => {
      await expect(
        q('insert into item_owners (item_id,person_id,added_by) values ($1,$2,$2)', [
          item,
          people.author,
        ]),
      ).rejects.toThrow(/row-level security/)
    })
    await as('owner', async () => {
      await expect(
        q('insert into item_owners (item_id,person_id,added_by) values ($1,$2,$3)', [
          item,
          people.stranger,
          people.owner,
        ]),
      ).rejects.toThrow(/row-level security/)
    })
    await as('owner', () =>
      q('insert into item_owners (item_id,person_id,added_by) values ($1,$2,$2)', [
        item,
        people.owner,
      ]),
    )
  })

  it('keeps which items a person opened to that person', async () => {
    await as('owner', async () => {
      await q('insert into item_reads (person_id,item_id) values ($1,$2)', [people.owner, item])
      await expect(
        q('insert into item_reads (person_id,item_id) values ($1,$2)', [people.author, item]),
      ).rejects.toThrow(/row-level security/)
    })
  })

  it('lets only the maker undo a change, and only a deleter bring back a draft', async () => {
    const r = await bulk('owner', { action: 'archive', rows: [await live()] })
    const changeId = r.change!.id
    await as('admin', async () => {
      const updated = await q('update item_changes set undone_at=now() where id=$1', [changeId])
      expect(updated.rowCount).toBe(0)
    })
    // A deleted draft is its writer's alone, as it was: an admin can't bring it back.
    const deleted = await bulk('owner', { action: 'delete', rows: [await aDraft({}, 'owner')] })
    const draftId = deleted.done[0]!
    await as('admin', async () => {
      const updated = await q('update proposals set discarded_at=null where id=$1', [draftId])
      expect(updated.rowCount).toBe(0)
    })
  })

  it('reads a deletion only as its maker or an admin; other changes, everyone', async () => {
    await as('author', async () => {
      const rows = await q("select action from item_changes where action='deleted'")
      expect(rows.rowCount).toBe(0)
      const others = await q("select action from item_changes where action='archived'")
      expect(others.rowCount).toBeGreaterThan(0)
    })
  })
})

describe('a mention of a term written in Definitions (FR-138, FR-331, FR-132)', () => {
  /** A term with its own meaning in Finance, written by its owner. */
  const term = async (name: string) =>
    (
      await ok<{ id: string }>(
        call('POST', '/terms', 'owner', {
          name,
          meaning: `What ${name} means here.`,
          areaId: 'finance',
        }),
      )
    ).id
  const mentioning = (id: string, words: string) => ({
    summary: `Orders on the ${words} leave out test accounts.`,
    summaryMarkup: `Orders on the @[${words}](term:${id}) leave out test accounts.`,
  })
  const node = async (item: string, id: string) =>
    (await ok<RelatedContext>(call('GET', `/items/${item}/related`, 'author'))).nodes.find(
      (n) => n.id === `term:${id}`,
    )

  it('keeps the link to the term by its id, which Related names by its word', async () => {
    const id = await term('Shopfront')
    const item = await live(mentioning(id, 'shop front'))
    const { rows } = await client.query<{ term_id: string }>(
      `select m.term_id::text from item_version_mentions m join item_versions v on v.id=m.version_id
        where v.item_id=$1`,
      [item],
    )
    expect(rows).toEqual([{ term_id: id }])
    expect(await node(item, id)).toEqual({
      type: 'term',
      id: `term:${id}`,
      label: 'Shopfront',
      relation: 'mentions',
      status: 'current',
      areaId: 'finance',
    })
  })

  it('reads a deleted term as retired, keeps the link in a new version, and refuses a new one', async () => {
    const id = await term('Till roll')
    const item = await live(mentioning(id, 'till roll'))
    await ok(call('POST', '/terms/delete', 'owner', { ids: [id] }))
    expect(await node(item, id)).toMatchObject({ label: 'till roll', status: 'retired' })
    // A link the published version has already is kept (FR-132 refuses only a new one).
    const kept = await ok<PublishItemResult>(
      call('POST', '/items/publish', 'owner', {
        itemId: item,
        version: (await served(item))!.n!,
        draft: { title: 'Till roll orders leave out test accounts' },
      }),
    )
    expect(kept).toMatchObject({ published: true })
    const refused = await call('POST', '/items/publish', 'owner', {
      draft: draft(mentioning(id, 'till roll')),
    })
    expect(refused.statusCode).toBe(422)
    expect(refused.body).toContain("A term you mention isn't in Definitions any more.")
  })

  it('names a metric the text mentions as a link, though the item applies to it too', async () => {
    const item = await live({
      summary: 'Compare Orders with itself.',
      summaryMarkup: 'Compare @[Orders](metric:orders) with itself.',
    })
    const related = await ok<RelatedContext>(call('GET', `/items/${item}/related`, 'author'))
    expect(related.nodes).toContainEqual(
      expect.objectContaining({ id: 'metric:orders', relation: 'mentions' }),
    )
  })
})
