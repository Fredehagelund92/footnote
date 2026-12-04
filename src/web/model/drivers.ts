import type { DriverHow } from '@domain/drivers'
import type { DriverWay } from '@domain/item'
import { unpublished, type Fact } from './items'

// Context's Drivers view (FR-150): every driver under the metric it moves, as an indented tree.
// A driver whose own metric has drivers opens to show them, one step deeper each time, and a
// metric already above on the same path is never opened again, so a loop in people's claims cannot
// hang the list. Pure: the page draws the lines.

/** Which way a driver moves its metric, in words: what its glyph says to a screen reader. */
export const wayWords: Record<DriverWay, string> = {
  same: 'Higher, higher',
  opposite: 'Higher, lower',
  either: 'Moves either way',
}

/** How its owner knows a driver holds. */
export const howWords: Record<DriverHow, string> = {
  part: 'Part of the calculation',
  shown: 'Shown by its source',
  believed: 'Believed',
}

/** A driver as the view reads it: an item with what it moves. */
export type Driver = Fact & { moves: NonNullable<Fact['moves']> }
export const isDriver = (f: Fact): f is Driver => f.kind === 'driver' && !!f.moves

/** Past this many metrics the view opens only the first two; fewer open whole. */
export const OPEN_ALL_UP_TO = 12
const OPEN_FIRST = 2

/** One metric's drivers: the metric it moves, and the drivers by the name of the metric that moves. */
export type DriverGroup = { metric: string; rows: Driver[] }

/** The drivers under the metric each moves, the metrics A to Z, each one's drivers by name. */
export function driverGroups(drivers: readonly Driver[]): DriverGroup[] {
  const by = new Map<string, Driver[]>()
  for (const d of drivers) by.set(d.moves.to, [...(by.get(d.moves.to) ?? []), d])
  const name = (a: string, b: string) => a.localeCompare(b, 'en-GB')
  return [...by]
    .sort(([a], [b]) => name(a, b))
    .map(([metric, rows]) => ({
      metric,
      rows: rows.sort((a, b) => name(a.moves.from, b.moves.from) || name(a.id, b.id)),
    }))
}

/**
 * A line of the view: a metric's heading, with how many of its drivers need a recheck and how many
 * are not published yet; or a driver under it, `depth` steps in. `key` is the line's own: a driver
 * at its first place is keyed by its id, one again deeper by its path. `opens` says whether its own
 * metric has drivers to open, and `open` whether they are shown.
 */
export type DriverLine =
  | {
      key: string
      group: string
      rows: number
      due: number
      unpublished: number
      open: boolean
    }
  | { key: string; driver: Driver; depth: number; opens: boolean; open: boolean; again: boolean }

/**
 * The lines on show. `flipped` holds the keys a person opened or closed against how they start:
 * past `OPEN_ALL_UP_TO` metrics only the first two are open, and a driver's own drivers start shut.
 */
export function driverLines(
  groups: readonly DriverGroup[],
  flipped: ReadonlySet<string>,
): DriverLine[] {
  const of = new Map(groups.map((g) => [g.metric, g.rows]))
  const whole = groups.length <= OPEN_ALL_UP_TO
  const lines: DriverLine[] = []
  const under = (metric: string, path: string, above: ReadonlySet<string>, depth: number) => {
    for (const driver of of.get(metric) ?? []) {
      const again = depth > 1
      const key = again ? `${path}/${driver.id}` : driver.id
      // A metric already above on this path is shown, never opened again.
      const opens = (of.get(driver.moves.from)?.length ?? 0) > 0 && !above.has(driver.moves.from)
      const open = opens && flipped.has(key)
      lines.push({ key, driver, depth, opens, open, again })
      if (open) under(driver.moves.from, key, new Set([...above, driver.moves.from]), depth + 1)
    }
  }
  groups.forEach((g, i) => {
    const key = `group:${g.metric}`
    const open = (whole || i < OPEN_FIRST) !== flipped.has(key)
    lines.push({
      key,
      group: g.metric,
      rows: g.rows.length,
      due: g.rows.filter((d) => d.status === 'Needs a recheck').length,
      unpublished: g.rows.filter(unpublished).length,
      open,
    })
    if (open) under(g.metric, key, new Set([g.metric]), 1)
  })
  return lines
}
