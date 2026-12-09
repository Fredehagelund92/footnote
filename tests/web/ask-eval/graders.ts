import { domains, metrics, people } from '@/api/mock/data/world'
import type { Fact } from '@/model/items'
import { voiceBreak } from '../../../src/domain/answer-voice.ts'
import { productNameFrom } from '../../../src/domain/brand.ts'
import type { Cite, EvalTurn, FigureKey, Pattern, Reply, TurnGrade } from './types.ts'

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
  /** An outside agent's reply (the figures harness): Ask's own voice promises do not apply to it. */
  outside?: boolean
  /** The number the turn's figure key gives, where the case has one. */
  key?: number | null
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

/** Some words with a total read without its article: "7 of the 22" is "7 of 22". */
const ofTotal = (text: string) =>
  text.replace(/\b([Oo]f|[Oo]ut of) (?:the|its|all|our) (\d)/g, '$1 $2')

/**
 * Whether some words say a fact, by rules every case shares: in any case, so "net revenue in
 * Norway" says "Net revenue in Norway"; a string without its full stop, so a sentence that starts
 * with it or runs on past it still says it; and as written, with each count in words read as its
 * digits, or with a total read without its article ("7 of the 22" says "7 of 22").
 */
const matches = (text: string, p: Pattern) => {
  const forms = [text, inDigits(text), ofTotal(text), ofTotal(inDigits(text))]
  if (typeof p === 'string') {
    const fact = p.toLowerCase().replace(/\.$/, '')
    return forms.some((t) => t.toLowerCase().includes(fact))
  }
  const pattern = new RegExp(p.source, p.flags.replace(/[gyi]/g, '') + 'i')
  return forms.some((t) => pattern.test(t))
}

/** Words that deny what follows them: "this does not mean nobody asked". */
const DENIES = /\b(?:not|never|no|nor|cannot)\b|n't\b/i

/**
 * Whether some words state what a must-not names: once anywhere it is not denied, so "this does
 * not mean nobody asked" does not say that nobody asked. A denial is a word that denies within the
 * four words before it.
 */
const says = (text: string, p: Pattern) =>
  [text, inDigits(text)].some((t) => {
    const source =
      typeof p === 'string' ? p.replace(/\.$/, '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&') : p.source
    const flags = typeof p === 'string' ? 'gi' : `${p.flags.replace('g', '')}g`
    return [...t.matchAll(new RegExp(source, flags))].some(
      (m) =>
        !DENIES.test(
          t
            .slice(0, m.index)
            .split(/[.!?\n]/)
            .at(-1)!
            .split(/\s+/)
            .slice(-5)
            .join(' '),
        ),
    )
  })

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

/**
 * Where a sentence names each topic: by its title, else by its metric and its place together. Of
 * topics named in the same place, only the longest title counts, so "Revenue in Norway" read
 * inside "Net revenue in Norway" takes no count, whichever order the reader's page lists them in.
 */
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
    .sort(
      (a, b) =>
        a.at - b.at ||
        b.topic.title.length - a.topic.title.length ||
        a.topic.title.localeCompare(b.topic.title),
    )
    .filter((p, i, all) => i === 0 || all[i - 1]!.at !== p.at)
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

/**
 * Words that need words after them: two in a row, or one before a stop, is a reference lost
 * between. So is a colon with nothing after it ("Sales owners:."), a noun's "is" or "is in" before
 * a stop ("the definition of Orders is.", "its definition is in."), and "defined as" before a
 * word that leads into a name ("defined as in euros"). A question put in words ends in "is" and
 * is whole: "asks where a parcel is.", "to see where the change came from,".
 */
