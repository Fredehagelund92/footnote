import { createHash, randomUUID } from 'node:crypto'
import * as z from 'zod'
import { heldBackOf, uncoveredParts } from '../../domain/answer.ts'
import { replyStatus, stateOfStatus } from '../../domain/answer-state.ts'
import { canonicalJson } from '../../domain/canonical.ts'
import { noGroups } from '../../domain/item.ts'
import { agentKinds, kindFilters } from '../../domain/mcp-text.ts'
import { ownCaveat } from '../../domain/proposal-rules.ts'
import {
  agentInstructions,
  caveatInstruction,
  coverageStatement,
  metricsOf,
  resolve,
  type Resolution,
} from '../../domain/resolver.ts'
import { findArea, readQuery } from '../../domain/context-search.ts'
import { memberOf, normalizeName } from '../../domain/vocabulary.ts'
import {
  driversSaid,
  driverWhen,
  driverWhere,
  howWords,
  readDrivers,
  type DriversRead,
  type ToldDriver,
} from '../../domain/driver-read.ts'
import { questionWords } from '../../domain/question-order.ts'
import { noteFindings, topicFor } from '../../domain/gap-reports.ts'
import { asksDefinition } from '../../domain/asks-meaning.ts'
import {
  assumedDate,
  extractScope,
  leftOver,
  readQuestion,
  type ResolvedScope,
  type ScopeIssue,
  type ScopeResult,
  type UnknownBreakdownWord,
  type UnknownValueWord,
} from '../../domain/scope.ts'
import { dayWords, windowWords } from '../../domain/calendar.ts'
import {
  dateNote,
  dayIn,
  readPeriodWords,
  UTC_CALENDAR,
  whatFootnoteReads,
  type Calendar,
} from '../../domain/dates.ts'
import { isAnyDate, shiftDate } from '../../domain/validity.ts'
import { invalidInputResult } from './invalid-input.ts'
import {
  termEntry,
  termsIn,
  termsNext,
  writtenWords,
  type TermEntry,
} from '../../domain/served-terms.ts'
import {
  acceptedByRole,
  acceptedWords,
  checkedWords,
  withoutReviewWords,
  ownerRole,
} from '../../domain/served-review.ts'
import type {
  EditionSource,
  ServingBundle,
  ServingDriver,
  ServingItem,
  ServingTerm,
} from '../modules/editions/index.ts'
import type { Principal } from './auth.ts'
import {
  canRead,
  linkIndex,
  outgoing,
  relations,
  termShown,
  writtenTermId,
  type Link,
  type Relation,
} from '../../domain/links.ts'
import type { AnonymousRecord, AnonymousStore } from './records.ts'
import {
  askedDomains,
  definitionLine,
  definitionOf,
  findContext,
  quoted,
  reviewedOutput,
  type FindArgs,
} from './outcomes.ts'
import { namesOf, retryOf, retryWords } from '../../domain/names-fixes.ts'
import type { ServingReads } from './reads.ts'
import { definitionEntry, definitionNamed, itemsAbout, optionOf } from './read-definition.ts'
import {
  appliesWords,
  askedGroups,
  askedMetrics,
  contextSaid,
  contextVoice,
  definitionReadSaid,
  failedSaid,
  findSaid,
  listSaid,
  notLookedUp,
  readSaid,
  refusedSaid,
  reportSaid,
  scopeWords,
  severalDefinitionsSaid,
  unknownDefinitionSaid,
  unknownDomainSaid,
  unreadSaid,
  whenWords,
  type Said,
  type UnknownBreakdownSaid,
  type UnknownValueSaid,
} from '../../domain/say.ts'
import {
  definitionKinds,
  findContextInput,
  findLimits,
  checkContextInput,
  getContextInput,
  itemIdPattern,
  MOST_ITEMS,
  readInput,
  reportInput,
  type FindContextInput,
  type GetContextInput,
  type ReadInput,
} from './schemas.ts'
import { toolSchemaDigest, type ServedToolName } from './tools.ts'
import { concepts } from '../../domain/words.ts'
import { productName } from '../brand.ts'

/**
 * FR-346: what serves a cache or an audit, never an answer: the tool schema digest, the serving
 * overlay and the cache hints. They travel in the result's `_meta`, which clients keep from the
 * model (ChatGPT documents it as hidden), so the model reads the sentence and the items. A
 * delivery record takes them from the edition, never from a reply.
 */
export type ResultMeta = {
  tool_schema_digest?: string
  overlay?: string
  ttlMs?: number
  cacheScope?: string
}
const metaFields = ['tool_schema_digest', 'overlay', 'ttlMs', 'cacheScope'] as const
export type ToolResult = {
  content: { type: 'text'; text: string }[]
  structuredContent: Record<string, unknown>
  _meta?: ResultMeta
  isError?: boolean
}
/**
 * FR-347: the page of an item in Footnote, for the person who reads an answer to check a cited item in
 * one click: on the web app's address, or a path on it without one. Only the id, which the result
 * shows already: the page applies the audience rules to whoever opens it.
 */
export const itemUrl = (web: string | null, id: string) =>
  `${web ?? ''}/context/${encodeURIComponent(id)}`
/** The page of a definition in Footnote, by its name (docs/product.md, section 5): where a person reads a term. */
export const definitionUrl = (web: string | null, name: string) =>
  `${web ?? ''}/definitions/${encodeURIComponent(name)}`
/**
 * One line per delivered item, per section of a help page and per term, after the JSON: where a
 * person opens it in Footnote (FR-347, FR-348).
 */
function openLines(output: Record<string, unknown>): string[] {
  const context = output.context
  const listed = [
    ...(Array.isArray(output.items) ? (output.items as unknown[]) : []),
    ...(output.item ? [output.item] : []),
    ...(Array.isArray(context) ? (context as unknown[]) : context ? [context] : []),
    ...(Array.isArray(output.results) ? (output.results as unknown[]) : []),
  ]
  const items = listed.flatMap((item) => {
    const {
      title,
      page,
      section,
      url,
      reviewed,
      checked,
      published_without_review: unreviewed,
    } = item as Record<string, unknown>
    const name =
      typeof title === 'string'
        ? title
        : typeof page === 'string'
          ? typeof section === 'string'
            ? `${page}, ${section}`
            : page
          : null
    const review = reviewed as Record<string, string> | undefined
    const check = checked as { role: string; date: string } | undefined
    const permitted = unreviewed as { permission_of: string; date: string } | undefined
    const stamp = review
      ? ` - ${acceptedWords(review.accepted_on!, review.accepted_by!, review.in_edition!)}`
      : check
        ? ` - ${checkedWords(check.date, check.role)}`
        : permitted
          ? ` - ${withoutReviewWords(permitted.date, permitted.permission_of)}`
          : ''
    return name !== null && typeof url === 'string'
      ? [`Open in ${productName} - ${name.replace(/\s+/g, ' ').trim()}: ${url}${stamp}`]
      : []
  })
  // Each word a person defined that the reply names, where it is written and who wrote it.
  const terms = Array.isArray(output.terms) ? (output.terms as TermEntry[]) : []
  // The definition read_context read, where its page in Definitions is (FR-353).
  const definition = output.definition as { name: string; url: string } | undefined
  return [
    ...(definition ? [`Open in ${productName} - ${definition.name}: ${definition.url}`] : []),
    ...items,
    ...terms.map(
      (term) =>
        `Open in ${productName} - ${term.name}: ${term.url} - ${writtenWords(term.written.date, term.written.role)}`,
    ),
  ]
}
/**
 * A tool's output as a result: its fields for a cache or an audit go to `_meta`, the rest is read,
 * as JSON and, for the items it delivers, a line each that says where to open them.
 */
export const resultFor = (output: Record<string, unknown>, isError = false): ToolResult => {
  const isMeta = (key: string) => (metaFields as readonly string[]).includes(key)
  const shown = Object.fromEntries(Object.entries(output).filter(([key]) => !isMeta(key)))
  const meta = Object.fromEntries(Object.entries(output).filter(([key]) => isMeta(key)))
  const lines = openLines(shown)
  return {
    content: [
      { type: 'text', text: JSON.stringify(shown) },
      ...(lines.length ? [{ type: 'text' as const, text: lines.join('\n') }] : []),
    ],
    structuredContent: shown,
    ...(Object.keys(meta).length ? { _meta: meta } : {}),
    ...(isError ? { isError: true } : {}),
  }
}
// Reserve space for the JSON-RPC/SSE envelope, the bounded request id and digest metadata.
export const byteSize = (result: ToolResult) => Buffer.byteLength(JSON.stringify(result)) + 384
const hour = (now: Date) => now.toISOString().slice(0, 13) + ':00:00.000Z'
/** What a reply's links are for, and how to follow one. */
const contextLinkInstructions =
  agentInstructions + ' To follow a useful link, call read_context with the item id.'
/** FR-322: what a link is and how to follow one, in the reply that lists them. */
export const linkStatement =
  'A link shows what a text refers to. It does not mean the item applies to your question.'
