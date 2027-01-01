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

  It decides one thing: whether the words tell of a time that ended before the dates start. It never
  says which dates are right. A time named only to compare or in passing ("than in October", "agreed
  on 3 October"), a note about a definition or a rule, and a month or quarter that could be another
  one are left alone, and so is a text that also names a time its dates cover. The rules read shapes
  of sentences, so a rare one is read wrong: the hint stores nothing and holds nothing back.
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
  /** The days of that time. */
  period: Period
  /** The day the dates start. */
  starts: string
}

const any = (words: string) => new RegExp(`\\b(?:${words})\\b`)

/** A verb of what happened or changed. */
const PAST = any(
  [
    'was|were|had|did|came|found|went|got|gave|took|knew|saw|thought|left|held|kept|ran|won|lost|meant',
    'fell|rose|grew|shrank|sank|slid|broke|hit|sold|paid|sent|cost|cut|set|shut|put|made|built',
    'bought|brought|spent|dealt|began|became|stood|led|drew|threw|wore|froze|burst|[a-z]{2,}ed',
  ].join('|'),
)
/** How things are: "orders are down". */
const IS = 'is|are|am|be|has|have|do|does|might|could|would'
/** In the sentence that names the time, such words make it more than news: "had 12 and has 15 now". */
const TODAY = any(`${IS}|can|may|now|always|never|every|each|so far`)
/** How something is done: "orders are counted net". */
const IS_DONE = new RegExp(
  `\\b(?:is|are)(?: (?:not|now|only|also|always|never|[a-z]+ly))* ${PAST.source}`,
)
/** What something is or holds for: "A visit is one person on one day", "it applies to every store". */
const DEFINES =
  /^an? (?:[a-z]+ ){1,2}is (?:an?|one|the|any|when)\b|\b(?:appl(?:y|ies)|means?|includes?|excludes?)\b/
/** Words that start a rule: "from now on", "as of now", "from here on". */
const FROM_NOW =
  /\b(?:going forward|from (?:today|tomorrow)|(?:from|as of|starting|beginning) (?:now|here)(?: on)?)\b/
/** What is to be done: "stores must accept", "refunds will be paid"; "this should ..." is of the news. */
const MUST = new RegExp(
  `(?<!\\b(?:this|that|it) )\\b(?:(?:must|should|shall)\\b|will (?:[a-z]+ )?be ${PAST.source})`,
)
/**
 * What people settled, said, found out or worked out at a time, which names it in passing; and an
 * end, as what holds after it is for the dates after it.
 */
const SETTLED = any(
  [
    'agreed|decided|signed|approved|confirmed|discussed|requested|asked|chose|chosen|voted|met',
    'documented|noted|noticed|checked|reviewed|corrected|restated|updated|found|learned|discovered',
    'promised|told|said|wrote|written|printed|published|reported|announced|interviewed|apologi[sz]ed',
    'worked out|calculated|based|estimated|planned|expected|scheduled|ended|expired',
  ].join('|'),
)
/** A quarter that names a figure: "Q3 sales were"; in a title, any words on it. */
const FIGURE =
  '^ (?:[a-z]+ ){0,2}(?:sales|revenue|orders|returns|refunds|margins?|profits?|income|tickets?|baskets?|costs?|traffic|visits|visitors|conversion|rates?|volumes?|figures|numbers|totals?)'
