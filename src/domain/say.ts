import { stateOfStatus, stateWords } from './answer-state.ts'
import { periodWords } from './dates.ts'
import { metricsOf } from './resolver.ts'
import { SAID_MEANINGS } from './ask-chat.ts'
import type { ResolvedScope, ScopeIssue, UnkeptValues } from './scope.ts'
import { concepts as peopleConcepts } from './words.ts'
import type { WordMeaning } from './vocabulary.ts'

/*
  What a read result means, in two parts (FR-344). `say` is for the person: one or two plain
  sentences an AI agent may repeat as they stand, in the voice of docs/design/copy.md and with the
  names of src/domain/words.ts, so an app that passes them on speaks as a colleague would. `next`
  is for the AI agent: the step to take with this result, in the tool and field names it calls.

  Both come first in every result, so an app that drops the server instructions (FR-343) still
  gets what keeps an answer honest: an empty, unreadable, cut or held-back result never reads as
  an absence. They are the system's own text (FR-322), so they never hold a contributor's words
  (FR-329): a fact is named by its kind, never by its title. They never name the product either:
  the AI agent says where it looked, and the product's name may change. Nothing here calls a
  language model, and the mock's replies use the same sentences as the service's.
*/

/** A result's two sentences: what the person hears, and what the AI agent does next. */
export type Said = { say: string; next?: string }

/**
 * The words a reply speaks in: what one written thing is called, and the tools it points to. The
 * tools of the agent contract point at each other and start with the answer line
 * (`contextVoice`), and call a written thing by the glossary's name (src/domain/words.ts), so they
 * follow when it changes. What a person reads (`peopleVoice`) speaks the same words, with the
 * answer line drawn apart.
 */
export type Voice = {
  /** One written thing, and several. */
  item: readonly [string, string]
  get: string
  find: string
  read: string
  /** How an agent tells the owners that nothing is written down. */
  report: string
  /** How an agent gets what a size cut left out. */
  cuts: string
  /** The field that says which part a partial item covers, and the one that names a disagreement. */
  appliesField: string
  disagreesField: string
  /** The reply's first words: its answer line, or nothing. */
  stateFirst: boolean
}
export const contextVoice: Voice = {
  item: [peopleConcepts.contextItem.name, `${peopleConcepts.contextItem.name}s`],
  get: 'get_context',
  find: 'find_context',
  read: 'read_context',
  report: 'if the person agrees, call report with kind missing',
  cuts: 'Call again with cursor set to next_cursor for the rest, or with a higher max_items (at most 50).',
  appliesField: 'applies',
  disagreesField: 'disagrees_with',
  stateFirst: true,
}
/** What a person reads, in Ask or a review: the product's own word, with the answer line drawn apart. */
export const peopleVoice: Voice = {
  ...contextVoice,
  item: [peopleConcepts.contextItem.name, `${peopleConcepts.contextItem.name}s`],
  stateFirst: false,
}

/** The absence rule every result that finds nothing gives the AI agent (FR-318). */
export const notProof = 'That does not prove there is no caveat'
/**
 * A Not found's step for a person who may know what happened, given only to a caller who may
 * suggest: their words go to the owner as a suggestion, asked once for a topic and sent only on
 * their yes, so no agent gets them before the owner publishes.
 */
export const knowsNext =
  'If the person may know what happened, ask them once for this topic, and if they do, offer to send their words to the owner as a suggestion with write_draft, calling send_draft only after they say yes.'
/** How far a result went: only what the question asked was looked up. */
const onlyThat = 'Nothing else was looked up.'
/** What a result that read nothing tells the person (`need_more_detail`, `check_failed`). */
export const notLookedUp = 'Nothing was looked up yet.'

/**
 * The questions a refusal ends with, to press: ones Ask answers from the records on any workspace.
 * Every sentence that says Ask will not answer is followed by these.
 */
export const refusalOffers: readonly string[] = ['What changed this week?', 'List the conflicts']

/**
 * What Ask's loop says it can answer instead, after it declines a question about one person's work:
 * the questions about people it does answer.
 */
export const personInstead =
  'It can tell you who owns a domain or a metric, who last checked a context item and when, and what changed this week.'

/** What Ask's loop says when it declines a question about one person's work (FR-719.6). */
export const personSaid = "Ask does not answer questions about one person's work."

type Names = { terms: readonly { key: string; name: string }[] }
type Groups = {
  terms: readonly { key: string; name: string; definitionRefs?: readonly string[] }[]
  groupsOfMetric: Readonly<Record<string, readonly string[]>>
}

/**
 * A family of metrics (FR-142): a metric group that names its variants' definitions. It is one
 * thing to answer about, never its variants one by one.
 */
export const isFamily = (bundle: Pick<Groups, 'terms'>, key: string) =>
  key.startsWith('group:') &&
  !!bundle.terms.find((term) => term.key === key)?.definitionRefs?.length

const count = (n: number, one: string, many: string) =>
  `${n.toLocaleString('en')} ${n === 1 ? one : many}`
const list = (names: readonly string[], and = 'and') =>
  names.length < 2 ? (names[0] ?? '') : `${names.slice(0, -1).join(', ')} ${and} ${names.at(-1)}`
const nameOf = (bundle: Names, key: string) =>
  bundle.terms.find((term) => term.key === key)?.name ?? key.slice(key.lastIndexOf('/') + 1)
/** "Market" as it reads mid-sentence, "market"; a name with more capitals stays as it is. */
const midSentence = (name: string) =>
  /^[A-Z][a-z]*( [a-z]+)*$/.test(name) ? `${name[0]!.toLowerCase()}${name.slice(1)}` : name
/** A sentence that starts with a number or a lowercase word, as it starts a sentence. */
const sentence = (text: string) => `${text[0]!.toUpperCase()}${text.slice(1)}`

