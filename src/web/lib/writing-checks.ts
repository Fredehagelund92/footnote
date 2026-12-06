import { datesInText } from '@domain/text-dates'
import { dateLabel } from '@/model/validity'
import type { Kind } from '@/model/items'
import { SUMMARY_LIMIT } from '@/model/editor-readiness'
import type { Vocabulary } from '@/api'
import type { Definition } from '@/lib/definitions'
import { valueLookup } from '@/lib/value-lookup'

// Writing checks (FR-151): advice on how a context item is written, by rule, the way a prose linter
// reads a page. Each check reads the words of the draft, the meanings in Definitions and the
// vocabulary, never the world: it can't say the item is true, only that agents may read it
// differently from how it was meant. None of them ever holds back Publish.

export type CheckId = 'definition' | 'time' | 'values' | 'recheck' | 'first'

/** Worth a look before publishing; worth knowing; or nothing to change. */
export type CheckState = 'look' | 'note' | 'fine'

/** The words a check means, as written: the first sentence, or each word or phrase it found. */
export type Lights = { sentence?: true; words: string[] }

export type WritingCheck = {
  id: CheckId
  state: CheckState
  title: string
  advice?: string
  lights: Lights
  /** The values the text names that Applies to leaves out, to add in one press. */
  add?: string[]
  /** The field a date there settles it in, which the check offers to go to. */
  field?: 'when'
}

/** A definition's meaning, as Definitions has it: what a first sentence is compared with. */
export type Meaning = { name: string; meaning: string; tool?: string }

/** A value of a dimension, with every name a text may call it by, and its key when it has one. */
export type NamedValue = { name: string; dimension: string; names: string[]; key?: string }

/**
 * Every value a text may name: the ones context names, as the vocabulary has them, by key, with the
 * other names and the codes in the data that Definitions keeps for each. A dimension's other
 * values stay on the service (a dimension can hold 100,000), so a text naming one of those first
 * is not checked against it.
 */
export function namedValues(
  vocabulary: Vocabulary,
  definitions: readonly Definition[],
): NamedValue[] {
  const all = new Map<string, NamedValue>()
  const at = (dimension: string, name: string) => `${dimension}\u0000${name.toLowerCase()}`
  for (const v of valueLookup(vocabulary).all)
    all.set(at(v.dimension.name, v.name), {
      name: v.name,
      dimension: v.dimension.name,
      names: [],
      key: v.key,
    })
  for (const d of definitions)
    if (d.type === 'dimension')
      for (const v of d.values ?? []) {
        const known = all.get(at(d.name, v.name))
        const names = [...v.aliases, ...v.writtenAs]
        if (known) known.names.push(...names)
        else all.set(at(d.name, v.name), { name: v.name, dimension: d.name, names })
      }
  return [...all.values()]
}

export type CheckInput = {
  /** The text as agents read it (mentions as their words); its first paragraph is read first. */
  text: string
  /** What it applies to: metrics, dimensions (any value) and values. */
  where: { kind: 'metric' | 'dimension' | 'value'; name: string; dimension?: string }[]
  /** When it applies, as the editor holds it: ISO days, either open. */
  valid: { from?: string; until?: string }
  kind: Kind
  /** Its check date, when the item has one already (a change to a published item). */
  reviewDate?: string
  /** The meanings of what it applies to. */
  meanings: Meaning[]
  /** The dimension values the workspace knows. */
  values: NamedValue[]
  today: string
}

/** The checks, in the order they are read, or none while there is no text to read. */
export function writingChecks(input: CheckInput): WritingCheck[] {
  const text = input.text.trim()
  if (!text) return []
  const lead = firstSentence(text.split(/\n\s*\n/)[0] ?? '')
  return [
    definitionCheck(lead, input.meanings),
    timeCheck(text, input),
    valuesCheck(text, input),
    recheckCheck(text, input),
    firstCheck(lead),
  ]
}

/** How many checks are worth a look or worth knowing. */
export const toLookAt = (checks: readonly WritingCheck[]) =>
  checks.filter((c) => c.state !== 'fine').length

/* ---------- sentences and words ---------- */

/** Shortenings whose full stop ends no sentence. */
const SHORT = /(?:^|\s)(?:e\.g|i\.e|etc|vs|approx|incl|excl|no|nr|ca|cf|mr|mrs|ms|dr|st)\.$/i

/**
 * The first sentence of a paragraph: up to the first full stop, question or exclamation mark that
 * ends a sentence, or the whole paragraph. A stop inside a number (4.5) or after a shortening
 * (e.g.) ends none.
 */
export function firstSentence(paragraph: string): string {
  const text = paragraph.trim()
  for (const m of text.matchAll(/[.!?]+(?=\s|$)/g)) {
    const end = m.index + m[0].length
    if (m[0] === '.' && SHORT.test(text.slice(0, end))) continue
    return text.slice(0, end)
  }
  return text
}

