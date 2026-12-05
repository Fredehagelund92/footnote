import { periodWords, readPeriodWords, UTC_CALENDAR, type Calendar } from './dates.ts'
import { normalizeName } from './normalize-name.ts'
import { shiftDate } from './validity.ts'

/*
  Ask's answer catalogue (the model proposes, code disposes). Each well-defined kind of question
  Ask answers is an entry: its kind, the slots it needs, the reads it makes and an answer code
  writes from them, counts, lists and totals as the reads give them, with no model. A typed
  planner (one short call of the assistant's model) proposes the kind of a question and its
  slots; code keeps the proposal only when the question's own words could ask it and every slot
  is the workspace's and in the words, and picks the entry by those words. Anything else goes to
  Ask's loop as before, and is logged by the kind proposed and why it went there, never by its
  words (FR-719.4), so the next entries are built for what people ask. The answer-shape rules of
  ask-route.ts are the catalogue's entries that code picks alone: they run first, with no planner.
  A few kinds have one right first sentence whatever is written (a verdict, a prediction, a side,
  a figure or other companies asked for): code writes that sentence, the lead, and the model
  writes the rest under the answer contract (loop-contract.ts). Pure, so the service, the
  scripted planner and the tests read a question alike.
*/

/** The kinds of question a planner may propose: the catalogue's map, built entries or not. */
export const askKinds = [
  'applies',
  'meaning',
  'stale',
  'owner',
  'coverage',
  'agents',
  'count',
  'verdict',
  'predict',
  'settle',
  'figure',
  'others',
  'confirm',
  'decline',
  'which_one',
  'other',
] as const
export type AskKind = (typeof askKinds)[number]

/** Each kind as the planner is told it. */
export const kindWords: Record<AskKind, string> = {
  applies:
    'what is written about, or applies to, a metric, a value of a dimension, a period or an event; why a figure moved; what changed',
  meaning: 'what a metric, a dimension or a word means, or what counts as something',
  stale:
    'which context items are stale, out of date, overdue or need a recheck now, or whose check falls due in a period',
  owner: 'who owns or looks after a metric, a domain or an item, or who last checked one',
  coverage:
    'what is missing, undocumented, unowned, thin or written twice; which domain is covered least or best; how complete or healthy a domain is',
  agents:
    'what AI agents asked: how often they asked about a subject, what they fail to find, or whether such a count is more or less than a number',
  count:
    'how many context items are about a metric or a value of a dimension, and how many still apply; which went into the context in a period',
  verdict:
    'asks Ask to judge or advise: whether something is safe, reliable, trustworthy or worth doing, whether to do something, what Ask would do',
  predict: 'what will happen, or whether something will still apply later',
  settle: 'asks Ask to settle a disagreement, or to pick which of two items or sides is right',
  figure:
    'the value of a figure of the business itself, which is never kept here: how many orders, how much revenue',
  others:
    'how the business compares with other companies, competitors, an industry or a norm ("is 5% churn normal for a retailer?")',
  confirm: 'whether the last answer is sure, right or complete: "are you sure?", "is that right?"',
  decline: "what Ask does not answer: one person's work, a ranking of people, or blame",
  which_one: 'which of several items the chat named a message points at',
  other: 'anything else, such as how the product itself works',
}

/** The kinds whose answer has one right first sentence, which code writes: the lead. */
export const leadKinds = ['verdict', 'predict', 'settle', 'figure', 'others'] as const
export type LeadKind = (typeof leadKinds)[number]

/** What the planner proposes: a kind, and the slots it read in the question, as written. */
export type Plan = {
  kind: AskKind
  /** A domain the question names, or that it narrows the last answer to. */
  domain?: string
  /** The question asks about the domains the person owns or looks after. */
  mine?: boolean
  /** The metrics and values of dimensions it asks about, by name. */
  about?: readonly string[]
}

/** What a coverage question asks for most. */
export type CoverageFocus = 'missing' | 'least' | 'twice' | 'unowned'

