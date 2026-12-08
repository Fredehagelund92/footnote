import { load, type CubeQuery } from '../../figures/query.ts'
import { createTable, type Table } from '../../figures/table.ts'
import type { FigureKey } from './types.ts'

/*
  The answer key of a figure case (docs/evaluations.md, "The agent answerers"): the number an agent
  should give, worked out at test time by the same code the figures MCP runs, so a key and the data
  tool can never disagree and no key is typed into a case. A key reads one value (a query with no
  split and one day range), or two for a change or a share.
*/

/** The demo week's day: the day a case is asked on unless it names its own. */
export const DEMO_DAY = '2026-10-23'

const plainTables = new Map<string, Table>()
/** The world without its story: what each number would have been had nothing written happened. */
const plainTable = (asOf: string) => {
  let table = plainTables.get(asOf)
  if (!table) {
    table = createTable(asOf, [])
    plainTables.set(asOf, table)
  }
  return table
}

/** The one number a query gives, in the world the key reads. */
export function valueOf(query: CubeQuery, asOf: string, world: FigureKey['world'] = 'story') {
  const result = load(query, asOf, world === 'plain' ? plainTable(asOf) : undefined)
  const measure = query.measures?.[0]
  if (!measure || query.measures!.length !== 1) throw new Error('A figure key reads one measure.')
  if (result.data.length !== 1)
    throw new Error(
      `A figure key reads one row: ${JSON.stringify(query)} gave ${result.data.length}.`,
    )
  const value = result.data[0]![measure]
  if (typeof value !== 'number')
    throw new Error(`${measure} has no value for ${JSON.stringify(query)}.`)
  return value
}

/**
 * The number a key gives on the day asked on: the value, the change against the other period, the
 * percent change or the share of it.
 */
export function keyOf(key: FigureKey, asOf: string = DEMO_DAY): number {
  const value = valueOf(key.query, asOf, key.world)
  if (key.give === 'value') return value * (key.scale ?? 1)
  if (!key.against) throw new Error(`A ${key.give} key names the period it is against.`)
  const base = valueOf(key.against, asOf, key.world)
  if (key.give === 'change') return value - base
  if (base === 0) throw new Error('A percent or a share of zero is no number.')
  return key.give === 'percent_change' ? ((value - base) / base) * 100 : (value / base) * 100
}
