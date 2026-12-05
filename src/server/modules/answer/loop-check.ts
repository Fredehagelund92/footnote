import { languageOf, sameLanguage } from '../../../domain/answer-language.ts'
import { voiceBreakOf, type VoiceBreak } from '../../../domain/answer-voice.ts'
import { productName } from '../../brand.ts'
import { readValue, SENTENCE_END } from './loop-body.ts'
import { askToolDefinitions } from './tools.ts'

/*
  The answer check of Ask's loop (FR-720.10), by code: before an answer is shown, each sentence
  the model wrote is held to what the chat read. A sentence fails when it gives a number of its own,
  in digits or in words ("twelve of the 22"), that no read returned, the person did not write and
  no tool says of itself ("the last 7 full days") (FR-720.3), cites an item no read
  returned (FR-720.2), gives a count out of a total that no read counted together ("7 of 22" where
  the reads give 7 and 22 apart, FR-720.3), or gives a count of what agents asked that the reader
  may not see: a floor ("13+") as an exact count, or any count of a topic the reader sees none of
  (FR-614). A paragraph in another language than the person's latest message fails (FR-719.9). It fails
  too when it breaks Ask's one voice (src/domain/answer-voice.ts): it speaks as I or tells of the
  reads, gives the same days twice, or says what the product does not record that no read
  returned. An answer that fails is written again once, out of the person's sight, and a sentence
  that still fails is left out of the words, with a line in the footer that says so, never left
  out without a word (loop.ts): a fixed sentence in its place was a line about how the answer was
  made, in the middle of it. One that still breaks only the voice or the period says something
  true, and stays.

  The judges of FR-720.2, FR-720.6 and FR-720.7 do not read the answer here yet: a judge may gate
  only once it is measured on at least 60 answers labelled by hand, and the harness's labelled set
  is smaller (docs/evaluations.md, "Ask's loop").
*/

/** One sentence that failed, and why, in words the model reads when it writes the answer again. */
export type CheckFinding = {
  kind: 'number' | 'citation' | 'hidden' | 'language' | VoiceBreak
  sentence: string
  why: string
}

/**
 * A topic of what agents asked whose count the reader sees only as a floor, or not at all, with
 * the numbers it may be given: the minimum ("fewer than 5"), and the exact ones its read gives,
 * such as how many calls found nothing.
 */
type HiddenTopic = { title: string; floor: number | null; given: ReadonlySet<string> }

/** What a sentence is held to: the chat's reads and the person's own words. */
export type CheckContext = {
  /** Every id the chat's reads returned. */
  known: ReadonlySet<string>
  /** Every number the reads returned or the person wrote, by value. */
  grounded: ReadonlySet<string>
  hidden: readonly HiddenTopic[]
  /** Each count with what it is out of that a read counted together, by value: "7/22". */
  pairs: ReadonlySet<string>
  /** Every total a read counted something out of, by value: a count out of one must be a pair. */
  totals: ReadonlySet<string>
  /** The language of the person's latest message, when its words say it plainly. */
  language: string | null
  /** Each read of the chat by its ref (`r1`): what a reference in the words must point into. */
  refs: ReadonlyMap<string, unknown>
}

/** The footer's line for the sentences that failed the check twice and are left out. */
export const leftOutLine = (n: number) =>
  n === 1
    ? 'A sentence of this answer is not shown: it did not match what Ask read.'
    : `${n.toLocaleString('en-GB')} sentences of this answer are not shown: they did not match what Ask read.`

type Obj = Record<string, unknown>
const isObj = (v: unknown): v is Obj => !!v && typeof v === 'object' && !Array.isArray(v)
const ITEM_ID = /^itm_[a-z0-9]{8,16}$/

