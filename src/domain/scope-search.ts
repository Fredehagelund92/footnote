import { normalizeName } from './normalize-name.ts'
import type { Term } from './vocabulary.ts'

/*
  The search behind "Where it applies" (FR-107): a dimension can have thousands of values, so the
  picker never lists them all. It asks for a page: metrics, and per dimension a few values and how
  many match, with recent and often-used terms first. Inside one dimension it pages through the
  values. Before anything is typed it offers the person's recent terms, the busiest metrics and the
  dimensions, none of their values. Pure: the caller passes the live vocabulary, the person's
  recent terms and how many live items use each term.
*/

export type ScopeTermKind = 'metric' | 'dimension' | 'dimension_value'

/** One term the picker offers or shows as a chip. */
export type ScopeHit = {
  /** The key the draft stores: `metric:orders`, `dim:market` or `val:market/norway`. */
  key: string
  kind: ScopeTermKind
  name: string
  /** The dimension of a value. */
  dimension: { key: string; name: string } | null
  /** The other name the words matched ("Norge" for Norway), when not the name itself. */
  alias: string | null
  /** In the person's own recent drafts. */
  recent: boolean
  /** Live items whose scope names it. */
  uses: number
  /** A family of metrics (FR-142), offered for its variants: how many it has. Null otherwise. */
  variants: number | null
}

/** One dimension in the results: the dimension itself ("any value") and a few of its values. */
export type ScopeGroup = {
  dimension: ScopeHit
  /** The words named the dimension itself, so `count` is all of its values. */
  named: boolean
  /** Values that match the words, or all of its values when the words named the dimension. */
  count: number
  values: ScopeHit[]
}

export type ScopeSearch = {
  /** With no words and no dimension: the person's recent terms, newest first. Otherwise empty. */
  recent: ScopeHit[]
  metrics: ScopeHit[]
  groups: ScopeGroup[]
  /** Inside one dimension, where the next page of values starts. */
  nextCursor: string | null
}

export type ScopeSearchInput = {
  query: string
  /** Search the values of one dimension only, a page at a time. */
  dimension?: string
  cursor?: string
  limit?: number
}

export type ScopeUsage = {
  /** Keys in the person's recent drafts, newest first. */
  recent: readonly string[]
  /** Live items per key. */
  uses: Readonly<Record<string, number>>
}

export const SCOPE_PAGE = 20
const MAX_RECENT = 6
const MAX_METRICS = 5
/** Metrics offered before anything is typed. */
const MAX_OPENING_METRICS = 8
const MAX_GROUPS = 4
const MAX_GROUP_VALUES = 5

const words = (text: string) =>
  normalizeName(text)
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean)
const idOf = (key: string) =>
  key
    .slice(key.indexOf(':') + 1)
    .split('/')
    .pop() ?? key

/** How well a name meets the words: 0 equal, 1 starts with them, 2 each word starts a word, else null. */
function fit(name: string, tokens: readonly string[], phrase: string): number | null {
  const normalized = normalizeName(name)
  const own = words(name)
  // Words as written, brackets and dashes aside: "revenue eur web" is "Revenue (EUR) web".
  const said = own.join(' ')
  if (normalized === phrase || said === tokens.join(' ')) return 0
  if (normalized.startsWith(phrase) || said.startsWith(tokens.join(' '))) return 1
  return tokens.every((token) => own.some((word) => word.startsWith(token))) ? 2 : null
}

/** A hit and how well it fits; `code` is the code in your data the words found it by, if any. */
type Ranked = { hit: ScopeHit; fit: number; code: string | null }

/**
 * Whether the words find something by one of these names, as the search finds a term: each word
 * starts a word of it. Empty words find everything. A dimension's page finds the values that wait
 * for an owner so, which the service lists apart.
 */
export function namesFit(names: readonly string[], query: string): boolean {
  const tokens = words(query)
  const phrase = normalizeName(query)
  return !tokens.length || names.some((name) => fit(name, tokens, phrase) !== null)
}

function scopeKind(term: Term): ScopeTermKind | null {
  return term.kind === 'metric' || term.kind === 'dimension' || term.kind === 'dimension_value'
    ? term.kind
    : isFamily(term)
      ? 'metric'
      : null
}