/**
 * What the dates the question's words name are, from how Footnote read them ("1 Jan to 7 Oct 2026
 * (this year so far; UTC)"): "this year so far". The time zone stays in `dates_read`.
 */
function readNote(readsAs: string | null | undefined): string | null {
  const inside = readsAs ? /\(([^()]*)\)$/.exec(readsAs)?.[1] : undefined
  const what = (inside ?? '').split('; ').filter((part) => part && part !== 'UTC')
  return what.length ? what.join(', ') : null
}

/**
 * A resolved scope as a phrase people say: "Orders in the United Kingdom from 1 to 7 October 2026",
 * "Net revenue by market in September 2026", "Market in September 2026". The metrics, then each
 * dimension's values ("in" the first, "for" the next) or "by" the dimension for every value (the
 * dimension's name when nothing comes before it), then the dates, with what the
 * question's words named ("this year so far"). A reply that says the day it assumed leaves the
 * dates out.
 */
export function scopeWords(
  bundle: Names,
  scope: ResolvedScope,
  dates: { show: boolean; readsAs?: string | null; upTo?: boolean } = { show: true },
): string {
  const parts = scope.metrics.length ? [list(scope.metrics.map((key) => nameOf(bundle, key)))] : []
  for (const [dimension, values] of Object.entries(scope.filters)) {
    // A dimension with no values is "by market" after what it splits, and its own name alone:
    // "Nothing is written down for Market", never "for by market".
    const names = values.length
      ? list(values.map((key) => nameOf(bundle, key)))
      : parts.length
        ? `by ${midSentence(nameOf(bundle, dimension))}`
        : nameOf(bundle, dimension)
    parts.push(
      values.length && parts.length ? `${parts.length > 1 ? 'for' : 'in'} ${names}` : names,
    )
  }
  if (dates.show) {
    const note = readNote(dates.readsAs)
    parts.push(
      `${periodWords(scope.window, { upTo: dates.upTo ?? false })}${note ? ` (${note})` : ''}`,
    )
  }
  return parts.join(' ')
}

/**
 * What an item applies to, in words people say: "Orders and Returns in Norway", "Orders by
 * market", "Norway". An item that names nothing applies to its whole domain.
 */
export function appliesWords(
  bundle: Names,
  scope: {
    metrics: readonly string[]
    dimensions?: readonly string[]
    dimensionValues: readonly { dimension: string; value: string }[]
  },
): string {
  const filters: Record<string, string[]> = Object.create(null) as Record<string, string[]>
  for (const dimension of scope.dimensions ?? []) filters[dimension] ??= []
  for (const { dimension, value } of scope.dimensionValues) (filters[dimension] ??= []).push(value)
  const words = scopeWords(
    bundle,
    { metrics: [...scope.metrics], filters, window: { start: '1970-01-01', end: null } },
    { show: false },
  )
  return `${words ? sentence(words) : 'Everything in its domain'}.`
}

/**
 * A topic of what agents asked, as people read it, whatever its dimensions: "Orders in Norway",
 * "Units sold" over every value, "Orders by channel", "Returns in Tents"; with no metric, "Norway,
 * no metric named". The values are grouped by their dimension, as a question's filters are.
 */
export function topicWords(
  topic: { metrics: readonly string[]; values: readonly string[]; dimensions: readonly string[] },
  name: (key: string) => string,
): string {
  const { metrics, values, dimensions } = topic
  const filters: Record<string, string[]> = Object.create(null) as Record<string, string[]>
  for (const dimension of dimensions) filters[dimension] ??= []
  for (const value of values) (filters[`dim:${value.slice(4).split('/')[0]}`] ??= []).push(value)
  const terms = [...metrics, ...values, ...dimensions].map((key) => ({ key, name: name(key) }))
  const window = { start: '1970-01-01', end: null }
  const sorted = Object.entries(filters).sort(([a], [b]) => (a < b ? -1 : 1))
  if (!metrics.length) {
    const each = sorted.map(([dimension, vals]) =>
      scopeWords(
        { terms },
        { metrics: [], filters: { [dimension]: vals }, window },
        { show: false },
      ),
    )
    return `${each.join(', ') || 'Everything'}, no metric named`
  }
  return scopeWords(
    { terms },
    { metrics: [...metrics], filters: Object.fromEntries(sorted), window },
    { show: false },
  )
}

/** When an item applies, as a sentence start: "From 4 August 2026 on", "In August 2026". */
export const whenWords = (validity: Parameters<typeof periodWords>[0]) =>
  sentence(periodWords(validity))

/**
 * The metrics a scope asks about, with each metric group opened into its metrics (by name, as the
 * definition source groups them): the keys in the order asked, a group's metrics by name. A family
 * stays itself: its variants are one metric to answer about (FR-142).
 */
export function askedMetrics(bundle: Groups, scope: ResolvedScope): string[] {
  const byName = (a: string, b: string) => {
    const [x, y] = [nameOf(bundle, a), nameOf(bundle, b)]
    return x < y ? -1 : x > y ? 1 : 0
  }
  return [
    ...new Set(
      scope.metrics.flatMap((key) =>
        isFamily(bundle, key) ? [key] : metricsOf(bundle, key).sort(byName),
      ),
    ),
  ]
}

/** A metric group a question asks about: its name and the names of the metrics it holds. */
export type AskedGroup = { name: string; metrics: readonly string[] }

/** The metric groups a scope asks about, each with the names of its metrics. */
export function askedGroups(bundle: Groups, scope: ResolvedScope): AskedGroup[] {
  return scope.metrics
    .filter((key) => key.startsWith('group:') && !isFamily(bundle, key))
    .map((key) => ({
      name: nameOf(bundle, key),
      metrics: askedMetrics(bundle, { ...scope, metrics: [key] }).map((m) => nameOf(bundle, m)),
    }))
    .filter((group) => group.metrics.length > 0)
}

