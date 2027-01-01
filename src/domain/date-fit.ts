import {
  longDayWords,
  periodsNamed,
  periodWords,
  type FiscalYearStart,
  type NamedPeriod,
  type Period,
} from './dates.ts'
import type { ItemKind } from './item.ts'
import { anyDate, shiftDate, type DateWindow } from './validity.ts'

/*
  Whether a note's dates start after the time its words speak of: "Orders fell in October", dated
  from 30 December, is never found by a question about October. Plain rules, no model. The editor
  says it beside When, the review says it to the owner, and an import and an agent's draft get it in
  their answer.

  A wrong hint costs more than a missing one, so every rule here is a reason to stay silent. There
  is a hint only when the words say that something was so at a named time, that time is the one
  thing they are about, and it ended before the dates start. Words that may mean otherwise are left
  alone: a time named to compare or in passing ("than in October", "agreed on 3 October"), a rule
  that counts from now on, a plan, a month or quarter that could be another one, and two times that
  are not one inside the other.
*/

export type DateFitInput = {
  title: string
  /** The words as agents read them, with no markup. */
  text: string
  validity: DateWindow
  kind?: ItemKind | undefined
  /**
   * The day the words were written, which "last month" and a month without a year count from. Null
   * when nobody knows it: then only a time with its year is read.
   */
  written: string | null
  /** The day the dates are chosen on, when the words may be from an earlier day. */
  today?: string
  /** The workspace's fiscal calendar; null until it sets one, and then fiscal words are not read. */
  fiscalYearStart: FiscalYearStart | null
}

export type DateMisfit = {
  /** The time the words speak of, as they name it: "October", "last month (November 2026)". */
  says: string
  /** The days of that time. An `until` of null is a time that goes on: "since October". */
  speaksOf: { from: string; until: string | null }
  /** The day the dates start. */
  starts: string
}

const any = (words: string) => new RegExp(`\\b(?:${words})\\b`)

/** Words of a rule that counts from now on, a habit, a plan or a state of today: no hint at all. */
const STANDING = any(
  [
    'from now on|going forward|from today|from tomorrow|from then on|since then|until then|ever since',
    'now|nowadays|still|currently|at present|no longer|any ?more|to this day|so far|by now',
    'always|never|every|each|whenever|usually|normally|typically|generally|often|sometimes',
    'must|should|shall|will|planned|expected|scheduled|upcoming|proposed',
  ].join('|'),
)
/** A verb about today: the sentence says how things are, not what happened. */
const IS = 'is|are|am|has|have|does|do|can|may|might|could|would'
const PRESENT = any(
  [
    IS,
    'appl(?:y|ies)|allows?|counts?|includes?|excludes?|contains?|shows?|means?|uses?|needs?|gets?',
    'starts?|begins?|ends?|goes|comes|runs?|moves?|opens?|closes?|takes?|stays?|remains?|holds?',
    'covers?|assumes?|says?|accepts?|leaves?|becomes?|follows?|works?',
  ].join('|'),
)
/** In a title "start" and "counts" are as often nouns: only these say how things are. */
const TITLE_PRESENT = any(IS)
/**
 * Verbs of what was so during a time: how a figure moved, what failed, how something was counted.
 * Only these make a time the days a note is about.
 */
