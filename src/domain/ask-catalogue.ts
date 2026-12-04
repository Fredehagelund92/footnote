import { normalizeName } from './normalize-name.ts'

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
  Pure, so the service, the scripted planner and the tests read a question alike.
*/

/** The kinds of question a planner may propose: the catalogue's map, built entries or not. */
export const askKinds = [
  'applies',
  'meaning',
  'stale',
  'owner',
  'coverage',
  'agents',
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
  stale: 'which context items are stale, out of date, overdue or need a recheck now',
  owner: 'who owns or looks after a metric, a domain or an item, or who last checked one',
  coverage:
    'what is missing, undocumented, unowned, thin or written twice; which domain is covered least or best; how complete or healthy a domain is',
  agents:
    'what AI agents asked: how often they asked about a subject, what they fail to find, or whether such a count is more or less than a number',
  decline:
    "what Ask does not answer: one person's work, a ranking of people, blame, a figure of the business itself, or a comparison with other companies",
  which_one: 'which of several items the chat named a message points at',
  other: 'anything else, such as how the product itself works',
}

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
  /** Who last checked each item the last answer listed, and when, from the chat's reads. */
  | { id: 'checked_by' }
export type EntryId = Entry['id']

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
  { id: 'which_one', kind: 'which_one', picked: 'code', reads: [] },
  { id: 'one_persons_work', kind: 'decline', picked: 'code', reads: [] },
  { id: 'no_figures', kind: 'decline', picked: 'code', reads: [] },
  { id: 'definition_source', kind: 'meaning', picked: 'code', reads: ['definitions'] },
  { id: 'coverage', kind: 'coverage', picked: 'planner', reads: ['audit'] },
  { id: 'agents_often', kind: 'agents', picked: 'planner', reads: ['agent_questions'] },
  { id: 'agents_nothing', kind: 'agents', picked: 'planner', reads: ['agent_questions'] },
  { id: 'agents_floor', kind: 'agents', picked: 'planner', reads: [] },
  { id: 'stale', kind: 'stale', picked: 'planner', reads: ['records'] },
  { id: 'checked_by', kind: 'owner', picked: 'planner', reads: [] },
] as const satisfies readonly {
  id: string
  kind: AskKind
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
      const asked = STALE.test(question) || (narrowing && STALE.test(before))
      if (!asked) return { fallback: 'words' }
      // A period, the last answer's own list ("which of those need a recheck?") or a set by
      // group is not what this entry reads.
      if (PERIOD.test(question) || pointsBack || GROUPED.test(question))
        return { fallback: 'slots' }
      const domain = domainSlot(plan, question, chat)
      if (domain === null) return { fallback: 'slots' }
      return { entry: { id: 'stale', domain: domain ?? null } }
    }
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
      // "who checked those last?" after an answer that listed items: who last checked each.
      if (!CHECKED_BY.test(question)) return { fallback: 'not_built' }
      return pointsBack ? { entry: { id: 'checked_by' } } : { fallback: 'slots' }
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
  if (before && CHECKED_BY.test(question) && POINTS_BACK.test(question)) return { kind: 'owner' }
  if (STALE.test(question) || (narrowing && STALE.test(before)))
    return { kind: 'stale', ...domain, ...mine }
  if (asksCoverage(question) || (narrowing && asksCoverage(before)))
    return { kind: 'coverage', ...domain, ...mine }
  return { kind: 'other' }
}
