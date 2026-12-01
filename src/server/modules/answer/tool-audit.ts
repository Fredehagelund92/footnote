import * as z from 'zod'
import { nounId } from '../../../domain/ask-nouns.ts'
import type { RecordsItem } from '../../../domain/records.ts'

/*
  Ask's audit tool (FR-720.3): what is missing or doubled in what is written, counted by code,
  never by a model. The metrics Definitions shows the person with no published context item about
  them, and those no one owns, each out of how many there are, by domain and by group; and the
  published items written twice. An item counts only when the person's own Context list gives it
  to them, so a metric whose only items they may not read has no item for them, as their pages
  show it. Pure: the metrics, the items and the domains come in.
*/

export const auditInput = z.strictObject({
  domain: z
    .string()
    .min(1)
    .max(80)
    .optional()
    .describe('Only the metrics and items of this domain, by its name, such as Sales.'),
  limit: z
    .number()
    .int()
    .min(1)
    .max(25)
    .default(25)
    .describe('The most metrics and items each part lists; its count is always whole.'),
})
export type AuditInput = z.output<typeof auditInput>

/** A metric as the audit reads it: Definitions' entry, its domain and its group. */
export type AuditMetric = {
  key: string
  name: string
  areaId: string | null
  group: { key: string; name: string } | null
}

/** What the audit tool reads: the person's metrics, their Context list and the domains. */
export type AuditTable = {
  metrics: readonly AuditMetric[]
  /** The Context list's items, each metric a family's variant names as its family. */
  items: readonly RecordsItem[]
  areas: readonly { id: string; name: string; ownerIds: readonly string[] }[]
  /** Whether a group may be named by its typed id: a group of the source the person may see. */
  isGroupShown: (key: string) => boolean
}

const count = (n: number) => n.toLocaleString('en-GB')
const metricsWord = (n: number) => (n === 1 ? 'metric' : 'metrics')

/** Items with the same title and the same scope: the same thing written twice. */
const sameOf = (i: RecordsItem) =>
  [
    i.title.trim().replace(/\s+/g, ' ').toLowerCase(),
    [...(i.metrics ?? [])].sort().join(','),
    [...(i.values ?? [])].sort().join(','),
  ].join('|')

type Row = {
  key: string | null
  name: string
  metrics: number
  noItem: number
  noOwner: number
  outOf: { count: number; of: string }
  /** The metrics in it with no published item, by id. */
  noItemMetrics: string[]
}

/**
 * The audit the input asks for: the metrics with no published item and with no owner, out of all
 * of them, each part listing its metrics by id; the same by domain and by group, the largest share
 * with no item first; and the published items written twice.
 */