/** A mention, a reference to a read, or a list of a read: the model's markup, no citation. */
const MARKUP = /\[@[^\]\n]{1,200}\]|\[#r\d+(?:\.[A-Za-z0-9_]+)+\]|\[list:r\d+\]/g
/** A mark in brackets, or a bare item id. */
const MARK = /\[([^[\]\n]{1,200})\]|\b(itm_[a-z0-9]{8,16})\b/g
/** A number the words give in digits, not part of a word: "4", "1,240", "2.5", "13+". */
const NUMBER = /(?<![\p{L}\p{N}_])\d(?:[\d,]*\d)?(?:\.\d+)?\+?/gu
const UNITS = 'one two three four five six seven eight nine'.split(' ')
const TEENS =
  'ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen'.split(' ')
const TENS = 'twenty thirty forty fifty sixty seventy eighty ninety'.split(' ')
/**
 * A count the words give in words, from two to ninety-nine: "twelve", "twenty-two". "One" alone is
 * left out, as often a pronoun ("which one") as a count.
 */
const NUMBER_WORD_SOURCE = `\\b(?:(?:${TENS.join('|')})(?:[- ](?:${UNITS.join('|')}))?|${[...UNITS.slice(1), ...TEENS].join('|')})\\b`
const NUMBER_WORD = new RegExp(NUMBER_WORD_SOURCE, 'gi')
const BULLET = /^\s*(?:[-*•]|\d{1,2}[.)])\s+/
const LIST_LINE = /^\s*\[list:r\d+\]\s*$/

/** A number by its value, so "07" is 7, "1,240" is 1240 and "twenty-two" is 22. */
function valueOf(n: string): string {
  if (/\d/.test(n)) return String(Number(n.replace(/[,+]/g, '')))
  const [tens = '', unit] = n.toLowerCase().split(/[- ]/)
  const word = (w: string) =>
    TENS.includes(w) ? (TENS.indexOf(w) + 2) * 10 : [...UNITS, ...TEENS].indexOf(w) + 1
  return String(word(tens) + (unit ? word(unit) : 0))
}

/** The numbers some words give, in digits and in words, as written. */
const numbersOf = (text: string) => [
  ...[...text.matchAll(NUMBER)].map(([n]) => n),
  ...[...text.matchAll(NUMBER_WORD)].map(([n]) => n),
]

/**
 * Every number in some text, by value, in digits and in words, and each part of one written with
 * commas or a point.
 */
function valuesIn(text: string): Set<string> {
  const values = new Set<string>()
  for (const [n] of text.matchAll(/\d[\d,]*(?:\.\d+)?/g)) {
    values.add(valueOf(n))
    for (const part of n.split(/[,.]/)) if (part) values.add(valueOf(part))
  }
  for (const [n] of text.matchAll(NUMBER_WORD)) values.add(valueOf(n))
  return values
}

/** The sentences of one line of the model's words, without a list line's dash. */
const lineSentences = (line: string) =>
  line
    .replace(BULLET, '')
    .trim()
    .split(SENTENCE_END)
    .map((s) => s.trim())
    .filter(Boolean)

/**
 * The sentences of the model's words, as the page splits them: by line, a list line without its
 * dash, then at each sentence's end. A line that only asks for a read's list is no sentence.
 */
export function sentencesOf(text: string): string[] {
  return text
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .filter((line) => line.trim() && !LIST_LINE.test(line))
    .flatMap(lineSentences)
}

function hiddenTopics(results: readonly unknown[]): HiddenTopic[] {
  const topics: HiddenTopic[] = []
  for (const r of results) {
    if (!isObj(r) || !Array.isArray(r.topics) || typeof r.minimum !== 'number') continue
    const minimum = String(r.minimum)
    for (const t of r.topics)
      if (isObj(t) && typeof t.title === 'string' && t.exact === null)
        topics.push({
          title: t.title,
          floor: typeof t.atLeast === 'number' ? t.atLeast : null,
          given: new Set([minimum, ...valuesIn(`${String(t.foundNothing)} ${String(t.itemsNow)}`)]),
        })
    if (Array.isArray(r.notListed))
      for (const title of r.notListed)
        if (typeof title === 'string')
          topics.push({ title, floor: null, given: new Set([minimum]) })
  }
  return topics
}

/** A count with what it is out of, in digits or in words: "7 of 22", "seven of the 22". */
const PAIR = new RegExp(
  `(\\d[\\d,]*|${NUMBER_WORD_SOURCE})\\s+(?:out\\s+)?of\\s+(?:(?:the|its|all|our|these|those)\\s+)?(\\d[\\d,]*|${NUMBER_WORD_SOURCE})(?![\\d,])`,
  'gi',
)