const QUARTER_FIGURE = new RegExp(`${FIGURE} ${PAST.source}`)
const QUARTER_TITLE = new RegExp(
  `${FIGURE}(?:$|[.:,]| (?:(?:below|above|up|down|lower|higher|in|by)\\b|${PAST.source}))`,
)
/** A name before a quarter, as written: "Larchwood Q3 sales were", "Larchwood's Q3 sales were". */
const NAME =
  /^(?!(?:In|During|Throughout|Within|Since|From|Until|Till|By|For|At|On|After|Before|Between|Over|Through|Across|When|While|As|If|Because|And|But|So)\b)(?:\p{Lu}[\p{L}\p{N}&.'’-]* ){1,3}$/u
/**
 * What may come after a time that ends its thought: "fell in October because ...". Any other word
 * makes the time part of a longer name: "Gift cards sold in October expire after a year."
 */
const GOES_ON =
  /^(?:\s*(?:$|[.,;:!?()\u2013\u2014-])|['’]s\b|\s(?:and|or|but|because|since|as|so|when|while|after|before|although|though|due|by|on|at|in|for|from|to|with|without|under|over|during|between|alone|too|again|already|only|compared|versus|than|which|where|until|following|thanks|instead)\b)/

/** What comes before a time that is named only to compare. */
const COMPARED =
  /\b(?:than|as|like|unlike|versus|vs\.?|against|above|below|over|under|compared (?:with|to)|relative to|(?:up|down) (?:[\d.,]+ ?%? )?from)(?: (?:in|for|that of|those of|the|all of))*\s$/
/** "Orders were down on October" compares; "the tool was down on 5 November" doesn't. */
const DOWN_ON = /\b(?:up|down) (?:[\d.,]+ ?%? )?on\s$/
/** So is one a few words on: "than they had been in October", "the same happened in October". */
const COMPARED_TO =
  /\b(?:than|the same|those (?:we|you|they|it|of|from|seen)|(?:twice|double) the|(?:to|at|above|below|near) the levels?)\b[^,;:]*$|\b(?:as|like) [a-z]+ (?:was|were|did|had)(?: been)? in\s$/
/** What was done about the news, not the news: a result published after its quarter ended. */
const TOLD = /\b(?:published|reported|announced|posted|released|written)(?: (?:up|in|on|as of))*\s$/

/** The things with a month in their name: "the October release", "October price list". */
const THING =
  /^(?:['’]s\b| (?:(?:price|sales|reseller|store|product|test|new|old|first) )?(?:lists?|plans?|budgets?|forecasts?|targets?|campaigns?|polic(?:y|ies)|contracts?|agreements?|releases?|versions?|editions?|reports?|rules?|meetings?|surveys?|reviews?|decks?|catalogues?|collections?|files?|pages?)\b)/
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

/** A time the text tells of, as it names it. */
type Told = { period: Period; says: string }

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
function clauseAt(lower: string, { start, end }: NamedPeriod): string {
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
  return lower.slice(from, to)
}

/** Whether a sentence starts with the time, or with a name before its quarter. */
const startsIt = (sentence: string, { start, end }: NamedPeriod) =>
  !start || (/^q[1-4]\b/i.test(sentence.slice(start, end)) && NAME.test(sentence.slice(0, start)))

/** Whether the words say how things have been from a time on: "since October", "as of October". */
function fromThen(lower: string, { start, end }: NamedPeriod): boolean {
  const words = lower.slice(start, end)
  if (/ (?:to|until|till|through|and) /.test(words)) return false
  return (
    /^since /.test(words) || FROM_ON.test(lower.slice(0, start)) || (!start && /^from /.test(words))
  )
}

/**
 * Whether a time can be told for sure from its words: relative words and a missing year need the
 * day they were written, and a quarter or a fiscal year the workspace's calendar.
 */
function certain(words: string, input: DateFitInput): boolean {
  const start = input.fiscalYearStart
  if (/\d[/.]\d/.test(words)) return false
  if (FISCAL.test(words)) return start !== null
  // Q3 is another quarter on a fiscal calendar: nobody said which one is meant.
  const january = start?.month === 1 && start.day === 1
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
function saysOf(named: string, period: Period): string {
  const words = named.replace(/\.$/, '')
  if (!RELATIVE_TIME.test(words.toLowerCase()))
    return words.replace(/^(?:from|between|the|early|mid|late)\b/i, (word) => word.toLowerCase())
  const days = periodWords({ start: period.from, end: shiftDate(period.to, 1) })
  return `${words.toLowerCase()} (${days.replace(/^(?:in|on|from) /, '')})`
}

/** The longest text read, as it is read while a person types: a longer one is seldom about one time. */
const TEXT_MOST = 5_000
/** The longest sentence read: a longer one is no sentence, and is never sure. */
const SENTENCE_MOST = 600

/** A time as the words have it: where it is, what it says, and its days when they are sure. */
type Named = { claim: NamedPeriod; words: string; lead: string; period: Period | null }

/** Every time a sentence names, in order. */
function timesIn(sentence: string, input: DateFitInput, heading: boolean): Named[] {
  const lower = sentence.toLowerCase()
  const { written, fiscalYearStart } = input
  const named = (text: string) =>
    // With no day of writing, only a time with its year counts, and that needs no today.
    periodsNamed(text, written ?? input.validity.start, fiscalYearStart)
  return named(lower).map((claim) => {
    const words = lower.slice(claim.start, claim.end)
    const after = lower.slice(claim.end)
    // The time itself: "since October" starts in October, and "paid late in October" is paid late.
    const lead =
      /^(?:since|from|early in|mid in|late in) (?!.* (?:to|until|till|and) )/.exec(words)?.[0] ?? ''
    if (/^q[1-4]$/.test(words) && /^ [a-z]/.test(after) && startsIt(sentence, claim)) {
      const figure = (heading ? QUARTER_TITLE : QUARTER_FIGURE).test(after)
      const period =
        figure && written && fiscalYearStart ? fiscalQuarter(words, written, fiscalYearStart) : null
      return { claim, words, lead, period }
    }
    const period = lead ? named(words.slice(lead.length))[0]?.period : claim.period
    return { claim, words, lead, period: period && certain(words, input) ? period : null }
  })
}

/** Whether a sentence says how things are done or what they mean, not how they are or were. */
const practice = (lower: string) =>
  IS_DONE.test(lower) || (!PAST.test(lower) && (DEFINES.test(lower) || !any(IS).test(lower)))

/** Whether a sentence sets a rule for the reader that counts from now on. */
const ruleFromNow = (lower: string) =>
  FROM_NOW.test(lower) ||
  MUST.test(lower) ||
  (/\b(?:now|always|never)\b/.test(lower) && practice(lower))

/** Whether a sentence tells of a time; null when what it says of it can't be told for sure. */
function tells(
  sentence: string,
  { claim, words, period }: Named,
  heading: boolean,
  first: string,
): boolean | null {
  const lower = sentence.toLowerCase()
  const before = lower.slice(0, claim.start)
  const after = lower.slice(claim.end)
  if (COMPARED.test(before) || COMPARED_TO.test(before) || TOLD.test(before)) return false
  if (!period) return null
  if (/^(?:until|till|before|after|by|up to|around|about|circa|prior|later|beyond)\b/.test(words))
    return null
  const day = period.from === period.to
  if (DOWN_ON.test(before) && !day) return false
  if (THING.test(after) || RELATIVE.test(before)) return null
  const range = / (?:to|until|till|through|and) |[-\u2013\u2014]/.test(
    words.replace(/\d{4}-\d{2}(-\d{2})?/g, ''),
  )
  const opens = startsIt(sentence, claim)
  const placed =
    opens ||
    fromThen(lower, claim) ||
    /^(?:early|mid|late) in /.test(words) ||
    DURING.test(before) ||
    FIGURES_OF.test(before) ||
    (/(?:^|\s)on\s$/.test(before) && (day || range)) ||
    (/(?:^|\s)at\s$/.test(before) && /\b(?:start|beginning|end|close)\b/.test(words)) ||
    // "Orders fell last month", "on Black Friday, 27 November 2026".
    (RELATIVE_TIME.test(words) &&
      /[a-z] $/.test(before) &&
      !/\b(?:the|a|by|from|to|of|at|on)\s$/.test(before)) ||
    (day && /, $/.test(before)) ||
    (range && /^(?:between|from) /.test(words))
  if (!placed) return null
  if (fromThen(lower, claim)) return true
  // "The strike in October was followed by ..." is about what followed.
  const subject = opens ? '' : before.replace(/(?:^|\s)[a-z]+(?: all of)?\s$/, '')
  if (subject && !PAST.test(before) && !FIGURES_OF.test(before) && !heading) return null
  if (PAST.test(before) && !GOES_ON.test(after)) return null
  // A title such as "October orders" has no verb: the first sentence has it.
  const verb = heading && !PAST.test(lower) ? first : clauseAt(lower, claim)
  return PAST.test(verb) && !SETTLED.test(verb) ? true : null
}

/**
 * The time a note's words tell of, when its dates start only after it; null when the dates fit, or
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
  let told: Told | null = null
  for (const [i, sentence] of [...title, ...body].entries()) {
    const heading = i < title.length
    const lower = sentence.toLowerCase()
    if (lower.length !== sentence.length || sentence.length > SENTENCE_MOST) return null
    if (ruleFromNow(lower)) return null
    const times = timesIn(sentence, input, heading)
    // What follows the news says more of it, unless it names a time the dates may be for.
    if (!told && !times.length && (heading ? IS_DONE.test(lower) : practice(lower))) return null
    if (!told && times.length && !times.some(({ claim }) => fromThen(lower, claim))) {
      // "May" and "in March" are no verbs.
      let rest = lower
      for (const { claim } of times)
        rest =
          rest.slice(0, claim.start) + '#'.repeat(claim.end - claim.start) + rest.slice(claim.end)
      if (TODAY.test(rest) || (!heading && !PAST.test(rest))) return null
    }
    for (const time of times) {
      if (told) {
        if (!time.period || time.period.to >= starts) return null
        // After news of October, "until February" is the February to come.
        if (/^(?:until|till|by)\b/.test(time.words) && time.period.to < told.period.from)
          return null
        continue
      }
      const is = tells(sentence, time, heading, body[0]?.toLowerCase() ?? '')
      if (is === null) return null
      if (!is) continue
      const period = time.period!
      if (period.to >= starts) return null
      const { claim, lead } = time
      told = { period, says: saysOf(sentence.slice(claim.start + lead.length, claim.end), period) }
    }
  }
  return told && { ...told, starts }
}

/** The day of a hint, with its year only when the year is not plain from the time it names. */
const startWords = ({ period, starts }: DateMisfit) =>
  period.from.slice(0, 4) === starts.slice(0, 4)
    ? longDayWords(starts).replace(/ \d{4}$/, '')
    : longDayWords(starts)

/** The hint to the person who writes: "This says October, but your dates start on 30 December." */
export const misfitWords = (misfit: DateMisfit, whose: 'your' | 'its' = 'your') =>
  `This says ${misfit.says}, but ${whose} dates start on ${startWords(misfit)}.`