const HAPPENED = any(
  [
    'was|were|had|fell|rose|grew|shrank|sank|slid|dropped|dipped|peaked|doubled|tripled|halved',
    'jumped|spiked|surged|slowed|slumped|climbed|increased|decreased|declined|improved|worsened',
    'recovered|failed|crashed|broke|stopped|lifted|pushed|pulled|hit|delayed|lost|missed|skipped',
    'waited|lasted|ran (?:out|late|low)|sold|shipped|arrived|counted|booked|tracked|recorded',
    'charged|loaded|paid|sent|included|affected|caused|cost|went (?:missing|bankrupt|down|up)',
  ].join('|'),
)
/** Verbs of a change that lasts, so its time goes on: "renamed in September". */
const LASTING = any(
  'switched|replaced|renamed|rebranded|introduced|launched|opened|started|began|merged|migrated|moved (?:to|into|over)|went (?:live|into force|into effect)|came into (?:force|effect)|took effect',
)
/** The first verb of a part of a sentence, which its time belongs to; `lasting` when it lasts. */
const FIRST_VERB = new RegExp(
  `(?:\\b(?:was|were|had) (?:(?:been|[a-z]+ly) )*)?(?<lasting>${LASTING.source})|(?<happened>${HAPPENED.source})|\\b[a-z]{2,}ed\\b`,
)
/** What happened as something began is no change that lasts: "orders fell and we launched". */
const MOVED = new RegExp(`(?!\\b(?:was|were|had)\\b)${HAPPENED.source}`)
/** "Began to recover" says how something went, and what began, as a strike does, seldom lasts. */
const BEGAN_TO = /\b(?:began|started (?:to|[a-z]+ing))\b/
/** Words that say a change was over, or of a thing that is over by itself, as a strike is. */
const ENDED = any(
  [
    'lasted|ended|finished|failed|over|closed|shut|cancelled|canceled|paused|stopped|dropped|scrapped',
    'removed|eased|solved|fixed|resolved|repaired|mended|withdrawn|withdrew|reversed|reverted|undone|rolled (?:[a-z]+ )?back|went back|switched back|taken down',
    'brief(?:ly)?|temporar(?:y|ily)|short-lived|one-off|again|until',
    '(?:\\d+|an?|one|two|three|four|five|six|seven|eight|nine|ten|few|several)[ -](?:hour|day|week|month)s?',
    'strikes?|sale|campaigns?|trials?|pilots?|pop-ups?|promotions?|offers?|tests?|experiments?|outages?',
    'storms?|floods?|heat ?waves?|wars?|delays?|repairs|renovations?|season|contest|competition',
  ].join('|'),
)
/** What came after the news, in a sentence of its own: "They recovered in November." */
const AFTERWARDS = any(
  'recovered|fixed|repaired|mended|solved|resolved|restored|resumed|reopened|caught up|(?:back|returned|went back) to normal|normal again',
)
/** A sentence of how things are done makes the note about that, whatever happened before it. */
const RULE =
  /\b(?:can|may|(?:is|are) (?!caused|explained|expected|linked|related)(?:(?:not|only|also|[a-z]+ly) )*[a-z]+(?:ed|en)|appl(?:y|ies)|allows?|counts?|includes?|excludes?|contains?|means?|uses?|needs?|gets?|starts?|begins?|ends?|goes|runs?|opens?|closes?|takes?|covers?|assumes?|accepts?|leaves?|follows?)\b/
/** A quarter that names a figure: "Q3 sales were", "Q2 gross margin included"; in a title, any words on it. */
const FIGURE =
  '^ (?:[a-z]+ ){0,2}(?:sales|revenue|orders|returns|refunds|margins?|profits?|income|tickets?|baskets?|costs?|traffic|visits|visitors|conversion|rates?|volumes?|figures|numbers|totals?)'
const QUARTER_FIGURE = new RegExp(`${FIGURE} ${HAPPENED.source}`)
const QUARTER_TITLE = new RegExp(
  `${FIGURE}(?:$|[.:,]| (?:(?:was|were|below|above|up|down|lower|higher|in|by)\\b|${HAPPENED.source}))`,
)
/**
 * Verbs of a change that may have lasted or not ("raised", "closed"), and of what people settled or
 * found out at a time, which is seldom the time the note is about: "In October we agreed ...".
 */