/** The numbers an object gives, two levels in, an array by its length: what its total counts. */
function countsIn(o: Obj, depth = 2): number[] {
  const out: number[] = []
  for (const [key, v] of Object.entries(o)) {
    if (key === 'outOf') continue
    if (typeof v === 'number') out.push(v)
    else if (Array.isArray(v)) out.push(v.length)
    else if (isObj(v) && depth > 1) out.push(...countsIn(v, depth - 1))
  }
  // What applies is what a read shows and what it did not (`more`).
  if (Array.isArray(o.items) && typeof o.more === 'number') out.push(o.items.length + o.more)
  return out
}

/**
 * The counts the reads gave with what they are out of, and the totals: an object's numbers with
 * its `outOf` (or the audit's `metrics`), and every "N of M" their words say.
 */
function countedPairs(results: readonly unknown[]) {
  const pairs = new Set<string>()
  const totals = new Set<string>()
  const visit = (v: unknown) => {
    if (typeof v === 'string') {
      for (const m of v.matchAll(PAIR)) {
        pairs.add(`${valueOf(m[1]!)}/${valueOf(m[2]!)}`)
        totals.add(valueOf(m[2]!))
      }
    } else if (Array.isArray(v)) v.forEach(visit)
    else if (isObj(v)) {
      const of = isObj(v.outOf) ? v.outOf.count : isObj(v.metrics) ? v.metrics.count : undefined
      if (typeof of === 'number') {
        totals.add(String(of))
        for (const n of countsIn(v)) pairs.add(`${n}/${of}`)
      }
      Object.values(v).forEach(visit)
    }
  }
  results.forEach(visit)
  return { pairs, totals }
}

/** What the tools say of themselves, whose numbers are fixed facts ("the last 7 full days"). */
const toolWords = Object.values(askToolDefinitions)
  .map((d) => d.description)
  .join('\n')

const MONTH = '(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\\.?'
/** Days, spans of days and lengths of time: numbers that count no calls. */
const WHEN = new RegExp(
  [
    `\\b\\d{1,2}(?:\\s*(?:to|-|–)\\s*\\d{1,2})?\\s+${MONTH}(?:\\s+\\d{4})?`,
    `\\b${MONTH}\\s+\\d{1,2}\\b(?:,?\\s+\\d{4})?`,
    '\\b\\d{4}-\\d{2}-\\d{2}\\b',
    '\\b(?:19|20)\\d{2}\\b',
    `(?:\\b\\d+|${NUMBER_WORD_SOURCE})\\s+(?:full\\s+)?(?:days?|weeks?|months?|years?)\\b`,
  ].join('|'),
  'gi',
)

/**
 * What the check holds the words to, from the results of the chat's reads (this turn's and the
 * earlier ones made again) and what the person wrote in the chat, with today's date.
 */
export function checkContext(
  results: readonly unknown[],
  said: readonly string[],
  idsOf: (result: unknown) => readonly string[],
  question = '',
  refs: ReadonlyMap<string, unknown> = new Map(),
): CheckContext {
  return {
    known: new Set(results.flatMap(idsOf)),
    grounded: valuesIn(`${JSON.stringify(results)}\n${said.join('\n')}\n${toolWords}`),
    hidden: hiddenTopics(results),
    ...countedPairs(results),
    language: languageOf(question, 2),
    refs,
  }
}

