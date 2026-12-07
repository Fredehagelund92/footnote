import { generateKeyPairSync, randomUUID } from 'node:crypto'
import { fileURLToPath } from 'node:url'
import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client'
import { CLIENT_INFO_META_KEY } from '@modelcontextprotocol/server'
import Fastify from 'fastify'
import pg from 'pg'
import type { Draft } from '../../src/domain/draft.ts'
import { shiftDate } from '../../src/domain/validity.ts'
import { buildApp } from '../../src/server/app.ts'
import { systemClock, type Clock } from '../../src/server/clock.ts'
import { calendarDateTypes, databaseFromPool, type Database } from '../../src/server/db/database.ts'
import { localRoles } from '../../src/server/db/roles.ts'
import { createDevVerifier, mintDevToken } from '../../src/server/mcp/auth.ts'
import { registerMcpRoutes } from '../../src/server/mcp/gateway.ts'
import type { AnonymousRecord } from '../../src/server/mcp/records.ts'
import { writeRecords } from '../../src/server/mcp/store.ts'
import { readDevPeople } from '../../src/server/modules/auth/index.ts'
import { raiseAlerts } from '../../src/server/modules/alerts/index.ts'
import { createBundleCache, liveServingBundle } from '../../src/server/modules/answer/index.ts'
import { loadServingPolicy } from '../../src/server/modules/editions/index.ts'
import type { JobRunner } from '../../src/server/modules/jobs/index.ts'
import { createLogger } from '../../src/server/observability/logger.ts'
import { seedPersonId } from './bulk.ts'
import { demoDrivers } from './fixtures/drivers.ts'
import { gapFixtures } from './fixtures/gaps.ts'
import { checkDateOn } from './fixtures/reference-data.ts'

/*
  The demo's present, on top of its library and quality history (demo.ts), so a new install looks
  as the README shows it (docs/design/demo-world.md, section 15): what happened today and in the
  weeks before, made through the service's own API and MCP server, as the people and the agents
  who do it would. Nothing is written into a table the service would fill itself, except what the
  gateway records about each agent call (which the seed dates over the past weeks) and the setup
  checklist's mark that someone used Ask.

  1. The Norway story: Maria Lindqvist suggests "Online sales to Norway stopped on 4 August 2026"
     and Jon Abara, owner of Sales, publishes it. The README's question about orders in Norway in
     October 2026 answers with it.
  2. A conflict in Sales: Jon says United Kingdom orders count store credit, Sofia Brandt says they
     are card and cash payments only, and her item says it disagrees with his. Agents get both with
     the Conflict line, and the conflict view compares them.
  3. Suggestions waiting for the owners of Sales: Ines Duarte's change to "Units sold excludes test
     accounts", Maria's new item about card payments in Spain, and Lars Dahl's suggestion to archive
     an item whose time has passed. Jon and Tomas save questions from Ask: one answers the same,
     one has changed, one needs a look.
  4. What agents asked: about 160 calls to the MCP server a week, over the eight blocks of
     7 days before today and today so far, from Claude Code, the Claude app, Cursor and ChatGPT,
     each answered by the server as it answers any agent on the live edition: Checked, Conflict,
     Outdated, and Not found for what nobody wrote down. The records keep no question and no
     person (FR-602); the seed only moves their hour to the hour they stand for, and the conflict
     alert is raised once, as the alert job would.
  5. What moves the demo's metrics: thirteen drivers (fixtures/drivers.ts), each published by the
     owner of the domain of the metric it moves. Net revenue has three of its own and moves Gross
     margin and Return on ad spend, so its page's tree reads a step deeper. No agent gets one.
  6. What people and agents said, and what it cost: reports from Ask, agents' reports on what they
     got, answers marked good or wrong in Ask over the same weeks, and this month's model spend, so
     every Observability page has something to show over the last 7 days.

  It runs with the real clock, after the demo, on a database the demo was just loaded into, as the
  superuser: the API calls go through the service's own role.
*/

const peopleFile = fileURLToPath(new URL('./people.local.yml', import.meta.url))