/**
 * What a metric group holds, "Revenue is a group of 3 metrics: Gross sales, Net revenue and
 * Units sold.", so nobody reads the group as one figure.
 */
const groupWords = (groups: readonly AskedGroup[]) =>
  groups.length
    ? groups
        .map(
          (g) =>
            `${g.name} is a group of ${count(g.metrics.length, 'metric', 'metrics')}: ${list(g.metrics)}.`,
        )
        .join(' ')
    : null

/** At most five of a list of names, and how many more there are. */
const some = (names: readonly string[]) =>
  names.length > 5 ? `${names.slice(0, 5).join(', ')} and ${names.length - 5} more` : list(names)

/**
 * What could not be read, for the AI agent: each issue's own message with the closest names and
 * their keys, and the choices when no name is close enough.
 */
export function issueWords(bundle: Names, issues: readonly ScopeIssue[]) {
  const words = issues.slice(0, 3).map((issue) => {
    if (issue.message)
      return issue.options.length && !issue.message.includes('Did you mean')
        ? `${issue.message} Choices: ${some(issue.options.map((key) => nameOf(bundle, key)))}.`
        : issue.message
    if (issue.field === 'dates')
      return 'The window given is not a period that can be read: pass window with from and to.'
    if (issue.field === 'scope') {
      const examples = issue.options.slice(0, 3).map((key) => nameOf(bundle, key))
      return `The question names no metric or other name in the vocabulary${examples.length ? `: name one, such as ${list(examples, 'or')}` : ''}.`
    }
    return `'${issue.input}' could not be read.`
  })
  if (issues.length > 3)
    words.push(`${issues.length - 3} more parts could not be read either, as options says.`)
  return words.join(' ')
}

/** What could not be read, for the person: at most two things, in the names people use. */
function issueSay(bundle: Names, issues: readonly ScopeIssue[], question?: string) {
  const words = issues.slice(0, 2).map((issue) => {
    const names = (and: string) =>
      list(
        issue.options.slice(0, 3).map((key) => nameOf(bundle, key)),
        and,
      )
    // Dates the words give that cannot be read are named by those words.
    if (issue.field === 'dates')
      return issue.input && issue.input !== question
        ? `"${issue.input}" can't be read as dates.`
        : 'The question needs dates, such as September 2026 or last week.'
    // A name nobody knows, with the closest ones when some are close.
    if (issue.message)
      return `"${issue.input}" doesn't match a name in the library${
        issue.elsewhere ? `: it is ${issue.elsewhere.words}` : ''
      }.${
        issue.message.includes('Did you mean')
          ? ` Did you mean ${names('or')}?`
          : issue.options.length && issue.options.length <= 3
            ? ` Try ${names('or')}.`
            : ''
      }`
    if (issue.field === 'scope')
      return `The question needs a metric${issue.options.length ? `, such as ${names('or')}` : ''}.`
    return `"${issue.input}" can't be read.`
  })
  const more = issues.length - words.length
  return [
    ...words,
    ...(more > 0 ? [`${count(more, 'other thing needs', 'other things need')} fixing too.`] : []),
  ].join(' ')
}

/** A word to ask about: how a person writes it, and what it can mean. */
type ContestedAsk = { word: string; meanings: readonly WordMeaning[] }

const meaningKinds = {
  metric: 'metric',
  group: 'metric group',
  dim: 'dimension',
  val: 'value',
  term: 'term',
} as const
const kindOfKey = (key: string) =>
  meaningKinds[key.slice(0, key.indexOf(':')) as keyof typeof meaningKinds]

/** The dimension a value meaning is of, by its name: "Brand" for `val:brand/alder`. */
const dimensionOf = (bundle: Names | undefined, key: string) =>
  key.startsWith('val:') && bundle ? nameOf(bundle, `dim:${key.slice(4).split('/')[0]}`) : null

/** A meaning in the sentence: a term says so, and two with one name say what each is. */
function meaningWords(meaning: WordMeaning, all: readonly WordMeaning[], bundle?: Names) {
  const twice = all.filter((m) => m.name === meaning.name).length > 1
  const dimension = twice ? dimensionOf(bundle, meaning.key) : null
  if (dimension) return `${meaning.name} (${dimension})`
  return meaning.key.startsWith('term:') || twice
    ? `the ${kindOfKey(meaning.key)} ${meaning.name}`
    : meaning.name
}
const meaningsWords = (meanings: readonly WordMeaning[], bundle?: Names) => {
  const named = meanings.slice(0, SAID_MEANINGS).map((m) => meaningWords(m, meanings, bundle))
  const more = meanings.length - named.length
  return more ? `${named.join(', ')} or ${count(more, 'more', 'more')}` : list(named, 'or')
}
const capitalWord = (word: string) => word.charAt(0).toUpperCase() + word.slice(1)

/**
 * The dimensions of a word whose meanings are all values of one name ("Alder": Aisle and Brand),
 * or null. The first `SAID_MEANINGS` are named and the rest counted, never left out unsaid.
 */
function valueOf(meanings: readonly WordMeaning[], bundle?: Names) {
  const dimensions = meanings.map((m) => dimensionOf(bundle, m.key))
  if (dimensions.some((d) => d === null) || new Set(meanings.map((m) => m.name)).size > 1)
    return null
  const named = dimensions.slice(0, SAID_MEANINGS) as string[]
  const more = dimensions.length - named.length
  return more ? `${named.join(', ')} and ${count(more, 'more', 'more')}` : list(named)
}

