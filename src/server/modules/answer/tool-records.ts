import * as z from 'zod'
import { nounId } from '../../../domain/ask-nouns.ts'
import { windowWords } from '../../../domain/calendar.ts'
import { kindFilters } from '../../../domain/mcp-text.ts'
import type { RecordsItem, RecordsKind } from '../../../domain/records.ts'
import { isCalendarDate, shiftDate } from '../../../domain/validity.ts'

/*
  Ask's records tool (FR-720.3): the Context list counted, listed and ranked by code, never by a
  model. It reads the items the person's own Context list gives them (published and archived,
  never a draft, a suggestion or a deleted item, never one an audience rule hides), so every
  count is one that page shows them, and each count says what it is out of: the domain's
  published items, or all of them when archived ones are asked for, never the filter itself.
  Pure: the items, the domains and the names come in.
*/

export const kindNames = Object.keys(kindFilters) as (keyof typeof kindFilters)[]
const kindOf = Object.fromEntries(
  Object.entries(kindFilters).map(([name, kind]) => [kind, name]),
) as Record<RecordsKind, keyof typeof kindFilters>

const day = z
  .string()
  .refine(isCalendarDate, 'A calendar day, as YYYY-MM-DD.')
  .describe('A day, as YYYY-MM-DD.')
export const statuses = ['live', 'due', 'archived'] as const
const statusWords: Record<(typeof statuses)[number], string> = {
  live: 'live',
  due: 'needs a recheck',
  archived: 'archived',
}
const dateFields = ['published', 'changed', 'checked', 'check_date', 'archived'] as const
const sorts = ['last_checked', 'published', 'changed', 'review_date', 'title'] as const
const groupings = ['domain', 'kind', 'status', 'metric', 'value'] as const

export const recordsInput = z.strictObject({
  kinds: z
    .array(z.enum(kindNames))
    .max(4)
    .optional()
    .describe(
      'Only items of these kinds: event, warning, rule or guide. Every kind when left out.',
    ),
  status: z
    .array(z.enum(statuses))
    .max(3)
    .optional()
    .describe(
      'live (published and not due), due (published, its check date passed or its definition changed) or archived. The published items (live and due) when left out: archived ones only when asked for. The count is out of the published items of the domain asked, or of all its items when archived ones are asked for.',
    ),
  domain: z.string().min(1).max(80).optional().describe('A domain by its name, such as Sales.'),
  about: z
    .array(z.string().min(1).max(80))
    .max(6)
    .optional()
    .describe(
      'Names of metrics or of values of dimensions: only items about each kind named (any of the metrics, and any of the values).',
    ),
  dated: z
    .strictObject({
      field: z
        .enum(dateFields)
        .describe(
          'published (first published), changed, checked (last checked), check_date (the day its check falls due) or archived',
        ),
      from: day,
      to: day.describe('The last day, included.'),
    })
    .optional()
    .describe('Only items whose date of this kind falls on these days.'),
  show: z
    .enum(['count', 'list'])
    .default('list')
    .describe('count: the numbers only. list: the numbers and the items, in order.'),
  group_by: z
    .enum(groupings)
    .optional()
    .describe(
      'Count by domain, kind, status, metric or value of a dimension as well, each group with its items: what an overview shows.',
    ),
  sort_by: z
    .enum(sorts)
    .default('title')
    .describe(
      'The order of the list: by last check, first published, last changed, check date or title.',
    ),
  order: z.enum(['oldest_first', 'newest_first']).default('newest_first'),
  limit: z.number().int().min(1).max(25).default(10),
})
export type RecordsInput = z.output<typeof recordsInput>

/** What the records tool reads: the person's Context list and the names it knows. */
export type RecordsTable = {
  items: readonly RecordsItem[]
  areas: readonly { id: string; name: string }[]
  /** A metric or value key's name, for the groups. */
  nameOf: (key: string) => string
  /** A person's name, by id: who last checked an item. */
  personName?: (id: string) => string
  /** Whether the person's Definitions show this key; a hidden one is never named. */
  isShown: (key: string) => boolean
  /** The keys these names name, or why one names nothing known. */
  keysOf: (names: readonly string[]) => { keys: string[]; unknown: string[] }
}

