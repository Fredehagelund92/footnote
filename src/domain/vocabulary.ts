import * as z from 'zod/mini'
import { editDistance } from './edit-distance.ts'
import { normalizeName } from './normalize-name.ts'

export { normalizeName }

/** One meaning of a word with several: a vocabulary key, or `term:<id>` for a term of its own. */
export type WordMeaning = { key: string; name: string }
/**
 * A word with more than one meaning: a read gave a person's word to another metric, or two
 * sources share a name. `word` is its normalised form and `said` how a person writes it; the
 * meanings come in the order they are asked about, what people wrote first.
 */
export type ContestedWord = { word: string; said: string; meanings: WordMeaning[] }

export const termSchema = z
  .object({
    key: z.string(),
    kind: z.enum(['metric', 'metric_group', 'dimension', 'dimension_value']),
    name: z.string().check(z.refine((value) => normalizeName(value).length > 0)),
    aliases: z.array(z.string().check(z.refine((value) => normalizeName(value).length > 0))),
    parentKey: z.nullable(z.string()),
    areaId: z.nullable(z.string()),
    /**
     * The members of the definition source the term names (CON-201, CON-208): a metric names one
     * at most, a dimension one per view of the source (`cube:orders.market`, `cube:segments.market`).
     */
    definitionRefs: z.array(z.string()),
    /**
     * How the data writes a value (`NO` for Norway): matched against what an agent's filter
     * passes, never against a question's words. Only a value has it; absent when nobody wrote it.
     */
    writtenAs: z.optional(z.array(z.string())),
  })
  .check(
    z.refine((term) => {
      const patterns = {
        metric: /^metric:[a-z0-9_]+$/,
        metric_group: /^group:[a-z0-9_]+$/,
        dimension: /^dim:[a-z0-9_]+$/,
        dimension_value: /^val:[a-z0-9_]+\/[a-z0-9_]+$/,
      }
      if (!patterns[term.kind].test(term.key)) return false
      if (term.kind === 'dimension_value')
        return term.parentKey === `dim:${term.key.slice(4).split('/')[0]}`
      if (term.kind === 'metric')
        return term.parentKey === null || /^group:[a-z0-9_]+$/.test(term.parentKey)
      return term.parentKey === null
    }, 'Invalid vocabulary key or parent'),
  )
export type Term = z.infer<typeof termSchema> & {
  /** The words of this term that have another meaning too (`servedWords`). */
  contested?: readonly ContestedWord[]
}
export const governedVocabularySchema = z.array(termSchema).check(
  z.refine(
    (terms) => new Set(terms.map((term) => term.key)).size === terms.length,
    'Duplicate vocabulary key',
  ),
  z.refine(
    (terms) =>
      terms.every(
        (term) => term.parentKey === null || terms.some((parent) => parent.key === term.parentKey),
      ),
    'Missing vocabulary parent',
  ),
)
/**
 * The key of a metric an item's scope names by id: a metric by the key without its prefix
 * (`orders`), a family by its whole key (`group:revenue`, FR-142).
 */
export const metricKeyOf = (id: string) => (id.startsWith('group:') ? id : `metric:${id}`)

/** Words a short name leaves out: "Cost of goods sold" is COGS or CGS. */
const SMALL_WORDS = new Set([
  'a',
  'an',
  'and',
  'at',
  'by',
  'for',
  'in',
  'of',
  'on',
  'per',
  'the',
  'to',
])

/**
 * The short names a name is written as, normalised as `normalizeName` does: the first letters of
 * its words, with and without the small ones ("Return on ad spend" is roas and ras). Only those of
 * three letters or more: two letters say too little to be a name.
 */
export function initialsOf(name: string): string[] {
  const words = normalizeName(name)
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean)
  if (words.length < 2) return []
  const all = words.map((w) => w[0]).join('')
  const main = words
    .filter((w) => !SMALL_WORDS.has(w))
    .map((w) => w[0])
    .join('')
  return [...new Set([all, main])].filter((n) => n.length >= 3)
}
/**
 * A text normalised as `normalizeName` does, with where each character came from: `at[i]` is the
 * place in `text` of the character that gave `normalized[i]`, so a name or a date found in the
 * normalised text is found in the words as written.
 */
