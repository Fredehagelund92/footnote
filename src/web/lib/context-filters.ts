import * as React from 'react'
import {
  GROUP_VALUES,
  meets,
  VALUE_PAGE,
  type TopicSum,
  type ValueGroup,
} from '@domain/obs-filters'
import { valuePart } from '@domain/values'
import type { ObsDimension, Vocabulary } from '@/api/client'
import type { SourceRead, SourceWords, ValueSource } from '@/components/obs/filter-picker'
import { matches } from '@/lib/list'
import { rememberNames } from '@/lib/obs-names'
import {
  ANY,
  chipOf,
  CONFLICTS,
  isDim,
  STATUS_KEYS,
  type DimKey,
  type FacetValue,
  type FieldKey,
  type FilterKey,
  type Filters,
} from '@/lib/obs-views'
import { allKinds, kindLabel, type Fact, type Kind, type Status } from '@/model/items'
import { CONTEXT_FIELD_KEYS } from '@/lib/obs-chips'
import type { ViewSpec } from '@/lib/list-view'

// Context's filters, read in the browser: the list holds the whole library, and every row carries
// what it applies to (its metrics and its values with their dimension), so the chips filter it
// and count it here, with no read of the service. A chip is Observability's (lib/obs-chips.ts): a
// field or a dimension, is or is not, its values. Values of one chip are OR, chips together are
// AND, and a field's values are counted without its own chip, so the others stay in sight: the rule
// By time's `countsOf` keeps (lib/time-layout.ts). A metric is kept by its name, a value by its
// key (`val:market/norway`), as the address writes them on both pages.

/**
 * Context's list: grouped by domain or metric, archived items shown, and its sort (lib/sort.ts),
 * whose empty value is the list's own order: last checked, or the best match while searching.
 */
export const CONTEXT_VIEW = {
  fields: CONTEXT_FIELD_KEYS,
  display: {
    group: ['none', 'domain', 'metric'],
    archived: ['hidden', 'shown'],
    sort: ['', 'checked', 'title', 'domain', 'best'],
    dir: ['', 'asc', 'desc'],
  },
} as const satisfies ViewSpec

/** Each status as the address says it: `status=due,draft`. */
export const STATUS_OF = {
  draft: 'Draft',
  waiting: 'Waiting',
  live: 'Live',
  due: 'Needs a recheck',
  archived: 'Archived',
} as const satisfies Record<(typeof STATUS_KEYS)[number], Status>
type StatusKey = keyof typeof STATUS_OF
const KEY_OF_STATUS = Object.fromEntries(
  Object.entries(STATUS_OF).map(([k, v]) => [v, k as StatusKey]),
) as Record<Status, StatusKey>
/** A status as the Status filter says it. */
const STATUS_WORDS: Record<StatusKey, string> = {
  draft: 'Draft',
  waiting: 'Waiting for review',
  live: 'Live',
  due: 'Needs a recheck',
  archived: 'Archived',
}
const KINDS = allKinds

/** The vocabulary's names and keys, both ways. */
export type Lexicon = {
  metrics: ReadonlySet<string>
  /** Each dimension, by its key, with its values by key. */
  dimensions: { key: DimKey; name: string; values: { key: string; name: string }[] }[]
  /** A dimension's key by its name. */
  dimensionOf: (name: string) => DimKey | undefined
  /** A value's key, by its dimension's name and its own: `val:market/norway`. */
  valueKey: (dimension: string, name: string) => string | undefined
}

/** The vocabulary read once for the filters; every name in it is remembered for the chips. */
export function lexiconOf(vocabulary: Vocabulary): Lexicon {
  const dimensions = vocabulary.dimensions.map((d) => {
    const key: DimKey = `dim:${d.id}`
    return {
      key,
      name: d.name,
      // The values context names: the filters list the values items name.
      values: d.values.map((v) => ({ key: `val:${d.id}/${v.id}`, name: v.name })),
    }
  })
  const byName = new Map(dimensions.map((d) => [d.name, d]))
  const values = new Map(
    dimensions.flatMap((d) => d.values.map((v) => [`${d.name}\n${v.name}`, v.key] as const)),
  )
  rememberNames(dimensions)
  for (const d of dimensions) rememberNames(d.values)
  return {
    metrics: new Set(vocabulary.metrics.map((m) => m.name)),
    dimensions,
    dimensionOf: (name) => byName.get(name)?.key,
    valueKey: (dimension, name) => {
      const known = values.get(`${dimension}\n${name}`)
      if (known) return known
      // A value the vocabulary does not list (yet): its key from its name, as the service makes it.
      const d = byName.get(dimension)
      const part = valuePart(name)
      if (!d || !part) return undefined
      const key = `val:${d.key.slice(4)}/${part}`
      rememberNames([{ key, name }])
      return key
    },
  }
}

