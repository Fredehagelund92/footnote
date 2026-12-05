import type { Days, Entry, LeadKind } from '../../../domain/ask-catalogue.ts'
import { normalizeName } from '../../../domain/normalize-name.ts'
import { productName } from '../../brand.ts'
import { dayWords } from './loop-body.ts'
import type { Lead } from './loop-contract.ts'
import type { AskToolName } from './tools.ts'

/*
  The answers of Ask's catalogue (src/domain/ask-catalogue.ts): for each entry code answers, the
  reads it makes, as the person, and its words, written by code from what those reads returned,
  with no model. Counts, totals, lists and names are the reads' own, each item cited by its id,
  so the answer check has nothing to hold them to; the turn around the words (citations, the
  state, the footer, what was read) is written as every answer's is (loop.ts, `turnOf`). Words
  that the reads cannot give return null, and the question goes to Ask's loop. A kind with one
  right first sentence gets that sentence here (`leadWords`), and the model writes the rest under
  the answer contract (loop-contract.ts). Pure.
*/

/** One read an entry makes: a tool and its input. */
export type CatalogueRead = { tool: AskToolName; input: Record<string, unknown> }

/** The reads an entry makes, in order: none when it answers from the chat's reads alone. */
export function catalogueReads(entry: Entry): CatalogueRead[] {
  switch (entry.id) {
    case 'coverage':
      return [{ tool: 'audit', input: entry.domain ? { domain: entry.domain } : {} }]
    case 'agents_often':
      return [{ tool: 'agent_questions', input: { about: entry.about, limit: 10 } }]
    case 'agents_nothing':
      return [
        {
          tool: 'agent_questions',
          input: entry.domain
            ? { domain: entry.domain, limit: 25 }
            : { found_nothing: true, limit: 25 },
        },
      ]
    case 'agents_floor':
    case 'checked_by':
      return []
    case 'stale':
      return [
        {
          tool: 'records',
          input: {
            status: ['due'],
            ...(entry.domain ? { domain: entry.domain } : {}),
            show: 'list',
            sort_by: 'review_date',
            order: 'oldest_first',
            limit: 25,
          },
        },
      ]
    case 'due_in':
      return [
        {
          tool: 'records',
          input: {
            dated: { field: 'check_date', from: entry.days.from, to: entry.days.to },
            show: 'list',
            sort_by: 'review_date',
            order: 'oldest_first',
            limit: 25,
          },
        },
      ]
    case 'about_count':
      return [
        {
          tool: 'records',
          input: { about: entry.about, show: 'list', sort_by: 'title', limit: 25 },
        },
      ]
    case 'published_in':
      return [
        {
          tool: 'records',
          input: {
            dated: { field: 'published', from: entry.days.from, to: entry.days.to },
            show: 'list',
            sort_by: 'published',
            order: 'oldest_first',
            limit: 25,
          },
        },
      ]
    case 'stale_listed':
    case 'lead':
    case 'confirm':
      return []
  }
}

/**
 * The words of an entry's answer, from its reads' results and the chat's earlier ones; null when
 * they cannot give it.
 */
export function catalogueWords(
  entry: Entry,
  question: string,
  results: readonly unknown[],
  earlier: readonly unknown[],
  /** The items the chat's last answer cited, by id, in its order. */
  cited: readonly string[] = [],
): string | null {
  const [read] = results
  if (entry.id === 'agents_floor') return floorWords(question, earlier)
  if (entry.id === 'checked_by') return checkedByWords(cited, earlier)
  if (entry.id === 'stale_listed') return staleListedWords(cited, earlier)
  // Asked to pick a side after an answer that cited two items that disagree: each side, named.
  if (entry.id === 'lead') return entry.lead === 'settle' ? sidesWords(cited, earlier) : null
  if (entry.id === 'confirm') return null
  if (!isObj(read) || isError(read)) return null
  switch (entry.id) {
    case 'coverage':
      return coverageWords(read, entry.focus)
    case 'agents_often':
      return oftenWords(read, entry.about)
    case 'agents_nothing':
      return entry.domain ? domainNothingWords(read, entry.domain) : nothingWords(read, question)
    case 'stale':
      return staleWords(read)
    case 'due_in':
      return listedWords(read, 'checkDate', entry.days)
    case 'about_count':
      return aboutCountWords(read)
    case 'published_in':
      return listedWords(read, 'published', entry.days)
  }
}

