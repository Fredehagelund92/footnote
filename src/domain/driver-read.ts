/*
  What moves a metric, told beside an answer (FR-150): the published drivers of the metrics a
  question asks about, and what is written about the metric at each driver's other end for the
  same dates and place. get_context and Ask's reads tell them in a part of their own: get_context
  says how many there are, and gives them when the agent passes related_metrics: true.

  A driver is read by the resolver, on a list of its own, so the rules of any item hold: published
  only, dates that overlap, a place that fits or is marked, audience, stop switch, check date, and
  high risk past its check withheld. Drivers never enter the items the answer state is set from and
  never take an item's place: the state says what is written about the asked metric, as before.

  One step out. A second step only through a driver that is part of the calculation to one that is
  too, and only where something is written: two believed drivers are never chained. The same
  question on the same edition tells the same drivers in the same order (FR-327).
*/
import { periodWords } from './dates.ts'
import { driverHow, type DriverHow } from './drivers.ts'
import {
  DRIVER_ALWAYS_START,
  noGroups,
  type ClaimLevel,
  type DriverWay,
  type ItemKind,
  type Moves,
} from './item.ts'
import {
  compareIds,
  metricsOf,
  resolve,
  type EditionBundle,
  type Match,
  type ResolverItem,
} from './resolver.ts'
import type { ResolvedScope } from './scope.ts'
import { appliesWords, type Said } from './say.ts'
import type { DateWindow } from './validity.ts'

/** A published driver as the read needs it: what the resolver reads, what it moves, its claim. */
export type DriverSource = ResolverItem & { title: string; moves: Moves; claim: ClaimLevel }

/** The bundle the read runs on: its items are what may be written about a driver's other metric. */
export type DriverReadBundle = Omit<EditionBundle, 'items'> & {
  items: readonly (ResolverItem & { kind: ItemKind; title: string })[]
}

/** Most drivers told that move an asked metric, that an asked metric moves, and a step further. */
export const MOVED_BY_MOST = 5
export const MOVES_MOST = 3
export const SECOND_STEP_MOST = 3

/** One driver as told for a question. */
export type ToldDriver = {
  id: string
  /**
   * `between`: both its metrics were asked; `moved_by`: it moves an asked metric; `moves`: an
   * asked metric moves it.
   */
  role: 'between' | 'moved_by' | 'moves'
  /** The metric at its other end from the asked one; for `between`, the one that moves. */
  metric: string
  /** The asked metric it is told for; for a second step, the metric it moves. */
  asked: string
  way: DriverWay
  how: DriverHow
  /** Whole, or held only in a place the question did not name ("Norway only"). */
  match: Match['match']
  restrictions: Match['restrictions']
  /** Past its check date or marked for a check: told as possibly out of date. */
  unverified: boolean
  /** The drivers told with it that its owner marked as disagreeing. */
  disagreesWith: string[]
  /**
   * The published events and warnings about its other metric for the same dates and place, that
   * the reply does not give already: what an owner would look at next. None for `between`.
   */
  written: { count: number; items: { id: string; kind: 'event' | 'issue'; title: string }[] }
  /** How many published drivers move its other metric in turn: what a further read would tell. */
  further: number
  /** For a second step: the metric it moves, which is part of how the asked one is calculated. */
  through?: string
}

export type DriversRead = {
  /** What moves the asked metrics, a driver between two of them first, then a second step. */
  movedBy: ToldDriver[]
  /** What the asked metrics move. */
  moves: ToldDriver[]
  /** Drivers that apply past the most told, one step out. */
  more: number
}

const howRank: Record<DriverHow, number> = { part: 0, shown: 1, believed: 2 }
const roleRank = { between: 0, moved_by: 1, moves: 1 } as const

/** The order drivers are told in: the same for the same question and edition (FR-327). */
const order = (starts: ReadonlyMap<string, string>) => (a: ToldDriver, b: ToldDriver) =>
  roleRank[a.role] - roleRank[b.role] ||
  Number(b.written.count > 0) - Number(a.written.count > 0) ||
  Number(a.match === 'partial') - Number(b.match === 'partial') ||
  howRank[a.how] - howRank[b.how] ||
  Number(a.unverified) - Number(b.unverified) ||
  compareIds(starts.get(b.id)!, starts.get(a.id)!) ||
  compareIds(a.id, b.id)

