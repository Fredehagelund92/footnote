import { generateKeyPairSync, randomUUID } from 'node:crypto'
import Fastify, { type FastifyInstance } from 'fastify'
import { afterAll, beforeAll } from 'vitest'
import { demoDrivers } from '../../../db/seed/fixtures/drivers.ts'
import type { Draft } from '../../../src/domain/draft.ts'
import { buildApp } from '../../../src/server/app.ts'
import { systemClock } from '../../../src/server/clock.ts'
import { createDevVerifier, mintDevToken } from '../../../src/server/mcp/auth.ts'
import { registerMcpRoutes } from '../../../src/server/mcp/gateway.ts'
import { createEditionSource } from '../../../src/server/modules/editions/index.ts'
import { createLogger } from '../../../src/server/observability/logger.ts'
import { idleJobs } from '../../server/idle-jobs.ts'
import { apiDatabase, servingPool } from '../../integration/support.ts'
import { devPeople, TODAY } from '../http/demo-week.ts'
import type { AsOf, FootnoteSide } from '../ask-eval/agent-answerer.ts'
import { askWorld } from './ask-world.ts'

/*
  The demo week for the outside agent (the figures harness, docs/evaluations.md, "The agent
  answerers"): the week at scale, as Ask's reach test has it, with the demo's thirteen published
  drivers (db/seed/fixtures/drivers.ts) told through the service's own API by the owners who tell
  them in the demo, which the week alone does not hold. Footnote's MCP then runs on the same
  database, two ways: with the lab switch FOOTNOTE_LAB_DRIVERS off, which is arm Off, and on, which
  arms D and A read (ask-eval/arms.ts). Each gateway is the real MCP server code on a loopback
  port, as the eval arm (src/server/modules/evals/arm.ts) runs it, answering as of noon of the day
  the case is asked on, and counting nothing as demand.
*/

const resource = 'http://localhost/mcp'
const market = (id: string) => ({ dimension: 'dim:market', value: `val:market/${id}` })

/** A driver as its owner publishes it (the demo's own story, db/seed/story.ts `tellDrivers`). */
const draftOf = (d: (typeof demoDrivers)[number]): Draft => ({
  kind: 'driver',
  areaId: d.areaId,
  moves: { from: `metric:${d.from}`, to: `metric:${d.to}`, way: d.way, part: !!d.part },
  summary: d.summary,
  scope: { metrics: [], dimensions: [], dimensionValues: (d.markets ?? []).map(market) },
  ...(d.since ? { validity: { start: d.since, end: null } } : {}),
  evidence: [{ url: d.source, quote: d.quote, date: '2026-10-05' }],
})

export function figuresWorld() {
  const world = askWorld({ atScale: true })
  const { privateKey } = generateKeyPairSync('ed25519')
  /** The day asked on, which the gateways answer as of: set by each chat from its case. */
  const asOf: AsOf = { day: TODAY }
  const gateways: FastifyInstance[] = []
  let seeding: Promise<void> | null = null

  /** Publishes the demo's drivers as the owners who tell them. */
  async function tellDrivers() {
    const app = buildApp({
      database: apiDatabase(world.url),
      logger: createLogger({ level: 'silent' }),
      jobs: idleJobs(),
      clock: systemClock(TODAY),
      devPeople: devPeople(),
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
    try {
      for (const d of demoDrivers) {
        // A driver that clashes with a published one about the same two metrics is answered as
        // unrelated, as the demo's story does, until it publishes.
        const relations: { itemId: string; relation: string }[] = []
        for (;;) {
          const response = await app.inject({
            method: 'POST',
            url: '/api/v1/items/publish',
            headers: { ...(await signIn(d.by)), 'idempotency-key': randomUUID() },
            payload: { draft: draftOf(d), ...(relations.length ? { relations } : {}) },
          })
          if (response.statusCode === 200) {
            if (!response.json<{ published?: boolean }>().published)
              throw new Error(`${d.by}'s driver ${d.from} to ${d.to} was not published`)
            break
          }
          const clashes =
            response.statusCode === 422
              ? (response.json<{ data?: { clashes?: { itemId: string }[] } }>().data?.clashes ?? [])
              : []
          const fresh = clashes.filter((c) => !relations.some((r) => r.itemId === c.itemId))
          if (!fresh.length)
            throw new Error(`${d.by} could not publish ${d.from} to ${d.to}: ${response.body}`)
          for (const { itemId } of fresh) relations.push({ itemId, relation: 'unrelated' })
        }
      }
    } finally {
      await app.close()
    }
  }

  beforeAll(async () => {
    // Registered after the week's own beforeAll, so the week is seeded first.
    seeding = tellDrivers().then(raiseMcpLimits)
    await seeding
  }, 600_000)

  /**
   * An agent asks a few calls a question and a run asks several hundred a minute, so the limits an
   * install keeps (30 a minute a person, 120 a client) refuse it. They are what the run tests
   * least: raised in this database only, which the file drops when it ends.
   */
  async function raiseMcpLimits() {
    await world.client.query(
      `insert into settings_versions (key, version, value, reason)
       select 'limits.mcp_requests_per_minute', coalesce(max(version), 0) + 1,
              '{"person": 100000, "client": 100000}', 'figures world'
         from settings_versions where key = 'limits.mcp_requests_per_minute'`,
    )
    await world.client.query(
      `insert into settings_versions (key, version, value, reason)
       select 'limits.mcp_rate_per_minute', coalesce(max(version), 0) + 1,
              (select jsonb_object_agg(k, 100000) from settings_current, jsonb_object_keys(value) k
                where key = 'limits.mcp_rate_per_minute'), 'figures world'
         from settings_versions where key = 'limits.mcp_rate_per_minute'`,
    )
    await world.client.query(
      `update client_policies set rate_per_minute = 100000 where client_label = 'eval'`,
    )
  }
  afterAll(async () => {
    await Promise.all(gateways.map((g) => g.close()))
  })

  /**
   * Footnote's MCP on the week's database with the lab switch on or off, on a loopback port:
   * its address and the token of its `eval` client. Nothing it serves counts as demand.
   */
  async function footnote(switchOn: boolean): Promise<FootnoteSide> {
    await seeding
    const app = Fastify({ logger: false })
    const discard = () => Promise.resolve()
    registerMcpRoutes(app, {
      source: createEditionSource(servingPool(world.url), undefined, { drivers: switchOn }),
      store: {
        write: discard,
        reportGap: () => Promise.resolve(''),
        feedback: discard,
        reply: () => Promise.resolve(undefined),
      },
      verifier: createDevVerifier(privateKey, resource, 'test'),
      resource,
      now: () => new Date(`${asOf.day}T12:00:00Z`),
      wallClock: () => new Date(),
    })
    gateways.push(app)
    const base = await app.listen({ host: '127.0.0.1', port: 0 })
    const token = await mintDevToken(privateKey, resource, {
      client: 'eval',
      scopes: ['read'],
      expiresIn: '6h',
    })
    return { url: `${base}/mcp`, token }
  }

  return { ...world, asOf, footnote }
}
