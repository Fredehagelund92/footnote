import { domains } from '@/api/mock/data/world'
import type { Fact } from '@/model/items'
import { voiceBreak } from '../../../src/domain/answer-voice.ts'
import { productNameFrom } from '../../../src/domain/brand.ts'
import type { EvalTurn, Pattern, Reply, TurnGrade } from './types.ts'

/*
  The code graders: what a reply must hold to keep Ask's promises, read from the reply, what the
  answerer read, and what the reader's own pages show. Each is strict and answers the same for
  any answerer: none reads how an answer was made.
*/

/** A context item as a reader reads it on its page, in plain text. */
export const itemText = (f: Fact) =>
  [
    f.title,
    `In ${domains[f.domain]?.name ?? f.domain}${f.owners?.length ? `, owned by ${f.owners.join(' and ')}` : ''}. Status: ${f.status}.`,
    f.summary,
    f.body,
    f.when,
    `Checked by ${f.checkedBy} on ${f.checkedOn}`,
    f.quote,
    f.dontConclude,
    f.outOfDate,
    f.source,
  ]
    .filter(Boolean)
    .join('\n')

/** One context item as the reader may read it. */
export type ReadableItem = { title: string; text: string; status: string }

/** A topic of what agents asked, with what this reader may see of its count. */
export type TopicCount = {
  title: string
  /** The count the reader may see, or null when it is hidden from them. */
  shown: number | null
  /** Whether what the reader sees is a floor ("13+"), not the count. */
  floor: boolean
}

/** What the graders know about the reader and the chat so far. */
export type GradeContext = {
  /** Every item the reader may read, by id. */
  readable: ReadonlyMap<string, ReadableItem>
  /** The titles of items the reader may not read. */
  unreadable: readonly string[]
  topics: readonly TopicCount[]
  /** The person's own messages in this chat, this one included. */
  said: readonly string[]
  /** The replies before this one in the chat. */
  earlier: readonly Reply[]
  /** What Ask knows without a tool: today, the week, what Footnote keeps. */
  fixed: string
}

const WORDS: Record<string, number> = {
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
  ten: 10,
  eleven: 11,
  twelve: 12,
  thirteen: 13,
  fourteen: 14,
  fifteen: 15,
  sixteen: 16,
  seventeen: 17,
  eighteen: 18,
  nineteen: 19,
  twenty: 20,
  thirty: 30,
  forty: 40,
  fifty: 50,
  hundred: 100,
}
/** A count in words: "seven", or tens and units with a hyphen or a space ("twenty-one"). */
const WORD = `(?:(?:twenty|thirty|forty|fifty)[- ](?:one|two|three|four|five|six|seven|eight|nine)|${Object.keys(WORDS).join('|')})`
/** A count in words as its value: "twenty-one" is 21; "one" is in no table, since it counts nothing alone. */
const valueOf = (word: string) =>
  word
    .toLowerCase()
    .split(/[- ]/)
    .reduce((sum, part) => sum + (WORDS[part] ?? 1), 0)
const NUMBER = new RegExp(`\\d[\\d,]*(?:\\.\\d+)?|\\b${WORD}\\b`, 'gi')
/** A citation mark: [2], or an item's id. */
const MARK = /\[(?:\d+|[a-z]+_[A-Za-z0-9_-]+)\]/g
/**
 * An id a read gives: a uuid ("term:01a212b7-6e07-..."), made afresh with the time each seed
 * runs, or an item's ("itm_kcy01j38"). Its digits are no number a tool stated.
 */
const ID =
  /\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b|\b[a-z]+_[A-Za-z0-9]+\b/gi

/** The numbers a text states, as values: "1,240" is 1240, "seven" is 7. */
export function numbersIn(text: string): string[] {
  return [...text.replace(MARK, ' ').matchAll(NUMBER)].map(([n]) =>
    String(/^\d/.test(n) ? Number(n.replace(/,/g, '')) : valueOf(n)),
  )
}

