import * as React from 'react'
import { ChevronDownIcon, ChevronRightIcon, PlusIcon } from '@/components/icons'
import { Badge } from '@/components/ui/badge'
import { Kbd } from '@/components/ui/kbd'
import { TypeTile } from '@/components/footnote/definition'
import { DriverForm } from '@/components/footnote/driver-form'
import { WayMark } from '@/components/footnote/driver-way'
import { StatusDot } from '@/components/footnote/list'
import { ShowMoreButton } from '@/components/footnote/show-more'
import { useReducedMotion } from '@/hooks/use-reduced-motion'
import { useShowMore } from '@/hooks/use-show-more'
import { Collapsible, CollapsibleContent } from '@/components/ui/collapsible'
import { toApiError } from '@/api/errors'
import { useDriversTold } from '@/api/queries'
import { canChange } from '@/lib/bulk'
import { useSaveDriver, withFields, type DriverFields } from '@/lib/driver-save'
import { listIndex, useGlossary, type Definition } from '@/lib/definitions'
import { openDock, useDock } from '@/lib/dock'
import {
  driverRows,
  driversOf,
  movedBy,
  parentRow,
  shownDriver,
  type Driver,
  type DriverRow,
} from '@/lib/driver-tree'
import { pageKey } from '@/lib/keys'
import { arriveRef, useLinger } from '@/lib/presence'
import { toast } from '@/lib/toast'
import { cn } from '@/lib/utils'
import { useDomainList, useDomains, useFacts, useMe } from '@/lib/workspace'
import { agentsAndDrivers } from '@/model/drivers-told'
import { homeDomain } from '@/model/people'

/*
  What moves a metric (FR-150): the drivers people wrote, as an indented tree of rows under the
  metric, each with which way it moves it, why people believe it, where it holds, how much is
  written about the metric that moves it, and whether it is published. Then what the metric itself
  moves. The last row adds one in the driver's compact form: which metric, which way and why,
  published by an owner, sent to them by anyone else, or kept as the writer's draft. On a metric's
  page, where A adds one, and in its quick view. No figure is read. Agents read drivers on the demo only.
*/

const said = (n: number) => n.toLocaleString('en-GB')

/** The keys the tree answers, as a list's: they never also reach the page or the panel. */
const KEYS = new Set(['ArrowDown', 'ArrowUp', 'j', 'k', 'Home', 'End', 'ArrowRight', 'ArrowLeft'])

