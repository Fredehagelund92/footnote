import * as React from 'react'
import { ChevronDownIcon, ChevronRightIcon, PlusIcon, XIcon } from '@/components/icons'
import { Command as CommandPrimitive } from 'cmdk'
import { CommandEmpty, CommandItem, CommandList } from '@/components/ui/command'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import { Kbd } from '@/components/ui/kbd'
import { TypeTile } from '@/components/footnote/definition'
import { WayMark } from '@/components/footnote/driver-way'
import { StatusDot } from '@/components/footnote/list'
import { ShowMoreButton } from '@/components/footnote/show-more'
import { useShowMore } from '@/hooks/use-show-more'
import { toApiError } from '@/api/errors'
import { useWrite } from '@/api/queries'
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
import { toast } from '@/lib/toast'
import { cn } from '@/lib/utils'
import { useDomainList, useFacts, useMe } from '@/lib/workspace'
import { homeDomain } from '@/model/people'
import type { Fact } from '@/model/items'
import { driverTitle } from '@domain/drivers'
import type { DriverWay } from '@domain/item'

/*
  What moves a metric (FR-150): the drivers people wrote, as an indented tree of rows under the
  metric, each with which way it moves it, why people believe it, where it holds, how much is
  written about the metric that moves it, and whether it is published. Then what the metric itself
  moves. The last row adds one: which metric, which way and why, kept as the writer's draft; its
  panel then takes a source, and publishes it or sends it to the owner. On a metric's page, where A
  adds one, and in its quick view. No figure is read, and no agent gets a driver yet.
*/

/** What the moved metric does when the other is higher, as the add row's choice says it. */
const wayChoices: { way: DriverWay; label: string }[] = [
  { way: 'same', label: 'is higher' },
  { way: 'opposite', label: 'is lower' },
  { way: 'either', label: 'moves either way' },
]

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
  const drivers = React.useMemo(() => facts.filter(shownDriver), [facts])
  const index = React.useMemo(() => listIndex(glossary.all, facts), [glossary, facts])
  const first = driversOf(d.name, drivers)
  const moved = movedBy(d.name, drivers)
  const [adding, setAdding] = React.useState(false)
  const addRow = React.useRef<HTMLButtonElement>(null)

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
        <Tree key={d.name} metric={d.name} drivers={drivers} lineOf={lineOf} />
        {adding ? (
          <AddDriver
            d={d}
            onDone={() => {
              setAdding(false)
              requestAnimationFrame(() => addRow.current?.focus())
            }}
          />
        ) : (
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
        )}
      </div>
      <p className="max-w-reading text-xs text-muted-foreground">
        People write these, and an owner publishes each. A count is the published context about that
        metric. No figure is read, and agents don&apos;t get drivers yet.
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
}: {
  metric: string
  drivers: readonly Driver[]
  lineOf: LineOf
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

  if (!rows.length)
    return (
      <p className="border-b px-3 py-3 text-muted-foreground">
        Nobody has written what moves {metric} yet.
      </p>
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
    <>
      <div
        ref={box}
        role="tree"
        aria-label={`What moves ${metric}`}
        onKeyDown={onKeyDown}
        className="border-b"
      >
        {shown.map((row, i) => (
          <Row
            key={row.id}
            row={row}
            driver={row.driver}
            name={row.driver.moves.from}
            line={lineOf(row.driver.moves.from)}
            tabIndex={i === at ? 0 : -1}
            onFocus={() => setCursor(row.id)}
            onToggle={() => {
              setCursor(row.id)
              toggle(row.id)
            }}
          />
        ))}
      </div>
      <ShowMoreButton more={more} next={next} onClick={showMore} />
    </>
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
  onFocus,
  onToggle,
}: {
  row?: DriverRow
  driver: Driver
  /** The metric at its other end: the one that moves it, or in What it moves the one it moves. */
  name: string
  line: ReturnType<LineOf>
  tabIndex?: number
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
      className="flex min-h-9 min-w-0 cursor-pointer items-stretch border-b pr-3 pl-2 outline-none last:border-b-0 hover:bg-muted/50 focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:ring-inset data-peeked:bg-muted data-peeked:shadow-peeked"
    >
      {row && <Rails row={row} />}
      {row &&
        (row.kids ? (
          <span
            aria-hidden
            className="grid w-6 shrink-0 cursor-pointer place-items-center text-muted-foreground hover:text-foreground"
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
          // A row with nothing below keeps the fold's place, so the rows of a level line up.
          <span aria-hidden className="relative w-6 shrink-0">
            <span className="absolute top-1/2 right-1.5 left-0 h-px bg-foreground/25" />
          </span>
        ))}
      <span className="flex min-w-0 flex-1 flex-col justify-center gap-0.5 py-1.5 @xl/main:flex-row @xl/main:items-center @xl/main:gap-2">
        <span className="flex min-w-0 items-center gap-2">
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
        <span className="flex min-w-0 items-center gap-2 text-muted-foreground">
          <span className="min-w-0 flex-1 truncate">{driver.summary}</span>
          {place && (
            <span className="inline-flex h-5 max-w-40 shrink-0 items-center truncate rounded-md border px-1.5 text-xs">
              {place}
            </span>
          )}
        </span>
      </span>
      <span
        className={cn(
          'flex shrink-0 items-center pl-3 text-xs tabular-nums @max-md/main:hidden',
          line.count ? 'font-medium' : 'text-muted-foreground',
        )}
      >
        {line.count ? `${said(line.count)} written` : 'Nothing written'}
      </span>
      <span className="flex shrink-0 items-center pl-3 text-xs">
        <StatusDot status={driver.status} />
      </span>
    </div>
  )
}

