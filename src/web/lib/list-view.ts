import { chipsFrom, chipsTo, INBOX_FIELD_KEYS, type FieldKey, type Filters } from '@/lib/obs-chips'

// A list's view, one model for Context and the Inbox: the filters that are on (Observability's
// chips and their address, lib/obs-chips.ts) and how the list is shown, each choice in a param of
// its own. A choice's first value is the usual one, and the address leaves it out, so a list as it
// comes has a bare address. `viewAddress` is a view on its own: its params alone, never an open
// card, a search or a panel, which is what a saved view keeps (`saved_views.query`), so it narrows
// whoever opens it the same way.

/** How a list may be shown: each param and its values, the usual one first. */
export type Display = Record<string, readonly [string, ...string[]]>

export type ViewSpec = {
  /** The fields its chips filter on, in its picker's order. */
  fields: readonly FieldKey[]
  display: Display
}

/** Each choice of how a list is shown, as one of its values. */
export type DisplayOf<S extends ViewSpec> = { [P in keyof S['display']]: S['display'][P][number] }

export type ListView<S extends ViewSpec> = { chips: Filters; display: DisplayOf<S> }

/** How the list is shown, from the address: a value it does not know is the usual one. */
export function displayFrom<S extends ViewSpec>(spec: S, q: URLSearchParams): DisplayOf<S> {
  const out: Record<string, string> = {}
  for (const [param, values] of Object.entries(spec.display)) {
    const v = q.get(param)
    out[param] = v !== null && values.includes(v) ? v : values[0]
  }
  return out as DisplayOf<S>
}

/** The view in the address: its chips and how it is shown. */
export const viewFrom = <S extends ViewSpec>(spec: S, q: URLSearchParams): ListView<S> => ({
  chips: chipsFrom(q, spec.fields),
  display: displayFrom(spec, q),
})

/** A change of how the list is shown, for the address: a usual value clears its param. */
export function displayTo<S extends ViewSpec>(spec: S, change: Partial<DisplayOf<S>>) {
  const out: Record<string, string | undefined> = {}
  for (const [param, v] of Object.entries(change) as [string, string][])
    out[param] = v === spec.display[param]?.[0] ? undefined : v
  return out
}

/** Whether the list is shown as it comes. */
export const usualDisplay = <S extends ViewSpec>(spec: S, display: DisplayOf<S>) =>
  Object.entries(spec.display).every(
    ([p, values]) => (display as Record<string, string>)[p] === values[0],
  )

/** The view on its own, as an address's search: its chips and how it is shown, nothing else. */
export function viewAddress(spec: ViewSpec, q: URLSearchParams) {
  const { chips, display } = viewFrom(spec, q)
  const params = { ...chipsTo(chips, q, spec.fields), ...displayTo(spec, display) }
  const out = new URLSearchParams()
  for (const [k, v] of Object.entries(params).sort(([a], [b]) => a.localeCompare(b)))
    if (v !== undefined) out.set(k, v)
  return out.toString()
}

/**
 * The Inbox: grouped by kind (the order of need), by domain, by how long cards have waited, or not
 * at all; by need, oldest or newest first; rows as the width allows, one line or two; and on each
 * row when it came or how long it has waited.
 */
export const INBOX_VIEW = {
  fields: INBOX_FIELD_KEYS,
  display: {
    group: ['kind', 'domain', 'waited', 'none'],
    sort: ['need', 'oldest', 'newest'],
    rows: ['fit', 'one', 'two'],
    time: ['came', 'waited'],
  },
} as const satisfies ViewSpec

export type InboxDisplay = DisplayOf<typeof INBOX_VIEW>