/** A reference to a read's value: `[#r1.metrics.count]`. */
const REFERENCE = /\[#(r\d+)((?:\.[A-Za-z0-9_]+)+)\]/g

/**
 * The references in a sentence that point at nothing a read holds: the page leaves such a one
 * out, and where the words led into it they would read with a hole ("out of metrics").
 */
const deadReferences = (sentence: string, ctx: CheckContext) =>
  [...sentence.matchAll(REFERENCE)]
    .filter(([, ref, path]) => {
      if (!ctx.refs.size) return false
      const result = ctx.refs.get(ref!)
      return result === undefined || readValue(result, path!.slice(1).split('.')) === undefined
    })
    .map(([whole]) => whole)

/**
 * Each sentence of a paragraph written in another language than the person's latest message, or,
 * when its words do not say one, than the answer's first paragraph that does (FR-719.9).
 */
function otherLanguage(text: string, ctx: CheckContext): CheckFinding[] {
  const paragraphs = text
    .replace(/\r\n?/g, '\n')
    .split(/\n\s*\n/)
    .map((p) => ({ words: p, language: languageOf(p) }))
  const target = ctx.language ?? paragraphs.find((p) => p.language)?.language ?? null
  if (!target) return []
  return paragraphs
    .filter((p) => p.language && !sameLanguage(p.language, target))
    .flatMap((p) =>
      sentencesOf(p.words).map((sentence) => ({
        kind: 'language' as const,
        sentence,
        why: `it is written in ${p.language}, where the person wrote in ${target}; write it in ${target}`,
      })),
    )
}

/** The item ids a sentence cites: an id in brackets, a bare id, or one of several in brackets. */
export function citesOf(sentence: string): string[] {
  const plain = sentence.replace(MARKUP, (m) => ' '.repeat(m.length))
  return [...plain.matchAll(MARK)].flatMap(([, inner, bare]) =>
    bare ? [bare] : inner!.split(/[,;]\s*|\s+/).filter((x) => ITEM_ID.test(x)),
  )
}

/**
 * The numbers a sentence gives in its own words, by value, outside its citations and the
 * references code fills in: "4 August 2026" gives 4 and 2026, "twelve" gives 12.
 */
export function numbersSaid(sentence: string): string[] {
  const plain = sentence
    .replace(MARKUP, (m) => ' '.repeat(m.length))
    .replace(MARK, (m) => ' '.repeat(m.length))
  return numbersOf(plain).map(valueOf)
}

/** Every number in some text, by value, and each part of one written with commas or a point. */
export const numbersIn = (text: string): ReadonlySet<string> => valuesIn(text)

/** Each sentence of the model's words that fails the check, with why. */
export function answerCheck(text: string, ctx: CheckContext): CheckFinding[] {
  const findings: CheckFinding[] = []
  for (const sentence of sentencesOf(text)) {
    const plain = sentence.replace(MARKUP, (m) => ' '.repeat(m.length))
    // A citation is an item's id, or a number in brackets as the page writes one.
    const cites = [...plain.matchAll(MARK)].flatMap(([, inner, bare]) =>
      bare ? [bare] : inner!.split(/[,;]\s*|\s+/).filter((x) => ITEM_ID.test(x) || /^\d+$/.test(x)),
    )
    const unknown = cites.filter((id) => !ctx.known.has(id))
    if (unknown.length)
      findings.push({
        kind: 'citation',
        sentence,
        why: `it cites ${unknown.join(', ')}, which no read in this chat returned`,
      })
    const numbers = numbersOf(plain.replace(MARK, (m) => ' '.repeat(m.length)))
    const own = numbers.filter((n) => !ctx.grounded.has(valueOf(n)))
    if (own.length)
      findings.push({
        kind: 'number',
        sentence,
        why: `it gives ${own.join(', ')} of its own, which no read returned and the person did not write`,
      })
    // A count out of a total a read counted something out of is that read's pair, never a number
    // from one place with a total from another ("7 of 22" where 7 is what no read counted of 22).
    const unpaired = [
      ...plain
        .replace(MARK, (m) => ' '.repeat(m.length))
        .replace(WHEN, (m) => ' '.repeat(m.length))
        .matchAll(PAIR),
    ].filter(([, n, m]) => {
      const total = valueOf(m!)
      return ctx.totals.has(total) && !ctx.pairs.has(`${valueOf(n!)}/${total}`)
    })
    if (unpaired.length && !own.length)
      findings.push({
        kind: 'number',
        sentence,
        why: `it gives ${unpaired.map(([words]) => `“${words}”`).join(', ')}, which no read counted together: give a count with the total the read counted it out of`,
      })
    const dead = deadReferences(sentence, ctx)
    if (dead.length)
      findings.push({
        kind: 'number',
        sentence,
        why: `it refers to ${dead.join(', ')}, which no read holds: write the number as the read gives it`,
      })
    const voice = voiceBreakOf(plain, productName)
    if (voice)
      findings.push({
        kind: voice.kind,
        sentence,
        why:
          voice.kind === 'voice'
            ? `its words ${voice.words.map((w) => `“${w}”`).join(', ')} ${VOICE.voice}`
            : VOICE[voice.kind],
      })
    const lower = sentence.toLowerCase()
    const counts = numbersOf(
      plain.replace(MARK, (m) => ' '.repeat(m.length)).replace(WHEN, (m) => ' '.repeat(m.length)),
    )
    for (const topic of ctx.hidden) {
      if (!lower.includes(topic.title.toLowerCase())) continue
      const over = counts.filter(
        (n) =>
          !(n.endsWith('+') && valueOf(n) === String(topic.floor)) &&
          !(!n.endsWith('+') && topic.given.has(valueOf(n))),
      )
      if (over.length)
        findings.push({
          kind: 'hidden',
          sentence,
          why:
            topic.floor === null
              ? `it gives a count for ${topic.title}, which the person may not see`
              : `it gives ${topic.title} as ${over.join(', ')}, where the person sees only ${topic.floor}+`,
        })
    }
  }
  return [...findings, ...otherLanguage(text, ctx)]
}

/** Why a sentence breaks the voice, as the model is told when it writes the answer again. */
const VOICE: Record<VoiceBreak, string> = {
  voice:
    'speak as I or me, or tell of a read, a search or a check that was made; leave those words out and state only what is written, as Ask, with no word of reading, searching, checking or finding',
  period: 'it gives the same days twice; give them once',
  claim: `it says what ${productName} does not record or hold, which no read returned; say only what a read returned`,
}

/** What the model is told when its answer failed the check: each sentence, why, and what to do. */
export function checkRequest(findings: readonly CheckFinding[]): string {
  return [
    CHECK_REQUEST,
    ...new Set(findings.map((f) => `- "${f.sentence}": ${f.why}.`)),
    "Write the whole answer again, under the same rules, in the language of the person's latest message. Write every number exactly as a read returned it, each count with the total the read counted it out of, cite only ids a read returned, and give a count of what agents asked only as the read gives it. Speak as Ask, never as I, and say nothing of the reads. Leave out what no read supports. Keep the other sentences as they were.",
  ].join('\n')
}

/** The first line of what the model is told when its answer failed the check. */
export const CHECK_REQUEST =
  'Ask checked your answer against what was read before showing it, and these sentences failed:'

/** Failures whose sentence is still true, so it is shown as written the second time; the harness counts them and no merge may raise that count. */
const KEPT: ReadonlySet<CheckFinding['kind']> = new Set(['voice', 'period'])

/**
 * The words with each sentence that failed left out, and how many were (FR-720.10): the footer
 * says so in one line, so no part is left out without a word, and the answer holds no line about
 * how it was made. A list line left with no sentence goes with it.
 */
export function withoutFailed(
  text: string,
  findings: readonly CheckFinding[],
): { text: string; left: number } {
  return withoutSentences(
    text,
    new Set(findings.filter((f) => !KEPT.has(f.kind)).map((f) => f.sentence)),
  )
}

/** The words with these sentences left out, and how many were; a list line left empty goes too. */
export function withoutSentences(
  text: string,
  failed: ReadonlySet<string>,
): { text: string; left: number } {
  if (!failed.size) return { text, left: 0 }
  let left = 0
  const lines = text
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .flatMap((line) => {
      if (!line.trim() || LIST_LINE.test(line)) return [line]
      const said = lineSentences(line)
      const out = said.filter((s) => !failed.has(s))
      left += said.length - out.length
      if (out.length === said.length) return [line]
      return out.length ? [`${BULLET.exec(line)?.[0] ?? ''}${out.join(' ')}`] : []
    })
  return {
    text: lines
      .join('\n')
      .replace(/\n{3,}/g, '\n\n')
      .trim(),
    left,
  }
}

/**
 * The longest start of some finished words whose sentences all pass the check: what the page may
 * show while the model still writes (FR-719.7). Empty when the first sentence fails.
 */
export function checkedStart(done: string, ctx: CheckContext): string {
  const failed = answerCheck(done, ctx)
  if (!failed.length) return done
  const at = Math.min(...failed.map((f) => done.indexOf(f.sentence)).filter((i) => i >= 0))
  if (!Number.isFinite(at)) return ''
  // A list line's dash goes with the sentence the line starts with.
  const line = done.lastIndexOf('\n', at - 1) + 1
  const cut = /^\s*(?:[-*•]|\d{1,2}[.)])\s+$/.test(done.slice(line, at)) ? line : at
  return done.slice(0, cut).trimEnd()
}