const isoDay = (iso: string | null) => (iso ? iso.slice(0, 10) : null)
const dateOf = (i: RecordsItem, field: (typeof dateFields)[number]) =>
  ({
    published: i.publishedAt,
    changed: i.changedAt,
    checked: i.checkedAt,
    check_date: i.reviewDate,
    archived: i.archivedAt,
  })[field]
const sortKey = (i: RecordsItem, by: (typeof sorts)[number]) =>
  by === 'title'
    ? i.title.toLowerCase()
    : by === 'review_date'
      ? i.reviewDate
      : by === 'last_checked'
        ? i.checkedAt
        : by === 'published'
          ? i.publishedAt
          : i.changedAt

const plural = (n: number, one: string, many: string) =>
  `${n.toLocaleString('en-GB')} ${n === 1 ? one : many}`

/**
 * What a count is out of: the domain's published items (live or due), or its items in every status
 * when archived ones are asked for. So a status asked is counted out of the domain's items, never
 * out of itself ("3 of 21 published context items need a recheck", not "3 of 3"), and a count that
 * asks no status counts what applies, as the Context list first shows it: an archived item applies
 * no more ("9 of 41 context items" where 8 of the 38 published were meant).
 */
function populationOf(
  chosen: readonly (typeof statuses)[number][] | undefined,
): readonly (typeof statuses)[number][] {
  return chosen?.includes('archived') ? statuses : (['live', 'due'] as const)
}

/** What a count is out of, in words: "published context items in Sales you can see". */
function populationWords(
  population: readonly (typeof statuses)[number][],
  count: number,
  area: string | null,
) {
  const items = count === 1 ? 'context item' : 'context items'
  const where = `${area ? ` in ${area}` : ''} you can see`
  return `${population.length === 2 ? 'published ' : ''}${items}${where}`
}

const kindWords: Record<keyof typeof kindFilters, { one: string; many: string }> = {
  event: { one: 'an event', many: 'events' },
  warning: { one: 'a warning', many: 'warnings' },
  rule: { one: 'a rule', many: 'rules' },
  guide: { one: 'a guide', many: 'guides' },
}
const dateVerbs: Record<(typeof dateFields)[number], string> = {
  published: 'first published',
  changed: 'changed',
  checked: 'last checked',
  check_date: 'due for a check',
  archived: 'archived',
}

/**
 * What the counted items are, beside what they are out of, as a verb phrase that agrees with the
 * count: "need a recheck", "is a warning and is about Orders"; null when they are the whole of it.
 */
function whichWords(
  input: RecordsInput,
  population: readonly (typeof statuses)[number][],
  about: { metrics: readonly string[]; values: readonly string[] },
  window: { start: string; end: string } | undefined,
  count: number,
) {
  const one = count === 1
  const be = one ? 'is' : 'are'
  const parts: string[] = []
  if (input.kinds?.length && input.kinds.length < kindNames.length)
    parts.push(`${be} ${input.kinds.map((k) => kindWords[k][one ? 'one' : 'many']).join(' or ')}`)
  const asked = statuses.filter((s) => input.status?.includes(s))
  if (asked.length && asked.length < population.length) {
    const states = asked.filter((s) => s !== 'due').map((s) => statusWords[s])
    const due = asked.includes('due') ? `${one ? 'needs' : 'need'} a recheck` : ''
    parts.push(
      [states.length ? `${be} ${states.join(' or ')}` : '', due].filter(Boolean).join(' or '),
    )
  }
  // Any of the metrics, and any of the values, as the filter reads them.
  const named = [about.metrics, about.values].filter((n) => n.length).map((n) => n.join(' or '))
  if (named.length) parts.push(`${be} about ${named.join(' and ')}`)
  if (window && input.dated) {
    const day = shiftDate(window.start, 1) === window.end
    parts.push(
      `${one ? 'was' : 'were'} ${dateVerbs[input.dated.field]} ${day ? 'on ' : ''}${windowWords(window)}`,
    )
  }
  return parts.length
    ? parts.length === 1
      ? parts[0]!
      : `${parts.slice(0, -1).join(', ')} and ${parts.at(-1)}`
    : null
}

/**
 * The records the input asks for: how many items fit every filter, out of how many the person
 * may read in the same domain (its published items, or every item when archived ones are asked
 * for or no status is), how they group, and the first of them in order.
 */