export function WhatMovesIt({
  d,
  page,
  className,
}: {
  d: Definition
  /** On the metric's own page, where A adds a driver. */
  page?: boolean
  className?: string
}) {
  const facts = useFacts()
  const glossary = useGlossary()
  const driversTold = useDriversTold()
  const drivers = React.useMemo(() => facts.filter(shownDriver), [facts])
  const index = React.useMemo(() => listIndex(glossary.all, facts), [glossary, facts])
  const first = driversOf(d.name, drivers)
  const moved = movedBy(d.name, drivers)
  const [adding, setAdding] = React.useState(false)
  // The driver just written: its row opens in place with a tint that fades.
  const [fresh, setFresh] = React.useState<string>()
  const addRow = React.useRef<HTMLButtonElement>(null)
  const addingNow = React.useRef(adding)
  React.useLayoutEffect(() => {
    addingNow.current = adding
  }, [adding])

  React.useEffect(() => {
    if (!page) return
    const onKey = (e: KeyboardEvent) => {
      if (!pageKey(e) || e.defaultPrevented || e.shiftKey || e.key !== 'a') return
      e.preventDefault()
      setAdding(true)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [page])

  /** For a metric a driver names: its definition, and how many published items about it there are. */
  const lineOf = (name: string) => {
    const def = glossary.find(name)
    return { def, count: def ? index.contextAbout(def).length : 0 }
  }

  return (
    <section
      aria-label="What moves it"
      className={cn('@container/main flex flex-col gap-2 text-sm', className)}
    >
      <h3 className="flex items-baseline gap-2 font-medium">
        What moves it
        {first.length > 0 && (
          <span className="font-normal text-muted-foreground tabular-nums">{first.length}</span>
        )}
        <Badge variant="outline" className="font-normal text-muted-foreground">
          Beta
        </Badge>
      </h3>
      {/* Never clipped: the add row's list of metrics opens over what is below. */}
      <div className="rounded-frame border">
        <div className="flex h-row items-center gap-2 border-b pr-3 pl-2">
          <TypeTile d={d} />
          <span className="min-w-0 flex-1 truncate font-semibold">{d.name}</span>
        </div>
        <Tree key={d.name} metric={d.name} drivers={drivers} lineOf={lineOf} fresh={fresh} />
        {/* The add row and the form take each other's place: one folds open as the other shuts. */}
        <Collapsible open={!adding}>
          <CollapsibleContent>
            <button
              ref={addRow}
              type="button"
              onClick={() => setAdding(true)}
              className="flex h-row w-full items-center gap-2 rounded-b-frame px-3 text-left text-muted-foreground outline-none hover:bg-muted/50 hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:ring-inset"
            >
              <PlusIcon aria-hidden className="size-4 shrink-0" />
              <span className="min-w-0 flex-1 truncate">Add what moves {d.name}</span>
              {page && (
                <Kbd aria-hidden className="max-sm:hidden">
                  A
                </Kbd>
              )}
            </button>
          </CollapsibleContent>
        </Collapsible>
        <AddDriver
          d={d}
          open={adding}
          onDone={(id) => {
            setAdding(false)
            if (id) setFresh(id)
            // Unless the form was opened again meanwhile: its field has the focus then.
            requestAnimationFrame(() => !addingNow.current && addRow.current?.focus())
          }}
        />
      </div>
      <p className="max-w-reading text-xs text-muted-foreground">
        People write these, and an owner publishes each. A count is the published context about that
        metric. No figure is read. {agentsAndDrivers(driversTold)}
      </p>
      {moved.length > 0 && (
        <>
          <h3 className="mt-4 flex items-baseline gap-2 font-medium">
            What it moves
            <span className="font-normal text-muted-foreground tabular-nums">{moved.length}</span>
          </h3>
          <div className="overflow-hidden rounded-frame border">
            {moved.map((driver) => (
              <Row
                key={driver.id}
                driver={driver}
                name={driver.moves.to}
                line={lineOf(driver.moves.to)}
              />
            ))}
          </div>
        </>
      )}
    </section>
  )
}

type LineOf = (name: string) => { def: Definition | undefined; count: number }

function Tree({
  metric,
  drivers,
  lineOf,
  fresh,
}: {
  metric: string
  drivers: readonly Driver[]
  lineOf: LineOf
  /** The driver just written: its row is tinted as it arrives. */
  fresh?: string | undefined
}) {
  const [toggled, setToggled] = React.useState<ReadonlySet<string>>(new Set())
  const rows = React.useMemo(() => driverRows(metric, drivers, toggled), [metric, drivers, toggled])
  const { shown, more, next, showMore } = useShowMore(rows, 50, 200)
  const [cursor, setCursor] = React.useState<string | undefined>(undefined)
  const at = Math.max(
    0,
    shown.findIndex((row) => row.id === cursor),
  )
  const box = React.useRef<HTMLDivElement>(null)

  // The note for no drivers shuts as the first one opens, and opens as the last one goes.
  const note = useLinger(!rows.length)
  if (!rows.length)
    return (
      <div ref={arriveRef}>
        <div className="row-presence">
          <p className="border-b px-3 py-3 text-muted-foreground">
            Nobody has written what moves {metric} yet.
          </p>
        </div>
      </div>
    )

  const toggle = (id: string) =>
    setToggled((now) => {
      const nextSet = new Set(now)
      if (!nextSet.delete(id)) nextSet.add(id)
      return nextSet
    })
  const move = (to: number) => {
    const row = shown[Math.max(0, Math.min(shown.length - 1, to))]
    if (!row) return
    setCursor(row.id)
    box.current?.querySelector<HTMLElement>(`[data-tree-row="${CSS.escape(row.id)}"]`)?.focus()
  }
  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.metaKey || e.ctrlKey || e.altKey) return
    const row = shown[at]
    if (!row) return
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault()
      e.stopPropagation()
      openDock('context', row.driver.id)
      return
    }
    if (!KEYS.has(e.key)) return
    e.preventDefault()
    e.stopPropagation()
    if (e.key === 'ArrowDown' || e.key === 'j') move(at + 1)
    else if (e.key === 'ArrowUp' || e.key === 'k') move(at - 1)
    else if (e.key === 'Home') move(0)
    else if (e.key === 'End') move(shown.length - 1)
    else if (e.key === 'ArrowRight') {
      if (row.kids && !row.open) toggle(row.id)
      else if (row.kids) move(at + 1)
    } else if (row.open) toggle(row.id)
    else if (parentRow(shown, at) >= 0) move(parentRow(shown, at))
  }

  return (
    <div ref={arriveRef}>
      {note.present && (
        <div aria-hidden inert data-leaving={note.leaving || undefined} className="row-presence">
          <p className="border-b px-3 py-3 text-muted-foreground">
            Nobody has written what moves {metric} yet.
          </p>
        </div>
      )}
      <div
        ref={box}
        role="tree"
        aria-label={`What moves ${metric}`}
        onKeyDown={onKeyDown}
        className="border-b"
      >
        {shown.map((row, i) => (
          // A row added later opens in place (row-presence); the rows already there are just there.
          <div key={row.id} role="none" className="row-presence">
            <Row
              row={row}
              driver={row.driver}
              name={row.driver.moves.from}
              line={lineOf(row.driver.moves.from)}
              tabIndex={i === at ? 0 : -1}
              fresh={fresh === row.driver.id}
              onFocus={() => setCursor(row.id)}
              onToggle={() => {
                setCursor(row.id)
                toggle(row.id)
              }}
            />
          </div>
        ))}
      </div>
      <ShowMoreButton more={more} next={next} onClick={showMore} />
    </div>
  )
}

