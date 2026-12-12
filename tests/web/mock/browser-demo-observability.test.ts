import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import type * as Obs from '@/api/mock/data/observability'
import type * as Inbox from '@/api/mock/data/inbox'
import type * as Alerts from '@/api/mock/data/alerts'
import type * as Asked from '@/api/mock/data/asked'
import type * as Review from '@/api/mock/data/review'

/*
  In the browser demo the store credit conflict is about the United Kingdom, so Observability's
  topics move a market, and agents found what the seeded demo has written for orders in Spain, so
  the 9 calls about it are Checked and nothing says they found nothing: the totals by answer stay
  the Inbox's own, and the alert opens a topic that exists. The mock is loaded again under the
  switch, as browser-demo.test.ts does.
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
let alerts: typeof Alerts
let asked: typeof Asked
let review: typeof Review
let normalReview: typeof Review
let normal: Sums

beforeAll(async () => {
  vi.resetModules()
  normalReview = await import('@/api/mock/data/review')
  normal = sums((await import('@/api/mock/data/observability')).topicSeed)
  vi.stubEnv('VITE_BROWSER_DEMO', 'on')
  vi.resetModules()
  demo = await import('@/api/mock/data/observability')
  inbox = await import('@/api/mock/data/inbox')
  alerts = await import('@/api/mock/data/alerts')
  asked = await import('@/api/mock/data/asked')
  review = await import('@/api/mock/data/review')
})
afterAll(() => {
  vi.unstubAllEnvs()
  vi.resetModules()
})

describe("the browser demo's topics", () => {
  it("add up by answer as the default demo does, Spain's 9 Checked", () => {
    expect(sums(demo.topicSeed)).toEqual({
      ...normal,
      grounded: normal.grounded! + 9,
      missing: normal.missing! - 9,
    })
    const spain = demo.topicSeed.find((t) => t.id === 'orders-spain')!
    expect(spain.week).toMatchObject({ grounded: 10, missing: 0 })
    expect(spain.gap).toBeUndefined()
    expect(inbox.week).toMatchObject({ asked: 142, found: 126, nothing: 16 })
  })

  it('say nowhere that agents found nothing about orders in Spain', () => {
    const spain = /Spain/
    expect(inbox.cards.filter((c) => c.type === 'gap' && spain.test(c.title))).toEqual([])
    expect(alerts.RAISED.filter((r) => spain.test(r.title))).toEqual([])
    expect(demo.reportSeed.filter((r) => spain.test(r.title))).toEqual([])
    expect(asked.askedSeeds.filter((a) => spain.test(a.title))).toEqual([])
  })

  it('serve no draft about orders in Spain, as the default demo does', () => {
    expect(normalReview.reviews.map((r) => r.id)).toContain('gap-spain')
    expect(review.reviews.map((r) => r.id)).not.toContain('gap-spain')
    expect(review.reviews.filter((r) => /Spain/.test(r.title))).toEqual([])
  })

  it('hold the topic the Inbox alert opens', () => {
    const alert = inbox.cards.find((c) => c.id === 'alert-orders-norway')!
    const id = new URL(alert.alert!.href, 'http://x').searchParams
      .get('dock')!
      .replace('topic.', '')
    expect(demo.topicSeed.map((t) => t.id)).toContain(id)
  })
})