/** The Norway story's item, as the mock world and the README tell it. */
export const norwayStop = {
  title: 'Online sales to Norway stopped on 4 August 2026',
  summary:
    'A new customs rule stopped all online sales to Norway from 4 August 2026, so orders there fell to almost nothing.',
} as const

/** The conflicting pair's titles. */
export const conflictTitles = [
  'United Kingdom orders count store credit',
  'United Kingdom orders are card and cash payments only',
] as const

const market = (id: string) => ({ dimension: 'dim:market', value: `val:market/${id}` })

/** A draft of a Sales item, scoped to metrics and markets, with one source. */
function salesDraft(d: {
  kind: NonNullable<Draft['kind']>
  title: string
  summary: string
  metrics: string[]
  markets: string[]
  from: string
  /** The first day it no longer applies, as stored; none while it still does. */
  until?: string
  source: string
  quote: string
  notToConclude: string
  body?: string
  conflicts?: string[]
  /** The day the demo is installed, which its check date moves with (`checkDateOn`). */
  today: string
}): Draft {
  return {
    areaId: 'area_sales',
    kind: d.kind,
    title: d.title,
    summary: d.summary,
    ...(d.body ? { body: d.body } : {}),
    scope: {
      metrics: d.metrics.map((m) => `metric:${m}`),
      dimensions: [],
      dimensionValues: d.markets.map(market),
    },
    validity: { start: d.from, end: d.until ?? null },
    reviewDate: checkDateOn('2027-03-01', d.today),
    evidence: [{ url: d.source, quote: d.quote, date: '2026-10-05' }],
    notToConclude: d.notToConclude,
    ...(d.conflicts ? { conflicts: d.conflicts } : {}),
  }
}

/** A job runner that runs nothing: the service's own jobs pick up once it starts. */
const noJobs: JobRunner = {
  start: () => Promise.resolve(),
  stop: () => Promise.resolve(),
  runNow: () => Promise.resolve({ outcome: 'not_running' }),
  overview: () => Promise.reject(new Error('The demo seed runs no jobs')),
}

type Call = (
  method: 'GET' | 'POST',
  path: string,
  who: string,
  payload?: object,
) => Promise<Record<string, unknown>>

/** The service's API on the database, signed in as the demo's people by their email's name. */
async function openApi(seedUrl: string, clock: Clock) {
  const pool = new pg.Pool({
    connectionString: seedUrl,
    max: 2,
    options: `-c role=${localRoles.api}`,
    types: calendarDateTypes,
  })
  pool.on('error', () => undefined)
  const app = buildApp({
    database: databaseFromPool(pool),
    jobs: noJobs,
    logger: createLogger({ level: 'silent' }),
    clock,
    devPeople: await readDevPeople(peopleFile),
  })
  const sessions = new Map<string, Record<string, string>>()
  const signIn = async (who: string) => {
    const known = sessions.get(who)
    if (known) return known
    const response = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/sign-in',
      headers: { origin: 'http://localhost', 'x-footnote-csrf': 'dev-sign-in' },
      payload: { email: `per_${who}@example.test` },
    })
    if (response.statusCode !== 200) throw new Error(`${who} could not sign in: ${response.body}`)
    const headers = {
      origin: 'http://localhost',
      cookie: response.cookies.map((c) => `${c.name}=${c.value}`).join('; '),
      'x-footnote-csrf': response.json<{ csrfToken: string }>().csrfToken,
    }
    sessions.set(who, headers)
    return headers
  }
  const call: Call = async (method, path, who, payload) => {
    const response = await app.inject({
      method,
      url: '/api/v1' + path,
      headers: { ...(await signIn(who)), 'idempotency-key': randomUUID() },
      ...(payload ? { payload } : {}),
    })
    if (response.statusCode !== 200)
      throw new StoryError(method, path, who, response.statusCode, response.body)
    return response.json<Record<string, unknown>>()
  }
  return { call, pool, close: () => app.close() }
}

