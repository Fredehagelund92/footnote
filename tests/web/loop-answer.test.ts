// @vitest-environment jsdom
import * as React from 'react'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import type { DefinitionCard, DriversTold, LoopTurn, ToldDriver } from '@contract/answer'
import type { Answer } from '@/model/ask'
import type { Turn } from '@/model/ask-turn'
import { dimensionHue } from '@domain/ask-nouns'
import examples from '@/api/mock/data/loop-examples.json'
import { usedTurn } from '@/api/mock/loop-used'
import { handToWritingHelp, openDock } from '@/lib/dock'

/*
  Ask's loop answers as the page draws them (direction C, FR-349, FR-718 to FR-720), in every state
  the service wrote on the demo week (src/web/api/mock/data/loop-examples.json, written by
  tests/web/integration/ask-loop-shapes.test.ts), and on a workspace of teams and sprints: the
  state and its fixed sentence, the words with their chips, the evidence in its fixed order, an
  overview's groups, and every chip a button that says what it is, whose card opens on a press.
*/

const world = vi.hoisted(() => ({
  me: { name: 'Jon Abara', role: 'Owner of Sales, admin', owns: ['area_sales'], admin: true },
  writes: [] as { op: string; input: unknown }[],
  failing: new Set<string>(),
  // The library's rows the answer's items are read against: who checked them, their check date.
  facts: [] as { id: string; checkedBy: string; checkedOn: string; reviewDate?: string }[],
  definitions: [] as { name: string; type: string; group?: string; tool?: string }[],
}))
vi.mock('@/lib/workspace', () => ({
  useFacts: () => world.facts,
  useFact: () => undefined,
  useMe: () => world.me,
  useDomains: () => ({
    area_sales: {
      id: 'area_sales',
      name: 'Sales',
      owners: ['Jon Abara'],
      covers: 'Orders.',
      text: '',
    },
    area_customer_value: {
      id: 'area_customer_value',
      name: 'Customer value',
      owners: ['Alex Moreau'],
      covers: 'Churn.',
      text: '',
    },
  }),
  usePeople: () => [world.me, { name: 'Ravi Kapoor', role: 'Admin', owns: [], admin: true }],
}))
vi.mock('@/lib/definitions', () => ({
  useDefinitions: () => world.definitions,
  meaningOf: (_all: unknown, d: unknown) => d,
  alsoCalled: () => [],
}))
vi.mock('@/api/queries', () => ({
  useAgentConnections: () => [],
  useSettings: () => ({ tools: {} }),
  // The names a chip's card counts and opens by (name-card.tsx).
  useVocabulary: () => ({
    metrics: [{ name: 'Tickets closed' }],
    dimensions: [
      {
        id: 'team',
        name: 'Team',
        count: 1,
        values: [{ id: 'billing', name: 'Billing' }],
        definition: '',
      },
    ],
  }),
  useWrite: () => (op: string, input: unknown) => {
    world.writes.push({ op, input })
    const word = (input as { word?: string }).word
    if (word && world.failing.has(word)) return Promise.reject(new Error('down'))
    return Promise.resolve({ id: 'g1' })
  },
}))
vi.mock('@/lib/dock', () => ({
  openDock: vi.fn(),
  inPanel: vi.fn(),
  openFromButton: vi.fn(),
  closeDock: vi.fn(),
  useDock: () => null,
  handToWritingHelp: vi.fn(),
}))
// Reading items ahead needs the app's query cache, which a static drawing has not.
vi.mock('@/lib/read-ahead', () => ({ useReadAhead: () => () => ({}), useReadCitedAhead: () => {} }))
vi.mock('@/lib/shown-answers', () => ({
  answerKey: () => 'k',
  keepShown: () => {},
  markReportSent: () => {},
  useReportSent: () => false,
  useShownAnswer: () => undefined,
}))
vi.mock('@/lib/router', async (original) => ({
  ...(await original<Record<string, unknown>>()),
  useRoute: () => ({ path: '/ask', query: new URLSearchParams() }),
}))

const { AskedAtLine, LoopAnswerBody, LoopReadLine } =
  await import('@/components/footnote/loop-answer')
const { loopParts } = await import('@/components/footnote/loop-parts')
const { AnswerActions, ReportLine, SomethingWrong } = await import('@/components/footnote/answer')
const parts = { ...loopParts, AnswerActions, ReportLine, SomethingWrong }
const { loopAnswerOf } = await import('@/api/http-ask')
const turnModule = await import('@/model/ask-turn')
const { doneTurn } = turnModule

beforeAll(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
})
let root: Root | undefined
let host: HTMLElement | undefined
afterEach(() => {
  act(() => root?.unmount())
  host?.remove()
  world.facts = []
})
const names = {
  metric: (k: string) => k,
  value: (k: string) => k,
  metricKey: () => undefined,
}
function render(turn: LoopTurn, question = 'A question?') {
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  const answer = loopAnswerOf(turn, question, names)
  act(() =>
    root!.render(
      React.createElement(LoopAnswerBody, { parts, turn: doneTurn(answer), latest: true }),
    ),
  )
  return host
}
const example = (id: keyof typeof examples) => examples[id].turn as unknown as LoopTurn
/** The words on screen: what a screen reader alone hears (`sr-only`) left out. */
const text = (el: Element) => {
  const shown = el.cloneNode(true) as Element
  for (const hidden of shown.querySelectorAll('.sr-only')) hidden.remove()
  return shown.textContent?.replace(/\s+/g, ' ').trim() ?? ''
}
/** A control's name: its label, or what it says, a screen reader's words included. */
const nameOf = (el: Element) => {
  const label = el.getAttribute('aria-label')
  if (label) return label
  const said = el.cloneNode(true) as Element
  for (const hidden of said.querySelectorAll('[aria-hidden="true"]')) hidden.remove()
  return said.textContent?.replace(/\s+/g, ' ').trim() ?? ''
}
/**
 * A chip's card, opened as a pointer rests on the chip: a press may open the pane instead. A name's
 * card opens after 300 ms, with its words loaded on their own (name-card-body.tsx).
 */
async function cardOf(chip: HTMLElement, name: string) {
  await act(async () => {
    chip.dispatchEvent(new MouseEvent('mouseenter', { bubbles: false }))
    chip.dispatchEvent(new MouseEvent('mousemove', { bubbles: true }))
    await new Promise((r) => setTimeout(r, 400))
  })
  await act(async () => {
    await import('@/components/footnote/name-card-body')
    await new Promise((r) => setTimeout(r, 0))
  })
  return [...document.querySelectorAll(`[aria-label="${name}"]`)].find((e) => e !== chip)
}
const buttons = (el: Element, name: RegExp) =>
  [...el.querySelectorAll('[role="button"], button')].filter((b) =>
    name.test(b.getAttribute('aria-label') ?? b.textContent ?? ''),
  )