const report = (status: Resolution['status'], matched = 0, withheld = 0) => ({
  status,
  matched,
  withheld,
  links_withheld: 0,
  cut: false,
  cut_ids: [] as string[],
  checked: [] as string[],
  statements: [coverageStatement],
})
/** A result's first fields: `say`, and `next` when it has one (FR-344). */
export const saidFields = (said: Said) => ({
  say: said.say,
  ...(said.next ? { next: said.next } : {}),
})
export const failure = (message = 'The checks could not run. Try again shortly.'): ToolResult => {
  const said = failedSaid(message)
  return {
    content: [{ type: 'text', text: `${said.say} ${said.next}` }],
    structuredContent: {
      ...saidFields(said),
      status: 'check_failed',
      check_report: report('check_failed'),
    },
    isError: true,
  }
}

/**
 * A call the caller can fix (agent-side review, finding 7): a size too small, a cursor from another
 * call, an edition without its scope. It says what to change, as a call whose arguments do not fit
 * does (`invalid_input`), so `check_failed` stays for a service that could not look.
 */
export const fixable = (field: string, problem: string): ToolResult => {
  const say = `${notLookedUp} The request had a value that doesn't fit.`
  return {
    content: [{ type: 'text', text: `${say} ${problem}` }],
    structuredContent: {
      say,
      next: problem,
      status: 'invalid_input',
      problems: [{ field, problem }],
    },
    isError: true,
  }
}

/**
 * R11: the days a reply read and where they came from, in every reply that looked something up:
 * the caller's window, the person's period words (read as people write them), the question's own
 * words (read strictly), or today, assumed because none were given.
 */
export type PeriodRead = {
  from: string
  to: string
  reads_as: string
  provenance: 'window' | 'period' | 'question' | 'assumed'
  words?: string
  note?: string
  unplaced?: string[]
}

/**
 * The value words a question names that name no value here (agent-side review, finding 2), by the
 * names an agent is shown: the reply is for every value and says so.
 */
function valuesSaid(
  bundle: ServingBundle,
  values: readonly UnknownValueWord[] = [],
): UnknownValueSaid[] {
  const names = (keys: readonly string[]) =>
    keys.flatMap((key) => {
      const term = bundle.terms.find((t) => t.key === key)
      return term && termShown(bundle, term) ? [term.name] : []
    })
  return values.flatMap((v) => {
    const of = names(v.dimensions)
    return of.length ? [{ word: v.word, of, closest: names(v.near) }] : []
  })
}

/** The words after "by" that name no dimension, by the names an agent is shown. */
function breakdownsSaid(
  bundle: ServingBundle,
  words: readonly UnknownBreakdownWord[] = [],
): UnknownBreakdownSaid[] {
  const dimensions = bundle.terms.filter((t) => t.kind === 'dimension' && termShown(bundle, t))
  const names = (keys: readonly string[]) =>
    keys.flatMap((key) => dimensions.filter((t) => t.key === key).map((t) => t.name))
  return words.map((w) => ({
    word: w.word,
    closest: names(w.near),
    dimensions: dimensions.map((t) => t.name).sort((a, b) => a.localeCompare(b, 'en')),
  }))
}

/**
 * A question's scope, and the period it read (`period`, null when nothing was looked up). A
 * window stands over the person's period words, and they over the question's: words that place
 * no days need more detail, never every date.
 */
export function scopeOf(
  input: Pick<GetContextInput, 'question' | 'metrics' | 'dimension_filters' | 'window' | 'period'>,
  bundle: ServingBundle,
  today: string,
  calendar: Calendar = UTC_CALENDAR,
): { scope: ScopeResult; period: PeriodRead | null } {
  const filters: Record<string, string[]> = Object.create(null) as Record<string, string[]>
  for (const filter of input.dimension_filters ?? [])
    filters[filter.dimension] = [...(filters[filter.dimension] ?? []), ...filter.values]
  const words = input.window === undefined ? input.period?.words : undefined
  const placed = words === undefined ? null : readPeriodWords(words, today, calendar)
  const window = input.window
    ? { start: input.window.from, end: shiftDate(input.window.to, 1) }
    : placed?.window
  const read = (terms: ServingBundle['terms']) =>
    extractScope(input.question, terms, today, {
      ...(input.metrics === undefined ? {} : { metrics: input.metrics }),
      // An empty list filters nothing, so the question's words name the values, as with none.
      ...(input.dimension_filters?.length ? { filters } : {}),
      ...(window === undefined ? {} : { window }),
      calendar,
      domains: bundle.areas.map((area) => area.name),
    })
  let scope = read(bundle.terms)
  // A refusal names no term the asker may not see: when it does, the names are read again without
  // them, so a hidden name reads as one that is not known.
  if (scope.status === 'need_more_detail' && scope.issues.some((i) => i.message !== undefined)) {
    const hidden = new Set(bundle.terms.filter((t) => !termShown(bundle, t)).map((t) => t.key))
    const names = (issue: ScopeIssue) => [
      ...issue.options,
      ...(issue.near ?? []).map((hit) => hit.key),
      ...(issue.elsewhere ? [issue.elsewhere.key] : []),
    ]
    if (scope.issues.some((issue) => names(issue).some((key) => hidden.has(key))))
      scope = read(bundle.terms.filter((t) => !hidden.has(t.key)))
  }
  if (words !== undefined && !placed) {
    const issue: ScopeIssue = {
      field: 'dates',
      input: words,
      options: [],
      message: `'${words}' cannot be read as dates. ${whatFootnoteReads(today)}`,
    }
    const others = scope.status === 'need_more_detail' ? scope.issues : []
    return { scope: { status: 'need_more_detail', issues: [...others, issue] }, period: null }
  }
  if (scope.status !== 'resolved') return { scope, period: null }
  const { start, end } = scope.scope.window
  const days = { from: start, to: shiftDate(end!, -1) }
  const said = (reads_as: string) => {
    const note = dateNote(reads_as)
    return { reads_as, ...(note ? { note } : {}) }
  }
  const period: PeriodRead = input.window
    ? { ...days, reads_as: windowWords(scope.scope.window), provenance: 'window' }
    : placed
      ? {
          ...days,
          ...said(placed.readsAs),
          provenance: 'period',
          words: words!,
          ...(placed.unplaced ? { unplaced: placed.unplaced } : {}),
        }
      : scope.dates
        ? {
            ...days,
            ...said(scope.dates.reads_as),
            provenance: 'question',
            words: scope.dates.words,
          }
        : {
            ...days,
            reads_as: `${dayWords(today)} (no dates given, so today; ${calendar.timeZone})`,
            provenance: 'assumed',
          }
  return { scope, period }
}

/**
 * D7: the days a question's dates read as, read as people write them, when the strict reader
 * could not: a choice for the agent to confirm, never taken for it.
 */
function looseReading(question: string, bundle: ServingBundle, today: string, calendar: Calendar) {
  const read = readQuestion(question, bundle.terms, today, {
    loose: true,
    calendar,
    domains: bundle.areas.map((area) => area.name),
  })
  if (!read.window || !read.dates || isAnyDate(read.window) || !read.window.end) return null
  return {
    from: read.window.start,
    to: shiftDate(read.window.end, -1),
    reads_as: read.dates.reads_as,
    words: read.dates.words,
  }
}
const domainName = (bundle: ServingBundle, areaId: string) =>
  bundle.areas.find((area) => area.id === areaId)?.name ?? areaId
/** Who looks after an item, as roles (FR-326): its domain's team and the owner of its domain. */
const ownerOutput = (item: ServingItem, bundle: ServingBundle) => ({
  team: item.owner.team,
  role: ownerRole(domainName(bundle, item.areaId)),
})
function itemOutput(
  item: ServingItem,
  bundle: ServingBundle,
  today: string,
  links: Link[],
  url: string,
) {
  const unverified =
    item.checkFlag !== null || (item.reviewDate !== null && item.reviewDate < today)
  return {
    id: item.id,
    version: item.version,
    edition: bundle.edition,
    kind: item.kind,
    title: item.title,
    summary: item.summary,
    ...(item.body === undefined ? {} : { body: item.body }),
    validity: item.validity,
    claim_level: item.claim,
    risk: item.riskLevel,
    freshness: unverified ? 'unverified' : 'verified',
    ...(unverified ? { unverified_reason: item.checkFlag ?? 'past_review_date' } : {}),
    evidence: item.evidence.map((source) => ({
      ...sourceOutput(source),
      ...(source.url === null ? { written_on: source.read_on } : { read_on: source.read_on }),
    })),
    // Only the contributor's own words: the default is what the claim level already says.
    ...(ownCaveat(item.notToConclude) ? { not_to_conclude: ownCaveat(item.notToConclude)! } : {}),
    owner: ownerOutput(item, bundle),
    ...reviewedOutput(item, bundle),
    links,
    url,
  }
}
/** What a source with no link says of itself to an agent, so it never looks for one. */
export const NO_LINK_NOTE = 'No link to open: said_by is who or what says so.'
/**
 * A source as agents read one (FR-116): its link and the sentence its owner copied from that page,
 * or, with no link to open, `url` null, `said_by`, the line that says who or what says so, and a
 * note that says there is nothing to open.
 */