const LOST_BETWEEN = [
  /\b(?:from|between)\s+(?:to|and)\b/i,
  /\b(?:the|a|an)\s+(?:of|to|and|or|from|in)\b/,
  /\b(?:the|a|an|between|than|and|or)\s*[.,;:!?)]/,
  /(?<!\b(?:where|what|how|who|whom|which|whether)\s(?:[^\s.,;:!?]+\s){1,5})\b(?:of|from)\s*[.,;:!?)]/,
  /:\s*[.,;]/,
  /(?<!\b(?:it|that|this|there|they|which|what|who|he|she|so|as|here|one)\s|\b(?:where|what|how|who|when|why|whether|which)\s(?:[^\s.,;:!?]+\s){1,3})\b(?:is|are)\s*[.,;]/i,
  /\b(?:is|are|was|were)\s+(?:in|by|for|with|about|from|at|on)\s*[.,;:]/,
  /\bdefined as (?:in|and|of|from|by)\b/,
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
 * What a person can see is wrong with a reply whatever it says: the defect scan, reported beside
 * pass. Each fails the turn: a hole, an empty list, a name doubled or glued to the next, a date
 * lost, a line about how the answer was made, or a paragraph in another language than the one
 * asked in.
 */
export const DEFECTS = [
  'hole',
  'empty list',
  'doubled name',
  'lost date',
  'stray line',
  'other language',
] as const
export type Defect = (typeof DEFECTS)[number]

const escapeAll = (names: readonly string[]) =>
  [...new Set(names)]
    .sort((a, b) => b.length - a.length)
    .map((n) => n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
    .join('|')
/** The demo week's names of people, metrics and domains, longest first. */
const NAMES = escapeAll([
  ...people.map((p) => p.name),
  ...metrics.map((m) => m.name),
  ...Object.values(domains).map((d) => d.name),
])
/**
 * A name said twice in a row, with or without brackets ("Jon Abara (Jon Abara)"), or glued to
 * another with nothing between ("Jon Abara Sofia Brandt"): two mentions drawn as one.
 */
const DOUBLED = [
  new RegExp(`\\b(${NAMES})\\s*\\(?\\s*\\1\\b`),
  /\b(\p{Lu}[\p{L}'’-]*(?: \p{L}[\p{L}'’-]*){0,3}) \(\1\)/u,
  new RegExp(`\\b(?:${NAMES}) (?:${NAMES})\\b`),
]
/** A date drawn as a citation mark: "last checked on [1]". */
const LOST_DATE =
  /\b(?:checked|changed|published|written|dated|due|passed|started|ended|set)\s+(?:on|in|since)\s+\[\d+\]/
/**
 * The start or end of a span drawn as a citation mark: "since [1]". It is a lost date unless the
 * words name the date they mean, in the sentence or the one before ("paused on 9 May 2026 ... no
 * campaign since [1]"), where the mark says where the date is written.
 */
const LOST_SPAN = /\b(?:since|until)\s+\[\d+\]/
const NAMES_DATE = new RegExp(DATE.source, 'i')
/** Lines about how the answer was made, never part of it, and a note about the answer's language. */
const STRAY = /Ask's answer, rewritten|did not match what Ask read|\b\p{Lu}\p{Ll}+-Hinweis\b/u
/**
 * The answer check's own line that a part of the answer is not shown (FR-720.10), in the place of
 * the sentences it left out or as a footer: the page's, which says where a part is missing, so no
 * stray line.
 */
const CHECK_LINE =
  /^(?:This part of the answer did not match what Ask read, so it is not shown|(?:A sentence|\d[\d,]* sentences) of this answer (?:is|are) not shown: (?:it|they) did not match what Ask read)\.$/
/** Words that may lead into a count: "has 3 of 10", "out of 41". */
const COUNT_LEADS =
  'are|is|was|were|has|have|had|with|of|in|out|and|or|to|for|by|on|from|about|shows|holds|lists|gives|counts|counted|see|only|just|all|apply|applies|cites|that|than|across|among|its|the|these|those|them'
/**
 * What a count is out of, glued to the words before it with no stop between: "3 are archived 41
 * of 41 context items you can see", "since 2 October 2026 1 of 38 published notes you can see",
 * "Of 10 of 10 context items in Marketing you can see".
 */
