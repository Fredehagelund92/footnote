import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { Feed, LaterResult } from '../../src/contract/inbox.ts'
import { buildApp } from '../../src/server/app.ts'
import { systemClock } from '../../src/server/clock.ts'
import { identifier, localRoles } from '../../src/server/db/roles.ts'
import { createLogger } from '../../src/server/observability/logger.ts'
import { idleJobs } from '../server/idle-jobs.ts'
import { foundation, people } from './fixtures.ts'
import { apiDatabase, testDatabase } from './support.ts'

/*
  Later (FR-623) over authenticated HTTP: a person puts an Inbox card away until a day, for
  themselves only. The card stays in the other owners' Inboxes, the gap stays open, the read says
  when it comes back, and on that day it is back, with no job, until the person opens it. A decided
  card is never in Later. `owner` owns Finance, `admin` is an administrator: both get its gap card.
*/

const { client, url } = testDatabase()
const app = buildApp({
  database: apiDatabase(url),
  logger: createLogger({ level: 'silent' }),
  jobs: idleJobs(),
  clock: systemClock('2026-11-29'),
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
const ok = async <T>(response: ReturnType<typeof call>) => {
  const r = await response
  expect(r.statusCode, r.body).toBe(200)
  return r.json<T>()
}
const feed = (who: Who = 'owner', tab: 'needs' | 'all' = 'needs') =>
  ok<Feed>(call('GET', `/inbox/feed?tab=${tab}`, who))
const later = (cards: string[], until: string, who: Who = 'owner') =>
  call('POST', '/inbox/cards/later', who, { cards, until })
const bringBack = (cards: string[], who: Who = 'owner') =>
  ok<LaterResult>(call('POST', '/inbox/cards/later/back', who, { cards }))
/** A moment this many days from now, as the app sends the start of a day. */
const inDays = (days: number) => new Date(Date.now() + days * 86_400_000).toISOString()

let card = ''
let gapId = ''

beforeAll(async () => {
  await foundation(client)
  const topic = await client.query<{ id: string }>(
    `insert into topics (key,area_id,metric_keys,value_keys,month)
     values ('finance|orders|2026-11','finance','{metric:orders}','{}','2026-11-01') returning id::text`,
  )
  gapId = (
    await client.query<{ id: string }>(
      `insert into gaps (topic_id,type,opened_by_case) values ($1,'missing',1) returning id::text`,
      [topic.rows[0]!.id],
    )
  ).rows[0]!.id
  card = `gap:${gapId}`
  for (const name of ['owner', 'admin', 'author'] as const) {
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

describe('Later (FR-623)', () => {
  it('puts a card away for the person only, and leaves it with everyone else and the gap open', async () => {
    const until = inDays(3)
    expect(await ok<LaterResult>(later([card], until))).toEqual({ cards: [{ card, was: null }] })
    const mine = await feed()
    expect(mine.later).toEqual([{ card, until, back: false }])
    // It decides nothing: the card is still there, and its group still counts it.
    expect(mine.cards.map((c) => c.id)).toContain(card)
    expect(mine.groups).toContainEqual({ group: 'gap', count: 1 })
    // Nobody else sees it: the admin gets the same card, in no Later.
    const theirs = await feed('admin')
    expect(theirs.cards.map((c) => c.id)).toContain(card)
    expect(theirs.later).toEqual([])
    const status = await client.query<{ status: string }>(
      'select status::text from gaps where id=$1',
      [gapId],
    )
    expect(status.rows[0]!.status).toBe('open')
    // A new day replaces the old one and says what it was, so the app takes the change back.
    const next = inDays(10)
    expect(await ok<LaterResult>(later([card], next))).toEqual({ cards: [{ card, was: until }] })
    expect((await feed()).later).toEqual([{ card, until: next, back: false }])
    await bringBack([card])
  })

  it('refuses a day that passed and one more than a year ahead, and changes nothing', async () => {
    for (const until of [inDays(-1), inDays(400)]) {
      const r = await later([card], until)
      expect(r.statusCode, until).toBe(422)
    }
    expect((await later([card], inDays(-1))).json<{ message: string }>().message).toBe(
      'Pick a day after today.',
    )
    expect((await later([card], inDays(400))).json<{ message: string }>().message).toBe(
      'Pick a day within a year. Later always brings a card back.',
    )
    expect((await feed()).later).toEqual([])
  })

  it('brings a card back now, saying when it was due, and only the person’s own', async () => {
    const until = inDays(5)
    await ok(later([card], until))
    await ok(later([card], inDays(2), 'admin'))
    expect(await bringBack([card])).toEqual({ cards: [{ card, was: until }] })
    expect((await feed()).later).toEqual([])
    // The admin's own Later of the same card stays theirs.
    expect((await feed('admin')).later).toMatchObject([{ card, back: false }])
    expect(await bringBack([card])).toEqual({ cards: [] })
    await bringBack([card], 'admin')
  })

  it('brings a card back on its day with no job, until the person opens it', async () => {
    await ok(later([card], inDays(1)))
    // Opening a card that is still away keeps it away.
    await ok(call('POST', '/inbox/cards/read', 'owner', { cards: [card] }))
    expect((await feed()).later).toMatchObject([{ card, back: false }])
    // Its day came.
    await client.query(
      `update card_later set put_at=now()-interval '2 days', until=now()-interval '1 hour'
        where person_id=$1 and card=$2`,
      [people.owner, card],
    )
    expect((await feed()).later).toMatchObject([{ card, back: true }])
    await ok(call('POST', '/inbox/cards/read', 'owner', { cards: [card] }))
    expect((await feed()).later).toEqual([])
  })

  it('leaves a decided card out of Later, and has it open and not in Later when the decision is undone', async () => {
    const until = inDays(4)
    await ok(later([card], until))
    const decided = await ok<{ undo: { token: string } }>(
      call('POST', '/inbox/cards/decide', 'owner', { card, action: 'not_written' }),
    )
    const all = await feed('owner', 'all')
    expect(all.cards.find((c) => c.id === card)?.done).not.toBeNull()
    expect(all.later).toEqual([])
    await ok(call('POST', '/decisions/undo', 'owner', { token: decided.undo.token }))
    const after = await feed('owner', 'all')
    expect(after.cards.find((c) => c.id === card)?.done).toBeNull()
    expect(after.later).toEqual([])
  })

  it('lets a member keep a Later of their own, of the cards they get', async () => {
    const r = await later(['drafts:yours'], inDays(3), 'author')
    expect(r.statusCode, r.body).toBe(200)
    // A card the member does not get is never in their read.
    expect((await feed('author')).later).toEqual([])
    await bringBack(['drafts:yours'], 'author')
  })
})

describe('row security of what Later keeps', () => {
  /** Work as the API role, signed in as `who`, in a transaction rolled back after. */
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
  const put = (person: Who, key = 'gap:one') =>
    client.query(
      "insert into card_later (person_id,card,until) values ($1,$2,now()+interval '1 day')",
      [people[person], key],
    )

  it('keeps each person’s rows to them', async () => {
    await as('owner', async () => {
      await put('owner')
      await expect(put('admin')).rejects.toThrow(/row-level security/)
    })
    await put('admin', 'gap:theirs')
    await as('owner', async () => {
      expect(
        (await client.query('select * from card_later where person_id<>$1', [people.owner])).rows,
      ).toEqual([])
      // Another person's row is neither changed nor taken away.
      expect(
        (await client.query("update card_later set until=now()+interval '2 days' returning 1"))
          .rows,
      ).toEqual([])
      expect((await client.query('delete from card_later returning 1')).rows).toEqual([])
    })
    await client.query("delete from card_later where card='gap:theirs'")
  })

  it('takes only a card’s name, and a time after it was put away', async () => {
    await expect(as('owner', () => put('owner', 'not a card'))).rejects.toThrow(
      /card_later_card_check/,
    )
    await expect(
      as('owner', () =>
        client.query(
          "insert into card_later (person_id,card,until) values ($1,'gap:one',now()-interval '1 minute')",
          [people.owner],
        ),
      ),
    ).rejects.toThrow(/card_later_until_check/)
  })

  it('grants the serving and analytics roles nothing on it', async () => {
    for (const role of [localRoles.serve, localRoles.readonly]) {
      await client.query('begin')
      try {
        await client.query(`set local role ${identifier(role)}`)
        await expect(client.query('select 1 from card_later limit 1'), role).rejects.toMatchObject({
          code: '42501',
        })
      } finally {
        await client.query('rollback')
      }
    }
  })
})
