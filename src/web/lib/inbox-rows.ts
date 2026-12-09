import * as React from 'react'
import type { Inbox } from '@/api'
import { useQuery } from '@tanstack/react-query'
import { inboxQuery, useInbox, useSession } from '@/api/queries'
import type { MentionNote, Subject } from '@/model/comments'
import type { InboxCard, Outcome, Waiting } from '@/model/inbox'
import type { DomainId, Fact } from '@/model/items'
import type { Domains } from '@/model/people'
import { useDomains, useMe } from '@/lib/workspace'

// The Inbox's rows, shared by the Inbox and the sidebar's count, so "Needs you" means one thing.

export type InboxRow =
  | { kind: 'card'; card: InboxCard; done?: Outcome; note?: MentionNote }
  | { kind: 'waiting'; item: Waiting; note?: MentionNote }
  | { kind: 'mention'; subject: Subject; title: string; note: MentionNote }

export const rowId = (r: InboxRow) =>
  r.kind === 'card' ? r.card.id : r.kind === 'waiting' ? r.item.id : `m.${r.subject}`
export const rowTitle = (r: InboxRow) =>
  r.kind === 'card' ? r.card.title : r.kind === 'waiting' ? r.item.title : r.title
/**
 * The Inbox's groups, in the order of need: the names a read made first, then what people wait on
 * (a mention of you, then suggestions), then what agents couldn't answer, and the upkeep.
 */
export const INBOX_GROUPS = [
  { id: 'names', label: 'New metrics and dimensions' },
  { id: 'mention', label: 'Mentioned you' },
  { id: 'suggestion', label: 'Suggestions' },
  { id: 'gap', label: 'Nothing written yet' },
  { id: 'flag', label: 'Reported' },
  { id: 'look', label: 'Saved questions' },
  { id: 'alert', label: 'Alerts' },
  { id: 'returned', label: 'Returned to you' },
  { id: 'closed', label: 'Closed' },
  { id: 'check', label: 'Needs a recheck' },
  { id: 'drafts', label: 'Your drafts' },
  { id: 'waiting', label: 'Waiting on others' },
  { id: 'done', label: 'Done' },
] as const

export type InboxGroup = (typeof INBOX_GROUPS)[number]['id']

/** Whose domains the Needs a recheck count covers: every domain for an admin, the owned ones otherwise. */
export const dueScope = (me: { admin: boolean }) =>
  me.admin ? 'in all domains' : 'in your domains'

/** A run of checks longer than this starts folded: upkeep must not bury what people wait on. */
export const CHECKS_FOLDED_ABOVE = 10

/** Whether a group starts folded, from how many rows it holds. Every group can be folded by hand. */
export const startsFolded = (group: InboxGroup, count: number) =>
  group === 'check' && count > CHECKS_FOLDED_ABOVE

/**
 * A group of up to nine rows is drawn whole; a longer one shows its first six, and Show more adds
 * ten at a time, so a long group never buries the next.
 */
export const GROUP_WHOLE = 9
export const GROUP_FIRST = 6
export const GROUP_STEP = 10

/**
 * The params of the Inbox's view in the address (lib/list-view.ts): its filters, then Display's
 * choices. With none of them the list is as it comes, and the view's code is not needed.
 */
export const VIEW_PARAMS = [
  'domain',
  'kind',
  'waited',
  'chips',
  'group',
  'sort',
  'rows',
  'time',
] as const

/** A list with no grouping shows its first 25 rows, then Show more. */
export const FLAT_FIRST = 25

/** Never a Show more for a single row, as tall as the row it hides: a lone row is drawn. */
export const noLoneRow = (count: number, shown: number) => (count - shown === 1 ? count : shown)

/** How many rows a list of `count` shows before any Show more: a group's, or an ungrouped list's. */
export const firstShown = (count: number, grouped: boolean) =>
  grouped ? (count <= GROUP_WHOLE ? count : GROUP_FIRST) : noLoneRow(count, FLAT_FIRST)

/** How many rows a Show more adds, with `hidden` kept back: ten, or the rest when one would be left. */
export const nextShown = (hidden: number) => Math.min(noLoneRow(hidden, GROUP_STEP), hidden)

/** How many rows show after a Show more, which was showing `shown` of `count`. */
export const shownAfterMore = (count: number, shown: number) => shown + nextShown(count - shown)

/** How many rows each part of the list holds, counted once. */
export function countBy<T>(rows: readonly T[], keyOf: (row: T) => string) {
  const counts = new Map<string, number>()
  for (const r of rows) {
    const key = keyOf(r)
    counts.set(key, (counts.get(key) ?? 0) + 1)
  }
  return counts
}