/**
 * One driver: the fold and the lines that tie it to its parent in the tree, which way, the metric
 * at its other end, why people believe it, where it holds, what is written about that metric, and
 * whether it is published. It opens its panel.
 */
function Row({
  row,
  driver,
  name,
  line,
  tabIndex = 0,
  fresh,
  onFocus,
  onToggle,
}: {
  row?: DriverRow
  driver: Driver
  /** The metric at its other end: the one that moves it, or in What it moves the one it moves. */
  name: string
  line: ReturnType<LineOf>
  tabIndex?: number
  /** Just written: a tint that fades over it. */
  fresh?: boolean
  onFocus?: () => void
  onToggle?: () => void
}) {
  const dock = useDock()
  const peeked = dock?.kind === 'context' && dock.id === driver.id
  const unpublished = driver.status === 'Draft' || driver.status === 'Waiting'
  const place = driver.where.length ? `${driver.where.join(', ')} only` : null
  return (
    <div
      role={row ? 'treeitem' : undefined}
      aria-level={row ? row.depth + 1 : undefined}
      aria-expanded={row?.kids ? row.open : undefined}
      data-tree-row={row?.id}
      data-peeked={peeked || undefined}
      tabIndex={tabIndex}
      onFocus={onFocus}
      onClick={() => openDock('context', driver.id)}
      onKeyDown={
        row
          ? undefined
          : (e) => {
              if (e.key !== 'Enter' && e.key !== ' ') return
              e.preventDefault()
              openDock('context', driver.id)
            }
      }
      className={cn(
        'flex min-h-9 min-w-0 cursor-pointer items-stretch pr-3 pl-2 outline-none hover:bg-muted/50 focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:ring-inset data-peeked:bg-muted data-peeked:shadow-peeked',
        fresh && 'value-changed',
      )}
    >
      {row && <Rails row={row} />}
      {row &&
        (row.kids ? (
          <span
            aria-hidden
            className="grid h-9 w-6 shrink-0 cursor-pointer place-items-center self-start text-muted-foreground hover:text-foreground"
            onClick={(e) => {
              e.stopPropagation()
              onToggle?.()
            }}
          >
            {row.open ? (
              <ChevronDownIcon className="size-3.5" />
            ) : (
              <ChevronRightIcon className="size-3.5" />
            )}
          </span>
        ) : (
          // A row with nothing below keeps the fold's place, empty, so the rows of a level line up.
          <span aria-hidden className="w-6 shrink-0" />
        ))}
      <span className="flex min-w-0 flex-1 flex-col justify-center gap-0.5 py-1.5 @xl/main:flex-row @xl/main:items-center @xl/main:gap-2">
        <span className="flex max-w-64 min-w-0 shrink-0 items-center gap-2">
          <WayMark way={driver.moves.way} />
          <TypeTile d={line.def ?? { type: 'metric' }} />
          <span
            className={cn('min-w-0 truncate font-medium', unpublished && 'text-muted-foreground')}
          >
            {name}
          </span>
          {row?.loop && (
            <span className="shrink-0 text-xs text-muted-foreground">already above</span>
          )}
        </span>
        <span className="flex min-w-0 flex-1 items-center gap-2 text-muted-foreground">
          <span className="min-w-0 flex-1 truncate" title={driver.summary}>
            {driver.summary}
          </span>
          {place && (
            <span className="inline-flex h-5 max-w-40 shrink-0 items-center truncate rounded-md border px-1.5 text-xs">
              {place}
            </span>
          )}
        </span>
      </span>
      <span
        className={cn(
          'flex h-9 shrink-0 items-center self-start pl-3 text-xs tabular-nums @max-md/main:hidden',
          line.count ? 'font-medium' : 'text-muted-foreground',
        )}
      >
        {line.count ? `${said(line.count)} written` : 'Nothing written'}
      </span>
      <span className="flex h-9 shrink-0 items-center self-start pl-3 text-xs">
        <StatusDot status={driver.status} />
      </span>
    </div>
  )
}