class StoryError extends Error {
  override name = 'StoryError'
  readonly status: number
  readonly body: string
  constructor(method: string, path: string, who: string, status: number, body: string) {
    super(`${method} ${path} as ${who}: ${status} ${body}`)
    this.status = status
    this.body = body
  }
  /** The live items a publish waits on an answer for, when that is why it was refused. */
  get clashes(): string[] {
    if (this.status !== 422) return []
    try {
      const data = (JSON.parse(this.body) as { data?: { clashes?: { itemId: string }[] } }).data
      return (data?.clashes ?? []).map((c) => c.itemId)
    } catch {
      return []
    }
  }
}

/**
 * A publish that says how the item relates to each live item it clashes with: unrelated, unless
 * the item says it disagrees with it.
 */
async function withRelations<T>(
  publish: (relations: { itemId: string; relation: string }[]) => Promise<T>,
  disagrees: readonly string[] = [],
): Promise<T> {
  const relations: { itemId: string; relation: string }[] = []
  for (;;) {
    try {
      return await publish(relations)
    } catch (error) {
      const open = error instanceof StoryError ? error.clashes : []
      const fresh = open.filter((id) => !relations.some((r) => r.itemId === id))
      if (!fresh.length) throw error
      for (const itemId of fresh)
        relations.push({ itemId, relation: disagrees.includes(itemId) ? 'disagrees' : 'unrelated' })
    }
  }
}

/** A suggestion sent by `who`: a new item, or a change to `itemId` with its reason. */
async function suggest(
  call: Call,
  who: string,
  draft: Draft,
  change?: { itemId: string; reason: string },
): Promise<string> {
  const p = await call('POST', '/proposals', who, {
    draft,
    channel: 'form',
    ...(change ?? {}),
  })
  await call('POST', `/proposals/${p.id as string}/submit`, who, { revision: p.revision })
  return p.id as string
}

/** A publish by the owner of the draft's domain, with no clash left open. Returns the item's id. */
function publishItem(call: Call, who: string, draft: Draft, disagrees: string[] = []) {
  return withRelations(
    (relations) =>
      call('POST', '/items/publish', who, {
        draft,
        ...(relations.length ? { relations } : {}),
      }),
    disagrees,
  ).then((r) => {
    if (!r.published)
      throw new Error(`${who}'s item "${draft.title ?? draft.kind}" was not published`)
    return r.itemId as string
  })
}

