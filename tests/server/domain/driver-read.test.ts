import { describe, expect, it } from 'vitest'
import {
  driversSaid,
  readDrivers,
  type DriverReadBundle,
  type DriverSource,
} from '../../../src/domain/driver-read.ts'
import type { ItemKind } from '../../../src/domain/item.ts'
import type { ResolverItem } from '../../../src/domain/resolver.ts'
import type { ResolvedScope } from '../../../src/domain/scope.ts'

/*
  The drivers part (FR-150), on invented metrics: the cases of the driver links study (section 12)
  that the read decides by itself, with no model and no database.
*/

const today = '2026-04-15'
const norway = { dimension: 'dim:market', value: 'val:market/norway' }
const spain = { dimension: 'dim:market', value: 'val:market/spain' }
const names: Record<string, string> = {
  'metric:orders': 'Orders',
  'metric:sessions': 'Sessions',
  'metric:on_time': 'On-time shipping rate',
  'metric:discount': 'Discount cost',
  'metric:net_revenue': 'Net revenue',
  'metric:returns': 'Returns',
  'metric:gross_margin': 'Gross margin',
  'metric:spend': 'Marketing spend',
}
const name = (key: string) => names[key] ?? key

const base = (id: string): ResolverItem => ({
  id,
  version: 1,
  areaId: 'sales',
  scope: { metrics: [], dimensions: [], dimensionValues: [] },
  validity: { start: '1900-01-01', end: null },
  reviewDate: '2026-12-01',
  riskLevel: 'normal',
  checkFlag: null,
  status: 'accepted',
  audience: { kind: 'everyone' },
  summary: 'Why its owner believes it.',
  conflicts: [],
  proposerId: null,
})

const driver = (
  id: string,
  from: string,
  to: string,
  extra: Partial<DriverSource> & { part?: boolean } = {},
): DriverSource => {
  const { part = false, ...rest } = extra
  return {
    ...base(id),
    title: `Higher ${name(from)}, higher ${name(to)}`,
    moves: { from, to, way: 'same', part },
    claim: 'fact_only',
    ...rest,
  }
}

const item = (
  id: string,
  kind: ItemKind,
  metrics: string[],
  extra: Partial<ResolverItem> = {},
): ResolverItem & { kind: ItemKind; title: string } => ({
  ...base(id),
  kind,
  title: `Item ${id}`,
  scope: { metrics, dimensions: [], dimensionValues: [] },
  validity: { start: '2026-01-01', end: null },
  ...extra,
})

const strike = item('itm_strike01', 'event', ['metric:on_time'], {
  title: 'Carrier strike delayed deliveries in Norway, 16 to 27 March',
  scope: { metrics: ['metric:on_time'], dimensions: [], dimensionValues: [norway] },
  validity: { start: '2026-03-16', end: '2026-03-28' },
})
const lateReturns = item('itm_returns1', 'issue', ['metric:returns'], {
  title: 'Returns booked a month late in Spain in May',
  scope: { metrics: ['metric:returns'], dimensions: [], dimensionValues: [spain] },
  validity: { start: '2026-05-01', end: '2026-06-01' },
})
const rule = item('itm_rule0001', 'note', ['metric:sessions'])

const bundleOf = (items = [strike, lateReturns, rule]): DriverReadBundle => ({
  edition: 'ed_1',
  overlay: '0',
  items,
  groupsOfMetric: {},
  metricArea: {},
  stopped: { all: false, areas: [], items: [] },
})

const scope = (
  metrics: string[],
  filters: Record<string, string[]> = {},
  window = { start: '2026-03-01', end: '2026-04-01' },
): ResolvedScope => ({ metrics, filters, window })
const inNorway = { 'dim:market': ['val:market/norway'] }