export const sourceOutput = (source: { url: string | null; quote: string }) =>
  source.url === null
    ? { url: null, said_by: source.quote, note: NO_LINK_NOTE }
    : { url: source.url, quote: source.quote }
/**
 * Who checked an item before agents got it, as a role, and on which day (FR-326). One published
 * under a permission was checked by nobody: it says whose permission published it (FR-421).
 */
function checkedOutput(item: Pick<ServingItem, 'review'>, bundle: ServingBundle) {
  const review = item.review
  if (!review) return {}
  const role = acceptedByRole(review.acceptedAs, domainName(bundle, review.areaId))
  return review.withoutReview
    ? { published_without_review: { permission_of: role, date: review.acceptedOn } }
    : { checked: { role, date: review.acceptedOn } }
}
/**
 * A context item as the agent contract gives it (docs/product.md, section 10): what it is and
 * says, when and where it applies, who checked it and when, its first source, the don't conclude
 * line its writer wrote, and whether it may be out of date or disagrees with another item in the same reply (the
 * overlap notice, FR-350). It never carries a comment, a report or a saved question: it is built
 * from the served edition only.
 */
export function contextEntry(
  item: ServingItem,
  bundle: ServingBundle,
  today: string,
  url: string,
  extra: { disagrees?: readonly string[] } = {},
) {
  const unverified =
    item.checkFlag !== null || (item.reviewDate !== null && item.reviewDate < today)
  const source = item.evidence[0]
  return {
    id: item.id,
    title: item.title,
    summary: item.summary,
    kind: agentKinds[item.kind],
    when: whenWords(item.validity),
    applies: appliesWords(bundle, item.scope),
    ...checkedOutput(item, bundle),
    ...(source ? { source: sourceOutput(source) } : {}),
    // The writer's own line only (FR-104): the default says what the claim level already says.
    ...(ownCaveat(item.notToConclude) ? { not_to_conclude: ownCaveat(item.notToConclude)! } : {}),
    ...(unverified ? { may_be_out_of_date: true } : {}),
    ...(extra.disagrees?.length ? { disagrees_with: [...extra.disagrees] } : {}),
    url,
  }
}
/**
 * The published drivers a reply may tell (FR-150): only those whose two metrics an agent may
 * see.
 */
export function tellableDrivers(bundle: ServingBundle): readonly ServingDriver[] {
  return (bundle.drivers ?? []).filter((driver) =>
    [driver.moves.from, driver.moves.to].every((key) => {
      const term = bundle.terms.find((t) => t.key === key)
      return term !== undefined && termShown(bundle, term)
    }),
  )
}

/**
 * The drivers part of a reply (FR-150), apart from its context: what moves each asked metric
 * (`moved_by`) and what it moves (`moves`), each a published driver with its other metric by name
 * and by the data tool's own name for it, which way, how its owner knows, why, its source, when
 * and where it holds, who checked it, whether it may be out of date, and what is written about
 * its other metric for the same dates and place. A concise reply gives the first sentence of why
 * and a source's link only. get_context and Ask's get_context give the same part.
 */
export function driversPart(
  bundle: ServingBundle,
  drivers: readonly ServingDriver[],
  read: DriversRead,
  metrics: readonly string[],
  urlOf: (id: string) => string,
  concise: boolean,
) {
  const byId = new Map(drivers.map((driver) => [driver.id, driver]))
  const termOf = (key: string) => bundle.terms.find((t) => t.key === key)
  const name = (key: string) => termOf(key)?.name ?? key
  const entry = (told: ToldDriver) => {
    const driver = byId.get(told.id)!
    const term = termOf(told.metric)
    const ref = term?.kind === 'metric' ? term.definitionRefs[0] : undefined
    const source = driver.evidence[0]
    const why = concise
      ? (driver.summary.split(/\n|(?<=[.!?])\s/)[0] ?? driver.summary)
      : driver.summary
    return {
      id: driver.id,
      title: driver.title,
      metric: name(told.metric),
      ...(ref ? { member: memberOf(ref) } : {}),
      ...(told.role === 'between' ? { between: true } : {}),
      ...(told.through ? { through: name(told.through) } : {}),
      way: told.way,
      how: howWords[told.how],
      why,
      ...(source ? { source: concise ? (source.url ?? source.quote) : sourceOutput(source) } : {}),
      when: driverWhen(driver.validity),
      applies: driverWhere(bundle, driver.scope),
      ...(told.restrictions.length
        ? {
            applies_note: told.restrictions
              .map(
                (r) =>
                  `Holds for ${appliesWords(bundle, { metrics: [], dimensionValues: r.values.map((value) => ({ dimension: r.dimension, value })) }).slice(0, -1)} only.`,
              )
              .join(' '),
          }
        : {}),
      ...checkedOutput(driver, bundle),
      ...(told.unverified ? { may_be_out_of_date: true } : {}),
      ...(told.disagreesWith.length ? { disagrees_with: told.disagreesWith } : {}),
      ...(!concise && ownCaveat(driver.notToConclude)
        ? { not_to_conclude: ownCaveat(driver.notToConclude)! }
        : {}),
      written: {
        count: told.written.count,
        items: told.written.items.map((item) => ({ ...item, kind: agentKinds[item.kind] })),
      },
      further: told.further,
      url: urlOf(driver.id),
    }
  }
  return {
    ...driversSaid(read, { metrics }, name),
    moved_by: read.movedBy.map(entry),
    moves: read.moves.map(entry),
    more: read.more,
  }
}

/**
 * What a reply says of drivers when the agent did not pass `related_metrics: true` (FR-150): one
 * line, how many drivers there are, and how to ask for them. The drivers are not in the reply.
 */
export const driversAvailable = (count: number) => ({
  count,
  note: `Owners wrote how ${count === 1 ? '1 other metric relates' : `${count} other metrics relate`} to the metrics asked. They are not part of this answer. Pass related_metrics: true only when the person asks why a metric moved or what affects it.`,
})

/** The fields a full reply's item has beside the entry: what the entry already says, it leaves out. */
const entryKeys = new Set(['id', 'title', 'summary', 'kind', 'not_to_conclude', 'url'])
/** Added to the instructions when a reply gives the definitions a question asks for. */
export const definitionInstruction = `For what a metric means, quote definitions: the source's own words, and where they come from. Keep the ${concepts.contextItem.name}s apart as what is added to the definition, and never make up a definition.`
/** Said when a metric group was asked for: its metrics are separate figures. */
export const groupInstruction =
  'A metric group was asked for, and say names its metrics: they are separate figures, so answer for each one and say so, or ask which one the person means; never give the group as one figure.'
/** At most `max` links in their order, besides every link to keep, which a cut leaves to last. */
export function trimLinks(links: readonly Link[], max: number, keep: (link: Link) => boolean) {
  let room = max - links.filter(keep).length
  return links.filter((link) => keep(link) || room-- > 0)
}
/** The instructions, with the caveat rule when an item carries its own caveat (FR-104). */
export const withCaveats = (instructions: string, items: readonly object[]) =>
  items.some((item) => 'not_to_conclude' in item)
    ? `${instructions} ${caveatInstruction}`
    : instructions
/**
 * FR-611: an anonymous note that fails the check of `noteFindings` is refused, in words the caller
 * can act on, as write_draft refuses one (agent-side review, finding 7). Null when it passes.
 */
function refusedNote(note: string | undefined, question?: string): ToolResult | null {
  const findings = note ? noteFindings(note, question) : []
  if (!findings.length) return null
  const say = 'Nothing was sent: the note looks like it holds personal data or a secret.'
  const next =
    'Remove what looks like personal data or a secret from note, or leave note out, then call report again. Nothing was saved.'
  return {
    content: [{ type: 'text', text: `${say} ${next}` }],
    structuredContent: {
      say,
      next,
      status: 'invalid_input',
      recorded: false,
      findings: findings.map(({ code, field }) => ({ code, field })),
    },
    isError: true,
  }
}
function cursorFor(key: string, offset: number) {
  return Buffer.from(JSON.stringify({ key, offset })).toString('base64url')
}
/** A cursor from another call, or from before what agents read changed: never worth a retry. */
class StaleCursor extends Error {}
const staleCursor =
  'The cursor is from another call, or what agents read has changed since: call again without cursor.'
function cursorOffset(cursor: string | undefined, key: string) {
  if (!cursor) return 0
  let parsed: unknown
  try {
    parsed = JSON.parse(Buffer.from(cursor, 'base64url').toString('utf8'))
  } catch {
    throw new StaleCursor()
  }
  if (
    !parsed ||
    typeof parsed !== 'object' ||
    !('key' in parsed) ||
    parsed.key !== key ||
    !('offset' in parsed) ||
    !Number.isSafeInteger(parsed.offset) ||
    Number(parsed.offset) < 0
  )
    throw new StaleCursor()
  return Number(parsed.offset)
}
const pageKey = (bundle: ServingBundle, filter: unknown) =>
  createHash('sha256')
    .update(canonicalJson([bundle.edition, bundle.overlay, filter]))
    .digest('hex')

type Definition = { term: string }
/**
 * The sentences of find_context's reply (FR-344): a name nobody knows, or what it found and how.
 * A refusal brings its own.
 */