/**
 * The one question for a word with more than one meaning, from the fixed rules: never from a
 * model, which could just choose, and with nothing else to say. It names every meaning; a value
 * of several dimensions, by its dimensions: "Alder is a value of Aisle and Brand."
 */
export const contestedQuestion = ({ word, meanings }: ContestedAsk, bundle?: Names) => {
  const of = valueOf(meanings, bundle)
  return of
    ? `${capitalWord(word)} is a value of ${of}. Which do you mean?`
    : `${capitalWord(word)} can mean ${meaningsWords(meanings, bundle)}. Which do you mean?`
}

/** The agent's way on from a word with more than one meaning: the person chooses, never the agent. */
function contestedNext({ meanings }: ContestedAsk) {
  const keys = meanings.map((m) => m.key).filter((key) => !key.startsWith('term:'))
  const field = keys.every((key) => key.startsWith('metric:'))
    ? 'that metric in metrics'
    : 'it in metrics or dimension_filters'
  return `Ask the person which one they mean, then call again with ${field} (${list(keys, 'or')}). Never choose one yourself.`
}

/** A word of the question that named nothing, as a reply says it: the names that hold it. */
export type UnreadSaid = { word: string; closest: readonly string[]; domain?: string }

/**
 * The words that could have named a metric and named none: '"sales" names no metric here: Gross
 * sales has the word, and Sales is a domain.', '"EBITDA" is not a name here.'
 */
function unreadWordsSay(unread: readonly UnreadSaid[]) {
  return unread
    .slice(0, 3)
    .map((w) => {
      const holding =
        w.closest.length > 3
          ? `${count(w.closest.length, 'name has', 'names have')} the word, such as ${list(w.closest.slice(0, 3), 'or')}`
          : w.closest.length
            ? `${list(w.closest)} ${w.closest.length === 1 ? 'has' : 'have'} the word`
            : null
      const parts = [
        ...(holding ? [holding] : []),
        ...(w.domain ? [`${w.domain} is a domain`] : []),
      ]
      return parts.length
        ? `"${w.word}" names no metric here: ${list(parts)}.`
        : `"${w.word}" is not a name here.`
    })
    .join(' ')
}

/** The AI agent's way on from words that named nothing: the person says which, or it is missing. */
function unreadNext(unread: readonly UnreadSaid[], voice: Voice) {
  const named = unread.filter((w) => w.closest.length)
  const none = unread.filter((w) => !w.closest.length)
  return [
    ...(named.length
      ? [
          `If the person meant ${list(
            [...new Set(named.flatMap((w) => w.closest.slice(0, 3)))],
            'or',
          )}, call again with that name in the question; ask them when it is unclear, and never read it as one yourself.`,
        ]
      : []),
    ...(none.length
      ? [
          `Search ${list(
            none.map((w) => `"${w.word}"`),
            'and',
          )} with ${voice.find}; if nothing is written about it, say so plainly and, ${voice.report}.`,
        ]
      : []),
  ].join(' ')
}

/**
 * A word where a value goes that names no value here, as a reply says it: the dimensions it could
 * be a value of and the values it is close to, by name.
 */
export type UnknownValueSaid = {
  word: string
  of: readonly string[]
  closest: readonly string[]
}

/** What an unknown value's dimensions are called in a sentence: "market", or "Team or Region". */
const valueKind = (of: readonly string[]) =>
  of.length === 1 ? of[0]!.toLowerCase() : `value of ${list([...of], 'or')}`

/**
 * The value words read as every value (agent-side review, finding 2): '"Denmark" is not a market
 * here, so this is for every market.', with the closest value when one is a typo away.
 */
export function unknownValuesSay(values: readonly UnknownValueSaid[]) {
  return values
    .slice(0, 3)
    .map((v) => {
      const kind = valueKind(v.of)
      const every = v.of.length === 1 ? `every ${kind}` : 'every value'
      const near = v.closest.length ? ` The closest is ${list(v.closest.slice(0, 3), 'or')}.` : ''
      return `"${v.word}" is not a ${kind} here, so this is for ${every}.${near}`
    })
    .join(' ')
}

/** The agent's step on from value words read as every value: the person says which, never the agent. */
export function unknownValuesNext(values: readonly UnknownValueSaid[]) {
  const near = [...new Set(values.flatMap((v) => v.closest.slice(0, 3)))]
  return `Tell the person the answer is for every value, not for ${list(
    values.map((v) => `"${v.word}"`),
    'or',
  )}.${near.length ? ` If they meant ${list(near, 'or')}, call again with that name.` : ''}`
}

/**
 * How an agent puts right the names that were not known: `retry` is the arguments to send again
 * (written with keys), `names` that the reply lists the names close to each.
 */
export type NameFix = { retry: string | null; names: boolean }
const fixWords = ({ retry, names }: NameFix) =>
  retry
    ? `Call again with ${retry}, if that is what the person meant; if it may be another name, ask them, and never guess.`
    : names
      ? 'Call again with one of the names in names, if that is what the person meant; if none is, ask them, and never guess.'
      : 'Fix it from options and call again.'

/**
 * A word after "by" that names no dimension, as a reply says it: the dimensions it is a spelling of,
 * and, when none is, the dimensions there are.
 */
export type UnknownBreakdownSaid = {
  word: string
  closest: readonly string[]
  dimensions: readonly string[]
}

/** The words after "by" that name no dimension: the answer is not split by them, and says so. */
export function unknownBreakdownsSay(words: readonly UnknownBreakdownSaid[]) {
  return words
    .slice(0, 3)
    .map(
      (w) =>
        `"${w.word}" is not a dimension here, so this is not split by it.${
          w.closest.length
            ? ` The closest is ${list(w.closest.slice(0, 3), 'or')}.`
            : w.dimensions.length
              ? ` The dimensions are ${list(w.dimensions.slice(0, 6), 'and')}.`
              : ''
        }`,
    )
    .join(' ')
}