/** A family of metrics (FR-142): a metric group that names its variants' definitions. */
const isFamily = (term: Term) => term.kind === 'metric_group' && term.definitionRefs.length > 0

/** A ranked hit for a term, or null when the words miss it. Empty words meet every term. */
function rank(
  term: Term,
  names: ReadonlyMap<string, Term>,
  usage: ScopeUsage,
  tokens: readonly string[],
  phrase: string,
  /** A family's variants: it is found by their names too, and never names them. */
  variants: readonly Term[] = [],
): Ranked | null {
  const kind = scopeKind(term)
  if (!kind) return null
  let best: { fit: number; alias: string | null; code: string | null } | null = tokens.length
    ? null
    : { fit: 1, alias: null, code: null }
  // A value is found by the code your data writes it with too (`NO`), as its key's id is.
  for (const [candidate, alias, code] of [
    [term.name, null, null],
    [idOf(term.key).replace(/_/g, ' '), null, null],
    ...term.aliases.map((name) => [name, name, null] as const),
    ...(term.writtenAs ?? []).map((written) => [written, null, written] as const),
    ...variants.map((variant) => [variant.name, null, null] as const),
  ] as const) {
    if (!tokens.length) break
    const value = fit(candidate, tokens, phrase)
    // Another name, or a code, ranks after the name it stands for when both fit as well.
    const penalty = alias || code ? 0.5 : 0
    if (value !== null && (!best || value + penalty < best.fit))
      best = { fit: value + penalty, alias, code }
  }
  if (!best) return null
  const parent = term.parentKey ? names.get(term.parentKey) : undefined
  return {
    fit: best.fit,
    code: best.code,
    hit: {
      key: term.key,
      kind,
      name: term.name,
      dimension:
        kind === 'dimension_value' && parent ? { key: parent.key, name: parent.name } : null,
      alias: best.alias,
      recent: usage.recent.includes(term.key),
      uses: usage.uses[term.key] ?? 0,
      variants: isFamily(term) ? variants.length : null,
    },
  }
}

/** Names in English order, as `localeCompare(…, 'en')` puts them, many times faster in a sort. */
const english = new Intl.Collator('en').compare

/** An exact name first, then recent, then often used, then the closer fit, then by name. */
function order(a: Ranked, b: Ranked): number {
  return (
    Number(a.fit >= 1) - Number(b.fit >= 1) ||
    Number(b.hit.recent) - Number(a.hit.recent) ||
    b.hit.uses - a.hit.uses ||
    a.fit - b.fit ||
    english(a.hit.name, b.hit.name) ||
    (a.hit.key < b.hit.key ? -1 : 1)
  )
}

/** Each dimension's values and each family's variants, by the parent's key, in one pass. */
function childrenOf(terms: readonly Term[]) {
  const children = new Map<string, Term[]>()
  for (const term of terms)
    if ((term.kind === 'dimension_value' || term.kind === 'metric') && term.parentKey) {
      const list = children.get(term.parentKey)
      if (list) list.push(term)
      else children.set(term.parentKey, [term])
    }
  return children
}