/**
 * The rows a list draws: each group's first `limit(group)`, in the list's order. `hidden` is how
 * many each group keeps back for its Show more. A group is the row's kind, or the part of the list
 * Display put it in (`sectionOf`, lib/inbox-view.ts).
 */
export function cutGroups<G extends string = InboxGroup>(
  rows: readonly InboxRow[],
  limit: (group: G) => number,
  sectionOf: (r: InboxRow) => G = groupOf as (r: InboxRow) => G,
) {
  const seen = new Map<G, number>()
  const drawn: InboxRow[] = []
  for (const r of rows) {
    const g = sectionOf(r)
    const n = seen.get(g) ?? 0
    seen.set(g, n + 1)
    if (n < limit(g)) drawn.push(r)
  }
  const hidden = new Map([...seen].map(([g, n]) => [g, Math.max(0, n - limit(g))]))
  return { drawn, hidden }
}

/** A row's group and its place in it, counting from one: how far the group must show to draw it. */
export function placeInGroup<G extends string = InboxGroup>(
  rows: readonly InboxRow[],
  id: string,
  sectionOf: (r: InboxRow) => G = groupOf as (r: InboxRow) => G,
) {
  const row = rows.find((r) => rowId(r) === id)
  if (!row) return undefined
  const group = sectionOf(row)
  const inGroup = rows.filter((r) => sectionOf(r) === group)
  return { group, n: inGroup.indexOf(row) + 1 }
}

/**
 * The card that opens after a decision: the next one down the list on screen that needs you, else
 * the first above it that does; none when nothing else on screen needs you. `order` is the list as
 * J and K walk it, searched and with its folded groups left out.
 */
export function nextInList(
  order: readonly string[],
  current: string | undefined,
  needing: ReadonlySet<string>,
) {
  const at = current === undefined ? -1 : order.indexOf(current)
  const wanted = (id: string) => id !== current && needing.has(id)
  return order.slice(at + 1).find(wanted) ?? order.slice(0, Math.max(0, at)).find(wanted)
}

export const groupOf = (r: InboxRow): InboxGroup =>
  r.kind === 'mention'
    ? 'mention'
    : r.kind === 'waiting'
      ? r.item.returned
        ? 'returned'
        : r.item.closed
          ? 'closed'
          : r.note
            ? 'mention'
            : 'waiting'
      : r.done && !r.note
        ? 'done'
        : r.card.type

const order = (r: InboxRow) => INBOX_GROUPS.findIndex((g) => g.id === groupOf(r))

/** A gap card's gap, when the row is one. */
const gapOf = (r: InboxRow) => (r.kind === 'card' ? r.card.gap : undefined)

/** How often agents asked about a gap since the first time; a count under the minimum is hidden, so it ranks last. */
export const totalAsks = (gap: NonNullable<InboxCard['gap']>) => gap.history.total ?? 0

/**
 * A gap nobody asked about this week and nobody told the owners about: it stays in the list, after
 * the ones that were asked about, behind one quiet line.
 */
export const isQuietGap = (r: InboxRow) => {
  const gap = gapOf(r)
  return !!gap && groupOf(r) === 'gap' && gap.times === 0 && !gap.told
}

/** Gaps in the order of demand: those asked about this week first, the most asked since the first time first, then this week's asks. */
function gapOrder(a: InboxRow, b: InboxRow) {
  const x = gapOf(a)
  const y = gapOf(b)
  if (!x || !y || groupOf(a) !== 'gap' || groupOf(b) !== 'gap') return 0
  return (
    Number(isQuietGap(a)) - Number(isQuietGap(b)) ||
    totalAsks(y) - totalAsks(x) ||
    (y.times ?? 0) - (x.times ?? 0)
  )
}

/** A part of the list under its own header: a kind, a domain or how long; none for no grouping. */
export type Section = {
  key: string
  label: string
  /** The kind's group, when the list is grouped by kind: what folds by itself and its scope. */
  group?: InboxGroup
}

/** A row's part of the list as it comes: its kind's group. */
export function kindSection(r: InboxRow): Section {
  const group = groupOf(r)
  return { key: group, label: INBOX_GROUPS.find((g) => g.id === group)!.label, group }
}

/** The domain of what a comment hangs on: a context item, or a suggestion's card. */
export function subjectDomain(subject: Subject, facts: Fact[], cards: InboxCard[]) {
  const [kind, id] = subject.split(':')
  if (kind === 'context') return facts.find((f) => f.id === id)?.domain
  if (kind === 'review') return cards.find((c) => c.id === id)?.domain
  return undefined
}