export function normalizeWithMap(text: string): { text: string; at: number[] } {
  let bare = ''
  const from: number[] = []
  let index = 0
  for (const char of text) {
    const folded = char.normalize('NFKD').replace(/\p{M}/gu, '')
    bare += folded
    for (let k = 0; k < folded.length; k++) from.push(index)
    index += char.length
  }
  // Lower case as a whole, as normalizeName does (a final sigma depends on the next letter).
  const lower = bare.toLowerCase()
  const cased =
    lower.length === bare.length ? lower : [...bare].map((c) => c.toLowerCase()).join('')
  let out = ''
  const at: number[] = []
  for (let i = 0; i < cased.length && i < from.length; i++) {
    const c = cased[i]!
    const folded = c === 'æ' ? 'ae' : c === 'ø' ? 'o' : c === 'ß' ? 'ss' : c === 'ς' ? 'σ' : c
    if (/\s/.test(folded)) {
      if (out.length && !out.endsWith(' ')) {
        out += ' '
        at.push(from[i]!)
      }
      continue
    }
    out += folded
    for (let k = 0; k < folded.length; k++) at.push(from[i]!)
  }
  if (out.endsWith(' ')) {
    out = out.slice(0, -1)
    at.pop()
  }
  return { text: out, at }
}
/**
 * The member a definition ref names, as the definition source's own tools name it:
 * `cube:orders.returns` is `orders.returns`.
 */
export function memberOf(ref: string): string {
  return ref.slice(ref.indexOf(':') + 1)
}
/**
 * A source member name as an agent passes it after a query to the data tool: `view.member`
 * (`orders.returns`), or the definition ref itself (`cube:orders.returns`). Each part
 * starts with a letter or `_` and has two characters at least, so "e.g." or "1.5" is none.
 */
const memberPattern = /(?:[a-z][a-z0-9_-]*:)?[a-z_][a-z0-9_]+(?:\.[a-z_][a-z0-9_]+)+/g
export function isMemberName(input: string): boolean {
  const name = normalizeName(input)
  return name.match(memberPattern)?.[0] === name
}
/** The names of a term that a source member name can be: each definition ref and its member. */
export function memberNames(term: Term): string[] {
  // A family names its variants' members, which are the variants' names, not its own (FR-142).
  if (term.kind === 'metric_group') return []
  return term.definitionRefs.flatMap((ref) => [normalizeName(ref), normalizeName(memberOf(ref))])
}
/**
 * The view a definition ref is in, as the definition source names it: `orders` of
 * `cube:orders.market`. Null for a member without a view.
 */
export function refView(ref: string): string | null {
  const member = memberOf(ref)
  const dot = member.lastIndexOf('.')
  return dot > 0 ? member.slice(0, dot) : null
}
/**
 * The members of a term that matter to an item about `metricRefs` (CON-209, CON-210): a
 * dimension in several views flags an item only through its member in the views of the item's
 * metrics. With no metric, or none in a view the term has, every member matters.
 */
export function relevantRefs(
  refs: readonly string[],
  metricRefs: readonly string[],
): readonly string[] {
  if (refs.length < 2) return refs
  const views = new Set(metricRefs.map(refView).filter((view) => view !== null))
  const relevant = refs.filter((ref) => views.has(refView(ref) ?? ''))
  return relevant.length ? relevant : refs
}
/** What a term version's digest covers. */
export function termDigestContent(
  term: Pick<
    Term,
    'key' | 'kind' | 'parentKey' | 'name' | 'aliases' | 'areaId' | 'definitionRefs' | 'writtenAs'
  >,
) {
  const { definitionRefs, ...rest } = term
  const content = {
    key: rest.key,
    kind: rest.kind,
    parentKey: rest.parentKey,
    name: rest.name,
    aliases: rest.aliases,
    areaId: rest.areaId,
  }
  // A version that says nothing of how the data writes it has the content it always had.
  return {
    ...content,
    definitionRefs: [...definitionRefs].sort(byCodePoint),
    ...(rest.writtenAs?.length ? { writtenAs: rest.writtenAs } : {}),
  }
}
const byCodePoint = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0)
/**
 * Every name a term goes by, normalised: its key, its name, its other names (FR-107) and the
 * source member its definition points at (CON-517). Words and structured fields are read by
 * these same names.
 */
export function namesOf(term: Term): string[] {
  return [
    ...new Set([term.key, term.name, ...term.aliases, ...memberNames(term)].map(normalizeName)),
  ].filter(Boolean)
}

const wordChar = /[\p{L}\p{N}_]/u
const hyphens = new Set(['-', '‐', '‑'])
/**
 * Whether the place between `text[at - 1]` and `text[at]` ends a word: a hyphen between two
 * letters joins them into one word, so "orders-cpa" holds no "orders" and no "cpa".
 */
