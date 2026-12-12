import type { ChosenPeriodInput, LoopTurn } from '@contract/answer'
import { loopAnswerOf } from '@/api/http-ask'
import type { Answer } from '@/model/ask'
import type { AskLive } from '@/model/ask-turn'
import { ApiError } from '../errors'
import { NOTHING_COVERS } from './data/ask'
import { metrics } from './data/world'
import loopAnswers from './data/loop-answers.json'
import browserDemoAnswers from './data/loop-answers-browser-demo.json'
import exampleAnswers from './data/loop-answers-examples.json'
import { browserDemo, demoAsk } from './browser-demo'

// How the mock's answers arrive in a live chat, so Ask on the mock reads as it does on the service:
// the working line while Ask reads, each read of the recorded turn under way and then done in its
// one sentence, then the turn. The time is the mock's, named here so it can be tuned; the service's
// comes from the real work.

/** Reading, before the turn is in. */
export const MOCK_READ_MS = 800

/** What a read says while it is under way, as the service's progressOf words it. */
function underWay({ tool, input }: LoopTurn['reads'][number]) {
  const words = (key: string) => {
    const v = input[key]
    return typeof v === 'string' && v.trim() ? `“${v.trim().slice(0, 80)}”` : null
  }
  switch (tool) {
    case 'find_context':
      return `Searching the context for ${words('words') ?? 'your words'}…`
    case 'get_context':
      return `Looking up what applies to ${words('about') ?? 'your question'}…`
    case 'read_context':
      return 'Reading a context item…'
    case 'definitions':
      return 'Reading Definitions…'
    default:
      return 'Reading…'
  }
}

/**
 * The answer's way in: the working line, each read the recorded turn made (when each has its one
 * line), then the answer itself, stopped by `live.signal`.
 */
export async function playAnswer(answer: Answer, live: AskLive): Promise<Answer> {
  const wait = (ms: number) =>
    new Promise<void>((done, fail) => {
      const stopped = () => fail(new DOMException('The answer was stopped.', 'AbortError'))
      if (live.signal?.aborted) return stopped()
      const timer = setTimeout(done, ms)
      live.signal?.addEventListener('abort', () => (clearTimeout(timer), stopped()), {
        once: true,
      })
    })
  const loop = answer.loop
  const reads = loop && loop.reads.length === loop.read.length ? loop.reads : []
  // The time is shared: before the first read, each read, and the answer being written.
  const slice = MOCK_READ_MS / (reads.length ? reads.length + 2 : 1)
  live.onEvent?.({ type: 'plan', working: 'Reading the context…' })
  await wait(slice)
  const steps = (done: number, running: boolean) => [
    ...loop!.read
      .slice(0, done)
      .map((text) => ({ runs: [{ t: 'text' as const, text }], done: true })),
    ...(running
      ? [{ runs: [{ t: 'text' as const, text: underWay(reads[done]!) }], done: false }]
      : []),
  ]
  for (let i = 0; i < reads.length; i++) {
    live.onEvent?.({ type: 'reads', reads: { steps: steps(i, true), nouns: loop!.nouns } })
    await wait(slice)
  }
  if (reads.length) {
    live.onEvent?.({
      type: 'reads',
      reads: { steps: steps(reads.length, false), nouns: loop!.nouns },
    })
    await wait(slice)
  }
  return answer
}

/** The names the mock's turns carry with them: each key as it is, as no vocabulary is read. */
const sameNames = {
  metric: (k: string) => k,
  value: (k: string) => k,
  metricKey: () => undefined,
}

/** A question's words as the recorded turns are found by: any case, spacing or final mark. */
const wordsOf = (question: string) =>
  question
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .replace(/[?.!]+$/, '')

// The browser demo's world answers the questions about orders in Norway and the United Kingdom
// its own way (data/credit-market.ts), with turns recorded on it; its example questions answer as
// a local install does, with turns recorded on the seeded demo
// (tests/web/integration/ask-demo-examples.test.ts writes them).
const recorded = new Map(
  Object.entries({
    ...(loopAnswers as unknown as Record<string, LoopTurn>),
    ...(browserDemo
      ? {
          ...(browserDemoAnswers as unknown as Record<string, LoopTurn>),
          ...(exampleAnswers as unknown as Record<string, LoopTurn>),
        }
      : {}),
  }).map(([q, turn]) => [wordsOf(q), turn]),
)

