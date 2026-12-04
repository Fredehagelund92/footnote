import type { Answer as AskAnswer } from '@/model/ask'
import { TRY_ITEM_ID } from '@domain/served-review'
import type { DraftTry, SavedTouched, TriedSide } from '@/model/draft-try'
import { servedToAgents, type Fact } from '@/model/items'
import { plainText } from '@/lib/mentions'
import { ALL_VALUES, HIDE_UNDER, monthName } from '@/model/observability'
import type { SavedQuestion } from '@/model/saved-questions'
import { answerFor, readQuestion } from './data/ask'
import { obsData } from './data/observability'
import { metrics } from './data/world'
import { total } from './obs-engine'

// The mock's Try it in the editor: the same matcher Ask runs (data/ask.ts), on the demo world as it
// is and with the draft published in it, this week's topics as Observability counts them, and the
// saved questions the draft touches. In the browser, with no model, and nothing is kept.

const isMetric = (name: string) => metrics.some((m) => m.name === name)

/** A draft's first month, "2026-10", or none for one with no dates. */
const monthOf = (fact: Fact) => fact.valid.from?.slice(0, 7)

/** Whether a draft applies in a month: its dates overlap the month's days. */
const appliesIn = (fact: Fact, month: string) =>
  (fact.valid.from ?? '0000-01-01') <= `${month}-31` &&
  (fact.valid.until ?? '9999-12-31') >= `${month}-01`

/** How far an answer is from Checked: a draft that moves a saved question further needs a look. */
const rank = (state: AskAnswer['state']) =>
  state ? ['grounded', 'partial', 'stale', 'conflict', 'missing', 'failed'].indexOf(state) : 4

export function tryDraft(
  fact: Fact,
  {
    isNew,
    question,
    pool,
    saved,
  }: {
    isNew: boolean
    question?: string
    /** The demo world's items as the person sees them. */
    pool: Fact[]
    saved: SavedQuestion[]
  },
): DraftTry {
  const own = isNew ? undefined : pool.find((f) => f.id === fact.id && servedToAgents(f))
  const id = own?.id ?? TRY_ITEM_ID
  // Published, the draft takes its item's place, keeping what the editor does not hold (the items
  // it disagrees with); a new one comes after the rest.
  const published = { ...own, ...fact, id, status: own?.status ?? ('Live' as const) }
  const withDraft = own ? pool.map((f) => (f.id === id ? published : f)) : [...pool, published]
  // Its metric and values: the editor's terms, or an item's names as the demo world keeps them.
  const metric =
    fact.scope?.find((t) => t.kind === 'metric')?.name ?? fact.where.find((w) => isMetric(w)) ?? ''
  const values = fact.scope
    ? fact.scope.filter((t) => t.kind === 'value').map((t) => t.name)
    : fact.where.filter((w) => !isMetric(w))
  const month = monthOf(fact)
  // The draft's own topic, as the service names it, or the words read as Ask reads them.
  const topic = [metric, values.join(' and ')].filter(Boolean).join(' in ')
  const asked = question?.trim()
  const read = asked ? readQuestion(asked) : null
  const ask = (on: Fact[]) =>
    read
      ? answerFor(asked!, read.metric, read.markets, undefined, { pool: on })
      : answerFor(topic, metric, values, month && monthName(month), { pool: on })
  const side = (a: AskAnswer, on: Fact[]): TriedSide => ({
    state: a.state ?? 'missing',
    say: a.said,
    items: a.sources.flatMap((source) => {
      const f = on.find((x) => x.id === source)
      return f ? [{ id: f.id, title: f.title, kind: f.kind, summary: plainText(f.summary) }] : []
    }),
  })
  // What a saved question's answer says, as the check compares it: the items' words, or the sentence.
  const words = (a: TriedSide) => (a.items.length ? a.items.map((i) => i.summary).join(' ') : a.say)
  // Each topic agents asked this week at least the minimum times that the draft would answer.
  const reach = obsData('normal')
    .topics.filter(
      (t) =>
        t.metric === metric &&
        (t.where === ALL_VALUES || !values.length || values.includes(t.where)) &&
        appliesIn(fact, t.month) &&
        total(t.week) >= HIDE_UNDER,
    )
    .reduce((n, t) => n + total(t.week), 0)
  return {
    question: asked ?? topic,
    draftId: id,
    before: side(ask(pool), pool),
    after: side(ask(withDraft), withDraft),
    reach,
    saved: saved.flatMap((q): SavedTouched[] => {
      const asks = readQuestion(q.question)
      const now = answerFor(q.question, asks.metric, asks.markets, undefined, { pool })
      const then = answerFor(q.question, asks.metric, asks.markets, undefined, { pool: withDraft })
      const touches = q.factId === id || then.sources.includes(id)
      if (!touches && now.text === then.text) return []
      const before = words(side(now, pool))
      const after = words(side(then, withDraft))
      // Worse is a state further from Checked than before; anything else that moved is changed.
      const result =
        before === after ? 'same' : rank(then.state) > rank(now.state) ? 'look' : 'changed'
      return [
        {
          id: q.id,
          question: q.question,
          result,
          why:
            result === 'same'
              ? 'Same items, same sentence.'
              : result === 'changed'
                ? 'The sentence agents get has new words. Still based on checked context.'
                : 'The answer would no longer be based on checked context alone.',
          before,
          now: after,
        },
      ]
    }),
  }
}