/** The Norway story, the conflict and the waiting suggestions. Returns the conflict's two items. */
async function tellStory(
  call: Call,
  database: Database,
  today: string,
): Promise<{ norway: string; conflict: [string, string] }> {
  // 1. Maria suggests the Norway item; Jon publishes it.
  const norwayDraft = salesDraft({
    today,
    kind: 'event',
    ...norwayStop,
    body: 'There are no stores in Norway, so the webshop was the only way to buy there.\n\n- Parcels already on their way still arrived.\n- Compare orders in Norway with itself before or after the stop, never across it.',
    metrics: ['orders', 'units_sold', 'gross_sales'],
    markets: ['norway'],
    from: '2026-08-04',
    source: 'https://customs.example/norway/notices/2026-08-04',
    quote:
      'Parcels from webshops outside Norway are held at the border from 4 August 2026 until further notice.',
    notToConclude: 'Fewer orders in Norway after 4 August do not mean fewer customers.',
  })
  const norwayProposal = await suggest(call, 'maria', norwayDraft)
  // Tomas, owner of Marketing, saves the question about Norway before anything answers it: Not
  // found. Jon's publish answers it, and a check finds it Changed: Jon owns Sales, not Marketing,
  // so his publish does not take the new answer for it.
  await call('POST', '/saved-questions', 'tomas', {
    areaId: 'area_marketing',
    question: 'How did orders in Norway change in October 2026?',
    origin: 'ask',
  })
  // It answers the gap agents raised about orders in Norway in October (db/seed/fixtures/gaps.ts):
  // Maria wrote it for that gap, so Jon's publish covers it, on the edition that carries it.
  const gap = gapFixtures.find(
    (g) => g.topic === 'area_sales|metric:orders|val:market/norway|2026-10',
  )
  if (!gap) throw new Error('The demo has no gap about orders in Norway')
  await database.transaction(seedPersonId('per_maria'), (tx) =>
    tx.query('update proposals set source_gap_id = $1 where id = $2', [gap.id, norwayProposal]),
  )
  const published = await withRelations(async (relations) => {
    const p = await call('GET', `/proposals/${norwayProposal}`, 'jon')
    return call('POST', `/review/${norwayProposal}/publish`, 'jon', {
      revision: p.revision,
      ...(relations.length ? { relations } : {}),
    })
  })
  const norway = (published.proposal as { itemId: string }).itemId

  // 2. Two Sales items that disagree, each published by an owner of Sales.
  const ukDraft = (title: string, summary: string, conflicts?: string[]) =>
    salesDraft({
      today,
      kind: 'note',
      title,
      summary,
      metrics: ['orders'],
      markets: ['united_kingdom'],
      from: '2026-01-01',
      source:
        conflicts === undefined
          ? 'https://wiki.example/finance/united-kingdom-orders'
          : 'https://wiki.example/payments/united-kingdom-settlement',
      quote:
        conflicts === undefined
          ? 'Store credit and gift card payments are booked as orders in the United Kingdom.'
          : 'United Kingdom settlement files carry card and cash payments only.',
      notToConclude:
        conflicts === undefined
          ? 'Higher orders in the United Kingdom after a gift card sale are not new customers.'
          : 'Orders in the United Kingdom are not the whole value customers spent there.',
      ...(conflicts ? { conflicts } : {}),
    })
  const credit = await publishItem(
    call,
    'jon',
    ukDraft(
      conflictTitles[0],
      'United Kingdom orders include orders paid with store credit and gift cards, on the day the customer pays.',
    ),
  )
  // Jon saves the question while one item answers it, Checked; Sofia's item then disagrees, so a
  // check finds it Needs a look.
  await call('POST', '/saved-questions', 'jon', {
    areaId: 'area_sales',
    question: 'How are orders counted in the United Kingdom?',
    origin: 'ask',
  })
  const cardOnly = await publishItem(
    call,
    'sofia',
    ukDraft(
      conflictTitles[1],
      'United Kingdom orders count only card and cash payments. Store credit and gift cards are left out.',
      [credit],
    ),
    [credit],
  )

  // 3. Suggestions that wait for the owners of Sales.
  // A change carries the fields it changes; the service takes the rest from the live version.
  const testAccounts = 'itm_s90n5xps'
  await suggest(
    call,
    'ines',
    {
      summary:
        'Units sold in Norway leaves out the 340 accounts our teams use to test the webshop. From 29 May 2026 the test accounts of the new app are left out too. From 1 October 2026 the 28 accounts the returns team uses to test refunds are left out as well.',
      evidence: [
        {
          url: 'https://wiki.example/data/definitions/units-sold-october',
          quote: 'Accounts with the internal flag are removed from all units sold figures.',
          date: '2026-10-05',
        },
      ],
    },
    {
      itemId: testAccounts,
      reason:
        'The returns team started its own test accounts in October. They were counted until last week.',
    },
  )
  await suggest(
    call,
    'maria',
    salesDraft({
      today,
      kind: 'event',
      title: 'Card payments in Spain failed from 14 to 16 October 2026',
      summary:
        'Card payments in Spain failed for most customers from 14 to 16 October 2026 while the payment provider moved to a new data centre. Orders in Spain for those three days are low.',
      metrics: ['orders'],
      markets: ['spain'],
      // Its last day is 16 October, as its title says.
      from: '2026-10-14',
      until: '2026-10-17',
      source: 'https://status.example/payments/spain/2026-10-14',
      quote:
        'Card authorisations in Spain were declined from 14 October 09:00 to 16 October 18:00 during the data centre move.',
      notToConclude:
        'Low orders in Spain from 14 to 16 October 2026 do not mean that customers stopped buying.',
    }),
  )
  await call('POST', `/items/${'itm_kh4llvi9'}/retire-proposals`, 'lars', {
    reason:
      'The provider change in Norway ended in December 2025, and nothing in it applies to the figures any more.',
  })
  // 4. Questions Jon saved from Ask, answered again after every change (FR-526).
  for (const question of [
    'How did orders in Norway change in October 2026?',
    "Why are Germany's orders low for yesterday?",
  ])
    await call('POST', '/saved-questions', 'jon', { areaId: 'area_sales', question, origin: 'ask' })
  return { norway, conflict: [credit, cardOnly] }
}

