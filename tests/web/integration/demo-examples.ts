import { fileURLToPath } from 'node:url'
import type { LoopTurn } from '@contract/answer'
import { createHttpApi } from '@/api/http'
import { demoAsk } from '@/api/mock/browser-demo'
import { buildApp } from '../../../src/server/app.ts'
import { systemClock } from '../../../src/server/clock.ts'
import { createLogger } from '../../../src/server/observability/logger.ts'
import { readDevPeople } from '../../../src/server/modules/auth/index.ts'
import { idleJobs } from '../../server/idle-jobs.ts'
import { apiDatabase } from '../../integration/support.ts'

const peopleFile = fileURLToPath(new URL('../../../db/seed/people.local.yml', import.meta.url))

/**
 * How a local install answers the browser demo's example questions (demoAsk): each asked through
 * the web app's own binding on a database the demo and its story were loaded into, on `today`, as
 * Ravi Kapoor, whom the browser demo signs in as, with no model key, so the scripted reader
 * answers. The turns, by question.
 */
export async function installAnswers(url: string, today: string) {
  const app = buildApp({
    database: apiDatabase(url),
    jobs: idleJobs(),
    logger: createLogger({ level: 'silent' }),
    clock: systemClock(today),
    devPeople: await readDevPeople(peopleFile),
  })
  const address = await app.listen({ host: '127.0.0.1', port: 0 })
  try {
    // A browser keeps the session cookie and sends its origin; this jar does both.
    let cookie = ''
    const jar: typeof fetch = async (request, init) => {
      const headers = new Headers(
        init?.headers ?? (request instanceof Request ? request.headers : undefined),
      )
      if (cookie) headers.set('cookie', cookie)
      headers.set('origin', address)
      const response = await fetch(request, { ...init, headers })
      const set = response.headers.getSetCookie()
      if (set.length) cookie = set.map((c) => c.split(';')[0]).join('; ')
      return response
    }
    const api = createHttpApi({ baseUrl: `${address}/api/v1`, fetch: jar })
    await api.signIn({ name: 'Ravi Kapoor' })
    const turns: Record<string, LoopTurn> = {}
    for (const question of demoAsk.questions) turns[question] = (await api.ask({ question })).loop!
    return turns
  } finally {
    await app.close()
  }
}

/**
 * What a reader compares between two answers to one question: its state, how many items apply,
 * and the items it gives, in order, by title (the story's items have new ids on each install).
 */
export const answerOf = (turn: LoopTurn) => ({
  state: turn.state,
  apply: /^(\d+) of /.exec(turn.footer.denominator ?? '')?.[1] ?? null,
  items: turn.items.map((item) => item.title),
})