/** The agent's step on from a word after "by" that names no dimension: the person says which. */
export function unknownBreakdownsNext(words: readonly UnknownBreakdownSaid[]) {
  const near = [...new Set(words.flatMap((w) => w.closest.slice(0, 3)))]
  return `Tell the person the answer is not split by ${list(
    words.map((w) => `"${w.word}"`),
    'or',
  )}.${
    near.length
      ? ` If they meant ${list(near, 'or')}, call again with it in dimension_filters, with no values to split by it.`
      : ' If they meant a dimension, ask which, then call again with it in dimension_filters, with no values to split by it.'
  }`
}

/** A reply whose question could not be read (`need_more_detail`): what to fix, and that it read nothing. */
export function unreadSaid(
  bundle: Names,
  issues: readonly ScopeIssue[],
  question?: string,
  /** The words that could have named a metric, when the question names none. */
  unread: readonly UnreadSaid[] = [],
  /** How the names that were not known are put right: the call again, or the names to pick from. */
  fix: NameFix = { retry: null, names: false },
): Said {
  const fixFrom = fixWords(fix)
  const contested = issues.find((issue) => issue.meanings)
  if (contested) {
    const ask = { word: contested.word ?? contested.input, meanings: contested.meanings! }
    return { say: `${notLookedUp} ${contestedQuestion(ask, bundle)}`, next: contestedNext(ask) }
  }
  // A question that names nothing says its words that could have, one by one, not a metric it
  // never named: that issue alone goes, never one about a name it did give, such as a member.
  const named = unread.length
    ? issues.filter((issue) => !(issue.field === 'scope' && issue.message === undefined))
    : issues
  if (unread.length)
    return {
      say: [
        notLookedUp,
        ...(named.length ? [issueSay(bundle, named, question)] : []),
        unreadWordsSay(unread),
      ].join(' '),
      next: [
        ...(named.length ? [`${fixFrom} ${issueWords(bundle, named)}`] : []),
        unreadNext(unread, contextVoice),
      ].join(' '),
    }
  return {
    say: `${notLookedUp} ${issueSay(bundle, issues, question)}`,
    next: `${fixFrom} ${issueWords(bundle, issues)}`,
  }
}

/**
 * A reply that names a domain or an edition nobody knows, or another refusal before anything was
 * read: what the person hears, and the AI agent's message with its choices.
 */
export const refusedSaid = (person: string, message: string): Said => ({
  say: `${notLookedUp} ${person}`,
  next: `${message} Fix it from options and call again.`,
})

/** A domain nobody knows, as the person hears it, with the closest one when one is close. */
export const unknownDomainWords = (input: string, near: string | null) =>
  `There's no domain called "${input}".${near ? ` Did you mean ${near}?` : ''}`

/** A reply whose checks could not run (`check_failed`): the AI agent's next step is the reason. */
export const failedSaid = (message: string): Said => ({
  say: "Nothing could be looked up this time, so this says nothing about what's written down.",
  next: message,
})

/**
 * Why a matching fact isn't given to AI agents, by the resolver's reason (FR-314): what one fact
 * and what several do. A reason nobody knows reads as `other`.
 */
export const heldBackWords: Readonly<Record<string, readonly [string, string]>> = {
  audience: ['is for another group', 'are for another group'],
  source_visibility: ["is about metrics you can't see", "are about metrics you can't see"],
  stopped: ['is paused for now', 'are paused for now'],
  high_risk_unverified: [
    'is high risk and waits for a check',
    'are high risk and wait for a check',
  ],
  other: ["isn't shared yet", "aren't shared yet"],
}

/**
 * Facts that match but aren't given to AI agents, counted by why: "2 more facts match but aren't
 * shared with AI agents: 1 is for another group and 1 waits for a check."
 */
export function heldBackSay(reasons: readonly string[], more: boolean, voice: Voice): string {
  const n = reasons.length
  const [one, many] = voice.item
  return `${count(n, more ? `more ${one} matches` : `${one} matches`, more ? `more ${many} match` : `${many} match`)} but ${n === 1 ? "isn't" : "aren't"} shared with AI agents: ${heldBackWhy(reasons)}.`
}

/** Why facts aren't given, in a clause: "it's high risk and waits for a check". */
function heldBackWhy(reasons: readonly string[]): string {
  const counts = new Map<string, number>()
  for (const reason of reasons) {
    const known = reason in heldBackWords ? reason : 'other'
    counts.set(known, (counts.get(known) ?? 0) + 1)
  }
  const n = reasons.length
  const words = (reason: string, k: number) => heldBackWords[reason]![k === 1 ? 0 : 1]
  const why =
    counts.size === 1
      ? `${n === 1 ? 'it' : 'they'} ${words([...counts.keys()][0]!, n)}`
      : list([...counts].map(([reason, k]) => `${k} ${words(reason, k)}`))
  // "it is" reads "it's" in speech; a number before the verb stays as it is.
  return why.replace(/^it is /, "it's ").replace(/^they are /, "they're ")
}

