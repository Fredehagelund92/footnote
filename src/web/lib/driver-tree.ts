import type { Fact, Status } from '@/model/items'

// What moves a metric as an indented tree of rows (FR-150): the drivers people wrote that move
// it, then, a level in, the drivers that move each of those, and so on. A metric that moves two
// others is a row under each. A driver whose metric is already above on the same path is shown
// and never opened again, so a loop in people's claims cannot hang the page. A tree of a few rows
// opens whole; a larger one shows only its first level, folded.

/** A driver as the tree reads it: a context item with what it says. */
export type Driver = Fact & { moves: NonNullable<Fact['moves']> }

export type DriverRow = {
  /** Its path from the metric, by driver id: a driver under two others is two rows. */
  id: string
  driver: Driver
  /** 0 for a driver of the metric itself. */
  depth: number
  /** For each level above it, whether that level's line still runs down past this row. */
  rails: boolean[]
  /** The last row under its parent: its line ends here. */
  last: boolean
  /** How many drivers move its metric, as drawn here. */
  kids: number
  open: boolean
  /** Its metric is already above on this path: it is not opened again. */
  loop: boolean
}

/** A tree of no more rows than this opens whole. */
export const OPEN_WHOLE = 12
/** The most levels a tree walks, and the most rows it draws: a dense web of claims stays small. */
export const MAX_DEPTH = 6
export const MAX_ROWS = 500

const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase()

/** A driver anyone may still read about: published, due for a check, or not published yet. */
export const shownDriver = (f: Fact): f is Driver =>
  f.kind === 'driver' && !!f.moves && f.status !== 'Archived'

const statusOrder: Record<Status, number> = {
  Live: 0,
  'Needs a recheck': 1,
  Waiting: 2,
  Draft: 3,
  Archived: 4,
}

/** Published first, then due for a check, then not published yet; then by the metric's name. */
const byState = (a: Driver, b: Driver) =>
  statusOrder[a.status] - statusOrder[b.status] ||
  a.moves.from.localeCompare(b.moves.from) ||
  a.id.localeCompare(b.id)

/** The drivers that move a metric, by its name, in the order the tree shows them. */
export const driversOf = (metric: string, drivers: readonly Driver[]) =>
  drivers.filter((d) => same(d.moves.to, metric)).sort(byState)

/** The drivers a metric moves, by its name, in the same order. */
export const movedBy = (metric: string, drivers: readonly Driver[]) =>
  drivers.filter((d) => same(d.moves.from, metric)).sort(byState)

/**
 * What the driver form says beside a metric it offers to move `to`: the driver that already says
 * so, which picking it opens instead of writing it twice, and whether `to` already moves it the
 * other way round. `except` is the driver being changed, which never counts.
 */
export function pickHint(
  from: string,
  to: string,
  drivers: readonly Driver[],
  except?: string,
): { already?: Driver; loop: boolean } {
  const others = drivers.filter((d) => d.id !== except)
  const already = others.find((d) => same(d.moves.from, from) && same(d.moves.to, to))
  const loop = others.some((d) => same(d.moves.from, to) && same(d.moves.to, from))
  return { ...(already ? { already } : {}), loop }
}

/**
 * The rows the tree shows, top down. `toggled` holds the rows the person opened or folded against
 * how the tree opens by itself.
 */
export function driverRows(
  metric: string,
  drivers: readonly Driver[],
  toggled: ReadonlySet<string>,
): DriverRow[] {
  // How many rows the whole tree has, walked once with the same rules, decides how it opens.
  const whole = walk(metric, drivers, () => true).length <= OPEN_WHOLE
  return walk(metric, drivers, (id) => whole !== toggled.has(id))
}

function walk(
  metric: string,
  drivers: readonly Driver[],
  opens: (id: string) => boolean,
): DriverRow[] {
  const rows: DriverRow[] = []
  const visit = (
    driver: Driver,
    path: string[],
    metrics: string[],
    rails: boolean[],
    last: boolean,
  ) => {
    if (rows.length >= MAX_ROWS) return
    const id = [...path, driver.id].join('/')
    const depth = path.length
    const loop = metrics.some((m) => same(m, driver.moves.from))
    const kids = loop || depth + 1 >= MAX_DEPTH ? [] : driversOf(driver.moves.from, drivers)
    const open = kids.length > 0 && opens(id)
    rows.push({ id, driver, depth, rails, last, kids: kids.length, open, loop })
    if (!open) return
    const below = [...rails, !last]
    kids.forEach((kid, i) =>
      visit(
        kid,
        [...path, driver.id],
        [...metrics, driver.moves.from],
        below,
        i === kids.length - 1,
      ),
    )
  }
  const first = driversOf(metric, drivers)
  first.forEach((driver, i) => visit(driver, [], [metric], [], i === first.length - 1))
  return rows
}

/** The row a step out of `at`: its parent; -1 for a row of the first level. */
export const parentRow = (rows: readonly DriverRow[], at: number) => {
  const depth = rows[at]?.depth ?? 0
  for (let i = at - 1; i >= 0; i--) if (rows[i]!.depth < depth) return i
  return -1
}