/** Little words that say nothing about a meaning. */
const LITTLE = new RegExp(
  `^(?:${[
    /a|an|the|and|or|but|of|in|on|at|to|for/.source,
    /from|by|with|as|is|are|was|were|be|been|being|it/.source,
    /its|this|that|these|those|which|who|whom|whose|what|when|where/.source,
    /how|than|then|so|such|not|no|any|all|each|every|per/.source,
    /our|we|they|their|there|here|has|have|had|do|does|did/.source,
    /can|could|will|would|should|may|might|must|into|out|over|under/.source,
    /up|down|about|after|before|also|only|very|more|most|less|least/.source,
    /other/.source,
  ].join('|')})$`,
)

/** The words of a text that carry meaning, lower-cased, a plural as its singular. */
function meaningWords(text: string): Set<string> {
  const words = text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []
  return new Set(
    words
      .filter((w) => w.length > 1 && !LITTLE.test(w))
      .map((w) => (w.length > 3 && w.endsWith('s') && !w.endsWith('ss') ? w.slice(0, -1) : w)),
  )
}

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/** A phrase as a whole word or words, not inside a longer word. */
const whole = (alternatives: string, flags: string) =>
  new RegExp(`(?<![\\p{L}\\p{N}])(?:${alternatives})(?![\\p{L}\\p{N}])`, `gu${flags}`)

/** Each match of a pattern, as written, once. */
const found = (text: string, pattern: RegExp) => [
  ...new Set([...text.matchAll(pattern)].map((m) => m[0])),
]

/** "Recently" from "recently": a word as a title starts. */
const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)

const list = (items: string[]) =>
  new Intl.ListFormat('en-GB', { style: 'long', type: 'conjunction' }).format(items)

/* ---------- reads like a definition ---------- */

/**
 * The first sentence says what a definition already means: most of its words are the meaning's, or
 * it opens as a definition does ("Orders is the value of...") with several of them. Agents get the
 * meaning from Definitions anyway, so the words agents read first say nothing new.
 */
function definitionCheck(lead: string, meanings: readonly Meaning[]): WritingCheck {
  const said = meaningWords(lead)
  const echoed = meanings.find((m) => {
    if (!m.meaning.trim()) return false
    const own = meaningWords(m.name)
    const words = [...said].filter((w) => !own.has(w))
    const meant = meaningWords(m.meaning)
    const shared = words.filter((w) => meant.has(w)).length
    const opens = new RegExp(
      `^\\W*${escape(m.name)}\\s+(?:is|are|means|measures|counts|equals|shows|is defined as|is calculated as)\\b`,
      'i',
    ).test(lead)
    return (shared >= 3 && shared / Math.max(words.length, 1) >= 0.5) || (opens && shared >= 2)
  })
  if (echoed)
    return {
      id: 'definition',
      state: 'look',
      title: 'Reads like a definition',
      advice: `The first sentence repeats what ${echoed.name} means in ${echoed.tool ?? 'Definitions'}. Say what is true beyond it: a change, a quirk or a rule.`,
      lights: { sentence: true, words: [] },
    }
  return {
    id: 'definition',
    state: 'fine',
    title: 'Says more than a definition',
    advice: meanings.some((m) => m.meaning.trim())
      ? 'Its first sentence adds to what Definitions say.'
      : 'Nothing it applies to has a meaning to compare it with.',
    lights: { sentence: true, words: [] },
  }
}

/* ---------- a vague time word with no date ---------- */

/** Words that point at a time without naming it. */
const VAGUE = whole(
  [
    'recently',
    'lately',
    'of late',
    'soon',
    'shortly',
    'a while ago',
    'some time ago',
    'the other day',
    'a few (?:days|weeks|months) ago',
    'in the (?:past|last|coming|next) few (?:days|weeks|months)',
    'earlier this (?:week|month|quarter|year)',
    '(?:last|this|next) (?:week|month|quarter|year|season)',
    'yesterday',
    'today',
    'tomorrow',
    'nowadays',
    'these days',
    '(?<!(?:for|right|from) )now(?! on)',
  ].join('|'),
  'i',
)