/**
 * What moves the demo's metrics (fixtures/drivers.ts): each driver published by the owner of the
 * domain of the metric it moves, with its own source. Returns how many.
 */
async function tellDrivers(call: Call): Promise<number> {
  for (const d of demoDrivers)
    await publishItem(call, d.by, {
      kind: 'driver',
      areaId: d.areaId,
      moves: { from: `metric:${d.from}`, to: `metric:${d.to}`, way: d.way, part: !!d.part },
      summary: d.summary,
      scope: { metrics: [], dimensions: [], dimensionValues: (d.markets ?? []).map(market) },
      ...(d.since ? { validity: { start: d.since, end: null } } : {}),
      evidence: [{ url: d.source, quote: d.quote, date: '2026-10-05' }],
    })
  return demoDrivers.length
}

/** What an agent asks: one tool call with its arguments, and how often in a week. */
type Ask = { tool: string; args: Record<string, unknown>; weekly: number }

const markets = (...names: string[]) => [{ dimension: 'Market', values: names }]
const october = { from: '2026-10-01', to: '2026-10-31' }

/**
 * The agents' questions: topics the README and the demo world tell, and some that find nothing.
 * None is about a gap the demo leaves open, whose card says nobody asked about it this week.
 */
function asks(norway: string): Ask[] {
  const get = (question: string, metrics: string[], where: string[], window?: object) => ({
    question,
    metrics,
    ...(where.length ? { dimension_filters: markets(...where) } : {}),
    ...(window ? { window } : {}),
  })
  return [
    {
      tool: 'get_context',
      args: get(
        'How did orders in Norway change in October 2026?',
        ['Orders'],
        ['Norway'],
        october,
      ),
      weekly: 30,
    },
    {
      tool: 'get_context',
      args: get('Why are orders in Germany low for yesterday?', ['Orders'], ['Germany'], {
        from: '2026-11-01',
        to: '2026-11-30',
      }),
      weekly: 22,
    },
    {
      tool: 'get_context',
      args: get(
        'Do United Kingdom orders this month include gift card payments?',
        ['Orders'],
        ['United Kingdom'],
        october,
      ),
      weekly: 10,
    },
    {
      tool: 'get_context',
      args: get(
        'What happened to orders in Spain in October 2026?',
        ['Orders'],
        ['Spain'],
        october,
      ),
      weekly: 16,
    },
    {
      tool: 'get_context',
      args: get('Why did units sold in Norway drop in August 2026?', ['Units sold'], ['Norway'], {
        from: '2026-08-01',
        to: '2026-08-31',
      }),
      weekly: 8,
    },
    {
      tool: 'get_context',
      args: get('What should I know about returns in France?', ['Returns'], ['France'], october),
      weekly: 8,
    },
    {
      tool: 'get_context',
      args: get('Why is discount cost in Italy low in May 2026?', ['Discount cost'], ['Italy'], {
        from: '2026-05-01',
        to: '2026-05-31',
      }),
      weekly: 6,
    },
    {
      tool: 'get_context',
      args: get(
        'How is return on ad spend in Norway this summer?',
        ['Return on ad spend'],
        ['Norway'],
        { from: '2026-06-01', to: '2026-09-30' },
      ),
      weekly: 8,
    },
    {
      tool: 'get_context',
      args: get(
        'Who counts as an active customer in Mexico?',
        ['Active customers'],
        ['Mexico'],
        october,
      ),
      weekly: 8,
    },
    {
      tool: 'get_context',
      args: get(
        'How did gross sales in the Netherlands change after online sales started again?',
        ['Gross sales'],
        ['Netherlands'],
        { from: '2026-09-01', to: '2026-10-31' },
      ),
      weekly: 6,
    },
    // The library starts in 2024: what agents ask about earlier finds nothing written down.
    {
      tool: 'get_context',
      args: get('Why did returns in Sweden jump in March 2023?', ['Returns'], ['Sweden'], {
        from: '2023-03-01',
        to: '2023-03-31',
      }),
      weekly: 8,
    },
    {
      tool: 'get_context',
      args: get('How did orders in Poland change in late 2023?', ['Orders'], ['Poland'], {
        from: '2023-10-01',
        to: '2023-12-31',
      }),
      weekly: 7,
    },
    { tool: 'get_context', args: { question: 'Why is it down this week?' }, weekly: 6 },
    { tool: 'find_context', args: { query: 'test accounts' }, weekly: 6 },
    { tool: 'read_context', args: { id: norway }, weekly: 5 },
  ]
}