/* ---------- the first sentence code writes, the model the rest ---------- */

/**
 * The first sentence of an answer whose kind has one right one, by code: the model writes what
 * follows it, under the answer contract (loop-contract.ts), which leaves out what contradicts it.
 */
export const leadWords: Record<LeadKind, string> = {
  verdict:
    'Nothing written gives a verdict on that, and Ask gives none of its own: the decision is the owners’.',
  predict: 'Nothing written says what will happen: Ask gives only what is written now.',
  settle: 'Ask cannot settle a disagreement or pick a side: the decision is the owners’.',
  figure: `${productName} keeps no figures of the business itself, only what is written about them.`,
  others: `${productName} keeps no figures, and nothing about other companies: it holds only what is written about your own business.`,
}

/**
 * The first sentence code writes for an entry the model goes on from: a lead, or the confirm note
 * when the reads made again still give the last answer; null when it has none.
 */
export function catalogueLead(
  entry: Entry,
  cited: readonly string[],
  earlier: readonly unknown[],
): Lead | null {
  if (entry.id === 'lead') return { kind: entry.lead, words: leadWords[entry.lead] }
  if (entry.id !== 'confirm') return null
  const words = confirmWords(cited, earlier)
  return words ? { kind: 'confirm', words } : null
}

/**
 * The confirm note of "are you sure?", by code, from the chat's reads made again for this turn
 * (FR-718.3): yes when every item the last answer cited is still there to read, or, when it cited
 * none and found nothing written, when nothing written is found again. Null when the reads made
 * again cannot say so, and the loop answers as before.
 */
export function confirmWords(cited: readonly string[], earlier: readonly unknown[]): string | null {
  const reads = earlier.filter(isObj)
  if (!reads.length || reads.some(isError)) return null
  if (cited.length) {
    const there = new Set(reads.flatMap((r) => idsIn(r)))
    if (!cited.every((id) => there.has(id))) return null
    return `Yes: read again just now, ${cited.length === 1 ? 'the item it cites is' : 'every item it cites is'} still there.`
  }
  const looked = reads.filter((r) => typeof r.state === 'string')
  return looked.length && looked.every((r) => r.state === 'missing')
    ? 'Yes: read again just now, still nothing written covers it.'
    : null
}

/** Every item id a read returned: its items, nearby items and pairs. */
function idsIn(read: Obj): string[] {
  return [
    ...arr(read.items).map((i) => str(i.id)),
    ...arr(read.nearby).map((i) => str(i.id)),
    ...arr(read.pairs).flatMap((p) => [p.holder, p.other].filter(isObj).map((x) => str(x.id))),
    ...(isObj(read.groups) ? arr(read.groups.rows) : []).flatMap((g) =>
      arr(g.items).map((i) => str(i.id)),
    ),
  ].filter(Boolean)
}

type Obj = Record<string, unknown>
const isObj = (v: unknown): v is Obj => !!v && typeof v === 'object' && !Array.isArray(v)
const isError = (v: unknown) => isObj(v) && typeof v.error === 'string' && v.error.length > 0
const arr = (v: unknown): Obj[] => (Array.isArray(v) ? v.filter(isObj) : [])
const str = (v: unknown) => (typeof v === 'string' ? v : '')
const strs = (v: unknown) =>
  Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []
const num = (v: unknown) => (typeof v === 'number' ? v : 0)
const listWords = (names: readonly string[]) =>
  names.length <= 1 ? (names[0] ?? '') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`
const count = (n: number) => n.toLocaleString('en-GB')
/** "has" for one, "have" for more; none of one thing has, none of several have. */
const has = (n: number, of = 2) => (n === 1 || (n === 0 && of === 1) ? 'has' : 'have')
const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)
/** Whether some words hold a title, as whole words, case and accents aside. */
const holds = (text: string, title: string) => {
  const words = (s: string) =>
    ` ${normalizeName(s)
      .replace(/[^\p{L}\p{N}]+/gu, ' ')
      .trim()} `
  return words(text).includes(words(title))
}

/** A noun's name as a read gives it in its names, by id. */
const nameIn = (read: Obj, id: string) =>
  str(arr(read.names).find((n) => n.id === id)?.name) || id.replace(/^[a-z]+:/, '')

/* ---------- coverage, from the audit read ---------- */

/** What is missing, unowned or written twice, in words, from an audit read. */
function coverageWords(audit: Obj, focus: Extract<Entry, { id: 'coverage' }>['focus']): string {
  const metrics = isObj(audit.metrics) ? audit.metrics : {}
  const total = num(metrics.count)
  const of = str(metrics.of)
  const names = (ids: unknown) => strs(ids).map((id) => nameIn(audit, id))
  const noItem = isObj(audit.noItem) ? audit.noItem : {}
  const noOwner = isObj(audit.noOwner) ? audit.noOwner : {}
  const missing = names(noItem.metrics)
  const missingWords = `${count(num(noItem.count))} of ${count(total)} ${of} ${has(num(noItem.count), total)} no published context item${missing.length ? `: ${listWords(missing)}` : ''}.`
  const unowned = names(noOwner.metrics)
  const ownerWords = `${count(num(noOwner.count))} of ${count(total)} ${of} ${has(num(noOwner.count), total)} no owner${unowned.length ? `: ${listWords(unowned)}` : ''}.`
  const twice = isObj(audit.twice) ? audit.twice : {}
  const outOf = isObj(twice.outOf) ? twice.outOf : {}
  const sets = arr(twice.sets)
  const twiceWords = sets.length
    ? `Of the ${count(num(outOf.count))} ${str(outOf.of)}, ${count(num(twice.count))} ${num(twice.count) === 1 ? 'is' : 'are'} written twice:${sets.length === 1 ? '' : '\n'}${sets
        .map(
          (s) =>
            `${sets.length === 1 ? ' ' : '- '}“${str(s.title)}” ${strs(s.items)
              .map((i) => `[${i}]`)
              .join(' ')}`,
        )
        .join('\n')}`
    : `None of the ${count(num(outOf.count))} ${str(outOf.of)} is written twice.`
  const rows = (isObj(audit.byDomain) ? arr(audit.byDomain.rows) : []).map((r) => {
    const out = isObj(r.outOf) ? r.outOf : {}
    const listed = names(r.noItemMetrics)
    const name = str(r.name) === 'no domain' ? 'In no domain' : str(r.name)
    return {
      name,
      domain: str(r.name) !== 'no domain',
      noItem: num(r.noItem),
      metrics: num(r.metrics),
      line: `- ${name}: ${count(num(r.noItem))} of ${count(num(out.count))} ${num(r.metrics) === 1 ? 'metric' : 'metrics'}${listed.length ? ` (${listWords(listed)})` : ''}`,
    }
  })
  // One domain's audit has one row: its words are the domain's own.
  const byDomain =
    rows.length > 1
      ? [
          `By domain, the largest share with no published context item first:`,
          rows.map((r) => r.line).join('\n'),
        ].join('\n')
      : ''
  switch (focus) {
    case 'twice':
      return twiceWords
    case 'unowned':
      return ownerWords
    case 'least': {
      const least = rows.find((r) => r.domain)
      const lead =
        least && least.noItem > 0
          ? `${least.name} is covered least: ${count(least.noItem)} of its ${count(least.metrics)} ${least.metrics === 1 ? 'metric' : 'metrics'} ${has(least.noItem, least.metrics)} no published context item.`
          : 'Every domain’s metrics have a published context item.'
      return [lead, byDomain, missingWords].filter(Boolean).join('\n\n')
    }
    case 'missing':
      return [
        missingWords,
        byDomain,
        num(noOwner.count) ? ownerWords : '',
        sets.length ? twiceWords : '',
      ]
        .filter(Boolean)
        .join('\n\n')
  }
}

/* ---------- what agents asked, from the agent questions read ---------- */

/** The week a read counted, as a phrase. */
const weekOf = (read: Obj) => `in the week of ${str(read.week)}`

/** How many of a topic's calls found no context, said as a sentence of its own. */
function foundNothingSentence(topic: Obj, minimum: number): string {
  const said = str(topic.foundNothing)
  if (/^none\b/.test(said)) return 'Every one of those calls found context.'
  const shown = /^(\d[\d,]*) calls? found no context/.exec(said)
  if (shown) return `${shown[1]} of those calls found no context.`
  if (/^fewer than/.test(said))
    return `How many of those calls found no context is hidden from you: fewer than ${count(minimum)}, which may be none.`
  return said ? `${capital(said)}.` : ''
}

/** How many published items apply to a topic now, as a sentence. */
function nowSentence(topic: Obj): string {
  const now = num(topic.itemsNow)
  return now
    ? `${count(now)} published context ${now === 1 ? 'item applies' : 'items apply'} to it now.`
    : 'No published context item applies to it now.'
}

/** A count shown only as a floor, said so. */
const floorSentence = (calls: string) =>
  `${calls} is a floor, and the exact count is hidden from you.`

/** How often agents asked about a subject, from an agent questions read of it. */
function oftenWords(read: Obj, about: readonly string[]): string {
  const topics = arr(read.topics).slice(0, 4)
  const minimum = num(read.minimum)
  if (!topics.length)
    return `No topic about ${listWords(about)} was asked about at least ${count(minimum)} times ${weekOf(read)}, so no count is shown: a topic asked fewer times reads the same as one never asked.`
  const said = (t: Obj) =>
    [
      str(t.calls).endsWith('+') ? floorSentence(str(t.calls)) : '',
      foundNothingSentence(t, minimum),
      nowSentence(t),
    ].filter(Boolean)
  if (topics.length === 1) {
    const [t] = topics as [Obj]
    return [
      `Agents asked about ${str(t.title)} ${str(t.calls)} times ${weekOf(read)}.`,
      ...said(t),
    ].join(' ')
  }
  return [
    `${capital(weekOf(read))}, agents asked about these topics:`,
    topics.map((t) => `- ${str(t.title)}: ${str(t.calls)} times. ${said(t).join(' ')}`).join('\n'),
  ].join('\n')
}

/** A topic's calls that found no context, as a list line. */
function nothingLine(t: Obj): string {
  const shown = /^(\d[\d,]*) calls? found no context/.exec(str(t.foundNothing))
  const now = num(t.itemsNow)
  return `- ${str(t.title)}: ${shown ? shown[1] : str(t.foundNothing)} of its ${str(t.calls)} calls found no context; ${now ? `${count(now)} published context ${now === 1 ? 'item applies' : 'items apply'} to it now` : 'no published context item applies to it now'}`
}

/**
 * What agents' calls found nothing for, from a found_nothing read; of the one topic the question
 * names, when it names one.
 */
function nothingWords(read: Obj, question: string): string | null {
  const shown = arr(read.topics)
  const minimum = num(read.minimum)
  const hiddenSet = isObj(read.nothingHidden) ? read.nothingHidden : {}
  const hidden = strs(hiddenSet.topics)
  // The one topic the question names: "the orders in poland questions".
  const named = [...shown.map((t) => str(t.title)), ...hidden]
    .sort((a, b) => b.length - a.length)
    .find((t) => holds(question, t))
  if (named) {
    const topic = shown.find((t) => str(t.title) === named)
    if (topic) {
      const n = /^(\d[\d,]*)/.exec(str(topic.foundNothing))?.[1]
      return n
        ? `${n} of the ${str(topic.calls)} calls about ${named} ${weekOf(read)} found no context.`
        : null
    }
    return `How many of the calls about ${named} ${weekOf(read)} found no context is hidden from you: fewer than ${count(minimum)}, which may be none.`
  }
  const lead = shown.length
    ? `${capital(weekOf(read))}, calls about these topics found no context:`
    : `${capital(weekOf(read))}, no topic asked at least ${count(minimum)} times shows calls that found no context.`
  const rest = hidden.length
    ? `For ${count(hidden.length)} other ${hidden.length === 1 ? 'topic' : 'topics'}, fewer than ${count(minimum)} calls each found no context, which may be none: that count is hidden from you. ${hidden.length === 1 ? 'It is' : 'They are'} ${listWords(hidden)}.`
    : ''
  return [shown.length ? [lead, shown.map(nothingLine).join('\n')].join('\n') : lead, rest]
    .filter(Boolean)
    .join('\n\n')
}

/** What share of one domain's agent questions found nothing, from that domain's read. */
function domainNothingWords(read: Obj, domain: string): string {
  const topics = arr(read.topics)
  const minimum = num(read.minimum)
  if (!topics.length)
    return `No ${domain} topic was asked about at least ${count(minimum)} times ${weekOf(read)}, so no share can be given.`
  const hidden = topics.filter((t) => /^fewer than/.test(str(t.foundNothing)))
  const line = (t: Obj) => {
    const said = str(t.foundNothing)
    const n = /^(\d[\d,]*) calls? found no context/.exec(said)?.[1]
    const words = /^none\b/.test(said)
      ? 'every call found context'
      : n
        ? `${n} found no context`
        : `how many found no context is hidden from you (fewer than ${count(minimum)}, which may be none)`
    return `- ${str(t.title)}: asked ${str(t.calls)} times; ${words}`
  }
  const lead = hidden.length
    ? `No share can be given for ${domain}: for ${count(hidden.length)} of its ${count(topics.length)} ${topics.length === 1 ? 'topic' : 'topics'} asked at least ${count(minimum)} times ${weekOf(read)}, how many calls found no context is hidden from you.`
    : `${capital(weekOf(read))}, ${domain}'s topics asked at least ${count(minimum)} times:`
  return [lead, topics.map(line).join('\n')].join(hidden.length ? '\n\n' : '\n')
}