export type ContextSay = {
  status: string
  scope: ResolvedScope | null
  issues: readonly ScopeIssue[]
  /** How the names that were not known are put right, when any were not. */
  fix?: NameFix
  question: string
  /** Facts given, after any cut. */
  delivered: number
  /** Facts given that apply to only part of the question (`match: partial`). */
  partial: number
  /** Facts given that need checking: their source changed or their check date passed. */
  unverified?: number
  /** Facts given that an owner's permission published without review, so nobody read (FR-421). */
  unreviewed?: number
  /** Facts that apply but were left out, past max_items or to fit the size limit. */
  cut: number
  /** How the AI agent gets what was left out, when the reply says it; else the voice's own. */
  cutNext?: string
  /**
   * The words that could have named a metric and named none (names-read.ts), each with the names
   * that hold it as a word and the domain it names: said, never dropped.
   */
  unread?: readonly UnreadSaid[]
  /** The words where a value goes that name no value here: the reply is for every value. */
  values?: readonly UnknownValueSaid[]
  /** Words after "by" that name no dimension. */
  breakdowns?: readonly UnknownBreakdownSaid[]
  /** The words read as a name they are not exactly, and how (names-read.ts). */
  readAs?: readonly { words: string; name: string; by: 'form' | 'initials' | 'part' }[]
  /** Why each held-back fact isn't given, in the resolver's reasons (FR-314). */
  withheld: readonly string[]
  /** The sentence of `assumed_date`, when the question gave no dates. */
  assumed: string | null
  /** How Footnote read the dates in the question's words, when it read them there. */
  readsAs?: string | null
  /** A person's question in Ask: a window from the earliest date is said "up to". */
  upTo?: boolean
  /** The metric groups asked for, with their metrics (`askedGroups`). */
  groups?: readonly AskedGroup[]
  /** Each delivered fact names the asked metrics it is about (`about`). */
  about?: boolean
  /** Values a filter named on a dimension that has none in the vocabulary (`UnkeptValues`). */
  unkept?: readonly UnkeptValues[]
  /** The caller may send a suggestion (write_draft and send_draft): a Not found asks who knows. */
  suggests?: boolean
}

/**
 * What a reply says of values a filter named on a dimension that has none in the vocabulary: the
 * question was read for every value of it, so an answer never stands on a value it did not read.
 */
export function unkeptSay(bundle: Names, unkept: readonly UnkeptValues[]): string {
  return unkept
    .map(({ dimension, values }) => {
      const name = nameOf(bundle, dimension)
      const named = list(
        values.map((value) => `'${value}'`),
        'or',
      )
      return `No values of ${name} are kept yet, so this was read for every ${midSentence(name)}, not only ${named}.`
    })
    .join(' ')
}

/**
 * get_context's two sentences (a person's in the people voice), for each status: what it read (the
 * metrics, values and dates) and that it read only that; a match keeps what was cut, held back,
 * needs checking or applies only in part; an absence is never said without the rule and the next
 * step for the AI agent. In the context voice `say` starts with the answer line (FR-349), from the
 * reply's status.
 */
export function contextSaid(bundle: Names, c: ContextSay, voice: Voice): Said {
  // Checks that could not run read nothing: never a question to fix (FR-344).
  if (c.status === 'check_failed') {
    const failed = failedSaid('The checks could not run. Try again shortly.')
    return voice.stateFirst ? { ...failed, say: `${stateWords('failed')} ${failed.say}` } : failed
  }
  if (c.status === 'need_more_detail' || !c.scope)
    return unreadSaid(bundle, c.issues, c.question, c.unread, c.fix)
  const scope = scopeWords(bundle, c.scope, {
    show: !c.assumed,
    readsAs: c.readsAs ?? null,
    upTo: c.upTo ?? false,
  })
  const [one, many] = voice.item
  const applies = (n: number, more = '') =>
    count(n, `${more}${one} applies`, `${more}${many} apply`)
  const say: string[] = []
  const next: string[] = []
  if (c.status === 'no_match' && c.withheld.length) {
    // Facts exist that AI agents don't get: never an absence, and no gap to report.
    const n = c.withheld.length
    say.push(
      `${sentence(applies(n))} to ${scope}, but ${n === 1 ? "it isn't" : "they aren't"} shared with AI agents yet: ${heldBackWhy(c.withheld)}.`,
    )
    next.push(
      `${notProof}: never say nothing is written down. Say that ${n === 1 ? `a ${one} exists` : `${many} exist`} that AI agents don't get yet, which a person can read in the library.`,
    )
  } else if (c.status === 'no_match') {
    say.push(`Nothing is written down for ${scope}.`, onlyThat)
    next.push(
      `${notProof}, and it covers only this question, never the whole topic. Check the names and dates, or call ${voice.find} with the question's words. If nothing applies there either, say nothing is written down for exactly this question, and ${voice.report}.`,
      ...(c.suggests ? [knowsNext] : []),
    )
  } else if (c.delivered === 0) {
    say.push(
      `${sentence(applies(c.cut))} to ${scope}, but ${c.cut === 1 ? "it doesn't" : "they don't"} fit in this reply.`,
    )
    next.push(`${c.cutNext ?? voice.cuts} Never say nothing is written down.`)
  } else {
    say.push(`${sentence(applies(c.delivered))} to ${scope}.`, onlyThat)
    if (c.partial === c.delivered)
      say.push(
        `${c.delivered === 1 ? 'It applies' : 'Each applies'} to only part of that question.`,
      )
    else if (c.partial)
      say.push(
        `${c.partial} of them ${c.partial === 1 ? 'applies' : 'apply'} to only part of that question.`,
      )
    if (c.unverified)
      say.push(
        c.unverified === c.delivered
          ? `${c.delivered === 1 ? 'It' : 'They'} may be out of date.`
          : `${c.unverified} of them may be out of date.`,
      )
    if (c.unreviewed) {
      say.push(
        c.unreviewed === c.delivered
          ? `Nobody checked ${c.delivered === 1 ? 'it' : 'them'}: ${c.delivered === 1 ? 'it was' : 'they were'} published without review.`
          : `Nobody checked ${c.unreviewed} of them: ${c.unreviewed === 1 ? 'it was' : 'they were'} published without review.`,
      )
      next.push(
        `Say that nobody checked a ${one} published without review, and whose permission published it.`,
      )
    }
    // A value named with no metric reads every metric's items for it (finding 1): say so.
    if (!c.scope.metrics.length && Object.values(c.scope.filters).some((v) => v.length)) {
      say.push(
        `No metric was named, so ${c.delivered === 1 ? 'it may be about any metric' : 'they may be about different metrics'}: ${voice.appliesField} says which.`,
      )
      next.push(`Answer for each metric apart, from ${voice.appliesField}.`)
    }
    if (c.status === 'conflict') say.push('Some of them disagree.')
    if (c.cut) say.push(`${applies(c.cut, 'more ')} but didn't fit in this reply.`)
    if (c.withheld.length) say.push(heldBackSay(c.withheld, true, voice))
    if (c.partial) next.push(`${voice.appliesField} says which part each partial ${one} covers.`)
    if (c.status === 'conflict')
      next.push(`Give both sides of ${voice.disagreesField} and say they disagree.`)
    if (c.cut) next.push(c.cutNext ?? voice.cuts)
    if (c.about)
      next.push(`Each ${one} names the metrics it is about (about): answer for each metric apart.`)
  }
  // A word read as the one metric whose name holds it is said: it may mean something else.
  for (const read of c.readAs?.filter((r) => r.by === 'part') ?? [])
    say.push(`"${read.words}" was read as ${read.name}, the one metric whose name holds the word.`)
  // A word that could have named a metric is said, so no answer stands on the rest alone.
  if (c.unread?.length) {
    say.push(unreadWordsSay(c.unread))
    next.push(unreadNext(c.unread, voice))
  }
  // A value word that names no value here is said: the answer is for every value (finding 2).
  if (c.values?.length) {
    say.push(unknownValuesSay(c.values))
    next.push(unknownValuesNext(c.values))
  }
  // A word after "by" that names no dimension is said: the answer is not split by it.
  if (c.breakdowns?.length) {
    say.push(unknownBreakdownsSay(c.breakdowns))
    next.push(unknownBreakdownsNext(c.breakdowns))
  }
  // What a group asked for holds, right after what was read for it and how far that went.
  const grouped = groupWords(c.groups ?? [])
  if (grouped) say.splice(say[1] === onlyThat ? 2 : 1, 0, grouped)
  if (c.unkept?.length) {
    say.push(unkeptSay(bundle, c.unkept))
    next.push(
      `Tell the person it was read for every ${list(
        c.unkept.map(({ dimension }) => midSentence(nameOf(bundle, dimension))),
      )}, not only the ones asked about.`,
    )
  }
  if (c.assumed) say.push(c.assumed)
  // The answer line comes first (FR-349): the label and, but for Checked, its sentence.
  const state = voice.stateFirst ? stateOfStatus(c.status) : null
  if (state) say.unshift(stateWords(state))
  return { say: say.join(' '), ...(next.length ? { next: next.join(' ') } : {}) }
}