function outcomeSaid(
  body: Record<string, unknown>,
  args: unknown,
  bundle: ServingBundle,
  offset: number,
): Said {
  if (body.status === 'need_more_detail')
    return typeof body.say === 'string'
      ? { say: body.say, ...(typeof body.next === 'string' ? { next: body.next } : {}) }
      : refusedSaid(
          'The question needs a clearer metric, dimension value or domain.',
          String(body.message),
        )
  const find = args as FindArgs
  const check = body.check_report as { withheld: number }
  return findSaid(bundle, {
    status: String(body.status),
    foundBy: body.found_by === 'scope' ? 'scope' : 'words',
    total: Number(body.total),
    shown: (body.context as unknown[]).length,
    scope: (body.scope_used as ResolvedScope | undefined) ?? null,
    assumed: (body.assumed_date as { sentence: string } | undefined)?.sentence ?? null,
    readsAs: (body.dates_read as { reads_as: string } | undefined)?.reads_as ?? null,
    withheld: check.withheld,
    definitions: ((body.definitions as Definition[] | undefined) ?? []).map((d) => d.term),
    area: find.domain === undefined ? null : (findArea(find.domain, bundle.areas)?.name ?? null),
    offset,
  })
}

/** An item's kind as agents name it, and the kind it is stored as (`kindFilters`). */
type ItemKindName = keyof typeof kindFilters
const isItemKind = (kind: string | undefined): kind is ItemKindName =>
  kind !== undefined && Object.hasOwn(kindFilters, kind)
const isDefinitionKind = (kind: string | undefined): kind is (typeof definitionKinds)[number] =>
  (definitionKinds as readonly string[]).includes(kind ?? '')

/**
 * find_context's arguments as findContext reads them, for a search by words: a kind by the name it
 * is stored as, and enough of the ranking for the page asked for.
 */
const findArgsOf = (
  { kind, query, cursor: _cursor, limit: _limit, ...args }: FindContextInput,
  upTo: number,
): FindArgs => ({
  ...args,
  query: query!,
  limit: upTo,
  ...(isItemKind(kind) ? { kind: kindFilters[kind] } : {}),
})

/** Whether find_context's words or its domain name a domain, as findContext reads them. */
function namesDomain(bundle: ServingBundle, args: FindArgs) {
  return (
    args.domain !== undefined ||
    readQuery(args.query, bundle.terms, bundle.areas).used.domains.length > 0
  )
}

/** Whether a name holds every word of a list's query, as names are matched (`normalizeName`). */
function namedBy(query: string | undefined, names: readonly string[]) {
  if (!query) return true
  const words = normalizeName(query).split(' ').filter(Boolean)
  const said = names.map(normalizeName)
  return words.every((word) => said.some((name) => name.includes(word)))
}
const byName = (a: { name: string; key: string }, b: { name: string; key: string }) =>
  a.name.localeCompare(b.name, 'en') || (a.key < b.key ? -1 : a.key > b.key ? 1 : 0)
/** The first sentence of some words, as a one-line meaning: never more than a definition shows. */
const firstSentence = (words: string) =>
  quoted(words.trim().split(/\n|(?<=[.!?])\s/)[0] ?? words).text
/** A definition's owner as agents read one (FR-326): its domain's owner as a role, and its team. */
function definitionOwner(bundle: ServingBundle, areaId: string | null | undefined) {
  const area = areaId ? bundle.areas.find((a) => a.id === areaId) : undefined
  return area
    ? { domain: area.name, owner: { role: ownerRole(area.name), team: area.team } }
    : { domain: null, owner: { role: 'an admin', team: null } }
}

/**
 * Every definition an agent may see now, in the order find_context lists them: metrics and families
 * of metrics, then dimensions, then the terms people wrote, each A to Z. A family is one entry for
 * its metrics, which the Definitions page lists in it and nowhere else; a word's other names are
 * none of its own. Only words: never a calculation, the source's text past its first sentence, or
 * a person.
 */
function definitionsOf(bundle: ServingBundle, web: string | null) {
  const families = new Set(
    bundle.terms
      .filter((t) => t.kind === 'metric_group' && t.definitionRefs.length)
      .map((t) => t.key),
  )
  const shown = bundle.terms.filter((t) => termShown(bundle, t))
  const entry = (term: ServingTerm, kind: 'metric' | 'dimension') => {
    const family = families.has(term.key)
    const line = family ? null : definitionLine(term)
    return {
      key: term.key,
      name: term.name,
      names: [term.name, ...term.aliases],
      kind,
      areaId: term.areaId ?? bundle.metricArea[term.key] ?? null,
      family,
      ...(family ? { members: bundle.terms.filter((t) => t.parentKey === term.key).length } : {}),
      ...(line ? { meaning: line.definition } : {}),
      url: definitionUrl(web, term.name),
    }
  }
  const metrics = shown
    .filter((t) =>
      t.kind === 'metric' ? !(t.parentKey && families.has(t.parentKey)) : families.has(t.key),
    )
    .map((t) => entry(t, 'metric'))
  const dimensions = shown.filter((t) => t.kind === 'dimension').map((t) => entry(t, 'dimension'))
  // A term with its own meaning; a synonym is another name of what it means.
  const terms = (bundle.written ?? [])
    .filter(
      (t) =>
        t.sameAs === null &&
        !bundle.stopped.all &&
        !(t.areaId && bundle.stopped.areas.includes(t.areaId)),
    )
    .map((t) => ({
      key: writtenTermId(t.id),
      name: t.name,
      names: [t.name],
      kind: 'term' as const,
      areaId: t.areaId,
      family: false,
      ...(t.meaning?.trim() ? { meaning: firstSentence(t.meaning) } : {}),
      url: definitionUrl(web, t.name),
    }))
  return [...metrics.sort(byName), ...dimensions.sort(byName), ...terms.sort(byName)]
}

/** How a link row reads from the item it points at: who mentions, replaces or conflicts with it. */
const incoming: Readonly<Record<string, Relation>> = {
  mentions: 'mentioned_by',
  replaces: 'replaced_by',
  conflicts_with: 'conflicts_with',
}
/**
 * The items the caller may read that link to an item (FR-332, FR-334), each once for each way it
 * links, in a fixed order: by how it links (`relations`), then by id. One the caller may not see
 * is left out, as if it did not link.
 */
function linkedFrom(
  bundle: ServingBundle,
  item: ServingItem,
  today: string,
  wanted: ReadonlySet<Relation>,
  index: ReturnType<typeof linkIndex>,
) {
  const seen = new Set<string>()
  const rows = index.to(item.id).flatMap((row) => {
    const rel = incoming[row.rel]
    const from = rel && wanted.has(rel) ? index.item(row.from_item) : undefined
    if (!rel || !from || from.id === item.id || seen.has(`${rel}|${from.id}`)) return []
    if (!canRead(bundle, from, today)) return []
    seen.add(`${rel}|${from.id}`)
    return [{ rel, id: from.id, title: from.title }]
  })
  return rows.sort(
    (a, b) =>
      relations.indexOf(a.rel) - relations.indexOf(b.rel) ||
      (a.id < b.id ? -1 : a.id > b.id ? 1 : 0),
  )
}

