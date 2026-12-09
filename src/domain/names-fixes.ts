import type { ScopeIssue } from './scope.ts'
import { resolveTerm, type NearTerm, type Term } from './vocabulary.ts'

/** A candidate for a name Footnote does not know: what it is, where it lives and why it is close. */
export type NameCandidate = { name: string; key: string; kind: string; why: string }
/**
 * One name an agent sent that Footnote does not know, with the names that are close to it. `found`
 * is `near` when some are, `elsewhere` when it is exactly another kind of name (a value of another
 * dimension, a dimension sent as a metric), and `none` when nothing is close: then `candidates` has
 * the first of the names that field takes, and `more` how many others there are.
 */
export type NameEntry = {
  field: string
  input: string
  found: 'near' | 'none' | 'elsewhere'
  candidates: NameCandidate[]
  more?: number
}
/** The arguments of a call that change, written with keys, so they cannot be read two ways. */
export type Retry = {
  metrics?: string[]
  dimension_filters?: { dimension: string; values: string[] }[]
}
type Args = {
  metrics?: readonly string[] | undefined
  dimension_filters?: readonly { dimension: string; values: readonly string[] }[] | undefined
}

const SHOWN = 8

/** The names this field takes, when nothing is close: metrics before groups, then A to Z. */
const takenBy = (field: string, terms: readonly Term[]) =>
  field === 'metrics'
    ? terms.filter((t) => t.kind === 'metric')
    : field === 'filters'
      ? terms.filter((t) => t.kind === 'dimension')
      : terms.filter((t) => t.kind === 'dimension_value' && t.parentKey === field)

const kindOf = (term: Term, terms: readonly Term[]) =>
  term.kind === 'metric_group'
    ? 'metric group'
    : term.kind === 'dimension_value'
      ? `value of ${terms.find((t) => t.key === term.parentKey)?.name ?? 'a dimension'}`
      : term.kind.replace('_', ' ')

const whyWords = (hit: NearTerm) =>
  hit.why === 'form'
    ? 'the same name written another way'
    : hit.why === 'spelling'
      ? hit.edits === 1
        ? 'one letter off'
        : `${hit.edits} letters off`
      : hit.why === 'word'
        ? 'holds a word of it'
        : 'reads much like it'

/** The issues that are a name Footnote does not know: a metric, a dimension or a value. */
const unknownNames = (issues: readonly ScopeIssue[]) =>
  issues.filter(
    (issue) =>
      issue.message !== undefined && !issue.meanings && !['dates', 'scope'].includes(issue.field),
  )

/**
 * What each name Footnote did not know could have been, for the agent to pick from. `terms` are the
 * names the asker may see: a name that is hidden reads as one that is not known.
 */
export function namesOf(terms: readonly Term[], issues: readonly ScopeIssue[]): NameEntry[] {
  return unknownNames(issues).map((issue) => {
    const named = (key: string, why: string): NameCandidate | null => {
      const term = terms.find((t) => t.key === key)
      return term ? { name: term.name, key, kind: kindOf(term, terms), why } : null
    }
    if (issue.elsewhere) {
      const there = named(issue.elsewhere.key, issue.elsewhere.words)
      if (there)
        return {
          field: issue.field,
          input: issue.input,
          found: 'elsewhere' as const,
          candidates: [there],
        }
    }
    const near = (issue.near ?? [])
      .slice(0, 3)
      .flatMap((hit) => named(hit.key, whyWords(hit)) ?? [])
    if (near.length)
      return { field: issue.field, input: issue.input, found: 'near' as const, candidates: near }
    const all = takenBy(issue.field, terms)
      .map((t) => t.key)
      .sort()
    const shown = all.slice(0, SHOWN)
    return {
      field: issue.field,
      input: issue.input,
      found: 'none' as const,
      candidates: shown.flatMap((key) => named(key, 'a name that is here') ?? []),
      ...(all.length > shown.length ? { more: all.length - shown.length } : {}),
    }
  })
}

/**
 * The call again with every unknown name written as the one name it is a spelling of, or null when
 * any of them is not. A name is a spelling of one name when exactly one name is within the spelling
 * budget of it and the nearest, with no other as near: a tie, a word only held, or a reading
 * that is much like it is the person's to settle, never a retry. Anything else wrong with the call
 * (dates, a word with two meanings) gives none either: the fix is not only the names. `terms` are
 * the names the asker may see: a retry never holds one that is hidden.
 */
export function retryOf(
  terms: readonly Term[],
  issues: readonly ScopeIssue[],
  args: Args,
): Retry | null {
  const unknown = unknownNames(issues)
  // 'The question names nothing' follows from a name that was not read: putting it right clears it.
  const others = issues.filter(
    (issue) =>
      !unknown.includes(issue) && !(issue.field === 'scope' && issue.message === undefined),
  )
  if (!unknown.length || others.length) return null
  const best = new Map<ScopeIssue, string>()
  for (const issue of unknown) {
    const [first, second] = issue.near ?? []
    if (!first || (first.why !== 'spelling' && first.why !== 'form')) return null
    if (!terms.some((t) => t.key === first.key)) return null
    if (second && second.why === first.why && second.edits === first.edits) return null
    best.set(issue, first.key)
  }
  const retry: Retry = {}
  const fixed = new Set<ScopeIssue>()
  const metrics = unknown.filter((issue) => issue.field === 'metrics')
  if (metrics.length) {
    if (!args.metrics) return null
    retry.metrics = args.metrics.map((word) => {
      const issue = metrics.find((m) => m.input === word)
      if (issue) fixed.add(issue)
      return issue ? best.get(issue)! : word
    })
  }
  const filtered = unknown.filter((issue) => issue.field !== 'metrics')
  if (filtered.length) {
    if (!args.dimension_filters) return null
    retry.dimension_filters = args.dimension_filters.map((filter) => {
      const dimension = filtered.find(
        (issue) => issue.field === 'filters' && issue.input === filter.dimension,
      )
      const key =
        dimension !== undefined
          ? best.get(dimension)!
          : (() => {
              const found = resolveTerm(filter.dimension, terms, ['dimension'])
              return found.status === 'resolved' ? found.key : null
            })()
      if (dimension) fixed.add(dimension)
      if (key === null) return { dimension: filter.dimension, values: [...filter.values] }
      return {
        dimension: key,
        values: filter.values.map((word) => {
          const issue = filtered.find((i) => i.field === key && i.input === word)
          if (issue) fixed.add(issue)
          return issue ? best.get(issue)! : word
        }),
      }
    })
  }
  // Every unknown name must be one the call sent: a word read from the question's text is not.
  return fixed.size === unknown.length ? retry : null
}

/** The retry as the next step names it: `metrics ["metric:net_revenue"]`. */
export const retryWords = (retry: Retry) =>
  Object.entries(retry)
    .map(([argument, value]) => `${argument} ${JSON.stringify(value)}`)
    .join(' and ')