/** An item as the filters read it: its metrics by name, its values and dimensions by key. */
export type FilterRow = {
  fact: Fact
  status: StatusKey
  metrics: string[]
  values: string[]
  /** Every dimension it names: by a value, or the dimension itself with any value. */
  dims: ReadonlySet<DimKey>
}

/** The list's items as the filters read them, once per change of the items. */
export function filterRowsOf(facts: readonly Fact[], lexicon: Lexicon): FilterRow[] {
  return facts.map((fact) => {
    const values: string[] = []
    const dims = new Set<DimKey>()
    for (const v of fact.values ?? []) {
      const key = lexicon.valueKey(v.dimension, v.name)
      const dim = lexicon.dimensionOf(v.dimension)
      if (key) values.push(key)
      if (dim) dims.add(dim)
    }
    // A dimension it names with any value is in its names, never among its values.
    for (const w of fact.where) {
      const dim = lexicon.dimensionOf(w)
      if (dim) dims.add(dim)
    }
    return {
      fact,
      status: KEY_OF_STATUS[fact.status],
      metrics: metricsOf(fact, lexicon.metrics),
      values,
      dims,
    }
  })
}

/**
 * The metrics an item is about: those it applies to, or a driver's two, the one it moves first
 * (FR-150), which are never its scope. "Metric is Orders" finds what moves Orders too.
 */
const metricsOf = (f: Fact, metrics: ReadonlySet<string>) =>
  f.moves ? [f.moves.to, f.moves.from] : f.where.filter((w) => metrics.has(w))

/** What narrows the list besides the chips: the search words, conflicts and archived items. */
export type Narrowing = {
  chips: Filters
  text: string
  /** The words a search reads in an item. */
  haystack: (f: Fact) => string
  conflicted: (id: string) => boolean
  /** Archived items shown though no Status filter asks for them ("93 archived hidden, Show"). */
  showArchived: boolean
}

/** Whether an item has one of a field's or a dimension's values. */
function hasValue(row: FilterRow, key: FilterKey, v: string, n: Narrowing) {
  if (isDim(key)) return v === ANY ? row.dims.has(key) : row.values.includes(v)
  switch (key) {
    case 'metric':
      return row.metrics.includes(v)
    case 'domain':
      return row.fact.domain === v
    case 'status':
      return row.status === v
    case 'kind':
      return row.fact.kind === v
    case 'conflict':
      return n.conflicted(row.fact.id)
    default:
      return false
  }
}

/** Whether an item passes a chip: one of its values, or none of them for is not. */
const passesChip = (row: FilterRow, c: Filters[number], n: Narrowing) => {
  const hit = c.values.some((v) => hasValue(row, c.key, v, n))
  return c.not ? !hit : hit
}

/**
 * Whether an item passes every chip but `skip` (a field counts its values without its own chip),
 * and the search. An archived item shows only when asked for: by Show, or by Status.
 */
export function passes(row: FilterRow, n: Narrowing, skip?: FilterKey | 'text') {
  const status = chipOf(n.chips, 'status')
  const archived =
    n.showArchived ||
    skip === 'status' ||
    (!!status && !status.not && status.values.includes('archived'))
  if (row.status === 'archived' && !archived) return false
  for (const c of n.chips) if (c.key !== skip && !passesChip(row, c, n)) return false
  return skip === 'text' || !n.text.trim() || matches(n.text, n.haystack(row.fact))
}

const count = (n: number): FacetValue['count'] => ({ visible: n, shown: n })
const sum = (n: number): TopicSum => ({ total: n, atLeast: n, topics: n })

/**
 * Each value of a field, with how many items it would show if it were chosen: every item the other
 * chips and the search let through. A metric lists those items name, the most first.
 */
