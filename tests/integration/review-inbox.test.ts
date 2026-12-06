import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { Feed } from '../../src/contract/inbox.ts'
import type { MyReports, SentReport } from '../../src/contract/reports.ts'
import type { ProposalRecord } from '../../src/contract/proposals.ts'
import type { ReviewSheet } from '../../src/contract/review-path.ts'
import type { Draft } from '../../src/domain/draft.ts'
import { mayDo, reviewActions } from '../../src/domain/review-actions.ts'
import { buildApp } from '../../src/server/app.ts'
import { identifier, localRoles } from '../../src/server/db/roles.ts'
import { systemClock } from '../../src/server/clock.ts'
import { createLogger } from '../../src/server/observability/logger.ts'
import { idleJobs } from '../server/idle-jobs.ts'
import { foundation, people } from './fixtures.ts'
import { apiDatabase, besideEditionLock, testDatabase, transaction } from './support.ts'

/*
  The review path and the Inbox of Footnote v1 over authenticated HTTP (golden plan P6a): the review
  sheet, its decisions and their undo (FR-224 to FR-227), the Inbox's cards and their decisions,
  the setup checklist (FR-816) and a Nothing written yet card's draft. Jon's role is played by `owner` (an
  owner of Finance), a member by `author`, an administrator by `admin`.
*/

const { client, url } = testDatabase()
let today = '2026-10-08'
const app = buildApp({
  database: apiDatabase(url),
  logger: createLogger({ level: 'silent' }),
  jobs: idleJobs(),
  clock: { ...systemClock('2026-10-08'), today: () => today },
  devPeople: Object.keys(people).map((name) => ({
    name,
    email: `${name}@example.test`,
    roles: [],
  })),
})

type Headers = { cookie: string; origin: string; 'x-footnote-csrf': string }
const headers: Record<string, Headers> = {}
type Who = keyof typeof people
const call = (
  method: 'GET' | 'POST' | 'PUT' | 'DELETE',
  path: string,
  who: Who,
  payload?: object,
) =>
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