/** "Yesterday's orders are always short" says no day: it means whichever day is yesterday. */
const ANY_DAY = /^['’]s(?![\p{L}\p{N}])/u

/** A word like "recently" with no date beside it, in the text or in When. */
function timeCheck(text: string, input: CheckInput): WritingCheck {
  const words = [
    ...new Set(
      [...text.matchAll(VAGUE)]
        .filter((m) => !ANY_DAY.test(text.slice(m.index + m[0].length)))
        .map((m) => m[0]),
    ),
  ]
  const dated = !!(input.valid.from || input.valid.until) || !!datesInText(text, input.today)
  if (words.length && !dated)
    return {
      id: 'time',
      state: 'look',
      title: `“${capital(words[0]!)}” has no date`,
      advice: 'Agents can’t tell which days it means. Give the date in the text, or set When.',
      lights: { words },
      field: 'when',
    }
  return {
    id: 'time',
    state: 'fine',
    title: words.length ? 'Its time words have a date' : 'No time word without a date',
    lights: { words },
  }
}

/* ---------- a value named in the text but not in Applies to ---------- */

/** One pattern for every name of every value, the longest first, kept per list of values. */
const valuePatterns = new WeakMap<
  readonly NamedValue[],
  { pattern: RegExp; of: Map<string, NamedValue> } | null
>()

function valuePattern(values: readonly NamedValue[]) {
  if (valuePatterns.has(values)) return valuePatterns.get(values)!
  const of = new Map<string, NamedValue>()
  for (const v of values)
    for (const name of [v.name, ...v.names])
      if (name.trim().length > 1 && !of.has(name)) of.set(name, v)
  const names = [...of.keys()].sort((a, b) => b.length - a.length)
  // Names as written: "Email" the channel, never "email" the word.
  const made = names.length ? { pattern: whole(names.map(escape).join('|'), ''), of } : null
  valuePatterns.set(values, made)
  return made
}

/**
 * A value the text names that Applies to leaves out: agents asking about it don't get the item. A
 * value whose whole dimension it applies to ("any Market") is in.
 */
function valuesCheck(text: string, input: CheckInput): WritingCheck {
  const made = valuePattern(input.values)
  const named = new Set(input.where.map((t) => t.name.toLowerCase()))
  const anyOf = new Set(input.where.filter((t) => t.kind === 'dimension').map((t) => t.name))
  const missing = new Map<string, string[]>()
  for (const word of made ? found(text, made.pattern) : []) {
    const value = made!.of.get(word)!
    const inside =
      anyOf.has(value.dimension) ||
      [value.name, ...value.names].some((n) => named.has(n.toLowerCase()))
    if (!inside) missing.set(value.name, [...(missing.get(value.name) ?? []), word])
  }
  const left = [...missing.keys()]
  if (left.length)
    return {
      id: 'values',
      state: 'look',
      title: `Names ${list(left)}, but Applies to doesn’t`,
      advice: `Agents asking about ${list(left)} won’t get this. Add it to Applies to if it is about it.`,
      lights: { words: [...missing.values()].flat() },
      add: left,
    }
  return {
    id: 'values',
    state: 'fine',
    title: 'Applies to has every value it names',
    lights: { words: [] },
  }
}

/* ---------- no date to check it again ---------- */

/** Words that say it will change, or end, without saying when. */
const PASSING = whole(
  [
    'for now',
    'for the time being',
    'for the moment',
    'at the moment',
    'right now',
    'at present',
    'currently',
    'temporarily',
    'temporary',
    'until further notice',
    'until (?:it|this|that|they|we) (?:is|are|gets?) (?:fixed|resolved|solved|back)',
  ].join('|'),
  'i',
)

/** The days a new item waits for its first check, when it has no last day (FR-127). */
const CHECK_DAYS = 90

/**
 * Words that say it will pass, on an item with no last day: agents keep getting it after it ends,
 * until its owner checks it. Every item with no last day is checked again, so otherwise this says
 * when.
 */
function recheckCheck(text: string, input: CheckInput): WritingCheck {
  const { until } = input.valid
  if (until)
    return {
      id: 'recheck',
      state: 'fine',
      title: `Ends on ${dateLabel(until)}`,
      advice: 'It stops applying by itself, so there is nothing to check again.',
      lights: { words: [] },
    }
  const issue = input.kind === 'issue'
  const asked = issue
    ? 'its owner is asked if it is still going on, soon after it starts'
    : input.reviewDate
      ? `its owner checks it again on ${dateLabel(input.reviewDate)}`
      : `its owner checks it again ${CHECK_DAYS} days after it is published`
  const words = found(text, PASSING)
  if (words.length)
    return {
      id: 'recheck',
      state: 'note',
      title: 'No date to check it again',
      advice: `“${capital(words[0]!)}” says it will change, and agents get it until then. Give When its last day if you know it. If not, ${asked}.`,
      lights: { words },
      field: 'when',
    }
  return {
    id: 'recheck',
    state: 'fine',
    title: issue
      ? 'Asked if it is still going on'
      : input.reviewDate
        ? `Checked again on ${dateLabel(input.reviewDate)}`
        : `Checked again in ${CHECK_DAYS} days`,
    advice: issue
      ? 'Its owner is asked soon after it starts.'
      : 'Its owner gets a recheck card then.',
    lights: { words: [] },
  }
}

/* ---------- the first sentence fits what agents read first ---------- */

function firstCheck(lead: string): WritingCheck {
  const length = lead.length
  if (length > SUMMARY_LIMIT)
    return {
      id: 'first',
      state: 'look',
      title: 'First sentence is longer than agents read first',
      advice: `It has ${length.toLocaleString('en-GB')} characters, and agents read ${SUMMARY_LIMIT} first. End it sooner.`,
      lights: { sentence: true, words: [] },
    }
  return {
    id: 'first',
    state: 'fine',
    title: 'First sentence fits what agents read first',
    advice: `${length.toLocaleString('en-GB')} of ${SUMMARY_LIMIT} characters.`,
    lights: { sentence: true, words: [] },
  }
}