/** The page of terms for the words, as `ScopeSearch` describes. */
export function searchScope(
  terms: readonly Term[],
  usage: ScopeUsage,
  input: ScopeSearchInput,
): ScopeSearch {
  const limit = Math.min(Math.max(input.limit ?? SCOPE_PAGE, 1), 50)
  const tokens = words(input.query)
  const phrase = normalizeName(input.query)
  const names = new Map(terms.map((term) => [term.key, term]))
  const valuesOf = childrenOf(terms)
  const ranked = (list: readonly Term[], query = tokens, whole = phrase) =>
    list
      .map((term) =>
        rank(term, names, usage, query, whole, isFamily(term) ? valuesOf.get(term.key) : []),
      )
      .filter((entry): entry is Ranked => entry !== null)
      .sort(order)
  // A family is offered for its variants, which are never offered apart (FR-142).
  const inFamily = (term: Term) =>
    term.kind === 'metric' && !!term.parentKey && isFamily(names.get(term.parentKey) ?? term)
  const metricTerms = terms.filter(
    (term) => (term.kind === 'metric' && !inFamily(term)) || isFamily(term),
  )

  if (input.dimension !== undefined) {
    const dimension = names.get(input.dimension)
    if (!dimension || dimension.kind !== 'dimension')
      return { recent: [], metrics: [], groups: [], nextCursor: null }
    const values = ranked(valuesOf.get(dimension.key) ?? [])
    const start = Math.max(0, Number.parseInt(input.cursor ?? '0', 10) || 0)
    const page = values.slice(start, start + limit)
    return {
      recent: [],
      metrics: [],
      groups: [
        {
          dimension: rank(dimension, names, usage, [], '')!.hit,
          named: tokens.length === 0,
          count: values.length,
          values: page.map((entry) => entry.hit),
        },
      ],
      nextCursor: start + limit < values.length ? String(start + limit) : null,
    }
  }

  if (!tokens.length) {
    const recent = usage.recent
      .flatMap((key) => {
        const term = names.get(key)
        const entry = term
          ? rank(term, names, usage, [], '', isFamily(term) ? valuesOf.get(term.key) : [])
          : null
        return entry ? [entry.hit] : []
      })
      .slice(0, MAX_RECENT)
    // What the picker can offer when it opens: the busiest metrics, and each dimension with how
    // many values it has, never the values themselves.
    const metrics = ranked(metricTerms)
      .slice(0, MAX_OPENING_METRICS)
      .map((entry) => entry.hit)
    const groups = ranked(terms.filter((term) => term.kind === 'dimension')).map((entry) => ({
      dimension: entry.hit,
      named: true,
      count: valuesOf.get(entry.hit.key)?.length ?? 0,
      values: [],
    }))
    return { recent, metrics, groups, nextCursor: null }
  }
  const metrics = ranked(metricTerms).slice(0, MAX_METRICS)
  const dimensions = terms.filter((term) => term.kind === 'dimension')
  const groups = dimensions
    .map((dimension) => {
      const named = rank(dimension, names, usage, tokens, phrase)
      // Words that name the dimension show it with its first values; otherwise its matching values.
      const values = named
        ? ranked(valuesOf.get(dimension.key) ?? [], [], '')
        : ranked(valuesOf.get(dimension.key) ?? [])
      if (!named && !values.length) return null
      return {
        named: named !== null,
        best: named ?? values[0]!,
        group: {
          dimension: named?.hit ?? rank(dimension, names, usage, [], '')!.hit,
          named: named !== null,
          count: values.length,
          values: values.map((entry) => entry.hit),
        },
      }
    })
    .filter((entry): entry is NonNullable<typeof entry> => entry !== null)
    .sort((a, b) => Number(b.named) - Number(a.named) || order(a.best, b.best))
    .slice(0, MAX_GROUPS)
  // About one page in all: the metrics, then a row per dimension and a few of its values.
  const room = Math.max(groups.length, limit - metrics.length - groups.length)
  const perGroup = Math.min(MAX_GROUP_VALUES, Math.max(1, Math.floor(room / (groups.length || 1))))
  return {
    recent: [],
    metrics: metrics.map((entry) => entry.hit),
    groups: groups.map(({ group }) => ({ ...group, values: group.values.slice(0, perGroup) })),
    nextCursor: null,
  }
}

/** A dimension's values asked for a page at a time: by words, or the named ones, or the rest. */
export type ValueListInput = {
  /** The dimension, by key: `dim:campaign`. */
  dimension: string
  query: string
  /**
   * With no words: `named`, the values context names, most named first; `rest`, the values no
   * context item names, A to Z. Words search every value, whichever list is asked for.
   */
  list: 'named' | 'rest'
  cursor?: string
  limit?: number
}

/** One value on the page: its term, the hit it makes, and the code the words found it by. */
export type ListedValue = { term: Term; hit: ScopeHit; code: string | null }

export type ValueList = {
  values: ListedValue[]
  /** How many values the words find, or the list holds: the pages' total. */
  count: number
  /** Every value of the dimension. */
  total: number
  nextCursor: string | null
  /** Words that find nothing: the words a near miss probably meant, and how many values they find. */
  didYouMean: { query: string; count: number } | null
}

