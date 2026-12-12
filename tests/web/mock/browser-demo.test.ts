import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import type { createMockApi as CreateMockApi } from '@/api/mock'
import type * as BrowserDemo from '@/api/mock/browser-demo'
import type * as World from '@/api/mock/data/world'
import type { LoopTurn } from '@contract/answer'
import exampleAnswers from '@/api/mock/data/loop-answers-examples.json'
import seedItems from '@/api/mock/data/seed-items.json'
import { DEMO_TODAY } from '@/lib/today'
import { generateItems } from '../../../db/seed/fixtures/items.ts'
import { checkDateOn, people, vocabulary } from '../../../db/seed/fixtures/reference-data.ts'
import { readmeQuestion } from '../../e2e-seed/readme-question.ts'

/*
  The browser demo (src/web/api/mock/browser-demo.ts): the mock built with VITE_BROWSER_DEMO=on, as
  the public site publishes it. It tells the demo's present as the service seeds it: the README's
  question reads Checked with the customs rule first, as the README says, and the store credit
  conflict is about the United Kingdom (data/credit-market.ts). It says it is the invented demo, no
  model is connected, and nothing serves agents. Ask's example questions each answer as a local
  install does, with turns recorded on the seeded demo, and every item they name opens: the seed's
  own, copied word for word (data/seed-items.json). Any other question is told that only they can be
  answered here, with no answer line. Each module reads the switch as it loads, so the mock is
  loaded again under it.
*/

let api: ReturnType<typeof CreateMockApi>['api']
let mock: typeof World
let demo: typeof BrowserDemo

beforeAll(async () => {
  vi.stubEnv('VITE_BROWSER_DEMO', 'on')
  vi.resetModules()
  const { createMockApi } = await import('@/api/mock')
  mock = await import('@/api/mock/data/world')
  demo = await import('@/api/mock/browser-demo')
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
    expect(answer.sources.slice(0, 2)).toEqual(['itm_gift_store_credit', 'itm_gift_card_only'])
  })

  it('says it is the invented demo, with no model and nothing for agents to reach', async () => {
    expect((await api.getSignInMethod()).demo).toBe(true)
    expect((await api.getSession()).answeredBy).toBe('reader')
    expect((await api.getSettings()).mcpAddress).toBeNull()
  })

  it("answers each of Ask's example questions as the seeded demo does, the README's question first", async () => {
    expect(demo.demoAsk.questions[0]).toBe(readmeQuestion)
    const recorded = exampleAnswers as unknown as Record<string, LoopTurn>
    expect(Object.keys(recorded)).toEqual(demo.demoAsk.questions)
    const states = []
    for (const question of demo.demoAsk.questions) {
      const answer = await api.ask({ question })
      expect(answer.choices).toBeUndefined()
      expect(answer.sources, question).toEqual(recorded[question]!.sources)
      states.push(answer.state)
    }
    expect(states).toEqual(['grounded', 'conflict', 'grounded', 'grounded'])
    // Spain's, as the seeded demo answers it: the returns rules from 21 July 2025 first.
    const spain = await api.ask({ question: demo.demoAsk.questions[3] })
    expect(spain.sources[0]).toBe('itm_em0gqc83')
  })

  it('holds every item the example answers name, so each opens', () => {
    const held = new Set(mock.facts.map((f) => f.id))
    const named = new Set(JSON.stringify(exampleAnswers).match(/\bitm_[a-z0-9_]+\b/g))
    expect([...named].filter((id) => !held.has(id))).toEqual([])
  })

  it("holds the seed's items word for word, their check dates moved to the demo's today", () => {
    const seed = new Map(generateItems().map((i) => [i.id, i]))
    const name = (id: string) => [
      ...vocabulary.metrics.filter((m) => m.id === id).map((m) => m.name),
      ...vocabulary.dimensions.filter((d) => d.id === id).map((d) => d.name),
    ]
    for (const f of seedItems) {
      const i = seed.get(f.id)!
      expect(i, f.id).toBeDefined()
      const value = (d: string, v: string) =>
        vocabulary.dimensions.find((x) => x.id === d)!.values.find((x) => x.id === v)!.name
      expect(f, f.id).toMatchObject({
        title: i.title,
        summary: i.summary,
        ...(i.body ? { body: i.body } : {}),
        kind: i.kind,
        domain: i.areaId.replace('area_', ''),
        where: [
          ...i.scope.metrics.flatMap(name),
          ...i.scope.dimensions.flatMap(name),
          ...i.scope.dimensionValues.map((v) => value(v.dimension, v.value)),
        ],
        valid: { from: i.validity.start },
        checkedBy: people.find((p) => p.id === i.ownerId)!.name,
        source: i.evidence[0]!.url,
        quote: i.evidence[0]!.quote,
        ...(i.reviewDate ? { reviewDate: checkDateOn(i.reviewDate, DEMO_TODAY) } : {}),
      })
      if (!i.reviewDate) expect(f.reviewDate, f.id).toBeUndefined()
    }
  })

  it('tells any other question that only the example questions are answered here', async () => {
    const answer = await api.ask({ question: 'Why did sign-ups in Denmark fall last week?' })
    expect(answer.state).toBeNull()
    expect(answer.sources).toEqual([])
    expect(answer.read).toEqual([])
    expect(answer.text).toBe(demo.demoAsk.other.join('\n\n'))
    expect(answer.choices).toEqual(demo.demoAsk.questions)
  })
})

describe('the mock outside the browser demo', () => {
  it('answers a question it holds no turn for as one nothing covers', async () => {
    vi.unstubAllEnvs()
    vi.resetModules()
    const { createMockApi } = await import('@/api/mock')
    const answer = await createMockApi().api.ask({
      question: 'Why did sign-ups in Denmark fall last week?',
    })
    expect(answer.state).toBe('missing')
    expect(answer.choices).toBeUndefined()
  })
})