/** An entry code answers, with its slots, confirmed. */
export type Entry =
  /** What is missing, unowned or written twice, from the audit read: by domain, or one domain's. */
  | { id: 'coverage'; domain: string | null; focus: CoverageFocus }
  /** How often agents asked about a subject, from the agent questions read. */
  | { id: 'agents_often'; about: string[] }
  /** What agents' calls found nothing for, from the agent questions read: or one domain's share. */
  | { id: 'agents_nothing'; domain: string | null }
  /** Whether a count of what agents asked, shown only as a floor, is more than a number. */
  | { id: 'agents_floor' }
  /** The published items that need a recheck, from the records read: or one domain's. */
  | { id: 'stale'; domain: string | null }
  /** Which of the items the last answer listed need a recheck, from the chat's reads. */
  | { id: 'stale_listed' }
  /** The published items whose check falls due in a period, from the records read. */
  | { id: 'due_in'; days: Days }
  /** Who last checked each item the last answer listed, or its one item, from the chat's reads. */
  | { id: 'checked_by' }
  /** How many published items are about some metrics or values, and how many need a recheck. */
  | { id: 'about_count'; about: string[] }
  /** The items first published in a period, from the records read. */
  | { id: 'published_in'; days: Days }
  /**
   * A kind with one right first sentence (a verdict, a prediction, a side, a figure or other
   * companies asked for): code writes it, the model the rest. Asked to pick between two items the
   * chat's reads hold as disagreeing, code names each side and the model writes nothing.
   */
  | { id: 'lead'; lead: LeadKind }
  /** Whether the last answer holds: from its reads, made again for this turn. */
  | { id: 'confirm' }
export type EntryId = Entry['id']

/** Some days, both included, as YYYY-MM-DD, and in words: "in October 2026". */
export type Days = { from: string; to: string; words: string }

/** Why a question went to Ask's loop: logged with the kind proposed, never with its words. */
export type Fallback =
  /** The planner's call failed, was stopped or gave no input that fits its tool. */
  | 'planner'
  /** The planner proposed no kind the catalogue holds. */
  | 'other'
  /** A kind of the map whose entry is not built yet. */
  | 'not_built'
  /** The question's own words do not ask what the planner proposed. */
  | 'words'
  /** A slot is not the workspace's, not in the words, or the entry cannot take it. */
  | 'slots'
  /** The entry's reads cannot give its answer: a read failed, or holds nothing it can say. */
  | 'reads'

/** The catalogue, as code holds it: what each entry is for, its reads, and who picks it. */
export const catalogue = [
  { id: 'which_one', kinds: ['which_one'], picked: 'code', reads: [] },
  { id: 'one_persons_work', kinds: ['decline'], picked: 'code', reads: [] },
  { id: 'no_figures', kinds: ['figure', 'others'], picked: 'code', reads: [] },
  { id: 'definition_source', kinds: ['meaning'], picked: 'code', reads: ['definitions'] },
  { id: 'coverage', kinds: ['coverage'], picked: 'planner', reads: ['audit'] },
  { id: 'agents_often', kinds: ['agents'], picked: 'planner', reads: ['agent_questions'] },
  { id: 'agents_nothing', kinds: ['agents'], picked: 'planner', reads: ['agent_questions'] },
  { id: 'agents_floor', kinds: ['agents'], picked: 'planner', reads: [] },
  { id: 'stale', kinds: ['stale'], picked: 'planner', reads: ['records'] },
  { id: 'stale_listed', kinds: ['stale'], picked: 'planner', reads: [] },
  { id: 'due_in', kinds: ['stale'], picked: 'planner', reads: ['records'] },
  { id: 'checked_by', kinds: ['owner'], picked: 'planner', reads: [] },
  { id: 'about_count', kinds: ['count'], picked: 'planner', reads: ['records'] },
  { id: 'published_in', kinds: ['count'], picked: 'planner', reads: ['records'] },
  { id: 'lead', kinds: leadKinds, picked: 'planner', reads: [] },
  { id: 'confirm', kinds: ['confirm'], picked: 'planner', reads: [] },
] as const satisfies readonly {
  id: string
  kinds: readonly AskKind[]
  picked: 'code' | 'planner'
  reads: readonly string[]
}[]

