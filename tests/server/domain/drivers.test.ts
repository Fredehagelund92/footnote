import { describe, expect, it } from 'vitest'
import {
  driverClashes,
  driverHow,
  driverTitle,
  placesOverlap,
  type DriverSide,
} from '../../../src/domain/drivers.ts'
import { itemVersionSchema, publishable } from '../../../src/domain/item-version.ts'
import { version } from './fixtures.ts'

/*
  A driver (FR-150): its title is the sentence its fields make, it always has a check date, its
  two metrics live in what it moves, and it clashes with a published driver about the same two
  metrics where dates and place overlap (FR-225).
*/

const moves = { from: 'metric:sessions', to: 'metric:orders', way: 'same', part: false } as const
const driver = (overrides: Parameters<typeof version>[0] = {}) =>
  version({
    kind: 'driver',
    title: 'Higher Sessions, higher Orders',
    summary: 'More visits bring more orders within the week.',
    summaryMarkup: undefined,
    mentions: [],
    moves,
    scope: { metrics: [], dimensions: [], dimensionValues: [] },
    validity: { start: '1900-01-01', end: null },
    ...overrides,
  })
const problems = (value: unknown) => {
  const parsed = itemVersionSchema.safeParse(value)
  return parsed.success ? [] : parsed.error.issues.map((issue) => issue.message)
}

describe('a driver as a version', () => {
  it('holds everywhere with no scope at all, its two metrics in what it moves', () => {
    expect(problems(driver())).toEqual([])
  })
  it('always has a check date, even with an end date', () => {
    expect(problems(driver({ validity: { start: '2026-01-01', end: '2026-06-01' } }))).toEqual([])
    expect(
      problems(driver({ validity: { start: '2026-01-01', end: '2026-06-01' }, reviewDate: null })),
    ).toEqual(['A driver always has a check date'])
  })
  it('says which metric moves which, and only a driver does', () => {
    expect(problems(driver({ moves: undefined }))).toEqual([
      'A driver says which metric moves which, and only a driver does',
    ])
    expect(problems(version({ moves }))).toEqual([
      'A driver says which metric moves which, and only a driver does',
    ])
  })
  it('names two different metrics, and neither in where it applies', () => {
    expect(problems(driver({ moves: { ...moves, to: 'metric:sessions' } }))).toEqual([
      'A driver names two different metrics',
    ])
    expect(
      problems(
        driver({ scope: { metrics: ['metric:orders'], dimensions: [], dimensionValues: [] } }),
      ),
    ).toEqual(['A driver names its metrics in what it moves, not in where it applies'])
  })
  it('names a family as a metric', () => {
    expect(problems(driver({ moves: { ...moves, from: 'group:revenue' } }))).toEqual([])
  })
  it("needs no source: it is its owner's claim, and is published without one", () => {
    expect(problems(driver({ evidence: [] }))).toEqual([])
    expect(publishable(driver({ evidence: [] }))).toBe(true)
    // Any other kind still needs one.
    expect(problems(version({ evidence: [] }))).toEqual(['An item needs at least one source'])
    expect(publishable(version({ evidence: [] }))).toBe(false)
  })
})

describe('the sentence a driver makes', () => {
  it.each([
    ['same', 'Higher On-time shipping rate, higher Orders'],
    ['opposite', 'Higher On-time shipping rate, lower Orders'],
    ['either', 'Higher On-time shipping rate, Orders moves either way'],
  ] as const)('%s', (way, title) => {
    expect(driverTitle('On-time shipping rate', 'Orders', way)).toBe(title)
  })
})

describe('where two drivers hold', () => {
  const norway = { values: ['val:market/norway'], dimensions: [] }
  const spain = { values: ['val:market/spain'], dimensions: [] }
  const everywhere = { values: [], dimensions: [] }
  it('overlaps unless both name values of one dimension and share none', () => {
    expect(placesOverlap(norway, norway)).toBe(true)
    expect(placesOverlap(norway, spain)).toBe(false)
    expect(placesOverlap(norway, everywhere)).toBe(true)
    expect(placesOverlap(norway, { values: [], dimensions: ['dim:market'] })).toBe(true)
    expect(placesOverlap(norway, { values: ['val:channel/web'], dimensions: [] })).toBe(true)
    expect(
      placesOverlap(
        { values: ['val:market/norway', 'val:market/spain'], dimensions: [] },
        { values: ['val:market/spain'], dimensions: [] },
      ),
    ).toBe(true)
  })
})

describe('a clash between drivers (FR-225)', () => {
  const side = (overrides: Partial<DriverSide> = {}): DriverSide => ({
    id: 'itm_new00001',
    moves: { from: 'metric:sessions', to: 'metric:orders' },
    validity: { start: '1900-01-01', end: null },
    place: { values: [], dimensions: [] },
    replaces: [],
    conflicts: [],
    ...overrides,
  })
  const live = [
    side({ id: 'itm_live0002' }),
    side({ id: 'itm_live0001', moves: { from: 'metric:orders', to: 'metric:sessions' } }),
    side({ id: 'itm_other001', moves: { from: 'metric:sessions', to: 'metric:revenue' } }),
    side({ id: 'itm_spain001', place: { values: ['val:market/spain'], dimensions: [] } }),
    side({ id: 'itm_ended001', validity: { start: '2020-01-01', end: '2021-01-01' } }),
  ]
  it('is any published driver about the same two metrics, either way round, where dates and place overlap', () => {
    const norway = side({
      validity: { start: '2026-01-01', end: null },
      place: { values: ['val:market/norway'], dimensions: [] },
    })
    expect(driverClashes(norway, live)).toEqual(['itm_live0001', 'itm_live0002'])
  })
  it('leaves out the driver it changes and those it names as replaced or disagreeing', () => {
    expect(
      driverClashes(
        side({ id: 'itm_live0002', replaces: ['itm_live0001'], conflicts: ['itm_spain001'] }),
        live,
      ),
    ).toEqual(['itm_ended001'])
  })
})

describe("a driver's how-we-know", () => {
  it('is part of the calculation first, then shown by its source, else believed', () => {
    expect(driverHow(true, 'effect_stated')).toBe('part')
    expect(driverHow(false, 'effect_stated')).toBe('shown')
    expect(driverHow(false, 'fact_only')).toBe('believed')
  })
})