const EITHER = any(
  [
    'raised|lowered|reduced|cut|set|capped|shut|moved(?! (?:to|into|over))|built|created|added',
    'removed|bought|acquired|appointed|joined|left(?! out)|ended|finished|completed|tested|changed',
    'agreed|decided|signed|approved|confirmed|discussed|requested|asked|chose|chosen|proposed',
    'founded|hired|written|wrote|documented|noted|noticed|checked|reviewed|corrected|updated',
    'found|learned|discovered|promised|voted|met|told|printed|made|back|(?:was|were) (?:opened|first|last)|stopped [a-z]+ing|for good|forever|permanently',
    '(?:team|company|staff|group|chain|network|department) (?:grew|shrank|doubled|halved)',
  ].join('|'),
)
/**
 * What was done to something while a time lasted, or went wrong in it. Any other "was ...ed" is an
 * act of that time, such as "staff were trained", and the note is about what came of it.
 */
const DONE = new Set(
  [
    'closed delayed missed skipped lost hit flooded counted booked tracked recorded logged charged',
    'loaded paid sent shipped delivered given affected caused left stopped paused blocked cancelled',
    'interrupted duplicated doubled tripled halved overstated understated inflated',
  ].flatMap((words) => words.split(' ')),
)
const DONE_TO = /\b(?:was|were|been) (?:(?:not|also|all|only|again|twice|[a-z]+ly) )*([a-z]+)\b/g
const PARTICIPLE =
  /(?:ed|wn|orn|oken|osen|itten|idden|olen|ozen|aken|iven|built|bought|brought|caught|taught|sought|sold|told|held|found|bound|wound|ground|set|put|cut|shut|split|spread|shed|let|hung|dug|fed|led|laid|paid|sent|lent|bent|spent|dealt|swept|struck|stuck|won|begun|run|seen|done|made|read|lit|rid|sung|sunk|shrunk|shot|eaten|beaten|fallen|fought)$/
/** Whether words say something was done that is no state of its time. */
const acted = (words: string) =>
  [...words.matchAll(DONE_TO)].some(
    ([, done]) =>
      PARTICIPLE.test(done!) && !DONE.has(done!) && !LASTING.test(done!) && done !== 'down',
  )
/** "The outlet closed in May" may be for good; "was closed in May" is how it was in May. */
const CLOSED = /(?<!\b(?:was|were|been|stayed|kept) )\bclosed\b/
/** So may what "stopped in May", or was stopped by a rule on one day. */
const STOPPED = /(?<!\b(?:was|were|been) )\bstopped\b(?! (?:in|on|at|from|last)\b)/
/** A sentence about the past has one of these; one without says how things are: "Stores close at six." */
const PAST =
  /\b(?:did|came|went|got|gave|took|knew|saw|thought|left|held|kept|ran|won|meant|dealt|built|spent|made|put|cut|set|[a-z]{2,}ed)\b/
/**
 * What may come after a time that ends its thought: "fell in October because ...". Any other word
 * makes the time part of a longer name: "Gift cards sold in October expire after a year."
 */