/**
 * The drivers told for a question already read: its metrics, place and dates. `given` holds the
 * items the reply gives already, which `written` leaves out. Null when the question names no
 * metric, or no driver applies.
 */
export function readDrivers(
  bundle: DriverReadBundle,
  drivers: readonly DriverSource[],
  scope: ResolvedScope,
  options: { today: string; given?: ReadonlySet<string>; groups?: readonly string[] },
): DriversRead | null {
  if (!scope.metrics.length || !drivers.length) return null
  const { today, given = new Set<string>(), groups = noGroups } = options
  const byId = new Map(drivers.map((driver) => [driver.id, driver]))
  const starts = new Map(drivers.map((driver) => [driver.id, driver.validity.start]))
  const request = (metrics: readonly string[]) => ({
    scope: { status: 'resolved' as const, scope: { ...scope, metrics: [...metrics] } },
    today,
    words: [],
    groups,
    hiddenMetrics: [],
    sizeLimit: Number.MAX_SAFE_INTEGER,
    dependenciesAvailable: true,
  })
  // A driver's two metrics are what the resolver matches it by: never a question's context.
  const listed = {
    ...bundle,
    items: drivers.map((driver) => ({
      ...driver,
      scope: { ...driver.scope, metrics: [driver.moves.from, driver.moves.to] },
    })),
  }
  const read = (metrics: readonly string[]) => resolve(listed, request(metrics))
  // An asked metric, a group it is in, or a metric of an asked group, as the resolver reads them.
  const asked = new Set(scope.metrics.flatMap((key) => [key, ...metricsOf(bundle, key)]))
  const keys = new Set([...asked].flatMap((key) => [key, ...(bundle.groupsOfMetric[key] ?? [])]))
  const items = new Map(bundle.items.map((item) => [item.id, item]))
  const writtenOn = (metric: string) => {
    // Only what happened: a standing rule or a guide about another metric explains no move.
    const fresh = resolve(bundle, request([metric])).items.flatMap((match) => {
      const item = items.get(match.id)
      return item && !given.has(item.id) && (item.kind === 'event' || item.kind === 'issue')
        ? [{ id: item.id, kind: item.kind, title: item.title }]
        : []
    })
    return { count: fresh.length, items: fresh.slice(0, 2) }
  }
  const told = new Set<string>()
  const furtherOf = (metric: string) =>
    read([metric]).items.filter(
      (match) => byId.get(match.id)!.moves.to === metric && !told.has(match.id),
    ).length
  const tell = (match: Match, through?: string): ToldDriver => {
    const driver = byId.get(match.id)!
    const { from, to } = driver.moves
    const role = through
      ? 'moved_by'
      : keys.has(from) && keys.has(to)
        ? 'between'
        : keys.has(to)
          ? 'moved_by'
          : 'moves'
    const [metric, at] = role === 'moves' ? [to, from] : [from, to]
    return {
      id: driver.id,
      role,
      metric,
      asked: at,
      way: driver.moves.way,
      how: driverHow(driver.moves.part, driver.claim),
      match: match.match,
      restrictions: match.restrictions,
      unverified: match.unverified,
      disagreesWith: [],
      written: role === 'between' ? { count: 0, items: [] } : writtenOn(metric),
      further: 0,
      ...(through ? { through } : {}),
    }
  }
  const first = read(scope.metrics).items.map((match) => tell(match))
  const sorted = [...first].sort(order(starts))
  const movedBy = sorted.filter((d) => d.role !== 'moves')
  const moves = sorted.filter((d) => d.role === 'moves')
  const kept = [...movedBy.slice(0, MOVED_BY_MOST), ...moves.slice(0, MOVES_MOST)]
  for (const d of kept) told.add(d.id)
  // A second step: through a part of the calculation to a part of it, where something is written.
  const second: ToldDriver[] = []
  for (const d of kept) {
    if (d.role === 'moves' || d.how !== 'part') continue
    for (const match of read([d.metric]).items) {
      const below = byId.get(match.id)!
      if (below.moves.to !== d.metric || !below.moves.part || keys.has(below.moves.from)) continue
      if (told.has(below.id) || second.some((s) => s.id === below.id)) continue
      const next = tell(match, d.metric)
      if (next.written.count) second.push(next)
    }
  }
  const further = second.sort(order(starts)).slice(0, SECOND_STEP_MOST)
  for (const d of further) told.add(d.id)
  const all = [...kept, ...further]
  if (!all.length) return null
  for (const d of all) {
    d.disagreesWith = byId
      .get(d.id)!
      .conflicts.filter((id) => told.has(id))
      .sort(compareIds)
    if (d.role !== 'moves') d.further = furtherOf(d.metric)
  }
  return {
    movedBy: [...kept.filter((d) => d.role !== 'moves'), ...further],
    moves: kept.filter((d) => d.role === 'moves'),
    more: Math.max(0, movedBy.length - MOVED_BY_MOST) + Math.max(0, moves.length - MOVES_MOST),
  }
}