/** find_context's two sentences: found by words, by what the words name, or nothing, and why. */
export function findSaid(
  bundle: Names,
  c: {
    status: string
    foundBy: 'words' | 'scope'
    total: number
    shown: number
    scope: ResolvedScope | null
    assumed: string | null
    readsAs?: string | null
    withheld: number
    definitions: readonly string[]
    area: string | null
    /** Where the page starts: 0 on the first page. */
    offset?: number
  },
): Said {
  // The words are the caller's own: the sentence never repeats them, nor what they may probe.
  const voice = contextVoice
  const [one, many] = voice.item
  const where = c.area ? ` in ${c.area}` : ''
  const scope = c.scope
    ? scopeWords(bundle, c.scope, { show: !c.assumed, readsAs: c.readsAs ?? null })
    : null
  const offset = c.offset ?? 0
  const paged = offset > 0 || c.shown < c.total
  const shown = !paged
    ? ''
    : offset
      ? ` ${(offset + 1).toLocaleString('en')} to ${(offset + c.shown).toLocaleString('en')} are shown.`
      : ` ${c.shown} are shown.`
  const more = offset + c.shown < c.total ? ' Pass next_cursor as cursor for the next page.' : ''
  const defined = c.definitions.length
    ? `The definition of ${list(c.definitions)} is here too, in its source's own words.`
    : null
  const say: string[] = []
  let next: string
  if (c.status === 'matched' && c.foundBy === 'words') {
    say.push(
      `${sentence(count(c.total, one, many))}${where} ${c.total === 1 ? 'matches' : 'match'} these words.${shown}`,
      ...(defined ? [defined] : []),
    )
    next = `These match words, not dates: for what applies to a metric, dimension values and dates, call ${voice.get}.${more}`
  } else if (c.status === 'matched') {
    say.push(
      `${sentence(count(c.total, `${one} applies`, `${many} apply`))}${where} to ${scope}.${shown}`,
      onlyThat,
      ...(defined ? [defined] : []),
    )
    next = `No ${one}'s words matched, so these are the ${many} that apply to what the words name. Call ${voice.get} for other metrics, dimension values or dates.${more}`
  } else {
    say.push(
      `Nothing is written${where} that matches these words${scope ? `, or applies to ${scope}` : ''}.`,
      ...(c.withheld
        ? [
            `${count(c.withheld, `${one} matches`, `${many} match`)} but ${c.withheld === 1 ? "isn't" : "aren't"} shared with AI agents yet.`,
          ]
        : []),
      ...(defined ? [defined] : []),
    )
    next = `${notProof}: a search may only have missed the words, and why says what to try. Call ${voice.get} with the metrics, dimension values and dates. If nothing applies there either, say nothing is written down for exactly that question, and ${voice.report}.`
  }
  if (c.assumed) say.push(c.assumed)
  return { say: say.join(' '), next }
}

/**
 * read_context's two sentences: the one item it gives, or that no
 * item by that id may be read, in the same words for one the caller may not see as for one that
 * does not exist (FR-334). `kind` is the kind as the reply names it.
 */