export function facetOf(
  rows: readonly FilterRow[],
  n: Narrowing,
  key: FieldKey,
  domains: readonly string[],
): FacetValue[] {
  const others = rows.filter((r) => passes(r, n, key))
  const tally = (values: readonly string[]) =>
    values.map((value) => {
      const hits = others.filter((r) => hasValue(r, key, value, n)).length
      return { value, topics: hits, count: count(hits) }
    })
  switch (key) {
    case 'domain':
      return tally(domains)
    case 'status':
      return tally(STATUS_KEYS)
    case 'kind':
      return tally(KINDS)
    case 'conflict':
      return tally([CONFLICTS])
    case 'metric': {
      const by = new Map<string, number>()
      for (const r of others) for (const m of new Set(r.metrics)) by.set(m, (by.get(m) ?? 0) + 1)
      for (const m of chipOf(n.chips, 'metric')?.values ?? []) if (!by.has(m)) by.set(m, 0)
      return [...by]
        .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
        .map(([value, hits]) => ({ value, topics: hits, count: count(hits) }))
    }
    default:
      return []
  }
}

/** A value as people read it on Context. */
export function valueWords(
  key: FilterKey,
  v: string,
  domainName: (id: string) => string | undefined,
  nameOf: (key: string) => string,
) {
  if (isDim(key)) return v === ANY ? 'Any value' : nameOf(v)
  switch (key) {
    case 'domain':
      return domainName(v) ?? v
    case 'status':
      return STATUS_WORDS[v as StatusKey] ?? v
    case 'kind':
      return kindLabel[v as Kind] ?? v
    case 'conflict':
      return 'Yes'
    default:
      return v
  }
}

/** Each dimension, with how many values it has, and how many items name it and its values. */
export function dimensionsOf(
  rows: readonly FilterRow[],
  n: Narrowing,
  lexicon: Lexicon,
): ObsDimension[] {
  return lexicon.dimensions.map((d) => {
    const named = rows.filter((r) => r.dims.has(d.key) && passes(r, n, d.key))
    const used = new Set(named.flatMap((r) => r.values.filter((v) => v.startsWith(valuePrefix(d)))))
    return {
      key: d.key,
      name: d.name,
      values: d.values.length,
      valuesAsked: used.size,
      asked: sum(named.length),
    }
  })
}

const valuePrefix = (d: { key: DimKey }) => `val:${d.key.slice(4)}/`

/** A dimension's values the words match: those items name, counted, and how many name none. */
function groupOf(
  rows: readonly FilterRow[],
  n: Narrowing,
  d: Lexicon['dimensions'][number],
  q: string,
  sort: 'asked' | 'name',
) {
  const named = rows.filter((r) => r.dims.has(d.key) && passes(r, n, d.key))
  const by = new Map<string, number>()
  const prefix = valuePrefix(d)
  for (const r of named)
    for (const v of new Set(r.values)) if (v.startsWith(prefix)) by.set(v, (by.get(v) ?? 0) + 1)
  // The vocabulary's values, and any an item names that it does not list.
  const all = [
    ...d.values,
    ...[...by.keys()]
      .filter((k) => !d.values.some((v) => v.key === k))
      .map((key) => ({ key, name: wordsOf(key) })),
  ]
  const fit = meets(q)
  const matching = all.filter((v) => fit({ key: v.key, name: v.name, aliases: [] }))
  const listed = matching
    .filter((v) => by.has(v.key))
    .map((v) => ({ key: v.key, name: v.name, asked: sum(by.get(v.key)!) }))
    .sort((a, b) =>
      sort === 'name'
        ? a.name.localeCompare(b.name)
        : b.asked.topics - a.asked.topics || a.name.localeCompare(b.name),
    )
  return {
    dimension: { key: d.key, name: d.name },
    asked: sum(named.length),
    rows: listed,
    notAsked: matching.length - listed.length,
  }
}

/** A value's name from its key, for a value the vocabulary does not list. */
const wordsOf = (key: string) => {
  const id = key.slice(key.indexOf('/') + 1).replace(/_/g, ' ')
  return id.charAt(0).toUpperCase() + id.slice(1)
}