export function createToolService(
  source: EditionSource,
  store: AnonymousStore,
  now: () => Date = () => new Date(),
  /** What a domain's source has beyond the vocabulary, for find_context; without it, nothing. */
  reads?: ServingReads,
  /** The web app's address, for each delivered item's page (FR-347); without it, a path on it. */
  web: string | null = null,
  /**
   * Who asks: an agent, whose get_context lists are capped, or Footnote's own checks, which ask
   * for every name an item applies to (`checkContextInput`).
   */
  asker: 'agent' | 'check' = 'agent',
) {
  const urlOf = (id: string) => itemUrl(web, id)
  /**
   * The replies this service gave lately, with the one domain each was about: a report can name one
   * before its record is written (records are written in batches after the response).
   */
  const issued = new Map<string, { area: string | null }>()
  const remember = (id: string, area: string | null) => {
    issued.set(id, { area })
    if (issued.size > 10_000) issued.delete(issued.keys().next().value!)
  }
  /**
   * The words of a text that a person defined in Definitions, as the agent contract gives them
   * (src/domain/served-terms.ts): background for reading the words, never a checked source.
   */
  const termsOf = (bundle: ServingBundle, text: string): TermEntry[] =>
    termsIn(text, bundle.terms, bundle.written).map((use) =>
      termEntry(use, {
        domain: (areaId) => domainName(bundle, areaId),
        url: (name) => definitionUrl(web, name),
      }),
    )
  /** A reply's sentences, with what to do with the terms it names. */
  const withTermsNext = (said: Said, terms: readonly unknown[]): Said =>
    terms.length ? { ...said, next: said.next ? `${said.next} ${termsNext}` : termsNext } : said
  /**
   * find_context (FR-338) on the live edition: with words, a search, a page at a time, and a
   * result that cannot fit the size limit loses its longest lists first; without words, or with
   * the words of a definition's kind, what there is (`listed`).
   */
  async function outcome(
    input: unknown,
    principal: Principal,
    maxBytes: number,
    onEdition: (seq: string) => void,
    today: string,
    calendar: Calendar,
  ): Promise<ToolResult> {
    const parsed = findContextInput.parse(input)
    // Naming an edition needs edition scope, as for get_context.
    if (parsed.edition && !principal.canSelectEdition)
      return fixable(
        'edition',
        'Leave out edition: only a service token with edition scope selects one.',
      )
    const bundle = await source.bundle(parsed.edition)
    onEdition(bundle.seq)
    if (parsed.query === undefined || isDefinitionKind(parsed.kind))
      return listed(parsed, bundle, maxBytes, today)
    const size = parsed.limit ?? findLimits.words
    const key = pageKey(bundle, {
        tool: 'find_context',
        query: parsed.query,
        kind: parsed.kind ?? null,
        domain: parsed.domain ?? null,
        window: parsed.window ?? null,
        day: today,
      }),
      offset = cursorOffset(parsed.cursor, key)
    const args = findArgsOf(parsed, offset + size)
    const common = {
      edition: bundle.edition,
      overlay: bundle.overlay,
      tool_schema_digest: toolSchemaDigest,
    }
    const found = findContext(
      bundle,
      args,
      today,
      // What a domain's source has beyond the vocabulary, read only for a domain named.
      reads && namesDomain(bundle, args) ? await reads.waiting() : null,
      calendar,
    )
    const { more: _more, ...body } = contextFound(found, bundle, today)
    // The page asked for: the ranking past the pages before it.
    if (Array.isArray(body.context)) body.context = body.context.slice(offset)
    // FR-342: a concise find_context leaves out the source details its definitions already say in
    // words.
    const concise = args.response_format === 'concise'
    // It names the words of the query that a person defined (FR-138).
    const terms = termsOf(bundle, args.query)
    const saidNow = (shown: Record<string, unknown>) =>
      withTermsNext(outcomeSaid(shown, args, bundle, offset), terms)
    const out: Record<string, unknown> = {
      ...saidFields(saidNow(body)),
      ...common,
      ...(concise ? { response_format: 'concise' } : {}),
      ...body,
      ...(terms.length ? { terms } : {}),
      ...(body.check_report
        ? {}
        : { check_report: report(body.status === 'matched' ? 'matched' : 'need_more_detail') }),
    }
    if (concise && Array.isArray(out.definitions))
      out.definitions = (out.definitions as Record<string, unknown>[]).map(
        ({ source: _source, ...definition }) => definition,
      )
    // Where the next page starts, as the page stands after any cut.
    const paged = () => {
      if (!Array.isArray(out.context)) return
      const end = offset + (out.context as unknown[]).length
      out.next_cursor = end < Number(out.total) ? cursorFor(key, end) : null
    }
    const limit = Math.min(maxBytes, args.max_bytes)
    // Each measure is of the whole reply: the cursor and the sentence as the page then stands.
    const measure = () => {
      paged()
      if (out.cut) Object.assign(out, saidFields(saidNow(out)))
      return byteSize(resultFor(out))
    }
    // Long lists are shortened from the end, the most useful entries first, until it fits: the
    // longest part of each list that fits is found by halving, so a large list costs few renders.
    for (const key of [
      'items',
      'context',
      'changes',
      'definitions',
      'domains',
      'metrics',
      'dimensions',
    ]) {
      const value = out[key]
      if (!Array.isArray(value) || measure() <= limit) continue
      const whole = [...(value as unknown[])]
      let fits = 0,
        over = whole.length
      out.cut = true
      while (over - fits > 1) {
        const middle = Math.floor((fits + over) / 2)
        out[key] = whole.slice(0, middle)
        if (measure() <= limit) fits = middle
        else over = middle
      }
      out[key] = whole.slice(0, fits)
    }
    // A page cut to nothing while hits remain would send the agent back to the same page.
    if (out.cut && Array.isArray(out.context) && !out.context.length && offset < Number(out.total))
      return fixable('max_bytes', 'The result cannot fit this size limit. Increase max_bytes.')
    const rendered = measure() <= limit ? resultFor(out) : null
    return rendered
      ? rendered
      : fixable('max_bytes', 'The result cannot fit this size limit. Increase max_bytes.')
  }

  /**
   * find_context's reply: what it found, with each item as the agent contract gives it (titles
   * and summaries, never a body) under context, with its page in Footnote.
   */
  function contextFound(
    body: ReturnType<typeof findContext>,
    bundle: ServingBundle,
    today: string,
  ): Record<string, unknown> {
    if (!('items' in body)) return body
    const byId = new Map(bundle.items.map((item) => [item.id, item]))
    // A search result names its item and where it applies, without the source's sentence.
    const context = body.items.map((line) => {
      const { source: _source, ...entry } = contextEntry(
        byId.get(line.id)!,
        bundle,
        today,
        urlOf(line.id),
      )
      return { ...entry, match: line.match }
    })
    // context takes the place of items, so the reply reads in the same order.
    return Object.fromEntries(
      Object.entries(body).map(([key, value]): [string, unknown] =>
        key === 'items' ? ['context', context] : [key, value],
      ),
    )
  }

  /**
   * report: what the person says about a reply, a context
   * item or a question's scope, recorded as anonymous feedback on the reply (the gap job turns
   * missing, wrong and unclear into a gap for the reply's topic, FR-606 case 3) or as a gap for the
   * scope. It names the owner who will see it, when it can, and never who asked (FR-602).
   */
  async function reportFor(
    input: unknown,
    principal: Principal,
    onEdition: (seq: string) => void,
    today: string,
    calendar: Calendar,
  ): Promise<ToolResult> {
    const args = reportInput.parse(input)
    const refused = refusedNote(args.note, args.question)
    if (refused) return refused
    const note = args.note
    const verdict = args.kind === 'helped' ? 'helpful' : args.kind
    const sent = (to: string | null, extra: Record<string, unknown> = {}, said?: Said) =>
      resultFor({
        ...saidFields(said ?? reportSaid({ kind: args.kind, to })),
        status: 'recorded',
        recorded: true,
        ...(to ? { to } : {}),
        ...extra,
      })
    if (args.reply_id !== undefined || args.context_id !== undefined) {
      let area: string | null = null
      let to: string | null = null
      // A reply id that names no reply would reach nobody: refused, with where to find one.
      const reply =
        args.reply_id !== undefined
          ? (issued.get(args.reply_id) ?? (await store.reply(args.reply_id)))
          : null
      if (args.reply_id !== undefined && !reply)
        return resultFor({
          say: 'Nothing was sent: no get_context reply of the last 90 days has that reply_id.',
          next: 'Call report again with the reply_id of the get_context reply it is about, or the context_id of the item.',
          status: 'need_more_detail',
          recorded: false,
        })
      if (args.context_id !== undefined) {
        // A context item is read as an agent reads it: one it may not see answers as one that
        // does not exist (FR-334).
        const bundle = await source.bundle()
        onEdition(bundle.seq)
        const item = bundle.items.find((i) => i.id === args.context_id)
        if (!item || !canRead(bundle, item, today))
          return resultFor({
            ...saidFields(readSaid(null)),
            status: 'no_match',
            recorded: false,
            message: 'Not found',
          })
        area = item.areaId
        to = ownerRole(domainName(bundle, item.areaId))
      } else if (reply?.area) {
        const bundle = await source.bundle()
        onEdition(bundle.seq)
        to = ownerRole(domainName(bundle, reply.area))
      }
      await store.feedback({
        delivery: args.reply_id ?? null,
        verdict,
        client: principal.client,
        note,
        area,
        item: args.context_id ?? null,
      })
      return sent(to)
    }
    const scoped =
      args.question !== undefined ||
      args.metrics !== undefined ||
      args.dimension_filters !== undefined
    if (args.kind === 'missing' && scoped) {
      const bundle = await source.bundle()
      onEdition(bundle.seq)
      const { scope } = scopeOf(
        {
          question: args.question ?? '',
          ...(args.metrics ? { metrics: args.metrics } : {}),
          ...(args.dimension_filters ? { dimension_filters: args.dimension_filters } : {}),
          ...(args.window ? { window: args.window } : {}),
          ...(args.period ? { period: args.period } : {}),
        },
        bundle,
        today,
        calendar,
      )
      if (scope.status !== 'resolved')
        return resultFor({
          ...saidFields(unreadSaid(bundle, scope.issues, args.question)),
          status: 'need_more_detail',
          recorded: false,
          options: scope.issues,
        })
      const topic = topicFor(scope.scope, bundle.metricArea)
      const id = await store.reportGap(topic, note)
      const assumed = scope.assumed ? assumedDate(scope.assumed) : null
      const to = topic.area ? ownerRole(domainName(bundle, topic.area)) : null
      return sent(
        to,
        { gap_id: id },
        reportSaid({
          kind: 'missing',
          to,
          scope: scopeWords(bundle, scope.scope, {
            show: !assumed,
            readsAs: scope.dates?.reads_as ?? null,
          }),
          assumed: assumed?.note.sentence ?? null,
          values: valuesSaid(bundle, scope.values),
        }),
      )
    }
    return resultFor({
      say: `Nothing was sent yet: it needs to know which answer or ${concepts.contextItem.name} this is about.`,
      next:
        args.kind === 'missing'
          ? "Call report again with the reply_id of the get_context reply, or context_id; with no reply, pass the question's metrics, dimension values and dates."
          : 'Call report again with the reply_id of the get_context reply, or the context_id of the item it is about.',
      status: 'need_more_detail',
      recorded: false,
    })
  }

  /**
   * find_context without words, or with the words of a definition's kind (FR-338): what there is,
   * a page at a time in a fixed order, with how many there are. Definitions come first, then the
   * context items those get_context could give the caller (`canRead`): published, for its
   * audience, not paused, and never a suggestion or a draft. A row has an item's title and summary,
   * never its text: read_context gives that.
   */
  function listed(
    args: FindContextInput,
    bundle: ServingBundle,
    maxBytes: number,
    today: string,
  ): ToolResult {
    const common = {
      edition: bundle.edition,
      overlay: bundle.overlay,
      tool_schema_digest: toolSchemaDigest,
    }
    const area = args.domain === undefined ? null : findArea(args.domain, bundle.areas)
    if (args.domain !== undefined && !area)
      return resultFor({
        ...saidFields(unknownDomainSaid),
        ...common,
        status: 'need_more_detail',
        options: [
          {
            field: 'domain',
            input: args.domain,
            options: bundle.areas.map((a) => a.name).sort((a, b) => a.localeCompare(b, 'en')),
          },
        ],
      })
    const definitions = isItemKind(args.kind)
      ? []
      : definitionsOf(bundle, web)
          .filter(
            (d) =>
              (!args.kind || d.kind === args.kind) &&
              (!area || d.areaId === area.id) &&
              namedBy(args.query, d.names),
          )
          .map(({ names: _names, areaId, ...d }) => {
            const { domain, owner } = definitionOwner(bundle, areaId)
            return {
              key: d.key,
              name: d.name,
              kind: d.kind,
              domain,
              owner,
              family: d.family,
              ...('members' in d ? { members: d.members } : {}),
              ...('meaning' in d ? { meaning: d.meaning } : {}),
              url: d.url,
            }
          })
    const items = isDefinitionKind(args.kind)
      ? []
      : bundle.items
          .filter(
            (item) =>
              item.status === 'accepted' &&
              (!isItemKind(args.kind) || item.kind === kindFilters[args.kind]) &&
              (!area || item.areaId === area.id) &&
              canRead(bundle, item, today),
          )
          .sort(
            (a, b) =>
              a.title.localeCompare(b.title, 'en') || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0),
          )
          .map((item) => {
            // A row names its item and where it applies, without the source's sentence.
            const { source: _source, ...entry } = contextEntry(item, bundle, today, urlOf(item.id))
            return { ...entry, domain: domainName(bundle, item.areaId) }
          })
    const total = definitions.length + items.length
    const key = pageKey(bundle, {
        tool: 'find_context',
        kind: args.kind ?? null,
        domain: area?.id ?? null,
        query: args.query ?? null,
        day: today,
      }),
      offset = cursorOffset(args.cursor, key)
    const page: unknown[] = [...definitions, ...items].slice(
      offset,
      offset + (args.limit ?? findLimits.list),
    )
    const render = () => {
      const shownDefinitions = Math.max(0, Math.min(page.length, definitions.length - offset))
      return resultFor({
        ...saidFields(
          listSaid({
            definitions: definitions.length,
            items: items.length,
            offset,
            shown: page.length,
          }),
        ),
        ...common,
        status: total ? 'matched' : 'no_match',
        total,
        ...(definitions.length ? { definitions: page.slice(0, shownDefinitions) } : {}),
        ...(items.length ? { context: page.slice(shownDefinitions) } : {}),
        next_cursor: offset + page.length < total ? cursorFor(key, offset + page.length) : null,
        ttlMs: 0,
        cacheScope: 'private',
      })
    }
    // A page that cannot fit the size limit ends sooner: next_cursor starts where it ends.
    const limit = Math.min(maxBytes, args.max_bytes)
    do {
      const rendered = render()
      if (byteSize(rendered) <= limit) return rendered
      page.pop()
    } while (page.length)
    return fixable('max_bytes', 'The list cannot fit this size limit. Increase max_bytes.')
  }

  /**
   * read_context for a definition (FR-353): the one definition the words name, in full, with a
   * page of the published context items about it; for words that name several, the keys to pick
   * from, and for words that name none, the closest names. A definition hidden from agents (a
   * paused domain, a waiting source member, a draft) answers like one that does not exist.
   */
  async function definitionRead(
    read: ReadInput,
    bundle: ServingBundle,
    common: Record<string, unknown>,
    limit: number,
    today: string,
    live: boolean,
  ): Promise<ToolResult> {
    const named = definitionNamed(bundle, read.id)
    if ('several' in named)
      return resultFor({
        ...saidFields(severalDefinitionsSaid(named.several.length)),
        ...common,
        status: 'need_more_detail',
        message: `'${read.id}' names ${named.several.length} definitions. Call again with one key from options.`,
        options: [{ field: 'id', input: read.id, options: named.several.map(optionOf) }],
        check_report: report('need_more_detail'),
      })
    if ('closest' in named)
      return resultFor({
        ...saidFields(unknownDefinitionSaid(named.closest.map((d) => d.term.name))),
        ...common,
        status: 'no_match',
        message: `Unknown definition '${read.id}'.${
          named.closest.length
            ? ` The closest: ${named.closest.map((d) => d.term.name).join(', ')}.`
            : ''
        } Find definitions with find_context.`,
        ...(named.closest.length
          ? { options: [{ field: 'id', input: read.id, options: named.closest.map(optionOf) }] }
          : {}),
        check_report: report('no_match'),
      })
    const found = named.found
    // What Definitions shows of it now: its family and read date (live only).
    const shown =
      live && reads && found.kind === 'vocabulary' ? await reads.definition(found.key) : null
    const about = itemsAbout(bundle, found, today)
    const key = pageKey(bundle, { tool: 'read_context', id: found.key, day: today }),
      offset = cursorOffset(read.cursor, key)
    const page = about.slice(offset, offset + 20)
    const definition = definitionEntry(
      bundle,
      found,
      shown,
      {
        owner: (areaId) => definitionOwner(bundle, areaId),
        url: (name) => definitionUrl(web, name),
      },
      { count: about.length, page },
    )
    const rendered = resultFor({
      ...saidFields(
        definitionReadSaid({ name: definition.name, kind: definition.kind, items: about.length }),
      ),
      ...common,
      status: 'matched',
      definition,
      next_cursor:
        offset + page.length < about.length ? cursorFor(key, offset + page.length) : null,
      ttlMs: 0,
      cacheScope: 'private',
      check_report: report('matched', 1),
    })
    return byteSize(rendered) <= limit
      ? rendered
      : fixable('max_bytes', 'The definition cannot fit this size limit. Increase max_bytes.')
  }

  return async function execute(
    name: ServedToolName,
    input: unknown,
    principal: Principal,
    maxBytes: number,
    record: (r: AnonymousRecord) => void,
    onEdition: (seq: string) => void = () => {},
    /** The workspace's calendar (R8): dates are read on it, and today is its zone's. */
    calendar: Calendar = UTC_CALENDAR,
    /** The caller may write and send a draft, so a Not found asks the person who may know. */
    suggests = false,
  ): Promise<ToolResult> {
    const started = performance.now()
    const date = now(),
      today = dayIn(date, calendar.timeZone)
    try {
      if (name === 'report') return await reportFor(input, principal, onEdition, today, calendar)
      if (name === 'find_context')
        return await outcome(input, principal, maxBytes, onEdition, today, calendar)
      const args =
        name === 'get_context'
          ? (asker === 'check' ? checkContextInput : getContextInput).parse(input)
          : readInput.parse(input)
      const edition = 'edition' in args ? args.edition : undefined
      if (edition && !principal.canSelectEdition)
        return fixable(
          'edition',
          'Leave out edition: only a service token with edition scope selects one.',
        )
      const bundle = await source.bundle(edition)
      onEdition(bundle.seq)
      const common = {
        edition: bundle.edition,
        overlay: bundle.overlay,
        tool_schema_digest: toolSchemaDigest,
      }
      const limit = Math.min(maxBytes, 'max_bytes' in args ? args.max_bytes : 100000)
      if (name === 'get_context') {
        // The agent contract's reply (docs/product.md, section 10).
        const scoped = args as GetContextInput
        // A question without dates is read at today, and the reply says so.
        const { scope, period } = scopeOf(scoped, bundle, today, calendar)
        const assumed =
          scope.status === 'resolved' && scope.assumed ? assumedDate(scope.assumed) : null
        // How Footnote read the dates in the question's words, said with the scope (FR-304).
        // The person's period words, read loosely, say how the same way (R11).
        const read =
          (scope.status === 'resolved' && scope.dates) ||
          (period?.provenance === 'period'
            ? { words: period.words!, reads_as: period.reads_as }
            : null)
        // What applies, ordered by the question's own words, as Ask's reads order it.
        const words = questionWords(scoped.question, bundle.terms, bundle.areas)
        const resolution = resolve(bundle, {
          scope,
          today,
          groups: noGroups,
          hiddenMetrics: [],
          sizeLimit: Number.MAX_SAFE_INTEGER,
          dependenciesAvailable: true,
          words,
        })
        // A later page of the same question starts where the reply before it ended (next_cursor).
        const pages = pageKey(bundle, {
          scope: resolution.scope,
          words,
          asker,
          day: today,
        }).slice(0, 16)
        const offset = cursorOffset(scoped.cursor, pages)
        // The words read as a name they are not exactly, and how: said, never silent.
        const readAs = (scope.loose ?? []).flatMap((hit) => {
          const term = bundle.terms.find((t) => t.key === hit.key)
          return term && termShown(bundle, term)
            ? [{ words: hit.words, name: term.name, by: hit.by }]
            : []
        })
        // The words that could have named a metric and named none, said, never dropped.
        const unread = (scope.unread ?? []).map((w) => ({
          word: w.word,
          closest: w.closest.flatMap((key) => {
            const term = bundle.terms.find((t) => t.key === key)
            return term && termShown(bundle, term) ? [term.name] : []
          }),
          ...(w.domain ? { domain: w.domain } : {}),
        }))
        // The value words that name no value here: the reply is for every value, and says so.
        const values = valuesSaid(bundle, scope.values)
        const breakdowns = breakdownsSaid(bundle, scope.breakdowns)
        const base = report(
          resolution.status,
          resolution.report.matched,
          resolution.report.withheld,
        )
        const check = {
          ...base,
          checked: resolution.report.checked,
          statements: [...base.statements, ...(assumed ? [assumed.statement] : [])],
        }
        const index = linkIndex(bundle)
        // A link that names where an asked metric is defined is the last one a cut takes.
        const asked = new Set(
          (resolution.scope?.metrics ?? []).flatMap((key) => [key, ...metricsOf(bundle, key)]),
        )
        const origin = (link: Link) =>
          link.target.source_ref !== undefined && asked.has(link.target.id)
        // A metric group asked for, or several metrics: each item names the ones it is about, so a
        // model never gives them as one figure. A reply about one metric stays as it is.
        const groups = resolution.scope ? askedGroups(bundle, resolution.scope) : []
        const metrics = resolution.scope ? askedMetrics(bundle, resolution.scope) : []
        const aboutOf = (item: ServingItem) => {
          // A family is about itself too (FR-142): a question names it, not its variants.
          const own = new Set(item.scope.metrics.flatMap((key) => [key, ...metricsOf(bundle, key)]))
          return metrics
            .filter((key) => !own.size || own.has(key))
            .map((key) => bundle.terms.find((t) => t.key === key)?.name ?? key)
        }
        const items = resolution.items.slice(offset).map((match) => {
          const item = index.item(match.id) as ServingItem
          const linked = outgoing(bundle, item, today, resolution.scope?.window, index)
          check.links_withheld += linked.withheld
          return {
            // At most 8 links an item (FR-331), even with more that name a definition.
            ...itemOutput(
              item,
              bundle,
              today,
              trimLinks(linked.links, 8, origin).slice(0, 8),
              urlOf(item.id),
            ),
            match: match.match,
            ...(metrics.length > 1 ? { about: aboutOf(item) } : {}),
            ...(match.restrictions.length
              ? {
                  applies_note: match.restrictions
                    .map((r) => `Applies to ${r.dimension}: ${r.values.join(', ')} only.`)
                    .join(' '),
                }
              : {}),
          }
        })
        // FR-150: what moves the asked metrics, apart from context. It never changes the status,
        // never takes an item's place, and a later page leaves it out: the first page told it.
        // The reply says in one line how many drivers there are; the drivers themselves come only
        // when the agent passes related_metrics: true.
        const tellable = tellableDrivers(bundle)
        const told =
          resolution.scope && tellable.length && !offset
            ? readDrivers(bundle, tellable, resolution.scope, {
                today,
                given: new Set(resolution.items.map((match) => match.id)),
              })
            : null
        let drivers = told
          ? driversPart(
              bundle,
              tellable,
              told,
              resolution.scope!.metrics,
              urlOf,
              scoped.response_format === 'concise',
            )
          : null
        const relatedCount = drivers
          ? new Set([...drivers.moved_by, ...drivers.moves].map((driver) => driver.id)).size +
            drivers.more
          : 0
        if (!relatedCount) drivers = null
        const available = drivers && !scoped.related_metrics ? driversAvailable(relatedCount) : null
        if (available) drivers = null
        // A definition question gets the definitions first: the source's words, where they come
        // from and what Footnote adds, as find_context gives them (FR-338). A cut never takes them.
        const defined =
          resolution.scope && asksDefinition(scoped.question)
            ? [...asked]
                .flatMap((key) => {
                  const term = bundle.terms.find((t) => t.key === key)
                  return term && termShown(bundle, term) ? [term] : []
                })
                .slice(0, 5)
            : []
        const definitions = defined.map((term) => definitionOf(bundle, term, today))
        // M9: what each asked metric is, in the first sentence of its source's words, in every
        // get_context reply, so the agent never calls an amount a count. A cut never takes it.
        const meant = metrics
          .flatMap((key) => {
            const term = bundle.terms.find((t) => t.key === key)
            const line = term && termShown(bundle, term) ? definitionLine(term) : null
            return line ? [line] : []
          })
          .slice(0, 5)
        // D7: dates the strict reader refused come back with the reading a person would mean, as
        // a choice in options, when the caller gave neither window nor period words.
        const loose =
          resolution.issues.some((issue) => issue.field === 'dates') &&
          !scoped.window &&
          !scoped.period
            ? looseReading(scoped.question, bundle, today, calendar)
            : null
        const options = resolution.issues.map((issue) =>
          loose && issue.field === 'dates' ? { ...issue, options: [loose] } : issue,
        )
        // The names the call sent that Footnote does not know, with the close ones, and the call
        // again when each is one spelling of one name: the agent never has to guess.
        const seen = bundle.terms.filter((t) => termShown(bundle, t))
        const nameEntries = namesOf(seen, resolution.issues)
        const retry = retryOf(seen, resolution.issues, scoped)
        const looseNext = loose
          ? `Read as people write dates, it is ${loose.reads_as}, in options: if the person meant that, call again with it as window, or with period words.`
          : null
        // The words of the question a person defined (FR-138): what they mean here, never a
        // checked source, so they change neither the items nor the answer state.
        const terms = termsOf(bundle, scoped.question)
        const delivery = randomUUID()
        const concise = scoped.response_format === 'concise'
        const instructions = withCaveats(
          [
            contextLinkInstructions,
            ...(definitions.length ? [definitionInstruction] : []),
            ...(groups.length ? [groupInstruction] : []),
            ...(assumed ? [assumed.instruction] : []),
          ].join(' '),
          [{ not_to_conclude: true }],
        )
        const dated = {
          ...(assumed ? { assumed_date: assumed.note } : {}),
          ...(read ? { dates_read: { words: read.words, reads_as: read.reads_as } } : {}),
        }
        // The domains the question is about, with what their owners wrote about them (FR-813).
        const domains = askedDomains(bundle, resolution.scope, concise)
        // Published with an owner's permission, so nobody read it before agents got it (FR-421).
        const unreviewed = (id: string) =>
          (index.item(id) as ServingItem).review?.withoutReview === true
        // The reply's status, which carries the answer state (FR-349): what is written decides it,
        // so every page of a question says the same; out of date as the items stand after any cut.
        const statusNow = () => {
          const shown = new Set(items.map((item) => item.id))
          return replyStatus({
            status: resolution.status,
            items: [
              ...items.map((item) => ({
                match: item.match,
                unverified: item.freshness === 'unverified',
                unreviewed: unreviewed(item.id),
              })),
              ...resolution.items
                .filter((match) => !shown.has(match.id))
                .map((match) => ({
                  match: match.match,
                  unverified: false,
                  unreviewed: unreviewed(match.id),
                })),
            ],
            uncovered: resolution.scope
              ? uncoveredParts(
                  bundle,
                  resolution.scope,
                  resolution.items.map((match) => ({
                    item: index.item(match.id) as ServingItem,
                    match: match.match,
                  })),
                )
              : { metrics: [], values: [] },
            assumed: !!assumed,
            withheld: heldBackOf(resolution.withheld),
          })
        }
        // How the agent reaches what the reply left out: the next page by cursor, or a larger one,
        // by the limit that cut it.
        let bySize = false
        const cutNext = () =>
          !items.length
            ? 'Call again with a higher max_bytes.'
            : bySize
              ? 'Call again with cursor set to next_cursor for the rest, or with a higher max_bytes.'
              : scoped.max_items < MOST_ITEMS
                ? contextVoice.cuts
                : 'Call again with cursor set to next_cursor for the rest.'
        // FR-344: what the reply read and did not, as it stands after any cut.
        const said = () => {
          const out = withTermsNext(
            contextSaid(
              bundle,
              {
                status: statusNow(),
                scope: resolution.scope,
                issues: resolution.issues,
                ...(nameEntries.length
                  ? { fix: { retry: retry ? retryWords(retry) : null, names: true } }
                  : {}),
                question: scoped.question,
                delivered: items.length,
                partial: items.filter((item) => item.match === 'partial').length,
                unverified: items.filter((item) => item.freshness === 'unverified').length,
                unreviewed: items.filter((item) => unreviewed(item.id)).length,
                cut: check.cut_ids.length,
                // A cut by count is reached by the cursor; a cut by size too, or by more bytes.
                ...(check.cut_ids.length ? { cutNext: cutNext() } : {}),
                withheld: resolution.withheld.map((w) => w.reason),
                assumed: assumed?.note.sentence ?? null,
                readsAs: read?.reads_as ?? null,
                groups,
                about: metrics.length > 1,
                unread,
                values,
                breakdowns,
                readAs,
                ...(scope.unkept ? { unkept: scope.unkept } : {}),
                suggests,
              },
              contextVoice,
            ),
            terms,
          )
          return looseNext
            ? { ...out, next: out.next ? `${out.next} ${looseNext}` : looseNext }
            : out
        }
        // What was looked up, in words, for the agent contract's reply.
        const askedWords = resolution.scope
          ? scopeWords(bundle, resolution.scope, { show: true, readsAs: read?.reads_as ?? null })
          : null
        // Each item as the agent contract gives it, from the items as they stand after any cut:
        // an item disagrees only with another item in the same reply.
        const entries = (full: boolean) => {
          const ids = new Set(items.map((item) => item.id))
          return items.map((item) => {
            const serving = index.item(item.id) as ServingItem
            const entry = contextEntry(serving, bundle, today, item.url, {
              disagrees: serving.conflicts.filter((id) => ids.has(id)),
            })
            const about = item.about ? { about: item.about } : {}
            if (!full) return { ...entry, ...about }
            const rest = Object.fromEntries(
              Object.entries(item).filter(([key]) => !entryKeys.has(key)),
            )
            return { ...entry, ...rest }
          })
        }
        // Where the rest of what applies starts, after the items this reply gives.
        const nextCursor = () => cursorFor(pages, offset + items.length)
        const render = () => {
          const head = {
            status: statusNow(),
            ...saidFields(said()),
            asked: askedWords,
            ...(period ? { period_read: period } : {}),
            ...(meant.length ? { defined: meant } : {}),
            ...(readAs.length ? { read_as: readAs } : {}),
            ...(nameEntries.length ? { names: nameEntries } : {}),
            ...(retry ? { retry } : {}),
            ...(unread.length || values.length || breakdowns.length
              ? {
                  unread: [
                    ...unread,
                    ...values.map((v) => ({ word: v.word, closest: v.closest, value_of: v.of })),
                    ...breakdowns.map((b) => ({
                      word: b.word,
                      closest: [...b.closest],
                      as: 'dimension',
                    })),
                  ],
                }
              : {}),
            // A reply that fits no item has no next page: only more bytes give it.
            ...(items.length && offset + items.length < resolution.items.length
              ? { next_cursor: nextCursor() }
              : {}),
          }
          return concise
            ? resultFor({
                ...head,
                context: entries(false),
                ...(drivers ? { drivers } : {}),
                ...(available ? { drivers_available: available } : {}),
                ...(terms.length ? { terms } : {}),
                ...(definitions.length ? { definitions } : {}),
                // Which one a word means is the person's to say: the agent needs what to pass back.
                ...(resolution.issues.some((issue) => issue.meanings) || loose ? { options } : {}),
                reply_id: delivery,
                ...common,
              })
            : resultFor({
                ...head,
                context: entries(true),
                ...(drivers ? { drivers } : {}),
                ...(available ? { drivers_available: available } : {}),
                ...(terms.length ? { terms } : {}),
                reply_id: delivery,
                ...common,
                response_format: 'full',
                scope_used: resolution.scope,
                ...dated,
                ...(domains.length ? { domains } : {}),
                ...(definitions.length ? { definitions } : {}),
                options,
                check_report: check,
                instructions,
              })
        }
        const cutItem = () => {
          check.cut = true
          check.cut_ids.push(items.pop()!.id)
        }
        // Items past max_items go first, so their links never cost the delivered items theirs.
        while (items.length > scoped.max_items) cutItem()
        // The drivers part goes before anything of the context: it never costs an item its place.
        if (drivers && byteSize(render()) > limit) drivers = null
        // What a domain is, in full, is background: it goes before any link or item; its summary
        // line stays (FR-321).
        if (byteSize(render()) > limit) for (const domain of domains) delete domain.description
        for (const max of [5, 0])
          if (byteSize(render()) > limit)
            for (const item of items) {
              const kept = trimLinks(item.links, max, origin)
              if (kept.length < item.links.length) check.cut = true
              item.links = kept
            }
        if (byteSize(render()) > limit)
          for (const item of items) {
            if (item.links.length) check.cut = true
            item.links = []
          }
        while (items.length && byteSize(render()) > limit) {
          bySize = true
          cutItem()
        }
        const output = render()
        if (byteSize(output) > limit)
          return fixable(
            'max_bytes',
            'The required report cannot fit this size limit. Increase max_bytes.',
          )
        // Words left over make the call Partly read: a topic of its own, by count, never the words.
        const topic = resolution.scope
          ? topicFor(resolution.scope, bundle.metricArea, leftOver(scope) > 0)
          : null
        remember(delivery, topic?.area ?? null)
        record({
          kind: 'delivery',
          value: {
            id: delivery,
            hour: hour(date),
            client: principal.client,
            caller: principal.caller,
            edition: bundle.seq,
            overlay: bundle.overlay,
            digest: toolSchemaDigest,
            topic,
            scope: resolution.scope
              ? { ...resolution.scope, today, max_items: scoped.max_items, max_bytes: limit }
              : null,
            status: resolution.status,
            // What Observability counts (FR-620): the state the reply gave, as it was given.
            state: stateOfStatus(statusNow()),
            delivered: items.map((i, rank) => ({
              id: i.id,
              v: i.version,
              rank: offset + rank,
              label: i.freshness,
            })),
            withheld: resolution.withheld,
            cut: check.cut,
            bytes: byteSize(output),
            duration: Math.round(performance.now() - started),
          },
        })
        return output
      }
      // read_context (FR-353): an item, by its id, with its links one step out and in.
      const read = readInput.parse(input)
      // Anything but a context item's id names a definition (FR-353).
      if (!itemIdPattern.test(read.id))
        return await definitionRead(read, bundle, common, limit, today, edition === undefined)
      const item = bundle.items.find((i) => i.id === read.id)
      if (!item || !canRead(bundle, item, today))
        return resultFor({
          ...saidFields(readSaid(null)),
          ...common,
          status: 'no_match',
          message: 'Not found',
          check_report: report('no_match'),
        })
      const wanted = new Set<Relation>(read.relations ?? relations)
      const index = linkIndex(bundle)
      const links = outgoing(bundle, item, today, undefined, index, wanted)
      const linksIn = linkedFrom(bundle, item, today, wanted, index)
      const key = pageKey(bundle, {
          tool: name,
          id: read.id,
          relations: read.relations ? [...wanted].sort() : null,
          day: today,
        }),
        offset = cursorOffset(read.cursor, key)
      const page = linksIn.slice(offset, offset + 20)
      const more = offset + page.length < linksIn.length
      const { links: _links, ...shown } = itemOutput(item, bundle, today, [], urlOf(item.id))
      // The whole item as the agent contract gives it, then the item's other details.
      const whole = {
        ...contextEntry(item, bundle, today, urlOf(item.id)),
        ...Object.fromEntries(Object.entries(shown).filter(([k]) => !entryKeys.has(k))),
      }
      // The words of the item a person defined (FR-138).
      const terms = termsOf(bundle, [item.title, item.summary, item.body ?? ''].join('\n'))
      const out = {
        ...saidFields(
          withTermsNext(
            readSaid({ kind: agentKinds[item.kind], version: item.version, more }),
            terms,
          ),
        ),
        ...common,
        status: 'matched',
        context: whole,
        ...(terms.length ? { terms } : {}),
        links_out: links.links,
        links_in: { count: linksIn.length, items: page },
        next_cursor: more ? cursorFor(key, offset + page.length) : null,
        ttlMs: 0,
        cacheScope: 'private',
        check_report: {
          ...report('matched', 1),
          links_withheld: links.withheld,
          statements: [coverageStatement, linkStatement],
        },
        instructions: withCaveats(contextLinkInstructions, [whole]),
      }
      const rendered = resultFor(out)
      return byteSize(rendered) <= limit
        ? rendered
        : fixable('max_bytes', 'The item cannot fit this size limit. Increase max_bytes.')
    } catch (error) {
      // Arguments that do not fit say what to change, as the gateway says it (FR-345): only a
      // service that could not look is check_failed.
      if (error instanceof z.ZodError) return invalidInputResult(name, error.issues)
      return error instanceof StaleCursor ? fixable('cursor', staleCursor) : failure()
    }
  }
}