beforeAll(async () => {
  await foundation(client)
  await transaction(client, async () => {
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
      ...markets.map((m) => [`val:market/${m}`, m[0]!.toUpperCase() + m.slice(1), null]),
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

/** A market of its own for each case, so what one case publishes is no clash for the next. */
const markets = [
  'spain',
  'denmark',
  'sweden',
  'finland',
  'iceland',
  'germany',
  'france',
  'italy',
  'poland',
  'austria',
  'ireland',
  'portugal',
  'belgium',
  'netherlands',
  'czechia',
  'greece',
  'hungary',
  'latvia',
  'lithuania',
  'estonia',
  'malta',
  'cyprus',
  'romania',
  'slovakia',
  'croatia',
  'slovenia',
  'bulgaria',
  'luxembourg',
  'andorra',
  'monaco',
  'liechtenstein',
  'albania',
  'serbia',
  'montenegro',
]
const inMarket = (market: string) => ({
  scope: {
    metrics: ['metric:orders'],
    dimensions: [],
    dimensionValues: [{ dimension: 'dim:market', value: `val:market/${market}` }],
  },
})

function draft(extra: Draft = {}): Draft {
  return {
    areaId: 'finance',
    kind: 'note',
    title: 'Units sold excludes test accounts',
    summary: 'Orders in Norway leave out the 312 accounts our teams use to test the webshop.',
    scope: {
      metrics: ['metric:orders'],
      dimensions: [],
      dimensionValues: [{ dimension: 'dim:market', value: 'val:market/norway' }],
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
async function submitted(extra: Draft = {}, who: Who = 'author', itemId?: string) {
  const p = await ok<ProposalRecord>(
    call('POST', '/proposals', who, { draft: draft(extra), ...(itemId ? { itemId } : {}) }),
  )
  return ok<ProposalRecord>(
    call('POST', `/proposals/${p.id}/submit`, who, { revision: p.revision }),
  )
}
const sheet = (id: string, who: Who = 'owner') =>
  ok<ReviewSheet>(call('GET', `/review/${id}/sheet`, who))
type Published = {
  proposal: { state: string; revision: number }
  edition: { label: string } | null
  undo: { token: string; until: string | null }
}
const publish = (id: string, revision: number, extra: object = {}, who: Who = 'owner') =>
  call('POST', `/review/${id}/publish`, who, { revision, ...extra })
/** A context item published, the way an owner publishes a suggestion. */
async function live(extra: Draft = {}) {
  const p = await submitted(extra)
  await ok<Published>(publish(p.id, p.revision))
  return p.itemId!
}
/** An item published on an earlier day, so a check date before 8 October is still ahead when it is accepted. */
async function liveOn(date: string, extra: Draft = {}) {
  today = date
  try {
    return await live(extra)
  } finally {
    today = '2026-10-08'
  }
}
const served = async (itemId: string) =>
  (
    await client.query<{ n: number | null }>(
      `select v.version_no as n from item_version_service s join item_versions v on v.id=s.version_id
        where s.item_id=$1 and s.editions @> (select seq from live_edition)`,
      [itemId],
    )
  ).rows[0]?.n ?? null
const feed = (who: Who = 'owner', tab: 'needs' | 'all' = 'needs') =>
  ok<Feed>(call('GET', `/inbox/feed?tab=${tab}`, who))

describe('the review sheet (FR-224)', () => {
  it('shows an edit as the change by kind, the stored Markdown line by line, and what agents say', async () => {
    const itemId = await live()
    const change = await submitted(
      {
        summary:
          'Orders in Norway leave out the 340 accounts our teams use to test the webshop. From 1 October 2026 the returns team’s accounts are left out too.',
        evidence: [
          {
            url: 'https://wiki.example/units-sold-october',
            quote: 'Test accounts are left out',
            date: '2026-10-02',
          },
        ],
      },
      'author',
      itemId,
    )
    const s = await sheet(change.id)
    expect(s.mode).toBe('edit')
    expect(s.diff.counts).toEqual([
      { kind: 'wording', n: 2 },
      { kind: 'link', n: 1 },
    ])
    expect(s.diff.values).toEqual(
      expect.arrayContaining([{ what: 'number', field: 'text', before: '312', after: '340' }]),
    )
    expect(s.source.rows.map((r) => r.t)).toEqual(['-', '+'])
    expect(s.source.rows[0]!.words!.filter((w) => w.changed).map((w) => w.text)).toEqual(['312'])
    // A person wrote it: no claim check, which is for what an agent or the assistant copied.
    expect(s.claims).toBeNull()
    expect(s.clashes).toEqual([])
    expect(s.readiness).toMatchObject({ state: 'link', ok: true, bulk: false, publishable: true })
    expect(s.tryIt.question).toMatch(/Orders/)
    expect(s.tryIt.before.items.map((i) => i.id)).toEqual([itemId])
    expect(s.tryIt.after.items.map((i) => i.id)).toEqual([itemId])
    expect(s.tryIt.after.say).toContain('context item')
    expect(s.tryIt.after.say).not.toMatch(/\bfact\b/)
    expect(s.from).toEqual({ personId: people.author, name: 'author' })
    expect(s.read).toEqual({ opened: false, read: false })
    expect(s.canPublish).toBe(true)
    // Its writer reads the same sheet, and may not publish it.
    const own = await sheet(change.id, 'author')
    expect(own).toMatchObject({
      canPublish: false,
      whyNot: 'Only an owner of its domain, or an admin, publishes it.',
    })
    // Someone who may not see it gets nothing.
    expect((await call('GET', `/review/${change.id}/sheet`, 'stranger')).statusCode).toBe(404)
  })

  it('gives every field of both versions, so a new owner shows where the difference has none', async () => {
    // A second owner of Finance for a moment, to hand the item to.
    const grant = [people.member]
    await client.query(
      "insert into area_assignments (area_id,person_id,role) values ('finance',$1,'owner')",
      grant,
    )
    const itemId = await live({ ...inMarket('slovakia'), ownerId: people.owner })
    const change = await submitted(
      { ...inMarket('slovakia'), ownerId: people.member },
      'author',
      itemId,
    )
    const s = await sheet(change.id)
    await client.query(
      "delete from area_assignments where area_id='finance' and person_id=$1 and role='owner'",
      grant,
    )
    // The difference compares the text and its fields, never the owner: nothing changed for it.
    expect(s.diff.counts).toEqual([])
    expect(s.fields.before).toEqual({
      title: 'Units sold excludes test accounts',
      kind: 'note',
      domain: { id: 'finance', name: 'Finance' },
      owner: { id: people.owner, name: 'owner' },
      scope: ['Orders', 'Slovakia'],
      validity: { from: '2026-01-01', until: null },
      reviewDate: s.fields.before!.reviewDate,
      sources: [{ url: 'https://wiki.example/units-sold', quote: 'Test accounts are left out' }],
      notToConclude: s.fields.before!.notToConclude,
    })
    expect(s.fields.after).toEqual({
      ...s.fields.before,
      owner: { id: people.member, name: 'member' },
    })
    // A new item has only an after, with its title, kind and check date; an archive only a before.
    const fresh = await sheet(
      (await submitted({ title: 'Payments delayed in Croatia', ...inMarket('croatia') })).id,
    )
    expect(fresh.fields.before).toBeNull()
    expect(fresh.fields.after).toMatchObject({
      title: 'Payments delayed in Croatia',
      kind: 'note',
      domain: { id: 'finance', name: 'Finance' },
    })
    expect(fresh.fields.after).toHaveProperty('reviewDate')
  })

  it('reads a new item as one addition, and checks an agent’s claims against the sentence it copied', async () => {
    const p = await submitted({
      title: 'Payments delayed in Spain',
      summary: 'Orders in Spain arrive two days late since 14 October 2026.',
      ...inMarket('iceland'),
      evidence: [
        {
          url: 'https://status.example/spain',
          quote: 'Settlement files arrive within 48 hours from 14 October 2026.',
          date: '2026-10-15',
        },
      ],
    })
    await client.query(
      `update proposals set provenance='{"by":"agent","fields":{},"flags":[]}' where id=$1`,
      [p.id],
    )
    const s = await sheet(p.id)
    expect(s.mode).toBe('new')
    expect(s.diff.counts).toEqual([{ kind: 'added', n: 1 }])
    expect(s.writtenBy).toBe('agent')
    expect(s.claims?.sentence).toBe('Settlement files arrive within 48 hours from 14 October 2026.')
    expect(s.claims?.rows).toEqual(
      expect.arrayContaining([
        { claim: 'since 14 October 2026', source: 'from 14 October 2026', verdict: 'same' },
        { claim: 'two days', source: null, verdict: 'check' },
      ]),
    )
    expect(s.readiness).toMatchObject({
      state: 'claims',
      ok: false,
      bulk: false,
      publishable: true,
    })
    expect(s.readiness.title).toMatch(/^Compare \d details? with the source first$/)
    expect(s.tryIt.before.state).toBe('missing')
    expect(s.tryIt.after.items.map((i) => i.title)).toEqual(['Payments delayed in Spain'])
  })
})

describe('a draft for a Nothing written yet card that writing help wrote first (readiness)', () => {
  const forACard = async (provenanceBy: string, stamps: object) => {
    const topic = await client.query<{ id: string }>(
      `insert into topics (key,area_id,metric_keys,value_keys,month)
       values ($1,'finance','{metric:orders}','{val:market/spain}','2026-09-01') returning id::text`,
      [`finance|orders|spain|2026-09|${randomUUID()}`],
    )
    const gap = await client.query<{ id: string }>(
      `insert into gaps (topic_id,type,opened_by_case) values ($1,'missing',1) returning id::text`,
      [topic.rows[0]!.id],
    )
    const p = await submitted({ title: `Orders in Spain ${randomUUID().slice(0, 8)}` })
    await client.query(
      `update proposals set source_gap_id=$2, provenance=$3::jsonb, field_stamps=$4::jsonb where id=$1`,
      [
        p.id,
        gap.rows[0]!.id,
        JSON.stringify({ by: provenanceBy, fields: {}, flags: [] }),
        JSON.stringify(stamps),
      ],
    )
    return (await sheet(p.id)).readiness.state
  }
  const stamp = (by: string) => ({ title: { by, revision: 1, at: '2026-10-01T00:00:00.000Z' } })

  it('is the person’s own when only writing help wrote it', async () => {
    expect(await forACard('writing_help', stamp('writing_help'))).not.toBe('draft')
  })

  it('still says an agent drafted it once the person’s own agent wrote a field after', async () => {
    expect(await forACard('writing_help', stamp('agent'))).toBe('draft')
    expect(await forACard('agent', stamp('agent'))).toBe('draft')
  })
})

describe('the review sheets of an Inbox in one read', () => {
  it('gives each sheet in the order asked, the same as one at a time, and leaves out one it cannot show', async () => {
    const first = await submitted({ title: 'Payments delayed in Spain' })
    const second = await submitted({ title: 'Returns counted late in Norway' })
    const gone = randomUUID()
    const many = (who: Who, ids: string[]) =>
      ok<{ sheets: ReviewSheet[] }>(call('POST', '/review/sheets', who, { ids }))
    const read = await many('owner', [second.id, gone, first.id, second.id])
    expect(read.sheets.map((s) => s.proposal.id)).toEqual([second.id, first.id])
    expect(read.sheets[1]).toEqual(await sheet(first.id))
    // Someone who may not see them reads none of them.
    expect((await many('stranger', [first.id, second.id])).sheets).toEqual([])
    // At most a hundred in one read.
    const ids = Array.from({ length: 101 }, () => randomUUID())
    expect((await call('POST', '/review/sheets', 'owner', { ids })).statusCode).toBe(400)
  })
})

describe('a clash with live context (FR-225)', () => {
  it('is only an item about the same thing: one that only applies to the same topic is another item agents get', async () => {
    const scope = { ...inMarket('austria'), validity: { start: '2026-01-01', end: null } }
    const returns = await live({
      ...scope,
      title: 'austria returns rules changed in July',
      summary:
        'A change to the returns rules took effect in July, which changed how returns are counted.',
    })
    const mine = await submitted({
      ...scope,
      title: 'austria card payments failed for three days',
      summary: 'Card payments failed for most customers while the payment provider moved.',
    })
    const s = await sheet(mine.id)
    // Agents get both, but nothing in one says anything about the other: no answer is asked for.
    expect(s.tryIt.after.items.map((i) => i.id)).toContain(returns)
    expect(s.clashes).toEqual([])
    expect(s.readiness.state).not.toBe('clash')
    expect(s.readiness.publishable).toBe(true)
    // It is published with no answer about the other item, which stays as it is.
    await ok<Published>(publish(mine.id, mine.revision))
    expect(await served(returns)).toBe(1)
  })

  it('waits for the owner to say how the two relate, keeps every answer, and acts on it', async () => {
    const theirs = await live({
      title: 'Spain orders count store credit',
      summary: 'Orders in Spain include orders paid with store credit.',
      kind: 'note',
      ...inMarket('spain'),
      validity: { start: '2026-01-01', end: null },
    })
    const spain = {
      ...inMarket('spain'),
      validity: { start: '2026-01-01', end: null },
    }
    const mine = await submitted({
      ...spain,
      title: 'Spain orders leave out store credit',
      summary: 'Orders in Spain leave out store credit from 1 November 2026.',
    })
    const s = await sheet(mine.id)
    expect(s.clashes).toEqual([
      {
        itemId: theirs,
        title: 'Spain orders count store credit',
        summary: 'Orders in Spain include orders paid with store credit.',
        relation: null,
      },
    ])
    expect(s.readiness).toMatchObject({ state: 'clash', publishable: false })
    expect(s.canPublish).toBe(false)
    const refused = await publish(mine.id, mine.revision)
    expect(refused.statusCode).toBe(422)
    expect(refused.json<{ message: string }>().message).toMatch(
      /Say how this relates to “Spain orders count store credit” first/,
    )
    // An answer for an item it does not clash with is refused.
    expect(
      (
        await publish(mine.id, mine.revision, {
          relations: [{ itemId: 'itm_nothing0001', relation: 'unrelated' }],
        })
      ).statusCode,
    ).toBe(422)
    // "This replaces it": the new version names it, and publishing archives it.
    const done = await ok<Published>(
      publish(mine.id, mine.revision, { relations: [{ itemId: theirs, relation: 'replaces' }] }),
    )
    expect(done.proposal.state).toBe('accepted')
    expect(await served(theirs)).toBeNull()
    const relations = await client.query<{ relation: string; item: string }>(
      'select relation::text,item_id as item from proposal_relations where proposal_id=$1',
      [mine.id],
    )
    expect(relations.rows).toEqual([{ relation: 'replaces', item: theirs }])
    const [replaced] = (
      await client.query<{ replaces: string[] }>(
        `select array(select replaced_item_id from item_version_replaces r where r.version_id=p.item_version_id) as replaces
           from proposals p where p.id=$1`,
        [mine.id],
      )
    ).rows
    expect(replaced!.replaces).toEqual([theirs])
  })

  it('keeps both when they disagree, so agents get the conflict, and publishes the owner’s own suggestion', async () => {
    const window = {
      ...inMarket('denmark'),
      validity: { start: '2026-03-01', end: '2026-04-01' },
    }
    const theirs = await live({
      ...window,
      title: 'Spain March is normal',
      summary: 'Orders in Spain were normal in March 2026.',
    })
    const own = await submitted(
      { ...window, title: 'Spain March fell', summary: 'Orders in Spain fell in March 2026.' },
      'owner',
    )
    const s = await sheet(own.id)
    expect(s.clashes.map((c) => c.itemId)).toEqual([theirs])
    const done = await ok<Published>(
      publish(own.id, own.revision, { relations: [{ itemId: theirs, relation: 'disagrees' }] }),
    )
    expect(done.proposal.state).toBe('accepted')
    expect(await served(theirs)).toBe(1)
    const conflicts = await client.query<{ other: string }>(
      `select c.other_item_id as other from proposals p join item_version_conflicts c on c.version_id=p.item_version_id where p.id=$1`,
      [own.id],
    )
    expect(conflicts.rows).toEqual([{ other: theirs }])
  })

  it.each([
    ['replaces', 'whole', 'liechtenstein'],
    ['replaces', 'shared', 'albania'],
    ['disagrees', 'whole', 'serbia'],
    ['disagrees', 'shared', 'montenegro'],
  ] as const)(
    'publishes an answer of %s beside a %s edition lock',
    async (relation, mode, market) => {
      const scope = { ...inMarket(market), validity: { start: '2026-01-01', end: null } }
      const theirs = await live({
        ...scope,
        title: `${market} orders count store credit`,
        summary: `Orders in ${market} include orders paid with store credit.`,
      })
      const mine = await submitted({
        ...scope,
        title: `${market} orders leave out store credit`,
        summary: `Orders in ${market} leave out store credit from 1 November 2026.`,
      })
      const r = await besideEditionLock(url, mode, () =>
        publish(mine.id, mine.revision, { relations: [{ itemId: theirs, relation }] }),
      )
      expect(r.statusCode, r.body).toBe(200)
      expect(r.json<Published>().proposal.state).toBe('accepted')
    },
  )

  async function coAnswered(market: string) {
    const scope = { ...inMarket(market), validity: { start: '2026-01-01', end: null } }
    const a = await live({
      ...scope,
      title: `${market} orders count store credit`,
      summary: `Orders in ${market} include orders paid with store credit.`,
    })
    // About the same thing as the first, so the two clash: the owner says they are unrelated.
    const next = await submitted({
      ...scope,
      title: `${market} orders count gift cards`,
      summary: `Orders in ${market} include orders paid with gift cards, as with store credit.`,
    })
    await ok<Published>(
      publish(next.id, next.revision, { relations: [{ itemId: a, relation: 'unrelated' }] }),
    )
    return { scope, a, b: next.itemId! }
  }

  it('shows the live item an edit of one of two co-answered items now contradicts as a clash', async () => {
    const { scope, a, b } = await coAnswered('portugal')
    const edit = await submitted(
      {
        ...scope,
        title: 'portugal orders leave out store credit',
        summary: 'Orders in portugal leave out store credit.',
      },
      'author',
      a,
    )
    const s = await sheet(edit.id)
    expect(s.mode).toBe('edit')
    expect(s.clashes.map((c) => c.itemId)).toEqual([b])
    expect(s.readiness).toMatchObject({ state: 'clash', publishable: false })
    expect((await publish(edit.id, edit.revision)).statusCode).toBe(422)
  })

  it('finds no clash in an edit that only changes formatting, and finds it for a new item', async () => {
    const { scope, a, b } = await coAnswered('netherlands')
    const edit = await submitted(
      {
        ...scope,
        title: 'netherlands orders count store credit',
        summary: 'Orders in netherlands **include** orders paid with store credit.',
      },
      'author',
      a,
    )
    const s = await sheet(edit.id)
    expect(s.mode).toBe('edit')
    expect(s.clashes).toEqual([])
    expect(s.readiness).toMatchObject({ publishable: true })
    expect(s.readiness.state).not.toBe('clash')
    const fresh = await submitted({
      ...scope,
      title: 'netherlands orders leave out store credit',
      summary: 'Orders in netherlands leave out store credit from 1 November 2026.',
    })
    expect((await sheet(fresh.id)).clashes.map((c) => c.itemId).sort()).toEqual([a, b].sort())
  })

  it('finds no clash in an edit that only changes dates', async () => {
    const { scope, a } = await coAnswered('czechia')
    const edit = await submitted(
      {
        ...scope,
        validity: { start: '2026-01-01', end: '2027-01-01' },
        title: 'czechia orders count store credit',
        summary: 'Orders in czechia include orders paid with store credit.',
      },
      'author',
      a,
    )
    const s = await sheet(edit.id)
    expect(s.mode).toBe('edit')
    expect(s.clashes).toEqual([])
    expect(s.readiness).toMatchObject({ publishable: true })
    expect(s.readiness.state).not.toBe('clash')
  })

  it('shows a clash in an edit that changes dates and words', async () => {
    const { scope, a, b } = await coAnswered('greece')
    const edit = await submitted(
      {
        ...scope,
        validity: { start: '2026-01-01', end: '2027-01-01' },
        title: 'greece orders leave out store credit',
        summary: 'Orders in greece leave out store credit.',
      },
      'author',
      a,
    )
    const s = await sheet(edit.id)
    expect(s.clashes.map((c) => c.itemId)).toEqual([b])
    expect(s.readiness).toMatchObject({ state: 'clash', publishable: false })
  })
})

describe('a suggestion to archive', () => {
  it('archives the item, and its review still reads once it is archived', async () => {
    const itemId = await live({ title: 'Belgium orders lag a day', ...inMarket('belgium') })
    const proposal = await ok<ProposalRecord>(
      call('POST', `/items/${itemId}/retire-proposals`, 'author', {
        reason: 'The provider sends the files on time again.',
      }),
    )
    const before = await sheet(proposal.id)
    expect(before.mode).toBe('retire')
    expect(before.readiness).toMatchObject({ state: 'archive', publishable: true })
    await ok<Published>(publish(proposal.id, before.proposal.revision))
    expect(await served(itemId)).toBeNull()
    const after = await sheet(proposal.id)
    expect(after.mode).toBe('retire')
    expect(after.proposal.state).toBe('accepted')
    expect(after.canPublish).toBe(false)
  })
})

describe('what the review offers is what the service allows', () => {
  /** What the review page offers for a sheet: the domain's answer, from the sheet's own facts. */
  const offered = (s: ReviewSheet) =>
    reviewActions({
      mode: s.mode,
      withdrawn: s.withdrawn !== null,
      stale: s.standing === 'stale',
      clashes: s.clashes.filter((c) => c.relation === null).length,
      claimsToCheck: s.readiness.claimsToCheck,
      drafted: s.gapId !== null && s.writtenBy !== null,
    })

  it('offers no Return on a suggestion to archive, and the service refuses it', async () => {
    const itemId = await live({ title: 'Slovenia orders lag a day', ...inMarket('slovenia') })
    const proposal = await ok<ProposalRecord>(
      call('POST', `/items/${itemId}/retire-proposals`, 'author', {
        reason: 'The provider sends the files on time again.',
      }),
    )
    const s = await sheet(proposal.id)
    expect(offered(s).can).toEqual(['archive', 'close'])
    const refused = await call('POST', `/review/${proposal.id}/return`, 'owner', {
      revision: proposal.revision,
      note: 'Why now?',
    })
    expect(refused.statusCode).toBe(409)
    expect(refused.json<{ message: string }>().message).toMatch(/archived or closed, not returned/)
  })

  it('holds Publish for a clash with no answer exactly where the service refuses it', async () => {
    await live({
      title: 'Bulgaria orders count store credit',
      summary: 'Orders in Bulgaria include orders paid with store credit.',
      ...inMarket('bulgaria'),
    })
    const mine = await submitted({
      title: 'Bulgaria orders leave out store credit',
      summary: 'Orders in Bulgaria leave out store credit from 1 November 2026.',
      ...inMarket('bulgaria'),
    })
    const held = await sheet(mine.id)
    expect(mayDo(offered(held), 'publish')).toBe(false)
    expect(offered(held).blockedBy).toEqual({ publish: 'clash' })
    expect(held.canPublish).toBe(false)
    expect((await publish(mine.id, mine.revision)).statusCode).toBe(422)
    // A change with no clash is offered both, and goes out.
    const plain = await submitted({
      title: 'Luxembourg orders count gift cards',
      ...inMarket('luxembourg'),
    })
    const open = await sheet(plain.id)
    expect(offered(open).can).toEqual(['publish', 'return', 'close'])
    expect(mayDo(offered(open), 'publish')).toBe(open.canPublish)
    await ok<Published>(publish(plain.id, plain.revision))
  })
})

describe('a suggestion to archive taken back in the comments (P9c)', () => {
  const words = (text: string) => ({
    type: 'doc',
    content: [{ type: 'paragraph', content: [{ type: 'text', text }] }],
  })
  const comment = (proposal: string, who: Who, text: string, parentId?: string) =>
    ok<{ id: string; withdrew: boolean }>(
      call('POST', '/comments', who, {
        subject: `review:${proposal}`,
        body: words(text),
        ...(parentId ? { parentId } : {}),
      }),
    )
  const withdraw = (id: string, who: Who, withdrew = true) =>
    call('POST', `/comments/${id}/withdraw`, who, { withdrew })
  const thread = async (proposal: string, who: Who) =>
    (
      await ok<{
        threads: {
          withdrawable: boolean
          comments: {
            id: string
            withdrew: boolean
            replies: { id: string; withdrew: boolean }[]
          }[]
        }[]
      }>(call('GET', `/comments?subject=review:${proposal}`, who))
    ).threads[0]!
  const retirement = async (market: string) => {
    const itemId = await live({ title: `${market} orders lag a day`, ...inMarket(market) })
    const proposal = await ok<ProposalRecord>(
      call('POST', `/items/${itemId}/retire-proposals`, 'author', {
        reason: 'The provider sends the files on time again.',
      }),
    )
    return { itemId, proposal }
  }

  it('lets only its sender take it back with their own comment, while it waits, and keeps it with the owners', async () => {
    const { itemId, proposal } = await retirement('estonia')
    const ask = await comment(proposal.id, 'owner', 'Are the files really on time every day?')
    const answer = await comment(
      proposal.id,
      'author',
      "No: two days in January are still short. I'll suggest new dates instead.",
      ask.id,
    )
    expect((await thread(proposal.id, 'author')).withdrawable).toBe(true)
    expect((await thread(proposal.id, 'owner')).withdrawable).toBe(false)
    // Only the sender, and only with a comment of their own.
    expect((await withdraw(ask.id, 'owner')).statusCode).toBe(409)
    expect((await withdraw(ask.id, 'author')).statusCode).toBe(403)
    const marked = await ok<{ withdrew: boolean }>(withdraw(answer.id, 'author'))
    expect(marked.withdrew).toBe(true)
    // It stays with its owners, as their review says.
    const s = await sheet(proposal.id)
    expect(s.proposal.state).toMatch(/submitted|in_review/)
    expect(s.withdrawn).toMatchObject({
      commentId: answer.id,
      by: { personId: people.author, name: 'author' },
      quote: "No: two days in January are still short. I'll suggest new dates instead.",
    })
    expect(s.readiness).toMatchObject({
      state: 'withdrawn',
      ok: false,
      publishable: true,
      title: 'Withdrawn by author',
    })
    // Archive anyway is still open to the owner; the item is still served meanwhile.
    expect(s.canPublish).toBe(true)
    expect(await served(itemId)).toBe(1)
    // One comment holds the mark: marking another moves it, and the mark can be taken back.
    const again = await comment(proposal.id, 'author', 'To be clear: please close it.')
    await ok(withdraw(again.id, 'author'))
    const t = await thread(proposal.id, 'owner')
    const all = t.comments.flatMap((c) => [c, ...c.replies])
    expect(all.filter((c) => c.withdrew).map((c) => c.id)).toEqual([again.id])
    expect((await sheet(proposal.id)).withdrawn?.commentId).toBe(again.id)
    await ok(withdraw(again.id, 'author', false))
    expect((await sheet(proposal.id)).withdrawn).toBeNull()
    expect((await sheet(proposal.id)).readiness.state).toBe('archive')
    // Deleting the comment takes its mark with its words.
    await ok(withdraw(again.id, 'author'))
    await ok(call('DELETE', `/comments/${again.id}`, 'author'))
    expect((await sheet(proposal.id)).withdrawn).toBeNull()
    // The history log says who took it back, never the words.
    const { rows } = await client.query<{ action: string; details: object }>(
      `select action, details from audit_log where subject_type='proposal' and subject_id=$1
        and action in ('proposal.withdrawn','proposal.withdrawal_taken_back') order by seq`,
      [proposal.id],
    )
    expect(rows.map((r) => r.action)).toEqual([
      'proposal.withdrawn',
      'proposal.withdrawn',
      'proposal.withdrawal_taken_back',
      'proposal.withdrawn',
    ])
    expect(JSON.stringify(rows)).not.toContain('please close it')
  })

  it('refuses the mark on a suggestion that is no retirement, or that no longer waits', async () => {
    const edit = await submitted({ title: 'Malta orders', ...inMarket('malta') })
    const mine = await comment(edit.id, 'author', 'I take it back.')
    expect((await thread(edit.id, 'author')).withdrawable).toBe(false)
    expect((await withdraw(mine.id, 'author')).statusCode).toBe(409)
    // The database keeps the rule too, whoever writes.
    await expect(
      transaction(client, async () => {
        await client.query("select set_config('cl.person_id', $1, true)", [people.author])
        await client.query('update comments set withdrew_at=now() where id=$1', [mine.id])
      }),
    ).rejects.toThrow(/takes back only its writer's suggestion to archive/)
  })

  it('closes it as its owner: nothing changes, the Inbox says Closed, and Undo brings it back', async () => {
    const { itemId, proposal } = await retirement('cyprus')
    // Before its sender took it back, only with the owner's reason.
    const early = await call('POST', `/review/${proposal.id}/close`, 'owner', {
      revision: (await sheet(proposal.id)).proposal.revision,
    })
    expect(early.statusCode).toBe(422)
    expect(early.json<{ message: string }>().message).toBe(
      'Write why you close it. The reason is kept with the decision.',
    )
    const said = await comment(proposal.id, 'author', 'Please close it: the files are late again.')
    await ok(withdraw(said.id, 'author'))
    const s = await sheet(proposal.id)
    // Only an owner or an admin closes it; the sender cannot.
    expect(
      (
        await call('POST', `/review/${proposal.id}/close`, 'author', {
          revision: s.proposal.revision,
        })
      ).statusCode,
    ).toBe(403)
    const editions = async () =>
      Number((await client.query<{ n: string }>('select count(*) as n from editions')).rows[0]!.n)
    const before = await editions()
    const closed = await ok<{ proposal: { state: string }; undo: { token: string } }>(
      call('POST', `/review/${proposal.id}/close`, 'owner', { revision: s.proposal.revision }),
    )
    expect(closed.proposal.state).toBe('rejected')
    expect(closed.undo.token).toMatch(/^decision:/)
    // The context item stays live, and no edition was written.
    expect(await served(itemId)).toBe(1)
    expect(await editions()).toBe(before)
    const all = await feed('owner', 'all')
    expect(all.cards.find((c) => c.id === `proposal:${proposal.id}`)?.done?.outcome).toBe('Closed')
    // Once closed, the sender's mark stays as it was.
    expect((await thread(proposal.id, 'author')).withdrawable).toBe(false)
    expect((await withdraw(said.id, 'author', false)).statusCode).toBe(409)
    const { rows } = await client.query<{ action: string }>(
      `select action from audit_log where subject_type='proposal' and subject_id=$1 and action='proposal.closed'`,
      [proposal.id],
    )
    expect(rows).toHaveLength(1)
    // Undo: it waits again, still taken back.
    await ok(call('POST', '/decisions/undo', 'owner', { token: closed.undo.token }))
    const back = await sheet(proposal.id)
    expect(back.proposal.state).toBe('submitted')
    expect(back.withdrawn?.commentId).toBe(said.id)
    expect(await editions()).toBe(before)
    // Archive anyway: the owner disagrees, and archives it after all.
    await ok<Published>(publish(proposal.id, back.proposal.revision))
    expect(await served(itemId)).toBeNull()
  })
})

describe("Don't publish: an owner closes a new item or a change with a reason", () => {
  it('offers it beside Publish and Return, needs a reason, and tells its sender, until Undo', async () => {
    const p = await submitted({
      title: 'Payout journal holds partner payouts',
      ...inMarket('malta'),
    })
    const s = await sheet(p.id)
    expect(
      reviewActions({
        mode: s.mode,
        withdrawn: false,
        stale: false,
        clashes: 0,
        claimsToCheck: 0,
        drafted: false,
      }).can,
    ).toEqual(['publish', 'return', 'close'])
    const bare = await call('POST', `/review/${p.id}/close`, 'owner', { revision: p.revision })
    expect(bare.statusCode).toBe(422)
    expect(bare.json<{ message: string }>().message).toBe(
      "Write why you don't publish it. Its sender reads the reason.",
    )
    // Its sender withdraws it instead; only an owner or an admin closes it.
    expect(
      (
        await call('POST', `/review/${p.id}/close`, 'author', {
          revision: p.revision,
          reason: 'Not mine to close',
        })
      ).statusCode,
    ).toBe(403)
    const closed = await ok<{ proposal: { state: string }; undo: { token: string } }>(
      call('POST', `/review/${p.id}/close`, 'owner', {
        revision: p.revision,
        reason: 'The journal is not used for payouts.',
      }),
    )
    expect(closed.proposal.state).toBe('rejected')
    expect(await served(p.itemId!)).toBeNull()

    // The sender reads who closed it and why, under All, until they open it.
    const told = (await feed('author', 'all')).waiting.find((w) => w.proposalId === p.id)
    expect(told).toMatchObject({
      title: 'Payout journal holds partner payouts',
      returned: null,
      closed: { by: 'owner', reason: 'The journal is not used for payouts.', read: false },
    })
    await ok(call('POST', '/inbox/cards/read', 'author', { cards: [`closed:${p.id}`] }))
    const read = (await feed('author', 'all')).waiting.find((w) => w.proposalId === p.id)
    expect(read?.closed?.read).toBe(true)
    // The owner's Done row says Closed.
    const done = (await feed('owner', 'all')).cards.find((c) => c.id === `proposal:${p.id}`)
    expect(done?.done?.outcome).toBe('Closed')

    await ok(call('POST', '/decisions/undo', 'owner', { token: closed.undo.token }))
    const back = await ok<ProposalRecord>(call('GET', `/proposals/${p.id}`, 'author'))
    expect(back.state).toBe('submitted')
    expect(back.submittedAt).not.toBeNull()
    const waits = (await feed('author', 'all')).waiting.find((w) => w.proposalId === p.id)
    expect(waits?.closed).toBeNull()
  })

  it('lets an owner edit a waiting suggestion and publish it as itself, keeping its sender', async () => {
    const p = await submitted({ title: 'Settlement ledger closes late', ...inMarket('cyprus') })
    const edited = draft({
      title: 'Settlement ledger closes on the fifth working day',
      ...inMarket('cyprus'),
    })
    // Its sender cannot change it while it waits: they withdraw it first.
    const own = await call('POST', '/items/publish', 'author', { draft: edited, draftId: p.id })
    expect(own.statusCode).toBe(409)
    const published = await ok<{
      published: boolean
      itemId: string
      proposalId: string
      undo: { token: string }
    }>(call('POST', '/items/publish', 'owner', { draft: edited, draftId: p.id }))
    expect(published).toMatchObject({ published: true, proposalId: p.id, itemId: p.itemId })
    const after = await ok<ProposalRecord>(call('GET', `/proposals/${p.id}`, 'owner'))
    expect(after).toMatchObject({ state: 'accepted', proposerId: p.proposerId })
    expect(after.title).toBe('Settlement ledger closes on the fifth working day')
    // The version agents get names its writer and who edited it.
    const [version] = (
      await client.query<{ proposer: string; editor: string }>(
        `select v.proposer_id::text as proposer, v.edited_by::text as editor
           from item_version_service s join item_versions v on v.id=s.version_id
          where s.item_id=$1 and upper_inf(s.editions)`,
        [p.itemId],
      )
    ).rows
    expect(version).toEqual({ proposer: p.proposerId, editor: people.owner })
    // Taken back, so the next tests' items do not clash with this one.
    await ok(call('POST', '/decisions/undo', 'owner', { token: published.undo.token }))
  })
})

describe('what someone checked lately (P9c)', () => {
  type Activity = { entries: { what: string; itemId: string; title: string; on: string }[] }
  it('names the items whose version they checked last, newest first, three unless asked for more', async () => {
    const newest = await live({ title: 'Romania orders lag a day', ...inMarket('romania') })
    const lately = await ok<Activity>(call('GET', `/members/${people.owner}/activity`, 'author'))
    expect(lately.entries).toHaveLength(3)
    const [first] = lately.entries
    expect(first).toMatchObject({
      what: 'checked',
      itemId: newest,
      title: 'Romania orders lag a day',
    })
    // The day of the check, as the database keeps it.
    expect(first!.on).toMatch(/^\d{4}-\d{2}-\d{2}$/)
    const more = await ok<Activity>(
      call('GET', `/members/${people.owner}/activity?limit=20`, 'author'),
    )
    expect(more.entries.length).toBeGreaterThan(3)
    expect(more.entries.slice(0, 3)).toEqual(lately.entries)
    // The same items say who checked them in the library.
    for (const e of more.entries)
      expect(
        (
          await client.query<{ by: string }>(
            `select d.decided_by::text as by from decisions d
               join item_versions v on v.id=d.item_version_id
              where v.item_id=$1 and d.outcome='accept' order by d.decided_at desc limit 1`,
            [e.itemId],
          )
        ).rows[0]?.by,
      ).toBe(people.owner)
    // Someone who checked nothing has done nothing lately; someone unknown is not found.
    expect(
      await ok<Activity>(call('GET', `/members/${people.stranger}/activity`, 'author')),
    ).toEqual({ entries: [] })
    expect(
      (await call('GET', '/members/00000000-0000-4000-8000-00000000dead/activity', 'author'))
        .statusCode,
    ).toBe(404)
  })
})

describe('reading, publishing what was read, and undo (FR-226, FR-227)', () => {
  it('publishes only the plain changes the owner read, names the rest, and undoes all of them together', async () => {
    const a = await live({ title: 'Read one', ...inMarket('sweden') })
    const b = await live({ title: 'Read two', ...inMarket('finland') })
    const c = await live({ title: 'Not read', ...inMarket('germany') })
    const reworded = (title: string, market: string) => ({
      title,
      summary: 'Orders in Norway leave out the accounts our teams use to test the webshop.',
      ...inMarket(market),
    })
    const ra = await submitted(reworded('Read one', 'sweden'), 'author', a)
    const rb = await submitted(reworded('Read two', 'finland'), 'author', b)
    const rc = await submitted(reworded('Not read', 'germany'), 'author', c)
    // Opening is not reading.
    await ok(call('POST', '/inbox/cards/read', 'owner', { cards: [`proposal:${rc.id}`] }))
    expect((await sheet(rc.id)).read).toEqual({ opened: true, read: false })
    for (const p of [ra, rb])
      expect(
        await ok(call('POST', `/review/${p.id}/read`, 'owner', { itemVersionId: p.itemVersionId })),
      ).toEqual({ read: true })
    // A read counts for the version that was read only.
    expect(
      (await call('POST', `/review/${rc.id}/read`, 'owner', { itemVersionId: ra.itemVersionId }))
        .statusCode,
    ).toBe(409)
    // The Inbox says which suggestions the owner read, and which they only opened.
    const cards = (await feed()).cards
    const card = (id: string) => cards.find((c) => c.id === `proposal:${id}`)
    expect([ra, rb, rc].map((p) => card(p.id))).toMatchObject([
      { read: true, opened: true },
      { read: true, opened: true },
      { read: false, opened: true },
    ])
    const result = await ok<{
      published: { id: string }[]
      skipped: { id: string; code: string }[]
      undo: { token: string } | null
    }>(call('POST', '/review/publish-read', 'owner', { ids: [ra.id, rb.id, rc.id] }))
    expect(result.published.map((x) => x.id).sort()).toEqual([ra.id, rb.id].sort())
    expect(result.skipped).toEqual([
      { id: rc.id, code: 'not_read', message: expect.any(String) as unknown },
    ])
    expect([await served(a), await served(b)]).toEqual([2, 2])
    const undone = await ok<{ edition: string | null }>(
      call('POST', '/decisions/undo', 'owner', { token: result.undo!.token }),
    )
    expect(undone.edition).toEqual(expect.any(String))
    expect([await served(a), await served(b)]).toEqual([1, 1])
    const states = await client.query<{ state: string }>(
      'select state::text from proposals where id=any($1::uuid[]) order by id',
      [[ra.id, rb.id]],
    )
    expect(states.rows).toEqual([{ state: 'submitted' }, { state: 'submitted' }])
    const reason = await client.query<{ reason: string }>(
      'select reason::text from editions where label=$1',
      [undone.edition],
    )
    expect(reason.rows).toEqual([{ reason: 'decision_undone' }])
    // Waiting again, it can be published again, and that publish undone again.
    const again = await ok<Published>(publish(ra.id, (await sheet(ra.id)).proposal.revision))
    expect(await served(a)).toBe(2)
    await ok(call('POST', '/decisions/undo', 'owner', { token: again.undo.token }))
    expect(await served(a)).toBe(1)
  })

  it('leaves out a change that needs its own look, even when it was read', async () => {
    const itemId = await live({ title: 'New link', ...inMarket('france') })
    const p = await submitted(
      {
        title: 'New link',
        ...inMarket('france'),
        evidence: [
          {
            url: 'https://wiki.example/moved',
            quote: 'Test accounts are left out',
            date: '2026-10-03',
          },
        ],
      },
      'author',
      itemId,
    )
    await ok(call('POST', `/review/${p.id}/read`, 'owner', { itemVersionId: p.itemVersionId }))
    const result = await ok<{ published: unknown[]; skipped: { code: string }[] }>(
      call('POST', '/review/publish-read', 'owner', { ids: [p.id] }),
    )
    expect(result.published).toEqual([])
    expect(result.skipped.map((s) => s.code)).toEqual(['needs_care'])
  })

  it('undoes a new item’s publish, only for the person who decided, and only within the window', async () => {
    const p = await submitted({ title: 'Brand new', ...inMarket('italy') })
    const done = await ok<Published>(publish(p.id, p.revision))
    expect(await served(p.itemId!)).toBe(1)
    expect(
      (await call('POST', '/decisions/undo', 'admin', { token: done.undo.token })).statusCode,
    ).toBe(403)
    await ok(call('POST', '/decisions/undo', 'owner', { token: done.undo.token }))
    expect(await served(p.itemId!)).toBeNull()
    // Twice is once.
    expect(
      (await call('POST', '/decisions/undo', 'owner', { token: done.undo.token })).statusCode,
    ).toBe(409)
    // Too late: the window has passed.
    const late = await submitted({ title: 'Too late', ...inMarket('poland') })
    const decided = await ok<Published>(publish(late.id, late.revision))
    await client.query(
      `insert into settings_versions(key,version,value,reason)
       select 'limits.undo_seconds',max(version)+1,'0','test' from settings_versions where key='limits.undo_seconds'`,
    )
    try {
      expect(
        (await call('POST', '/decisions/undo', 'owner', { token: decided.undo.token })).statusCode,
      ).toBe(409)
    } finally {
      await client.query(
        `insert into settings_versions(key,version,value,reason)
         select 'limits.undo_seconds',max(version)+1,'15','test' from settings_versions where key='limits.undo_seconds'`,
      )
    }
  })

  it('says until when Undo is taken, in the window the admin set (#195)', async () => {
    // An admin sets the window to its least, 6 seconds: the offer ends 6 seconds after the decision,
    // when the row policies stop taking it.
    const windowOf = (seconds: number) =>
      client.query(
        `insert into settings_versions(key,version,value,reason)
         select 'limits.undo_seconds',max(version)+1,$1,'test' from settings_versions where key='limits.undo_seconds'`,
        [String(seconds)],
      )
    await windowOf(6)
    try {
      const p = await submitted({ title: 'Six seconds', ...inMarket('andorra') })
      const done = await ok<Published>(publish(p.id, p.revision))
      const [decision] = (
        await client.query<{ at: Date; until: Date }>(
          `select decided_at as at, cl_undo_until(decided_at) as until from decisions
            where proposal_id=$1 and outcome='accept'`,
          [p.id],
        )
      ).rows
      expect(Date.parse(done.undo.until!) - decision!.at.getTime()).toBe(6000)
      expect(done.undo.until).toBe(decision!.until.toISOString())
    } finally {
      await windowOf(15)
    }
  })

  it('returns a suggestion with a note as its first comment, and an undo sends it back to waiting', async () => {
    const p = await submitted({ title: 'Return me' })
    const returned = await ok<{ proposal: { state: string }; undo: { token: string } }>(
      call('POST', `/review/${p.id}/return`, 'owner', {
        revision: p.revision,
        note: 'Which markets does this cover?',
      }),
    )
    expect(returned.proposal.state).toBe('changes_requested')
    const { threads } = await ok<{
      threads: { comments: { returned: boolean; body: unknown }[] }[]
    }>(call('GET', `/comments?subject=review:${p.id}`, 'author'))
    expect(threads[0]!.comments[0]).toMatchObject({ returned: true })
    expect(JSON.stringify(threads[0]!.comments[0]!.body)).toContain(
      'Which markets does this cover?',
    )
    await ok(call('POST', '/decisions/undo', 'owner', { token: returned.undo.token }))
    const back = await ok<{ state: string }>(call('GET', `/proposals/${p.id}`, 'author'))
    expect(back.state).toBe('submitted')
  })

  it('keeps one Done row for a card, labelled by its newest decision', async () => {
    const p = await submitted({ title: 'Returned, then published', ...inMarket('austria') })
    const returned = await ok<{ proposal: { revision: number } }>(
      call('POST', `/review/${p.id}/return`, 'owner', {
        revision: p.revision,
        note: 'Which markets?',
      }),
    )
    const again = await ok<ProposalRecord>(
      call('POST', `/proposals/${p.id}/submit`, 'author', { revision: returned.proposal.revision }),
    )
    const published = await ok<Published>(publish(p.id, again.revision))
    const rows = (await feed('owner', 'all')).cards.filter((c) => c.id === `proposal:${p.id}`)
    expect(rows.map((c) => c.done?.outcome)).toEqual(['Published'])
    // Taken back, so the next tests' items do not clash with this one.
    await ok(call('POST', '/decisions/undo', 'owner', { token: published.undo.token }))
  })
})

describe('the Inbox (docs/product.md, section 5)', () => {
  let gapId = ''
  let feedbackId = ''
  let dueItem = ''

  beforeAll(async () => {
    const topic = await client.query<{ id: string }>(
      `insert into topics (key,area_id,metric_keys,value_keys,month)
       values ('finance|orders|spain|2026-10','finance','{metric:orders}','{val:market/spain}','2026-10-01') returning id::text`,
    )
    const gap = await client.query<{ id: string }>(
      `insert into gaps (topic_id,type,opened_by_case) values ($1,'missing',1) returning id::text`,
      [topic.rows[0]!.id],
    )
    gapId = gap.rows[0]!.id
    await client.query(
      `insert into gap_weekly_counts (gap_id,week,no_item_calls) values ($1,date_trunc('week', now() at time zone 'UTC')::date,9)`,
      [gapId],
    )
    const fb = await client.query<{ id: string }>(
      `insert into feedback (verdict,note,client_label,area_id) values ('unclear','Is this Germany only?','claude-code','finance') returning id::text`,
    )
    feedbackId = fb.rows[0]!.id
    dueItem = await liveOn('2026-01-15', {
      title: 'Due again',
      ...inMarket('austria'),
      validity: { start: '2026-01-01', end: null },
      reviewDate: '2026-02-01',
    })
  })

  it('groups the owner’s cards by need, and shows a member none of them', async () => {
    const f = await feed()
    const groups = f.groups.map((g) => g.group)
    expect(groups.slice(0, 3)).toEqual(['gap', 'flag', 'check'])
    expect(groups).toContain('suggestion')
    const gap = f.cards.find((c) => c.id === `gap:${gapId}`)
    expect(gap).toMatchObject({ group: 'gap', times: 9, draft: null, opened: false })
    // What agents asked about, and the month they asked about.
    expect(gap && 'title' in gap ? gap.title : '').toMatch(/^Orders in Spain, October 2026$/)
    expect(f.cards.find((c) => c.id === `feedback:${feedbackId}`)).toMatchObject({
      group: 'flag',
      verdict: 'unclear',
      note: 'Is this Germany only?',
      // A report with no answer it names says nothing about context.
      items: [],
      // The kind of agent that sent it, from its client's label when no answer is kept: never a person.
      by: null,
      agent: 'claude_code',
    })
    expect(f.cards.find((c) => c.id === `check:${dueItem}`)).toMatchObject({
      group: 'check',
      reason: 'date',
    })
    // Cards in the order of need.
    const firstSuggestion = f.cards.findIndex((c) => c.group === 'suggestion')
    expect(f.cards.findIndex((c) => c.group === 'gap')).toBeLessThan(firstSuggestion)
    const member = await feed('author')
    expect(member.cards).toEqual([])
  })

  it('draws how often agents found nothing, by week: a hidden week stays hidden, the total a floor', async () => {
    const topic = await client.query<{ id: string }>(
      `insert into topics (key,area_id,metric_keys,value_keys,month)
       values ('finance|orders|norway|2026-10','finance','{metric:orders}','{val:market/norway}','2026-10-01') returning id::text`,
    )
    // First seen on the Wednesday two weeks back, last seen yesterday.
    const [gap] = (
      await client.query<{ id: string; first: string; last: string; weeks: string[] }>(
        `with monday as (select date_trunc('week', now() at time zone 'UTC')::date as d)
         insert into gaps (topic_id,type,opened_by_case,first_seen,last_seen)
         select $1,'missing',1, d - 12, (now() at time zone 'UTC')::date - 1 from monday
         returning id::text, first_seen::text as first, last_seen::text as last,
                   (select array[(d - 14)::text, (d - 7)::text, d::text] from monday) as weeks`,
        [topic.rows[0]!.id],
      )
    ).rows
    const [two, one, now] = gap!.weeks
    // 3 calls two weeks back (4 reports, 1 of them a person's), 12 last week, and this week only
    // people, which are not agents' calls.
    await client.query(
      `insert into gap_weekly_counts (gap_id,week,reports,human_reports,no_item_calls)
       values ($1,$2,4,1,0), ($1,$3,0,0,12), ($1,$4,2,2,0)`,
      [gap!.id, two, one, now],
    )
    try {
      const card = (await feed()).cards.find((c) => c.id === `gap:${gap!.id}`)
      expect(card).toMatchObject({
        times: 0,
        told: 2,
        firstSeen: gap!.first,
        lastSeen: gap!.last,
        weeks: [
          { week: two, calls: null },
          { week: one, calls: 12 },
          { week: now, calls: 0 },
        ],
        // 15 in all would give the hidden 3 away: 12 is a floor.
        total: { calls: 12, atLeast: true },
      })
    } finally {
      await client.query('delete from gap_weekly_counts where gap_id=$1', [gap!.id])
      await client.query('delete from gaps where id=$1', [gap!.id])
    }
  })

  it('names the context the reported answer gave, as agents got it, never a suggestion’s newer text', async () => {
    const itemId = await live({ title: 'Hungary orders lag a day', ...inMarket('hungary') })
    // A suggestion waits to retitle it; agents still get the published version.
    await submitted(
      { title: 'Hungary orders lag two days', ...inMarket('hungary') },
      'author',
      itemId,
    )
    const fb = await transaction(client, async () => {
      await client.query('select cl_ensure_delivery_partitions(2)')
      const [delivery] = (
        await client.query<{ id: string }>(
          `insert into deliveries (client_label, caller, edition_seq, overlay_seq, tool_schema_digest, scope, status, delivered, app_family)
           select 'claude-code', 'agent', seq, 0, 'test', '{}'::jsonb, 'matched', $1::jsonb, 'cursor' from live_edition
           returning id::text`,
          [JSON.stringify([{ id: itemId, v: 1, rank: 1, label: 'Hungary orders lag a day' }])],
        )
      ).rows
      return (
        await client.query<{ id: string }>(
          `insert into feedback (delivery_id, verdict, note, client_label, area_id)
           values ($1, 'wrong', null, 'claude-code', 'finance') returning id::text`,
          [delivery!.id],
        )
      ).rows[0]!.id
    })
    expect((await feed()).cards.find((c) => c.id === `feedback:${fb}`)).toMatchObject({
      group: 'flag',
      verdict: 'wrong',
      items: [{ id: itemId, title: 'Hungary orders lag a day' }],
      // The kind of agent the answer went to, as it was recorded then, over its client's label.
      agent: 'cursor',
    })
    // A report that names the item itself shows that item, by its published title (finding 5).
    const named = await transaction(
      client,
      async () =>
        (
          await client.query<{ id: string }>(
            `insert into feedback (verdict, client_label, area_id, item_id)
           values ('wrong', 'claude-code', 'finance', $1) returning id::text`,
            [itemId],
          )
        ).rows[0]!.id,
    )
    expect((await feed()).cards.find((c) => c.id === `feedback:${named}`)).toMatchObject({
      items: [{ id: itemId, title: 'Hungary orders lag a day' }],
    })
  })

  it('marks cards opened for the person only', async () => {
    await ok(
      call('POST', '/inbox/cards/read', 'owner', {
        cards: [`gap:${gapId}`, `feedback:${feedbackId}`],
      }),
    )
    const f = await feed()
    expect(f.cards.find((c) => c.id === `gap:${gapId}`)?.opened).toBe(true)
    expect((await feed('admin')).cards.find((c) => c.id === `gap:${gapId}`)?.opened).toBe(false)
  })

  it('closes a report that is not a problem for every owner, and undoes it', async () => {
    const decided = await ok<{ undo: { token: string } }>(
      call('POST', '/inbox/cards/decide', 'owner', {
        card: `feedback:${feedbackId}`,
        action: 'not_a_problem',
      }),
    )
    expect(
      (await feed('admin')).cards.find((c) => c.id === `feedback:${feedbackId}`),
    ).toBeUndefined()
    const all = await feed('owner', 'all')
    expect(all.cards.find((c) => c.id === `feedback:${feedbackId}`)?.done).toMatchObject({
      outcome: 'Not a problem',
    })
    // A member decides no card.
    expect(
      (
        await call('POST', '/inbox/cards/decide', 'author', {
          card: `feedback:${feedbackId}`,
          action: 'not_a_problem',
        })
      ).statusCode,
    ).toBe(403)
    await ok(call('POST', '/decisions/undo', 'owner', { token: decided.undo.token }))
    expect((await feed()).cards.find((c) => c.id === `feedback:${feedbackId}`)).toBeDefined()
  })

  it('says a Nothing written yet card is not something we write down, and undoes it', async () => {
    const decided = await ok<{ undo: { token: string; until: string | null } }>(
      call('POST', '/inbox/cards/decide', 'owner', { card: `gap:${gapId}`, action: 'not_written' }),
    )
    // Opening a gap again is anyone's who owns its domain, at any time: the offer has no end.
    expect(decided.undo).toEqual({ token: `gap:${gapId}`, until: null })
    const status = async () =>
      (await client.query<{ status: string }>('select status::text from gaps where id=$1', [gapId]))
        .rows[0]!.status
    expect(await status()).toBe('wont_fix')
    await ok(call('POST', '/decisions/undo', 'owner', { token: decided.undo.token }))
    expect(await status()).toBe('open')
    // A card that does not offer that decision.
    expect(
      (
        await call('POST', '/inbox/cards/decide', 'owner', {
          card: `gap:${gapId}`,
          action: 'still_true',
        })
      ).statusCode,
    ).toBe(422)
  })

  it('checks a due item as still true and archives one, each with an undo', async () => {
    const checked = await ok<{ edition: string | null; undo: { token: string } }>(
      call('POST', '/inbox/cards/decide', 'owner', {
        card: `check:${dueItem}`,
        action: 'still_true',
      }),
    )
    expect(checked.edition).toEqual(expect.any(String))
    expect(await served(dueItem)).toBe(2)
    await ok(call('POST', '/decisions/undo', 'owner', { token: checked.undo.token }))
    expect(await served(dueItem)).toBe(1)
    const archived = await ok<{ undo: { token: string } }>(
      call('POST', '/inbox/cards/decide', 'owner', { card: `check:${dueItem}`, action: 'archive' }),
    )
    expect(await served(dueItem)).toBeNull()
    await ok(call('POST', '/decisions/undo', 'owner', { token: archived.undo.token }))
    expect(await served(dueItem)).toBe(1)
  })

  it('makes a Needs a recheck card of each item Context counts as due', async () => {
    const guide = await liveOn('2026-01-15', {
      kind: 'guide',
      title: 'Orders in Cyprus in January',
      ...inMarket('cyprus'),
      validity: { start: '2026-01-01', end: null },
      reviewDate: '2026-02-01',
    })
    const { items } = await ok<{
      items: { id: string; kind: string; areaId: string; status: string; trust: string }[]
    }>(call('GET', '/library', 'owner'))
    const due = items.filter(
      (i) => i.areaId === 'finance' && i.status !== 'retired' && i.trust === 'needs_check',
    )
    expect(items.find((i) => i.id === guide)).toMatchObject({ trust: 'needs_check' })
    const f = await feed()
    const checks = f.cards.flatMap((c) => (c.group === 'check' ? [c.itemId] : []))
    expect(checks.sort()).toEqual(due.map((i) => i.id).sort())
    expect(f.groups.find((g) => g.group === 'check')?.count).toBe(due.length)
  })

  it('lets an admin who owns no domain check a due item as still true, as Confirm again does', async () => {
    const checked = await ok<{ undo: { token: string } }>(
      call('POST', '/inbox/cards/decide', 'admin', {
        card: `check:${dueItem}`,
        action: 'still_true',
      }),
    )
    // The check is a version of its own, served from now on.
    expect(await served(dueItem)).toBeGreaterThan(1)
    await ok(call('POST', '/decisions/undo', 'admin', { token: checked.undo.token }))
    expect(await served(dueItem)).toBe(1)
  })

  it('lists what the person sent that waits on an owner, under All', async () => {
    const mine = await submitted({ title: 'Waiting on Finance' })
    const all = await feed('author', 'all')
    expect(all.waiting.find((w) => w.proposalId === mine.id)).toMatchObject({
      title: 'Waiting on Finance',
      areaId: 'finance',
    })
    expect(all.groups.find((g) => g.group === 'waiting')?.count).toBeGreaterThan(0)
  })

  it('hides counts from agents under the minimum, and never names who asked', async () => {
    const f = await feed()
    for (const value of [f.week.asked, f.week.found, f.week.nothing])
      expect(value === null || value === 0 || value >= 5).toBe(true)
    expect(JSON.stringify(f.week)).not.toMatch(/claude-code/)
  })

  it('says an agent asked today, which the week of 7 full days leaves out', async () => {
    // The database's own day, where calls can be stored: the day the first agent connects.
    const [days] = (
      await client.query<{ day: string; next: string }>(
        `select (now() at time zone 'UTC')::date::text as day,
                ((now() at time zone 'UTC')::date + 1)::text as next`,
      )
    ).rows
    today = days!.day
    try {
      // Nothing was asked in the 7 days before it, so the week alone would say nobody asked.
      expect((await feed()).week).toMatchObject({ asked: 0, askedToday: false })
      await transaction(client, async () => {
        await client.query('select cl_ensure_delivery_partitions(2)')
        const [topic] = (
          await client.query<{ id: string }>(
            `insert into topics (key, area_id, metric_keys, value_keys, month)
             values ('test|metric:asked_today', 'finance', '{metric:asked_today}', '{}',
                     date_trunc('month', $1::date)::date)
             returning id`,
            [today],
          )
        ).rows
        await client.query(
          `insert into deliveries (delivered_hour, client_label, caller, edition_seq, overlay_seq,
                                   tool_schema_digest, topic_id, scope, status, answer_state, delivered)
           select $1::date + interval '12 hours', 'claude-code', 'agent', seq, 0, 'test', $2,
                  '{}'::jsonb, 'no_match', 'missing', '[]'::jsonb from live_edition`,
          [today, topic!.id],
        )
      })
      // The count is still the 7 full days', and the line can say agents asked today.
      expect((await feed()).week).toMatchObject({ asked: 0, askedToday: true })
      expect((await feed('author')).week.askedToday).toBe(true)
      // The day after, the call is in the week, under the minimum: a floor, not nothing.
      today = days!.next
      expect((await feed()).week).toMatchObject({ asked: null, askedToday: false })
    } finally {
      today = '2026-10-08'
    }
  })
})

describe('the setup checklist (FR-816)', () => {
  it('reads each step from what exists, and Ask marks only that it was used and when', async () => {
    const before = await ok<{ steps: { id: string; done: boolean }[]; done: boolean }>(
      call('GET', '/setup', 'admin'),
    )
    expect(before.steps.map((s) => s.id)).toEqual(['definitions', 'ask', 'fact', 'agent'])
    // Items are published, but nobody asked since: writing is done only once it is asked again.
    expect(before.steps.find((s) => s.id === 'fact')?.done).toBe(false)
    expect(before.steps.find((s) => s.id === 'ask')?.done).toBe(false)
    const asked = await call('POST', '/ask/lookup', 'author', {
      question: 'Why did orders drop in Norway?',
    })
    expect(asked.statusCode, asked.body).toBe(200)
    const after = await ok<{ steps: { id: string; done: boolean }[] }>(
      call('GET', '/setup', 'author'),
    )
    expect(after.steps.find((s) => s.id === 'ask')?.done).toBe(true)
    expect(after.steps.find((s) => s.id === 'fact')?.done).toBe(true)
    const marks = await client.query('select * from setup_marks')
    expect(Object.keys(marks.rows[0] as object).sort()).toEqual(['done_at', 'step'])
  })

  it('counts a question asked before the first item as not asked again', async () => {
    await client.query("update setup_marks set done_at = '2000-01-01' where step = 'ask'")
    try {
      const steps = await ok<{ steps: { id: string; done: boolean }[] }>(
        call('GET', '/setup', 'admin'),
      )
      expect(steps.steps.find((s) => s.id === 'ask')?.done).toBe(true)
      expect(steps.steps.find((s) => s.id === 'fact')?.done).toBe(false)
    } finally {
      await client.query("update setup_marks set done_at = now() where step = 'ask'")
    }
  })
})

describe('row security and guards of what the Inbox and undo keep', () => {
  /** Runs work as a person through the API role, then rolls it back. */
  async function as<T>(
    who: Who,
    work: () => Promise<T>,
    setup?: () => Promise<unknown>,
  ): Promise<T> {
    await client.query('begin')
    try {
      await setup?.()
      await client.query(`set local role ${identifier(localRoles.api)}`)
      await client.query("select set_config('cl.person_id', $1, true)", [people[who]])
      return await work()
    } finally {
      await client.query('rollback')
    }
  }
  const q = (sql: string, values: unknown[] = []) => client.query(sql, values)
  /** The undo window closed, for the transaction only. */
  const noWindow = () =>
    q(`insert into settings_versions(key,version,value,reason)
       select 'limits.undo_seconds',max(version)+1,'0','test' from settings_versions where key='limits.undo_seconds'`)
  let decision = ''
  let proposal = ''

  beforeAll(async () => {
    const p = await submitted({ title: 'Guarded', ...inMarket('ireland') })
    await ok<Published>(publish(p.id, p.revision))
    proposal = p.id
    decision = (
      await client.query<{ id: string }>(
        "select id::text from decisions where proposal_id=$1 and outcome='accept'",
        [p.id],
      )
    ).rows[0]!.id
  })

  it('keeps which cards a person opened to that person', async () => {
    await as('owner', async () => {
      await q("insert into card_reads (person_id,card) values ($1,'gap:one')", [people.owner])
      await expect(
        q("insert into card_reads (person_id,card) values ($1,'gap:one')", [people.author]),
      ).rejects.toThrow(/row-level security/)
    })
    await q("insert into card_reads (person_id,card) values ($1,'gap:theirs')", [people.author])
    expect(
      (await as('owner', () => q('select * from card_reads where person_id<>$1', [people.owner])))
        .rows,
    ).toEqual([])
    await expect(
      as('author', () =>
        q("insert into card_reads (person_id,card) values ($1,'not a card')", [people.author]),
      ),
    ).rejects.toThrow(/card_reads_card_check/)
  })

  it('lets an owner or an admin close a card, as themselves, and only its closer open it again in the window', async () => {
    const close = (by: Who) =>
      q(
        "insert into card_states (card,area_id,state,decided_by) values ('feedback:x','finance','closed',$1)",
        [people[by]],
      )
    await expect(as('author', () => close('author'))).rejects.toThrow(/row-level security/)
    await expect(as('owner', () => close('admin'))).rejects.toThrow(/row-level security/)
    expect(await as('owner', async () => (await close('owner')).rowCount)).toBe(1)
    await close('owner')
    try {
      expect((await as('author', () => q('select * from card_states'))).rows).toEqual([])
      expect((await as('admin', () => q('select card from card_states'))).rows).toEqual([
        { card: 'feedback:x' },
      ])
      expect((await as('admin', () => q('delete from card_states'))).rowCount).toBe(0)
      await expect(as('owner', () => q("update card_states set state='closed'"))).rejects.toThrow(
        /permission denied/,
      )
      expect((await as('owner', () => q('delete from card_states'), noWindow)).rowCount).toBe(0)
      expect((await as('owner', () => q('delete from card_states'))).rowCount).toBe(1)
    } finally {
      await client.query('delete from card_states')
    }
  })

  it('records an undo only by the decision’s maker, in the window, and keeps it', async () => {
    const undo = (by: Who) =>
      q('insert into decision_undos (decision_id,undone_by) values ($1,$2)', [decision, people[by]])
    await expect(as('admin', () => undo('admin'))).rejects.toThrow(/row-level security/)
    await expect(as('admin', () => undo('owner'))).rejects.toThrow(/row-level security/)
    await expect(as('owner', () => undo('owner'), noWindow)).rejects.toThrow(/row-level security/)
    await as('owner', async () => {
      await undo('owner')
      await expect(q('delete from decision_undos')).rejects.toThrow(
        /permission denied|append-only|forbid/,
      )
    })
  })

  it('opens a published suggestion again only with its undo, and decides a version again only in a new round', async () => {
    await expect(
      transaction(client, () =>
        q("update proposals set state='submitted', closed_at=null where id=$1", [proposal]),
      ),
    ).rejects.toThrow(/reopens only when its decision is undone/)
    await expect(
      transaction(client, () =>
        q(
          `insert into decisions (proposal_id,item_version_id,area_id,decided_by,capacity,outcome,reason)
           select proposal_id,item_version_id,area_id,decided_by,capacity,outcome,'Again' from decisions where id=$1`,
          [decision],
        ),
      ),
    ).rejects.toThrow(/decisions_once_item/)
  })

  it('names a setup step only, never who or what', async () => {
    await expect(
      transaction(client, () => q("insert into setup_marks (step) values ('fact')")),
    ).rejects.toThrow(/setup_marks_step_check/)
  })
})

describe('named reports from Ask (FR-622)', () => {
  let item = ''
  let due = ''
  const asked = 'Do Latvia orders include gift cards?'
  const send = (who: Who, input: object) => call('POST', '/reports', who, input)
  const mine = async (who: Who) => (await ok<MyReports>(call('GET', '/reports/mine', who))).reports
  const card = async (id: string, who: Who = 'owner', tab: 'needs' | 'all' = 'needs') =>
    (await feed(who, tab)).cards.find((c) => c.id === `report:${id}`)

  beforeAll(async () => {
    item = await live({ title: 'Latvia orders count gift cards', ...inMarket('latvia') })
    due = await liveOn('2026-01-15', {
      title: 'Lithuania orders lag a day',
      ...inMarket('lithuania'),
      validity: { start: '2026-01-01', end: null },
      reviewDate: '2026-02-01',
    })
  })

  it('files a report on its item for the owners, with who sent it, and keeps it from everyone else', async () => {
    const report = await ok<SentReport>(
      send('author', {
        question: asked,
        itemId: item,
        part: 'item',
        what: 'Gift cards are paid out separately since October.',
        correction: 'Latvia orders leave gift cards out.',
        link: 'https://wiki.example/latvia',
      }),
    )
    expect(Object.keys(report).sort()).toEqual(['at', 'id', 'suggestion'])
    expect((await mine('author')).find((r) => r.id === report.id)).toMatchObject({
      question: asked,
      itemId: item,
      part: 'item',
      outcome: null,
    })
    expect(await card(report.id)).toMatchObject({
      group: 'flag',
      source: 'ask',
      areaId: 'finance',
      by: people.author,
      verdict: 'wrong',
      note: 'Gift cards are paid out separately since October.',
      question: asked,
      correction: 'Latvia orders leave gift cards out.',
      link: 'https://wiki.example/latvia',
      suggestion: report.suggestion,
      items: [{ id: item, title: 'Latvia orders count gift cards' }],
      done: null,
      // A person's report names the person, never an agent.
      agent: null,
    })
    expect(await card(report.id, 'admin')).toBeDefined()
    // Nobody else sees it: not a member's Inbox, not their reports, not by a query of their own.
    expect(await card(report.id, 'stranger')).toBeUndefined()
    expect((await mine('author')).map((r) => r.id)).toContain(report.id)
    expect((await mine('stranger')).map((r) => r.id)).not.toContain(report.id)
    expect((await mine('owner')).map((r) => r.id)).not.toContain(report.id)
    await client.query('begin')
    try {
      await client.query(`set local role ${identifier(localRoles.api)}`)
      await client.query("select set_config('cl.person_id', $1, true)", [people.stranger])
      expect((await client.query('select * from reports where id=$1', [report.id])).rows).toEqual(
        [],
      )
      expect((await client.query('select * from cl_report_outcome($1)', [report.id])).rows).toEqual(
        [],
      )
      // Nobody sends one as someone else, or changes one.
      await expect(
        client.query(
          `insert into reports (person_id,area_id,item_id,part,question,what)
           values ($1,'finance',$2,'item','Q','W')`,
          [people.author, item],
        ),
      ).rejects.toThrow(/row-level security/)
    } finally {
      await client.query('rollback')
    }
    await expect(
      client.query("update reports set what='changed' where id=$1", [report.id]),
    ).rejects.toThrow()
  })

  it('sends the right words for an item to its owners as a suggestion, which its card leads to while it waits', async () => {
    const words = 'Latvia orders leave gift cards out since 1 October 2026.'
    const what = 'They stopped counting gift cards in October.'
    const before = await served(item)
    const report = await ok<SentReport>(
      send('member', { question: asked, itemId: item, part: 'item', what, correction: words }),
    )
    expect(report.suggestion).toMatch(/^[0-9a-f-]{36}$/)
    const proposal = await ok<ProposalRecord>(
      call('GET', `/proposals/${report.suggestion}`, 'member'),
    )
    expect(proposal).toMatchObject({
      itemId: item,
      action: 'change',
      state: 'submitted',
      reason: what,
    })
    expect(proposal.draft).toMatchObject({
      summary: words,
      title: 'Latvia orders count gift cards',
    })
    // It waits like any other suggestion: in the owner's Inbox, and under the sender's own.
    expect((await feed('owner')).cards.map((c) => c.id)).toContain(`proposal:${proposal.id}`)
    expect((await feed('member', 'all')).waiting.map((w) => w.proposalId)).toContain(proposal.id)
    expect(await card(report.id)).toMatchObject({ correction: words, suggestion: proposal.id })
    // Agents keep the item as it is until an owner publishes it.
    expect(await served(item)).toBe(before)
    // Nobody names a suggestion of someone else's on their report.
    await client.query('begin')
    try {
      await client.query(`set local role ${identifier(localRoles.api)}`)
      await client.query("select set_config('cl.person_id', $1, true)", [people.stranger])
      await expect(
        client.query(
          `insert into reports (person_id,area_id,item_id,part,question,what,correction,proposal_id)
           values (cl_person(),'finance',$1,'item','Q','W','C',$2)`,
          [item, proposal.id],
        ),
      ).rejects.toThrow(/row-level security/)
    } finally {
      await client.query('rollback')
    }
    // Words that are the item's already, or longer than a summary, make no suggestion.
    const same = await ok<SentReport>(
      send('member', {
        question: asked,
        itemId: item,
        part: 'item',
        what,
        correction: draft().summary,
      }),
    )
    expect(same.suggestion).toBeNull()
    const reports = (await mine('member')).length
    const long = await send('member', {
      question: asked,
      itemId: item,
      part: 'item',
      what,
      correction: 'word '.repeat(80),
    })
    expect(long.statusCode).toBe(400)
    expect((await mine('member')).length).toBe(reports)
    // Once an owner decides it, the card no longer leads to it.
    await ok<Published>(publish(proposal.id, (await sheet(proposal.id)).proposal.revision))
    expect(await card(report.id, 'owner', 'all')).toMatchObject({ suggestion: null })
  })

  it('files the report with its right words when what is wrong is too long or names a person', async () => {
    const words = 'Latvia orders leave gift cards out, as of 1 October 2026.'
    const long = await ok<SentReport>(
      send('member', {
        question: asked,
        itemId: item,
        part: 'item',
        what: 'x'.repeat(900),
        correction: words,
      }),
    )
    expect(long.suggestion).toMatch(/^[0-9a-f-]{36}$/)
    const proposal = await ok<ProposalRecord>(
      call('GET', `/proposals/${long.suggestion}`, 'member'),
    )
    expect(proposal.reason).toBeNull()
    expect(proposal.draft.summary).toBe(words)
    const named = await ok<SentReport>(
      send('member', {
        question: asked,
        itemId: item,
        part: 'item',
        what: 'Ask someone@example.com, they know.',
        correction: 'Latvia orders leave gift cards out, from October.',
      }),
    )
    expect(named.suggestion).toMatch(/^[0-9a-f-]{36}$/)
  })

  it('refuses an email address in the right words in words for that field, and files nothing', async () => {
    const before = (await mine('stranger')).length
    const refused = await send('stranger', {
      question: asked,
      itemId: item,
      part: 'item',
      what: 'Gift cards are left out.',
      correction: 'Latvia orders leave gift cards out, ask someone@example.com.',
    })
    expect(refused.statusCode).toBe(422)
    expect(refused.json<{ message: string }>().message).toBe(
      'Take the email address, phone number or secret out of the right words.',
    )
    expect((await mine('stranger')).length).toBe(before)
  })

  it('takes right words for an item whose live version replaced another item', async () => {
    const old = await live({ title: 'Monaco orders count vouchers', ...inMarket('monaco') })
    const replacer = await live({
      title: 'Monaco orders count credits',
      ...inMarket('monaco'),
      replaces: [old],
    })
    const report = await ok<SentReport>(
      send('stranger', {
        question: asked,
        itemId: replacer,
        part: 'item',
        what: 'Credits are not counted.',
        correction: 'Monaco orders leave credits out.',
      }),
    )
    expect(report.suggestion).toMatch(/^[0-9a-f-]{36}$/)
    const proposal = await ok<ProposalRecord>(
      call('GET', `/proposals/${report.suggestion}`, 'stranger'),
    )
    expect(proposal.draft.replaces ?? []).toEqual([])
  })

  it('refuses a report that names its own suggestion on a different item', async () => {
    const report = await ok<SentReport>(
      send('stranger', {
        question: asked,
        itemId: item,
        part: 'item',
        what: 'Gift cards are left out.',
        correction: 'Latvia orders leave gift cards out entirely.',
      }),
    )
    await client.query('begin')
    try {
      await client.query(`set local role ${identifier(localRoles.api)}`)
      await client.query("select set_config('cl.person_id', $1, true)", [people.stranger])
      await expect(
        client.query(
          `insert into reports (person_id,area_id,item_id,part,question,what,correction,proposal_id)
           values (cl_person(),'finance',$1,'item','Q','W','C',$2)`,
          [due, report.suggestion],
        ),
      ).rejects.toThrow(/row-level security/)
    } finally {
      await client.query('rollback')
    }
  })

  it('tells its sender what the owners did: closed as not a problem, undone, then the item checked again', async () => {
    const report = await ok<SentReport>(
      send('author', {
        question: 'Why are Lithuania orders short?',
        itemId: due,
        part: 'answer',
        what: 'It says a day, it is two now.',
      }),
    )
    const closed = await ok<{ undo: { token: string } }>(
      call('POST', '/inbox/cards/decide', 'owner', {
        card: `report:${report.id}`,
        action: 'not_a_problem',
      }),
    )
    expect((await mine('author')).find((r) => r.id === report.id)?.outcome?.kind).toBe(
      'not_a_problem',
    )
    expect(await card(report.id)).toBeUndefined()
    expect((await card(report.id, 'owner', 'all'))?.done).toMatchObject({
      outcome: 'Not a problem',
    })
    await ok(call('POST', '/decisions/undo', 'owner', { token: closed.undo.token }))
    expect((await mine('author')).find((r) => r.id === report.id)?.outcome).toBeNull()
    expect(await card(report.id)).toBeDefined()
    // The owner checks the item again instead: that is what the sender reads back.
    await ok(
      call('POST', '/inbox/cards/decide', 'owner', { card: `check:${due}`, action: 'still_true' }),
    )
    expect((await mine('author')).find((r) => r.id === report.id)?.outcome?.kind).toBe('checked')
    expect((await card(report.id, 'owner', 'all'))?.done).toMatchObject({ outcome: 'Checked' })
  })

  it('refuses a report on an item that does not exist, and a link that is not a web address', async () => {
    const base = { question: asked, itemId: item, part: 'item', what: 'Wrong.' }
    expect((await send('author', { ...base, itemId: 'itm_notthere1' })).statusCode).toBe(404)
    expect(
      (await send('author', { ...base, link: 'javascript:alert(1)' })).statusCode,
    ).toBeGreaterThanOrEqual(400)
    expect((await send('author', { ...base, what: '   ' })).statusCode).toBeGreaterThanOrEqual(400)
  })
})