/** One dimension's values, the first `pages` pages of them. */
export function valuePages(
  rows: readonly FilterRow[],
  n: Narrowing,
  lexicon: Lexicon,
  dimension: DimKey,
  q: string,
  sort: 'asked' | 'name',
  pages: number,
): ValueGroup[] {
  const d = lexicon.dimensions.find((x) => x.key === dimension)
  if (!d) return []
  const g = groupOf(rows, n, d, q, sort)
  return Array.from(
    { length: Math.max(1, Math.min(pages, Math.ceil(g.rows.length / VALUE_PAGE))) },
    (_, i) => {
      const end = (i + 1) * VALUE_PAGE
      return {
        dimension: g.dimension,
        asked: g.asked,
        values: g.rows.slice(i * VALUE_PAGE, end),
        matched: g.rows.length,
        notAsked: g.notAsked,
        nextCursor: end < g.rows.length ? String(end) : null,
      }
    },
  )
}

/**
 * The words searched in every dimension: each dimension with a value items name that matches, its
 * first few values, the dimension whose top value has the most items first; and how many matching
 * values no item names.
 */
export function valueSearch(
  rows: readonly FilterRow[],
  n: Narrowing,
  lexicon: Lexicon,
  q: string,
): { groups: ValueGroup[]; notAsked: number } {
  const all = lexicon.dimensions.map((d) => groupOf(rows, n, d, q, 'asked'))
  const found = all
    .filter((g) => g.rows.length)
    .sort(
      (a, b) =>
        b.rows[0]!.asked.topics - a.rows[0]!.asked.topics ||
        a.dimension.name.localeCompare(b.dimension.name),
    )
  return {
    groups: found.map((g) => ({
      dimension: g.dimension,
      asked: g.asked,
      values: g.rows.slice(0, GROUP_VALUES),
      matched: g.rows.length,
      notAsked: g.notAsked,
      nextCursor: null,
    })),
    notAsked: all.reduce((total, g) => total + g.notAsked, 0),
  }
}

/**
 * An item's scope with the names the chips chose first: a row filtered to Orders in Norway shows
 * Orders and Norway before what else it applies to.
 */
export function chosenFirst(f: Fact, chips: Filters, nameOf: (key: string) => string) {
  const chosen = new Set<string>()
  for (const c of chips) {
    if (c.not) continue
    if (c.key === 'metric') for (const v of c.values) chosen.add(v)
    else if (isDim(c.key))
      for (const v of c.values) chosen.add(v === ANY ? nameOf(c.key) : nameOf(v))
  }
  if (!chosen.size) return f.where
  return [...f.where.filter((w) => chosen.has(w)), ...f.where.filter((w) => !chosen.has(w))]
}

/** The group of items with no metric, last in Group by metric. */
export const NO_METRIC = 'No metric'

/**
 * Items grouped by metric: an item sits under every metric it applies to, so one tagged to
 * Orders and Returns is in both groups, and a driver under both its metrics. Items with no metric
 * go last, under "No metric".
 */
export function groupByMetric(facts: readonly Fact[], metrics: ReadonlySet<string>) {
  const groups = new Map<string, Fact[]>()
  for (const f of facts) {
    const own = [...new Set(metricsOf(f, metrics))]
    for (const m of own.length ? own : [NO_METRIC]) {
      const rows = groups.get(m) ?? []
      rows.push(f)
      groups.set(m, rows)
    }
  }
  return [...groups]
    .sort(([a], [b]) => (a === NO_METRIC ? 1 : b === NO_METRIC ? -1 : a.localeCompare(b)))
    .map(([key, rows]) => ({ key, rows }))
}

/**
 * The chip a name in an item's Applies to makes: a metric, a value of its dimension, or a
 * dimension with any value. None for a name the vocabulary does not hold.
 */
export function chipOfName(
  f: Fact,
  w: string,
  lexicon: Lexicon,
): { key: FilterKey; value: string } | undefined {
  if (lexicon.metrics.has(w)) return { key: 'metric', value: w }
  const v = f.values?.find((x) => x.name === w)
  if (v) {
    const dim = lexicon.dimensionOf(v.dimension)
    const key = lexicon.valueKey(v.dimension, v.name)
    if (dim && key) return { key: dim, value: key }
  }
  const dim = lexicon.dimensionOf(w)
  if (dim) return { key: dim, value: ANY }
  return undefined
}