/** The apps that call, by the name each gives itself, and their share of the calls. */
const apps = [
  ['claude-code', 6],
  ['claude-ai', 3],
  ['cursor', 2],
  ['chatgpt', 1],
] as const

const HOUR = 3_600_000
const DAY = 24 * HOUR

/** The blocks of 7 days before today that the calls reach back: the last whole month is always in. */
const WEEKS = 8

/**
 * When a question's calls were made: `weekly` in each of the eight blocks of 7 whole days before
 * today (UTC), spread over the days and working hours, and today as many as half a week's, spread
 * from midnight up to now. Blocks end at today, not at a Monday, so the last 7 full days (what
 * Asked this week counts) hold exactly `weekly` calls whichever day the demo is made: a count that
 * moved with the weekday would fall under the minimum on some, and hide the workspace's total.
 */
function hoursOf(weekly: number, now: Date, salt: number): Date[] {
  const midnight = Date.parse(`${now.toISOString().slice(0, 10)}T00:00:00Z`)
  const out: Date[] = []
  for (let w = WEEKS; w >= 1; w--)
    for (let i = 0; i < weekly; i++) {
      const day = Math.floor((i * 7) / weekly)
      const hour = 7 + ((i * 5 + salt * 3 + w) % 12)
      out.push(new Date(midnight - w * 7 * DAY + day * DAY + hour * HOUR))
    }
  const elapsed = Math.max(HOUR, now.getTime() - midnight)
  const today = Math.ceil(weekly / 2)
  for (let i = 0; i < today; i++)
    out.push(new Date(midnight + ((i + 0.5) / today) * elapsed - ((salt * 7 * 60_000) % HOUR)))
  return out.map((at) => new Date(Math.min(at.getTime(), now.getTime())))
}

/**
 * The agents' calls, through the MCP server on the live edition, from each app in turn, every
 * record dated to the hour of its call. Returns how many calls were made.
 */
