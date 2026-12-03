import { dayMonthYear } from '@/lib/dates'
import { cardTypeLabel, type AskedHistory, type CardType, type InboxCard } from './inbox'
import type { AnswerState } from './ask'
import { claimsToCheck, topicOf, type AnswerItem, type Review } from './review'

// What the Inbox pane and the review's quick view say about a card before anyone opens the review:
// the state its chip names, what its one button is called, the few words beside that button that
// say what follows, and which items agents get today and after the decision. Pure rules over a
// card and its review, so every kind of card can be checked without a screen.

/**
 * The state a card is in, as its chip says it: the kind's word, or Conflict when it clashes. A
 * mention and a suggestion of yours that waits are rows of their own, with a state of their own.
 */
export type PaneState = {
  label: string
  icon: CardType | 'conflict' | 'mention' | 'waiting' | 'returned' | 'closed' | 'withdrawn'
  tone: 'neutral' | 'warn'
}

/**
 * A suggestion overlaps only when a live item is about the same thing (the service decides it,
 * src/domain/same-thing.ts); one its sender took back says so, whatever it was.
 */
export function paneState(card: Pick<InboxCard, 'type'>, review?: Review): PaneState {
  if (review?.retire?.withdrawn) return { label: 'Withdrawn', icon: 'withdrawn', tone: 'neutral' }
  if (review?.clash) return { label: 'Overlaps', icon: 'conflict', tone: 'warn' }
  return { label: cardTypeLabel[card.type], icon: card.type, tone: 'neutral' }
}

/** A suggestion to archive its sender took back: the pane closes it, as nothing changes for agents. */
export const closesInPane = (r?: Review) => !!r?.retire?.withdrawn && !r.stale

/** What the quick view's one button is called: the decision it opens, never only a step. */
export function reviewAction(r: Review) {
  if (closesInPane(r)) return 'Close the suggestion'
  if (r.clash) return "Compare with what's published"
  if (r.drafted) return 'Check the first version'
  return 'Review'
}

/** The card's one button: a review names the decision it opens; any other card keeps its own. */
export const primaryLabel = (card: InboxCard, review?: Review) =>
  review ? reviewAction(review) : card.primary

const questions = (n: number) => `${n} ${n === 1 ? 'question' : 'questions'}`

/**
 * The few words beside a review's button: what follows from it. A count shows only when there is
 * one; nothing on a contributor's screen says "0 questions" (copy rule 2.11).
 */
export function reviewFollows(r: Review): string {
  const claims = claimsToCheck(r)
  if (r.stale)
    return r.mode === 'retire'
      ? 'The item changed since: close it, with a reason'
      : 'The item changed since: return it to its sender'
  if (r.retire?.withdrawn) return 'Nothing changes for agents'
  if (r.clash) return 'Unless you choose, nothing published changes'
  if (claims)
    return claims === 1
      ? 'Compare the detail with the source, then publish'
      : `Compare the ${claims} details with the source, then publish`
  if (r.retire) return 'Agents stop getting it once you archive it'
  if (r.drafted) return 'Nobody has checked the draft yet'
  const { before, after, reach } = r.tryIt
  // A change to the words or the fields gives agents the new words, whatever the answer's line
  // says: the service's says how many items apply, which a change leaves as it is.
  const reworded =
    r.mode === 'edit' && r.counts.some((c) => c.kind !== 'Formatting' && c.kind !== 'Order')
  if (after.text === before.text && !reworded) return 'Agents keep the same answer'
  const what = reworded
    ? 'the new words'
    : after.state === 'missing'
      ? 'Not found'
      : 'the new answer'
  return reach > 0 ? `${questions(reach)} a week would get ${what}` : `Agents would get ${what}`
}

/**
 * The few words beside any card's button, when there is something worth saying about what follows.
 * On a `phone` what opens is a screen of its own, so nothing is said to be beside anything.
 */
export function follows(card: InboxCard, review?: Review, phone = false): string | undefined {
  if (review) return reviewFollows(review)
  switch (card.type) {
    case 'gap':
      return card.gap ? `The editor opens on ${card.gap.scope.slice(0, 2).join(', ')}` : undefined
    case 'check':
      return 'It counts as checked today, by you'
    case 'look':
      return 'Quality shows before and now for each'
    case 'flag':
      if (!card.factId) return undefined
      return phone ? 'It opens with the report' : 'It opens beside the list, with the report'
    default:
      return undefined
  }
}

