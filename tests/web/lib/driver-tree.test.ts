import { describe, expect, it } from 'vitest'
import {
  driverRows,
  driversOf,
  movedBy,
  OPEN_WHOLE,
  parentRow,
  pickHint,
  shownDriver,
  type Driver,
} from '@/lib/driver-tree'
import type { Fact, Status } from '@/model/items'

let n = 0
/** A driver of `from` on `to`, published unless said otherwise. */
const driver = (from: string, to: string, status: Status = 'Live'): Driver => ({
  id: `itm_${++n}`,
  title: `Higher ${from}, higher ${to}`,
  summary: `${from} moves ${to}.`,
  domain: 'sales',
  kind: 'driver',
  where: [],
  valid: {},
  when: 'Always',
  status,
  checkedBy: '',
  checkedOn: '',
  source: '',
  quote: '',
  dontConclude: '',
  moves: { from, to, way: 'same', part: false },
})

/** Each row as a reader reads it: its level and the metric that moves. */
const said = (rows: ReturnType<typeof driverRows>) =>
  rows.map((r) => `${r.depth} ${r.driver.moves.from}${r.loop ? ' (above)' : ''}`)

describe('what moves a metric', () => {
  it('shows each driver of a metric, and the drivers of those a level in, published first', () => {
    const drivers = [
      driver('Sessions', 'Orders'),
      driver('Marketing spend', 'Sessions'),
      driver('Discount cost', 'Orders', 'Draft'),
      driver('Conversion rate', 'Orders', 'Needs a recheck'),
      driver('Orders', 'Gross sales'),
    ]
    expect(said(driverRows('Orders', drivers, new Set()))).toEqual([
      '0 Sessions',
      '1 Marketing spend',
      '0 Conversion rate',
      '0 Discount cost',
    ])
    expect(movedBy('Orders', drivers).map((d) => d.moves.to)).toEqual(['Gross sales'])
  })

  it('names a metric any case', () => {
    expect(driversOf('orders', [driver('Sessions', 'Orders')])).toHaveLength(1)
  })

  it('shows a loop in what people wrote once, and never opens it again', () => {
    const drivers = [driver('Sessions', 'Orders'), driver('Orders', 'Sessions')]
    expect(said(driverRows('Orders', drivers, new Set()))).toEqual([
      '0 Sessions',
      '1 Orders (above)',
    ])
  })

  it('draws a line on for each level above that goes on past a row', () => {
    const drivers = [
      driver('Sessions', 'Orders'),
      driver('Marketing spend', 'Sessions'),
      driver('Basket size', 'Orders'),
    ]
    const rows = driverRows('Orders', drivers, new Set())
    expect(rows.map((r) => [r.driver.moves.from, r.rails, r.last])).toEqual([
      ['Basket size', [], false],
      ['Sessions', [], true],
      ['Marketing spend', [false], true],
    ])
    expect(parentRow(rows, 2)).toBe(1)
    expect(parentRow(rows, 1)).toBe(-1)
    // Under a row that is not its level's last, the level's line runs on.
    const more = driverRows('Orders', [...drivers, driver('Visits', 'Basket size')], new Set())
    expect(more.map((r) => r.rails)).toEqual([[], [true], [], [false]])
  })

  it('opens whole when small, and only its first level, folded, when large', () => {
    const small = [driver('Sessions', 'Orders'), driver('Marketing spend', 'Sessions')]
    expect(driverRows('Orders', small, new Set())[0]!.open).toBe(true)
    // Folding a row the tree opened by itself.
    const id = driverRows('Orders', small, new Set())[0]!.id
    expect(said(driverRows('Orders', small, new Set([id])))).toEqual(['0 Sessions'])

    const large = [
      driver('Sessions', 'Orders'),
      ...Array.from({ length: OPEN_WHOLE }, (_, i) => driver(`Channel ${i}`, 'Sessions')),
    ]
    const rows = driverRows('Orders', large, new Set())
    expect(said(rows)).toEqual(['0 Sessions'])
    expect(rows[0]!.kids).toBe(OPEN_WHOLE)
    expect(driverRows('Orders', large, new Set([rows[0]!.id]))).toHaveLength(OPEN_WHOLE + 1)
  })

  it('leaves out what is archived and what is no driver', () => {
    const note: Fact = { ...driver('Sessions', 'Orders'), kind: 'note' }
    const archived = driver('Returns', 'Orders', 'Archived')
    expect([note, archived, driver('Sessions', 'Orders')].filter(shownDriver)).toHaveLength(1)
  })
})

describe('what the driver form says beside a metric it offers', () => {
  const sessions = driver('Sessions', 'Orders')
  const orders = driver('Orders', 'Net revenue')
  const drivers = [sessions, orders]

  it('names the driver that says so already, whatever the case, and nothing for a new pair', () => {
    expect(pickHint('sessions', 'orders', drivers)).toEqual({ already: sessions, loop: false })
    expect(pickHint('Discount cost', 'Orders', drivers)).toEqual({ loop: false })
  })

  it('says when the metric it moves moves the other already', () => {
    expect(pickHint('Net revenue', 'Orders', drivers)).toEqual({ loop: true })
  })

  it('never counts the driver being changed', () => {
    expect(pickHint('Sessions', 'Orders', drivers, sessions.id)).toEqual({ loop: false })
  })
})
