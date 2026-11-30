import Fastify from 'fastify'
import pino from 'pino'
import { describe, expect, it } from 'vitest'
import type { Database } from '../../src/server/db/database.ts'
import { relayAfterChanges } from '../../src/server/modules/notifications/index.ts'

/*
  A process that runs no relay of its own (FOOTNOTE_JOBS=off) relays the outbox once after each
  answer to a change through the API, so the inbox items the change made still arrive.
*/

function serve(query: () => Promise<unknown[]>) {
  const passes: string[] = []
  const database = {
    query: async (sql: string) => {
      passes.push(sql)
      return query()
    },
  } as unknown as Database
  const lines: string[] = []
  const logger = pino({ level: 'error' }, { write: (line: string) => void lines.push(line) })
  const app = Fastify()
  relayAfterChanges(app, database, logger)
  app.get('/api/v1/items', () => ({ items: [] }))
  app.post('/api/v1/items', () => ({ saved: true }))
  app.post('/oauth/token', () => ({ token: 'none' }))
  return { app, passes, lines }
}

describe('relaying after a change', () => {
  it('relays after a change through the API, and not after a read or another path', async () => {
    const { app, passes } = serve(() => Promise.resolve([{ relayed: 0, delivered: 0 }]))
    await app.inject({ method: 'GET', url: '/api/v1/items' })
    await app.inject({ method: 'POST', url: '/oauth/token' })
    expect(passes).toHaveLength(0)
    const answer = await app.inject({ method: 'POST', url: '/api/v1/items' })
    expect(answer.json()).toEqual({ saved: true })
    expect(passes).toEqual(['select relayed, delivered from cl_outbox_relay($1)'])
  })

  it('logs a relay that fails, and the change is still answered', async () => {
    const { app, lines } = serve(() => Promise.reject(new Error('database is down')))
    const answer = await app.inject({ method: 'POST', url: '/api/v1/items' })
    expect(answer.statusCode).toBe(200)
    expect(lines.join('')).toContain('outbox relay failed')
  })
})