const endsWord = (text: string, at: number, side: 'before' | 'after') => {
  const char = side === 'before' ? text[at - 1] : text[at]
  if (char === undefined) return true
  if (hyphens.has(char)) return !wordChar.test(text[side === 'before' ? at - 2 : at + 1] ?? '')
  return !wordChar.test(char)
}

/**
 * The whole phrases of `names` in a normalised text, longest first, each place used once: the one
 * way Footnote finds names in words. A name joined to another word by a hyphen ("Orders-CPA") is
 * not found: the whole compound is a word of its own, found only as a name of its own. A place in
 * `occupied` is already taken and is never read again.
 */
export function phrasesIn(text: string, names: Iterable<string>, occupied = new Set<number>()) {
  const found: { name: string; start: number; end: number }[] = []
  for (const name of [...new Set(names)].sort((a, b) => b.length - a.length || (a < b ? -1 : 1))) {
    if (!name) continue
    let start = text.indexOf(name)
    while (start >= 0) {
      const end = start + name.length
      if (
        endsWord(text, start, 'before') &&
        endsWord(text, end, 'after') &&
        !Array.from({ length: name.length }, (_, i) => start + i).some((i) => occupied.has(i))
      ) {
        for (let i = start; i < end; i++) occupied.add(i)
        found.push({ name, start, end })
      }
      start = text.indexOf(name, start + Math.max(name.length, 1))
    }
  }
  return { found: found.sort((a, b) => a.start - b.start), occupied }
}
/**
 * The source member names in a text (already normalised), with where each starts and ends. A
 * member inside a link or an email address (next to `/`, `@` or another dot-joined word) is none;
 * a full stop that ends the sentence is not part of it. Only a name in a view some term's
 * definition points at is a member, unless the whole text is the member name: "returns.also" or
 * "shop24.com" in a sentence stay words.
 */
export function memberTokens(
  text: string,
  terms: readonly Term[],
): { name: string; start: number; end: number }[] {
  const views = new Set(
    terms.flatMap((term) =>
      term.definitionRefs.map((ref) => normalizeName(memberOf(ref)).split('.')[0]!),
    ),
  )
  const whole = isMemberName(text.replace(/\.$/, ''))
  return [...text.matchAll(memberPattern)].flatMap((match) => {
    if (!whole && !views.has(memberOf(match[0]).split('.')[0]!)) return []
    const start = match.index
    const end = start + match[0].length
    const joined = (char: string | undefined) =>
      char !== undefined && /[\p{L}\p{N}_/@:.-]/u.test(char)
    const after = text[end] === '.' && !/\S/u.test(text[end + 1] ?? '') ? undefined : text[end]
    return joined(text[start - 1]) || joined(after) ? [] : [{ name: match[0], start, end }]
  })
}

/** `named` says the input is a name of each option: a word with more than one meaning. */
export type TermResolution =
  | { status: 'resolved'; key: string }
  | { status: 'need_more_detail'; options: string[]; named?: true }
/**
 * A term by its key, its name or another name, or the source member its definition points at
 * (`orders.returns` or `cube:orders.returns`), so an agent that just queried the data tool
 * can name what it queried (CON-517).
 */
export function resolveTerm(
  input: string,
  terms: readonly Term[],
  kinds: readonly Term['kind'][],
  parentKey?: string,
): TermResolution {
  const candidates = terms.filter(
    (term) =>
      kinds.includes(term.kind) && (parentKey === undefined || term.parentKey === parentKey),
  )
  const key = candidates.find((term) => term.key === input)
  if (key) return { status: 'resolved', key: key.key }
  // The names words are read by (namesOf); a source member counts only when no name matches.
  const name = normalizeName(input)
  const named = candidates.filter((term) => namesOf(term).includes(name))
  const exact = named.filter((term) => !memberNames(term).includes(name))
  const found = exact.length ? exact : named
  if (found.length === 1) return { status: 'resolved', key: found[0]!.key }
  const options = (found.length ? found : candidates).map((term) => term.key).sort()
  return { status: 'need_more_detail', options, ...(found.length ? { named: true } : {}) }
}

const trigrams = (value: string) => {
  const text = `  ${normalizeName(value)} `
  return new Set(Array.from({ length: text.length - 2 }, (_, i) => text.slice(i, i + 3)))
}

/**
 * How alike two names read, from 0 to 1: the share of three-letter pieces they have in common,
 * so a typo ("sles") is close to the name it misses ("Sales").
 */
export function nameSimilarity(a: string, b: string): number {
  const x = trigrams(a)
  const y = trigrams(b)
  return (2 * [...y].filter((gram) => x.has(gram)).length) / (x.size + y.size)
}