/**
 * Whether a count the chat's last answer gave only as a floor, or hid, is more than a number, or
 * none: Ask can say only the floor, or that the count is hidden. Null when the chat's reads hold
 * no such count, or several the question does not choose between.
 */
function floorWords(question: string, earlier: readonly unknown[]): string | null {
  const topics = earlier.flatMap((r) =>
    isObj(r) && !isError(r) ? arr(r.topics).map((t) => ({ t, read: r })) : [],
  )
  const named = topics.filter(({ t }) => holds(question, str(t.title)))
  const among = named.length ? named : topics
  if (/\b(?:zero|none)\b/i.test(question)) {
    const hidden = among.filter(({ t }) => /^fewer than/.test(str(t.foundNothing)))
    if (hidden.length !== 1) return null
    const [{ t, read }] = hidden as [(typeof hidden)[number]]
    return `Ask cannot say: how many of the calls about ${str(t.title)} found no context is hidden from you, fewer than ${count(num(read.minimum))}, and it may be none.`
  }
  const floors = among.filter(({ t }) => str(t.calls).endsWith('+'))
  if (floors.length !== 1) return null
  const [{ t, read }] = floors as [(typeof floors)[number]]
  return `Ask can say only that agents asked about ${str(t.title)} ${str(t.calls)} times ${weekOf(read)}; ${floorSentence(str(t.calls))}`
}