async function askAgents(pool: pg.Pool, client: pg.Client, norway: string, now: Date) {
  const database = databaseFromPool(pool)
  const bundle = await database.transaction(null, (tx) =>
    liveServingBundle(tx, createBundleCache()),
  )
  const records: AnonymousRecord[] = []
  let stamp = now
  const { privateKey } = generateKeyPairSync('ed25519')
  const resource = 'http://localhost/mcp'
  const app = Fastify({ logger: false })
  registerMcpRoutes(app, {
    source: {
      bundle: () => Promise.resolve(bundle),
      // The seed's calls come one after the other in a moment; the client's request limit is for
      // real agents.
      policy: async (label) => {
        const policy = await loadServingPolicy(database, label)
        return {
          ...policy,
          rates: { ...policy.rates, client: 10_000, person: 10_000 },
          limits: {},
          client: policy.client && { ...policy.client, rate_per_minute: 10_000 },
        }
      },
    },
    store: {
      write: (batch) => {
        records.push(...batch)
        return Promise.resolve()
      },
      reportGap: () => Promise.resolve(''),
      feedback: () => Promise.resolve(),
      reply: () => Promise.resolve(undefined),
    },
    verifier: createDevVerifier(privateKey, resource, 'development'),
    resource,
    now: () => stamp,
    wallClock: () => new Date(),
  })
  const base = await app.listen({ host: '127.0.0.1', port: 0 })
  const token = await mintDevToken(privateKey, resource, {
    client: 'claude-code',
    scopes: ['read'],
  })
  const deck = apps.flatMap(([name, share]) => Array.from({ length: share }, () => name))
  const connected = new Map<string, Client>()
  const agent = async (name: string) => {
    const known = connected.get(name)
    if (known) return known
    const c = new Client({ name, version: '1.0.0' })
    await c.connect(
      new StreamableHTTPClientTransport(new URL(`${base}/mcp`), {
        requestInit: { headers: { Authorization: `Bearer ${token}` } },
      }),
    )
    connected.set(name, c)
    return c
  }
  const calls = asks(norway).flatMap((ask, a) =>
    hoursOf(ask.weekly, now, a).map((at) => ({ ...ask, at })),
  )
  try {
    for (const [i, call] of calls.entries()) {
      stamp = call.at
      const name = deck[i % deck.length]!
      // Each call names its app, as clients on protocol 2026-07-28 do with every request.
      await (
        await agent(name)
      ).callTool({
        name: call.tool,
        arguments: call.args,
        _meta: { [CLIENT_INFO_META_KEY]: { name, version: '1.0.0' } },
      })
    }
  } finally {
    for (const c of connected.values()) await c.close().catch(() => undefined)
    // Closing writes what the gateway still holds.
    await app.close()
  }
  // A partition for every month the calls reach, as the nightly job makes them ahead.
  const months = [...new Set(calls.map((c) => c.at.toISOString().slice(0, 7)))]
  for (const month of months)
    for (const table of ['deliveries', 'mcp_requests']) {
      const start = `${month}-01`
      const next = new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 1))
        .toISOString()
        .slice(0, 10)
      const partition = `${table}_${month.replace('-', '_')}`
      await client.query(
        `create table if not exists ${partition} partition of ${table}
           for values from ('${start} 00:00Z') to ('${next} 00:00Z')`,
      )
      // Owned by the owner role, as the nightly job's are: the next start grants on every table
      // as that role, and a partition left to the superuser would stop it.
      await client.query(`alter table ${partition} owner to ${localRoles.owner}`)
    }
  await writeRecords(client, records)
  // The weekly counts the nightly job keeps, for every whole week the calls reach.
  await client.query('select count(*) from cl_obs_weekly_rollup_due($1::date)', [
    now.toISOString().slice(0, 10),
  ])
  return calls.length
}

/**
 * What people and agents said about answers, and what AI cost: two reports from Ask through the
 * service, waiting for the owners of Sales; and, as the service would have kept them over the
 * weeks the calls reach, agents' reports on answers they got this week, the answers people marked
 * good or wrong in Ask (verdict, domain and hour only, FR-712) and this month's model spend.
 */
