import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import type * as Obs from '@/api/mock/data/observability'
import type * as Inbox from '@/api/mock/data/inbox'

/*
  In the browser demo the store credit conflict is about the United Kingdom, so Observability's
  topics move a market: the totals by answer stay the Inbox's own, and the alert opens a topic that
  exists. The mock is loaded again under the switch, as browser-demo.test.ts does.
*/

type Sums = Record<string, number>
const sums = (topics: typeof Obs.topicSeed): Sums => {
  const out: Sums = { grounded: 0, partial: 0, conflict: 0, stale: 0, missing: 0 }
  for (const t of topics)
    for (const k of Object.keys(out)) out[k]! += t.week[k as keyof typeof t.week]
  return out
}

let demo: typeof Obs
let inbox: typeof Inbox
let normal: Sums

beforeAll(async () => {
  vi.resetModules()
  normal = sums((await import('@/api/mock/data/observability')).topicSeed)
  vi.stubEnv('VITE_BROWSER_DEMO', 'on')
  vi.resetModules()
  demo = await import('@/api/mock/data/observability')
  inbox = await import('@/api/mock/data/inbox')
})
afterAll(() => {
  vi.unstubAllEnvs()
  vi.resetModules()
})

describe("the browser demo's topics", () => {
  it('add up by answer as the default demo does', () => {
    expect(sums(demo.topicSeed)).toEqual(normal)
  })

  it('hold the topic the Inbox alert opens', () => {
    const alert = inbox.cards.find((c) => c.id === 'alert-orders-norway')!
    const id = new URL(alert.alert!.href, 'http://x').searchParams
      .get('dock')!
      .replace('topic.', '')
    expect(demo.topicSeed.map((t) => t.id)).toContain(id)
  })
})