/** Edits between two words (Levenshtein), for a near miss. */
function distance(a: string, b: string): number {
  let row = Array.from({ length: b.length + 1 }, (_, j) => j)
  for (let i = 1; i <= a.length; i++) {
    const next = [i]
    for (let j = 1; j <= b.length; j++)
      next[j] = Math.min(
        row[j]! + 1,
        next[j - 1]! + 1,
        row[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1),
      )
    row = next
  }
  return row[b.length]!
}

/**
 * The words a search that finds nothing probably meant: each word that starts no word of the
 * values is swapped for the nearest one that does, two letters off at most ("norwy" is Norway),
 * written as the names write it. Null when no word is near, or the new words find nothing either.
 */
function nearMiss(
  values: readonly Term[],
  tokens: readonly string[],
  found: (tokens: readonly string[]) => number,
): { query: string; count: number } | null {
  // Every word of the names, as typed and as the names write it.
  const written = new Map<string, string>()
  for (const term of values) {
    const raw = term.name.split(/[^\p{L}\p{N}]+/u).filter(Boolean)
    words(term.name).forEach((word, i) => {
      if (!written.has(word)) written.set(word, raw[i] ?? word)
    })
  }
  const known = [...written.keys()]
  let changed = false
  const fixed = tokens.map((token) => {
    if (token.length < 3 || known.some((word) => word.startsWith(token))) return token
    let best: { word: string; d: number } | null = null
    for (const word of known) {
      const d = distance(
        token,
        word.slice(0, Math.max(token.length, Math.min(word.length, token.length + 1))),
      )
      if (d <= 2 && (!best || d < best.d)) best = { word, d }
    }
    if (!best) return token
    changed = true
    return best.word
  })
  if (!changed) return null
  const count = found(fixed)
  return count ? { query: fixed.map((word) => written.get(word) ?? word).join(' '), count } : null
}

/** Values shown at once on a dimension's page, and the most one page may hold. */
export const VALUE_PAGE = 50

/**
 * A page of a dimension's values, as `ValueListInput` asks for it; null for a dimension the
 * vocabulary does not have. Words rank as the picker ranks them, so both find the same values.
 */
export function listValues(
  terms: readonly Term[],
  usage: ScopeUsage,
  input: ValueListInput,
): ValueList | null {
  const dimension = terms.find((term) => term.key === input.dimension)
  if (!dimension || dimension.kind !== 'dimension') return null
  const names = new Map([[dimension.key, dimension]])
  const all = terms.filter(
    (term) => term.kind === 'dimension_value' && term.parentKey === dimension.key,
  )
  const tokens = words(input.query)
  const phrase = normalizeName(input.query)
  const uses = (term: Term) => usage.uses[term.key] ?? 0
  const byName = (a: Term, b: Term) => english(a.name, b.name) || (a.key < b.key ? -1 : 1)
  // With no words a list is only sorted, and only the page shown is ranked: 100,000 values sort
  // in a moment, but ranking each would not.
  const listed = tokens.length
    ? null
    : input.list === 'named'
      ? all.filter((term) => uses(term) > 0).sort((a, b) => uses(b) - uses(a) || byName(a, b))
      : all.filter((term) => uses(term) === 0).sort(byName)
  const ranked = listed
    ? null
    : all
        .map((term) => ({ term, entry: rank(term, names, usage, tokens, phrase) }))
        .filter((x): x is { term: Term; entry: Ranked } => x.entry !== null)
        .sort((a, b) => order(a.entry, b.entry))
  const count = (listed ?? ranked)!.length
  const limit = Math.min(Math.max(input.limit ?? VALUE_PAGE, 1), VALUE_PAGE)
  const start = Math.max(0, Number.parseInt(input.cursor ?? '0', 10) || 0)
  const page = listed
    ? listed
        .slice(start, start + limit)
        .map((term) => ({ term, entry: rank(term, names, usage, [], '')! }))
    : ranked!.slice(start, start + limit)
  return {
    values: page.map(({ term, entry }) => ({ term, hit: entry.hit, code: entry.code })),
    count,
    total: all.length,
    nextCursor: start + limit < count ? String(start + limit) : null,
    didYouMean:
      tokens.length && !count
        ? nearMiss(
            all,
            tokens,
            (fixed) =>
              all.filter((term) => rank(term, names, usage, fixed, fixed.join(' '))).length,
          )
        : null,
  }
}