/**
 * Ask's answer on the mock: the turn the service's scripted reader gave the same question on the
 * demo week (tests/web/integration/ask-mock-answers.test.ts writes them), or, for a question it
 * holds none for, the turn for a question nothing covers, as asked.
 */
export function recordedAnswer(question: string): Answer {
  const turn = recorded.get(wordsOf(question))
  if (!turn && browserDemo) return loopAnswerOf(unscripted(), question, sameNames)
  return loopAnswerOf(turn ?? recorded.get(wordsOf(NOTHING_COVERS))!, question, sameNames)
}

/**
 * The browser demo's turn for a question it holds no turn for: no model is there to read it, so
 * it says so and offers the example questions, with no answer line, as nothing was looked up.
 */
function unscripted(): LoopTurn {
  const turn = structuredClone(recorded.get(wordsOf(NOTHING_COVERS))!)
  const text = demoAsk.other.join('\n\n')
  return {
    ...turn,
    text,
    said: text,
    body: demoAsk.other.map((sentence) => ({ t: 'p', runs: [{ t: 'text', text: sentence }] })),
    state: null,
    footer: { denominator: null, notSeen: null, stale: null },
    read: [],
    reads: [],
    choices: [...demoAsk.questions],
  }
}

/**
 * One of Ask's loop answers by its example id (`?example=loop-missing`), as the service wrote it on
 * the demo week (tests/web/integration/ask-loop-shapes.test.ts writes them): loaded only when asked.
 * `loop-used-N` is an answer that cites N items, `loop-used-N-look-K` N of which K need a look, and
 * `loop-used-trust` six with two that need a look (loop-used.ts). `loop-definition-markdown` is
 * the definition answer for a metric whose words Cube holds in Markdown, and `loop-family-none`,
 * `-base` and `-written` the one for a family (`familyDefinition`).
 */
export async function loopExample(id: string): Promise<Answer> {
  const sized = /^loop-used-(?:(\d+)(?:-look-(\d+))?|trust)$/.exec(id)
  if (sized) {
    const { usedTurn } = await import('./loop-used')
    const turn = sized[1]
      ? usedTurn(Number(sized[1]), { look: Number(sized[2] ?? 0) })
      : usedTurn(6, { look: 2 })
    return { ...loopAnswerOf(turn, 'Give me all about Orders', sameNames), id: `example-${id}` }
  }
  const { default: examples } = await import('./data/loop-examples.json')
  const all = examples as unknown as Record<string, Example>
  const family = /^loop-family-(none|base|written)$/.exec(id)?.[1] as FamilyCard | undefined
  const found: Example | undefined =
    id === 'loop-definition-markdown'
      ? markdownDefinition(all['loop-definition-unwritten']!)
      : family
        ? await familyDefinition(all['loop-definition']!, family)
        : all[id]
  if (!found) throw new ApiError('not-found', 'This example is not offered any more.')
  // An example asked at a period chosen on the read line (`loop-period`) keeps it.
  return {
    ...loopAnswerOf(found.turn, found.question, sameNames),
    ...(found.period ? { period: found.period } : {}),
    id: `example-${id}`,
  }
}

/** A recorded example: its question, the period chosen for it on the read line, and its turn. */
type Example = { question: string; period?: ChosenPeriodInput; turn: LoopTurn }

/**
 * The recorded answer for a definition nothing is written about, for Cost per acquisition
 * instead: its words are the demo world's, which Cube holds in Markdown.
 */
function markdownDefinition(example: Example): Example {
  const turn = structuredClone(example.turn)
  if (turn.kind !== 'answer' || !turn.defined || !turn.subject)
    throw new Error('loop-definition-unwritten is not a definition')
  const id = 'metric:cost_per_acquisition'
  const name = 'Cost per acquisition'
  const asked = name.toLowerCase()
  const words = metrics.find((m) => m.name === name)!.definition
  turn.text = `${name} is ${words}`
  turn.said = `[@${id}] is ${words}`
  turn.body = [
    {
      t: 'p',
      runs: [
        { t: 'noun', id },
        { t: 'text', text: ` is ${words}` },
      ],
    },
  ]
  turn.subject = { ...turn.subject, names: [name], about: [id] }
  turn.read = [
    `Looked up ${name}, any date: 0 items apply.`,
    `Read Definitions for ${asked}: 1 found.`,
  ]
  turn.reads = [
    { tool: 'get_context', input: { about: asked, no_period: true } },
    { tool: 'definitions', input: { names: [asked], limit: 10 } },
  ]
  const domain = { id: 'domain:area_marketing', name: 'Marketing' }
  turn.defined = {
    ...turn.defined,
    names: [name],
    cards: [
      {
        ...turn.defined.cards[0]!,
        id,
        name,
        words,
        member: 'marketing.cost_per_acquisition',
        group: 'Marketing',
        domain,
        owners: ['Tomas Eriksen'],
      },
    ],
  }
  turn.nouns = [
    { id, name, of: null, type: null },
    { ...domain, of: null, type: null },
  ]
  return { question: `What is ${asked}?`, turn }
}