/* ---------- the picker's source ---------- */

const howMany = (n: number, one: string, many: string) =>
  `${n.toLocaleString('en-GB')} ${n === 1 ? one : many}`
const items = (n: number) => howMany(n, 'context item', 'context items')

/** What Context's counts count: the context items written about a value. */
const CONTEXT_WORDS: SourceWords = {
  most: 'Most items',
  said: (f) => items(f.topics),
  dimension: (d) => {
    const n = d.asked?.topics ?? 0
    return n
      ? {
          hint: `${n.toLocaleString('en-GB')} · ${howMany(d.values, 'value', 'values')}`,
          said: `${items(n)}, ${howMany(d.values, 'value', 'values')}`,
        }
      : { hint: 'No context yet', said: 'no context yet' }
  },
  allCounted: (n) => `${n.toLocaleString('en-GB')} with context`,
  anyValue: (dimension) => `names ${dimension} at all`,
  noneCounted: 'No context names a dimension yet.',
  uncounted: (n, more) =>
    `${more ? howMany(n, 'more value', 'more values') : howMany(n, 'value', 'values')} ${n === 1 ? 'matches' : 'match'}, with no context written about ${n === 1 ? 'it' : 'them'}.`,
  uncountedHere: (n) =>
    `${howMany(n, 'value', 'values')} ${n === 1 ? 'matches' : 'match'}, with no context written about ${n === 1 ? 'it' : 'them'}.`,
  nothing: (typed, short) =>
    `Nothing matches “${typed}”.${short ? ' Type two letters to search the values.' : ''}`,
  counted: (n, of) =>
    of
      ? `${n.toLocaleString('en-GB')} of ${of.toLocaleString('en-GB')} ${n === 1 ? 'has' : 'have'} context`
      : `${n.toLocaleString('en-GB')} ${n === 1 ? 'has' : 'have'} context`,
  showMore: (n) => `Show ${howMany(n, 'more value', 'more values')}, fewer items each`,
  noMatch: (dimension, q) => `No value of ${dimension} that matches “${q}” has context.`,
  noValue: (dimension) => `No context names a value of ${dimension} yet.`,
}

/** A read that is already in hand: the items are in the browser. */
const held = <T>(data: T | undefined): SourceRead<T> => ({
  data,
  isPending: false,
  isFetching: false,
  isError: false,
  refetch: () => undefined,
})

/**
 * The picker's source on Context: the items in the list, counted as the chips narrow them. Each
 * count is worked out once for the source, so the page makes a new source when the items or what
 * narrows them change.
 */
export function contextSource(
  rows: readonly FilterRow[],
  n: Narrowing,
  lexicon: Lexicon,
): ValueSource {
  let dimensions: ObsDimension[] | undefined
  const values = new Map<string, ValueGroup[]>()
  const found = new Map<string, ReturnType<typeof valueSearch>>()
  return {
    useDimensions: () => held({ dimensions: (dimensions ??= dimensionsOf(rows, n, lexicon)) }),
    useValues: (dimension, q, sort) => {
      // A page more each time Show more is pressed, from the first again for other words.
      const asked = `${dimension}\n${q}\n${sort}`
      const [more, setMore] = React.useState({ asked, pages: 1 })
      const pages = more.asked === asked ? more.pages : 1
      if (!dimension) return { ...held(undefined), ...NO_PAGES }
      const at = `${asked}\n${pages}`
      const groups = values.get(at) ?? valuePages(rows, n, lexicon, dimension, q, sort, pages)
      values.set(at, groups)
      return {
        ...held({ pages: groups.map((g) => ({ groups: [g] })) }),
        hasNextPage: !!groups[groups.length - 1]?.nextCursor,
        isFetchingNextPage: false,
        fetchNextPage: () => setMore({ asked, pages: pages + 1 }),
      }
    },
    useSearch: (q, on) => {
      const hit = on ? (found.get(q) ?? valueSearch(rows, n, lexicon, q)) : undefined
      if (hit) found.set(q, hit)
      return held(hit)
    },
    words: CONTEXT_WORDS,
  }
}

const NO_PAGES = { hasNextPage: false, isFetchingNextPage: false, fetchNextPage: () => undefined }
