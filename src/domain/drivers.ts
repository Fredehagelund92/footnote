/*
  A driver (FR-150): what moves a metric, as its owner's dated claim. Its title is never typed:
  it is the sentence its fields make. And a new driver clashes with a published one about the same
  two metrics whose dates and place overlap, until the owner says how the two relate (FR-225).
*/
import type { ClaimLevel, DriverWay, Moves } from './item.ts'
import { overlaps, type DateWindow } from './validity.ts'

/**
 * How its owner knows a driver holds: it is part of how the metric it moves is calculated, its
 * source shows it (the claim level an owner sets with a named authority, FR-324), or it is believed.
 */
export const driverHows = ['part', 'shown', 'believed'] as const
export type DriverHow = (typeof driverHows)[number]

/** A driver's how-we-know, from what it moves and its claim level: part of the calculation first. */
export const driverHow = (part: boolean, claim: ClaimLevel): DriverHow =>
  part ? 'part' : claim === 'effect_stated' ? 'shown' : 'believed'

/**
 * The sentence a driver's fields make, which is its title: "Higher On-time shipping rate, higher
 * Orders". A metric's name is a thing, so it reads right for a count, an amount and a rate.
 */
export function driverTitle(from: string, to: string, way: DriverWay): string {
  if (way === 'same') return `Higher ${from}, higher ${to}`
  if (way === 'opposite') return `Higher ${from}, lower ${to}`
  return `Higher ${from}, ${to} moves either way`
}

/** Where a driver holds: values of a dimension, and dimensions with any value. None is everywhere. */
export type DriverPlace = {
  /** `val:market/norway`. */
  values: readonly string[]
  /** `dim:market`. */
  dimensions: readonly string[]
}

/** What the clash rule reads of one driver. */
export type DriverSide = {
  id: string
  moves: Pick<Moves, 'from' | 'to'>
  validity: DateWindow
  place: DriverPlace
  /** The drivers it already names as replaced or disagreeing. */
  replaces: readonly string[]
  conflicts: readonly string[]
}

const dimensionOf = (value: string) => `dim:${value.slice(4, value.indexOf('/'))}`

/**
 * Whether two places share somewhere: they do unless, for some dimension both name values of, they
 * name none in common. A dimension with any value, or no value of it named, is all of it.
 */
export function placesOverlap(a: DriverPlace, b: DriverPlace): boolean {
  const named = (place: DriverPlace) => {
    const byDimension = new Map<string, Set<string>>()
    for (const value of place.values) {
      const dimension = dimensionOf(value)
      if (place.dimensions.includes(dimension)) continue
      byDimension.set(dimension, (byDimension.get(dimension) ?? new Set()).add(value))
    }
    return byDimension
  }
  const left = named(a)
  const right = named(b)
  for (const [dimension, values] of left) {
    const others = right.get(dimension)
    if (others && ![...values].some((value) => others.has(value))) return false
  }
  return true
}

/** Whether two drivers are about the same two metrics, either way round. */
export const sameMetrics = (a: Pick<Moves, 'from' | 'to'>, b: Pick<Moves, 'from' | 'to'>) =>
  (a.from === b.from && a.to === b.to) || (a.from === b.to && a.to === b.from)

/**
 * The published drivers a new or changed driver clashes with (FR-225): about the same two metrics,
 * with dates and place that overlap, that it neither changes nor already names as replaced or
 * disagreeing. Publish waits until the owner says it replaces each, disagrees with it, or both
 * hold. In id order.
 */
export function driverClashes(driver: DriverSide, live: readonly DriverSide[]): string[] {
  const named = new Set([driver.id, ...driver.replaces, ...driver.conflicts])
  return live
    .filter(
      (other) =>
        !named.has(other.id) &&
        sameMetrics(driver.moves, other.moves) &&
        overlaps(driver.validity, other.validity) &&
        placesOverlap(driver.place, other.place),
    )
    .map((other) => other.id)
    .sort()
}