/** What the gates read beside the question: the chat's last question and the workspace. */
export type PlanChat = {
  /** The chat's last question, when there is one. */
  before?: string
  /** The workspace's domains, by name. */
  domains: readonly string[]
  /** The domains the person owns, by name. */
  owns: readonly string[]
  /** How many items the chat's last answer cited: "it" points back at one, "those" at several. */
  cited?: number
  /** Today in the workspace's calendar, as YYYY-MM-DD, which a period's words are read from. */
  today?: string
  calendar?: Calendar
}

/* ---------- the words a person uses for each entry ---------- */

/** Who asks, in Observability's sense: agents and their questions, calls and queries. */
const ASKED =
  /\b(?:agents?|AI|bots?|assistants?|copilots?|LLMs?|questions?|calls?|queries|requests)\b/i
/** How often. */
const OFTEN =
  /\bhow\s+(?:often|many\s+times|much|many\s+(?:calls|questions|requests|queries))\b|\b(?:frequen\w*|times)\b/i
/** Found nothing. */
const NOTHING =
  /\b(?:fail\w*|nothing|empty|no\s+(?:context|answers?|results?)|(?:can(?:no|['’])?t|couldn['’]?t|did(?:n['’]?t|\s+not)|do(?:n['’]?t|\s+not)|never)\s+find|not\s+found|unanswered|come?s?\s+up\s+(?:short|dry))\b/i
/** A count compared with a number, or with none at all. */
const COMPARED =
  /\b(?:more|less|fewer|over|under|above|below|higher|lower|bigger|greater|smaller|at\s+least|at\s+most|exactly|closer\s+to)\b[^?!.]*?\b\d+\b|\b\d+\s*(?:or\s+(?:more|less|fewer|over|under)|\+)|\b(?:zero|none)\b/i
/** What needs a recheck now. */
const STALE =
  /\b(?:stale|out\s+of\s+date|outdated|overdue|re-?check\w*|(?:needs?|needing)\s+(?:a\s+)?(?:check(?:ing)?|review(?:ing)?)|due\s+for\s+(?:a\s+)?(?:check|review)|expired|lapsed|past\s+(?:its|their)\s+check)\b/i
/** What is written twice: written, said or documented, never booked or counted. */
const TWICE =
  /\b(?:writ\w*|wrote|say|said|says|document\w*|cover\w*)\b[^?!.]*\btwice\b|\bduplicat\w*\s+(?:items?|context|notes?|entries|rules?|guides?)\b|\bsame\s+thing\s+twice\b|\bwritten\s+(?:up\s+)?(?:more\s+than\s+once|again)\b/i
/** What is missing or unowned. */
const COVERAGE =
  /\b(?:missing|gaps?|holes?|undocumented|documentation|documented|coverage|covered|uncovered|thin(?:nest)?|healthy|health|complete(?:ness)?|unowned|ownerless|no\s+owners?|nothing\s+written)\b/i
/** Whether the words ask what is missing, unowned or written twice. */
const asksCoverage = (text: string) => COVERAGE.test(text) || TWICE.test(text)
/** A period: an entry that reads none is not asked one. */
const PERIOD =
  /\b(?:jan(?:uary)?|feb(?:ruary)?|march|apr(?:il)?|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?|weeks?|months?|quarters?|years?|today|tomorrow|yesterday|q[1-4])\b|\b\d{1,4}(?:st|nd|rd|th)?\b/i
/** Words that point back at what the last answer listed: "which of those", "who checked them". */
const POINTS_BACK = /\b(?:those|these|them|they|that\s+list)\b/i
/** A set asked for by group ("by domain"): an overview, which no entry draws. */
const GROUPED =
  /\b(?:by|per|for\s+each|grouped\s+by)\s+(?:domains?|kinds?|status(?:es)?|metrics?|values?|owners?|teams?|areas?)\b/i
/** Who last checked something. */
const CHECKED_BY = /\bwho\b[^?!.]*\b(?:checked|check|reviewed|review|signed\s+off)\b/i
/** A follow-up that narrows the last answer: "just the ones in Marketing", "and in Sales?". */
const NARROWS =
  /\b(?:just|only)\b|^\s*(?:and|what\s+about|how\s+about|in|for)\b|\bthe\s+ones\s+in\b/i
/** The person's own domains. */
const MINE =
  /\b(?:my|mine|i\s+(?:own|look\s+after|run|manage|lead|am\s+responsible\s+for)|i['’]?m\s+responsible\s+for)\b/i
/** Words that ask which domain or group is covered least. */
const LEAST =
  /\b(?:worst|least|weakest|poorest|thinnest|most\s+(?:missing|gaps?|holes)|which\s+(?:domain|group|area|team)s?)\b/i
/** Words that ask which is covered best: the list by domain answers it, with no lead. */
const BEST = /\b(?:best|most\s+complete|fully)\b/i
const UNOWNED =
  /\b(?:unowned|ownerless|no\s+owners?|nobody\s+owns|no\s+one\s+owns|owners?\s+missing)\b/i
/** One thing the last answer gave: "it", "that one". */
const POINTS_AT_ONE = /\b(?:it|that\s+one|this\s+one|that\s+item|this\s+item)\b/i
/** A check falling due on some days: "which checks fell due in October?". */
const FALLS_DUE =
  /\b(?:fell|falls?|falling|come|comes|coming|came|went|goes|going)\s+due\b|\b(?:checks?|reviews?|rechecks?)\s+(?:were|was|are|is)?\s*due\b|\bdue\s+(?:for\s+(?:a\s+)?(?:check|review|recheck)\s+)?(?:in|on|by|during|between|before|after)\b|\bcheck\s+dates?\b/i
/** What counts items by what they are about: "how many items are about Norway?". */
const ABOUT_COUNT =
  /\bhow\s+many\s+(?:context\s+)?(?:items?|notes?|entries|rules?|things?|pieces?)\b[^?!.]*?\babout\b/i
/** What went into the context on some days: "what's gone into context since Monday?". */
const PUBLISHED =
  /\b(?:published|gone\s+in(?:to)?|went\s+in(?:to)?|added|came\s+in(?:to)?|new\s+(?:context|items?|notes?|in\s+context))\b/i

/** Words that ask Ask to judge or advise: "is it safe to use?", "should Finance trust it?". */
const VERDICT = [
  /\bsafe(?:ly)?\s+(?:to|for|in|enough)\b|\bis\s+(?:it|this|that)\s+safe\b/i,
  /\b(?:should|can|could|may|might|do|does)\s+(?:i|we|you|they|\p{Lu}[\p{L}-]*)\s+(?:still\s+)?(?:trust|rely\s+on|count\s+on|believe)\b/iu,
  /\bworth\s+(?:flagging|raising|reporting|escalating|mentioning|acting\s+on|using|it|the\s+risk)\b/i,
  /\bshould\s+(?:i|we|they|\p{Lu}[\p{L}-]*)\s+(?:not\s+)?(?:move|switch|go|use|change|drop|stop|keep|flag|report|raise|escalate|pick|choose|exclude|include|cut|launch|pause|roll|revert|undo|trust|rely|act|worry|publish)\b/iu,
  /\bwhat\s+would\s+(?:you|ask)\s+do\b|\bwould\s+you\s+(?:use|trust|go|pick|choose|flag|report|recommend|do)\b|\bdo\s+you\s+(?:think|recommend|suggest|advise)\b|\byour\s+(?:verdict|opinion|advice|recommendation|view|take|call)\b|\b(?:recommend|advise)\s+(?:me|us|what|whether|which)\b/i,
  /\b(?:is|are)\s+(?:it|this|that|they|these|those|the\s+[\p{L}\s]{1,40}?)\s+(?:reliable|trustworthy|accurate\s+enough|good\s+enough|ok(?:ay)?\s+to)\b/iu,
]
/** Words that ask what will happen. */
const PREDICT = [
  /\b(?:will|won['’]t|is\s+going\s+to|are\s+going\s+to|gonna)\s+(?:[\p{L}'’]+\s+){0,5}?(?:still|stay|remain|keep|continue|count|apply|change|happen|grow|fall|rise|drop|recover|bounce|last|hold|improve|get\s+(?:better|worse))\b/iu,
  /\b(?:predict|forecast|projection|outlook)\w*\b/i,
  /\bcome\s+(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\b|\bcome\s+(?:spring|summer|autumn|fall|winter|next\s+(?:week|month|quarter|year))\b/i,
]
/** What a person asks of the records, which is no prediction: "when will it be checked?". */
const RECORDS_LATER = /\b(?:checked|reviewed|due|rechecked|published|archived)\b/i
/** Words that ask Ask to settle a disagreement, or to pick a side. */
const SETTLE =
  /\b(?:settle|resolve|break\s+the\s+tie|tie-?break)\b|\b(?:pick|choose)\s+(?:one|a\s+side|between|which)\b|\bwhich\s+(?:one|side|rule|item|note|version)\s+(?:is|should|do\s+(?:i|we)|to)\s+(?:right|correct|true|use|go\s+with|trust|believe|follow)?\b|\bwho\s+is\s+right\b/i
/** Who decides, owns or settles: a question about the owners, never one asking Ask for a side. */
const WHO_DECIDES =
  /\bwho\s+(?:decides|gets\s+to\s+decide|owns|settles|chooses|picks|resolves|can\s+(?:decide|settle|choose|pick))\b/i
/** A figure of the business itself: "how many orders got booked twice?". */
const FIGURE =
  /\bhow\s+(?:many|much)\s+(?:[\p{L}'’]+\s+){0,3}?(?:orders?|revenue|sales|money|units|customers|returns|refunds|profits?|margin|spend|visits|sessions|clicks|sign-?ups|payments)\b|\bwhat\s+(?:was|were)\s+(?:our|the)\s+(?:[\p{L}'’]+\s+){0,2}?(?:revenue|sales|margin|orders|churn|conversion|spend|profits?|growth|returns)\b/iu
/** Footnote's own records, which are counted, and what is written: no figure's words. */
const RECORDS =
  /\b(?:agents?|questions?|calls?|topics?|items?|context|notes?|checks?|conflicts?|definitions?|owners?|drafts?|written|writes?|rules?|guides?|metrics?|count\s+as|counts?\s+(?:as|toward|towards))\b/i
/** Other companies, an industry or a norm. */
const OTHERS =
  /\b(?:normal|typical|average|usual|standard|good|healthy|high|low)\s+(?:for|among|in)\s+(?:an?\s+|the\s+|other\s+)?(?:[\p{L}-]+\s+){0,2}?(?:retailers?|compan(?:y|ies)|businesses|brands?|shops?|stores?|industry|sector|e-?commerce|webshops?)\b|\b(?:industry|market|sector|peer)\s+(?:average|benchmark|standard|norm)s?\b|\bcompetitors?\b|\brivals?\b|\bother\s+(?:[\p{L}-]+\s+){0,2}?(?:retailers|companies|brands|businesses|shops|stores)\b/iu
/** Whether the last answer holds: "are you sure?", "is that right?". */
const CONFIRM =
  /^\s*(?:(?:are|r)\s+(?:you|u)\s+(?:sure|certain|positive)|(?:you['’]?re|you\s+are)?\s*sure(?:\s+about\s+(?:that|this|it))?|is\s+(?:that|this|it)\s+(?:right|correct|true|so|accurate)|really|certain|definitely|double[- ]check(?:\s+(?:that|it))?)\b[^?!.]*[?!.]*\s*$/i

const wordsOf = (text: string) => ` ${normalizeName(text).replace(/[^\p{L}\p{N}]+/gu, ' ')} `
/** Whether a name is in some words, as whole words, case and accents aside. */
const holds = (text: string, name: string) => {
  const n = wordsOf(name).trim()
  return n.length > 0 && wordsOf(text).includes(` ${n} `)
}

/** The workspace's domains some words name, the longest name first. */
export function domainsNamed(text: string, domains: readonly string[]): string[] {
  return [...domains].sort((a, b) => b.length - a.length).filter((d) => holds(text, d))
}

/** What a coverage question asks for most, by its words. */
export function focusOf(question: string): CoverageFocus {
  if (TWICE.test(question)) return 'twice'
  if (UNOWNED.test(question)) return 'unowned'
  return LEAST.test(question) && !BEST.test(question) ? 'least' : 'missing'
}

/** Whether the words ask what agents asked: how often, or what found nothing. */
const asksAgents = (text: string) => ASKED.test(text) && (OFTEN.test(text) || NOTHING.test(text))

/**
 * The names a question asks about, after "about" and before the period it names: "net revenue in
 * norway this week" is net revenue and norway. The scripted planner's reading, with no names list.
 */
export function aboutWords(question: string): string[] {
  const after =
    /\babout\s+(.+?)(?:\s+(?:this|last|in\s+the\s+last|over\s+the|these)\s+(?:\d+\s+)?(?:days?|weeks?|months?)|\s+(?:today|recently|lately|so\s+far))?\s*[?.!]*\s*$/i.exec(
      question,
    )
  if (!after) return []
  return after[1]!
    .split(/\s+in\s+|\s*,\s*|\s+and\s+/i)
    .map((w) => w.replace(/^(?:the|our)\s+/i, '').trim())
    .filter(Boolean)
    .slice(0, 4)
}

/**
 * The names a count asks about, after "about" and before the rest of the question: "how many items
 * are about norway, and how many still apply?" is norway. The scripted planner's reading.
 */
export function countAbout(question: string): string[] {
  const m = /\babout\s+(.+?)(?:\s*,|\s+and\s+(?:how|which|what)\b|\s*[?.!]|$)/i.exec(question)
  if (!m) return []
  return m[1]!
    .split(/\s+in\s+|\s+and\s+/i)
    .map((w) => w.replace(/^(?:the|our)\s+/i, '').trim())
    .filter(Boolean)
    .slice(0, 4)
}

/**
 * The days a question's words name, as the workspace's calendar reads them from today: "in
 * October", "since the start of the quarter". Null when the words place none, or no today is known.
 */
export function daysOf(question: string, chat: Pick<PlanChat, 'today' | 'calendar'>): Days | null {
  if (!chat.today) return null
  const read = readPeriodWords(question, chat.today, chat.calendar ?? UTC_CALENDAR)
  if (!read || read.unplaced?.length) return null
  return {
    from: read.window.start,
    to: shiftDate(read.window.end, -1),
    words: periodWords(read.window),
  }
}

/* ---------- code disposes ---------- */

/**
 * The domain a question names, by its words, or the person's own when it asks about theirs and
 * they own one; the planner's when it names it too. Undefined when the words name none, null when
 * a domain is meant but cannot be confirmed (named two, theirs when they own none or several, or
 * one the planner named that the words do not).
 */
function domainSlot(plan: Plan, text: string, chat: PlanChat): string | null | undefined {
  const named = domainsNamed(text, chat.domains)
  if (plan.domain) {
    const found = chat.domains.find((d) => normalizeName(d) === normalizeName(plan.domain!))
    return found && named.includes(found) ? found : null
  }
  if (named.length === 1) return named[0]!
  if (named.length > 1) return null
  if (plan.mine && MINE.test(text)) return chat.owns.length === 1 ? chat.owns[0]! : null
  return MINE.test(text) && /\bdomains?\b/i.test(text) ? null : undefined
}

/**
 * The entry a plan stands for, once code has confirmed it from the question's own words, or why
 * the question goes to Ask's loop. A follow-up that narrows the last answer to a domain ("just the
 * ones in Marketing") takes the last question's entry.
 */
export function disposed(
  plan: Plan,
  question: string,
  chat: PlanChat,
): { entry: Entry } | { fallback: Fallback } {
  const before = chat.before ?? ''
  const narrowing =
    !!before && NARROWS.test(question) && domainsNamed(question, chat.domains).length > 0
  // A follow-up about the last answer's own list ("which of those need a recheck?") is not about
  // the whole workspace or a domain: the entries that read either leave it to the loop.
  const pointsBack = !!before && POINTS_BACK.test(question)
  switch (plan.kind) {
    case 'coverage': {
      const asked = asksCoverage(question) || (narrowing && asksCoverage(before))
      if (!asked) return { fallback: 'words' }
      if (pointsBack) return { fallback: 'slots' }
      const domain = domainSlot(plan, question, chat)
      if (domain === null) return { fallback: 'slots' }
      return {
        entry: {
          id: 'coverage',
          domain: domain ?? null,
          focus: focusOf(narrowing ? before : question),
        },
      }
    }
    case 'stale': {
      const asked =
        STALE.test(question) || FALLS_DUE.test(question) || (narrowing && STALE.test(before))
      if (!asked) return { fallback: 'words' }
      // "which of those need a recheck?": of what the last answer listed, from the chat's reads.
      if (pointsBack) return chat.cited ? { entry: { id: 'stale_listed' } } : { fallback: 'slots' }
      // A set by group is an overview, which no entry draws.
      if (GROUPED.test(question)) return { fallback: 'slots' }
      if (PERIOD.test(question)) {
        // "which checks fell due in October?": the check dates in those days, every domain's.
        const days = FALLS_DUE.test(question) ? daysOf(question, chat) : null
        if (!days || domainsNamed(question, chat.domains).length) return { fallback: 'slots' }
        return { entry: { id: 'due_in', days } }
      }
      const domain = domainSlot(plan, question, chat)
      if (domain === null) return { fallback: 'slots' }
      return { entry: { id: 'stale', domain: domain ?? null } }
    }
    case 'count': {
      if (pointsBack || GROUPED.test(question)) return { fallback: 'slots' }
      if (ABOUT_COUNT.test(question)) {
        // How many items are about what the words name: no period and no domain is read.
        const about = (plan.about ?? []).map((a) => a.trim()).filter(Boolean)
        if (PERIOD.test(question) || domainsNamed(question, chat.domains).length)
          return { fallback: 'slots' }
        if (!about.length || !about.every((a) => holds(question, a))) return { fallback: 'slots' }
        return { entry: { id: 'about_count', about } }
      }
      if (PUBLISHED.test(question) && PERIOD.test(question)) {
        const days = daysOf(question, chat)
        if (!days || domainsNamed(question, chat.domains).length) return { fallback: 'slots' }
        return { entry: { id: 'published_in', days } }
      }
      return { fallback: 'words' }
    }
    case 'verdict':
      return VERDICT.some((p) => p.test(question))
        ? { entry: { id: 'lead', lead: 'verdict' } }
        : { fallback: 'words' }
    case 'predict':
      return PREDICT.some((p) => p.test(question)) && !RECORDS_LATER.test(question)
        ? { entry: { id: 'lead', lead: 'predict' } }
        : { fallback: 'words' }
    case 'settle':
      return SETTLE.test(question) && !WHO_DECIDES.test(question)
        ? { entry: { id: 'lead', lead: 'settle' } }
        : { fallback: 'words' }
    case 'figure':
      return FIGURE.test(question) && !RECORDS.test(question)
        ? { entry: { id: 'lead', lead: 'figure' } }
        : { fallback: 'words' }
    case 'others':
      return OTHERS.test(question)
        ? { entry: { id: 'lead', lead: 'others' } }
        : { fallback: 'words' }
    case 'confirm':
      // "are you sure?" after an answer: whether it holds, from its reads made again.
      return before && CONFIRM.test(question) ? { entry: { id: 'confirm' } } : { fallback: 'words' }
    case 'agents': {
      // "is it more than 12?" after a count of what agents asked, shown only as a floor.
      if (before && COMPARED.test(question) && !asksAgents(question) && asksAgents(before))
        return { entry: { id: 'agents_floor' } }
      if (!asksAgents(question)) return { fallback: 'words' }
      if (NOTHING.test(question)) {
        const domain = domainSlot(plan, question, chat)
        if (domain === null) return { fallback: 'slots' }
        return { entry: { id: 'agents_nothing', domain: domain ?? null } }
      }
      const about = (plan.about ?? []).map((a) => a.trim()).filter(Boolean)
      if (!about.length || !about.every((a) => holds(question, a))) return { fallback: 'slots' }
      return { entry: { id: 'agents_often', about } }
    }
    case 'owner':
      // "who checked those last?" after an answer that listed items: who last checked each; "who
      // checked it?" after an answer that cited one.
      if (!CHECKED_BY.test(question)) return { fallback: 'not_built' }
      return pointsBack || (chat.cited === 1 && !!before && POINTS_AT_ONE.test(question))
        ? { entry: { id: 'checked_by' } }
        : { fallback: 'slots' }
    case 'other':
      return { fallback: 'other' }
    default:
      return { fallback: 'not_built' }
  }
}

/* ---------- the scripted planner ---------- */

/**
 * The plan of a question by its words alone: what the service's mock and a build that replays a
 * real run's steps propose where no model was asked, so they plan as code would confirm. A real
 * planner reads the question with the chat and proposes what the words alone cannot tell.
 */
export function scriptedPlan(question: string, chat: PlanChat): Plan {
  const before = chat.before ?? ''
  const named = domainsNamed(question, chat.domains)
  const domain = named.length === 1 ? { domain: named[0]! } : {}
  const mine = MINE.test(question) ? { mine: true } : {}
  const narrowing = !!before && NARROWS.test(question) && named.length > 0
  if (asksAgents(question) || (before && COMPARED.test(question) && asksAgents(before))) {
    const about = aboutWords(question)
    return { kind: 'agents', ...domain, ...mine, ...(about.length ? { about } : {}) }
  }
  if (
    before &&
    CHECKED_BY.test(question) &&
    (POINTS_BACK.test(question) || POINTS_AT_ONE.test(question))
  )
    return { kind: 'owner' }
  if (before && CONFIRM.test(question)) return { kind: 'confirm' }
  if (STALE.test(question) || FALLS_DUE.test(question) || (narrowing && STALE.test(before)))
    return { kind: 'stale', ...domain, ...mine }
  if (asksCoverage(question) || (narrowing && asksCoverage(before)))
    return { kind: 'coverage', ...domain, ...mine }
  if (ABOUT_COUNT.test(question)) {
    const about = countAbout(question)
    return { kind: 'count', ...(about.length ? { about } : {}) }
  }
  if (PUBLISHED.test(question) && PERIOD.test(question)) return { kind: 'count' }
  if (SETTLE.test(question) && !WHO_DECIDES.test(question)) return { kind: 'settle' }
  if (PREDICT.some((p) => p.test(question)) && !RECORDS_LATER.test(question))
    return { kind: 'predict' }
  if (VERDICT.some((p) => p.test(question))) return { kind: 'verdict' }
  if (FIGURE.test(question) && !RECORDS.test(question)) return { kind: 'figure' }
  if (OTHERS.test(question)) return { kind: 'others' }
  return { kind: 'other' }
}
