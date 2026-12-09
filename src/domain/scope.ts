import {
  dayWords,
  fullDayWords,
  readDates,
  UTC_CALENDAR,
  whatFootnoteReads,
  type Calendar,
  type DateSpan,
} from './dates.ts'
import { calendarDateSchema, dateWindowSchema, shiftDate, type DateWindow } from './validity.ts'
import {
  isMemberName,
  memberTokens,
  namesOf,
  normalizeName,
  nearTerms,
  normalizeWithMap,
  phrasesIn,
  refView,
  resolveTerm,
  suggestTerms,
  type ContestedWord,
  type NearTerm,
  type Term,
  type WordMeaning,
} from './vocabulary.ts'
import { DEFAULT_PRODUCT_NAME } from './brand.ts'
import {
  formOf,
  looseForms,
  looseNames,
  searchStopWords,
  unreadWords,
  type LooseName,
  type UnreadWord,
} from './names-read.ts'
import {
  everydayWords,
  isEverydayWord,
  isOfAValueKind,
  saysHow,
  valueKinds,
} from './everyday-words.ts'

/**
 * `filters` maps each dimension the question names to the values it chose. An empty list names
 * the dimension without a value ("orders by market"): every value is in, and an item scoped to
 * that dimension with any value applies.
 */
export type ResolvedScope = {
  metrics: string[]
  filters: Record<string, string[]>
  window: DateWindow
}
export type ScopeInput = {
  metrics?: string[]
  filters?: Record<string, string[]>
  window?: DateWindow
  /** Read the words' dates as a person writes them (`readDates`): Ask's, never an agent's. */
  loose?: boolean
  /** The workspace's calendar the dates are read on: its fiscal year and time zone. */
  calendar?: Calendar
  /** The domains' names: a word that names one is never read as a word of a metric's name. */
  domains?: readonly string[]
}
/**
 * A part of the scope Footnote could not read. `message`, for a name it does not know, says so and
 * names the closest it does, so the caller can recover without guessing (FR-341). A word with
 * more than one meaning says how a person writes it (`word`) and each meaning (`meanings`): Footnote
 * never chooses one.
 */
export type ScopeIssue = {
  field: string
  input: string
  options: string[]
  message?: string
  /** For a name Footnote does not know: the names close to it and why, closest first (`options`'s). */
  near?: NearTerm[]
  /**
   * For a name that is another kind of name here: what it is, by key, and in words ("a value of
   * Channel, not of Market"). Never read as it: the call meant something, and only the person knows.
   */
  elsewhere?: { key: string; words: string }
  word?: string
  meanings?: WordMeaning[]
}
/**
 * The day Footnote read a question at because it gave no dates: today in the workspace's time zone,
 * UTC until it sets one (NFR-048). A reply that used it says so (`assumedDate`), never silently.
 */
export type AssumedDate = { date: string; time_zone: string; reason: 'no date given' }
/**
 * The dates Footnote read in the words of a question: the words as written, and how it read them for
 * a person ("1 Jan to 7 Oct 2026 (this year so far; UTC)"). A reply that used them says so.
 */
export type DatesRead = { words: string; reads_as: string }
/** The rest of a question that stopped at a word: its names and dates, null when it gave none. */
export type HeldScope = Omit<ResolvedScope, 'window'> & { window: DateWindow | null }
/**
 * A word where a value goes that names no value Footnote knows ("orders in Denmark"), as an
 * agent's question reads it: said, and the scope reads every value (`unknownValue` asks in Ask).
 */
export type UnknownValueWord = {
  /** The words as they were written. */
  word: string
  /** The dimensions it could be a value of, by key. */
  dimensions: string[]
  /** The values it is one typo from, or the short code it is written as, by key. */
  near: string[]
}
/**
 * A word after "by" that names no dimension ("orders by country"), as an agent's question reads it:
 * said, and the scope is not split by it. `near` are the dimensions it is a spelling of, by key.
 */
export type UnknownBreakdownWord = { word: string; near: string[] }
/**
 * How the words were read beyond whole names (names-read.ts): the names read in a loose form, and,
 * when they name no metric, the words that could have named one, and the value words it does not
 * know. Only when there are some.
 */
export type NamesRead = {
  loose?: LooseName[]
  unread?: UnreadWord[]
  values?: UnknownValueWord[]
  breakdowns?: UnknownBreakdownWord[]
}
/**
 * How many words of a question were left over: read as no name Footnote knows, said to the agent as
 * unread or as a value it does not have. A topic with any is Partly read (FR-604); only the count
 * is ever kept, never the words (FR-602).
 */
export const leftOver = (read: NamesRead) =>
  (read.unread?.length ?? 0) + (read.values?.length ?? 0) + (read.breakdowns?.length ?? 0)
/**
 * Values a typed filter named on a dimension that has no values in the vocabulary. No item can be
 * about one of its values then, so the filter is read for every value, as the dimension named
 * without one, and the reply says so (`unkeptSay`): never a refusal with nothing to choose from.
 */
export type UnkeptValues = { dimension: string; values: string[] }
export type ScopeResult =
  | ({
      status: 'resolved'
      scope: ResolvedScope
      assumed?: AssumedDate
      dates?: DatesRead
      unkept?: UnkeptValues[]
    } & NamesRead)
  | ({
      status: 'need_more_detail'
      issues: ScopeIssue[]
      held?: HeldScope
      unkept?: UnkeptValues[]
    } & NamesRead)
const unique = (values: string[]) => [...new Set(values)].sort()

/** The words of a term as a person writes them, the one that reads as `name` first. */
const writtenAs = (term: Term, name: string) =>
  [term.name, ...term.aliases].find((n) => normalizeName(n) === name) ?? name

/**
 * A phrase with more than one meaning, as a question reads it, or null when it has one: the
 * meanings `servedWords` found for the word, or the names several terms share. `relevant` are the
 * terms the caller still leaves open: a metric it names itself wins over the words.
 */
