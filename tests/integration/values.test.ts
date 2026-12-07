import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { Catalogue } from '../../src/contract/catalogue.ts'
import type { PublishItemResult } from '../../src/contract/context.ts'
import type { Feed, NamesDecision, NamesRead } from '../../src/contract/inbox.ts'
import type { ProposalRecord } from '../../src/contract/proposals.ts'
import type { ReviewSheet } from '../../src/contract/review-path.ts'
import type {
  AddValuesResult,
  ChangeValueResult,
  DecideValuesResult,
  HeldValues,
  MergeValuesResult,
  ValuePage,
  WaitingValues,
} from '../../src/contract/values.ts'
import type { Draft } from '../../src/domain/draft.ts'
import type { Vocabulary } from '../../src/domain/item.ts'
import { buildApp } from '../../src/server/app.ts'
import { UTC_CALENDAR } from '../../src/domain/dates.ts'
import { createToolService } from '../../src/server/mcp/service.ts'
import { loadLiveBundle } from '../../src/server/modules/editions/index.ts'
import { systemClock } from '../../src/server/clock.ts'
import { createLogger } from '../../src/server/observability/logger.ts'
import { idleJobs } from '../server/idle-jobs.ts'
import { foundation, people } from './fixtures.ts'
import { apiDatabase, testDatabase, transaction } from './support.ts'

/*
  Values people write (values without figures, V1), on the real service and PostgreSQL 18, on a
  workspace that has none, as a real install has: a writer adds one in "Applies to" and it is
  published with the item; anyone adds some in Definitions, and an owner of the dimension's domain
  or an admin publishes them, at once or from the Names card. `owner` owns Finance, `stranger`
  owns Marketing, `admin` is an administrator and `author` a member. Market has no domain, Channel
  is Marketing's, and Order date holds dates.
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
const refused = async (
  response: Promise<{ statusCode: number; body: string; json: <U>() => U }>,
  status = 422,
) => {
  const r = await response
  expect(r.statusCode, r.body).toBe(status)
  return r.json<{ message: string }>().message
}

beforeAll(async () => {
  await foundation(client)
  await transaction(client, async () => {
    await client.query(
      "insert into area_assignments (area_id,person_id,role) values ('marketing',$1,'owner')",
      [people.stranger],
    )
    await client.query(
      `insert into vocab_terms(key,kind) values ('dim:channel','dimension'),('dim:order_date','dimension');
       insert into definitions (ref,connector_id,kind,name,change_mark,value_type) values
         ('demo:orders.market','demo','dimension','orders.market','1','string'),
         ('demo:orders.channel','demo','dimension','orders.channel','1','string'),
         ('demo:orders.order_date','demo','dimension','orders.order_date','1','time')`,
    )
    const [{ seq }] = (
      await client.query<{ seq: string }>("select edition_open('bootstrap',null) as seq")
    ).rows as [{ seq: string }]
    for (const [key, name, area, ref] of [
      ['metric:orders', 'Orders', 'finance', 'demo:orders'],
      ['dim:market', 'Market', null, 'demo:orders.market'],
      ['dim:channel', 'Channel', 'marketing', 'demo:orders.channel'],
      ['dim:order_date', 'Order date', null, 'demo:orders.order_date'],
    ]) {
      const term = await client.query<{ id: string }>(
        `insert into vocab_term_versions (term_key,version_no,name,area_id,content_digest)
         values($1,1,$2,$3,sha256(convert_to($1,'UTF8'))) returning id`,
        [key, name, area],
      )
      await client.query('insert into vocab_term_refs(version_id,definition_ref) values($1,$2)', [
        term.rows[0]!.id,
        ref,
      ])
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
afterAll(async () => {
  await app.close()
})

let titles = 0
function draft(scope: NonNullable<Draft['scope']>, extra: Draft = {}): Draft {
  return {
    areaId: 'finance',
    kind: 'event',
    title: `Online sales stopped, number ${++titles}`,
    summary: 'Online sales stopped on 4 August 2026 while the payment page was down.',
    scope,
    validity: { start: '2026-08-04', end: '2026-09-01' },
    evidence: [
      {
        url: 'https://wiki.example/outage',
        quote: 'The payment page was down',
        date: '2026-10-01',
      },
    ],
    ...extra,
  }
}

/** The live values of a dimension, by key, with how the data writes each. */
const liveValues = async (dimension: string) =>
  (
    await client.query<{ key: string; name: string; aliases: string[]; writtenAs: string[] }>(
      `select s.term_key as key,v.name,v.aliases,v.written_as as "writtenAs"
         from vocab_term_service s join vocab_term_versions v on v.id=s.version_id
        where s.editions @> (select seq from live_edition) and v.parent_key=$1 order by s.term_key`,
      [dimension],
    )
  ).rows

