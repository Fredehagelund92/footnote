import { describe, expect, it } from 'vitest'
import { facts } from '@/api/mock/data/world'
import { scopeOfWhere } from '@/api/mock/scope'
import { dimensionItems } from '../../../db/seed/fixtures/dimension-items.ts'
import { generateItems } from '../../../db/seed/fixtures/items.ts'
import { vocabulary } from '../../../db/seed/fixtures/reference-data.ts'
import { shiftDate } from '../../../src/domain/validity.ts'

/*
  The context items about the dimensions other than Market are in two places: the mock world
  (src/web/api/mock/data/world.ts), which the app and the golden http journeys' demo week read, and
  the service's demo library (db/seed/fixtures/dimension-items.ts), which the hosted demo is made
  from. They tell the same story, so these tests hold them alike, item by item.
*/

const byId = new Map(facts.map((f) => [f.id, f]))
const library = new Map(generateItems().map((item) => [item.id, item]))
const dimensionNames = new Map(vocabulary.dimensions.map((d) => [d.id, d.name]))
const valueName = (dimension: string, value: string) =>
  vocabulary.dimensions.find((d) => d.id === dimension)!.values.find((v) => v.id === value)!.name
const metricName = (id: string) => vocabulary.metrics.find((m) => m.id === id)!.name

describe('the demo items about the other dimensions', () => {
  it('are in the mock world and the demo library, 18 of each', () => {
    expect(dimensionItems).toHaveLength(18)
    for (const entry of dimensionItems) {
      expect(byId.has(entry.id), `${entry.id} in the mock world`).toBe(true)
      expect(library.has(entry.id), `${entry.id} in the demo library`).toBe(true)
    }
  })

  it('keep the library at 1,500 items and every other id as it was', () => {
    const ids = [...library.keys()]
    expect(ids).toHaveLength(1500)
    expect(ids.slice(-dimensionItems.length)).toEqual(dimensionItems.map((e) => e.id))
  })

  it.each(dimensionItems.map((entry) => [entry.id, entry] as const))(
    'tell the same story in both: %s',
    (id, entry) => {
      const fact = byId.get(id)!
      const item = library.get(id)!
      expect(item).toMatchObject({
        title: fact.title,
        summary: fact.summary,
        kind: fact.kind,
        areaId: `area_${fact.domain}`,
        status: fact.status === 'Archived' ? 'retired' : 'accepted',
        notToConclude: fact.dontConclude,
      })
      expect(item.body).toBe(fact.body)
      expect(item.evidence[0]).toMatchObject({ url: fact.source, quote: fact.quote })
      expect(entry.by).toBe(fact.checkedBy)
      // Its last check, "2 Oct 2026" and 2026-10-02.
      expect(Date.parse(`${fact.checkedOn} 12:00 UTC`)).toBe(Date.parse(`${entry.checked}T12:00Z`))
      // When it applies: a mock item with no start has applied since the demo week's first day.
      expect(item.validity).toEqual({
        start: fact.valid.from ?? '2025-01-01',
        end: fact.valid.until ? shiftDate(fact.valid.until, 1) : null,
      })
      expect(entry.replaces).toBe(fact.replaces)
      expect(entry.disagreesWith).toBe(fact.disagreesWith)
      // What it applies to, by the names the mock world writes.
      const names = [
        ...entry.metrics.map(metricName),
        ...(entry.dimensions ?? []).map((d) => dimensionNames.get(d)!),
        ...(entry.values ?? []).map((v) => valueName(v.dimension, v.value)),
      ]
      expect([...names].sort()).toEqual([...fact.where].sort())
      // And the mock's picker finds each of those names in the vocabulary, none left out.
      expect(scopeOfWhere(fact.where)).toHaveLength(fact.where.length)
    },
  )

  it('are about Product, Channel, Platform and Campaign in about equal parts', () => {
    const about = (dimension: string) =>
      dimensionItems.filter(
        (e) =>
          e.dimensions?.includes(dimension) || e.values?.some((v) => v.dimension === dimension),
      ).length
    const counts = ['product', 'channel', 'platform', 'campaign'].map(about)
    expect(Math.min(...counts)).toBeGreaterThanOrEqual(4)
    expect(Math.max(...counts)).toBeLessThanOrEqual(8)
    // Some name a market beside another dimension, and one names a single campaign.
    const mixed = dimensionItems.filter(
      (e) =>
        e.values?.some((v) => v.dimension === 'market') &&
        e.values?.some((v) => v.dimension !== 'market'),
    )
    expect(mixed.length).toBeGreaterThanOrEqual(3)
    expect(dimensionItems.some((e) => e.values?.some((v) => v.dimension === 'campaign'))).toBe(true)
  })

  it('give the Context page a conflict, an archived item and some history', () => {
    expect(dimensionItems.filter((e) => e.disagreesWith)).toHaveLength(2)
    expect(dimensionItems.filter((e) => e.retired)).toHaveLength(1)
    expect(dimensionItems.filter((e) => e.version > 1).length).toBeGreaterThanOrEqual(3)
  })

  it('are none of them an issue, and have no percent sign', () => {
    for (const e of dimensionItems) {
      expect(e.kind).not.toBe('issue')
      expect(`${e.title} ${e.summary} ${e.body ?? ''}`).not.toContain('%')
    }
  })
})