/** A family's card as Ask shows it (C1): with no meaning, the words of its base, or written ones. */
type FamilyCard = 'none' | 'base' | 'written'

/**
 * The recorded answer for a definition, for one of the demo's partner families instead
 * (`?demo=families`), as the definitions read gives it: Partner forecasts, whose variants are
 * written apart, with no meaning, then with words Jon Abara wrote for it; Partner payouts, whose USD
 * variant says it is converted to USD, with the words of EUR (C3).
 */
async function familyDefinition(
  example: { question: string; turn: LoopTurn },
  card: FamilyCard,
): Promise<{ question: string; turn: LoopTurn }> {
  const { partnerPairs } = await import('./data/variants')
  const turn = structuredClone(example.turn)
  if (turn.kind !== 'answer' || !turn.defined || !turn.subject)
    throw new Error('loop-definition is not a definition')
  const name = card === 'base' ? 'Partner payouts' : 'Partner forecasts'
  const family = partnerPairs('dbt').find((d) => d.name === name)!.family!
  const own = (variants: typeof family.variants) =>
    variants.map((v) => ({ values: v.values, words: v.description! }))
  const [eur, usd] = family.variants
  const id = `metric:${name.toLowerCase().replace(/ /g, '_')}`
  const asked = name.toLowerCase()
  // The model's sentence: on a family with no meaning, it repeats its variants' words.
  const said = {
    none: ' is a family of two metrics, one per currency. The EUR one is the payouts the planning model expects to send partners next month. The USD one is what finance plans to pay them in the coming quarter.',
    base: ' are the payouts we send partners, booked on the day they are sent. The USD one is converted at each month’s rate.',
    written:
      ' are the payouts we expect to send partners. Next month’s are in EUR, from the planning model, and the coming quarter’s in USD.',
  }[card]
  turn.text = `${name}${said}`
  turn.said = `[@${id}]${said}`
  turn.body = [
    {
      t: 'p',
      runs: [
        { t: 'noun', id },
        { t: 'text', text: said },
      ],
    },
  ]
  turn.subject = { ...turn.subject, names: [name], about: [id], uncovered: [id] }
  turn.read = [
    `Looked up ${name}, any date: 0 items apply.`,
    `Read Definitions for ${asked}: 1 found.`,
  ]
  turn.reads = [
    { tool: 'get_context', input: { about: asked, no_period: true } },
    { tool: 'definitions', input: { names: [asked], limit: 10 } },
  ]
  turn.footer = {
    ...turn.footer,
    denominator: '0 of 38 published context items you can see apply.',
  }
  turn.items = []
  turn.owners = turn.owners.filter((o) => o.domain === 'domain:area_sales')
  turn.defined = {
    names: [name],
    tool: 'dbt',
    cards: [
      {
        ...turn.defined.cards[0]!,
        id,
        name,
        words: null,
        tool: 'dbt',
        member: null,
        group: 'Partners',
        context: { count: 0, items: [] },
        inWords: card !== 'written',
        family: {
          by: family.by,
          variants: family.variants.length,
          more: 0,
          ...(card === 'none'
            ? { meaning: null, own: own(family.variants), source: { kind: 'none' } }
            : card === 'base'
              ? {
                  meaning:
                    'Payouts we send partners in each currency, booked on the day they are sent.',
                  own: own([usd!]),
                  source: { kind: 'base', values: eur!.values, converted: [usd!.values] },
                }
              : {
                  meaning:
                    'Payouts we expect to send partners: next month’s in EUR, from the planning model, and the coming quarter’s in USD, as finance plans them.',
                  own: [],
                  source: { kind: 'written', by: 'Jon Abara', on: '2026-10-20' },
                }),
        },
      },
    ],
  }
  turn.nouns = [
    { id, name, of: null, type: null },
    ...turn.nouns.filter((n) => n.id.startsWith('domain:') || n.id.startsWith('person:')),
  ]
  return { question: `What is ${asked}?`, turn }
}