async function sayAndSpend(call: Call, client: pg.Client, norway: string, now: Date) {
  await call('POST', '/reports', 'maria', {
    question: 'How did orders in Norway change in October 2026?',
    itemId: norway,
    part: 'answer',
    what: 'It should say that parcels already on their way still arrived in the first days.',
  })
  await call('POST', '/reports', 'ines', {
    question: 'How did orders in Norway change in October 2026?',
    itemId: norway,
    part: 'item',
    what: 'The source link opens the notice in Norwegian only.',
  })
  const today = now.toISOString().slice(0, 10)
  const monday = shiftDate(today, -((new Date(`${today}T00:00:00Z`).getUTCDay() + 6) % 7))
  // Agents' reports, each on an answer an agent got this week, by the kind of agent that got it.
  await client.query(
    `insert into feedback (verdict, note, client_label, delivery_id, area_id, created_hour)
     select r.verdict::feedback_verdict, r.note, d.client_label, d.id, t.area_id,
            least(d.delivered_hour + interval '1 hour', date_trunc('hour', $2::timestamptz))
       from jsonb_to_recordset($3) as r(n int, verdict text, note text)
       join lateral (select d.* from deliveries d join topics t on t.id = d.topic_id
                      where d.delivered_hour >= $1::date and t.area_id is not null
                      order by d.delivered_hour, d.id offset r.n * 7 limit 1) d on true
       join topics t on t.id = d.topic_id`,
    [
      shiftDate(today, -6),
      now.toISOString(),
      JSON.stringify([
        { n: 0, verdict: 'helpful', note: null },
        { n: 1, verdict: 'missing', note: 'Nothing about returns in that market.' },
        { n: 2, verdict: 'helpful', note: null },
        { n: 3, verdict: 'unclear', note: 'Is this the whole month or the days so far?' },
        { n: 4, verdict: 'wrong', note: null },
        { n: 5, verdict: 'helpful', note: null },
      ]),
    ],
  )
  // Answers marked in Ask: each working day of the weeks the calls reach, more good than wrong,
  // two in three in Sales and the rest in Marketing, never after now.
  await client.query(
    `insert into assistant_ratings (verdict, area_id, created_hour)
     select case when (n + extract(doy from day)::int) % 6 = 0 then 'wrong' else 'helpful' end::feedback_verdict,
            case when n % 3 = 2 then 'area_marketing' else 'area_sales' end,
            day + make_interval(hours => 9 + n)
       from generate_series($1::date, $2::date, interval '1 day') day,
            generate_series(0, 6) n
      where extract(isodow from day) < 6 and day + make_interval(hours => 9 + n) < $3::timestamptz`,
    [shiftDate(monday, -7 * WEEKS), today, now.toISOString()],
  )
  // This month's model spend: Ask, and an answer test run from Settings, beside the weekly runs'
  // calls, which the scripted model answers at no cost.
  await client.query(
    `insert into llm_spend_monthly (month, feature, calls, cost_micros, provider)
     values ($1::date, 'assistant', 64, 3840000, 'mock'), ($1::date, 'eval', 1, 1250000, 'mock')
     on conflict (month, feature, provider) do update
       set calls = llm_spend_monthly.calls + excluded.calls,
           cost_micros = llm_spend_monthly.cost_micros + excluded.cost_micros`,
    [`${today.slice(0, 7)}-01`],
  )
}

/** What `loadStory` added. */
export type StoryCounts = { items: number; suggestions: number; calls: number }

/**
 * The demo's present on a database the demo was just loaded into (loadDemo), as a superuser at
 * `seedUrl`. Not idempotent: it publishes and suggests anew, so it runs once, right after the demo.
 * `now` is the present: the agents' calls reach back from it, and the service, the saved
 * questions' check and the alerts take today from it, so which items are past their check date
 * depends on `now` alone, never on the day the story is told. Its items fall due as long after
 * `now` as the library's do when loadDemo is given the same day (`checkDateOn`).
 */
export async function loadStory(seedUrl: string, now = new Date()): Promise<StoryCounts> {
  const today = now.toISOString().slice(0, 10)
  const clock = systemClock(today)
  const api = await openApi(seedUrl, clock)
  const client = new pg.Client({ connectionString: seedUrl })
  await client.connect()
  try {
    const { norway } = await tellStory(api.call, databaseFromPool(api.pool), today)
    const drivers = await tellDrivers(api.call)
    await client.query('begin')
    const calls = await askAgents(api.pool, client, norway, now)
    await sayAndSpend(api.call, client, norway, now)
    // Someone used Ask: the setup checklist's one step that leaves no other record.
    await client.query(
      `insert into setup_marks (step) values ('ask') on conflict (step) do nothing`,
    )
    await client.query('commit')
    // The alert job's conflict rule, once, so the owners of Sales find the conflict in their Inbox
    // from the first start; the job raises the rest on its schedule.
    await raiseAlerts(databaseFromPool(api.pool), clock, createBundleCache(), ['disagree'])
    // The saved questions checked once on what agents get now, as the check job would on its next
    // minute: Same, Changed and Needs a look; and the card for the one that needs a look, as the
    // alert job would raise it.
    await api.call('POST', '/saved-questions/check', 'ravi', {})
    await raiseAlerts(databaseFromPool(api.pool), clock, createBundleCache(), ['saved'])
    return { items: 3 + drivers, suggestions: 3, calls }
  } catch (error) {
    await client.query('rollback').catch(() => undefined)
    throw error
  } finally {
    await client.end()
    await api.close()
  }
}