export function queryRecords(input: RecordsInput, table: RecordsTable) {
  const area = input.domain
    ? table.areas.find((a) => a.name.toLowerCase() === input.domain!.toLowerCase().trim())
    : undefined
  if (input.domain && !area)
    return {
      error: `No domain is called "${input.domain}". The domains are ${table.areas.map((a) => a.name).join(', ')}.`,
    }
  const { keys, unknown } = table.keysOf(input.about ?? [])
  if (unknown.length) return { error: unknown.join(' ') }
  const metrics = keys.filter((k) => k.startsWith('metric:') || k.startsWith('group:'))
  const values = keys.filter((k) => k.startsWith('val:'))
  const kinds = new Set((input.kinds ?? []).map((k) => kindFilters[k]))
  const status = new Set(input.status ?? [])
  const window = input.dated && { start: input.dated.from, end: shiftDate(input.dated.to, 1) }
  // The population a count is out of: the domain's items, published or all (populationOf).
  const of = populationOf(input.status)
  const population = table.items.filter(
    (i) => (!area || i.areaId === area.id) && of.includes(i.status),
  )
  const matching = population.filter((i) => {
    if (status.size && !status.has(i.status)) return false
    if (kinds.size && !kinds.has(i.kind)) return false
    if (metrics.length && !metrics.some((m) => i.metrics?.includes(m))) return false
    if (values.length && !values.some((v) => i.values?.includes(v))) return false
    if (window) {
      const on = isoDay(dateOf(i, input.dated!.field))
      if (!on || on < window.start || on >= window.end) return false
    }
    return true
  })
  const sorted = [...matching].sort((a, b) => {
    const [x, y] = [sortKey(a, input.sort_by), sortKey(b, input.sort_by)]
    // An item with no date of the kind sorted by goes last, whichever the order.
    if (x === y) return a.title.localeCompare(b.title, 'en') || (a.id < b.id ? -1 : 1)
    if (x === null) return 1
    if (y === null) return -1
    const before = x < y ? -1 : 1
    return input.sort_by === 'title' || input.order === 'oldest_first' ? before : -before
  })
  const areaName = (id: string) => table.areas.find((a) => a.id === id)?.name ?? id
  const groups = input.group_by ? groupsOf(sorted, input.group_by, table, areaName) : undefined
  const listed = input.show === 'list' ? sorted.slice(0, input.limit) : []
  const out = populationWords(of, population.length, area?.name ?? null)
  const which = whichWords(
    input,
    of,
    { metrics: metrics.map(table.nameOf), values: values.map(table.nameOf) },
    window,
    matching.length,
  )
  return {
    count: matching.length,
    outOf: { count: population.length, of: out },
    /** What the counted items are, agreeing with the count: "need a recheck"; null for all of them. */
    which,
    /**
     * "2 of 13 published context items in Sales you can see: those that need a recheck", by
     * code.
     */
    counted: `${matching.length.toLocaleString('en-GB')} of ${population.length.toLocaleString('en-GB')} ${out}${which ? `: ${matching.length === 1 ? 'the one that' : 'those that'} ${which}` : ''}`,
    byStatus: Object.fromEntries(
      statuses.map((s) => [s, matching.filter((i) => i.status === s).length]),
    ) as Record<(typeof statuses)[number], number>,
    filters: {
      domain: area?.name ?? null,
      kinds: input.kinds ?? [...kindNames],
      status: input.status ?? ['live', 'due'],
      about: keys.map(table.nameOf),
      period: window ? `${input.dated!.field} ${windowWords(window)}` : null,
    },
    ...(groups ? { groups } : {}),
    items: listed.map((i, at) => ({
      rank: at + 1,
      id: i.id,
      title: i.title,
      kind: kindOf[i.kind],
      domain: areaName(i.areaId),
      domainId: `domain:${i.areaId}`,
      about: aboutOf(i, table),
      status: statusWords[i.status],
      why: i.status === 'due' ? dueWhy(i) : null,
      published: isoDay(i.publishedAt),
      changed: isoDay(i.changedAt),
      lastChecked: isoDay(i.checkedAt),
      lastCheckedBy: checkerOf(i, table),
      checkDate: i.reviewDate,
      archived: isoDay(i.archivedAt),
    })),
    more: input.show === 'list' ? Math.max(0, sorted.length - listed.length) : 0,
    order:
      input.show === 'list'
        ? `by ${input.sort_by.replace('_', ' ')}${input.sort_by === 'title' ? '' : `, ${input.order.replace('_', ' ')}`}`
        : null,
    notSeen: of.includes('archived')
      ? 'Drafts, suggestions and deleted items are not context yet, so none is counted.'
      : 'Drafts, suggestions and deleted items are not context yet, and archived items no longer apply, so none is counted.',
  }
}