describe("Ask's loop answer, state by state", () => {
  it('Checked: no sentence beside the state, the words with chips, then what was used', () => {
    const el = render(example('loop-checked'))
    expect(text(el)).toContain('Checked')
    expect(text(el)).not.toContain('This is written down and checked.')
    expect(buttons(el, /^Orders, metric$/)).toHaveLength(1)
    expect(buttons(el, /, value$/).length).toBeGreaterThan(0)
    // What it rests on, as a chip with its title under the words, without a press.
    const item = example('loop-checked').items.find((i) => i.n === 1)!
    const chips = el.querySelector('[data-sources]')!
    expect(text(chips)).toContain(item.title)
    expect(buttons(chips, /^Source 1: /)).toHaveLength(1)
  })

  it('Not found: one sentence, the closest written counted by value with four rows, the owners, and Write context', () => {
    const el = render(example('loop-missing'))
    expect(text(el)).toContain('Nothing published about this yet.')
    expect(text(el)).toContain('Written nearest about')
    const rows = el.querySelectorAll('li')
    expect(rows.length).toBe(4)
    const more = [...el.querySelectorAll('button')].find((b) => /^Show \d+ more$/.test(text(b)))
    expect(more).toBeDefined()
    act(() => more!.click())
    expect(el.querySelectorAll('li').length).toBe(example('loop-missing').closest!.items.length)
    // The gap card: what is not written, and, to its owner, Write context for it.
    const gap = el.querySelector('[data-gap]')!
    expect(gap.getAttribute('aria-label')).toBe('Not written yet: Orders in Poland')
    expect(text(gap)).toMatch(
      /^Orders in PolandNo published context item covers it yet\. It is yours to write/,
    )
    expect(buttons(gap, /^Write context for Orders in Poland$/)).toHaveLength(1)
    // An owner writes it: the button for who knows is for a reader who may only suggest.
    expect(buttons(gap, /^I know what happened/)).toHaveLength(0)
    expect(text(el)).toMatch(/^.*0 of 38 published context items you can see apply/)
  })

  it('Stopped: one sentence first, then the plain read with its answer line and evidence', () => {
    const sentence =
      'Ask stopped at its time limit of 30 seconds before it had an answer, so this is what is written, as agents get it.'
    // A stop is a stop: the service gives it no state, and the page says Stopped in its place.
    const el = render({
      ...example('loop-missing'),
      kind: 'stopped',
      text: sentence,
      stopped: 'time',
      state: null,
    })
    const shown = text(el)
    // What it read, on the working line above, then the sentence.
    expect(shown).toMatch(/^What Ask read · \d+Stopped/)
    expect(shown).toContain(`Stopped${sentence}`)
    expect(shown).not.toMatch(/Not found|Checked|Partial/)
    expect(el.querySelector('[data-gap]')).toBeNull()
    expect(shown).not.toContain('Nothing it wrote was checked')
  })

  const searched = (turn: LoopTurn, question: string) => {
    const el = render(turn, question)
    const search = buttons(el, /^Search for these words$/)
    expect(search).toHaveLength(1)
    // No page of its own, and the words never go into an address.
    expect(search[0]!.getAttribute('href')).toBeNull()
    const opened: unknown[] = []
    const seen = (e: Event) => opened.push((e as CustomEvent).detail)
    window.addEventListener('footnote:open', seen)
    try {
      act(() => (search[0] as HTMLElement).click())
    } finally {
      window.removeEventListener('footnote:open', seen)
    }
    expect(opened).toHaveLength(1)
    return (opened[0] as { overlay: string; words: string }).words
  }
  const nothingRead = { body: [], items: [], sources: [] }

  it('Stopped with nothing read: Search for these words hands over the words Ask read, never an address', () => {
    const words = searched(
      { ...example('loop-stopped'), ...nothingRead },
      'Give me all about orders in poland',
    )
    expect(words).toBe('Orders Poland')
  })

  it('Stopped with nothing read and no metric or market: no Search button, Ask again stays', () => {
    const el = render(
      { ...example('loop-stopped'), ...nothingRead, subject: null },
      'give me everything we know about churn',
    )
    expect(buttons(el, /^Search for these words$/)).toHaveLength(0)
  })

  it('Not found, for a reader who may not write: Tell the owner, which files the subject and says it was sent', async () => {
    const owner = world.me
    world.me = { name: 'Ines Duarte', role: 'Suggests context', owns: [], admin: false }
    world.writes.length = 0
    try {
      const el = render(example('loop-missing'))
      expect(text(el)).not.toMatch(/Write context/)
      const tell = [...el.querySelectorAll('button')].find((b) => text(b) === 'Tell the owner')
      expect(tell).toBeDefined()
      expect(text(el.querySelector('[data-gap]')!)).toContain(
        'Jon Abara and Sofia Brandt, the owners of Sales, can write it.',
      )
      expect(text(el.querySelector('[data-gap]')!)).toContain(
        'Tell the owner sends only what it is about, never your words.',
      )
      // Who knows what happened writes it in the editor, which sends it to the owners as a
      // suggestion: about the subject, and nothing is sent from here.
      const knows = buttons(el.querySelector('[data-gap]')!, /^I know what happened to /)
      expect(knows.map((b) => [text(b), b.getAttribute('aria-label')])).toEqual([
        ['I know what happened', 'I know what happened to Orders in Poland'],
      ])
      const opens = new URL(knows[0]!.getAttribute('href')!, 'https://x.test')
      expect(opens.pathname).toBe('/context/new')
      expect(opens.searchParams.get('about')).toBe('Orders|Poland')
      await act(async () => {
        tell!.click()
        await Promise.resolve()
      })
      // The subject's metric and values, and no date since none was named: nothing of the words.
      expect(world.writes).toEqual([
        { op: 'tellOwner', input: { about: ['metric:orders', 'value:market/poland'] } },
      ])
      // Before: who can write it, by name, and that only what it is about is sent.
      // After: who was told, by name.
      expect(text(el.querySelector('[data-gap]')!)).toContain(
        'Sent to Jon Abara and Sofia Brandt, the owners of Sales. It waits in their Inbox.',
      )
      expect([...el.querySelectorAll('button')].some((b) => text(b) === 'Tell the owner')).toBe(
        false,
      )
      expect(buttons(el, /^I know what happened/)).toHaveLength(0)
    } finally {
      world.me = owner
    }
  })

  const ebitda = (): LoopTurn => ({
    ...example('loop-missing'),
    state: null,
    subject: null,
    owners: [],
    closest: null,
    text: 'Nothing written covers EBITDA, so Ask has no definition of it to give you.',
    body: [
      {
        t: 'p',
        runs: [
          {
            t: 'text',
            text: 'Nothing written covers EBITDA, so Ask has no definition of it to give you.',
          },
        ],
      },
    ],
    unknown: ['EBITDA'],
  })

  it('A word the reads found nothing under: Tell an admin sends the word alone, and says who was told', async () => {
    const owner = world.me
    world.me = { name: 'Ines Duarte', role: 'Suggests context', owns: [], admin: false }
    world.writes.length = 0
    try {
      const el = render(ebitda(), 'What is our EBITDA definition?')
      const gap = el.querySelector('[data-gap]')!
      expect(gap.getAttribute('aria-label')).toBe('Not written yet: “EBITDA”')
      expect(text(gap)).toContain(
        'No published metric, other name or context item uses this word yet. Ravi Kapoor, an admin, can add it.',
      )
      expect(text(gap)).toContain('Only this word is sent, never your question.')
      // A word names no subject to write about: nobody is asked what happened.
      expect(buttons(gap, /^I know what happened/)).toHaveLength(0)
      const tell = buttons(gap, /^Tell an admin$/)
      expect(tell).toHaveLength(1)
      await act(async () => {
        ;(tell[0] as HTMLElement).click()
        await Promise.resolve()
      })
      expect(world.writes).toEqual([{ op: 'tellOwner', input: { about: [], word: 'EBITDA' } }])
      expect(text(gap)).toContain('Sent to Ravi Kapoor, an admin. It waits in their Inbox.')
    } finally {
      world.me = owner
    }
  })

  it('Tell an admin, retried after one word failed, sends only the word that failed', async () => {
    const owner = world.me
    world.me = { name: 'Ines Duarte', role: 'Suggests context', owns: [], admin: false }
    world.writes.length = 0
    world.failing = new Set(['ARR'])
    try {
      const el = render({ ...ebitda(), unknown: ['EBITDA', 'ARR'] }, 'What are our EBITDA and ARR?')
      const gap = el.querySelector('[data-gap]')!
      expect(text(gap)).toContain('uses these words yet. Ravi Kapoor, an admin, can add them.')
      const press = async () => {
        await act(async () => {
          ;(buttons(gap, /^Tell an admin$/)[0] as HTMLElement).click()
          await new Promise((done) => setTimeout(done))
        })
      }
      await press()
      expect(text(gap)).not.toContain('Sent to')
      world.failing = new Set()
      await press()
      expect(world.writes.map((w) => (w.input as { word: string }).word)).toEqual([
        'EBITDA',
        'ARR',
        'ARR',
      ])
      expect(text(gap)).toContain('Sent to')
    } finally {
      world.me = owner
      world.failing = new Set()
    }
  })

  it('A word the reads found nothing under, to an admin: Add it to Definitions, with the word in it', () => {
    const el = render(ebitda(), 'What is our EBITDA definition?')
    const gap = el.querySelector('[data-gap]')!
    expect(text(gap)).toContain('It is yours to add.')
    const [add] = buttons(gap, /^Add “EBITDA” to Definitions$/)
    expect(add!.getAttribute('href')).toBe('/definitions/new?name=EBITDA')
    expect(buttons(gap, /^Tell/)).toHaveLength(0)
  })

  it('A word the reads found nothing under, to an owner who is no admin: Add it to Definitions too, as New term is theirs', () => {
    const admin = world.me
    world.me = { ...admin, role: 'Owner of Sales', admin: false }
    try {
      const gap = render(ebitda(), 'What is our EBITDA definition?').querySelector('[data-gap]')!
      expect(text(gap)).toContain('It is yours to add.')
      expect(buttons(gap, /^Add “EBITDA” to Definitions$/)).toHaveLength(1)
    } finally {
      world.me = admin
    }
  })

  it('Two words the reads found nothing under, to an admin: They are yours to add, each by its own button', () => {
    const el = render({ ...ebitda(), unknown: ['EBITDA', 'ARR'] }, 'What are our EBITDA and ARR?')
    const gap = el.querySelector('[data-gap]')!
    expect(text(gap)).toContain('They are yours to add.')
    expect(buttons(gap, /^Add “.+” to Definitions$/).map((b) => b.getAttribute('href'))).toEqual([
      '/definitions/new?name=EBITDA',
      '/definitions/new?name=ARR',
    ])
  })

  it('makes the chips and the citations the buttons in the words, never a sentence', () => {
    const el = render(example('loop-conflict'))
    const words = el.querySelector('[data-answer-words]')!
    const pressable = [...words.querySelectorAll('[role="button"], button, [tabindex]')]
    expect(pressable.length).toBeGreaterThan(0)
    for (const b of pressable)
      expect(b.getAttribute('aria-label') ?? b.textContent).toMatch(
        /, (?:metric|value|dimension|domain|person)$|^Source \d+: /,
      )
    for (const block of words.querySelectorAll('p, li, span:not([role])'))
      expect([block.getAttribute('role'), block.getAttribute('tabindex')]).toEqual([null, null])
  })

  it('leaves the owners out when the words already name each of them', () => {
    const turn = example('loop-missing')
    const people = turn.owners.flatMap((o) => o.people)
    expect(people.length).toBeGreaterThan(0)
    const named: LoopTurn = {
      ...turn,
      body: [
        ...turn.body,
        {
          t: 'p',
          runs: [
            { t: 'text', text: 'Its owners are ' },
            ...people.map((id) => ({ t: 'noun' as const, id })),
          ],
        },
      ],
    }
    expect(text(render(named)).match(/owned by/g)).toBeNull()
  })

  it('says a domain once to a screen reader when the words after its chip name it (F9)', () => {
    const turn = example('loop-missing')
    const domain = turn.nouns.find((n) => n.id.startsWith('domain:'))!
    const owned = (after: string): LoopTurn => ({
      ...turn,
      body: [
        {
          t: 'p',
          runs: [
            { t: 'text', text: 'Jon Abara owns it in the ' },
            { t: 'noun', id: domain.id },
            { t: 'text', text: after },
          ],
        },
      ],
    })
    // What a screen reader reads: the words shown and those only it hears.
    const heard = (turn: LoopTurn) => render(turn).textContent.replace(/\s+/g, ' ')
    expect(heard(owned(' domain.'))).toContain(`owns it in the ${domain.name} domain.`)
    expect(heard(owned(', which has no rule.'))).toContain(
      `owns it in the ${domain.name}, domain, which has no rule.`,
    )
  })

  it('Conflict: the two that disagree side by side, who decides, and Compare the two', () => {
    const el = render(example('loop-conflict'))
    expect(text(el)).toContain('Two items say different things.')
    expect(text(el)).toContain('These two disagree')
    expect(text(el)).toMatch(/Which one holds is for the owners of Sales and Paid media to decide/)
    expect([...el.querySelectorAll('button')].some((b) => text(b) === 'Compare the two')).toBe(true)
  })

  it('Outdated: the item stays in sight as Needs a recheck, with its day, and an admin can mark it still true', () => {
    world.facts = [
      {
        id: 'itm_pfet8zj3',
        checkedBy: 'Tomas Eriksen',
        checkedOn: '20 Jun 2026',
        reviewDate: '2026-09-18',
      },
    ]
    const el = render(example('loop-stale'))
    // One name for it, with the day its check date passed, in the receipt and in its row.
    expect(text(el.querySelector('[data-receipt]')!)).toBe(
      '1 of 1 note. Needs a recheck since 18 Sept.',
    )
    expect(text(el.querySelector('[data-sources]')!)).toContain('Needs a recheck since 18 Sept')
    // The old names and the foot line that said it again are gone.
    expect(text(el)).not.toMatch(/Some of this may be old|may be out of date|check date/i)
    expect([...el.querySelectorAll('button')].some((b) => text(b) === 'Still true')).toBe(true)
    // The day a read gave is drawn as a day, never as the model's digits.
    expect(el.querySelector('time')?.getAttribute('dateTime')).toMatch(/^\d{4}-\d{2}-\d{2}$/)
  })

  it('Outdated, for a reader who may not check it: who can, by name, and no owners line of the subject', () => {
    const owner = world.me
    world.me = { name: 'Mia Chen', role: 'Member', owns: [], admin: false }
    try {
      const base = example('loop-stale')
      const el = render({
        ...base,
        owners: [{ domain: 'domain:area_marketing', people: ['person:tomas'] }],
        nouns: [...base.nouns, { id: 'person:tomas', name: 'Tomas Eriksen', of: null, type: null }],
      })
      expect(text(el.querySelector('[data-sources]')!)).toContain('Tomas Eriksen can check it.')
      expect(buttons(el, /^Still true/)).toHaveLength(0)
      expect(text(el)).not.toContain('is owned by')
    } finally {
      world.me = owner
    }
  })

  it('the receipt: Checked says who checked its note and when, Conflict keeps its sentence', () => {
    world.facts = [
      { id: 'itm_0tmqp7o1', checkedBy: 'Sofia Brandt', checkedOn: '12 Sep 2026' },
      { id: 'itm_spain_vat_in', checkedBy: 'Jon Abara', checkedOn: '12 Oct 2026' },
      { id: 'itm_spain_vat_out', checkedBy: 'Alex Moreau', checkedOn: '3 Oct 2026' },
    ]
    const receipt = (id: 'loop-checked') =>
      text(render(example(id)).querySelector('[data-receipt]')!)
    expect(receipt('loop-checked')).toBe('From 1 note, checked by Sofia Brandt on 12 Sept 2026.')
    const conflict = render(example('loop-conflict'))
    expect(text(conflict.querySelector('[data-receipt]')!)).toBe(
      'From 2 notes. Oldest check 3 Oct 2026, by Alex Moreau.',
    )
    expect(text(conflict)).toContain('Two items say different things.')
  })

  it('a citation mark: a note that needs a recheck has an amber edge, and says so to a screen reader', () => {
    const marks = (id: 'loop-stale' | 'loop-checked') =>
      buttons(render(example(id)).querySelector('[data-answer-words]')!, /^Source 1: /)
    const [due] = marks('loop-stale')
    expect(due!.firstElementChild!.className).toContain('ring-caution')
    expect(due!.getAttribute('aria-label')).toMatch(/, needs a recheck$/)
    const [live] = marks('loop-checked')
    expect(live!.className).not.toContain('ring-caution')
    expect(live!.getAttribute('aria-label')).not.toContain('recheck')
  })

  describe("a citation mark's card", () => {
    // A click as a browser sends it: with the kind of pointer that made it.
    const press = (el: Element, pointerType: 'touch' | 'mouse') => {
      const click = new MouseEvent('click', { bubbles: true })
      Object.defineProperty(click, 'pointerType', { value: pointerType })
      act(() => void el.dispatchEvent(click))
    }
    const mark = () => {
      world.facts = [
        {
          id: 'itm_pfet8zj3',
          checkedBy: 'Tomas Eriksen',
          checkedOn: '20 Jun 2026',
          reviewDate: '2026-09-18',
        },
      ]
      const el = render(example('loop-stale'))
      return buttons(el.querySelector('[data-answer-words]')!, /^Source 1: /)[0]!
    }

    it('a tap shows it first, with Open full width, and Open then opens the item', () => {
      const m = mark()
      vi.mocked(openDock).mockClear()
      press(m, 'touch')
      expect(vi.mocked(openDock)).not.toHaveBeenCalled()
      const card = document.body.querySelector('[role="dialog"]')!
      expect(text(card)).toContain('Checked20 Jun 2026, by Tomas Eriksen')
      expect(text(card)).toContain('Next checkwas due 18 Sept')
      const open = buttons(card, /^Open it$/)[0]!
      expect(open.className).toContain('h-11')
      act(() => (open as HTMLElement).click())
      expect(vi.mocked(openDock)).toHaveBeenLastCalledWith('context', 'itm_pfet8zj3')
    })

    it('a click with a pointer opens the item at once', () => {
      const m = mark()
      vi.mocked(openDock).mockClear()
      press(m, 'mouse')
      expect(vi.mocked(openDock)).toHaveBeenLastCalledWith('context', 'itm_pfet8zj3')
    })
  })

  it('the receipt: no note, no receipt', () => {
    expect(render(example('loop-missing')).querySelector('[data-receipt]')).toBeNull()
  })

  it('Sources: one row each in the order of their numbers, the first three, the rest behind Show n more', () => {
    const turn = usedTurn(5)
    const el = render(turn)
    const sources = el.querySelector('[data-sources]')!
    const rows = () => [...sources.querySelectorAll('ul[aria-label="Sources"] > li')]
    // A row's number names its item; the row says the day it was checked at its end.
    const named = () => rows().map((li) => nameOf(buttons(li, /^Source \d+: /)[0]!))
    expect(named()).toEqual(turn.items.slice(0, 3).map((i) => `Source ${i.n}: ${i.title}`))
    for (const li of rows()) expect(text(li)).toMatch(/checked \d+ \w+ \d{4}$/)
    const more = buttons(sources, /^Show 2 more sources$/)
    expect(more).toHaveLength(1)
    act(() => (more[0] as HTMLElement).click())
    expect(named()).toHaveLength(5)
    expect(buttons(sources, /more sources?$/)).toHaveLength(0)
  })

  it('Sources: pointing at a row lights its marks in the words', () => {
    const el = render(usedTurn(2))
    const chip = buttons(el.querySelector('[data-sources]')!, /^Source 2: /)[0] as HTMLElement
    const marks = () =>
      buttons(el.querySelector('[data-answer-words]')!, /^Source 2: /) as HTMLElement[]
    expect(marks().length).toBeGreaterThan(0)
    expect(marks().every((m) => !m.firstElementChild!.className.includes('bg-foreground'))).toBe(
      true,
    )
    act(() => chip.focus())
    expect(marks().every((m) => m.firstElementChild!.className.includes('bg-foreground'))).toBe(
      true,
    )
    // Only its own number's marks.
    const first = buttons(el.querySelector('[data-answer-words]')!, /^Source 1: /) as HTMLElement[]
    expect(first.every((m) => !m.firstElementChild!.className.includes('bg-foreground'))).toBe(true)
    act(() => chip.blur())
    expect(marks().every((m) => !m.firstElementChild!.className.includes('bg-foreground'))).toBe(
      true,
    )
  })

  it('Sources: an item due, out of date or archived is a row of the same shape, in its place, ending in why', () => {
    const base = usedTurn(5)
    const el = render({
      ...base,
      items: base.items.map((i, k) =>
        k === 1
          ? { ...i, status: 'due' as const }
          : k === 2
            ? { ...i, outOfDate: 'its check date has passed' }
            : k === 4
              ? { ...i, status: 'archived' as const }
              : i,
      ),
    })
    const sources = el.querySelector('[data-sources]')!
    const rows = [...sources.querySelectorAll('ul[aria-label="Sources"] > li')]
    // In the order of the numbers: three that need a look are always shown, so with two live ones
    // all five are, and nothing folds.
    expect(rows.map((li) => buttons(li, /^Source \d+: /)[0]?.getAttribute('aria-label'))).toEqual([
      expect.stringMatching(/^Source 1: /),
      expect.stringMatching(/^Source 2: /),
      expect.stringMatching(/^Source 3: /),
      expect.stringMatching(/^Source 4: /),
      expect.stringMatching(/^Source 5: /),
    ])
    expect(rows.map(text)).toEqual([
      expect.stringMatching(/checked \d+ \w+ \d{4}$/),
      expect.stringContaining('Needs a recheck'),
      expect.stringContaining('Needs a recheck'),
      expect.stringMatching(/checked \d+ \w+ \d{4}$/),
      expect.stringContaining('Archived'),
    ])
    expect(buttons(sources, /more sources?$/)).toHaveLength(0)
  })

  it('Sources: each pinned item needing a recheck has its own Still true and Edit, naming its title', () => {
    const base = usedTurn(4, { look: 2 })
    const turn = {
      ...base,
      items: base.items.map((i, k) =>
        k === 2 ? { ...i, status: 'due' as const, outOfDate: null } : i,
      ),
    }
    const el = render(turn)
    const pinned = [...el.querySelectorAll('[data-sources] li')].filter((li) =>
      text(li).includes('Needs a recheck'),
    )
    expect(pinned).toHaveLength(2)
    const marks = pinned.map((li) => buttons(li, /^Still true/))
    expect(marks.map((b) => b.map((m) => m.getAttribute('aria-label')))).toEqual([
      [`Still true: ${turn.items[1]!.title}`],
      [`Still true: ${turn.items[2]!.title}`],
    ])
    // None is left that does not say which item it marks.
    expect(buttons(el, /^Still true$/)).toHaveLength(0)
    // Beside it, Edit opens the item's editor with writing help asking what changed.
    expect(
      pinned.map((li) =>
        [...li.querySelectorAll('a')]
          .filter((a) => text(a) === 'Edit')
          .map((a) => [a.getAttribute('aria-label'), a.getAttribute('href')]),
      ),
    ).toEqual(
      [1, 2].map((k) => [
        [`Edit: ${turn.items[k]!.title}`, `/context/${turn.items[k]!.id}/edit?from=ask`],
      ]),
    )
    world.writes.length = 0
    act(() => (marks[1]![0] as HTMLElement).click())
    expect(world.writes.map((w) => [w.op, (w.input as { id: string }).id])).toEqual([
      ['editItem', turn.items[2]!.id],
    ])
  })

  it('Sources: an answer whose items are all live has no row that needs a look', () => {
    const el = render(usedTurn(4))
    const rows = [...el.querySelectorAll('[data-sources] li')]
    expect(rows.length).toBeGreaterThan(0)
    for (const li of rows) expect(text(li)).toMatch(/checked \d+ \w+ \d{4}$/)
  })

  it("A list: the count bold with what it is out of, then the read's items as rows", () => {
    const el = render(example('loop-list'))
    const bold = [...el.querySelectorAll('.font-semibold.tabular-nums')].map(text)
    expect(bold.length).toBeGreaterThanOrEqual(2)
    expect(el.querySelectorAll('li').length).toBe(
      example('loop-list').body.find((b) => b.t === 'list')?.t === 'list'
        ? (example('loop-list').body.find((b) => b.t === 'list') as { rows: string[] }).rows.length
        : 0,
    )
    expect(text(el)).toContain('From Footnote')
  })

  it("A long answer: the model's short list as a list, each line with its citation", () => {
    const el = render(example('loop-long'))
    const lines = [...el.querySelectorAll('ul.list-disc > li')]
    expect(lines.length).toBeGreaterThanOrEqual(2)
    for (const line of lines) expect(buttons(line, /^Source \d+: /).length).toBe(1)
  })

  it("From the help, in Markdown: bold labels, links, a numbered list and a table, never the model's asterisks", () => {
    const el = render(example('loop-help-markdown'), 'lets create my first context')
    const words = el.querySelector('[data-answer-words]')!
    expect(text(words)).not.toMatch(/\*\*|~~|\||`/)
    expect([...words.querySelectorAll('li > strong')].map(text)).toEqual([
      'Properties:',
      'Applies to:',
      'Source:',
    ])
    expect(text(words.querySelector('em')!)).toBe('know')
    expect(text(words.querySelector('code')!)).toBe('Definitions')
    expect(text(words.querySelector('s')!)).toBe('about')
    // A help page opens at its part, in a new tab; an address no read gave is words.
    const links = [...words.querySelectorAll('a')]
    expect(links.map((a) => [text(a), a.getAttribute('href')])).toEqual([
      ['Write context', '/docs/write-context#what-to-put-in-it'],
    ])
    expect(text(words)).toContain('such as the customs notice.')
    for (const a of links) {
      expect(a.target).toBe('_blank')
      expect(a.rel).toBe('noreferrer')
      expect(nameOf(a)).toMatch(/ \(opens in a new tab\)$/)
    }
    const steps = words.querySelector('ol')!
    expect(steps.getAttribute('start')).toBe('1')
    expect([...steps.querySelectorAll('li')].map(text)).toEqual([
      'Give it a title that is one plain sentence.',
      'Say what it is about not, if people mix it up.',
      'Publish it.',
    ])
    const table = words.querySelector('table')!
    expect([...table.querySelectorAll('th')].map(text)).toEqual(['Kind', 'When to pick it'])
    const rows = [...table.querySelectorAll('tbody tr')]
    expect(rows.map((tr) => [...tr.querySelectorAll('td')].map(text))).toEqual([
      ['Event', 'Something happened on a date'],
      ['Rule', 'A fixed way to read the numbers'],
    ])
    expect(text(table.querySelector('td strong')!)).toBe('Event')
  })

  it('From the help, how to do something: the screen it explains as an outline button, between the words and the help', () => {
    const el = render(example('loop-help-write'), 'How do I create my first context item?')
    const row = el.querySelector('[data-actions]')!
    const [write] = buttons(row, /^Write context$/)
    expect(write?.getAttribute('href')).toBe('/context/new')
    expect(write?.getAttribute('data-variant') ?? write?.className).toMatch(/outline/)
    // Under the words, above From the help.
    const help = [...el.querySelectorAll('p, span')].find((n) => n.textContent === 'From the help')!
    expect(row.compareDocumentPosition(help) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(text(el)).not.toMatch(/do:/)
  })

  describe('a quick action, by who reads it', () => {
    const asMe = (me: typeof world.me, run: () => void) => {
      const admin = world.me
      world.me = me
      try {
        run()
      } finally {
        world.me = admin
      }
    }
    const member = { name: 'Ines Duarte', role: 'Suggests context', owns: [], admin: false }
    const owner = { name: 'Jon Abara', role: 'Owner of Sales', owns: ['area_sales'], admin: false }
    const family: LoopTurn = {
      ...example('loop-help-write'),
      text: 'An owner of Sales, or an admin, picks the usual variant in its quick view.',
      actions: [
        {
          id: 'pick_usual_variant',
          family: {
            name: 'Revenue',
            domain: 'domain:area_sales',
            owners: ['Jon Abara', 'Sofia Brandt'],
          },
        },
      ],
      nouns: [{ id: 'domain:area_sales', name: 'Sales', of: null, type: null }],
    }

    it('to a member, Write context all the same: what they write goes to the owners as a suggestion', () =>
      asMe(member, () => {
        const row = render(example('loop-help-write')).querySelector('[data-actions]')!
        expect(buttons(row, /^Write context$/)).toHaveLength(1)
      }))

    it("to an owner of the metric's domain, Write context in that domain; to an owner of another, none", () => {
      const unwritten = () => example('loop-definition-unwritten')
      const ownerOf = (owns: string[]) => ({
        name: 'Noor Other',
        role: 'Owner',
        owns,
        admin: false,
      })
      asMe(ownerOf(['area_customer_value']), () => {
        const [write] = buttons(render(unwritten()), /^Write context about Churn rate$/)
        expect(write?.getAttribute('href')).toBe(
          '/context/new?metric=Churn+rate&domain=area_customer_value&from=ask',
        )
      })
      act(() => root?.unmount())
      host?.remove()
      asMe(ownerOf(['area_sales']), () => {
        expect(buttons(render(unwritten()), /^Write context/)).toHaveLength(0)
      })
    })

    it('to an admin, Invite people opens People', () => {
      const row = render(example('loop-help-invite')).querySelector('[data-actions]')!
      expect(buttons(row, /^Invite people$/)[0]?.getAttribute('href')).toBe('/settings/people')
    })

    it("to an owner who is no admin, Invite people opens their own domain's page", () =>
      asMe(owner, () => {
        const row = render(example('loop-help-invite')).querySelector('[data-actions]')!
        expect(buttons(row, /^Invite people$/)[0]?.getAttribute('href')).toBe(
          '/settings/domains/area_sales',
        )
      }))

    it('to a member, no button: who invites, by name, as their chips', () =>
      asMe(member, () => {
        const row = render(example('loop-help-invite')).querySelector('[data-actions]')!
        expect(buttons(row, /^Invite people$/)).toHaveLength(0)
        expect(text(row)).toBe('Invite people is for admins: Ravi Kapoor')
        expect(row.querySelectorAll('[role="button"]')).toHaveLength(1)
      }))

    it("a family's: to its domain's owner, a button to its quick view; to anyone else, its owners", () => {
      asMe(owner, () => {
        const row = render(family).querySelector('[data-actions]')!
        expect(buttons(row, /^Pick the usual variant$/)[0]?.getAttribute('href')).toBe(
          '/definitions?dock=def.Revenue',
        )
      })
      asMe(member, () => {
        const row = render(family).querySelector('[data-actions]')!
        expect(buttons(row, /^Pick the usual variant$/)).toHaveLength(0)
        expect(text(row)).toBe('The owners of Sales do this: Jon Abara and Sofia Brandt')
      })
    })

    it('Connect an agent opens the Connect dialog, which is no address', () => {
      const el = render({ ...example('loop-help-write'), actions: [{ id: 'connect_agent' }] })
      const [connect] = buttons(el.querySelector('[data-actions]')!, /^Connect an agent$/)
      expect(connect?.tagName).toBe('BUTTON')
      expect(connect?.getAttribute('href')).toBeNull()
    })
  })

  it('Markdown links: only to a web or mail address or a help page that exists; any other is words', () => {
    const turn: LoopTurn = {
      ...example('loop-help-markdown'),
      body: [
        {
          t: 'p',
          runs: [
            { t: 'text', text: 'Not ' },
            { t: 'text', text: 'a script', link: { url: 'javascript:alert(1)' } },
            { t: 'text', text: ', nor ' },
            { t: 'text', text: 'a page', link: { slug: 'no-such-page', id: '' } },
            { t: 'text', text: ', but ' },
            { t: 'text', text: 'mail', link: { url: 'mailto:ada@example.com' } },
            { t: 'text', text: '.' },
          ],
        },
      ],
    }
    const words = render(turn).querySelector('[data-answer-words]')!
    expect(text(words)).toBe('Not a script, nor a page, but mail.')
    expect([...words.querySelectorAll('a')].map((a) => a.getAttribute('href'))).toEqual([
      'mailto:ada@example.com',
    ])
  })

  it('A long paragraph: one sentence a line, five at most, then Show more; no "Nothing is written" once items were found', () => {
    const base = example('loop-checked')
    const turn: LoopTurn = {
      ...base,
      state: 'partial',
      subject: { ...base.subject!, uncovered: ['metric:orders'] },
      body: [
        {
          t: 'p',
          runs: Array.from({ length: 8 }, (_, i) => [
            { t: 'text' as const, text: `Sentence ${i + 1} of the answer` },
            { t: 'cite' as const, n: 1 },
            { t: 'text' as const, text: '. ' },
          ]).flat(),
        },
      ],
    }
    const el = render(turn)
    const lines = () => [...el.querySelectorAll('[data-answer-words] p')]
    expect(lines()).toHaveLength(5)
    expect(text(el)).not.toContain('Nothing is written about')
    const more = [...el.querySelectorAll('button')].find((b) => text(b) === 'Show 3 more')
    expect(more).toBeDefined()
    act(() => more!.click())
    expect(lines()).toHaveLength(8)
    expect(text(el)).not.toMatch(/Show \d+ more/)
  })

  it('Partial, citing nothing: the gap card only of a name no item is about, never over items about it (F3)', () => {
    const base = example('loop-checked')
    const partial = (unwritten: string[]): LoopTurn => ({
      ...base,
      state: 'partial',
      sources: [],
      subject: { ...base.subject!, uncovered: ['metric:net_revenue', ...unwritten], unwritten },
      body: [{ t: 'p', runs: [{ t: 'text', text: 'Net revenue is one figure, in euros.' }] }],
      text: 'Net revenue is one figure, in euros.',
    })
    expect(render(partial([])).querySelector('[data-gap]')).toBeNull()
    act(() => root?.unmount())
    host?.remove()
    // What nothing is written about is the gap card's: Orders, not Net revenue, which items cover.
    const gap = render(partial(['metric:orders'])).querySelector('[data-gap]')
    expect(gap?.getAttribute('aria-label')).toBe('Not written yet: Orders')
  })

  it('A list asked for: every line of it up to twelve, unfolded, after five sentences of prose at most', () => {
    const base = example('loop-checked')
    const line = (i: number) => [{ t: 'text' as const, text: `Metric ${i + 1}` }]
    const listed = (n: number): LoopTurn => ({
      ...base,
      body: [
        { t: 'p', runs: [{ t: 'text', text: `The domain has ${n} metrics:` }] },
        { t: 'ul', items: Array.from({ length: n }, (_, i) => line(i)) },
      ],
    })
    const all = render(listed(10), 'List the metrics in the Sales domain')
    expect(all.querySelectorAll('[data-answer-words] li')).toHaveLength(10)
    expect(text(all)).not.toMatch(/Show \d+ more/)
    act(() => root?.unmount())
    host?.remove()
    const long = render(listed(14), 'List the metrics in the Sales domain')
    expect(long.querySelectorAll('[data-answer-words] li')).toHaveLength(12)
    expect([...long.querySelectorAll('button')].some((b) => text(b) === 'Show 2 more')).toBe(true)
  })

  it('Definition: the label in place of a state, for an answer that uses no item', () => {
    const el = render(
      {
        ...example('loop-checked'),
        state: null,
        sources: [],
        defined: { names: ['Orders'], tool: 'Cube', cards: [] },
      },
      'What is orders?',
    )
    expect(text(el)).toMatch(/^What Ask read · 1Definition/)
    expect(text(el)).not.toMatch(/Checked|Partial|Not found/)
  })

  const card = {
    id: 'metric:orders',
    name: 'Orders',
    kind: 'metric' as const,
    words: 'The value of orders customers completed and paid for, in euros.',
    tool: 'Cube',
    member: 'sales.orders',
    group: 'Revenue',
    domain: { id: 'domain:area_sales', name: 'Sales' },
    owners: ['Jon Abara', 'Sofia Brandt'],
    context: { count: 3, items: [] as string[] },
    inWords: true,
  }
  const defining = (
    over: Partial<DefinitionCard>,
    words = 'Orders is the value of paid orders.',
  ) => {
    const base = example('loop-checked')
    return {
      ...base,
      state: null,
      sources: [],
      text: words,
      body: [{ t: 'p' as const, runs: [{ t: 'text' as const, text: words }] }],
      defined: { names: ['Orders'], tool: 'Cube', cards: [{ ...card, ...over }] },
    }
  }

  it('Definition card: the source words, where they come from, its domain and owners, and its context', () => {
    const base = example('loop-checked')
    const listed = base.items.map((i) => i.id)
    const el = render(defining({ context: { count: 5, items: listed } }), 'What is orders?')
    const shown = el.querySelector('[data-definition-card]')!
    expect(shown).not.toBeNull()
    // The words give the definition: the card stands in for them, as the answer.
    expect(text(el)).not.toContain('Orders is the value of paid orders.')
    expect(el.querySelector('[data-answer-words] [data-definition-card]')).not.toBeNull()
    expect(text(shown)).toContain('Metric in the Revenue group')
    expect(text(shown)).toContain(card.words)
    expect(text(shown)).toContain('From Cube, as sales.orders')
    expect(text(shown)).toMatch(/Owned by Jon Abara and Sofia Brandt, in Sales/)
    expect(buttons(shown, /^Open the definition$/)).toHaveLength(1)
    // Its context opens in the card: the rows a read of it returned, and how many more it found.
    const see = buttons(shown, /^See the 5 context items$/)[0] as HTMLElement
    expect(see.getAttribute('aria-expanded')).toBe('false')
    act(() => see.click())
    expect(shown.querySelectorAll('li')).toHaveLength(listed.length)
    expect(text(shown)).toContain(`${5 - listed.length} more were found than listed.`)
  })

  it('Definition card: under the words when they say more than the definition, with no rows to open', () => {
    const el = render(
      defining(
        { inWords: false },
        'Orders counts paid orders, and Net revenue starts from them after returns.',
      ),
      'How do orders differ from net revenue?',
    )
    expect(text(el)).toContain('Orders counts paid orders')
    const shown = el.querySelector('[data-definition-card]')!
    expect(el.querySelector('[data-answer-words] [data-definition-card]')).toBeNull()
    expect(text(shown)).toContain('3 context items about it')
    expect(buttons(shown, /^See the/)).toHaveLength(0)
  })

  it('Definition card: found by the words of its description, not a name, it says which', () => {
    const words =
      '**Orders-CPA** is marketing spend divided by first-time buyers. Distinct from **Returns-CPA**.'
    const el = render(
      defining(
        {
          id: 'metric:cost_per_acquisition',
          name: 'Cost per acquisition',
          words,
          mentions: 'Orders-CPA',
          inWords: false,
        },
        'Orders-CPA divides marketing spend by first-time buyers, and Returns-CPA by those who kept their first order.',
      ),
      'What is the difference between Orders-CPA and Returns-CPA?',
    )
    const shown = el.querySelector('[data-definition-card]')!
    expect(text(shown)).toContain('Its description mentions “Orders-CPA”')
    // A card a name found says nothing of the kind.
    expect(text(render(defining({}), 'What is orders?'))).not.toContain('Its description mentions')
  })

  it('Definition card: the source’s Markdown drawn, its marks never shown as characters', () => {
    const words =
      '**Cost-CPA** is outbound cost per acquired customer (`cost_eur / affiliate_ndcs`), _from totals_. See [the notes](https://wiki.example/cpa) or [this](javascript:alert(1)).'
    const el = render(defining({ words }), 'What is orders?')
    const quote = el.querySelector('[data-definition-card] blockquote')!
    expect(text(quote)).toBe(
      'Cost-CPA is outbound cost per acquired customer (cost_eur / affiliate_ndcs), from totals. See the notes or this.',
    )
    expect(quote.querySelector('strong')?.textContent).toBe('Cost-CPA')
    expect(quote.querySelector('code')?.textContent).toBe('cost_eur / affiliate_ndcs')
    expect(quote.querySelector('em')?.textContent).toBe('from totals')
    // Only a web or mail address is a link; any other stays words.
    expect([...quote.querySelectorAll('a')].map((a) => a.getAttribute('href'))).toEqual([
      'https://wiki.example/cpa',
    ])
  })

  // A family of metrics (invented: Partner fees), as the definitions read gives it to the page.
  const fees = {
    by: ['Currency'],
    variants: 2,
    meaning: 'Fees partners report on referred users in each currency.',
    own: [
      {
        values: ['USD'],
        words: 'Fees partners report on referred users in USD (EUR × row fx_usd).',
      },
    ],
    more: 0,
  }
  const agentWords =
    'Fees partners report on referred users in each currency. A family of 2 near-identical metrics, one for each currency. An item about it applies to every one of them.'

  it('Definition card of a family: called a family by what tells its variants apart, its meaning, then its variants’ own words (R7)', () => {
    const el = render(
      defining(
        { name: 'Partner fees', words: agentWords, family: fees, group: null, member: null },
        'Partner fees are what partners report.',
      ),
      'What is partner fees?',
    )
    const shown = el.querySelector('[data-definition-card]')!
    expect(text(shown)).toContain('Family of 2 metrics, by Currency')
    expect(text(shown)).not.toContain('Metric')
    // The meaning, then a list of the variants' own words, each after its values: never the
    // agent's text in one paragraph.
    const quote = shown.querySelector('blockquote')!
    expect(text(quote.querySelector('p')!)).toBe(fees.meaning)
    expect([...quote.querySelectorAll('li')].map((li) => text(li))).toEqual([
      'USD: Fees partners report on referred users in USD (EUR × row fx_usd).',
    ])
    expect(text(shown)).not.toContain('near-identical')
    // A family with no meaning: its variants say what it is, every one's words at full size.
    const none = render(
      defining(
        { name: 'Partner fees', words: agentWords, family: { ...fees, meaning: null } },
        'Partner fees are what partners report.',
      ),
      'What is partner fees?',
    )
    const said = none.querySelector('[data-definition-card] blockquote')!
    expect(text(said)).toMatch(/^Its 2 variants say what it is in their own words:USD: /)
    expect(said.querySelector('ul')?.className).not.toMatch(/text-sm/)
    expect(text(none)).not.toContain('No meaning yet')
  })

  it('Definition card of a family with no meaning: never stands in for the answer’s sentence (C1)', () => {
    // The sentence repeats a variant's words, which made the card stand in for it (S1).
    const words = 'Partner fees are what partners report, in USD (EUR × row fx_usd).'
    const el = render(
      defining(
        { name: 'Partner fees', family: { ...fees, meaning: null, source: { kind: 'none' } } },
        words,
      ),
      'What is partner fees?',
    )
    expect(text(el)).toContain(words)
    expect(el.querySelector('[data-answer-words] [data-definition-card]')).toBeNull()
    // With a meaning it still stands in.
    const meant = render(
      defining({ name: 'Partner fees', family: fees }, words),
      'What is partner fees?',
    )
    expect(text(meant)).not.toContain(words)
  })

  it('Definition card of a family with no meaning: Write what it means, to its owners and the admins only', () => {
    const none = (meaning: string | null) =>
      defining({ name: 'Partner fees', family: { ...fees, meaning, source: { kind: 'none' } } })
    const write = buttons(render(none(null)), /^Write what Partner fees means$/)
    expect(write).toHaveLength(1)
    act(() => (write[0] as HTMLElement).click())
    expect(vi.mocked(openDock)).toHaveBeenLastCalledWith('def', 'Partner fees', {
      meaning: 'write',
    })
    act(() => root?.unmount())
    host?.remove()
    expect(buttons(render(none(fees.meaning)), /^Write what Partner fees means$/)).toHaveLength(0)
    act(() => root?.unmount())
    host?.remove()
    const admin = world.me
    const as = (owns: string[]) => ({ name: 'Noor Other', role: 'Owner', owns, admin: false })
    try {
      world.me = { name: 'Ines Duarte', role: 'Suggests context', owns: [], admin: false }
      expect(buttons(render(none(null)), /^Write what Partner fees means$/)).toHaveLength(0)
      act(() => root?.unmount())
      host?.remove()
      world.me = as(['area_sales'])
      expect(buttons(render(none(null)), /^Write what Partner fees means$/)).toHaveLength(1)
      act(() => root?.unmount())
      host?.remove()
      world.me = as(['area_customer_value'])
      expect(buttons(render(none(null)), /^Write what Partner fees means$/)).toHaveLength(0)
    } finally {
      world.me = admin
    }
  })

  it('Definition card of a family: From names where its meaning comes from (C1, C4)', () => {
    const from = (
      source: NonNullable<DefinitionCard['family']>['source'],
      meaning: string | null = fees.meaning,
    ) => {
      const el = render(
        defining({ name: 'Partner fees', member: null, family: { ...fees, meaning, source } }),
        'What is partner fees?',
      )
      const line = el.querySelector('[data-definition-card] blockquote + div p')!
      const said = text(line)
      act(() => root?.unmount())
      host?.remove()
      return said
    }
    expect(from({ kind: 'base', values: ['EUR'], converted: [['USD']] })).toBe(
      'From Cube: the words of EUR, the variant USD is converted from',
    )
    expect(from({ kind: 'base', values: ['EUR'], converted: [['USD'], ['GBP']] })).toBe(
      'From Cube: the words of EUR, the variant the others are converted from',
    )
    expect(from({ kind: 'common', agree: 2 })).toBe('From Cube: the words its 2 variants share')
    expect(from({ kind: 'declared' })).toBe('Written for the family in Cube')
    expect(from({ kind: 'written', by: 'Sofia Brandt', on: '2026-10-20' })).toBe(
      'Written for the family by Sofia Brandt on 20 Oct 2026',
    )
    expect(from({ kind: 'none' }, null)).toBe('From Cube')
    // A turn written before the card knew says only the tool.
    expect(from(undefined)).toBe('From Cube')
  })

  it('Quoted definition of a family: its meaning and variants’ words, the word the question turns on marked in them (R6)', () => {
    const base = example('loop-checked')
    const el = render(
      {
        ...base,
        definitions: [
          {
            name: 'Partner fees',
            words: agentWords,
            family: fees,
            tool: 'Cube',
            mark: 'USD',
          },
        ],
      },
      'Why is partner fees in USD different from EUR?',
    )
    const figure = el.querySelector('figure')!
    expect(text(figure)).toContain('What the definition says about USD, in its own words')
    expect(figure.querySelector('mark')?.closest('li')).not.toBeNull()
    expect(text(figure.querySelector('blockquote')!)).not.toContain('near-identical')
  })

  it('A reply to the chat that read nothing and cites nothing: its words and the actions only', () => {
    const turn: LoopTurn = {
      ...example('loop-checked'),
      text: 'You are welcome.',
      body: [{ t: 'p', runs: [{ t: 'text', text: 'You are welcome.' }] }],
      state: null,
      sources: [],
      subject: null,
      definitions: [],
      read: [],
      footer: { denominator: null, notSeen: null, stale: null },
      reads: [],
      items: [],
      owners: [],
    }
    const el = render(turn, 'thanks!')
    expect(text(el)).toMatch(/^You are welcome\./)
    expect(text(el)).not.toMatch(/What Ask read|Definition|Used|records/)
  })

  it('A decline: its two sentences, then the questions to press, with no state and nothing read', () => {
    const said = [
      "Ask does not answer questions about one person's work.",
      'It can tell you who owns a domain or a metric, who last checked a context item and when, and what changed this week.',
    ]
    const turn: LoopTurn = {
      ...example('loop-checked'),
      text: said.join(' '),
      body: said.map((t) => ({ t: 'p' as const, runs: [{ t: 'text' as const, text: t }] })),
      state: null,
      sources: [],
      subject: null,
      definitions: [],
      read: [],
      footer: { denominator: null, notSeen: null, stale: null },
      reads: [],
      items: [],
      owners: [],
      choices: ['What changed this week?', 'List the conflicts'],
    }
    const el = render(turn, 'what did Tomas write this week?')
    expect(text(el)).toMatch(
      /^Ask does not answer questions about one person's work\.It can tell you who owns a domain or a metric, who last checked a context item and when, and what changed this week\.What changed this week\?List the conflicts/,
    )
    expect(text(el)).not.toMatch(/Checked|Not found|Partial|What Ask read|Used/)
  })

  it('A question back: the question and its readings as choices, with no state', () => {
    const el = render(example('loop-question'))
    expect(text(el)).toContain('Which switch do you mean?')
    expect(text(el)).not.toMatch(/Checked|Not found|Partial/)
  })

  it('An overview: the total of its groups, each group a heading with its count, long ones folded', () => {
    const turn = example('loop-overview')
    const el = render(turn, 'what do i need to handle?')
    const o = turn.overview!
    expect(text(el)).toContain(`${o.total} cards wait on you in your Inbox`)
    const headings = [...el.querySelectorAll('h3')]
    expect(headings.map((h) => h.textContent)).toEqual(o.groups.map((g) => `${g.name}${g.count}`))
    const long = o.groups.find((g) => g.rows.length > 4)!
    const all = [...el.querySelectorAll('button')].find((b) => text(b) === `Show all ${long.count}`)
    expect(all).toBeDefined()
    act(() => all!.click())
    const section = [...el.querySelectorAll('section')].find(
      (s) => s.getAttribute('aria-label') === long.name,
    )!
    expect(section.querySelectorAll('li').length).toBe(long.rows.length)
    // A group a page shows filtered links there.
    expect(
      [...el.querySelectorAll('a')].some((a) => a.getAttribute('href') === '/context?status=due'),
    ).toBe(true)
  })

  it("An overview: each row's citation after its title, one numbering in reading order", () => {
    const turn = example('loop-overview')
    const el = render(turn, 'what do i need to handle?')
    for (const b of buttons(el, /^Show all /)) act(() => (b as HTMLElement).click())
    const cited = [...el.querySelectorAll('section li')].flatMap((li) => {
      const row = li.querySelector('a, button, span.font-medium')!
      // A card's row cites its item after the link; an item's own title carries its number.
      const mark = buttons(li, /^Source \d+: /)[0]
      const own = /, source (\d+)$/.exec(row.textContent ?? '')
      if (!mark && !own) return []
      const title = own ? text(row).slice(0, -own[1]!.length).trim() : text(row)
      if (mark) {
        const [, n, named] = /^Source (\d+): (.*)$/.exec(mark.getAttribute('aria-label')!)!
        expect(row.compareDocumentPosition(mark) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
        expect((named ?? '').replace(/, needs a recheck$/, '')).toBe(title)
        return [{ n: Number(n), title }]
      }
      // The number is the title's last words.
      expect(row.textContent).toMatch(
        new RegExp(`^${title.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`),
      )
      return [{ n: Number(own![1]), title }]
    })
    expect(cited.length).toBeGreaterThan(3)
    // Numbers first come in reading order, 1, 2, 3 …; an item met again keeps its number.
    const first = [...new Set(cited.map((c) => c.n))]
    expect(first).toEqual(first.map((_, i) => i + 1))
    for (const c of cited) expect(cited.find((x) => x.n === c.n)!.title).toBe(c.title)
    expect(cited.length).toBeGreaterThan(first.length)
  })

  it("An overview code drew in the model's place: the model's lead line first, then the total", () => {
    const turn = example('loop-overview')
    const lead: LoopTurn['body'] = [
      {
        t: 'p',
        runs: [
          { t: 'text', text: 'Your Inbox holds ' },
          { t: 'count', value: '20', of: null },
          { t: 'text', text: ' cards.' },
        ],
      },
    ]
    const el = render({ ...turn, body: lead }, 'what do i need to handle?')
    const words = text(el.querySelector('[data-answer-words]')!)
    expect(words.startsWith('Your Inbox holds 20 cards.')).toBe(true)
    expect(words.indexOf('cards wait on you in your Inbox')).toBeGreaterThan(0)
    expect(el.querySelectorAll('[data-answer-words]')).toHaveLength(1)
  })

  it('An overview of the records: by status, what needs a check first', () => {
    const el = render(example('loop-overview-domain'))
    expect(el.querySelector('h3')?.textContent).toMatch(/^needs a recheck/)
  })
})

describe('Write context hands on what the person wrote, never a question', () => {
  const wrote =
    'Orders are currently not being processed due to a vendor issue. lets create context around that'
  /** Presses a link as a person does, with the keys given; the page itself never moves here. */
  const press = (link: Element, keys: MouseEventInit = {}) =>
    act(() => {
      link.addEventListener('click', (e) => e.preventDefault(), { once: true })
      link.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, ...keys }))
    })
  const handed = () => vi.mocked(handToWritingHelp).mock.calls.at(-1)?.[0]
  afterEach(() => vi.mocked(handToWritingHelp).mockClear())

  it('under a quick action, the sentence that says what happened, without the request to write it', () => {
    const row = render(example('loop-help-write'), wrote).querySelector('[data-actions]')!
    const [write] = buttons(row, /^Write context$/)
    // Nothing of the words goes in the address.
    expect(write!.getAttribute('href')).toBe('/context/new')
    press(write!)
    expect(handed()).toBe('Orders are currently not being processed due to a vendor issue.')
  })

  it('under a gap card, what was said; a question hands nothing on', () => {
    const said = 'Orders in Poland dropped because the courier went on strike.'
    const gap = render(example('loop-missing'), said).querySelector('[data-gap]')!
    press(buttons(gap, /^Write context for Orders in Poland$/)[0]!)
    expect(handed()).toBe(said)
    act(() => root?.unmount())
    host?.remove()
    const asked = render(example('loop-missing'), 'How many orders did Poland have last week?')
    press(buttons(asked.querySelector('[data-gap]')!, /^Write context for Orders in Poland$/)[0]!)
    expect(handed()).toBe('')
  })

  it('a click that opens the link in another tab hands nothing on', () => {
    const row = render(example('loop-help-write'), wrote).querySelector('[data-actions]')!
    press(buttons(row, /^Write context$/)[0]!, { metaKey: true })
    expect(handed()).toBe('')
  })
})

describe('what an answer did not tell', () => {
  it('is one closed line under the footer that opens to its items, each with why, and opens one on a press', () => {
    const turn = example('loop-checked')
    const notTold = turn.notTold!
    const el = render(turn)
    const line = buttons(el, /^Not told for these dates and this market: \d+/)
    expect(line).toHaveLength(1)
    expect(line[0]!.getAttribute('aria-expanded')).toBe('false')
    expect(text(el)).toContain(`${notTold.heading}: ${notTold.count}`)
    act(() => (line[0] as HTMLElement).click())
    const rows = [...el.querySelectorAll('li > button')]
    expect(rows).toHaveLength(Math.min(5, notTold.rows.length))
    expect(rows.length).toBeLessThanOrEqual(5)
    const first = notTold.rows[0]!
    expect(text(rows[0]!)).toBe(`${first.title} ${first.why}`)
    // Never the words that call an item wrong: an ended one says when it ended.
    expect(text(el)).not.toMatch(/out of date/i)
    vi.mocked(openDock).mockClear()
    act(() => (rows[0] as HTMLElement).click())
    expect(vi.mocked(openDock)).toHaveBeenLastCalledWith('context', first.id)
  })

  it('is not there when the answer told everything', () => {
    const { notTold: _, ...turn } = example('loop-checked')
    expect(buttons(render(turn), /^Not told/)).toHaveLength(0)
  })
})

describe('while the loop reads', () => {
  const billing = {
    id: 'value:team/billing',
    name: 'Billing',
    of: { id: 'dimension:team', name: 'Team' },
    type: null,
  }
  const lookedUp = {
    runs: [
      { t: 'text' as const, text: 'Looked up what applies to ' },
      { t: 'noun' as const, id: 'value:team/billing' },
      { t: 'text' as const, text: ': ' },
      { t: 'count' as const, value: '2', of: null },
      { t: 'text' as const, text: ' apply' },
    ],
    done: true,
  }
  const reading = { runs: [{ t: 'text' as const, text: 'Reading a context item…' }], done: false }
  // Drawn again in the same root, as the chat draws a turn as its events come.
  const draw = (turn: Turn) => {
    if (!host?.isConnected) {
      host = document.createElement('div')
      document.body.append(host)
      root = createRoot(host)
    }
    act(() => root!.render(React.createElement(LoopAnswerBody, { parts, turn })))
    return host
  }
  /** The working line: its trigger, or the line itself before there is anything to open. */
  const line = (el: Element) => el.querySelector('[aria-live]')!.firstElementChild!

  it('is one line: the working mark, the read under way and how many are done, opening to the done ones', () => {
    motion(true)
    const { askedTurn } = turnModule
    const turn: Turn = {
      ...askedTurn('t1', 'Tickets closed by billing?'),
      reads: { steps: [lookedUp, reading], nouns: [billing] },
    }
    const el = draw(turn)
    expect(text(line(el))).toBe('Reading a context item… · 1 done')
    expect(line(el).querySelector('svg[data-working]')).not.toBeNull()
    expect(line(el).querySelector('.shimmer')).not.toBeNull()
    expect(el.querySelector('[aria-busy="true"]')).not.toBeNull()
    // Closed, the reads that are done are behind it; open, each is a row with its chips.
    expect(el.querySelector('ol')).toBeNull()
    expect(line(el).getAttribute('aria-expanded')).toBe('false')
    act(() => (line(el) as HTMLElement).click())
    expect([...el.querySelectorAll('ol > li')].map(text)).toEqual([
      'Looked up what applies to Billing: 2 apply',
    ])
    expect(buttons(el, /^Billing, value$/)).toHaveLength(1)
  })

  it("turns Footnote's own mark, its loose dot round the arms, and rests it as the logo with reduced motion", () => {
    const { askedTurn } = turnModule
    const turn: Turn = {
      ...askedTurn('t1', 'Tickets closed by billing?'),
      reads: { steps: [reading], nouns: [] },
    }
    /** Which arm places draw their line and which their dot, before anything moves. */
    const rest = (el: Element) =>
      [...el.querySelectorAll('svg[data-working] line, svg[data-working] circle')].map(
        (e) => `${e.tagName}:${e.getAttribute('opacity')}`,
      )
    // The logo: four arms and the loose dot where its fifth arm would be.
    const logo = [
      'line:0',
      'circle:1',
      ...Array.from({ length: 4 }, () => ['line:1', 'circle:0']).flat(),
    ]
    motion(false)
    let el = draw(turn)
    expect(rest(el)).toEqual(logo)
    const turns = [...el.querySelectorAll('svg[data-working] animate')]
    expect(turns).toHaveLength(10)
    // Clockwise from the loose arm, 300 ms apart, on one 1.5 s linear loop.
    expect(turns.filter((_, i) => i % 2 === 0).map((t) => t.getAttribute('begin'))).toEqual([
      '0ms',
      '-1200ms',
      '-900ms',
      '-600ms',
      '-300ms',
    ])
    expect(new Set(turns.map((t) => t.getAttribute('dur')))).toEqual(new Set(['1.5s']))
    act(() => root!.unmount())
    host!.remove()
    motion(true)
    el = draw(turn)
    expect(rest(el)).toEqual(logo)
    expect(el.querySelectorAll('animate')).toHaveLength(0)
  })

  it('has nothing to open before a read is done, and says the answer is being written after the last', () => {
    motion(true)
    const { askedTurn } = turnModule
    const asked = askedTurn('t1', 'Tickets closed by billing?')
    let el = draw({ ...asked, reads: { steps: [reading], nouns: [] } })
    expect(line(el).tagName).toBe('P')
    expect(text(line(el))).toBe('Reading a context item…')
    el = draw({ ...asked, reads: { steps: [lookedUp], nouns: [billing] } })
    expect(text(line(el))).toBe('Writing the answer… · 1 done')
    expect(line(el).tagName).toBe('BUTTON')
  })

  it('becomes What Ask read when the answer starts, the same line, open if it was', () => {
    motion(true)
    const { askedTurn, turnReducer } = turnModule
    const whole = example('loop-checked')
    let turn: Turn = {
      ...askedTurn('t1', 'Why is the last day short?'),
      reads: { steps: [lookedUp], nouns: [billing] },
    }
    const el = draw(turn)
    act(() => (line(el) as HTMLElement).click())
    turn = turnReducer(turn, {
      type: 'done',
      answer: loopAnswerOf(whole, 'Why is the last day short?', names),
    })
    draw(turn)
    expect(text(line(el))).toBe(`What Ask read · ${whole.read.length}`)
    expect(line(el).querySelector('svg[data-working]')).toBeNull()
    expect(line(el).getAttribute('aria-expanded')).toBe('true')
    // Above the state, and opening to the reads in their one sentence each, how a read runs, and
    // the raw reads only under Developer details.
    expect(text(el)).toMatch(/^What Ask read · \d+/)
    expect([...el.querySelectorAll('ol > li')].map(text)).toEqual(whole.read)
    expect(text(el)).toContain('Each read runs as you')
    expect(buttons(el, /^Developer details$/)).toHaveLength(1)
    expect(text(el)).not.toContain('get_context')
  })

  it('stopped before any read was done, shows no line; stopped after, what it read', () => {
    motion(true)
    const { askedTurn } = turnModule
    const asked = { ...askedTurn('t1', 'Tickets closed by billing?'), stopped: true }
    let el = draw({ ...asked, reads: { steps: [reading], nouns: [] } })
    expect(el.querySelector('[aria-live]')).toBeNull()
    el = draw({ ...asked, reads: { steps: [lookedUp, reading], nouns: [billing] } })
    expect(text(line(el))).toBe('What Ask read · 1')
    expect(el.querySelector('svg[data-working]')).toBeNull()
  })
})

/** Whether the person asked for less motion, as the page reads it. */
const motion = (reduce: boolean) => {
  window.matchMedia = ((query: string) => ({
    matches: reduce && query.includes('reduce'),
    addEventListener: () => {},
    removeEventListener: () => {},
  })) as unknown as typeof window.matchMedia
}

describe('while the loop writes', () => {
  it('shows each sentence that passed the check, then the rest once the answer is in, the words staying put', () => {
    motion(true)
    const { askedTurn, turnReducer } = turnModule
    const whole = example('loop-checked')
    const first: LoopTurn = {
      ...whole,
      body: [{ t: 'p', runs: [{ t: 'text', text: 'The first sentence is final.' }] }],
      text: 'The first sentence is final.',
    }
    let turn = turnReducer(askedTurn('t1', 'Why is the last day short?'), {
      type: 'words',
      words: first,
    })
    host = document.createElement('div')
    document.body.append(host)
    root = createRoot(host)
    act(() => root!.render(React.createElement(LoopAnswerBody, { parts, turn })))
    expect(text(host.querySelector('[data-answer-words]')!)).toBe('The first sentence is final.')
    // Still being written: no actions and no evidence yet, and the working line is What Ask read.
    expect(host.querySelector('[aria-busy="true"]')).not.toBeNull()
    expect(text(host)).toMatch(/^What Ask read/)
    expect(host.querySelector('ol')).toBeNull()
    expect(text(host)).not.toContain('Used')
    // Taken back, the reads show again.
    turn = turnReducer(turn, { type: 'words', words: null })
    act(() => root!.render(React.createElement(LoopAnswerBody, { parts, turn })))
    expect(host.querySelector('[data-answer-words]')).toBeNull()
    // The whole answer: its words drawn in the same place, and the evidence after them.
    turn = turnReducer(turn, { type: 'words', words: first })
    act(() => root!.render(React.createElement(LoopAnswerBody, { parts, turn })))
    const drawn = host.querySelector('[data-answer-words]')
    turn = turnReducer(turn, {
      type: 'done',
      answer: loopAnswerOf(whole, 'Why is the last day short?', names),
    })
    act(() => root!.render(React.createElement(LoopAnswerBody, { parts, turn })))
    expect(host.querySelector('[data-answer-words]')).toBe(drawn)
    expect(text(drawn!)).toContain('The payment files for Germany')
    expect(buttons(host, /^Good answer$/)).toHaveLength(1)
  })

  it('types the words in at reading pace, whatever size they arrive in, then shows the rest', () => {
    motion(false)
    const { askedTurn, turnReducer } = turnModule
    // Asked here, before the page's clock is held.
    const asked = askedTurn('t1', 'Why is the last day short?')
    vi.useFakeTimers({ toFake: ['requestAnimationFrame', 'cancelAnimationFrame', 'performance'] })
    try {
      const whole = example('loop-checked')
      host = document.createElement('div')
      document.body.append(host)
      root = createRoot(host)
      // The whole answer in one piece.
      const turn = turnReducer(asked, {
        type: 'done',
        answer: loopAnswerOf(whole, 'Why is the last day short?', names),
      })
      act(() => root!.render(React.createElement(LoopAnswerBody, { parts, turn })))
      const words = () => text(host!.querySelector('[data-answer-words]')!)
      // None of it yet, and its state keeps its place out of sight.
      expect(words()).toBe('')
      expect(host.querySelector('.invisible')).not.toBeNull()
      expect(buttons(host, /^Good answer$/)).toHaveLength(0)
      act(() => {
        vi.advanceTimersByTime(300)
      })
      const part = words().length
      expect(part).toBeGreaterThan(0)
      act(() => {
        vi.advanceTimersByTime(2000)
      })
      // Every word, a whole word at a time, then the state and the rest.
      expect(words().length).toBeGreaterThan(part)
      expect(words()).toContain('The payment files for Germany')
      expect(host.querySelector('.invisible')).toBeNull()
      expect(buttons(host, /^Good answer$/)).toHaveLength(1)
    } finally {
      vi.useRealTimers()
    }
  })

  it('types words the model marked in their marks from their first word, never showing a mark', () => {
    motion(false)
    const { askedTurn, turnReducer } = turnModule
    const asked = askedTurn('t1', 'lets create my first context')
    vi.useFakeTimers({ toFake: ['requestAnimationFrame', 'cancelAnimationFrame', 'performance'] })
    try {
      host = document.createElement('div')
      document.body.append(host)
      root = createRoot(host)
      const turn = turnReducer(asked, {
        type: 'done',
        answer: loopAnswerOf(example('loop-help-markdown'), 'lets create my first context', names),
      })
      act(() => root!.render(React.createElement(LoopAnswerBody, { parts, turn })))
      const words = () => host!.querySelector('[data-answer-words]')!
      let bold = 0
      for (let ms = 0; ms < 8000; ms += 100) {
        act(() => {
          vi.advanceTimersByTime(100)
        })
        expect(text(words())).not.toMatch(/\*\*|~~|\|/)
        // A bold label is in bold from its first word on.
        for (const strong of words().querySelectorAll('strong'))
          expect(text(strong)).toMatch(
            /^(?:Write|Properties:|Applies|Applies to:|Source:|Event|Rule)$/,
          )
        bold = Math.max(bold, words().querySelectorAll('li > strong').length)
      }
      expect(bold).toBe(3)
      expect(words().querySelector('table')).not.toBeNull()
    } finally {
      vi.useRealTimers()
    }
  })

  it('shows a turn opened from the history at once', () => {
    motion(false)
    const whole = example('loop-checked')
    const turn = doneTurn(loopAnswerOf(whole, 'Why is the last day short?', names))
    host = document.createElement('div')
    document.body.append(host)
    root = createRoot(host)
    act(() => root!.render(React.createElement(LoopAnswerBody, { parts, turn })))
    expect(text(host.querySelector('[data-answer-words]')!)).toContain(
      'The payment files for Germany',
    )
    expect(buttons(host, /^Good answer$/)).toHaveLength(1)
  })
})

describe('the nouns of an answer on any workspace', () => {
  const invented: LoopTurn = {
    ...example('loop-checked'),
    subject: {
      names: ['Tickets closed', 'Billing'],
      about: ['metric:tickets_closed', 'value:team/billing'],
      period: 'any date',
      note: null,
      assumedToday: false,
      carried: false,
      uncovered: [],
      unwritten: [],
    },
    sources: [],
    items: [],
    body: [
      {
        t: 'p',
        runs: [
          { t: 'noun', id: 'metric:tickets_closed' },
          { t: 'text', text: ' for ' },
          { t: 'noun', id: 'value:team/billing' },
          { t: 'text', text: ' and ' },
          { t: 'noun', id: 'value:sprint/s41' },
          { t: 'text', text: '; again ' },
          { t: 'noun', id: 'value:team/billing' },
          { t: 'text', text: '.' },
        ],
      },
    ],
    nouns: [
      { id: 'metric:tickets_closed', name: 'Tickets closed', of: null, type: null },
      {
        id: 'value:team/billing',
        name: 'Billing',
        of: { id: 'dimension:team', name: 'Team' },
        type: 'string',
      },
      {
        id: 'value:sprint/s41',
        name: 'Sprint 41',
        of: { id: 'dimension:sprint', name: 'Sprint' },
        type: 'time',
      },
      { id: 'dimension:team', name: 'Team', of: null, type: 'string' },
    ],
    closest: null,
    owners: [],
    conflict: [],
    state: 'grounded',
    notTold: {
      heading: 'Not told for these dates and this team',
      count: 1,
      rows: [
        {
          id: 'itm_support1',
          title: 'Support moved to a new queue',
          kind: 'event',
          from: '2026-03-01',
          to: null,
          why: 'about Support, you asked Billing',
        },
      ],
      span: { from: '2026-03-01', to: '2026-10-23' },
      asked: null,
    },
  }

  it("draws each value in its own dimension's hue and icon, a chip the first time only", () => {
    const el = render(invented, 'Tickets closed by billing?')
    const billing = buttons(el, /^Billing, value$/)
    expect(billing).toHaveLength(1)
    expect((billing[0] as HTMLElement).style.getPropertyValue('--chip-h')).toBe(
      String(dimensionHue('dimension:team')),
    )
    const sprint = buttons(el, /^Sprint 41, value$/)[0] as HTMLElement
    expect(sprint.style.getPropertyValue('--chip-h')).toBe(String(dimensionHue('dimension:sprint')))
    // A time dimension's value draws a calendar; any other a tag.
    expect(sprint.querySelector('svg')?.getAttribute('class')).toMatch(/calendar/)
    expect(billing[0]!.querySelector('svg')?.getAttribute('class')).toMatch(/tag/)
    expect(text(el)).toContain('; again Billing.')
    expect(text(el)).not.toMatch(/market/i)
    // What was not told names the dimension the question did: the page knows none.
    expect(text(el)).toContain('Not told for these dates and this team: 1')
    // A chip keeps even room on both sides, whatever mark follows it.
    expect(sprint.className).not.toMatch(/\bpr-0\.5\b/)
    expect(billing[0]!.className).not.toMatch(/\bpr-0\.5\b/)
    // Drawn again, the first mention is still the chip.
    const answer = loopAnswerOf(invented, 'Tickets closed by billing?', names)
    act(() =>
      root!.render(
        React.createElement(LoopAnswerBody, { parts, turn: doneTurn(answer), latest: true }),
      ),
    )
    expect(buttons(el, /^Billing, value$/)).toHaveLength(1)
  })

  it('draws a domain with no hue of its own (the sandbox) with a neutral ring, never an empty dot', () => {
    const sandbox: LoopTurn = {
      ...invented,
      body: [
        {
          t: 'p',
          runs: [
            { t: 'text', text: 'It is in ' },
            { t: 'noun', id: 'domain:area_sandbox' },
            { t: 'text', text: '.' },
          ],
        },
      ],
      nouns: [
        ...invented.nouns,
        { id: 'domain:area_sandbox', name: 'Sandbox', of: null, type: null },
      ],
    }
    const chip = buttons(render(sandbox), /^Sandbox, domain$/)[0] as HTMLElement
    const dot = chip.querySelector('[aria-hidden]') as HTMLElement
    expect(dot.className).toMatch(/\bborder-muted-foreground\b/)
    expect(dot.className).not.toMatch(/\bbg-chip-dot\b/)
  })

  it("opens a value at its row on its dimension's definition on a press; its card says what it is a value of", async () => {
    const el = render(invented, 'Tickets closed by billing?')
    const billing = buttons(el, /^Billing, value$/)[0] as HTMLElement
    expect(billing.className).toMatch(/\bcursor-pointer\b/)
    vi.mocked(openDock).mockClear()
    act(() => billing.click())
    // A value has no page of its own: its dimension's definition lists it, at its row.
    expect(vi.mocked(openDock)).toHaveBeenLastCalledWith('def', 'Team', { value: 'Billing' })
    const card = (await cardOf(billing, 'Billing'))!
    expect(text(card)).toContain('A value of Team')
    const open = buttons(card, /^Open Billing in Team$/)[0] as HTMLElement
    vi.mocked(openDock).mockClear()
    act(() => open.click())
    expect(vi.mocked(openDock)).toHaveBeenLastCalledWith('def', 'Team', { value: 'Billing' })
  })

  it("opens a dimension's definition in the pane on a press, as a metric's, and from its card", async () => {
    const named: LoopTurn = {
      ...invented,
      body: [
        {
          t: 'p',
          runs: [
            { t: 'text', text: 'Split by ' },
            { t: 'noun', id: 'dimension:team' },
            { t: 'text', text: '.' },
          ],
        },
      ],
    }
    const el = render(named, 'What is team?')
    const team = buttons(el, /^Team, dimension$/)[0] as HTMLElement
    expect(team.className).toMatch(/\bcursor-pointer\b/)
    vi.mocked(openDock).mockClear()
    act(() => team.click())
    expect(vi.mocked(openDock)).toHaveBeenLastCalledWith('def', 'Team')
    const card = (await cardOf(team, 'Team'))!
    expect(text(card)).toContain('A dimension with 1 value')
    const open = buttons(card, /^Open Team$/)[0] as HTMLElement
    vi.mocked(openDock).mockClear()
    act(() => open.click())
    expect(vi.mocked(openDock)).toHaveBeenLastCalledWith('def', 'Team')
  })
})

describe('a metric group an answer names', () => {
  const grouped = (plainGroup: boolean): LoopTurn => ({
    ...example('loop-checked'),
    sources: [],
    items: [],
    body: [
      {
        t: 'p',
        runs: [
          { t: 'text', text: 'It is in ' },
          { t: 'noun', id: 'group:payments' },
          { t: 'text', text: '.' },
        ],
      },
    ],
    nouns: [
      {
        id: 'group:payments',
        name: 'Payments',
        of: null,
        type: null,
        ...(plainGroup ? { plainGroup: true as const } : {}),
      },
    ],
  })
  afterEach(() => {
    world.definitions = []
  })

  it('draws a plain group as a group whose card names its metrics, opening no definition', () => {
    world.definitions = [
      { name: 'Payment fees', type: 'metric', group: 'Payments', tool: 'Cube' },
      { name: 'Refunds', type: 'metric', group: 'Payments', tool: 'Cube' },
      { name: 'Orders', type: 'metric', group: 'Revenue', tool: 'Cube' },
    ]
    const el = render(grouped(true), 'What is in payments?')
    expect(buttons(el, /^Payments, metric$/)).toHaveLength(0)
    const chip = buttons(el, /^Payments, metric group$/)[0] as HTMLElement
    expect(chip.querySelector('svg')?.getAttribute('class')).toMatch(/folder/)
    expect(chip.className).not.toMatch(/\bcursor-pointer\b/)
    vi.mocked(openDock).mockClear()
    act(() => chip.click())
    expect(vi.mocked(openDock)).not.toHaveBeenCalled()
    // The press keeps its card open: what the group is, and its metrics by name.
    const card = text(document.querySelector('[aria-label="Payments"]')!)
    expect(card).toContain('Metric group · in Cube')
    expect(card).toContain('A group Cube puts metrics under, with no definition of its own.')
    expect(card).toContain('Its metrics: Payment fees and Refunds.')
    expect(card).not.toContain('Open the definition')
  })

  it('draws a family as a metric, whose press opens its definition in the pane', () => {
    const el = render(grouped(false), 'What is payments?')
    expect(buttons(el, /^Payments, metric group$/)).toHaveLength(0)
    const chip = buttons(el, /^Payments, metric$/)[0] as HTMLElement
    vi.mocked(openDock).mockClear()
    act(() => chip.click())
    expect(vi.mocked(openDock)).toHaveBeenLastCalledWith('def', 'Payments')
  })
})

describe('the read line under a question', () => {
  /** The read line of a turn, asked at a period chosen, or none; with Change and the menu. */
  function line(turn: LoopTurn, period?: Answer['period']) {
    host = document.createElement('div')
    document.body.append(host)
    root = createRoot(host)
    const answer = {
      ...loopAnswerOf(turn, 'Orders in Norway?', names),
      ...(period ? { period } : {}),
    }
    act(() =>
      root!.render(
        React.createElement(LoopReadLine, {
          parts,
          answer,
          onRescope: () => {},
          onReperiod: () => {},
        }),
      ),
    )
    return host
  }
  const at = (period: string): LoopTurn => {
    const turn = example('loop-checked')
    return { ...turn, subject: { ...turn.subject!, period, note: null, assumedToday: false } }
  }

  it('names the period chosen with its days, and any date or days picked as their days', () => {
    expect(
      buttons(line(at('1-30 Sep 2026'), 'last month'), /^last month \(1-30 Sep 2026\)$/),
    ).toHaveLength(1)
    expect(buttons(line(at('any date'), 'any date'), /^any date$/)).toHaveLength(1)
    expect(
      buttons(
        line(at('5-11 Oct 2026'), { from: '2026-10-05', to: '2026-10-11' }),
        /^5-11 Oct 2026$/,
      ),
    ).toHaveLength(1)
    // Asked with no period chosen, the days the words were read at.
    expect(buttons(line(at('1-23 Oct 2026')), /^1-23 Oct 2026$/)).toHaveLength(1)
  })

  it('offers no period on the answer of what a metric means: dates do not change it', () => {
    const el = line(example('loop-definition'))
    expect(buttons(el, /^Net revenue, metric$/)).toHaveLength(1)
    expect(text(el)).not.toMatch(/date|assumed|Today/)
  })

  it('says the period a question was asked again at until its answer is in', () => {
    host = document.createElement('div')
    document.body.append(host)
    root = createRoot(host)
    act(() => root!.render(React.createElement(AskedAtLine, { period: 'last month' })))
    const said = () => [...host!.querySelectorAll('span')].map((s) => s.textContent)
    expect(said()).toEqual(['Asked again at', 'last month'])
    act(() =>
      root!.render(
        React.createElement(AskedAtLine, { period: { from: '2026-10-05', to: '2026-10-11' } }),
      ),
    )
    expect(said()).toEqual(['Asked again at', '5 Oct 2026 to 11 Oct 2026'])
  })
})

describe('What moves it, under the answer (FR-150)', () => {
  const told = (id: string, extra: Partial<ToldDriver> = {}): ToldDriver => ({
    id,
    title: 'Higher On-time shipping rate, higher Orders',
    metric: 'On-time shipping rate',
    way: 'same',
    how: 'believed',
    why: 'When parcels arrive late, fewer people order again within the month.',
    when: 'Always',
    applies: 'Everywhere.',
    written: { count: 0, items: [] },
    further: 0,
    url: `/context/${id}`,
    ...extra,
  })
  const drivers: DriversTold = {
    say: 'People wrote what moves Orders.',
    next: 'Never cite one.',
    moved_by: [
      told('itm_driver01', {
        written: {
          count: 1,
          items: [
            { id: 'itm_strike01', kind: 'event', title: 'Carrier strike delayed deliveries' },
          ],
        },
      }),
      told('itm_driver02', {
        title: 'Higher Discount cost, higher Orders',
        metric: 'Discount cost',
        applies: 'Poland.',
        may_be_out_of_date: true,
      }),
    ],
    moves: [
      told('itm_driver03', {
        title: 'Higher Orders, higher Net revenue',
        how: 'part of the calculation',
      }),
    ],
    more: 1,
  }

  it('draws the drivers its read told apart from the evidence, and keeps the state', () => {
    const plain = text(render(example('loop-missing')))
    act(() => root?.unmount())
    host?.remove()
    const el = render({ ...example('loop-missing'), drivers })
    const frame = el.querySelector('[aria-label="What moves Orders"]')!
    expect(frame).not.toBeNull()
    expect(text(frame)).toMatch(/^What moves Orders3People wrote these drivers/)
    expect(text(frame)).toContain('Higher On-time shipping rate, higher Orders.')
    expect(text(frame)).toContain('Believed')
    expect(text(frame)).toContain('Poland only')
    expect(text(frame)).toContain('Needs a recheck')
    expect(text(frame)).toContain(
      'Written about On-time shipping rate, for these dates and this place',
    )
    expect(text(frame)).toContain('1 more applies')
    expect(text(frame)).toContain('What Orders moves1')
    // A live driver is a quiet dot; only one that needs a recheck says so.
    expect(text(frame)).not.toContain('Live')
    expect(text(frame)).toContain('Part of the calculation')
    // The answer's own state and sentence stay as they were without it.
    expect(text(el)).toContain('Nothing published about this yet.')
    expect(text(el).replace(text(frame), '')).toBe(plain)
  })

  it('opens a driver, and an item written about its other metric, in the side panel', () => {
    const el = render({ ...example('loop-missing'), drivers })
    vi.mocked(openDock).mockClear()
    act(() => (buttons(el, /^Higher Discount cost/)[0] as HTMLElement).click())
    expect(vi.mocked(openDock)).toHaveBeenLastCalledWith('context', 'itm_driver02')
    act(() => (buttons(el, /^Carrier strike/)[0] as HTMLElement).click())
    expect(vi.mocked(openDock)).toHaveBeenLastCalledWith('context', 'itm_strike01')
  })

  it('draws nothing of drivers when the read told none', () => {
    expect(render(example('loop-missing')).querySelector('[aria-label^="What moves"]')).toBeNull()
  })
})