const onTime = driver('itm_d_ontime', 'metric:on_time', 'metric:orders')
const sessions = driver('itm_d_sessns', 'metric:sessions', 'metric:orders')
const intoRevenue = driver('itm_d_revenu', 'metric:orders', 'metric:net_revenue', { part: true })
const discount = driver('itm_d_discnt', 'metric:discount', 'metric:orders', {
  scope: { metrics: [], dimensions: [], dimensionValues: [norway] },
  validity: { start: '2025-01-01', end: null },
})
const ended = driver('itm_d_ended1', 'metric:spend', 'metric:orders', {
  validity: { start: '1900-01-01', end: '2026-01-01' },
})
const overdue = driver('itm_d_overdu', 'metric:returns', 'metric:orders', {
  reviewDate: '2026-02-01',
})
const risky = driver('itm_d_risky1', 'metric:gross_margin', 'metric:orders', {
  reviewDate: '2026-02-01',
  riskLevel: 'high',
})
const all = [onTime, sessions, intoRevenue, discount, ended, overdue, risky]

const ids = (told: { id: string }[]) => told.map((d) => d.id)

describe('the drivers part of a reply (FR-150)', () => {
  it('tells what moves an asked metric and what it moves, the one with something written first', () => {
    const read = readDrivers(bundleOf(), all, scope(['metric:orders'], inNorway), { today })!
    // Then whole matches, checked before possibly out of date, a newer start first.
    expect(ids(read.movedBy)).toEqual([
      'itm_d_ontime',
      'itm_d_discnt',
      'itm_d_sessns',
      'itm_d_overdu',
    ])
    expect(read.movedBy[0]).toMatchObject({
      role: 'moved_by',
      metric: 'metric:on_time',
      asked: 'metric:orders',
      how: 'believed',
      match: 'exact',
      written: {
        count: 1,
        items: [
          {
            id: 'itm_strike01',
            kind: 'event',
            title: 'Carrier strike delayed deliveries in Norway, 16 to 27 March',
          },
        ],
      },
    })
    expect(read.movedBy.map((d) => d.written.count)).toEqual([1, 0, 0, 0])
    expect(ids(read.moves)).toEqual(['itm_d_revenu'])
    expect(read.moves[0]).toMatchObject({
      role: 'moves',
      metric: 'metric:net_revenue',
      how: 'part',
    })
    expect(read.more).toBe(0)
  })

  it('never tells a driver that ended, and withholds a high risk one past its check', () => {
    const read = readDrivers(bundleOf(), all, scope(['metric:orders'], inNorway), { today })!
    const told = ids([...read.movedBy, ...read.moves])
    expect(told).not.toContain('itm_d_ended1')
    expect(told).not.toContain('itm_d_risky1')
  })

  it('tells one past its check date as possibly out of date', () => {
    const read = readDrivers(bundleOf(), all, scope(['metric:orders'], inNorway), { today })!
    expect(read.movedBy.find((d) => d.id === 'itm_d_overdu')).toMatchObject({ unverified: true })
    expect(read.movedBy.find((d) => d.id === 'itm_d_ontime')).toMatchObject({ unverified: false })
  })

  it('leaves out a driver for another market, and marks one for a market the question did not name', () => {
    const sweden = readDrivers(
      bundleOf(),
      all,
      scope(['metric:orders'], { 'dim:market': ['val:market/sweden'] }),
      { today },
    )!
    expect(ids(sweden.movedBy)).not.toContain('itm_d_discnt')
    const anywhere = readDrivers(bundleOf(), all, scope(['metric:orders']), { today })!
    const norwayOnly = anywhere.movedBy.find((d) => d.id === 'itm_d_discnt')!
    expect(norwayOnly).toMatchObject({
      match: 'partial',
      restrictions: [{ dimension: 'dim:market', values: ['val:market/norway'] }],
    })
    // Whole matches first: the Norway only one is told after every driver that holds everywhere.
    expect(ids(anywhere.movedBy).indexOf('itm_d_discnt')).toBe(anywhere.movedBy.length - 1)
  })

  it('tells a driver between two asked metrics first', () => {
    const read = readDrivers(
      bundleOf(),
      all,
      scope(['metric:orders', 'metric:sessions'], inNorway),
      { today },
    )!
    expect(read.movedBy[0]).toMatchObject({
      id: 'itm_d_sessns',
      role: 'between',
      metric: 'metric:sessions',
      asked: 'metric:orders',
      written: { count: 0, items: [] },
    })
  })

  it('takes a second step only through parts of the calculation, where something is written', () => {
    const margin = [
      driver('itm_d_margin', 'metric:net_revenue', 'metric:gross_margin', { part: true }),
      driver('itm_d_return', 'metric:returns', 'metric:net_revenue', { part: true }),
      // Believed, so never chained, though its metric has something written.
      driver('itm_d_believ', 'metric:on_time', 'metric:net_revenue'),
    ]
    const read = readDrivers(
      bundleOf(),
      margin,
      scope(
        ['metric:gross_margin'],
        { 'dim:market': ['val:market/spain'] },
        {
          start: '2026-05-01',
          end: '2026-06-01',
        },
      ),
      { today: '2026-06-15' },
    )!
    expect(ids(read.movedBy)).toEqual(['itm_d_margin', 'itm_d_return'])
    expect(read.movedBy[1]).toMatchObject({
      role: 'moved_by',
      metric: 'metric:returns',
      asked: 'metric:net_revenue',
      through: 'metric:net_revenue',
      written: { count: 1 },
    })
    // Nothing written on the second step's metric: no second step.
    const quiet = readDrivers(bundleOf([]), margin, scope(['metric:gross_margin']), {
      today: '2026-06-15',
    })!
    expect(ids(quiet.movedBy)).toEqual(['itm_d_margin'])
  })

  it('tells at most five that move it, and counts the rest', () => {
    const many = ['a', 'b', 'c', 'd', 'e', 'f', 'g'].map((x) =>
      driver(`itm_d_many_${x}`, `metric:m_${x}`, 'metric:orders'),
    )
    const read = readDrivers(bundleOf(), many, scope(['metric:orders']), { today })!
    expect(read.movedBy).toHaveLength(5)
    expect(read.more).toBe(2)
  })

  it('names the drivers it tells that disagree, each the other', () => {
    const a = driver('itm_d_agree1', 'metric:sessions', 'metric:orders', {
      conflicts: ['itm_d_agree2'],
    })
    const b = driver('itm_d_agree2', 'metric:sessions', 'metric:orders', {
      conflicts: ['itm_d_agree1'],
      moves: { from: 'metric:sessions', to: 'metric:orders', way: 'opposite', part: false },
    })
    const read = readDrivers(bundleOf(), [a, b], scope(['metric:orders']), { today })!
    expect(read.movedBy.map((d) => d.disagreesWith)).toEqual([['itm_d_agree2'], ['itm_d_agree1']])
  })

  it('counts how many drivers move the other metric in turn', () => {
    const below = driver('itm_d_below1', 'metric:discount', 'metric:on_time')
    const read = readDrivers(bundleOf(), [onTime, below], scope(['metric:orders']), { today })!
    expect(read.movedBy[0]).toMatchObject({ id: 'itm_d_ontime', further: 1 })
  })

  it('leaves out of written what the reply gives already, and anything not dated', () => {
    const given = new Set(['itm_strike01'])
    const read = readDrivers(bundleOf(), [onTime, sessions], scope(['metric:orders'], inNorway), {
      today,
      given,
    })!
    expect(read.movedBy.map((d) => d.written.count)).toEqual([0, 0])
  })

  it('tells nothing for a question that names no metric, or when no driver applies', () => {
    expect(readDrivers(bundleOf(), all, scope([], inNorway), { today })).toBeNull()
    expect(readDrivers(bundleOf(), [], scope(['metric:orders']), { today })).toBeNull()
    expect(readDrivers(bundleOf(), all, scope(['metric:spend']), { today })).toBeNull()
  })

  it('says what it tells by name, and that a driver is no proof of a cause', () => {
    const read = readDrivers(bundleOf(), all, scope(['metric:orders'], inNorway), { today })!
    expect(driversSaid(read, { metrics: ['metric:orders'] }, name).say).toBe(
      "People wrote what moves Orders: On-time shipping rate, Discount cost, Sessions, Returns. People wrote what Orders moves: Net revenue. Something is written about 1 of them for these dates and this place. A driver is its owner's checked claim, not proof of what caused a move.",
    )
  })

  it('tells the same drivers in the same order for the same question', () => {
    const one = readDrivers(bundleOf(), all, scope(['metric:orders']), { today })
    const two = readDrivers(bundleOf(), [...all].reverse(), scope(['metric:orders']), { today })
    expect(two).toEqual(one)
  })
})
