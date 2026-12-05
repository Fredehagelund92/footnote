import type { Entry } from '../../../domain/ask-catalogue.ts'
import { normalizeName } from '../../../domain/normalize-name.ts'
import { dayWords } from './loop-body.ts'
import type { AskToolName } from './tools.ts'

/*
  The answers of Ask's catalogue (src/domain/ask-catalogue.ts): for each entry code answers, the
  reads it makes, as the person, and its words, written by code from what those reads returned,
  with no model. Counts, totals, lists and names are the reads' own, each item cited by its id,
  so the answer check has nothing to hold them to; the turn around the words (citations, the
  state, the footer, what was read) is written as every answer's is (loop.ts, `turnOf`). Words
  that the reads cannot give return null, and the question goes to Ask's loop. Pure.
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
  }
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

/**
 * Who last checked each item the chat's last answer cited, and when, as the chat's records reads
 * give them; null when the last answer cited none, or a read gives no checker for one of them.
 */
function checkedByWords(cited: readonly string[], earlier: readonly unknown[]): string | null {
  const rows = new Map<string, Obj>()
  for (const r of earlier)
    if (isObj(r) && !isError(r))
      for (const i of arr(r.items)) if (str(i.id) && !rows.has(str(i.id))) rows.set(str(i.id), i)
  const items = [...new Set(cited)].map((id) => rows.get(id))
  if (!items.length || items.some((i) => !i || !str(i.lastCheckedBy) || !str(i.lastChecked)))
    return null
  const listed = items as Obj[]
  const people = [...new Set(listed.map((i) => str(i.lastCheckedBy)))]
  if (listed.length === 1) {
    const [i] = listed as [Obj]
    return `${str(i.title)} [${str(i.id)}] was last checked by ${str(i.lastCheckedBy)} on ${dayWords(str(i.lastChecked))}.`
  }
  const line = (i: Obj) =>
    `- ${str(i.title)} [${str(i.id)}]: ${people.length === 1 ? '' : `by ${str(i.lastCheckedBy)} `}on ${dayWords(str(i.lastChecked))}`
  return [
    people.length === 1
      ? `All ${count(listed.length)} were last checked by ${people[0]}:`
      : `Each was last checked by:`,
    listed.map(line).join('\n'),
  ].join('\n')
}