export const readSaid = (item: { kind: string; version: number; more?: boolean } | null): Said => {
  const [one, many] = contextVoice.item
  return item
    ? {
        say: `This is the full ${item.kind}, version ${item.version}.`,
        next: `links_out and links_in show what it links to and what links to it: read one with ${contextVoice.read} only when it helps answer the question. A link does not mean the ${one} applies to the question, nor prove a cause.${item.more ? ' Pass next_cursor as cursor for more of links_in.' : ''}`,
      }
    : {
        say: `There's no ${one} by that id that you can read.`,
        next: `That says nothing about what else is written down: find ${many} with ${contextVoice.find} or ${contextVoice.get}.`,
      }
}

/**
 * read_context's sentences for one definition (FR-353): what it is and how many published context
 * items are about it. A term's words are a person's, never a checked source.
 */
export const definitionReadSaid = (d: { name: string; kind: string; items: number }): Said => {
  const [one, many] = contextVoice.item
  return {
    say: `This is the whole definition of ${d.name}, a ${d.kind}. ${
      d.items
        ? `${sentence(count(d.items, `published ${one} is`, `published ${many} are`))} about it.`
        : `No published ${one} is about it.`
    }`,
    next: `${d.kind === 'term' ? 'Its words are what a person wrote: say whose words they are, but never give them as a checked source. ' : ''}Read a ${one} about it in full with read_context, by its id; for a question about the data, call ${contextVoice.get}.`,
  }
}
/** read_context's sentences for words that name no definition (FR-353): the closest, if any. */
export const unknownDefinitionSaid = (closest: readonly string[]): Said => ({
  say: `There's no ${peopleConcepts.definition.name} or ${contextVoice.item[0]} by that name or id that you can read.`,
  next: `${closest.length ? 'Call again with one of options, the closest names, or find' : 'Find'} it with ${contextVoice.find}.`,
})
/** read_context's sentences for words that name several definitions (FR-353). */
export const severalDefinitionsSaid = (n: number): Said => ({
  say: `Those words name ${count(n, peopleConcepts.definition.name, `${peopleConcepts.definition.name}s`)}.`,
  next: 'Call again with one key from options.',
})

/** One page of what find_context lists without words: how many of each, and which it shows. */
type ListPage = { definitions: number; items: number; offset: number; shown: number }
const definitionWords = [
  peopleConcepts.definition.name,
  `${peopleConcepts.definition.name}s`,
] as const
/** "22 definitions and 1,500 published context items you can read". */
function listedWords(c: ListPage) {
  const [one, many] = contextVoice.item
  return list([
    ...(c.definitions ? [count(c.definitions, ...definitionWords)] : []),
    ...(c.items
      ? [count(c.items, `published ${one} you can read`, `published ${many} you can read`)]
      : []),
  ])
}
/** A domain that names none: nothing was found or listed. The words are the agent's: never repeated. */
export const unknownDomainSaid: Said = {
  say: "There's no domain by that name, so nothing was found.",
  next: 'Call again with a domain from options, or without domain.',
}

/**
 * find_context's sentences without words (FR-338): how many definitions and published context
 * items there are with the filters, which of them the page shows, and the next page.
 */
export function listSaid(c: ListPage): Said {
  const [one, many] = contextVoice.item
  const total = c.definitions + c.items
  const there = `There ${total === 1 ? 'is' : 'are'} ${listedWords(c)}`
  if (!total)
    return {
      say: `There's no ${definitionWords[0]} or published ${one} you can read with these filters.`,
      next: `That proves nothing about a question: call ${contextVoice.get} with its metrics, dimension values and dates.`,
    }
  if (!c.shown)
    return {
      say: `This page starts past the end of the list. ${there} now.`,
      next: 'Call again without cursor to start over from the first page.',
    }
  const shown =
    c.shown === total
      ? `${there}.`
      : `${there}; ${(c.offset + 1).toLocaleString('en')} to ${(c.offset + c.shown).toLocaleString('en')} are shown.`
  const more = c.offset + c.shown < total ? ' Pass next_cursor as cursor for the next page.' : ''
  return {
    say: shown,
    next: `They come in a fixed order: definitions first, metrics, then dimensions, then terms, each A to Z, then ${many} A to Z by title.${more} Read one in full with ${contextVoice.read}, by its id or key; for what applies to a question about a metric, call ${contextVoice.get}.`,
  }
}

/**
 * report's sentence: what was sent, and to which owner when the report names a context item or a
 * scope; never who asked. `to` is the owner as a role ("the owner of Sales").
 */
export function reportSaid(c: {
  kind: 'missing' | 'wrong' | 'unclear' | 'helped'
  to: string | null
  /** What a report of something missing was about, in words, when it named a scope. */
  scope?: string | null
  assumed?: string | null
  /** The value words the report's question names that name no value here. */
  values?: readonly UnknownValueSaid[]
}): Said {
  // A report about no single domain reaches no owner's Inbox: say who really sees it (finding 5).
  const sees = (what: string) =>
    c.to
      ? `${sentence(c.to)} will see ${what}.`
      : `It names no single domain, so no owner's Inbox gets it: an admin sees ${what} in Observability.`
  const what =
    c.kind === 'helped'
      ? `Sent: it helped. ${sees('it')}`
      : c.kind === 'missing'
        ? `Sent: something is missing${c.scope ? ` for ${c.scope}` : ''}. ${sees('it was asked')}`
        : `Sent: something is ${c.kind}. ${sees('it')}`
  return {
    say: `${what} Who asked is not kept.${c.assumed ? ` ${c.assumed}` : ''}${c.values?.length ? ` ${unknownValuesSay(c.values)}` : ''}`,
  }
}