const norway = { dimension: 'dim:market', value: 'val:market/norway' }

describe('a workspace with no values', () => {
  it('says that only a question naming the dimension gets an item on any value of it', async () => {
    const sent = await ok<ProposalRecord>(
      call('POST', '/proposals', 'author', {
        draft: draft({
          metrics: ['metric:orders'],
          dimensions: ['dim:channel'],
          dimensionValues: [],
        }),
      }),
    )
    expect(sent.findings).toContainEqual(
      expect.objectContaining({
        code: 'broad_scope',
        message:
          'Broad: it applies to all of Channel. No values of Channel are kept yet, so agents get it only when a question names Channel itself, not one of its values.',
      }),
    )
  })
})

describe('a value added in Applies to', () => {
  it('goes to the owner with the item, and is published with it in its domain', async () => {
    const sent = await ok<PublishItemResult>(
      call('POST', '/items/publish', 'author', {
        draft: draft({ metrics: ['metric:orders'], dimensions: [], dimensionValues: [norway] }),
        newValues: [{ key: 'val:market/norway', name: 'Norway' }],
      }),
    )
    expect(sent.published).toBe(false)
    expect(await liveValues('dim:market')).toEqual([])
    const sheet = await ok<ReviewSheet>(call('GET', `/review/${sent.proposalId}/sheet`, 'owner'))
    expect(sheet.newValues).toEqual([{ name: 'Norway', dimension: 'Market', aliases: [] }])
    expect(sheet.fields.after?.scope).toContain('Norway')
    const published = await ok<{ edition: { label: string } }>(
      call('POST', `/review/${sent.proposalId}/publish`, 'owner', {
        id: sent.proposalId,
        revision: sheet.proposal.revision,
      }),
    )
    expect(await liveValues('dim:market')).toEqual([
      { key: 'val:market/norway', name: 'Norway', aliases: [], writtenAs: [] },
    ])
    // One edition serves the item and its value, and the value takes the item's domain.
    const [value] = (
      await client.query<{ label: string; area: string }>(
        `select e.label,v.area_id as area from vocab_term_service s
           join vocab_term_versions v on v.id=s.version_id join editions e on e.seq=lower(s.editions)
          where s.term_key='val:market/norway'`,
      )
    ).rows
    expect(value).toEqual({ label: published.edition.label, area: 'finance' })
  })

  it('is published at once by an owner who writes in their own domain', async () => {
    const r = await ok<PublishItemResult>(
      call('POST', '/items/publish', 'owner', {
        draft: draft({
          metrics: ['metric:orders'],
          dimensions: [],
          dimensionValues: [{ dimension: 'dim:market', value: 'val:market/sweden' }],
        }),
        newValues: [{ key: 'val:market/sweden', name: 'Sweden' }],
      }),
    )
    expect(r.published).toBe(true)
    expect((await liveValues('dim:market')).map((v) => v.name)).toEqual(['Norway', 'Sweden'])
  })

  it('is published with the other names its writer gave it, each once', async () => {
    const faroes = { dimension: 'dim:market', value: 'val:market/faroe_islands' }
    const sent = await ok<PublishItemResult>(
      call('POST', '/items/publish', 'author', {
        draft: draft({ metrics: ['metric:orders'], dimensions: [], dimensionValues: [faroes] }),
        newValues: [
          {
            key: 'val:market/faroe_islands',
            name: 'Faroe Islands',
            aliases: ['Føroyar', 'føroyar', 'Faroe Islands'],
          },
        ],
      }),
    )
    const sheet = await ok<ReviewSheet>(call('GET', `/review/${sent.proposalId}/sheet`, 'owner'))
    expect(sheet.newValues).toEqual([
      { name: 'Faroe Islands', dimension: 'Market', aliases: ['Føroyar'] },
    ])
    await ok(
      call('POST', `/review/${sent.proposalId}/publish`, 'owner', {
        id: sent.proposalId,
        revision: sheet.proposal.revision,
      }),
    )
    expect((await liveValues('dim:market')).find((v) => v.name === 'Faroe Islands')).toEqual({
      key: 'val:market/faroe_islands',
      name: 'Faroe Islands',
      aliases: ['Føroyar'],
      writtenAs: [],
    })
  })

  it('is refused when another name of it is a word another value has', async () => {
    const findingsOf = async (newValues: object[], values: string[]) =>
      (
        await ok<ProposalRecord>(
          call('POST', '/proposals', 'author', {
            draft: draft({
              metrics: ['metric:orders'],
              dimensions: [],
              dimensionValues: values.map((value) => ({ dimension: 'dim:market', value })),
            }),
            newValues,
          }),
        )
      ).findings.filter((f) => f.code === 'new_value')
    expect(
      await findingsOf(
        [{ key: 'val:market/greenland', name: 'Greenland', aliases: ['sweden'] }],
        ['val:market/greenland'],
      ),
    ).toEqual([
      expect.objectContaining({ message: 'Market has Sweden already.', severity: 'error' }),
    ])
    // Two values the item adds may not share a word either.
    const twins = await findingsOf(
      [
        { key: 'val:market/canary_islands', name: 'Canary Islands', aliases: ['Canaries'] },
        { key: 'val:market/canaries', name: 'Canaries' },
      ],
      ['val:market/canary_islands', 'val:market/canaries'],
    )
    expect(twins.map((f) => [f.message, f.severity])).toEqual([
      ['This item adds Canaries to Market with the same word.', 'error'],
      ['This item adds Canary Islands to Market with the same word.', 'error'],
    ])
    const fine = await findingsOf(
      [{ key: 'val:market/greenland', name: 'Greenland', aliases: ['Kalaallit Nunaat'] }],
      ['val:market/greenland'],
    )
    expect(fine.map((f) => [f.message, f.severity])).toEqual([
      [
        'New value: Greenland (Market, also Kalaallit Nunaat). Publishing this item publishes it too.',
        'warning',
      ],
    ])
  })

  it('is refused for a dimension of dates, and an unknown value is still unknown', async () => {
    const dated = await refused(
      call('POST', '/items/publish', 'author', {
        draft: draft({
          metrics: ['metric:orders'],
          dimensions: [],
          dimensionValues: [{ dimension: 'dim:order_date', value: 'val:order_date/august' }],
        }),
        newValues: [{ key: 'val:order_date/august', name: 'August' }],
      }),
    )
    expect(dated).toBeTruthy()
    const sent = await ok<ProposalRecord>(
      call('POST', '/proposals', 'author', {
        draft: draft({
          metrics: ['metric:orders'],
          dimensions: [],
          dimensionValues: [{ dimension: 'dim:market', value: 'val:market/spain' }],
        }),
      }),
    )
    expect(sent.findings).toContainEqual(
      expect.objectContaining({ code: 'unknown_scope', severity: 'error' }),
    )
  })
})