/**
 * The guides that tie a row to the levels above it: one straight line for each, as wide as a fold,
 * so each runs down from the middle of its parent's fold (the metric's tile for the first level).
 */
function Rails({ row }: { row: DriverRow }) {
  return (
    <span aria-hidden className="flex shrink-0">
      {Array.from({ length: row.depth + 1 }, (_, i) => (
        <span key={i} className="relative w-6">
          <span className="absolute inset-y-0 left-1/2 w-px bg-border" />
        </span>
      ))}
    </span>
  )
}

/**
 * The add row: the driver's compact form, published at once by an owner of the moved metric's
 * domain or sent to them, or kept as the writer's draft. It folds open where the add row was, and folds
 * shut when done; the page stays, the new row opens in the tree and the toast offers Open.
 */
function AddDriver({
  d,
  open,
  onDone,
}: {
  d: Definition
  open: boolean
  /** The form is done: with the id of the driver it wrote, or none for Cancel. */
  onDone: (id?: string) => void
}) {
  // Folding open, the panel clips; once open it lets the form's list of metrics drop over what is
  // below. With reduced motion it is open at once.
  const reduced = useReducedMotion()
  const [settled, setSettled] = React.useState(false)
  if (!open && settled) setSettled(false)
  // Each opening is a form of its own, also when it comes while the last is still folding shut.
  const [round, setRound] = React.useState({ open, n: 0 })
  if (round.open !== open) setRound({ open, n: open ? round.n + 1 : round.n })
  return (
    <Collapsible open={open}>
      <CollapsibleContent
        data-settled={(open && (settled || reduced)) || undefined}
        // A form folding shut gives up its focus, so a key pressed meanwhile reaches the page.
        inert={!open}
        onTransitionEnd={(e) => {
          if (e.target === e.currentTarget && open) setSettled(true)
        }}
        className="data-settled:overflow-visible"
      >
        <AddForm key={round.n} d={d} onDone={onDone} />
      </CollapsibleContent>
    </Collapsible>
  )
}

/** The form itself: it lives while the panel is open, so each opening starts from nothing. */
function AddForm({ d, onDone }: { d: Definition; onDone: (id?: string) => void }) {
  const me = useMe()
  const domainList = useDomainList()
  const domains = useDomains()
  const saveDriver = useSaveDriver()
  const [saving, setSaving] = React.useState(false)
  const domain = d.domain ?? homeDomain(me, domainList)?.id ?? ''
  const owner = canChange({ domain }, me, domains)
  const save = async (fields: DriverFields, asDraft: boolean) => {
    setSaving(true)
    const fact = withFields(
      {
        id: 'new',
        title: '',
        summary: '',
        domain,
        kind: 'driver',
        where: [],
        scope: [],
        valid: {},
        when: 'Always',
        status: 'Draft',
        checkedBy: '',
        checkedOn: '',
        source: '',
        quote: '',
        dontConclude: '',
      },
      d.name,
      fields,
    )
    try {
      // The page stays as it is: the new row opens where it belongs, and the toast offers Open.
      const id = await saveDriver(fact, { isNew: true, asDraft, offerOpen: true })
      onDone(id)
    } catch (error) {
      setSaving(false)
      toast.error(
        asDraft ? "Couldn't save it" : owner ? "Couldn't publish it" : "Couldn't send it",
        {
          description: toApiError(error).message,
        },
      )
    }
  }
  return (
    <div className="rounded-b-frame bg-muted/40 p-3">
      <DriverForm
        label={`Add what moves ${d.name}`}
        to={d}
        verb={owner ? 'Publish' : `Send to ${domains[domain]?.name ?? 'the owner'}`}
        draft
        busy={saving}
        onSave={(fields, asDraft) => void save(fields, asDraft)}
        onCancel={() => onDone()}
      />
    </div>
  )
}