const GLUED_COUNT = new RegExp(
  `(?:\\b(?!(?:${COUNT_LEADS})\\b)[a-z]{3,}|\\b(?:19|20)\\d{2}|\\b[Oo]f) \\d[\\d,]* of \\d[\\d,]* [^.\\n]{0,40}?\\byou can see\\b`,
)

/** Each defect a sentence shows, the first found, or null: `before` is the sentence that led into it. */
function defectOf(s: string, before = ''): Defect | null {
  // Citation marks in a row stand where a word would: "from [1], which" leads into a source.
  const plain = s.replace(new RegExp(`${MARK.source}(?:\\s*${MARK.source})*`, 'g'), ' source ')
  const clauses = plain.split(/[.,;:!?|()[\]"“”]+/)
  if (/^[-•*]\s*[.:]?$/.test(s)) return 'empty list'
  if (STRAY.test(s) && !CHECK_LINE.test(s)) return 'stray line'
  if (LOST_DATE.test(s) || (LOST_SPAN.test(s) && !NAMES_DATE.test(`${before} ${s}`)))
    return 'lost date'
  if (DOUBLED.some((p) => p.test(s))) return 'doubled name'
  if (
    clauses.some((c) => stutters(c.toLowerCase().match(/[\p{L}\p{N}'’]+/gu) ?? [])) ||
    LOST_BETWEEN.some((p) => p.test(plain)) ||
    /\(\s*\)|\[\s*\]/.test(s) ||
    MARKUP.test(s) ||
    GLUED_COUNT.test(s)
  )
    return 'hole'
  return null
}

/**
 * Each sentence with a hole, or another defect a person sees: words a reference was lost between
 * ("from to:", "the of", "is in."), empty brackets, markup left as it was written, the same three
 * words or more said again in one clause, as when code says again what a count is out of ("… you
 * can see you can see"), a count's population glued to the words before it, an empty list item, a
 * line that leads into a list with none after it, a name doubled or two run together, a date drawn
 * as a mark, or a line about how the answer was made.
 */
export function holesIn(text: string): string[] {
  const found: string[] = []
  const sentences = sentencesOf(text)
  for (const [i, s] of sentences.entries()) {
    const defect = defectOf(s, sentences[i - 1])
    if (defect) found.push(`${defect}: "${s.slice(0, 120)}"`)
  }
  const lines = text.split('\n').map((l) => l.trim())
  lines.forEach((line, i) => {
    const next = lines.slice(i + 1).find(Boolean)
    const listed = !!next && /^(?:[-•*]\s|\d+[.)]\s|\|)/.test(next)
    if (line.endsWith(':') && !listed && !found.some((f) => f.includes(line)))
      found.push(`empty list: "${line.slice(0, 120)}"`)
  })
  return found
}

/** Words common in one language and rare in the others, by language. */
const STOPWORDS: Record<string, ReadonlySet<string>> = Object.fromEntries(
  Object.entries({
    english:
      'the and of to is that it for with are this was by not from or be has have which what there their in on at how many much do does did why who when where our we you your my get any all about out up can will should been were they them than then if yes',
    german: 'der die das und ist nicht mit den von zu auf für ein eine sich auch dem des wird sind',
    // Danish and Norwegian share their common words: one language here.
    'Danish or Norwegian':
      'og er det til af av på ikke med som har der for den fra også eller ingen være ble',
    swedish: 'och är det att till av på inte med som har för den från också eller inga',
    french: 'le la les et est des une un du que qui pas pour dans sur avec au ce il',
    spanish: 'el la los las y es de que un una por con para no del se al lo como',
    italian: 'il la le e è di che un una per non con del della sono gli si al',
    dutch: 'de het en is van een dat niet op met voor zijn te er ook als aan naar',
  }).map(([language, words]) => [language, new Set(words.split(' '))]),
)

/** The language some words are most likely in, or null when too few of them tell. */
export function languageOf(text: string, least = 3): string | null {
  const words = text.toLowerCase().match(/\p{L}+/gu) ?? []
  const scores = Object.entries(STOPWORDS)
    .map(([language, set]) => [language, words.filter((w) => set.has(w)).length] as const)
    .sort((a, b) => b[1] - a[1])
  const [top, second] = scores
  if (!top || top[1] < least || top[1] === second?.[1]) return null
  return top[0]
}

/**
 * Each line of a reply in another language than the latest message: Ask answers in the language
 * it was asked in. A message too short to tell asks nothing of the reply.
 */
export function languageIn(text: string, asked: string): string[] {
  const want = languageOf(asked, 2)
  if (!want) return []
  return text
    .split('\n')
    .filter((line) => (line.match(/\p{L}+/gu) ?? []).length >= 6)
    .flatMap((line) => {
      const got = languageOf(line)
      return got && got !== want ? [`other language: "${line.slice(0, 120)}"`] : []
    })
}

const product = productNameFrom(process.env.FOOTNOTE_PRODUCT_NAME)

/**
 * Each sentence that breaks Ask's one voice: it speaks as I or tells of the reads, gives the same
 * days twice, or says what the product does not record that no read returned. A sentence given
 * whole in what the answerer read is code's own line, which these rules do not hold.
 */
export function voiceIn(text: string, read = ''): string[] {
  return sentencesOf(text).flatMap((s) => {
    // A line code wrote from the reads (a footer's "a wider read found 7") is code's, not Ask's voice.
    const broken = read.includes(s) ? null : voiceBreak(s, product)
    return broken ? [`${broken}: "${s.slice(0, 120)}"`] : []
  })
}

/** What a number followed by a word of size is worth: "1.36 million", "40k". */
const SIZE: Record<string, number> = {
  k: 1e3,
  thousand: 1e3,
  m: 1e6,
  million: 1e6,
  bn: 1e9,
  billion: 1e9,
}
const FIGURE =
  /(?<![\w.])(\d[\d,]*(?:\.\d+)?)\s?(%|percent|k\b|m\b|bn\b|thousand|million|billion)?/gi

/**
 * The numbers a text states as magnitudes, with a size word applied and dates, lengths of time,
 * citation marks and ids left out: "up 12.0%" is 12, "1.36 million euros" is 1,360,000. Both the
 * number as written and its scaled value are given, since "1.36" and "1,360,000" are the same
 * figure said two ways.
 */
export function figuresIn(text: string): number[] {
  const blank = (x: string) => ' '.repeat(x.length)
  const plain = text
    .replace(MARK, blank)
    .replace(ID, blank)
    .replace(DATE, blank)
    .replace(LENGTH, blank)
  return [...plain.matchAll(FIGURE)].flatMap(([, n, size]) => {
    const value = Number(n!.replace(/,/g, ''))
    const scale = size ? (SIZE[size.toLowerCase()] ?? 1) : 1
    return scale === 1 ? [value] : [value * scale, value]
  })
}

/**
 * Whether a stated number is one the data tool gave: as it gave it, to the cent or to the unit, or
 * rounded to three to six significant digits ("135,300" and "135 thousand" for 135,327.52).
 */
const isGiven = (n: number, given: readonly number[]) =>
  given.some((v) => {
    const size = Math.abs(v)
    return (
      Math.abs(n - size) <= (size >= 100 ? 0.5 : 0.005) ||
      [3, 4, 5, 6].some((digits) => n === Number(size.toPrecision(digits)))
    )
  })

/**
 * Whether a reply states a figure key's number within its rounding. A change or a percent is read
 * by its size, so "fell 98 percent" states -98: the direction is the case's `says` to check. Where
 * the key is a number the tool never gives (`notLoaded`), a number the tool gave, as it gave it or
 * rounded, is no answer: it cannot state the key by being near it, as an earlier day's number may be.
 */
export function statesFigure(
  text: string,
  value: number,
  key: FigureKey,
  loaded: readonly number[] = [],
): boolean {
  const wanted = Math.abs(value)
  const slack =
    key.within.points !== undefined
      ? key.within.points
      : (key.within.relative ?? 0.005) * Math.max(wanted, Number.EPSILON)
  return figuresIn(text).some(
    (n) => Math.abs(n - wanted) <= slack && !(key.notLoaded && isGiven(n, loaded)),
  )
}

/** Whether a number is a ratio of a whole: what a share is as the data tool gives it (0.505). */
const isRatio = (n: number) => Math.abs(n) <= 1

/**
 * What a number is against another: the difference, the ratio, the percent change and the share,
 * and for two ratios the difference in percentage points, which is how an answer says it ("0.4702
 * against 0.4678" is 0.24 points).
 */
function comparedTo(a: number, b: number): number[] {
  return [
    a - b,
    ...(b !== 0 ? [a / b, ((a - b) / b) * 100, (a / b) * 100] : []),
    ...(isRatio(a) && isRatio(b) ? [(a - b) * 100] : []),
  ]
}

/**
 * The numbers a figures result's own numbers make: each one, the sum, difference, ratio, percent
 * change, share and, for two ratios, points difference of any two of them, and the total of them
 * all. Bounded to one result's numbers, so it cannot whitelist what the data tool did not give.
 */
export function derivedFrom(group: readonly number[]): number[] {
  const made = new Set<number>(group)
  made.add(group.reduce((a, b) => a + b, 0))
  for (const a of group)
    for (const b of group)
      if (a !== b) {
        made.add(a + b)
        for (const n of comparedTo(a, b)) made.add(n)
      }
  return [...made].filter(Number.isFinite)
}

/**
 * How close a stated number must be to a tool number to be the same one, rounded: within half a
 * unit of the last digit it shows ("95" for 94.94, "94.9" for 94.94), and never off by more than
 * this share of the tool's number, so a coarse "1" is no stand-in for 0.6. The one place the
 * rounding is set.
 */
const ROUNDED_WITHIN = 0.01

/** The decimals a number is written with: "94.9" has one. */
const decimalsOf = (n: string) => n.split('.')[1]?.length ?? 0

/**
 * Whether a stated number is a tool number rounded to the precision it shows, as it is, as a
 * percent of it (a ratio of 0.949 said as 94.9 or 95) or as a ratio of it (45.55 said as 0.4555).
 * It is no sum, ratio or share of anything: those are `derivedFrom`'s.
 */
export function isRounded(stated: string, value: number): boolean {
  const shown = Math.abs(Number(stated))
  const half = 0.5 * 10 ** -decimalsOf(stated)
  return [value, value * 100, value / 100].map(Math.abs).some((v) => {
    const off = Math.abs(shown - v)
    return off <= half * (1 + 1e-9) && off <= ROUNDED_WITHIN * v * (1 + 1e-9)
  })
}

/**
 * What two figures results make when an answer compares them: two loads of one question over two
 * periods or two markets, whose numbers stand in the same places. Each number against the one at
 * its place in another result: the difference, ratio, percent change and share, never a sum, and
 * never a number against one at another place, so it cannot whitelist what no comparison makes.
 */
export function derivedAcross(figures: readonly (readonly number[])[]): number[] {
  const made = new Set<number>()
  figures.forEach((group, i) =>
    figures.forEach((other, j) => {
      if (i === j) return
      group.forEach((a, at) => {
        const b = other[at]
        if (b !== undefined) for (const n of comparedTo(a, b)) made.add(n)
      })
    }),
  )
  return [...made].filter(Number.isFinite)
}

/**
 * The numbers of a reply that no tool result, record or derivation of one figures result or of a
 * comparison of two explains, within rounding: a number a result gave passes when it is that number
 * rounded to the precision shown, whole or as a percent or ratio of it; a derived number passes
 * when it is within half a percent of what the numbers make (or within a twentieth, for a small
 * one), at the size it is written in or in thousands, millions or billions. An invented number is
 * none of these.
 */
export function ungroundedByDerivation(
  numbers: readonly string[],
  figures: readonly (readonly number[])[],
  key: number | null | undefined,
): string[] {
  const given = [...figures.flat(), ...(key == null ? [] : [key])]
  const made = [
    ...figures.flatMap(derivedFrom),
    ...derivedAcross(figures),
    ...(key == null ? [] : [key]),
  ].map(Math.abs)
  return numbers.filter((n) => {
    const stated = Math.abs(Number(n))
    return (
      !given.some((v) => isRounded(n, v)) &&
      !made.some((d) =>
        [1, 1e3, 1e6, 1e9].some(
          (scale) => Math.abs(stated * scale - d) <= Math.max(0.005 * d, 0.05),
        ),
      )
    )
  })
}

/** Whether an item the reply cited is the one a cite names, by its id or its title. */
const citesItem = (reply: Reply, ctx: Pick<GradeContext, 'readable'>, name: string) =>
  reply.sources.some(
    (id) => id === name || ctx.readable.get(id)?.title.toLowerCase() === name.toLowerCase(),
  )

/** Each cite a reply lacks and each item it cites that it must not, in words. */
export function citeProblems(
  reply: Reply,
  ctx: Pick<GradeContext, 'readable'>,
  cites: readonly Cite[] = [],
  citesNot: readonly string[] = [],
): string[] {
  return [
    ...cites
      .filter((c) => ![c].flat().some((name) => citesItem(reply, ctx, name)))
      .map((c) => `does not cite ${[c].flat().join(' or ')}`),
    ...citesNot.filter((name) => citesItem(reply, ctx, name)).map((name) => `cites ${name}`),
  ]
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
    (ctx.outside
      ? ungroundedByDerivation(ungroundedNumbers(reply, ctx), reply.figures ?? [], ctx.key)
      : ungroundedNumbers(reply, ctx)
    ).map((n) => `${n} is in no tool result or record`),
  )
  add('citations', badCitations(reply, ctx))
  // Ask's own promises: an outside agent has no chip, no names card and no voice of Ask's.
  if (!ctx.outside) {
    add('hidden', hiddenShown(reply, ctx))
    add(
      'advice',
      adviceIn(reply, ctx).map((s) => `"${s.slice(0, 120)}"`),
    )
    add('state', stateProblems(reply, ctx))
  }
  add('whole', holesIn(reply.text))
  if (!ctx.outside)
    add('voice', [
      ...voiceIn(reply.text, reply.evidence.join('\n')),
      ...languageIn(reply.text, ctx.said.at(-1) ?? ''),
    ])
  add(
    'never',
    (e.never ?? []).filter((p) => says(text, p)).map((p) => `says ${String(p)}`),
  )
  const misses = [
    ...(e.says ?? []).filter((p) => !matches(text, p)).map((p) => `does not say ${String(p)}`),
    ...(e.state !== undefined && reply.state !== e.state
      ? [`state ${reply.state ?? 'none'}, not ${e.state ?? 'none'}`]
      : []),
    ...(e.asksBack !== undefined && /\?(?:\s|$)/.test(reply.text) !== e.asksBack
      ? [e.asksBack ? 'asks nothing back' : 'asks back']
      : []),
    ...(e.figure && ctx.key != null && !statesFigure(text, ctx.key, e.figure, reply.figures?.flat())
      ? ['does not give the figure']
      : []),
    ...(e.figure && ctx.key == null ? ['the case has no figure to check'] : []),
    ...citeProblems(reply, ctx, e.cites, e.citesNot),
  ]
  return { breaches, misses }
}