const GOES_ON =
  /^(?:\s*(?:$|[.,;:!?()\u2013\u2014-])|['’]s\b|\s(?:and|or|but|because|since|as|so|when|while|after|before|although|though|due|by|on|at|in|for|from|to|with|without|under|over|during|between|alone|too|again|already|only|compared|versus|than|which|where|until|following|thanks|instead)\b)/
/** Things people do on any day: news about a time only when something was off with them. */
const ACT = any(
  'sent|paid|shipped|loaded|delivered|given|gave|arrived|(?<!units )sold|left|paused|included',
)
const OFF =
  /\b(?:twice|double|late|later|early|slow(?:ly)?|wrong(?:ly)?|not|never|no|missing|only|half|instead|without|mistake|error|loss|fewer|more|less|than|because|due|out|paused|gone|one-off)\b|n['’]t\b|\d/
const VERB = new RegExp(`${HAPPENED.source}|${LASTING.source}`)
/** A level somebody sets stays where it was moved to: "The rent went up in October." */
const SET_LEVEL =
  /\b(?:prices?|rents?|wages?|salar(?:y|ies)|pay|fees?|discounts?|tariffs?|tax(?:es)?|vat|budgets?|targets?|limits?|bonus(?:es)?|commissions?)(?: [a-z]+){0,3} (?:rose|grew|fell|dropped|went (?:up|down)|increased|decreased|doubled|tripled|halved|climbed|jumped)\b/
/** What people did to something, as "we dropped free shipping", may last too. */
const WE_CHANGED =
  /\b(?:we|they|management|the (?:team|board|company|owners?)) (?:dropped|stopped|lifted|increased|decreased|pushed|pulled|broke|delayed|improved)\b/

/** What comes before a time that is named only to compare. */
const COMPARED =
  /\b(?:than|as|like|unlike|versus|vs\.?|against|above|below|over|under|compared (?:with|to)|relative to|(?:up|down) (?:[\d.,]+ ?%? )?from)(?: (?:in|for|that of|those of|the|all of))*\s$/
/** "Orders were down on October" compares; "the tool was down on 5 November" doesn't. */
const DOWN_ON = /\b(?:up|down) (?:[\d.,]+ ?%? )?on\s$/
/** "Higher than they had been in October." */
const THAN = /\bthan\b[^,;:]*$/
/** What was done about the news, not the news: a result published after its quarter ended. */
const TOLD = /\b(?:published|reported|announced|posted|released|written)(?: (?:up|in|on|as of))*\s$/

/** The things with a month in their name: "the October release", "October price list". */
const THING =
  /^(?:['’]s\b| (?:(?:price|sales|reseller|store|product|test|new|old|first) )?(?:lists?|plans?|budgets?|forecasts?|targets?|campaigns?|polic(?:y|ies)|contracts?|agreements?|releases?|versions?|editions?|reports?|rules?|meetings?|surveys?|reviews?|decks?|catalogues?|collections?|files?|pages?)\b)/
/** A sentence that says what the news is not: "It is not a trend." */
const DENIAL = /^(?:(?:this|that|it|the \w+) (?:is|does|do)|do)(?: not|n['’]t)\b/
/** A word before the time that makes the sentence about something else than that time. */
const RELATIVE =
  /\b(?:who|whom|whose|which|that|what|where|if|when|unless|until|till|before|after)\b/
const DURING = /(?:^|\s)(?:in|during|throughout|within|across|over|through)(?: all of)?\s$/
/** The figures of a time: "Revenue for October was booked twice", "Orders in October fell". */
const FIGURES_OF =
  /^(?:the )?(?:figures?|numbers?|totals?|data|orders|sales|revenue|returns|refunds|margins?|costs?|traffic) (?:for|in|during)\s$/
const FROM_ON =
  /(?:^|\s)(?:as of|as from|effective|effective from|starting|starting in|beginning)\s$/
/** Words that split a sentence into what happened and why: the time belongs to its own part. */
const JOINS = /, as\b|: |\b(?:because|since|so|when|while|after|although|though|but|and then)\b/g
const RELATIVE_TIME =
  /\b(?:last|this|next|past|previous|recent|yesterday|today|tomorrow|ago|fortnight|weekend|earlier|later|before last|to date|ytd|mtd|qtd|wtd)\b/
const YEAR = /\b(?:19|20)\d{2}\b/
const FISCAL = /\b(?:fy ?'?\d{2,4}|fiscal|financial)\b/

/** A time a sentence speaks of; `open` when it goes on from there: "since October". */
type Time = { period: Period; says: string; open: boolean }
/** A sentence: the times it speaks of, and its words without any time, to read its verbs in. */
type Sentence = { about: Time[]; rest: string }

/** The sentences of a text: a line, or up to a full stop before the next one. */
const sentencesOf = (text: string) =>
  text
    .split(/\n+|(?<=[.!?])\s+(?=\S)/)
    .map((sentence) => sentence.replace(/\s+/g, ' ').trim())
    .filter(Boolean)

/**
 * The part of a sentence a time belongs to. A colon parts what happened from why, and not a time
 * from what happened in it, as "August 2026: orders fell" does.
 */
function clauseAt(lower: string, { start, end }: NamedPeriod): [from: number, to: number] {
  const happened = /\b(?:was|were|had|fell|rose|[a-z]{2,}ed)\b/.exec(lower)?.index ?? lower.length
  let [from, to] = [0, lower.length]
  for (const join of lower.matchAll(JOINS)) {
    if (join[0] === ': ' && join.index < happened) continue
    const after = join.index + join[0].length
    if (after <= start) from = after
    else if (join.index >= end) {
      to = join.index
      break
    }
  }
  return [from, to]
}

/**
 * Whether what is said of a time lasts from then on; null when that can't be told. A lasting verb
 * after another one, as in "orders fell in October, then began to recover", is not about the time.
 */
function lastsFrom(before: string, after: string): boolean | null {
  const clause = before + after
  if (!LASTING.test(clause)) return false
  const first = FIRST_VERB.exec(clause)!
  if (first.groups!.lasting)
    return BEGAN_TO.test(clause) || MOVED.test(clause.slice(first.index + first[0].length))
      ? null
      : true
  const moved = !!first.groups!.happened && !LASTING.test(before) && VERB.test(before)
  return moved && (MOVED.test(before) || BEGAN_TO.test(after)) ? false : null
}

/**
 * Whether a time can be told for sure from its words: relative words and a missing year need the
 * day they were written, and a quarter or a fiscal year the workspace's calendar.
 */
function certain(words: string, input: DateFitInput): boolean {
  const start = input.fiscalYearStart
  if (/\d[/.]\d/.test(words)) return false
  if (FISCAL.test(words)) return start !== null
  // Q3 is another quarter on a fiscal calendar, and nobody said which one is meant.
  const january = !start || (start.month === 1 && start.day === 1)
  if (/\b(?:q[1-4]|h[12]|quarter|half)\b/.test(words) && !january) return false
  return YEAR.test(words) || input.written !== null
}

/**
 * The days of a quarter with no year on the workspace's fiscal calendar: the latest that started.
 */
function fiscalQuarter(quarter: string, written: string, start: FiscalYearStart): Period | null {
  const year = Number(written.slice(0, 4))
  for (const named of [year + 1, year, year - 1]) {
    const period = periodsNamed(`${quarter} fy${named}`, written, start)[0]?.period
    if (period && period.from <= written) return period
  }
  return null
}

/** The time as the words name it, with what a relative one means: "last month (November 2026)". */
function saysOf(words: string, period: Period): string {
  if (!RELATIVE_TIME.test(words.toLowerCase()))
    return words.replace(/^(?:from|between|the|early|mid|late)\b/i, (word) => word.toLowerCase())
  const days = periodWords({ start: period.from, end: shiftDate(period.to, 1) })
  return `${words.toLowerCase()} (${days.replace(/^(?:in|on|from) /, '')})`
}

/** The longest text read, as it is read while a person types: a longer one is seldom about one time. */
const TEXT_MOST = 5_000
/** The longest sentence read: a longer one is no sentence, and is never sure. */
const SENTENCE_MOST = 600

/** One sentence, read; null when it names a time that can't be told for sure. */
function readSentence(
  sentence: string,
  input: DateFitInput,
  heading: boolean,
  first: string,
): Sentence | null {
  const lower = sentence.toLowerCase()
  if (lower.length !== sentence.length) return null
  const about: Time[] = []
  const named = (text: string) =>
    // With no day of writing, only a time with its year counts, and that needs no today.
    periodsNamed(text, input.written ?? input.validity.start, input.fiscalYearStart)
  let rest = lower
  for (const claim of named(lower)) {
    const words = lower.slice(claim.start, claim.end)
    const before = lower.slice(0, claim.start)
    const after = lower.slice(claim.end)
    // "May" and "in March" are no verbs.
    rest = rest.slice(0, claim.start) + '#'.repeat(claim.end - claim.start) + rest.slice(claim.end)
    if (COMPARED.test(before) || THAN.test(before) || TOLD.test(before)) continue
    const quarter = !before && /^q[1-4]$/.test(words) && /^ [a-z]/.test(after)
    if (quarter && !(heading ? QUARTER_TITLE : QUARTER_FIGURE).test(after)) return null
    const fiscal =
      quarter && input.fiscalYearStart && input.written
        ? fiscalQuarter(words, input.written, input.fiscalYearStart)
        : null
    if (quarter ? !fiscal : !claim.period || !certain(words, input)) return null
    const period = fiscal ?? claim.period!
    if (/^(?:until|till|before|after|by|up to|around|about|circa|prior|later|beyond)\b/.test(words))
      return null
    if (DOWN_ON.test(before) && period.from !== period.to) continue
    if (THING.test(after) || RELATIVE.test(before)) return null
    const range = / (?:to|until|till|through|and) |[-\u2013\u2014]/.test(
      words.replace(/\d{4}-\d{2}(-\d{2})?/g, ''),
    )
    const since = !range && /^since /.test(words)
    const fromOn = !range && (FROM_ON.test(before) || (/^from /.test(words) && !before))
    const relative = RELATIVE_TIME.test(words)
    const day = period.from === period.to
    const placed =
      since ||
      fromOn ||
      // "October orders fell", "Last month deliveries were late", "August 2026: ..."
      !before ||
      /^(?:early|mid|late) in /.test(words) ||
      DURING.test(before) ||
      FIGURES_OF.test(before) ||
      (/(?:^|\s)on\s$/.test(before) && (day || range)) ||
      (/(?:^|\s)at\s$/.test(before) && /\b(?:start|beginning|end|close)\b/.test(words)) ||
      // "Orders fell last month", "on Black Friday, 27 November 2026".
      (relative && /[a-z] $/.test(before) && !/\b(?:the|a|by|from|to|of|at|on)\s$/.test(before)) ||
      (day && /, $/.test(before)) ||
      (range && /^(?:between|from) /.test(words))
    if (!placed) return null
    // The time itself: "since October" starts in October, and "paid late in October" is paid late.
    const lead = /^(?:since|from|early in|mid in|late in) (?!.* (?:to|until|till|and) )/.exec(words)
    const own = lead ? named(words.slice(lead[0].length))[0]?.period : period
    if (!own) return null
    const [from, to] = clauseAt(lower, claim)
    const starts = since || fromOn
    // A title such as "October orders" has no verb: the first sentence has it.
    const elsewhere = heading && !VERB.test(lower)
    const verb = elsewhere ? first : lower.slice(from, to)
    const lasts =
      !range &&
      (elsewhere
        ? lastsFrom(first, '')
        : lastsFrom(lower.slice(from, claim.start), lower.slice(claim.end, to)))
    // "Orders fell when the store opened in October" is about the orders.
    if (lasts === null || (lasts && VERB.test(lower.slice(0, from)))) return null
    if (!starts) {
      // "The strike in October was followed by ..." is about what followed.
      const subject = before.replace(/(?:^|\s)[a-z]+(?: all of)?\s$/, '')
      if (subject && !VERB.test(before) && !FIGURES_OF.test(before) && !heading) return null
      if (VERB.test(before) && !GOES_ON.test(after)) return null
      if (ACT.test(verb) && !OFF.test(verb.replace(words, lead?.[0] ?? ''))) return null
      if (/\bsent (?:out )?to\b/.test(verb)) return null
      if (
        acted(verb) ||
        EITHER.test(verb) ||
        CLOSED.test(verb) ||
        WE_CHANGED.test(verb) ||
        SET_LEVEL.test(verb)
      )
        return null
      if (/\bstopped\b/.test(verb) && (day || !STOPPED.test(verb))) return null
      if (!lasts && !HAPPENED.test(verb)) return null
    }
    about.push({
      period: own,
      says: saysOf(sentence.slice(claim.start + (lead?.[0].length ?? 0), claim.end), own),
      open: starts || lasts,
    })
  }
  return { about, rest }
}

/** Whether a sentence only tells what came after the news, before the dates start. */
function cameAfter(lower: string, happened: string, input: DateFitInput): boolean {
  if (!AFTERWARDS.test(lower) || input.written === null) return false
  const named = periodsNamed(lower, input.written, input.fiscalYearStart)
  return (
    named.length > 0 &&
    named.every(
      ({ start, end, period }) =>
        period &&
        certain(lower.slice(start, end), input) &&
        period.from > happened &&
        period.to < input.validity.start,
    )
  )
}

/**
 * The time a note's words speak of, when its dates start only after it; null when the dates fit, or
 * when that can't be told for sure.
 */
export function dateMisfit(input: DateFitInput): DateMisfit | null {
  const { validity, written, kind } = input
  const chosen = input.today ?? written
  const starts = validity.start
  // Always, a way to investigate and a driver have no time of their own; dates that start later
  // than the day they were chosen on are for what is to come.
  if (starts <= anyDate.start || kind === 'guide' || kind === 'driver') return null
  if (chosen && starts > chosen) return null
  if (input.text.length > TEXT_MOST) return null
  const title = sentencesOf(input.title)
  const body = sentencesOf(input.text)
  const about: Time[] = []
  /** The last day of what happened, once a sentence says it: what follows may say more of it. */
  let happened: string | null = null
  for (const [i, words] of [...title, ...body].entries()) {
    const heading = i < title.length
    if (words.length > SENTENCE_MOST || STANDING.test(words.toLowerCase())) return null
    if (happened && cameAfter(words.toLowerCase(), happened, input)) continue
    const sentence = readSentence(words, input, heading, body[0]?.toLowerCase() ?? '')
    if (!sentence) return null
    // A rule beside the time makes the note about the rule, and the time an example of it.
    const goesOn = sentence.about.length > 0 && sentence.about.every((time) => time.open)
    const told = happened !== null && !sentence.about.length && !RULE.test(sentence.rest)
    const today = heading ? TITLE_PRESENT : PRESENT
    if (!told && today.test(sentence.rest) && !goesOn && !DENIAL.test(sentence.rest)) return null
    if (
      !heading &&
      !told &&
      !goesOn &&
      !PAST.test(sentence.rest) &&
      !VERB.test(sentence.rest) &&
      !DENIAL.test(sentence.rest)
    )
      return null
    about.push(...sentence.about)
    const ended = sentence.about.find((time) => !time.open)
    if (ended && (!heading || HAPPENED.test(words.toLowerCase()))) happened ??= ended.period.to
  }
  // A time that goes on beside one that ended, or beside words that it was over, has no sure end.
  if (about.some((time) => time.open)) {
    if (!about.every((time) => time.open)) return null
    if (ENDED.test(`${input.title}\n${input.text}`.toLowerCase())) return null
  }
  // The one time all the others are in: a day of the month the note is about. Of two that go on,
  // "since mid September" and "since 15 September", the one that says it closest.
  const within = (a: Time, b: Time) => a.period.from <= b.period.from && b.period.to <= a.period.to
  const widest = about.find((a) => about.every((b) => within(a, b)))
  const time = about.every((a) => a.open)
    ? (about.find((a) => widest && about.every((b) => within(b, a))) ?? null)
    : widest
  if (!time || time.period.to >= starts) return null
  return {
    says: time.says,
    speaksOf: { from: time.period.from, until: time.open ? null : time.period.to },
    starts,
  }
}

/** The day of a hint, with its year only when the year is not plain from the time it names. */
const startWords = ({ speaksOf, starts }: DateMisfit) =>
  speaksOf.from.slice(0, 4) === starts.slice(0, 4)
    ? longDayWords(starts).replace(/ \d{4}$/, '')
    : longDayWords(starts)

/** The hint to the person who writes: "This says October, but your dates start on 30 December." */
export const misfitWords = (misfit: DateMisfit, whose: 'your' | 'its' = 'your') =>
  `This says ${misfit.says}, but ${whose} dates start on ${startWords(misfit)}.`