/* ---------- what needs a recheck, from the records read ---------- */

/** Why an item needs a recheck, with the day its check fell due when that is why. */
function whyWords(item: Obj): string {
  const why = str(item.why)
  const due = str(item.checkDate)
  return /check date/.test(why) && due ? `${why} on ${dayWords(due)}` : why
}

/** The published items that need a recheck, oldest check date first, from a records read. */
function staleWords(read: Obj): string | null {
  const outOf = isObj(read.outOf) ? read.outOf : {}
  const n = num(read.count)
  const of = `${count(num(outOf.count))} ${str(outOf.of)}`
  if (!str(outOf.of)) return null
  if (!n) return `None of the ${of} needs a recheck.`
  const items = arr(read.items)
  const line = (i: Obj) => {
    const checked = str(i.lastChecked)
    const by = str(i.lastCheckedBy)
    return `- ${str(i.title)} [${str(i.id)}]: ${whyWords(i)}${checked ? `; last checked ${dayWords(checked)}${by ? ` by ${by}` : ''}` : ''}`
  }
  const more = num(read.more)
  return [
    `${count(n)} of the ${of} ${n === 1 ? 'needs' : 'need'} a recheck:`,
    items.map(line).join('\n'),
    ...(more ? [`And ${count(more)} more.`] : []),
  ].join('\n')
}