/** An item agents get once it is decided: one the suggestion adds, gives new words, or takes away. */
export type AgentItem = AnswerItem & { change?: 'new' | 'reworded' | 'gone' }

/**
 * What agents will say, from the review's Try it: the topic it is asked for, the items agents get
 * once it is decided, each as it changes (new marked, the one with new words said so, one archived
 * struck), the changed ones first, and the answer line when the decision changes it. None for a
 * review whose answers do not list their items, or that asks about nothing.
 */
export type AgentItems = {
  topic: string
  items: AgentItem[]
  /** How many items agents get today, and after. */
  today: number
  after: number
  /** The answer line after the decision, when it is not today's and warns (never Checked). */
  state?: AnswerState
}

export function agentItems(r?: Review): AgentItems | undefined {
  const before = r?.tryIt.before.items
  const after = r?.tryIt.after.items
  if (!r || !r.tryIt.question || !before || !after) return undefined
  const had = new Set(before.map((i) => i.id))
  const has = new Set(after.map((i) => i.id))
  const change = (i: AnswerItem): AgentItem['change'] =>
    !had.has(i.id) ? 'new' : r.mode === 'edit' && i.id === r.itemId ? 'reworded' : undefined
  const items: AgentItem[] = [
    ...before.filter((i) => !has.has(i.id)).map((i) => ({ ...i, change: 'gone' as const })),
    ...after.map((i) => ({ ...i, change: change(i) })),
  ]
  // The line shows only where it warns: a Checked line here would vouch for words nobody compared.
  const { state } = r.tryIt.after
  const warns = state !== 'grounded' && state !== r.tryIt.before.state
  return {
    topic: r.tryIt.question,
    // The changed ones first, in the order agents get them.
    items: [...items.filter((i) => i.change), ...items.filter((i) => !i.change)],
    today: before.length,
    after: after.length,
    ...(warns ? { state } : {}),
  }
}

const itemCount = (n: number) => `${n} ${n === 1 ? 'item' : 'items'}`

/**
 * The fold's words while it is closed: "Orders in Spain: 6 items instead of 5", "the same 6
 * items, this one with new words", "1 item instead of none".
 */
export function agentItemsWords(a: AgentItems) {
  const changed = a.items.some((i) => i.change === 'new' || i.change === 'gone')
  const words = !changed
    ? `the same ${itemCount(a.after)}${
        a.items.some((i) => i.change === 'reworded') ? ', this one with new words' : ''
      }`
    : !a.after
      ? `nothing instead of ${itemCount(a.today)}`
      : `${itemCount(a.after)} instead of ${a.today || 'none'}`
  const topic = topicOf(a.topic)
  return topic ? `${topic}: ${words}` : words.charAt(0).toUpperCase() + words.slice(1)
}

/**
 * What a Nothing written yet card says of the asking since its first day: how often agents found
 * nothing and since when, the last day, each week in words for a screen reader, and the key to the
 * bars. Never what they asked, which is not kept. None when agents never found nothing for it, as
 * on a card that only people raised from Ask.
 */
export function askedHistoryWords(h: AskedHistory) {
  if (h.total === 0) return undefined
  const since = dayMonthYear(h.first)
  const times = (n: number | null) => (n === null ? 'fewer than 5' : n === 0 ? 'none' : `${n}`)
  const last = h.weeks.length - 1
  // Under the minimum, how often is hidden: said as a floor, in the order people ask it.
  const once = h.first === h.last
  return {
    lead:
      h.total === null
        ? once
          ? `Agents asked fewer than 5 times, on ${since}, and found nothing.`
          : `Agents asked fewer than 5 times since ${since}, and found nothing.`
        : `Agents found nothing ${h.total}${h.atLeast ? '+' : ''} times since ${since}.`,
    last: h.total === null && once ? undefined : `The last time was ${dayMonthYear(h.last)}.`,
    from: `Week of ${dayMonthYear(h.weeks[0]?.week ?? h.first)}`,
    weeks: `Agents found nothing, by week from Monday: ${h.weeks
      .map(
        (w, i) =>
          `${i === last ? 'this week' : `week of ${dayMonthYear(w.week)}`}, ${times(w.calls)}`,
      )
      .join('; ')}.`,
    key: [
      'Each bar is a week, from Monday.',
      ...(h.weeks.some((w) => w.calls === null) ? ['A dashed bar is fewer than 5.'] : []),
      ...(h.weeks.some((w) => w.calls === 0) ? ['A week with none has no bar.'] : []),
    ].join(' '),
  }
}