/**
 * The lines that tie a row to its parent: one for each level above that runs on, and an elbow. Each
 * is as wide as a fold, so a line runs down from the middle of its parent's fold.
 */
function Rails({ row }: { row: DriverRow }) {
  return (
    <span aria-hidden className="flex shrink-0">
      {row.rails.map((on, i) => (
        <span key={i} className="relative w-6">
          {on && <span className="absolute inset-y-0 left-1/2 w-px bg-foreground/25" />}
        </span>
      ))}
      <span className="relative w-6">
        <span
          className={cn(
            'absolute top-0 left-1/2 w-px bg-foreground/25',
            row.last ? 'h-1/2' : 'h-full',
          )}
        />
        <span className="absolute top-1/2 right-0 left-1/2 h-px bg-foreground/25" />
      </span>
    </span>
  )
}

/**
 * The add row as a sentence with two blanks: "When [a metric] is higher, Orders [is higher]",
 * then why people believe it. Enter keeps it as the writer's draft, shown in the tree as not
 * published yet, and opens its panel for a source.
 */
function AddDriver({ d, onDone }: { d: Definition; onDone: () => void }) {
  const glossary = useGlossary()
  const me = useMe()
  const domains = useDomainList()
  const write = useWrite()
  const ids = React.useId()
  const [query, setQuery] = React.useState('')
  const [from, setFrom] = React.useState<Definition | null>(null)
  const [way, setWay] = React.useState<DriverWay>('same')
  const [why, setWhy] = React.useState('')
  const [part, setPart] = React.useState(false)
  const [saving, setSaving] = React.useState(false)
  const pick = React.useRef<HTMLInputElement>(null)
  const ways = React.useRef<HTMLDivElement>(null)
  const whyRef = React.useRef<HTMLInputElement>(null)
  const metrics = React.useMemo(
    () =>
      glossary.all.filter(
        (x) =>
          x.synced &&
          x.type === 'metric' &&
          !x.sameAs &&
          x.name.toLowerCase() !== d.name.toLowerCase(),
      ),
    [glossary, d.name],
  )
  React.useEffect(() => pick.current?.focus(), [])

  const ready = !!from && why.trim().length > 0 && !saving
  const save = async () => {
    if (!from || !why.trim() || saving) return
    setSaving(true)
    const fact: Fact = {
      id: 'new',
      title: driverTitle(from.name, d.name, way),
      summary: why.trim(),
      domain: d.domain ?? homeDomain(me, domains)?.id ?? '',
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
      moves: { from: from.name, to: d.name, way, part },
    }
    try {
      const { id } = await write('saveDraft', { fact, isNew: true })
      onDone()
      openDock('context', id)
    } catch (error) {
      setSaving(false)
      toast.error("Couldn't save it", { description: toApiError(error).message })
    }
  }
  const onWayKey = (e: React.KeyboardEvent) => {
    const at = wayChoices.findIndex((c) => c.way === way)
    const step =
      e.key === 'ArrowRight' || e.key === 'ArrowDown'
        ? 1
        : e.key === 'ArrowLeft' || e.key === 'ArrowUp'
          ? -1
          : 0
    if (step) {
      e.preventDefault()
      const next = wayChoices[(at + step + wayChoices.length) % wayChoices.length]!
      setWay(next.way)
      ways.current?.querySelector<HTMLElement>(`[data-way="${next.way}"]`)?.focus()
    } else if (e.key === 'Enter') {
      e.preventDefault()
      whyRef.current?.focus()
    }
  }

  return (
    <div
      role="group"
      aria-label={`Add what moves ${d.name}`}
      onKeyDown={(e) => {
        if (e.key !== 'Escape') return
        e.preventDefault()
        e.stopPropagation()
        onDone()
      }}
      className="flex flex-col gap-3 rounded-b-frame bg-muted/40 p-3"
    >
      <div className="flex flex-wrap items-center gap-x-2 gap-y-2">
        <span className="text-muted-foreground">When</span>
        {from ? (
          <span className="inline-flex h-8 max-w-full min-w-0 items-center gap-1.5 rounded-md border bg-background pr-1 pl-2">
            <TypeTile d={from} />
            <span className="truncate font-medium">{from.name}</span>
            <Button
              variant="ghost"
              size="icon"
              className="size-6"
              aria-label={`Choose another metric than ${from.name}`}
              onClick={() => {
                setFrom(null)
                requestAnimationFrame(() => pick.current?.focus())
              }}
            >
              <XIcon />
            </Button>
          </span>
        ) : (
          // cmdk's own root: the app's Command clips what it holds, and its list opens below here.
          <CommandPrimitive label="The metric that moves it" className="relative w-60 max-w-full">
            {/* A field like any other in the row, not a search box: no icon, no rule under it. */}
            <CommandPrimitive.Input
              ref={pick}
              value={query}
              onValueChange={setQuery}
              placeholder="A metric"
              aria-label="The metric that moves it"
              className="h-8 w-full min-w-0 rounded-md border border-input bg-background px-2.5 py-1 text-base outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 md:text-sm"
            />
            {query.trim() && (
              <CommandList className="absolute top-8 z-overlay mt-1 max-h-72 w-full rounded-md border bg-popover p-1 shadow-md">
                <CommandEmpty>Nothing by that name.</CommandEmpty>
                {metrics.map((m) => (
                  <CommandItem
                    key={m.name}
                    value={m.name}
                    onSelect={() => {
                      setFrom(m)
                      setQuery('')
                      requestAnimationFrame(() =>
                        ways.current?.querySelector<HTMLElement>(`[data-way="${way}"]`)?.focus(),
                      )
                    }}
                  >
                    <TypeTile d={m} />
                    <span className="min-w-0 flex-1 truncate">{m.name}</span>
                  </CommandItem>
                ))}
              </CommandList>
            )}
          </CommandPrimitive>
        )}
        <span className="text-muted-foreground">is higher,</span>
        <span className="inline-flex min-w-0 items-center gap-1.5 font-medium">
          <TypeTile d={d} />
          <span className="truncate">{d.name}</span>
        </span>
        <div
          ref={ways}
          role="radiogroup"
          aria-label={`What ${d.name} does`}
          onKeyDown={onWayKey}
          className="inline-flex flex-wrap rounded-md border bg-background p-0.5"
        >
          {wayChoices.map((c) => (
            <button
              key={c.way}
              type="button"
              role="radio"
              data-way={c.way}
              aria-checked={way === c.way}
              tabIndex={way === c.way ? 0 : -1}
              onClick={() => setWay(c.way)}
              className={cn(
                'inline-flex h-7 items-center gap-1.5 rounded-sm px-2 outline-none focus-visible:ring-3 focus-visible:ring-ring/50',
                way === c.way
                  ? 'bg-muted font-medium text-foreground'
                  : 'text-muted-foreground hover:text-foreground',
              )}
            >
              <WayMark way={c.way} className="text-current" />
              {c.label}
            </button>
          ))}
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <Input
          ref={whyRef}
          id={`${ids}-why`}
          value={why}
          maxLength={280}
          onChange={(e) => setWhy(e.target.value)}
          onKeyDown={(e) => {
            if (e.key !== 'Enter') return
            e.preventDefault()
            void save()
          }}
          placeholder="Why people believe it, in a sentence"
          aria-label="Why people believe it"
          className="min-w-56 flex-1 bg-background"
        />
        <label className="inline-flex items-center gap-2 text-muted-foreground">
          <Checkbox checked={part} onCheckedChange={(on) => setPart(on)} />
          Part of how it is calculated
        </label>
        <span className="flex items-center gap-2">
          <Button disabled={!ready} onClick={() => void save()}>
            Save draft
            <Kbd aria-hidden className="max-sm:hidden">
              Enter
            </Kbd>
          </Button>
          <Button variant="ghost" onClick={onDone}>
            Cancel
          </Button>
        </span>
      </div>
      <p className="text-xs text-muted-foreground">
        A draft is yours alone. Its panel takes a source, then you publish it, or send it to the
        owner of {d.name}.
      </p>
    </div>
  )
}