/** How its owner knows a driver holds, as a reply says it. */
export const howWords: Readonly<Record<DriverHow, string>> = {
  part: 'part of the calculation',
  shown: 'shown by its source',
  believed: 'believed',
}

/** What a driver never is, said with every drivers part: the reply is the one place a host keeps. */
export const driverNotProof =
  "A driver is its owner's checked claim, not proof of what caused a move."

/**
 * The sentences of a drivers part: what moves the asked metrics and what they move, by name, and
 * how many of those metrics something is written about for these dates and this place.
 */
export function driversSaid(
  read: DriversRead,
  scope: { metrics: readonly string[] },
  name: (key: string) => string,
): Required<Said> {
  const names = (keys: readonly string[]) => [...new Set(keys.map(name))].join(', ')
  const subject = scope.metrics.map(name).join(' and ')
  const between = read.movedBy.find((d) => d.role === 'between')
  const movers = read.movedBy.filter((d) => d.role !== 'between').map((d) => d.metric)
  const moved = read.moves.map((d) => d.metric)
  const first = between
    ? `People wrote what moves ${name(between.asked)}: ${names([between.metric, ...movers])}.`
    : movers.length
      ? `People wrote what moves ${subject}: ${names(movers)}.`
      : ''
  const second = moved.length ? `People wrote what ${subject} moves: ${names(moved)}.` : ''
  const written = new Set(
    [...read.movedBy, ...read.moves].filter((d) => d.written.count).map((d) => d.metric),
  ).size
  return {
    say: [
      first,
      second,
      written
        ? `Something is written about ${written} of them for these dates and this place.`
        : '',
      driverNotProof,
    ]
      .filter(Boolean)
      .join(' '),
    next: 'If you hold figures, read each metric under moved_by in the data tool for the same dates and place, and say which moved and which did not. Say a driver as what its owner wrote, with its source. Say "caused" only where how is shown by its source, and name the source; where how is part of the calculation, say it is part of how the metric is calculated.',
  }
}

/** When a driver holds, as a reply says it: Always, from its start on, or up to its end. */
export function driverWhen(validity: DateWindow): string {
  if (validity.start === DRIVER_ALWAYS_START && validity.end === null) return 'Always'
  const words = periodWords(validity, { upTo: true })
  return `${words[0]!.toUpperCase()}${words.slice(1)}`
}

/** Where a driver holds, as a reply says it: its values of a dimension, or everywhere. */
export const driverWhere = (
  bundle: Parameters<typeof appliesWords>[0],
  scope: Pick<ResolverItem['scope'], 'dimensions' | 'dimensionValues'>,
) =>
  scope.dimensions.length || scope.dimensionValues.length
    ? appliesWords(bundle, { metrics: [], ...scope })
    : 'Everywhere.'
