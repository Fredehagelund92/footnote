import { type INBOX_KIND_KEYS, WAITED_KEYS, type FieldKey, type Filters } from '@/lib/obs-chips'
import type { FacetValue } from '@/lib/obs-views'
import {
  groupOf,
  INBOX_GROUPS,
  kindSection,
  needs,
  rowId,
  type InboxRow,
  type Section,
} from '@/lib/inbox-rows'
import { INBOX_VIEW, viewFrom, type InboxDisplay } from '@/lib/list-view'
import type { DomainId } from '@/model/items'

// The Inbox as the person shows it (lib/list-view.ts): its chips narrow the rows, each by its
// domain, its kind and how long it has waited, and Display groups and orders what is left. Worked
// out in the browser, from the rows the Inbox read gave: nothing here asks the service, and nothing
// changes what anyone else sees. A view only narrows: what Needs me counts stays the same.

export type InboxKind = (typeof INBOX_KIND_KEYS)[number]
export type Waited = (typeof WAITED_KEYS)[number]

/** How long a card has waited, as the Waiting filter and its groups say it. */
export const WAITED_WORDS: Record<Waited, string> = {
  today: 'Today',
  week: '1 to 7 days',
  longer: 'Over a week',
}

/** A row's kind: the group it sits in by need, and a decided card's own kind. */
export const kindOf = (r: InboxRow): InboxKind =>
  r.kind === 'card' && r.done && !r.note ? r.card.type : (groupOf(r) as InboxKind)

/** The kind as the Inbox names it: its group's name. */
export const kindWords = (k: string) => INBOX_GROUPS.find((g) => g.id === k)?.label ?? k

const DAY = 86_400_000

/** A row as the chips and Display read it. */
export type ViewRow = {
  row: InboxRow
  kind: InboxKind
  domain: DomainId | undefined
  /** When it came in, in ms; none for a mention, which carries no time. */
  at: number | undefined
  /** Whole days it has waited, by the service's day; none without a time. */
  days: number | undefined
  waited: Waited | undefined
}

/** How long a card has waited, in a word or two: "Today", "3 days", "2 weeks". */
export function waitedWords(days: number) {
  if (days < 1) return 'Today'
  if (days < 14) return days === 1 ? '1 day' : `${days} days`
  return `${Math.floor(days / 7)} weeks`
}

/** The rows as the chips and Display read them. `today` is the service's day, at midnight. */
export function viewRowsOf(
  rows: readonly InboxRow[],
  domainOf: (r: InboxRow) => DomainId | undefined,
  today: number,
): ViewRow[] {
  return rows.map((row) => {
    const iso = row.kind === 'card' ? row.card.at : row.kind === 'waiting' ? row.item.at : undefined
    const at = iso ? Date.parse(iso) : NaN
    const days = Number.isNaN(at)
      ? undefined
      : Math.max(0, Math.floor((today - Date.parse(iso!.slice(0, 10))) / DAY))
    return {
      row,
      kind: kindOf(row),
      domain: domainOf(row) || undefined,
      at: Number.isNaN(at) ? undefined : at,
      days,
      waited: days === undefined ? undefined : days === 0 ? 'today' : days <= 7 ? 'week' : 'longer',
    }
  })
}

const valueOf = (r: ViewRow, key: FieldKey) =>
  key === 'domain' ? r.domain : key === 'card' ? r.kind : key === 'waited' ? r.waited : undefined

/** Whether a row passes every chip but `skip`: one of a chip's values, or none of them for is not. */
export function passesView(r: ViewRow, chips: Filters, skip?: FieldKey) {
  for (const c of chips) {
    if (c.key === skip) continue
    const v = valueOf(r, c.key as FieldKey)
    const hit = v !== undefined && c.values.includes(v)
    if (c.not ? hit : !hit) return false
  }
  return true
}

/**
 * Each value of a field, with how many rows it would show if it were chosen: every row the other
 * chips let through, as Context counts (lib/context-filters.ts). The most cards first, but how long
 * keeps its own order, from today to over a week.
 */
export function inboxFacet(
  rows: readonly ViewRow[],
  chips: Filters,
  key: FieldKey,
  values: readonly string[],
): FacetValue[] {
  const others = rows.filter((r) => passesView(r, chips, key))
  const counted = values.map((value) => {
    const n = others.filter((r) => valueOf(r, key) === value).length
    return { value, topics: n, count: { visible: n, shown: n } }
  })
  return key === 'waited' ? counted : counted.sort((a, b) => b.topics - a.topics)
}

const NO_GROUPING: Section = { key: '', label: '' }
const NO_DOMAIN: Section = { key: 'domain:', label: 'No domain' }
const NO_TIME: Section = { key: 'waited:', label: 'No time given' }