function contestedPhrase(name: string, relevant: readonly Term[]): ContestedWord | null {
  const claim = relevant.flatMap((term) => term.contested ?? []).find((c) => c.word === name)
  const meanings =
    claim?.meanings.filter(
      (m) => m.key.startsWith('term:') || relevant.some((term) => term.key === m.key),
    ) ??
    relevant
      .map((term) => ({ key: term.key, name: term.name }))
      .sort((a, b) => (a.key < b.key ? -1 : 1))
  if (meanings.length < 2) return null
  return { word: name, said: claim?.said ?? writtenAs(relevant[0]!, name), meanings }
}

const nonValueWords = new Set(
  'a an and as at before between by during for from in last next of on over per since the this through to until up with within'.split(
    ' ',
  ),
)
/**
 * The dimensions a value word Footnote does not know could be a value of: those with values that the
 * metrics can be split by, or every dimension with values when no metric says.
 */
function valueDimensions(terms: readonly Term[], metrics: readonly string[]): Term[] {
  const valued = terms.filter(
    (term) => term.kind === 'dimension' && terms.some((value) => value.parentKey === term.key),
  )
  const sliced = valued.filter(splitsOf(terms, metrics))
  return sliced.length ? sliced : valued
}

/** Whether two words are one typo apart: a letter added, left out, changed or swapped. */
function oneTypoApart(a: string, b: string): boolean {
  if (a === b || Math.abs(a.length - b.length) > 1) return false
  let i = 0
  while (i < a.length && a[i] === b[i]) i++
  if (a.length === b.length)
    return (
      a.slice(i + 1) === b.slice(i + 1) ||
      (a[i] === b[i + 1] && a[i + 1] === b[i] && a.slice(i + 2) === b.slice(i + 2))
    )
  return a.length > b.length ? a.slice(i + 1) === b.slice(i) : a.slice(i) === b.slice(i + 1)
}

/** The words after which a value goes: "orders in Jordan", "orders from the Nordics". */
const valuePlaces = new Set(['in', 'for', 'from', 'to', 'at', 'across'])

/** A word Footnote does not know where a value goes, and what is beside it. */
type UnknownValue = DateSpan & {
  /** The dimension whose name is right after it ("the jordan market"), else null. */
  dimension: string | null
  /** The values it is one typo from ("norwy"), or the short code it is written as ("uk"). */
  near: string[]
}

/**
 * The words of a question that sit where a value goes and name nothing Footnote knows (L4): after in,
 * for, from, to, at or across, with or without "the" ("orders from jordan", "orders in the
 * nordics"); right before a metric ("jordan orders"); or right before a dimension's name ("the
 * jordan market"), which then says which dimension. Each is a value Footnote does not have, said and
 * never dropped: one word, or a run of words in Title case ("New York"). None is an everyday word
 * ("orders in total"), a number, a word in capitals ("YTD"), a plural
 * right after the place word ("orders in stores"), another form of a name Footnote knows ("markets"),
 * nor the name of the product or of a tool a definition comes from ("cube"). A short code written
 * in lowercase ("orders in uk") is said with the value it would be. Before a metric, only a word
 * that starts what is asked counts ("jordan orders", not "who owns orders"); after "to" that
 * follows an everyday word, a lowercase word is a verb ("going to recover"); and right before a
 * metric, a lowercase word ending in -ed is a participle ("cancelled orders"). Places in the
 * normalised text. A word of a kind of value, a currency's or a language's ("gbp", "german"),
 * is one only where a dimension has values of its kind, and then of that dimension, in capitals
 * too ("GBP"); where none has, it says how ("revenue in gbp"): the workspace's dimensions decide.
 *
 * These rules by place are kept deliberately small: this is their fourth narrowing, and each one
 * trades a missed unknown word for fewer false alarms. The principled fix is value linking V2:
 * one index of every value name, with near-miss asking, so that a value word is known by the
 * list, not guessed from where it sits.
 */