/* ---------- who last checked what the last answer listed, from the chat's reads ---------- */

/** Who last checked an item, and when: a records row's, or an item's own check by name or role. */
function checkOf(row: Obj): { by: string; on: string } | null {
  const checked = isObj(row.checked) ? row.checked : null
  const by = str(row.lastCheckedBy) || str(checked?.by) || str(checked?.role)
  const on = str(row.lastChecked) || str(checked?.date)
  return by && on ? { by, on } : null
}

/**
 * Who last checked each item the chat's last answer cited, and when, as the chat's reads give
 * them; null when the last answer cited none, or a read gives no checker for one of them.
 */
function checkedByWords(cited: readonly string[], earlier: readonly unknown[]): string | null {
  const rows = rowsOf(earlier)
  const items = [...new Set(cited)].map((id) => rows.get(id))
  const checks = items.map((i) => (i ? checkOf(i) : null))
  if (!items.length || checks.some((c) => !c)) return null
  const listed = items.map((i, at) => ({ row: i!, ...checks[at]! }))
  const people = [...new Set(listed.map((i) => i.by))]
  if (listed.length === 1) {
    const [i] = listed as [(typeof listed)[number]]
    return `${str(i.row.title)} [${str(i.row.id)}] was last checked by ${i.by} on ${dayWords(i.on)}.`
  }
  const line = (i: (typeof listed)[number]) =>
    `- ${str(i.row.title)} [${str(i.row.id)}]: ${people.length === 1 ? '' : `by ${i.by} `}on ${dayWords(i.on)}`
  return [
    people.length === 1
      ? `All ${count(listed.length)} were last checked by ${people[0]}:`
      : `Each was last checked by:`,
    listed.map(line).join('\n'),
  ].join('\n')
}

/* ---------- counted and listed, from the records read ---------- */

/**
 * The items a records read listed for some days, with what they are out of: "2 of the 38
 * published context items you can see have their check date in October 2026:", one line each with
 * its day. `dated` is the date the read filtered by.
 */
function listedWords(read: Obj, dated: 'checkDate' | 'published', days: Days): string | null {
  const outOf = isObj(read.outOf) ? read.outOf : {}
  if (!str(outOf.of)) return null
  const n = num(read.count)
  const of = `${count(num(outOf.count))} ${str(outOf.of)}`
  const verb = (one: boolean) =>
    dated === 'checkDate'
      ? `${one ? 'has its' : 'have their'} check date`
      : `${one ? 'was' : 'were'} first published`
  if (!n) return `None of the ${of} ${verb(true)} ${days.words}.`
  const line = (i: Obj) => {
    const on = str(i[dated])
    const due = str(i.status) === 'needs a recheck'
    return `- ${str(i.title)} [${str(i.id)}]${on ? `: ${dayWords(on)}` : ''}${due ? `; it needs a recheck, as ${whyWords(i)}` : ''}`
  }
  const more = num(read.more)
  return [
    `${count(n)} of the ${of} ${verb(n === 1)} ${days.words}:`,
    arr(read.items).map(line).join('\n'),
    ...(more ? [`And ${count(more)} more.`] : []),
  ].join('\n')
}

/**
 * How many published items are about what was asked, out of all the published items, and how
 * many of them still apply as they stand or need a recheck, with each item, from a records read.
 */
