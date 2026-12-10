import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import type { createMockApi as CreateMockApi } from '@/api/mock'
import type * as World from '@/api/mock/data/world'
import { readmeQuestion } from '../../e2e-seed/readme-question.ts'

/*
  The browser demo (src/web/api/mock/browser-demo.ts): the mock built with VITE_BROWSER_DEMO=on, as
  the public site publishes it. It tells the demo's present as the service seeds it: the README's
  question reads Checked with the customs rule first, as the README says, and the store credit
  conflict is about the United Kingdom (data/credit-market.ts). It says it is the invented demo, no
  model is connected, and nothing serves agents. Each module reads the switch as it loads, so the
  mock is loaded again under it.
*/

let api: ReturnType<typeof CreateMockApi>['api']
let mock: typeof World

beforeAll(async () => {
  vi.stubEnv('VITE_BROWSER_DEMO', 'on')
  vi.resetModules()
  const { createMockApi } = await import('@/api/mock')
  mock = await import('@/api/mock/data/world')
  api = createMockApi({ browserDemo: true }).api
})
afterAll(() => {
  vi.unstubAllEnvs()
  vi.resetModules()
})

describe('the browser demo', () => {
  it("answers the README's question Checked, with the customs rule first", async () => {
    const answer = await api.ask({ question: readmeQuestion })
    expect(answer.state).toBe('grounded')
    expect(answer.sources[0]).toBe('itm_norway_stop')
    expect(answer.text).toContain('A new customs rule stopped all online sales to Norway')
  })

  it('has the store credit conflict about the United Kingdom, as the seeded demo has it', async () => {
    const pair = mock.facts.filter((f) => f.id.startsWith('itm_gift_'))
    expect(pair.map((f) => f.title)).toEqual([
      'United Kingdom orders count store credit',
      'United Kingdom orders are card and cash payments only',
    ])
    for (const f of pair) expect(f.where).toEqual(['Orders', 'United Kingdom'])
    const answer = await api.ask({
      question: 'Do United Kingdom orders include store credit or not?',
    })
    expect(answer.state).toBe('conflict')
    expect(answer.sources).toEqual(['itm_gift_store_credit', 'itm_gift_card_only'])
  })

  it('says it is the invented demo, with no model and nothing for agents to reach', async () => {
    expect((await api.getSignInMethod()).demo).toBe(true)
    expect((await api.getSession()).answeredBy).toBe('reader')
    expect((await api.getSettings()).mcpAddress).toBeNull()
  })
})
