import { describe, expect, it } from 'vitest'
import {
  driverGroups,
  driverLines,
  isDriver,
  OPEN_ALL_UP_TO,
  type Driver,
  type DriverLine,
} from '@/model/drivers'
import type { DriverMoves, Fact } from '@/model/items'

// Context's Drivers view (FR-150): every driver under the metric it moves, A to Z, a driver's own
// drivers a step deeper when opened, and a loop in people's claims never opened twice.

const driver = (id: string, from: string, to: string, over: Partial<Fact> = {}): Driver => ({
  id,
  title: `Higher ${from}, higher ${to}`,
  summary: '',
  domain: 'sales',
  kind: 'driver',
  where: [],
  valid: {},
  when: 'Always',
  status: 'Live',
  checkedBy: '',
  checkedOn: '',
  source: '',
  quote: '',
  dontConclude: '',
  moves: { from, to, way: 'same', how: 'believed' } satisfies DriverMoves,
  ...over,
})

/** The lines in a few words: a metric's heading, or a driver by its depth and its own metric. */
const said = (lines: DriverLine[]) =>
  lines.map((l) =>
    'group' in l
      ? `${l.open ? 'v' : '>'} ${l.group} (${l.rows})`
      : `${'  '.repeat(l.depth)}${l.opens ? (l.open ? 'v ' : '> ') : ''}${l.driver.moves.from}`,
  )

describe('the Drivers view', () => {
  const drivers = [
    driver('d1', 'Net revenue', 'Gross margin'),
    driver('d2', 'Gross sales', 'Net revenue'),
    driver('d3', 'Returns', 'Net revenue', { status: 'Needs a recheck' }),
    driver('d4', 'Conversion rate', 'Orders', { status: 'Draft' }),
  ]

  it('takes only drivers that say what they move', () => {
    const note = { ...driver('n', 'A', 'B'), kind: 'note' } as Fact
    expect([...drivers, note].filter(isDriver).map((d) => d.id)).toEqual(['d1', 'd2', 'd3', 'd4'])
  })

  it('lists each driver under the metric it moves, the metrics A to Z, each by its own name', () => {
    expect(said(driverLines(driverGroups(drivers), new Set()))).toEqual([
      'v Gross margin (1)',
      '  > Net revenue',
      'v Net revenue (2)',
      '  Gross sales',
      '  Returns',
      'v Orders (1)',
      '  Conversion rate',
    ])
  })

  it('counts what needs a recheck and what is not published yet on the metric', () => {
    const groups = driverLines(driverGroups(drivers), new Set()).filter((l) => 'group' in l)
    expect(groups.map((g) => 'group' in g && [g.group, g.due, g.unpublished])).toEqual([
      ['Gross margin', 0, 0],
      ['Net revenue', 1, 0],
      ['Orders', 0, 1],
    ])
  })

  it('opens a driver to what moves its own metric, again by path, a step deeper', () => {
    const lines = driverLines(driverGroups(drivers), new Set(['d1']))
    expect(said(lines).slice(0, 4)).toEqual([
      'v Gross margin (1)',
      '  v Net revenue',
      '    Gross sales',
      '    Returns',
    ])
    // The first place is keyed by the driver's id, one again deeper by its path.
    expect(lines.slice(1, 4).map((l) => [l.key, 'again' in l && l.again])).toEqual([
      ['d1', false],
      ['d1/d2', true],
      ['d1/d3', true],
    ])
  })

  it('never opens a metric already above on the same path', () => {
    const loop = [driver('a', 'Orders', 'Sessions'), driver('b', 'Sessions', 'Orders')]
    const lines = driverLines(driverGroups(loop), new Set(['b', 'b/a']))
    expect(said(lines)).toEqual([
      'v Orders (1)',
      '  v Sessions',
      // Orders is above it already: shown, never opened again.
      '    Orders',
      'v Sessions (1)',
      '  > Orders',
    ])
  })

  it(`opens every metric up to ${OPEN_ALL_UP_TO}, and past that only the first two`, () => {
    const many = Array.from({ length: OPEN_ALL_UP_TO + 1 }, (_, i) =>
      driver(`m${i}`, 'Sessions', `Metric ${String(i).padStart(2, '0')}`),
    )
    const open = (flipped: Set<string>) =>
      driverLines(driverGroups(many), flipped).flatMap((l) =>
        'group' in l && l.open ? [l.group] : [],
      )
    expect(open(new Set())).toEqual(['Metric 00', 'Metric 01'])
    // Opened and closed by hand, against how each starts.
    expect(open(new Set(['group:Metric 05', 'group:Metric 00']))).toEqual([
      'Metric 01',
      'Metric 05',
    ])
    expect(open(new Set()).length).toBeLessThan(
      driverLines(driverGroups(many.slice(0, OPEN_ALL_UP_TO)), new Set()).filter(
        (l) => 'group' in l && l.open,
      ).length,
    )
  })
})