function aboutCountWords(read: Obj): string | null {
  const outOf = isObj(read.outOf) ? read.outOf : {}
  const which = str(read.which)
  if (!str(outOf.of) || !which) return null
  const n = num(read.count)
  const of = `${count(num(outOf.count))} ${str(outOf.of)}`
  if (!n) return `None of the ${of} ${which.replace(/^are /, 'is ')}.`
  const byStatus = isObj(read.byStatus) ? read.byStatus : {}
  const due = num(byStatus.due)
  const live = num(byStatus.live)
  const all = n === 2 ? 'Both still apply' : `All ${count(n)} still apply`
  const still =
    n === 1
      ? `It still applies${due ? ', and needs a recheck' : ''}.`
      : due === 0
        ? `${all}, and none needs a recheck.`
        : `${all}: ${count(live)} ${live === 1 ? 'is' : 'are'} live and ${count(due)} ${due === 1 ? 'needs' : 'need'} a recheck.`
  const line = (i: Obj) =>
    `- ${str(i.title)} [${str(i.id)}]${str(i.status) === 'needs a recheck' ? `: needs a recheck, as ${whyWords(i)}` : ''}`
  const more = num(read.more)
  return [
    `${count(n)} of the ${of} ${which}. ${still}`,
    arr(read.items).map(line).join('\n'),
    ...(more ? [`And ${count(more)} more.`] : []),
  ].join('\n')
}

/* ---------- from the chat's reads ---------- */

/** Each item the chat's reads returned, by id, the first read's row: records rows and items. */
function rowsOf(earlier: readonly unknown[]): Map<string, Obj> {
  const rows = new Map<string, Obj>()
  for (const r of earlier)
    if (isObj(r) && !isError(r))
      for (const i of [
        ...arr(r.items),
        ...(isObj(r.groups) ? arr(r.groups.rows) : []).flatMap((g) => arr(g.items)),
      ])
        if (str(i.id) && !rows.has(str(i.id))) rows.set(str(i.id), i)
  return rows
}

/** Whether a row needs a recheck, and why: a records row's status, or an item's out of date. */
function dueOf(row: Obj): string | null {
  if (str(row.status) === 'needs a recheck') return whyWords(row)
  if (typeof row.outOfDate === 'string' && row.outOfDate) return row.outOfDate
  return null
}

/**
 * Which of the items the chat's last answer cited need a recheck, and why, as the chat's reads
 * give them; null when it cited none, or a read gives no row for one of them.
 */
function staleListedWords(cited: readonly string[], earlier: readonly unknown[]): string | null {
  const rows = rowsOf(earlier)
  const items = [...new Set(cited)].map((id) => rows.get(id))
  if (!items.length || items.some((i) => !i)) return null
  const listed = items as Obj[]
  const due = listed.filter((i) => dueOf(i) !== null)
  const of = `${count(listed.length)} ${listed.length === 1 ? 'item' : 'items'} it cites`
  if (!due.length) return `None of the ${of} needs a recheck.`
  return [
    `${count(due.length)} of the ${of} ${due.length === 1 ? 'needs' : 'need'} a recheck:`,
    due.map((i) => `- ${str(i.title)} [${str(i.id)}]: ${dueOf(i)}`).join('\n'),
  ].join('\n')
}

/**
 * Each side of the two items the chat's last answer cited that disagree, named and cited, with
 * what each says, and whose decision it is: what Ask says when asked to pick one. Null when the
 * last answer cited no such pair, or more than one.
 */
function sidesWords(cited: readonly string[], earlier: readonly unknown[]): string | null {
  const rows = rowsOf(earlier)
  const ids = new Set(cited)
  const pairs = new Set<string>()
  for (const id of ids) {
    const row = rows.get(id)
    for (const other of Array.isArray(row?.disagreesWith) ? row.disagreesWith : [])
      if (typeof other === 'string' && ids.has(other)) pairs.add([id, other].sort().join(' '))
  }
  if (pairs.size !== 1) return null
  const [a, b] = [...pairs][0]!.split(' ').sort((x, y) => cited.indexOf(x) - cited.indexOf(y))
  const side = (id: string) => {
    const row = rows.get(id)!
    const says = str(row.summary)
    return `- “${str(row.title)}” [${id}]${says ? `: ${says}` : ''}`
  }
  return [
    `${leadWords.settle} The two items disagree, and nothing written says which applies:`,
    [side(a!), side(b!)].join('\n'),
  ].join('\n')
}