/** Who last checked an item, by name, as its page says; null when no one has. */
const checkerOf = (i: RecordsItem, table: RecordsTable) =>
  i.checkedBy && table.personName ? table.personName(i.checkedBy) : null

/** What an item applies to, by typed id: the metrics and values the person may see. */
const aboutOf = (i: RecordsItem, table: RecordsTable) =>
  [...(i.metrics ?? []), ...(i.values ?? [])].filter(table.isShown).map(nounId)

/** Why an item needs a recheck, in words: its definition or source changed, or its date passed. */
export const dueWhy = (i: RecordsItem) =>
  i.checkFlag === 'needs_check'
    ? 'its definition changed'
    : i.checkFlag === 'source_missing'
      ? 'its source is missing'
      : 'its check date passed'

/** The most items a group lists; `more` counts the rest. */
export const GROUP_ITEMS = 25
/**
 * The most items one read lists across its groups, shared out among them, at least one a
 * group: what one read sends the model stays small however many groups it has (22 metrics' 25
 * rows each were 181 KB, F4 of the Ask re-run).
 */
export const GROUPS_ITEMS = 50
/** The statuses in the order a group of them is read: what needs a check first. */
const statusOrder: readonly (typeof statuses)[number][] = ['due', 'live', 'archived']

/**
 * The matching items counted by one part, each group with its first items in the list's order; an
 * item that names several counts under each. Groups by status come in the order of what needs a
 * check first; any other, the largest first, and the items that name none last.
 */
function groupsOf(
  items: readonly RecordsItem[],
  by: (typeof groupings)[number],
  table: RecordsTable,
  areaName: (id: string) => string,
) {
  const groups = new Map<string, { key: string | null; name: string; ids: RecordsItem[] }>()
  const add = (key: string | null, name: string, item: RecordsItem) => {
    const g = groups.get(name) ?? { key, name, ids: [] }
    g.ids.push(item)
    groups.set(name, g)
  }
  const none = by === 'metric' ? 'no metric named' : 'no value named'
  for (const i of items) {
    if (by === 'domain') add(`domain:${i.areaId}`, areaName(i.areaId), i)
    else if (by === 'kind') add(kindOf[i.kind], kindOf[i.kind], i)
    else if (by === 'status') add(i.status, statusWords[i.status], i)
    else {
      const keys = (by === 'metric' ? (i.metrics ?? []) : (i.values ?? [])).filter(table.isShown)
      if (!keys.length) add(null, none, i)
      for (const key of keys) add(nounId(key), table.nameOf(key), i)
    }
  }
  const shown = Math.min(GROUP_ITEMS, Math.max(1, Math.floor(GROUPS_ITEMS / groups.size)))
  const rank = (g: { key: string | null }) =>
    by === 'status' ? statusOrder.indexOf(g.key as (typeof statuses)[number]) : 0
  return {
    by,
    ...(by === 'metric' || by === 'value'
      ? {
          note: `An item that names several counts under each, so the groups add up to more than ${plural(items.length, 'item', 'items')}.`,
        }
      : {}),
    order: by === 'status' ? 'what needs a check first' : 'the largest first',
    rows: [...groups.values()]
      .sort(
        (a, b) =>
          rank(a) - rank(b) ||
          Number(a.name === none) - Number(b.name === none) ||
          b.ids.length - a.ids.length ||
          a.name.localeCompare(b.name, 'en'),
      )
      .map((g) => ({
        key: g.key,
        name: g.name,
        count: g.ids.length,
        items: g.ids.slice(0, shown).map((i) => ({
          id: i.id,
          title: i.title,
          kind: kindOf[i.kind],
          domainId: `domain:${i.areaId}`,
          about: aboutOf(i, table),
          status: statusWords[i.status],
          why: i.status === 'due' ? dueWhy(i) : null,
          lastChecked: isoDay(i.checkedAt),
          lastCheckedBy: checkerOf(i, table),
          checkDate: i.reviewDate,
        })),
        more: Math.max(0, g.ids.length - shown),
      })),
  }
}