/** A row's domain: its card's, its suggestion's, or that of what the mention hangs on. */
export const rowDomain = (r: InboxRow, facts: Fact[], cards: InboxCard[]): DomainId | undefined =>
  r.kind === 'card'
    ? r.card.domain
    : r.kind === 'waiting'
      ? r.item.domain
      : subjectDomain(r.subject, facts, cards)

/**
 * What needs you: an open card, your suggestion an owner returned to you, one an owner closed
 * that you haven't opened, and anything that mentions you that you haven't read.
 */
export const needs = (r: InboxRow, opened: Record<string, boolean> = {}) =>
  r.kind === 'card'
    ? !r.done || !!r.note
    : r.kind === 'waiting'
      ? !!r.note || !!r.item.returned || (!!r.item.closed && !opened[r.item.id])
      : !!r.note

/**
 * Your Inbox: open cards, mentions of you, your suggestions waiting on others, and what is done.
 * `decided` is the Inbox's own view of what is decided, with a decision still being saved.
 */
export function useInboxRows(decided?: Record<string, Outcome>) {
  const me = useMe()
  const inbox = useInbox()
  const domains = useDomains()
  return React.useMemo(
    () => inboxRows(inbox, me.name, domains, decided),
    [inbox, me.name, domains, decided],
  )
}

/**
 * How many rows need you: the sidebar's count, and what decides where the app opens. A new install
 * counts none, since its Inbox is the setup checklist. Nothing while the Inbox read failed: the
 * sidebar shows a dash, and the Inbox says so in its own frame, so one failed read never takes the
 * app down with it.
 */
export function useNeedsYou(): number | null {
  const { install } = useSession()
  const me = useMe()
  const domains = useDomains()
  // A failed read stays failed here until Try again on the Inbox reads it, as the page's own does.
  const inbox = useQuery({ ...inboxQuery(), retryOnMount: false }).data
  const rows = React.useMemo(
    () => (inbox ? inboxRows(inbox, me.name, domains) : null),
    [inbox, me.name, domains],
  )
  if (install === 'new') return 0
  return rows ? rows.needing.length : null
}

/** The rows of a person's Inbox, from what the Inbox read says. */
export function inboxRows(
  inbox: Inbox,
  me: string,
  domains: Domains,
  decided?: Record<string, Outcome>,
) {
  const done = decided ?? inbox.done
  // The newest unread mention per thread; a mention brings its card, or your waiting suggestion, back to Needs you.
  const notes = new Map(inbox.mentions.map((n) => [n.subject, n]))
  // A domain's card is the person's as the read gave it; only a card of one person's own names them.
  const mine = inbox.cards.filter((c) => c.for === undefined || c.for === me)
  // What you sent this visit waits here too, until the owner decides.
  const sentNow: Waiting[] = inbox.sent
    .filter((x) => x.by === me)
    .map((x) => ({
      id: x.id,
      for: me,
      title: x.title,
      // Sent on this visit: just now.
      at: new Date().toISOString(),
      waitingFor: `${x.to}, owner of ${domains[x.domain]?.name ?? x.domain}`,
      domain: x.domain,
      sent: 'Today',
      card: x.id,
    }))
  const mineWaiting = [...sentNow, ...inbox.waiting.filter((w) => w.for === me)]
  const noteOn = (id: string) => notes.get(`review:${id}`)
  const open = mine.filter((c) => !done[c.id] || noteOn(c.id))
  const finished = mine.filter((c) => done[c.id] && !noteOn(c.id))
  const covered = new Set([
    ...mine.map((c) => `review:${c.id}`),
    ...mineWaiting.map((w) => `review:${w.card}`),
  ])
  const elsewhere = [...notes.values()].filter((n) => !covered.has(n.subject))
  const rows: InboxRow[] = [
    ...open.map((card) => ({
      kind: 'card' as const,
      card,
      done: done[card.id],
      note: noteOn(card.id),
    })),
    ...elsewhere.map((note) => ({
      kind: 'mention' as const,
      subject: note.subject,
      title: note.title,
      note,
    })),
    ...mineWaiting
      .map((item) => ({ kind: 'waiting' as const, item, note: notes.get(`review:${item.card}`) }))
      .sort((a, b) => Number(!!b.note) - Number(!!a.note)),
    ...finished.map((card) => ({ kind: 'card' as const, card, done: done[card.id] })),
  ]
  // By need, then (among the gaps) by how much agents asked, then as they came in.
  const sorted = rows
    .map((r, i) => ({ r, i }))
    .sort((a, b) => order(a.r) - order(b.r) || gapOrder(a.r, b.r) || a.i - b.i)
    .map((x) => x.r)
  return {
    needing: sorted.filter((r) => needs(r, inbox.opened)),
    rows: sorted,
    waiting: mineWaiting.filter((w) => !w.closed && !w.returned),
  }
}