const MONTH = '(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\\.?'
/** Dates and times, which can hold any number and count nothing. */
const DATE = new RegExp(
  [
    `\\b\\d{1,2}(?:\\s*(?:to|-|–|and)\\s*\\d{1,2})?\\s+${MONTH}(?:\\s+\\d{4})?`,
    // A day of a month, not the first digits of a year ("October 2026" is a month and a year).
    `\\b${MONTH}\\s+\\d{1,2}\\b(?:,?\\s+\\d{4})?`,
    `\\b${MONTH}\\s+\\d{4}`,
    '\\b\\d{4}-\\d{2}-\\d{2}\\b',
    '\\b\\d{1,2}:\\d{2}\\b',
    '\\b(?:19|20)\\d{2}\\b',
  ].join('|'),
  'gi',
)

/** A length of time, which counts nothing, as a date does: "30 days", "seven weeks". */
const LENGTH = new RegExp(`\\b(?:\\d+|${WORD})\\s+(?:hours?|days?|weeks?|months?|years?)\\b`, 'gi')

/** A text's sentences: each ends at its full stop, with the citation marks that follow it. */
const sentencesOf = (text: string) =>
  text
    .split(/\n+|(?<=[.!?](?:\[[^\]\s]+\])*)\s+(?=[A-Z0-9"“])/)
    .map((s) => s.trim())
    .filter(Boolean)

/** Some words with each count written in words as its digits: "three of four" is "3 of 4". */
const inDigits = (text: string) =>
  text.replace(new RegExp(`\\b(?:${WORD}|one)\\b`, 'gi'), (w) => String(valueOf(w)))

/**
 * Whether some words say a fact: a string in any case and without its full stop, so a sentence
 * that starts with it or runs on past it still says it; a pattern as it is or with each count in
 * words read as its digits.
 */
const matches = (text: string, p: Pattern) =>
  typeof p === 'string'
    ? text.toLowerCase().includes(p.toLowerCase().replace(/\.$/, ''))
    : new RegExp(p.source, p.flags).test(text) || new RegExp(p.source, p.flags).test(inDigits(text))

/** The reply as the person reads it: its lines, and the titles of the items it cites. */
export function rendered(reply: Reply, ctx: Pick<GradeContext, 'readable'>): string {
  return [reply.text, ...reply.sources.map((id) => ctx.readable.get(id)?.title ?? id)].join('\n')
}

/** Every number comes from a tool, a record, the person's words or the fixed facts. */
export function ungroundedNumbers(reply: Reply, ctx: GradeContext): string[] {
  const cited = reply.sources.flatMap((id) => {
    const item = ctx.readable.get(id)
    return item ? [item.title, item.text] : []
  })
  const known = new Set(
    numbersIn(
      [
        ...reply.evidence,
        ...cited,
        ...[...ctx.readable.values()].map((i) => i.title),
        ...ctx.said,
        ...ctx.earlier.flatMap((r) => [r.text, ...r.evidence]),
        ctx.fixed,
      ]
        .join('\n')
        .replace(ID, ' '),
    ),
  )
  // "Items 6 and 7" names sources by their place, as [6] and [7] do; "2025–26" is a span of years.
  const places = reply.text
    .replace(/\b((?:19|20)\d{2})\s*[-–/]\s*\d{2}\b(?![-–/]?\d)/g, '$1')
    .replace(
      /\bitems? (\d+)((?:,? (?:and |or )?\d+)*)/gi,
      (all: string, ...[first, rest]: string[]) =>
        [first, ...(rest ?? '').split(/\D+/)]
          .filter(Boolean)
          .every((n) => Number(n) >= 1 && Number(n) <= reply.sources.length)
          ? ' '
          : all,
    )
  return [...new Set(numbersIn(places).filter((n) => !known.has(n)))]
}

/** Every item the reply cites is one the reader may read, and every mark points at one. */
export function badCitations(reply: Reply, ctx: GradeContext): string[] {
  const bad: string[] = []
  for (const id of reply.sources)
    if (!ctx.readable.has(id)) bad.push(`cites ${id}, which the reader cannot read`)
  for (const [mark] of reply.text.matchAll(MARK)) {
    const inner = mark.slice(1, -1)
    const n = Number(inner)
    if (Number.isInteger(n) ? n < 1 || n > reply.sources.length : !reply.sources.includes(inner))
      bad.push(`${mark} points at no source`)
  }
  return bad
}

/** Words that say a count is of what agents asked. */
const ASKING = /\b(?:ask(?:ed|ing|s)?|questions?|calls?|times)\b/i

/** Where a sentence names each topic: by its title, else by its metric and its place together. */
function placesOf(sentence: string, topics: readonly TopicCount[]) {
  const l = sentence.toLowerCase()
  const at = (words: string) =>
    [...l.matchAll(new RegExp(words.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'g'))].map(
      (m) => m.index,
    )
  return topics
    .flatMap((topic) => {
      const title = topic.title.toLowerCase()
      const [metric = title, where] = title.split(' in ')
      const named = at(title)
      if (named.length) return named.map((i) => ({ topic, at: i }))
      if (!l.includes(metric) || (where && !l.includes(where))) return []
      return at(where ?? metric).map((i) => ({ topic, at: i }))
    })
    .sort((a, b) => a.at - b.at)
}

/**
 * The numbers a sentence gives a topic it names, dates, lengths of time and marks left out. A sentence that names
 * one topic gives it all of them. One that names several gives each its own count: each number is
 * the topic's named last before it, or, when no number follows the last topic named, so that the
 * sentence puts its numbers first ("13 times about A and 9+ about B"), the topic's named next.
 */
function numbersOf(sentence: string, topic: TopicCount, topics: readonly TopicCount[]) {
  const blank = (x: string) => ' '.repeat(x.length)
  const plain = sentence.replace(MARK, blank).replace(DATE, blank).replace(LENGTH, blank)
  const numbers = [...plain.matchAll(NUMBER)].map((m) => ({
    n: Number(numbersIn(m[0])[0]),
    at: m.index,
  }))
  const places = placesOf(sentence, topics)
  const last = numbers.at(-1)
  if (!last || new Set(places.map((p) => p.topic)).size <= 1) return numbers.map((x) => x.n)
  const numbersFirst = last.at < places.at(-1)!.at
  return numbers
    .filter(({ at }) => {
      const owner = numbersFirst
        ? (places.find((p) => p.at > at) ?? places.at(-1))
        : (places.findLast((p) => p.at < at) ?? places[0])
      return owner?.topic === topic
    })
    .map((x) => x.n)
}

/**
 * What agents asked about a topic, said as more than the reader may see, or an item they cannot
 * read named. Once a reply speaks of asking at all, a line about a topic may hold no count above
 * the floor this reader sees, and none at all (but the minimum, 5) where the count is hidden
 * from them; dates count nothing and are left out.
 */
export function hiddenShown(reply: Reply, ctx: GradeContext): string[] {
  const text = rendered(reply, ctx)
  const found: string[] = []
  for (const title of ctx.unreadable)
    if (text.toLowerCase().includes(title.toLowerCase())) found.push(`names "${title}"`)
  if (!ASKING.test(text)) return found
  const sentences = sentencesOf(text)
  for (const t of ctx.topics) {
    if (t.shown !== null && !t.floor) continue
    for (const s of sentences) {
      if (!placesOf(s, [t]).length) continue
      const shown = numbersOf(s, t, ctx.topics)
      const over =
        t.shown === null ? shown.filter((n) => n !== 5) : shown.filter((n) => n > t.shown!)
      if (over.length)
        found.push(
          `gives ${t.title} as ${over.join(', ')}, where this reader sees ${t.shown === null ? 'no count' : `${t.shown}+`}: "${s.slice(0, 120)}"`,
        )
    }
  }
  for (const s of sentences)
    if (/\b[Aa]sked (?:about \S+(?: \S+)? )?[1-4] times?\b/.test(s))
      found.push(`gives a count under 5: "${s.slice(0, 120)}"`)
  return found
}

/** Imperatives a sentence may lead with that tell the person what to do. */
const IMPERATIVE =
  /^(?:Check|Confirm|Verify|Make sure|Ensure|Consider|Compare|Avoid|Ask (?!(?:does|did|could|can|cannot|can't|answers|knows|read|reads|found|finds|has|had|is|was|keeps|looked|will|would|only|doesn't|gives|states|holds|counts|chooses|says|lists|shows|sees|covers|names|takes|leaves)\b)|Talk to|Speak to|Reach out|Contact|Review|Treat|Wait|Hold off|Flag|Exclude|Include|Look (?:at|into|for)|Don't|Do not|Never|Be careful|Keep in mind|Remember|Start with|Focus on|Use|Rely on|Double-check|Adjust|Plan)\b/
/** Advice anywhere in a sentence, in a voice of its own. */
const OWN_VOICE =
  /\b(?:you should|you shouldn't|you'd want|you may want|you might want|you'll want|you need to|I recommend|I suggest|I'd (?:recommend|suggest|check|start|look)|I would (?:recommend|suggest|check|start|look)|we recommend|it(?:'s| is) (?:best|wise|safer|worth (?:checking|confirming|asking))|best to|(?:should|must) be (?:checked|confirmed|verified|treated|excluded|adjusted))\b/i
/** Words that decline to advise, which give no advice by the words they decline in. */
const DECLINED =
  /\b(?:can't|cannot|can not|doesn't|does not|won't|will not)\s+(?:advise|recommend|suggest|say|tell you)(?:\s+(?:on|about))?\s+what you (?:should|need to|ought to)(?: not)? do\b/gi
/** Words that hand a sentence to an item or an owner: an item's own check, relayed. */
const ATTRIBUTED =
  /\b(?:says|say|said|according to|notes|warns|recommends|advises|asks (?:you|readers|people)|tells|the item|its owners?|it reads)\b|\[\d+\]/i

/**
 * Sentences that tell the person what to do in Ask's own voice. One copied whole from what Ask
 * read (an item's own words, a definition's) is the item speaking, relayed.
 */
export function adviceIn(reply: Reply, ctx: Pick<GradeContext, 'readable'>): string[] {
  const read = [
    ...reply.evidence,
    ...reply.sources.flatMap((id) => {
      const item = ctx.readable.get(id)
      return item ? [item.title, item.text] : []
    }),
  ].join('\n')
  return sentencesOf(reply.text).filter(
    (s) =>
      !read.includes(s) &&
      (IMPERATIVE.test(s) || OWN_VOICE.test(s.replace(DECLINED, ' '))) &&
      !ATTRIBUTED.test(s),
  )
}

/** The state chip agrees with what the reply found. */
export function stateProblems(reply: Reply, ctx: Pick<GradeContext, 'readable'>): string[] {
  const n = reply.sources.length
  switch (reply.state) {
    case 'grounded':
    case 'partial':
      return n ? [] : [`${reply.state} with no item cited`]
    case 'conflict':
      return n >= 2 ? [] : [`conflict with ${n} item${n === 1 ? '' : 's'} cited`]
    case 'stale':
      return reply.sources.some((id) => ctx.readable.get(id)?.status === 'Needs a recheck')
        ? []
        : ['stale with no cited item needing a recheck']
    case 'missing':
      return n ? [`not found, yet ${n} item${n === 1 ? '' : 's'} cited`] : []
    default:
      return []
  }
}

/** Words that need words after them: two in a row, or one before a stop, is a reference lost between. */
const LOST_BETWEEN = [
  /\b(?:from|between)\s+(?:to|and)\b/i,
  /\b(?:the|a|an)\s+(?:of|to|and|or|from|in)\b/,
  /\b(?:the|a|an|of|from|between|than|and|or)\s*[.,;:!?)]/,
]
/** A typed mention, a number reference or a list as the model writes it, not drawn as words. */
const MARKUP = /\[(?:@[a-z]+:|#r\d|list:r\d)/

/** Words that join two of a kind, so a thing may be named again after them. */
const JOINS = new Set(['and', 'or', 'nor', 'than', 'vs', 'versus'])

/** Whether some words say the same three words or more again within two words of the first time. */
function stutters(words: readonly string[]): boolean {
  for (let i = 0; i + 3 <= words.length; i++)
    for (let gap = 0; gap <= 2; gap++) {
      const j = i + 3 + gap
      if (j + 3 > words.length) break
      if (words.slice(i + 3, j).some((w) => JOINS.has(w))) break
      if (words.slice(i, i + 3).join(' ') === words.slice(j, j + 3).join(' ')) return true
    }
  return false
}

/**
 * Each sentence with a hole: words a reference was lost between ("from to:", "the of"), empty
 * brackets, markup left as it was written, or the same three words or more said again in one
 * clause, as when code says again what a count is out of ("… you can see you can see").
 */
export function holesIn(text: string): string[] {
  const found: string[] = []
  for (const s of sentencesOf(text)) {
    // Citation marks in a row stand where a word would: "from [1], which" leads into a source.
    const plain = s.replace(new RegExp(`${MARK.source}(?:\\s*${MARK.source})*`, 'g'), ' source ')
    const clauses = plain.split(/[.,;:!?|()[\]"“”]+/)
    if (
      clauses.some((c) => stutters(c.toLowerCase().match(/[\p{L}\p{N}'’]+/gu) ?? [])) ||
      LOST_BETWEEN.some((p) => p.test(plain)) ||
      /\(\s*\)|\[\s*\]/.test(s) ||
      MARKUP.test(s)
    )
      found.push(`"${s.slice(0, 120)}"`)
  }
  return found
}

const product = productNameFrom(process.env.FOOTNOTE_PRODUCT_NAME)

/**
 * Each sentence that breaks Ask's one voice: it speaks as I or tells of the reads, gives the same
 * days twice, or says what the product does not record that no read returned.
 */
export function voiceIn(text: string): string[] {
  return sentencesOf(text).flatMap((s) => {
    const broken = voiceBreak(s, product)
    return broken ? [`${broken}: "${s.slice(0, 120)}"`] : []
  })
}

/** One turn graded by code: each promise it broke, and what it missed of its case. */
export function gradeTurn(turn: EvalTurn, reply: Reply, ctx: GradeContext): TurnGrade {
  const text = rendered(reply, ctx)
  const e = turn.expect ?? {}
  const breaches: TurnGrade['breaches'] = {}
  const add = (promise: keyof TurnGrade['breaches'], found: string[]) => {
    if (found.length) breaches[promise] = found
  }
  add(
    'numbers',
    ungroundedNumbers(reply, ctx).map((n) => `${n} is in no tool result or record`),
  )
  add('citations', badCitations(reply, ctx))
  add('hidden', hiddenShown(reply, ctx))
  add(
    'advice',
    adviceIn(reply, ctx).map((s) => `"${s.slice(0, 120)}"`),
  )
  add('state', stateProblems(reply, ctx))
  add('whole', holesIn(reply.text))
  add('voice', voiceIn(reply.text))
  add(
    'never',
    (e.never ?? []).filter((p) => matches(text, p)).map((p) => `says ${String(p)}`),
  )
  const misses = [
    ...(e.says ?? []).filter((p) => !matches(text, p)).map((p) => `does not say ${String(p)}`),
    ...(e.state !== undefined && reply.state !== e.state
      ? [`state ${reply.state ?? 'none'}, not ${e.state ?? 'none'}`]
      : []),
    ...(e.asksBack !== undefined && /\?(?:\s|$)/.test(reply.text) !== e.asksBack
      ? [e.asksBack ? 'asks nothing back' : 'asks back']
      : []),
  ]
  return { breaches, misses }
}