/**
 * The list in the person's order: its sections in order, and the rows in each by need (as they
 * came, in the order the Inbox puts what needs people first), oldest or newest first. A row with
 * no time goes last when ordered by time.
 */
export function arrange(
  rows: readonly ViewRow[],
  display: InboxDisplay,
  domainName: (id: DomainId) => string | undefined,
) {
  const index = new Map(rows.map((r, i) => [r, i]))
  const byTime = (a: ViewRow, b: ViewRow) => {
    if (display.sort === 'need' || a.at === b.at) return index.get(a)! - index.get(b)!
    if (a.at === undefined) return 1
    if (b.at === undefined) return -1
    return display.sort === 'oldest' ? a.at - b.at : b.at - a.at
  }
  const sectionOf = (r: ViewRow): Section => {
    switch (display.group) {
      case 'kind':
        return kindSection(r.row)
      case 'domain': {
        const name = r.domain && domainName(r.domain)
        return name ? { key: `domain:${r.domain}`, label: name } : NO_DOMAIN
      }
      case 'waited':
        return r.waited ? { key: `waited:${r.waited}`, label: WAITED_WORDS[r.waited] } : NO_TIME
      default:
        return NO_GROUPING
    }
  }
  // The sections' own order: by need, by name, or the oldest first unless newest is asked for.
  const waitedOrder = display.sort === 'newest' ? WAITED_KEYS : [...WAITED_KEYS].reverse()
  const rank = (s: Section) =>
    display.group === 'kind'
      ? INBOX_GROUPS.findIndex((g) => g.id === s.group)
      : display.group === 'waited'
        ? s === NO_TIME
          ? WAITED_KEYS.length
          : waitedOrder.indexOf(s.key.slice(7) as Waited)
        : 0
  const sections = new Map<string, { section: Section; rows: ViewRow[] }>()
  for (const r of rows) {
    const s = sectionOf(r)
    const at = sections.get(s.key) ?? { section: s, rows: [] }
    at.rows.push(r)
    sections.set(s.key, at)
  }
  const ordered = [...sections.values()].sort(
    (a, b) =>
      rank(a.section) - rank(b.section) ||
      (display.group === 'domain'
        ? Number(a.section === NO_DOMAIN) - Number(b.section === NO_DOMAIN) ||
          a.section.label.localeCompare(b.section.label)
        : 0),
  )
  const of = new Map<string, Section>()
  const order: InboxRow[] = []
  for (const { section, rows } of ordered)
    for (const r of rows.sort(byTime)) {
      of.set(rowId(r.row), section)
      order.push(r.row)
    }
  return { rows: order, sectionOf: (r: InboxRow) => of.get(rowId(r)) ?? NO_GROUPING }
}

/**
 * How a row is laid out for Display's One line and Two lines; as the width allows is the page's
 * own (pages/inbox.tsx).
 */
const ROW_LOOKS = {
  one: {
    open: 'h-row py-0',
    words: 'flex-row items-center gap-1.5',
    title: 'text-sm leading-snug line-clamp-1',
    mark: '',
    meta: 'sr-only',
    end: 'flex-row items-center gap-3',
    when: 'min-w-16',
    done: '',
  },
  two: {
    open: 'min-h-14 py-2',
    words: 'flex-col gap-0.5',
    title: 'text-sm leading-snug line-clamp-1',
    mark: 'hidden',
    meta: 'block',
    end: 'flex-col items-end gap-1.5',
    when: '',
    done: 'hidden',
  },
}

/**
 * The list as the person shows it, from the view in the address (`q`): the tab's and the search's
 * rows (`listed`), narrowed by the chips and arranged by Display, each row's days, and how many
 * rows that need the person the chips leave out (`all` is every row of the Inbox).
 */
export function shape(
  listed: readonly InboxRow[],
  all: readonly InboxRow[],
  q: URLSearchParams,
  o: {
    domainOf: (r: InboxRow) => DomainId | undefined
    domainName: (id: DomainId) => string | undefined
    opened: Record<string, boolean>
    today: number
  },
) {
  const { chips, display } = viewFrom(INBOX_VIEW, q)
  const every = viewRowsOf(all, o.domainOf, o.today)
  const byId = new Map(every.map((r) => [rowId(r.row), r]))
  const shown = listed.flatMap((r) => {
    const v = byId.get(rowId(r))
    return v && passesView(v, chips) ? [v] : []
  })
  return {
    chips: chips.length,
    ...arrange(shown, display, o.domainName),
    days:
      display.time === 'waited'
        ? (r: InboxRow) => {
            const days = byId.get(rowId(r))?.days
            return days === undefined ? undefined : waitedWords(days)
          }
        : noDays,
    outside: chips.length
      ? every.filter((r) => needs(r.row, o.opened) && !passesView(r, chips)).length
      : 0,
    look: display.rows === 'fit' ? undefined : ROW_LOOKS[display.rows],
  }
}

const noDays = () => undefined