describe('values added in Definitions', () => {
  it('wait for an admin when the dimension has no domain, on the Names card', async () => {
    const added = await ok<AddValuesResult>(
      call('POST', '/vocabulary/values', 'author', {
        dimension: 'dim:market',
        values: [{ name: 'Denmark', aliases: ['Danmark'], writtenAs: ['DK'] }, { name: 'Finland' }],
      }),
    )
    expect(added).toEqual({
      outcome: 'waiting',
      values: [
        { key: 'val:market/denmark', name: 'Denmark' },
        { key: 'val:market/finland', name: 'Finland' },
      ],
      edition: null,
    })
    expect((await ok<NamesRead>(call('GET', '/inbox/names', 'owner'))).values).toEqual([])
    const names = await ok<NamesRead>(call('GET', '/inbox/names', 'admin'))
    expect(names.values.map((v) => [v.name, v.dimension.name, v.by.name])).toEqual([
      ['Denmark', 'Market', 'author'],
      ['Finland', 'Market', 'author'],
    ])
    const feed = await ok<Feed>(call('GET', '/inbox/feed', 'admin'))
    expect(feed.cards.find((card) => card.group === 'names')).toMatchObject({ values: 2 })
    const [denmark, finland] = names.values
    const decided = await ok<NamesDecision>(
      call('POST', '/inbox/names/decide', 'admin', {
        revision: names.revision,
        accept: [],
        leaveOut: [],
        values: { accept: [denmark!.id], leaveOut: [finland!.id] },
      }),
    )
    expect(decided).toMatchObject({ values: { accepted: 1, leftOut: 1 } })
    expect(decided.edition).not.toBeNull()
    expect(decided.waiting.values).toEqual([])
    expect((await liveValues('dim:market')).find((v) => v.name === 'Denmark')).toEqual({
      key: 'val:market/denmark',
      name: 'Denmark',
      aliases: ['Danmark'],
      writtenAs: ['DK'],
    })
    expect((await liveValues('dim:market')).some((v) => v.name === 'Finland')).toBe(false)
  })

  it('are published at once by an owner of the dimension’s domain', async () => {
    const added = await ok<AddValuesResult>(
      call('POST', '/vocabulary/values', 'stranger', {
        dimension: 'dim:channel',
        values: [{ name: 'Webshop', aliases: ['Web'] }, { name: 'Stores' }],
      }),
    )
    expect(added.outcome).toBe('published')
    expect(added.edition).not.toBeNull()
    expect((await liveValues('dim:channel')).map((v) => v.name)).toEqual(['Stores', 'Webshop'])
  })

  it('refuses a word another value has, a dimension of dates, and an address', async () => {
    const add = (dimension: string, name: string) =>
      refused(call('POST', '/vocabulary/values', 'author', { dimension, values: [{ name }] }))
    expect(await add('dim:market', 'Norway')).toBe('Market has Norway already.')
    expect(await add('dim:market', 'danmark')).toBe(
      '“danmark” already names Denmark. A word can name one value only.',
    )
    expect(await add('dim:order_date', 'August')).toBe(
      'Order date holds dates, numbers or yes and no, which have no values to add.',
    )
    expect(await add('dim:market', 'ola@example.com')).toContain('may not hold an email address')
    const twice = await refused(
      call('POST', '/vocabulary/values', 'author', {
        dimension: 'dim:market',
        values: [{ name: 'Poland' }, { name: 'poland' }],
      }),
    )
    expect(twice).toBe('poland is in the list twice.')
  })

  it('refuse a code another value has, written or read from its key, and two alike in a list', async () => {
    const add = (values: object[]) =>
      refused(call('POST', '/vocabulary/values', 'author', { dimension: 'dim:market', values }))
    expect(await add([{ name: 'Danish islands', writtenAs: ['dk'] }])).toBe(
      'Denmark has the code dk in your data already. A code finds one value.',
    )
    expect(await add([{ name: 'Norge', writtenAs: ['NORWAY'] }])).toBe(
      'Norway has the code NORWAY in your data already. A code finds one value.',
    )
    expect(
      await add([
        { name: 'Austria', writtenAs: ['AT'] },
        { name: 'Australia', writtenAs: ['at'] },
      ]),
    ).toBe('Austria has the code at in your data already. A code finds one value.')
  })

  it('wait on the dimension’s page for whoever added them and whoever publishes them', async () => {
    await ok<AddValuesResult>(
      call('POST', '/vocabulary/values', 'author', {
        dimension: 'dim:channel',
        values: [
          { name: 'Affiliate', aliases: ['Partners'], writtenAs: ['aff'] },
          { name: 'Referral' },
        ],
      }),
    )
    const waiting = (who: Who) =>
      ok<WaitingValues>(call('GET', '/vocabulary/values/waiting?dimension=dim:channel', who))
    const author = await waiting('author')
    expect(author.values.map((v) => [v.name, v.aliases, v.writtenAs, v.mine, v.decides])).toEqual([
      ['Affiliate', ['Partners'], ['aff'], true, false],
      ['Referral', [], [], true, false],
    ])
    // Channel is Marketing's: its owner publishes them, an admin too, and nobody else sees them.
    const owner = await waiting('stranger')
    expect(owner.values.map((v) => [v.name, v.by.name, v.mine, v.decides])).toEqual([
      ['Affiliate', 'author', false, true],
      ['Referral', 'author', false, true],
    ])
    expect((await waiting('admin')).values.every((v) => v.decides)).toBe(true)
    expect((await waiting('owner')).values).toEqual([])
    expect(
      (
        await ok<WaitingValues>(
          call('GET', '/vocabulary/values/waiting?dimension=dim:market', 'stranger'),
        )
      ).values,
    ).toEqual([])

    // Someone who doesn't publish them can't decide them.
    const [affiliate, referral] = owner.values
    const r = await call('POST', '/vocabulary/values/decide', 'author', {
      accept: [affiliate!.id],
      leaveOut: [],
    })
    expect(r.statusCode, r.body).toBe(409)

    const decided = await ok<DecideValuesResult>(
      call('POST', '/vocabulary/values/decide', 'stranger', {
        accept: [affiliate!.id],
        leaveOut: [referral!.id],
      }),
    )
    expect(decided).toMatchObject({ accepted: 1, leftOut: 1 })
    expect(decided.edition).not.toBeNull()
    expect((await liveValues('dim:channel')).find((v) => v.name === 'Affiliate')).toEqual({
      key: 'val:channel/affiliate',
      name: 'Affiliate',
      aliases: ['Partners'],
      writtenAs: ['aff'],
    })
    expect((await liveValues('dim:channel')).some((v) => v.name === 'Referral')).toBe(false)
    expect((await waiting('author')).values).toEqual([])
    // Decided on the page, as the Names card records it.
    const [decision] = (
      await client.query<{ reason: string; capacity: string }>(
        `select d.reason,d.capacity::text from decisions d where d.proposal_id=$1`,
        [affiliate!.id],
      )
    ).rows
    expect(decision).toEqual({ reason: 'Decided on the dimension’s page.', capacity: 'owner' })
    const empty = await call('POST', '/vocabulary/values/decide', 'stranger', {
      accept: [],
      leaveOut: [],
    })
    expect(empty.statusCode, empty.body).toBe(400)
  })

  it('are counted in the catalogue and the vocabulary, which list only the ones context names', async () => {
    // Items name Faroe Islands, Norway and Sweden; Denmark stays on the service, a page at a time.
    const catalogue = await ok<Catalogue>(call('GET', '/catalogue', 'author'))
    const market = catalogue.terms.find((term) => term.key === 'dim:market')
    expect(market?.valueCount).toBe(4)
    expect(market?.values.map((v) => v.name)).toEqual(['Faroe Islands', 'Norway', 'Sweden'])
    expect(market?.values[0]).toEqual({
      key: 'val:market/faroe_islands',
      name: 'Faroe Islands',
      aliases: ['Føroyar'],
      writtenAs: [],
    })
    const vocabulary = await ok<Vocabulary>(call('GET', '/vocabulary', 'author'))
    expect(vocabulary.dimensions.find((d) => d.id === 'market')).toEqual({
      id: 'market',
      name: 'Market',
      count: 4,
      values: [
        { id: 'faroe_islands', name: 'Faroe Islands', aliases: ['Føroyar'] },
        { id: 'norway', name: 'Norway', aliases: [] },
        { id: 'sweden', name: 'Sweden', aliases: [] },
      ],
    })
    const search = await ok<{ groups: { count: number; values: { name: string }[] }[] }>(
      call('GET', '/vocabulary/search?q=norway', 'author'),
    )
    expect(search.groups.flatMap((g) => g.values.map((v) => v.name))).toContain('Norway')
  })

  it("are listed on the dimension's page a page at a time: named first, the rest A to Z, or by words", async () => {
    const page = (query: string) =>
      ok<ValuePage>(call('GET', `/vocabulary/values/page?${query}`, 'author'))
    const named = await page('dimension=dim:market')
    expect(named).toMatchObject({ count: 3, total: 4, nextCursor: null, didYouMean: null })
    expect(named.values.map((v) => [v.name, v.items])).toEqual([
      ['Faroe Islands', 1],
      ['Norway', 1],
      ['Sweden', 1],
    ])
    expect(named.values[1]).toEqual({
      key: 'val:market/norway',
      name: 'Norway',
      aliases: [],
      writtenAs: [],
      items: 1,
      alias: null,
      code: null,
    })
    expect((await page('dimension=dim:market&limit=2')).nextCursor).toBe('2')
    const second = await page('dimension=dim:market&limit=2&cursor=2')
    expect(second.values.map((v) => v.name)).toEqual(['Sweden'])
    expect(second.nextCursor).toBeNull()
    const rest = await page('dimension=dim:market&list=rest')
    expect(rest.values.map((v) => [v.name, v.items, v.writtenAs])).toEqual([['Denmark', 0, ['DK']]])
    // By the code in your data, and by another name, saying which found it.
    expect((await page('dimension=dim:market&q=dk')).values[0]).toMatchObject({
      name: 'Denmark',
      code: 'DK',
    })
    expect((await page('dimension=dim:market&q=danmark')).values[0]).toMatchObject({
      name: 'Denmark',
      alias: 'Danmark',
    })
    expect(await page('dimension=dim:market&q=swedn')).toMatchObject({
      count: 0,
      didYouMean: { q: 'Sweden', count: 1 },
    })
    const gone = await call('GET', '/vocabulary/values/page?dimension=dim:atlantis', 'author')
    expect(gone.statusCode, gone.body).toBe(404)
  })

  it('say which values hold the words of a value being written, as adding it would refuse it', async () => {
    const held = await ok<HeldValues>(
      call('POST', '/vocabulary/values/held', 'author', {
        dimension: 'dim:market',
        values: [
          { name: 'Danmark' },
          { name: 'Iceland', writtenAs: ['no_such'] },
          { name: 'Svea', aliases: [], writtenAs: ['faroe_islands'] },
        ],
      }),
    )
    expect(held.values.map((v) => [v.name, v.waiting])).toEqual([
      ['Denmark', false],
      ['Faroe Islands', false],
    ])
    expect(held.values[0]).toEqual({
      key: 'val:market/denmark',
      name: 'Denmark',
      words: ['Denmark', 'Danmark'],
      codes: ['DK'],
      waiting: false,
    })
  })

  it('are found by get_context from how the data writes them, as an agent passes it', async () => {
    const bundle = (await apiDatabase(url).transaction(null, loadLiveBundle))!
    const execute = createToolService(
      {
        bundle: () => Promise.resolve(bundle),
        policy: () =>
          Promise.resolve({
            client: null,
            tools: [],
            limits: {},
            rates: { person: 30, client: 120 },
            about: '',
            calendar: UTC_CALENDAR,
          }),
      },
      {
        write: () => Promise.reject(new Error('no demand')),
        reportGap: () => Promise.reject(new Error('no demand')),
        feedback: () => Promise.reject(new Error('no demand')),
        reply: () => Promise.reject(new Error('no demand')),
      },
      () => new Date('2026-10-12T12:00:00Z'),
    )
    const get = async (values: string[]) =>
      execute(
        'get_context',
        {
          question: 'How were orders?',
          metrics: ['orders'],
          dimension_filters: [{ dimension: 'market', values }],
          window: { from: '2026-10-01', to: '2026-10-31' },
        },
        { client: 'assistant', scopes: ['read'], caller: 'eval', canSelectEdition: false },
        100_000,
        () => undefined,
      )
    const byWriting = await get(['dk'])
    expect(byWriting.isError).not.toBe(true)
    expect(JSON.stringify(byWriting.structuredContent)).toContain('Denmark')
    // A value's key reads as a code with none written: faroe_islands for Faroe Islands.
    const byKey = await get(['FAROE_ISLANDS'])
    expect(byKey.structuredContent).toMatchObject({
      status: 'no_match',
      asked: 'Orders in Faroe Islands in October 2026',
    })
    const unknown = await get(['XX'])
    expect(unknown.structuredContent).toMatchObject({ status: 'need_more_detail' })
  })
})