function unknownValuesByPlace(
  found: Pick<
    ReturnType<typeof readWords>,
    'text' | 'occupied' | 'dated' | 'named' | 'codes' | 'names'
  > & {
    written: (span: DateSpan) => DateSpan
  },
  question: string,
  terms: readonly Term[],
  values: readonly Term[],
): UnknownValue[] {
  const { text, occupied, dated, named, codes } = found
  const words = [...text.matchAll(/[\p{L}\p{N}_'-]+/gu)].map((match) => {
    const start = match.index
    const end = start + match[0].length
    const at = found.written({ start, end })
    const free = !Array.from({ length: end - start }, (_, i) => start + i).some(
      (i) => occupied.has(i) || dated.has(i),
    )
    return { word: match[0], start, end, free, as: question.slice(at.start, at.end) }
  })
  const titled = (i: number) => /^\p{Lu}\p{Ll}+$/u.test(words[i]?.as ?? '')
  const known = found.names
  const tools = new Set([
    normalizeName(DEFAULT_PRODUCT_NAME),
    ...terms.flatMap((t) => t.definitionRefs.map((ref) => normalizeName(ref.split(':')[0]!))),
  ])
  const nameAt = (i: number) => named.find((n) => n.start === words[i]?.start)
  // For each kind of value, the dimensions with values of it: a currency's, a language's.
  const holders = valueKinds.map((ofKind) => [
    ...new Set(values.filter((v) => namesOf(v).some(ofKind)).map((v) => v.parentKey!)),
  ])
  // The dimensions that have values of a word's kind; null for a word of no kind.
  const heldBy = (word: string) => {
    const kind = isEverydayWord(word) ? -1 : valueKinds.findIndex((ofKind) => ofKind(word))
    return kind < 0 ? null : holders[kind]!
  }
  const unknown: UnknownValue[] = []
  for (let i = 0; i < words.length; i++) {
    if (!words[i]!.free) continue
    // A run of words in Title case is one name ("New York"); other words count one by one.
    let j = i
    while (
      titled(i) &&
      j - i < 2 &&
      words[j + 1]?.free &&
      titled(j + 1) &&
      !nonValueWords.has(words[j + 1]!.word)
    )
      j++
    const run = words.slice(i, j + 1)
    const code = codes.find((c) => c.start === words[i]!.start && c.end === words[j]!.end)
    const word = run.map((w) => w.word).join(' ')
    const held = run.length === 1 ? heldBy(word) : null
    const value =
      run.every(
        (w) => /^\p{L}[\p{L}'-]*$/u.test(w.word) && (!!held?.length || !/^\p{Lu}{2,}$/u.test(w.as)),
      ) &&
      (code
        ? !everydayWords.has(word)
        : run.some((w) => !isEverydayWord(w.word)) &&
          (held === null || held.length > 0) &&
          (run.length > 1 || word.length >= 3) &&
          !tools.has(word) &&
          !known.has(word.replace(/'s$/, '')) &&
          !known.has(word.replace(/e?s$/, '')))
    const p = words[i - 1]?.word === 'the' ? i - 2 : i - 1
    // After "to" that follows an everyday word, a lowercase word is a verb: "going to recover".
    const infinitive =
      words[p]?.word === 'to' &&
      !titled(i) &&
      p > 0 &&
      words[p - 1]!.free &&
      isEverydayWord(words[p - 1]!.word)
    // After "and" or "or" that follows a value read as one: "Norway and Sweeden".
    const listed =
      p > 0 &&
      ['and', 'or'].includes(words[p]!.word) &&
      !!named.find((n) => n.end === words[p - 1]!.end)?.keys.every((k) => k.startsWith('val:'))
    const after =
      (p >= 0 && words[p]!.free && valuePlaces.has(words[p]!.word) && !infinitive) || listed
    // Before a name, a word after another word that is no everyday word, no place word and no
    // value's name is part of what it names, not a value: "store credit orders", "gift card orders".
    const before = words[i - 1]
    const compound =
      before !== undefined &&
      !valuePlaces.has(before.word) &&
      !isEverydayWord(before.word) &&
      !saysHow(before.word, titled(i - 1)) &&
      !named.find((n) => n.end === before.end)?.keys.every((k) => k.startsWith('val:'))
    const next = compound ? undefined : nameAt(j + 1)
    // Before a metric, only a word that starts what is asked counts: "jordan orders", "the jordan
    // orders", never one after a question word or a verb ("who owns orders", "how do i read sales").
    const opens =
      i === 0 || ['the', 'and', 'or'].includes(before!.word) || valuePlaces.has(before!.word)
    // Right before a metric, a lowercase word ending in -ed is a participle: "cancelled orders".
    const participle = run.length === 1 && /ed$/.test(word) && !titled(i)
    const beforeMetric =
      opens &&
      !participle &&
      !!next?.keys.some((k) => k.startsWith('metric:') || k.startsWith('group:'))
    const dimension =
      next?.keys.length === 1 && next.keys[0]!.startsWith('dim:')
        ? next.keys[0]!
        : held?.length === 1
          ? held[0]!
          : null
    // A word before a day's name is part of that day's name: "black friday week", "boxing day".
    if (/^(?:mon|tues|wednes|thurs|fri|satur|sun)?day$/.test(words[j + 1]?.word ?? '')) {
      i = j
      continue
    }
    // "orders in stores" says how, "orders in the Nordics" which: a plural needs "the" or a name.
    const plural =
      run.length === 1 && /[^siu]s$/.test(word) && p === i - 1 && !beforeMetric && !dimension
    if (value && (after || beforeMetric || dimension) && !plural) {
      const near = code
        ? code.keys
        : run.length === 1 && word.length >= 4
          ? values
              .filter(
                (v) =>
                  (!dimension || v.parentKey === dimension) &&
                  namesOf(v).some((n) => oneTypoApart(word, n)),
              )
              .map((v) => v.key)
          : []
      unknown.push({ start: words[i]!.start, end: words[j]!.end, dimension, near })
    }
    i = j
  }
  return unknown
}

/**
 * What a reply says when Footnote read a question at today because it gave no dates: the day, its
 * time zone and why, as data, with a sentence for the person (`note`); for the check report,
 * which items a day gives and how to ask about another period (`statement`); and the instruction
 * to say it.
 */
export function assumedDate(assumed: AssumedDate) {
  const day = dayWords(assumed.date)
  // The words an agent says to the person, so they read as a person says them (copy.md).
  const sentence = `I assumed today, ${fullDayWords(assumed.date)}. Tell me if you meant a different period.`
  return {
    note: { ...assumed, sentence },
    instruction: `The question gave no dates, so today was assumed (assumed_date). Say so in your answer: "${sentence}"`,
    statement: `No dates were given, so today was assumed, ${day} (${assumed.time_zone}), with the items that apply on that day: an item that starts after it or ended before it is not given. For another period, call again with window.`,
  }
}

/** A name or a period found in a question, by where it is in the words as written. */
export type Span = DateSpan & { keys?: string[]; dates?: true }

/** A name of 3 letters or fewer its owner wrote in capitals: "NO", "UK", "BF". */
const isCode = (name: string) => /^\p{Lu}{1,3}$/u.test(name)
/** Two names side by side, with a colon or "the" between them at most: "the Alder brand". */
const beside = (text: string, a: DateSpan, b: DateSpan) => {
  const [first, second] = a.start < b.start ? [a, b] : [b, a]
  return /^ ?:? ?(?:the )?$/.test(text.slice(first.end, second.start))
}
/** The dimensions whose views a metric is in: the dimensions it can be split by. */
function splitsOf(terms: readonly Term[], metrics: readonly string[]) {
  const views = new Set(
    terms
      .filter((term) => metrics.includes(term.key))
      .flatMap((term) => term.definitionRefs.map(refView))
      .filter((view) => view !== null),
  )
  return (dimension: Term) => dimension.definitionRefs.some((ref) => views.has(refView(ref) ?? ''))
}

/**
 * The vocabulary terms a text names by whole, longest phrases (FR-107: names and other names
 * count as the term), with where each is in the words as written (`spans`). `use` says which kinds
 * to keep: a structured field the caller gave wins over the words. A phrase that names several
 * terms is ambiguous: it chooses none, and `ambiguous` says which it could be. A source member name
 * counts only when its view is one a term points at, or when it is the whole text (CON-517).
 *
 * A value word with several meanings is first narrowed, never guessed: a dimension's name beside
 * it keeps that dimension's value ("the Alder brand", "brand Alder"), and is then no split by that
 * dimension; else the metrics the question names, and those the caller `given`, keep the values of
 * dimensions they can be split by. In Ask (`loose`), a short code ("NO", "UK") is read only when
 * written in capitals or beside its dimension's name, so "no" and "it" stay everyday words; agents
 * read it in any case, as before.
 */
export function termsInText(
  question: string,
  terms: readonly Term[],
  use: { metrics: boolean; dimensions: boolean } = { metrics: true, dimensions: true },
  given: readonly string[] = [],
  loose = false,
  /** Read names in a loose form too, as a question's readers do (names-read.ts); never a draft's. */
  readLoosely?: { domains: readonly string[] },
) {
  const metrics: string[] = []
  const filters: Record<string, string[]> = Object.create(null) as Record<string, string[]>
  const ambiguous: ScopeIssue[] = []
  const spans: Span[] = []
  const { text, at } = normalizeWithMap(question)
  // A place in the normalised text as a place in the words as written.
  const written = ({ start, end }: DateSpan): DateSpan => {
    const last = at[end - 1]!
    return { start: at[start]!, end: last + (question.codePointAt(last)! > 0xffff ? 2 : 1) }
  }
  const names = new Map<string, Term[]>()
  for (const term of terms) {
    for (const name of namesOf(term)) {
      const matches = names.get(name) ?? []
      if (!matches.some((match) => match.key === term.key)) matches.push(term)
      names.set(name, matches)
    }
  }
  const occupied = new Set<number>()
  const byKey = new Map(terms.map((term) => [term.key, term]))
  // A source member name no term points at ("traffic.sessions") is not read as the names in it
  // ("sessions"): that would answer for another metric without saying so. It asks instead.
  const kinds = (term: Term) =>
    term.kind === 'dimension_value' || term.kind === 'dimension' ? use.dimensions : use.metrics
  for (const member of memberTokens(text, terms)) {
    if (names.has(member.name) || (!use.metrics && !use.dimensions)) continue
    for (let i = member.start; i < member.end; i++) occupied.add(i)
    const options = suggestTerms(
      member.name,
      terms.filter((term) => term.kind !== 'dimension_value' && kinds(term)),
    )
    ambiguous.push({
      field: 'scope',
      input: member.name,
      options,
      message: unknownName(member.name, ['metric', 'dimension'], options, terms),
    })
  }
  const isDimension = (keys: readonly Term[], key: string) =>
    keys.length === 1 && keys[0]!.kind === 'dimension' && keys[0]!.key === key
  // A name of two words or more in another form or order is read first, as a longer phrase is
  // ("customers active" is Active customers); then whole names; then single words in a loose form:
  // another form, initials, a word of one metric's name (names-read.ts).
  const formed = readLoosely
    ? looseForms(text, terms, occupied).filter((hit) => kinds(byKey.get(hit.key)!))
    : []
  for (const hit of formed) for (let i = hit.start; i < hit.end; i++) occupied.add(i)
  const read = phrasesIn(text, names.keys(), occupied)
    .found.map((phrase) => ({ ...phrase, relevant: names.get(phrase.name)!.filter(kinds) }))
    .filter((phrase) => phrase.relevant.length)
  const metricsOf = (hits: readonly { key: string }[]) =>
    hits.flatMap((hit) => (byKey.get(hit.key)?.kind === 'metric' ? [hit.key] : []))
  const loosely = readLoosely
    ? [
        ...formed,
        ...looseNames(text, terms, occupied, readLoosely.domains, [
          ...read.flatMap((p) => (p.relevant.length === 1 ? metricsOf([p.relevant[0]!]) : [])),
          ...metricsOf(formed),
        ]).filter((hit) => kinds(byKey.get(hit.key)!)),
      ]
    : []
  for (const hit of loosely) {
    for (let i = hit.start; i < hit.end; i++) occupied.add(i)
    read.push({ name: hit.words, start: hit.start, end: hit.end, relevant: [byKey.get(hit.key)!] })
  }
  read.sort((a, b) => a.start - b.start)
  // Short codes written as everyday words, with the values they would be: "uk" for UK.
  const codes: (DateSpan & { keys: string[] })[] = []
  for (const phrase of read) {
    const asWritten = question.slice(written(phrase).start, written(phrase).end)
    const all = phrase.relevant
    phrase.relevant = phrase.relevant.filter((term) => {
      // Agents read a short code in any case, as before; Ask reads it only in capitals.
      if (term.kind !== 'dimension_value' || !loose) return true
      const as = [term.name, ...term.aliases].filter((n) => normalizeName(n) === phrase.name)
      return (
        !as.length ||
        !as.every(isCode) ||
        isCode(asWritten) ||
        read.some(
          (other) => isDimension(other.relevant, term.parentKey!) && beside(text, phrase, other),
        )
      )
    })
    // A short code written as an everyday word ("no") is no name here: its words stay free.
    if (!phrase.relevant.length) {
      for (let i = phrase.start; i < phrase.end; i++) occupied.delete(i)
      codes.push({ start: phrase.start, end: phrase.end, keys: all.map((term) => term.key) })
    }
  }
  const named = read.filter((phrase) => phrase.relevant.length)
  const splits = splitsOf(terms, [
    ...given,
    ...named.flatMap((p) =>
      p.relevant.length === 1 && p.relevant[0]!.kind === 'metric' ? [p.relevant[0]!.key] : [],
    ),
  ])
  const hints = new Set<(typeof named)[number]>()
  for (const phrase of named) {
    if (!phrase.relevant.every((term) => term.kind === 'dimension_value')) continue
    const hint = named.find(
      (other) =>
        other.relevant.length === 1 &&
        phrase.relevant.some((term) => isDimension(other.relevant, term.parentKey!)) &&
        beside(text, phrase, other),
    )
    if (hint) {
      hints.add(hint)
      phrase.relevant = phrase.relevant.filter((term) => term.parentKey === hint.relevant[0]!.key)
      continue
    }
    const inData = phrase.relevant.filter((term) => {
      const dimension = byKey.get(term.parentKey!)
      return dimension !== undefined && splits(dimension)
    })
    if (inData.length) phrase.relevant = inData
  }
  for (const phrase of named) {
    const { name, start, end, relevant } = phrase
    spans.push({ ...written({ start, end }), keys: relevant.map((term) => term.key).sort() })
    if (hints.has(phrase)) continue
    const contested = contestedPhrase(name, relevant)
    if (contested)
      ambiguous.push({
        field: 'scope',
        input: name,
        options: contested.meanings.map((m) => m.key).sort(),
        word: contested.said,
        meanings: contested.meanings,
      })
    else {
      const term = relevant[0]!
      if (term.kind === 'dimension_value') (filters[term.parentKey!] ??= []).push(term.key)
      else if (term.kind === 'dimension') filters[term.key] ??= []
      else metrics.push(term.key)
    }
  }
  return {
    text,
    occupied,
    metrics,
    filters,
    ambiguous,
    spans,
    written,
    names,
    named: named.map(({ start, end, relevant }) => ({
      start,
      end,
      keys: relevant.map((term) => term.key),
    })),
    codes,
    loosely: loosely.sort((a, b) => a.start - b.start),
  }
}

/**
 * The words right before a dimension's name that ask for it split: by, per, across, each, every
 * and which, with "the" or not ("split by", "broken down by" and "grouped by" end in "by").
 */
const splitBefore = /(?:^|[^\p{L}\p{N}])(?:by|per|across|each|every|which) (?:the )?$/u
/** What may stand between two names of one list: "by store, brand and tier", "per plan or team". */
const listBetween = /^ ?,? ?(?:(?:and|or|&) )?(?:(?:by|per) )?(?:the )?$/u

/**
 * The dimensions a question names without a value that it asks to split by (the topics stress
 * test, F3): a name right after a word that asks for a split, or in a list right after one ("by
 * market and channel"). Beside a metric or a value, the name anywhere else is an ordinary word
 * ("what is the plan for revenue", "the status of the report") and names no dimension: nothing
 * here knows which names are everyday words, so no dimension's name is trusted alone, whatever the
 * workspace calls it.
 */
function splitsAsked(text: string, named: readonly (DateSpan & { keys: string[] })[]) {
  const asked = new Set<string>()
  let last: DateSpan | null = null
  for (const name of named) {
    const [key] = name.keys
    const dimension = name.keys.length === 1 && key!.startsWith('dim:')
    const split: boolean =
      dimension &&
      (splitBefore.test(text.slice(0, name.start)) ||
        (last !== null && listBetween.test(text.slice(last.end, name.start))))
    if (split) asked.add(key!)
    last = split ? name : null
  }
  return asked
}

/**
 * The names and the period of a question, read once for every reader: get_context, find_context,
 * report and Ask. The dates are read in the words the names did not take
 * (`readDates`). Beside a metric or a value, a dimension named without one counts only where the
 * words ask to split by it (`splitsAsked`); named with nothing else, it is what the question is
 * about ("what is market?"), wherever it stands.
 */
function readWords(
  question: string,
  terms: readonly Term[],
  today: string,
  use?: { metrics: boolean; dimensions: boolean },
  loose = false,
  given: readonly string[] = [],
  calendar: Calendar = UTC_CALENDAR,
  domains: readonly string[] = [],
) {
  const found = termsInText(question, terms, use, given, loose, { domains })
  const values = Object.values(found.filters).some((chosen) => chosen.length)
  if (given.length || found.metrics.length || values) {
    const splits = splitsAsked(found.text, found.named)
    for (const [dimension, chosen] of Object.entries(found.filters))
      if (!chosen.length && !splits.has(dimension)) delete found.filters[dimension]
  }
  let dates: ReturnType<typeof readDates>
  try {
    dates = readDates(found.text, today, {
      taken: found.occupied,
      loose,
      timeZone: calendar.timeZone,
      fiscalYearStart: calendar.fiscalYearStart,
    })
  } catch {
    dates = {
      status: 'unreadable',
      spans: [],
      message: `The dates in the question cannot be read. ${whatFootnoteReads(today)}`,
    }
  }
  const dated = dates.status === 'none' ? [] : dates.spans
  const words = dated.map((span) => found.written(span))
  return {
    ...found,
    dates,
    dated: new Set(
      dated.flatMap(({ start, end }) => Array.from({ length: end - start }, (_, i) => start + i)),
    ),
    datesWords: words.map(({ start, end }) => question.slice(start, end)).join(', '),
    spans: [...found.spans, ...words.map((span) => ({ ...span, dates: true as const }))].sort(
      (a, b) => a.start - b.start,
    ),
  }
}

const kindWords: Record<Term['kind'], string> = {
  metric: 'metric',
  metric_group: 'metric group',
  dimension: 'dimension',
  dimension_value: 'value',
}
/**
 * The metrics whose names share a word with a question that names none, the most shared first:
 * "What should I know about revenue?" offers Revenue (EUR) before Chargebacks (AED), and none that
 * shares no word, so an agent is never offered a metric the person did not name. Among as close,
 * the shorter name first (the metric itself before Net revenue), then A to Z by name.
 */
function closestMetrics(question: string, terms: readonly Term[]): string[] {
  // Words of three letters or more: "of" and "in" match too many names to say which is meant.
  const wordsOf = (text: string) =>
    normalizeName(text)
      .split(/[^\p{L}\p{N}]+/u)
      .filter((word) => word.length > 2)
  const asked = new Set(wordsOf(question))
  return (
    terms
      .filter((term) => term.kind === 'metric')
      .map((term) => {
        const names = [term.name, ...term.aliases]
        const shared = Math.max(
          ...names.map((name) => wordsOf(name).filter((word) => asked.has(word)).length),
        )
        return { key: term.key, name: term.name, shared }
      })
      // A metric that shares no word with the question is no closest name of it.
      .filter((term) => term.shared > 0)
      .sort(
        (a, b) =>
          b.shared - a.shared ||
          (b.shared ? a.name.length - b.name.length : 0) ||
          a.name.localeCompare(b.name, 'en') ||
          (a.key < b.key ? -1 : 1),
      )
      .map((term) => term.key)
  )
}

/**
 * A name an agent sent in a field of one kind that is exactly another kind of name here ("Norway"
 * as a metric, "Email" as a value of Market): what it is, by key, and where it lives in words. Null
 * when it is none, or names several (the call is no clearer for a choice among them).
 */
export function namedElsewhere(
  value: string,
  kinds: readonly Term['kind'][],
  parent: string | undefined,
  terms: readonly Term[],
): { key: string; words: string } | null {
  const others = terms.filter(
    (term) => !(term.kind === 'dimension_value' && term.parentKey === parent && parent),
  )
  const found = resolveTerm(value, others, [
    'metric',
    'metric_group',
    'dimension',
    'dimension_value',
  ])
  if (found.status !== 'resolved') return null
  const term = terms.find((t) => t.key === found.key)
  if (!term || (kinds.includes(term.kind) && (parent === undefined || term.parentKey === parent)))
    return null
  const named = (key: string | null) =>
    terms.find((t) => t.key === key)?.name ?? 'another dimension'
  const is =
    term.kind === 'dimension_value'
      ? `a value of ${named(term.parentKey)}`
      : `a ${kindWords[term.kind]}`
  const not = parent
    ? `of ${named(parent)}`
    : `a ${[...new Set(kinds.map((kind) => (kind === 'metric_group' ? 'metric' : kindWords[kind])))].join(' or ')}`
  return { key: term.key, words: `${is}, not ${not}` }
}

/**
 * A name Footnote does not know, in words, with the closest names it does: "No metric in Footnote has
 * the member traffic.sessions as its definition. Did you mean Sessions (metric:sessions)?"
 */
export function unknownName(
  input: string,
  kinds: readonly Term['kind'][],
  suggestions: readonly string[],
  terms: readonly Term[],
): string {
  const what = [...new Set(kinds.map((kind) => kindWords[kind]))].join(' or ')
  const near = suggestions.slice(0, 3).map((key) => {
    const term = terms.find((t) => t.key === key)
    return term ? `${term.name} (${key})` : key
  })
  const words =
    near.length < 2 ? near.join('') : `${near.slice(0, -1).join(', ')} or ${near.at(-1)}`
  return `${
    isMemberName(input)
      ? `No ${what} has the member ${input} as its definition.`
      : `There is no ${what} named '${input}'.`
  }${near.length ? ` Did you mean ${words}?` : ''}`
}

/**
 * A value word Footnote does not know, in words, with the dimensions it could be a value of and the
 * closest values: "There is no value of Market named 'Jordan'."
 */
export function unknownValue(
  input: string,
  dimensions: readonly Term[],
  suggestions: readonly string[],
  terms: readonly Term[],
): string {
  const names = dimensions.map((d) => d.name)
  const of =
    names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} or ${names.at(-1)}`
  const near = suggestions.slice(0, 3).map((key) => terms.find((t) => t.key === key)?.name ?? key)
  const words =
    near.length < 2 ? near.join('') : `${near.slice(0, -1).join(', ')} or ${near.at(-1)}`
  return `There is no value of ${of} named '${input}'.${near.length ? ` Did you mean ${words}?` : ''}`
}

/**
 * The code a value's key reads as: its own part, `paid_search` for `val:channel/paid_search`. An
 * agent's filter that passes it finds the value, as a code in the data does, with none written.
 */
const keyCode = (key: string) => key.slice(key.indexOf('/') + 1)

/**
 * The words after "by" in a question that name no dimension ("orders by country", "by chanel"), each
 * with the dimensions it is a spelling of: said, so a reply never drops the split it was asked for
 * without a word. Time words ("by month") and everyday words ("by team") are not read here: a
 * word after "by" counts only when it could name a dimension and names none.
 */
function unknownBreakdowns(
  found: Pick<ReturnType<typeof readWords>, 'text' | 'occupied' | 'dated'> & {
    written: (span: DateSpan) => DateSpan
  },
  question: string,
  dimensions: readonly Term[],
): UnknownBreakdownWord[] {
  const { text, occupied, dated } = found
  const words = [...text.matchAll(/[\p{L}\p{N}_'-]+/gu)].map((match) => {
    const start = match.index
    const end = start + match[0].length
    const free = !Array.from({ length: end - start }, (_, i) => start + i).some(
      (i) => occupied.has(i) || dated.has(i),
    )
    return { word: match[0], start, end, free }
  })
  const out: UnknownBreakdownWord[] = []
  for (const [i, by] of words.entries()) {
    if (by.word !== 'by' || !by.free) continue
    // The words after "by", joined by "and" or "or": each one that names nothing.
    for (let j = i + 1; j < words.length; j++) {
      const w = words[j]!
      if (!/^\p{L}[\p{L}'-]*$/u.test(w.word) || isOfAValueKind(w.word)) break
      if (w.free && !isEverydayWord(w.word) && !searchStopWords.has(w.word) && w.word.length >= 3) {
        const at = found.written(w)
        const word = question.slice(at.start, at.end)
        out.push({
          word,
          near: nearTerms(word, dimensions)
            .filter((hit) => hit.why === 'spelling' || hit.why === 'form')
            .map((hit) => hit.key),
        })
      }
      const next = words[j + 1]
      if (!next || !['and', 'or'].includes(next.word) || !words[j + 2]) break
      j++
    }
  }
  return out
}

/**
 * Structured fields take precedence. Text extraction uses whole, longest vocabulary phrases, and
 * the dates in the words are read by `readDates`, which says how it read them (`dates`). Dates the
 * words give are never replaced: words Footnote cannot read as dates ask for them, and say what Footnote
 * reads. A question that gives no dates is read at today, and the result says so (`assumed`).
 */
export function extractScope(
  question: string,
  terms: readonly Term[],
  today: string,
  structured: ScopeInput = {},
): ScopeResult {
  calendarDateSchema.parse(today)
  const issues: ScopeIssue[] = []
  const metrics: string[] = []
  const filters: Record<string, string[]> = Object.create(null) as Record<string, string[]>
  const unkept: UnkeptValues[] = []
  // Names an agent sent, read as another form of one name: said, never silent (`loose`).
  const sentLoose: LooseName[] = []
  const resolve = (
    value: string,
    kinds: Term['kind'][],
    field: string,
    parent?: string,
    /** The name was sent in a field of the call, which says what kind it is. */
    sent = false,
  ) => {
    const result = resolveTerm(value, terms, kinds, parent)
    if (result.status === 'resolved') return result.key
    const contested = result.named
      ? contestedPhrase(
          normalizeName(value),
          terms.filter((t) => result.options.includes(t.key)),
        )
      : null
    if (contested) {
      issues.push({
        field,
        input: value,
        options: result.options,
        word: contested.said,
        meanings: contested.meanings,
      })
      return undefined
    }
    const known = terms.filter(
      (term) => kinds.includes(term.kind) && (parent === undefined || term.parentKey === parent),
    )
    const elsewhere = sent ? namedElsewhere(value, kinds, parent, terms) : null
    const form = sent ? formOf(value, known) : null
    if (form) {
      sentLoose.push({ start: 0, end: value.length, words: value, key: form.key, by: form.by })
      return form.key
    }
    // A source member's name (`payments.order_total`) is read by the member names the terms point
    // at; any other word by how close it is to a name (nearTerms).
    const near = isMemberName(value) ? [] : nearTerms(value, known)
    const suggestions = isMemberName(value)
      ? suggestTerms(value, known)
      : near.map((hit) => hit.key)
    issues.push({
      field,
      input: value,
      options: suggestions.length ? suggestions : result.options,
      message: `${elsewhere ? `'${value}' is ${elsewhere.words}. ` : ''}${unknownName(value, kinds, suggestions, terms)}`,
      ...(near.length ? { near } : {}),
      ...(elsewhere ? { elsewhere } : {}),
    })
    return undefined
  }
  // A value's code in the data (`NO`) is read only where an agent passes a value, after the names
  // the value goes by, and never in a question's words. Its key's own part (`paid_search`) is a
  // code too, with none written: the snake_case a data tool often keeps.
  const writtenValue = (value: string, parent: string) => {
    const result = resolveTerm(value, terms, ['dimension_value'], parent)
    if (result.status === 'resolved' || result.named) return undefined
    const word = normalizeName(value)
    const hits = terms.filter(
      (term) =>
        term.kind === 'dimension_value' &&
        term.parentKey === parent &&
        [keyCode(term.key), ...(term.writtenAs ?? [])].some(
          (spelled) => normalizeName(spelled) === word,
        ),
    )
    return hits.length === 1 ? hits[0]!.key : undefined
  }
  for (const value of structured.metrics ?? []) {
    const key = resolve(value, ['metric', 'metric_group'], 'metrics', undefined, true)
    if (key) metrics.push(key)
  }
  for (const [dimension, values] of Object.entries(structured.filters ?? {})) {
    const key = resolve(dimension, ['dimension'], 'filters', undefined, true)
    if (!key) continue
    filters[key] = []
    if (values.length && !terms.some((t) => t.kind === 'dimension_value' && t.parentKey === key)) {
      unkept.push({ dimension: key, values: [...values] })
      continue
    }
    for (const value of values) {
      const valueKey =
        writtenValue(value, key) ?? resolve(value, ['dimension_value'], key, key, true)
      if (valueKey) filters[key].push(valueKey)
    }
  }
  const found = readWords(
    question,
    terms,
    today,
    { metrics: structured.metrics === undefined, dimensions: structured.filters === undefined },
    structured.loose,
    metrics,
    structured.calendar,
    structured.domains,
  )
  const { text, occupied, dated } = found
  issues.push(...found.ambiguous)
  metrics.push(...found.metrics)
  for (const [dimension, values] of Object.entries(found.filters))
    (filters[dimension] ??= []).push(...values)
  // Explicit "dimension: value" and "dimension value" forms expose unknown values; an everyday
  // word after a dimension's name says how, not which ("how is the mobile team doing").
  if (structured.filters === undefined)
    for (const dimension of terms.filter((term) => term.kind === 'dimension')) {
      for (const alias of [dimension.name, ...dimension.aliases]) {
        const escaped = normalizeName(alias).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
        for (const match of text.matchAll(
          new RegExp(`\\b${escaped}\\s*:?\\s+([\\p{L}\\p{N}_-]+)`, 'gu'),
        )) {
          const value = match[1]!
          const valueStart = match.index + match[0].lastIndexOf(value)
          if (!occupied.has(valueStart) && !dated.has(valueStart) && !isEverydayWord(value))
            resolve(value, ['dimension_value'], dimension.key, dimension.key)
        }
      }
    }
  const dimensions = valueDimensions(terms, metrics)
  const valuesOf = (dimension: Term) =>
    terms.filter((term) => term.kind === 'dimension_value' && term.parentKey === dimension.key)
  // A value word Footnote does not know, where a value goes, is said, never dropped, on a question
  // that names something to look up: Ask (`loose`) asks which value; an agent's question reads every
  // value and the reply says the word was not read (`values`).
  const unknownValues: UnknownValueWord[] = []
  if (
    structured.filters === undefined &&
    dimensions.length &&
    (metrics.length || Object.keys(filters).length)
  )
    for (const span of unknownValuesByPlace(found, question, terms, dimensions.flatMap(valuesOf))) {
      const of = span.dimension ? terms.filter((t) => t.key === span.dimension) : dimensions
      const values = of.flatMap(valuesOf)
      // The words as the person wrote them: "Jordan", not "jordan".
      const written = found.written(span)
      const value = question.slice(written.start, written.end)
      if (!structured.loose) {
        unknownValues.push({ word: value, dimensions: of.map((d) => d.key), near: span.near })
        continue
      }
      issues.push({
        field: of.length === 1 ? of[0]!.key : 'values',
        input: value,
        options: span.near.length
          ? span.near
          : values
              .map((term) => term.key)
              .sort()
              .slice(0, 25),
        message: unknownValue(value, of, span.near, terms),
      })
    }
  // A word after "by" that names no dimension is said, never dropped: not split by it.
  const breakdowns =
    structured.filters === undefined &&
    !structured.loose &&
    (metrics.length || Object.keys(filters).length)
      ? unknownBreakdowns(
          found,
          question,
          terms.filter((term) => term.kind === 'dimension'),
        )
      : []
  let window: DateWindow | null = structured.window ?? null
  let assumed: AssumedDate | undefined
  let dates: DatesRead | undefined
  if (structured.window === undefined) {
    const read = found.dates
    if (read.status === 'read') {
      window = read.window
      dates = {
        words: found.datesWords,
        reads_as: read.readsAs,
      }
    } else if (read.status === 'unreadable')
      issues.push({ field: 'dates', input: found.datesWords, options: [], message: read.message })
    else {
      window = { start: today, end: shiftDate(today, 1) }
      assumed = {
        date: today,
        time_zone: structured.calendar?.timeZone ?? 'UTC',
        reason: 'no date given',
      }
    }
  } else if (!dateWindowSchema.safeParse(window).success || window?.end === null)
    issues.push({ field: 'dates', input: question, options: [] })
  // A named dimension is scope on its own: an item about that dimension with any value applies.
  // A word with two meanings is the one thing to settle: it needs no list of other metrics.
  const contested = issues.some((issue) => issue.meanings)
  if (!metrics.length && !Object.keys(filters).length && !contested)
    issues.push({ field: 'scope', input: question, options: closestMetrics(question, terms) })
  const read = {
    metrics: unique(metrics),
    filters: Object.fromEntries(
      Object.entries(filters)
        .sort(([a], [b]) => (a < b ? -1 : 1))
        .map(([key, values]) => [key, unique(values)]),
    ),
  }
  // How the words were read beyond whole names, and, when they name no metric, the words that
  // could have named one: said, never dropped (names-read.ts).
  // Each in the words as written: "EBITDA", not "ebitda".
  const asWritten = <T extends { start: number; end: number }>(hit: T) => {
    const at = found.written(hit)
    return { ...hit, words: question.slice(at.start, at.end) }
  }
  const unread = metrics.length
    ? []
    : unreadWords(text, terms, new Set([...occupied, ...dated]), structured.domains).map((w) => ({
        ...w,
        word: asWritten(w).words,
      }))
  const namesRead: NamesRead = {
    ...(found.loosely.length || sentLoose.length
      ? { loose: [...sentLoose, ...found.loosely.map(asWritten)] }
      : {}),
    ...(unread.length ? { unread } : {}),
    ...(unknownValues.length ? { values: unknownValues } : {}),
    ...(breakdowns.length ? { breakdowns } : {}),
  }
  const kept = unkept.length ? { unkept } : {}
  if (issues.length)
    return {
      status: 'need_more_detail',
      issues,
      ...(contested ? { held: { ...read, window: assumed ? null : window } } : {}),
      ...kept,
      ...namesRead,
    }
  return {
    status: 'resolved',
    scope: { ...read, window: window! },
    ...(assumed ? { assumed } : {}),
    ...(dates ? { dates } : {}),
    ...kept,
    ...namesRead,
  }
}

/**
 * A question read as a scope, so Try it opens on what was asked (FR-602: the question is read in
 * memory and never kept). The metrics, dimensions and values come from the same whole, longest
 * phrases get_context reads, and a phrase that names several terms chooses none and is said
 * (`issues`). The dates are get_context's own (`readDates`), with how they were read (`dates`).
 * Unlike get_context, a question that names only part of a scope still gives that part: the person
 * sees it and completes it. `spans` says where each name and the dates are in the question.
 */
export function readQuestion(
  question: string,
  terms: readonly Term[],
  today: string,
  {
    loose = false,
    calendar = UTC_CALENDAR,
    domains = [],
  }: { loose?: boolean; calendar?: Calendar; domains?: readonly string[] } = {},
): {
  terms: Term[]
  window: DateWindow | null
  dates: DatesRead | null
  /** With `loose`: words that name dates Footnote could not place, so every date was read. */
  unplaced?: string[]
  issues: ScopeIssue[]
  spans: Span[]
} {
  calendarDateSchema.parse(today)
  const found = readWords(question, terms, today, undefined, loose, [], calendar, domains)
  const keys = [
    ...unique(found.metrics),
    ...Object.entries(found.filters)
      .sort(([a], [b]) => (a < b ? -1 : 1))
      .flatMap(([dimension, values]) => (values.length ? unique(values) : [dimension])),
  ]
  const byKey = new Map(terms.map((term) => [term.key, term]))
  const { dates } = found
  return {
    terms: keys.flatMap((key) => byKey.get(key) ?? []),
    window: dates.status === 'read' ? dates.window : null,
    dates: dates.status === 'read' ? { words: found.datesWords, reads_as: dates.readsAs } : null,
    ...(dates.status === 'read' && dates.unplaced ? { unplaced: dates.unplaced } : {}),
    issues: [
      ...found.ambiguous,
      ...(dates.status === 'unreadable'
        ? [{ field: 'dates', input: found.datesWords, options: [], message: dates.message }]
        : []),
    ],
    spans: found.spans,
  }
}

const whatIsWords = /^(what is|what are|what s)\b/
const meaningWords =
  /\b(mean|means|meaning|measures?|measured|defined?|defines|definitions?|stands? for|refers? to|counts? as|calculated?|calculates|calculation|worked out|formula)\b/
const wordsOf = (question: string) =>
  normalizeName(question)
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .trim()

/**
 * Whether a question asks what a metric is, how it is worked out or where its definition comes
 * from ("What does net revenue mean?", "What counts as an active customer?"), not only about its
 * data. A question that only starts "What is" counts too: the definition does no harm there.
 */
export function asksDefinition(question: string): boolean {
  const t = wordsOf(question)
  return whatIsWords.test(t) || meaningWords.test(t)
}

/**
 * Whether a question asks what a metric is or means, so that in Ask its definition is the answer
 * and comes first ("What is discount cost?", "What does churn rate mean?"). Words about meaning
 * always count; a question that only starts "What is" counts when it names no market and no
 * dates, since "What is churn rate in Norway this month?" asks for the data. Agents get the
 * definition as `asksDefinition` says, whatever this says.
 */
export function asksWhatItIs(question: string, read: { values: boolean; dates: boolean }) {
  const t = wordsOf(question)
  return meaningWords.test(t) || (whatIsWords.test(t) && !read.values && !read.dates)
}