export function queryAudit(input: AuditInput, table: AuditTable) {
  const area = input.domain
    ? table.areas.find((a) => a.name.toLowerCase() === input.domain!.toLowerCase().trim())
    : undefined
  if (input.domain && !area)
    return {
      error: `No domain is called "${input.domain}". The domains are ${table.areas.map((a) => a.name).join(', ')}.`,
    }
  const owned = new Set(table.areas.filter((a) => a.ownerIds.length).map((a) => a.id))
  const areaName = (id: string) => table.areas.find((a) => a.id === id)?.name ?? id
  const published = table.items.filter(
    (i) => i.status !== 'archived' && (!area || i.areaId === area.id),
  )
  // Items in any domain name a metric of this one: a metric has an item wherever it is written.
  const written = new Set(
    table.items.filter((i) => i.status !== 'archived').flatMap((i) => i.metrics ?? []),
  )
  const metrics = [...table.metrics]
    .filter((m) => !area || m.areaId === area.id)
    .sort((a, b) => a.name.localeCompare(b.name, 'en'))
  const noItem = metrics.filter((m) => !written.has(m.key))
  // No owner: in no domain, or in a domain no one owns.
  const noOwner = metrics.filter((m) => !m.areaId || !owned.has(m.areaId))
  const where = area ? ` in ${area.name}` : ''
  const part = (list: readonly AuditMetric[]) => ({
    count: list.length,
    metrics: list.slice(0, input.limit).map((m) => nounId(m.key)),
    more: Math.max(0, list.length - input.limit),
  })
  const rowsBy = (
    keyOf: (m: AuditMetric) => { key: string | null; name: string; none?: boolean },
  ) => {
    const rows = new Map<string, Row & { none: boolean }>()
    for (const m of metrics) {
      const { key, name, none = false } = keyOf(m)
      const row = rows.get(name) ?? {
        key,
        name,
        none,
        metrics: 0,
        noItem: 0,
        noOwner: 0,
        outOf: { count: 0, of: '' },
        noItemMetrics: [],
      }
      row.metrics += 1
      if (!written.has(m.key)) {
        row.noItem += 1
        if (row.noItemMetrics.length < input.limit) row.noItemMetrics.push(nounId(m.key))
      }
      if (!m.areaId || !owned.has(m.areaId)) row.noOwner += 1
      rows.set(name, row)
    }
    return [...rows.values()]
      .map(({ none, ...r }) => ({
        ...r,
        outOf: {
          count: r.metrics,
          of: `${metricsWord(r.metrics)} ${none ? 'with' : 'in'} ${r.name} you can see`,
        },
        none,
      }))
      .sort(
        (a, b) =>
          Number(a.none) - Number(b.none) ||
          b.noItem / b.metrics - a.noItem / a.metrics ||
          b.noItem - a.noItem ||
          a.name.localeCompare(b.name, 'en'),
      )
      .map(({ none: _, ...r }) => r)
  }
  const sets = new Map<string, RecordsItem[]>()
  for (const i of published) sets.set(sameOf(i), [...(sets.get(sameOf(i)) ?? []), i])
  const twice = [...sets.values()]
    .filter((s) => s.length > 1)
    .sort((a, b) => a[0]!.title.localeCompare(b[0]!.title, 'en'))
  const shownTwice = twice.slice(0, input.limit)
  return {
    metrics: {
      count: metrics.length,
      of: `${metricsWord(metrics.length)}${where} you can see`,
    },
    noItem: part(noItem),
    noOwner: part(noOwner),
    byDomain: {
      order: 'the largest share of metrics with no published item first',
      rows: rowsBy((m) =>
        m.areaId
          ? { key: `domain:${m.areaId}`, name: areaName(m.areaId) }
          : { key: null, name: 'no domain', none: true },
      ),
    },
    byGroup: {
      order: 'the largest share of metrics with no published item first',
      rows: rowsBy((m) =>
        m.group
          ? {
              key: table.isGroupShown(m.group.key) ? nounId(m.group.key) : null,
              name: m.group.name,
            }
          : { key: null, name: 'no group', none: true },
      ),
    },
    twice: {
      /** How many things are written twice or more: sets of items with the same title and scope. */
      count: twice.length,
      items: twice.reduce((n, s) => n + s.length, 0),
      outOf: {
        count: published.length,
        of: `published context ${published.length === 1 ? 'item' : 'items'}${where} you can see`,
      },
      sets: shownTwice.map((s) => ({
        title: s[0]!.title,
        domainId: `domain:${s[0]!.areaId}`,
        items: s.map((i) => i.id),
      })),
      more: twice.length - shownTwice.length,
    },
    counted: `${count(noItem.length)} of ${count(metrics.length)} ${metricsWord(metrics.length)}${where} you can see ${noItem.length === 1 ? 'has' : 'have'} no published context item, and ${count(noOwner.length)} no owner; ${count(twice.length)} ${twice.length === 1 ? 'thing is' : 'things are'} written twice`,
    note: 'A metric has context written when a published context item you can see names it, in any domain. A metric has no owner when it is in no domain, or in a domain no one owns. Items are written twice when they have the same title and apply to the same metrics and values.',
  }
}