describe('changing and merging values', () => {
  const change = (who: Who, payload: object) =>
    call('POST', '/vocabulary/values/change', who, {
      aliases: [],
      writtenAs: [],
      ...payload,
    })
  const merge = (who: Who, value: string, into: string) =>
    call('POST', '/vocabulary/values/merge', who, { value, into })

  it('changes a live value at once for an owner of its domain, keeping its key', async () => {
    const changed = await ok<ChangeValueResult>(
      change('stranger', {
        key: 'val:channel/stores',
        name: 'Shops',
        aliases: ['High street'],
        writtenAs: ['store'],
      }),
    )
    expect(changed).toMatchObject({
      outcome: 'published',
      value: { key: 'val:channel/stores', name: 'Shops' },
    })
    expect(changed.edition).not.toBeNull()
    expect((await liveValues('dim:channel')).find((v) => v.key === 'val:channel/stores')).toEqual({
      key: 'val:channel/stores',
      name: 'Shops',
      aliases: ['High street'],
      writtenAs: ['store'],
    })
    // A new version of the same term, accepted by the owner as a change of the one before.
    const versions = (
      await client.query<{ no: number; action: string; capacity: string }>(
        `select v.version_no as no,p.action::text,d.capacity::text
           from vocab_term_versions v join proposals p on p.vocab_version_id=v.id
           join decisions d on d.proposal_id=p.id
          where v.term_key='val:channel/stores' order by v.version_no`,
      )
    ).rows
    expect(versions.at(-1)).toEqual({ no: versions.length, action: 'change', capacity: 'owner' })
  })

  it('refuses a change by anyone else, a word another value has, and no change at all', async () => {
    expect(
      await refused(change('author', { key: 'val:channel/stores', name: 'Outlets' }), 403),
    ).toBe('Only an owner of Marketing or an admin changes Shops.')
    expect(await refused(change('stranger', { key: 'val:channel/stores', name: 'Web' }))).toBe(
      '“Web” already names Webshop. A word can name one value only.',
    )
    expect(
      await refused(
        change('stranger', {
          key: 'val:channel/stores',
          name: 'Shops',
          aliases: ['High street'],
          writtenAs: ['aff'],
        }),
      ),
    ).toBe('Affiliate has the code aff in your data already. A code finds one value.')
    expect(
      await refused(
        change('stranger', {
          key: 'val:channel/stores',
          name: 'Shops',
          aliases: ['High street'],
          writtenAs: ['store'],
        }),
      ),
    ).toBe('Nothing changed. Change its name, another name or a code first.')
    expect(
      await refused(change('stranger', { key: 'val:channel/nowhere', name: 'Nowhere' }), 404),
    ).toContain("We couldn't find this value.")
  })

  it('changes a waiting value where it waits, for the one who publishes it', async () => {
    await ok<AddValuesResult>(
      call('POST', '/vocabulary/values', 'author', {
        dimension: 'dim:channel',
        values: [{ name: 'Referal' }],
      }),
    )
    const waiting = (who: Who) =>
      ok<WaitingValues>(call('GET', '/vocabulary/values/waiting?dimension=dim:channel', who))
    const [suggestion] = (await waiting('stranger')).values
    expect(suggestion?.name).toBe('Referal')
    // Its writer waits for an owner: they can't change it now.
    expect(
      (await change('author', { suggestion: suggestion!.id, name: 'Referral' })).statusCode,
    ).toBe(409)
    const changed = await ok<ChangeValueResult>(
      change('stranger', {
        suggestion: suggestion!.id,
        name: 'Referral',
        aliases: ['Word of mouth'],
      }),
    )
    expect(changed).toEqual({
      outcome: 'changed',
      value: { key: 'val:channel/referal', name: 'Referral' },
      edition: null,
    })
    expect(
      (await waiting('author')).values.map((v) => [v.name, v.aliases, v.mine, v.by.name]),
    ).toEqual([['Referral', ['Word of mouth'], true, 'author']])
    const names = await ok<NamesRead>(call('GET', '/inbox/names', 'stranger'))
    expect(names.values.map((v) => [v.id, v.name])).toEqual([[suggestion!.id, 'Referral']])
    const [edited] = (
      await client.query<{ data: { changes: object } }>(
        `select data from proposal_events where proposal_id=$1 and kind='edited'`,
        [suggestion!.id],
      )
    ).rows
    expect(edited?.data.changes).toEqual({
      name: { before: 'Referal', after: 'Referral' },
      aliases: { before: [], after: ['Word of mouth'] },
    })
    await ok<DecideValuesResult>(
      call('POST', '/vocabulary/values/decide', 'stranger', {
        accept: [suggestion!.id],
        leaveOut: [],
      }),
    )
    expect(
      (await liveValues('dim:channel')).find((v) => v.key === 'val:channel/referal'),
    ).toMatchObject({ name: 'Referral', aliases: ['Word of mouth'] })
  })

  it('merges a value into another: its words, its codes and the items that apply to it move', async () => {
    const webshop = { dimension: 'dim:channel', value: 'val:channel/webshop' }
    const item = await ok<PublishItemResult>(
      call('POST', '/items/publish', 'owner', {
        draft: draft({ metrics: ['metric:orders'], dimensions: [], dimensionValues: [webshop] }),
      }),
    )
    if (!item.published) throw new Error('The owner publishes in their own domain.')
    // The item is Finance's: an owner of Marketing alone can't move it.
    expect(await refused(merge('stranger', 'val:channel/webshop', 'val:channel/stores'), 403)).toBe(
      'A context item in Finance applies to Webshop. Only an owner of Finance or an admin can move it to Shops, so ask one to merge it.',
    )
    expect(await refused(merge('author', 'val:channel/webshop', 'val:channel/stores'), 403)).toBe(
      'Only an owner of Marketing or an admin merges Webshop.',
    )
    expect(await refused(merge('admin', 'val:market/norway', 'val:channel/stores'))).toBe(
      'Norway and Shops are values of different dimensions. Merge a value into one of its own dimension.',
    )

    const merged = await ok<MergeValuesResult>(
      merge('admin', 'val:channel/webshop', 'val:channel/stores'),
    )
    expect(merged).toMatchObject({ into: { key: 'val:channel/stores', name: 'Shops' }, items: 1 })
    const live = await liveValues('dim:channel')
    expect(live.some((v) => v.key === 'val:channel/webshop')).toBe(false)
    expect(live.find((v) => v.key === 'val:channel/stores')).toEqual({
      key: 'val:channel/stores',
      name: 'Shops',
      aliases: ['High street', 'Webshop', 'Web'],
      writtenAs: ['store'],
    })
    // The item agents get applies to Shops now, in the same edition, as a change the admin accepted.
    const [served] = (
      await client.query<{ values: string[]; label: string; reason: string; state: string }>(
        `select array(select d.value_key from item_version_dimension_values d where d.version_id=s.version_id) as values,
                e.label,p.reason,p.state::text
           from item_version_service s join editions e on e.seq=lower(s.editions)
           join proposals p on p.item_version_id=s.version_id
          where s.item_id=$1 and s.editions @> (select seq from live_edition)`,
        [item.itemId],
      )
    ).rows
    expect(served).toEqual({
      values: ['val:channel/stores'],
      label: merged.edition,
      reason: 'Merged Webshop into Shops.',
      state: 'accepted',
    })
    // Its words are Shops's now: a value can't take them again.
    expect(
      await refused(
        call('POST', '/vocabulary/values', 'stranger', {
          dimension: 'dim:channel',
          values: [{ name: 'Webshop' }],
        }),
      ),
    ).toBe('“Webshop” already names Shops. A word can name one value only.')
  })

  it('keeps the key of a merged value as a code when its names do not say it', async () => {
    await ok<AddValuesResult>(
      call('POST', '/vocabulary/values', 'stranger', {
        dimension: 'dim:channel',
        values: [{ name: 'Paid social', writtenAs: ['psoc'] }],
      }),
    )
    // No item applies to it, so an owner of Marketing merges it.
    await ok<MergeValuesResult>(merge('stranger', 'val:channel/paid_social', 'val:channel/stores'))
    expect(
      (await liveValues('dim:channel')).find((v) => v.key === 'val:channel/stores')?.writtenAs,
    ).toEqual(['store', 'psoc', 'paid_social'])
  })
})
