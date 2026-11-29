import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { ObsAgents } from '../../src/contract/observability.ts'
import { buildApp } from '../../src/server/app.ts'
import { systemClock } from '../../src/server/clock.ts'
import type { DevPerson } from '../../src/server/modules/auth/index.ts'
import { topicsOfWeek } from '../../src/server/modules/answer/service.ts'
import { createLogger } from '../../src/server/observability/logger.ts'
import { idleJobs } from '../server/idle-jobs.ts'
import { foundation, servingEdition } from './fixtures.ts'
import { apiDatabase, testDatabase, transaction } from './support.ts'

/*
  Partly read on the service (FR-604, the topics stress test's F1): a call whose question had
  words left over has a topic of its own. Observability counts those calls on one line, from shown
  counts alone, and never as a row or a subject beside the clean topic they resemble; the numbers
  over the range still count them. The week counted is 16 to 22 October 2026.
*/

const { client, url } = testDatabase()
const today = '2026-10-23'
const devPeople: DevPerson[] = ['owner', 'admin'].map((name) => ({
  email: `${name}@example.test`,
  name,
  roles: [],
}))
const database = apiDatabase(url)
const app = buildApp({
  database,
  jobs: idleJobs(),
  logger: createLogger({ level: 'silent' }),
  devPeople,
  clock: systemClock(today),
})
const origin = 'http://localhost'

async function view(name: string): Promise<ObsAgents> {
  const signIn = await app.inject({
    method: 'POST',
    url: '/api/v1/auth/sign-in',
    headers: { origin, 'x-footnote-csrf': 'dev-sign-in' },
    payload: { email: `${name}@example.test` },
  })
  expect(signIn.statusCode, signIn.body).toBe(200)
  const response = await app.inject({
    method: 'GET',
    url: '/api/v1/observability/agents?range=7',
    headers: {
      cookie: signIn.cookies.map((c) => `${c.name}=${c.value}`).join('; '),
      'x-footnote-csrf': signIn.json<{ csrfToken: string }>().csrfToken,
      origin,
      'idempotency-key': randomUUID(),
    },
  })
  expect(response.statusCode, response.body).toBe(200)
  return response.json<ObsAgents>()
}

const topics: Record<string, string> = {}
async function topic(name: string, area: string, partly: boolean) {
  const { rows } = await client.query<{ id: string }>(
    `insert into topics (key, area_id, metric_keys, value_keys, month, partly_read)
     values ($1, $2, '{metric:orders}', '{}', '2026-10-01', $3) returning id::text`,
    [`${area}|metric:orders||2026-10${partly ? '|partly' : ''}`, area, partly],
  )
  topics[name] = rows[0]!.id
}
async function calls(name: string, n: number, edition: string) {
  await client.query(
    `insert into deliveries (delivered_hour, client_label, caller, edition_seq, overlay_seq,
                             tool_schema_digest, topic_id, scope, status, answer_state, app_family)
     select '2026-10-20T10:00:00Z', 'claude-code', 'agent', $1, 0, 'digest', $2, '{}', 'no_match',
            'missing', 'claude_code'
       from generate_series(1, $3)`,
    [edition, topics[name], n],
  )
}

beforeAll(async () => {
  await foundation(client)
  let edition = ''
  await transaction(client, async () => {
    edition = (await servingEdition(client)).edition
  })
  await client.query(
    `create table if not exists deliveries_2026_10 partition of deliveries
       for values from ('2026-10-01 00:00Z') to ('2026-11-01 00:00Z')`,
  )
  await topic('clean', 'finance', false)
  await topic('partly', 'finance', true)
  await topic('elsewhere', 'marketing', true)
  // Six clean questions about Orders; seven about places the definitions do not have, read as
  // Orders with words left over; five more of those in another domain.
  await calls('clean', 6, edition)
  await calls('partly', 7, edition)
  await calls('elsewhere', 5, edition)
  await client.query(
    "insert into gaps (topic_id, type, opened_by_case) values ($1, 'missing', 3)",
    [topics.partly],
  )
  await app.ready()
})
afterAll(async () => {
  await app.close()
})

describe('Partly read on Overview (obs.agents)', () => {
  it('keeps partly read topics out of the rows and the subjects, and adds them up on one line', async () => {
    const admin = await view('admin')
    expect(admin.state).toBe('normal')
    expect(admin.numbers.asked).toBe(18)
    expect(admin.topics.map((t) => t.id)).toEqual([topics.clean])
    expect(admin.topics[0]!.total).toBe(6)
    expect(admin.subjects.flatMap((s) => s.topics)).toEqual([topics.clean])
    expect(admin.partlyRead).toEqual({ total: 12, atLeast: 12 })
    // Six found nothing about the clean scope: under five would not count, six does, and the
    // partly read calls never join it.
    expect(admin.notFound.map((s) => s.topics)).toEqual([[topics.clean]])
  })

  it("counts an owner's own domains only", async () => {
    const owner = await view('owner')
    expect(owner.topics.map((t) => t.id)).toEqual([topics.clean])
    expect(owner.partlyRead).toEqual({ total: 7, atLeast: 7 })
  })
})

describe('Partly read never joins the clean topic it resembles', () => {
  it("does not add to a draft's reach: the week's topics leave partly read ones out", async () => {
    const week = await database.transaction(null, (tx) => topicsOfWeek(tx, today))
    expect(week.topics.map((t) => t.id)).toEqual([topics.clean])
    expect(week.topics[0]!.calls).toBe(6)
  })

  it("does not show a partly read topic's gap as the card of the clean topic row", async () => {
    const admin = await view('admin')
    expect(admin.topics.find((t) => t.id === topics.clean)!.gap).toBeNull()
  })
})
