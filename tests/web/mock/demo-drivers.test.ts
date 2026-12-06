import { describe, expect, it } from 'vitest'
import { demoDrivers as mockDrivers } from '@/api/mock/data/drivers'
import { demoDrivers } from '../../../db/seed/fixtures/drivers.ts'
import { areas, vocabulary } from '../../../db/seed/fixtures/reference-data.ts'
import { driverTitle } from '../../../src/domain/drivers.ts'

/*
  What moves the demo's metrics is in two places: the mock's ?demo=drivers (src/web/api/mock/data/
  drivers.ts), which the app's journeys read, and the service's demo (db/seed/fixtures/drivers.ts),
  which the local and the hosted demo are made from. They tell the same story, so this test holds
  them alike, driver by driver. The mock adds two things of its own: Jon Abara's draft, and the Norway driver past its check date (the
  service counts a check date from the day of publishing, so no published driver starts past due).
*/

const name = (id: string) => vocabulary.metrics.find((m) => m.id === id)!.name
const place = (ids: readonly string[] = []) =>
  ids.map(
    (id) =>
      vocabulary.dimensions.find((d) => d.id === 'market')!.values.find((v) => v.id === id)!.name,
  )
const mock = mockDrivers()
const byPair = new Map(mock.map((f) => [`${f.moves!.from}>${f.moves!.to}>${f.where.join()}`, f]))

describe('the demo drivers', () => {
  it('are the mock ones but its draft: 13 published', () => {
    expect(demoDrivers).toHaveLength(13)
    expect(mock.filter((f) => f.status !== 'Draft')).toHaveLength(13)
    expect(mock.filter((f) => f.status === 'Draft').map((f) => f.moves!.to)).toEqual(['Orders'])
  })

  it.each(demoDrivers.map((d) => [driverTitle(name(d.from), name(d.to), d.way), d] as const))(
    'tell the same story in both: %s',
    (title, d) => {
      const fact = byPair.get(`${name(d.from)}>${name(d.to)}>${place(d.markets).join()}`)
      expect(fact, `${title} in the mock`).toBeDefined()
      expect(fact).toMatchObject({
        title,
        summary: d.summary,
        kind: 'driver',
        source: d.source,
        quote: d.quote,
        moves: { from: name(d.from), to: name(d.to), way: d.way, part: !!d.part },
        domain: d.areaId.replace('area_', ''),
      })
      // It is written and published by an owner of the domain it sits in.
      const owners = areas.find((a) => a.id === d.areaId)!.ownerIds
      expect(owners.map((id) => id.replace(/^per_/, ''))).toContain(d.by)
      expect(fact!.checkedBy.toLowerCase().startsWith(d.by)).toBe(true)
    },
  )
})