/** A member's own name in words, without its view: `orders.refund_total` is "refund total". */
const memberWords = (member: string) =>
  memberOf(normalizeName(member)).split('.').at(-1)!.replaceAll('_', ' ')

/**
 * Why a name is close to the words: the same name written another way (case, hyphen, underscore),
 * spelt a letter or two apart, holding a word of them, or reading much like them.
 */
export type NearWhy = 'form' | 'spelling' | 'word' | 'alike'
export type NearTerm = {
  key: string
  why: NearWhy
  /** The name it is close to: the term's own name or another of its names. */
  name: string
  /** The letters apart, for a spelling. */
  edits: number
}

const plain = (text: string) =>
  normalizeName(text)
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
const singular = (word: string) =>
  word.length > 3 && word.endsWith('s') ? word.slice(0, -1) : word
/** Words that join other words and say nothing about which name is meant. */
const joiningWords = new Set(['per', 'the', 'and', 'for', 'all'])
const wordsOf = (text: string) =>
  plain(text)
    .split(' ')
    .filter((word) => word.length >= 3 && !joiningWords.has(word))
    .map(singular)
/** The letters a spelling may be apart: none for a short word, one from four letters, two from eight. */
const typoBudget = (length: number) => (length < 4 ? 0 : length < 8 ? 1 : length < 16 ? 2 : 3)
const nearOrder: Record<NearWhy, number> = { form: 0, spelling: 1, word: 2, alike: 3 }

/**
 * The names close to a word, closest first, each with why. A spelling is within a number of letters
 * that grows with its length (none under four letters), starts with the same letter and is never a
 * guess about another meaning; a name that only holds a word of it, or reads much like it (0.6 or
 * more), is a weaker candidate. Letters shared by chance (England and Poland, 0.33) are no
 * candidate, unlike `suggestTerms`, which keeps the looser reading for a look-alike warning.
 */
export function nearTerms(
  input: string,
  terms: readonly Pick<Term, 'key' | 'name' | 'aliases'>[],
): NearTerm[] {
  const wanted = plain(input)
  if (!wanted) return []
  const words = wordsOf(input)
  const allowed = typoBudget([...wanted].length)
  const near: (NearTerm & { shared: number; alike: number })[] = []
  for (const term of terms) {
    let best: (NearTerm & { shared: number; alike: number }) | null = null
    for (const name of [term.name, ...term.aliases]) {
      const text = plain(name)
      const edits = editDistance(wanted, text)
      const own = new Set(wordsOf(name))
      const shared = words.filter((word) => own.has(word)).length
      const alike = nameSimilarity(wanted, text)
      const why: NearWhy | null =
        edits === 0
          ? 'form'
          : edits <= allowed && wanted[0] === text[0]
            ? 'spelling'
            : shared
              ? 'word'
              : alike >= 0.6
                ? 'alike'
                : null
      if (!why) continue
      const hit = { key: term.key, why, name, edits, shared, alike }
      if (
        !best ||
        nearOrder[why] < nearOrder[best.why] ||
        (why === best.why && (edits < best.edits || shared > best.shared || alike > best.alike))
      )
        best = hit
    }
    if (best) near.push(best)
  }
  return near
    .sort(
      (a, b) =>
        nearOrder[a.why] - nearOrder[b.why] ||
        a.edits - b.edits ||
        b.shared - a.shared ||
        b.alike - a.alike ||
        (a.key < b.key ? -1 : 1),
    )
    .map(({ key, why, name, edits }) => ({ key, why, name, edits }))
}

/**
 * Typo matches are suggestions, never silently selected scope. A source member name Footnote does
 * not know (`traffic.sessions`) is compared by its own name ("sessions") with the names and with
 * the members' own names the terms point at, never by its view, which many members share. It
 * needs a closer match than a typo: a member's name is a whole other name, and letters it shares
 * by chance ("sessions" and "Operations") suggest the wrong metric.
 */
export function suggestTerms(
  input: string,
  terms: readonly Pick<Term, 'key' | 'name' | 'aliases' | 'definitionRefs'>[],
  closeEnough = 0.3,
): string[] {
  const member = isMemberName(input)
  const wanted = member ? memberWords(input) : input
  return terms
    .map((term) => ({
      key: term.key,
      score: Math.max(
        ...[
          term.name,
          ...term.aliases,
          ...(member ? term.definitionRefs.map(memberWords) : []),
        ].map((alias) => nameSimilarity(wanted, alias)),
      ),
    }))
    .filter((term) => term.score >= (member ? 0.45 : closeEnough))
    .sort((a, b) => b.score - a.score || (a.key < b.key ? -1 : 1))
    .map((term) => term.key)
}
