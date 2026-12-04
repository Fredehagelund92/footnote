import { useReadAhead } from '@/lib/read-ahead'
import * as React from 'react'
import { ConflictBadge } from '@/components/footnote/conflict-badge'
import { TextSwitch } from '@/components/footnote/switches'
import {
  ArrowLeftRightIcon,
  CalendarIcon,
  ChevronDownIcon,
  ChevronRightIcon,
  EyeIcon,
  ListChecksIcon,
  ListFilterIcon,
  ListIcon,
  ListTreeIcon,
  NotebookTextIcon,
  PlusIcon,
} from '@/components/icons'
import { cn } from '@/lib/utils'
import { useClearFilters } from '@/lib/clear-filters'
import { displayTo, viewFrom } from '@/lib/list-view'
import { useFilterBar, type Field } from '@/components/obs/filter-bar'
import {
  chipOfName,
  chosenFirst,
  CONTEXT_VIEW,
  contextSource,
  facetOf,
  filterRowsOf,
  groupByMetric,
  lexiconOf,
  passes,
  valueWords,
  type Narrowing,
} from '@/lib/context-filters'
import {
  ANY,
  chipOf,
  chipsTo,
  chipValueWords,
  CONFLICTS,
  keyWords,
  opWords,
  STATUS_KEYS,
  withValues,
  type Chip,
  type FilterKey,
  type Filters,
} from '@/lib/obs-views'
import { nameOf } from '@/lib/obs-names'
import { ToolLogo } from '@/components/footnote/tool-logo'
import { lookOf } from '@/model/integrations'
import { ClearButton } from '@/components/footnote/clear-button'
import {
  AddRow,
  BarSpacer,
  barButton,
  barGroup,
  Count,
  GroupRow,
  Highlight,
  ListBar,
  RowMenu,
  SearchField,
  SortMenu,
  SortTh,
  Th,
  thClass,
} from '@/components/footnote/list'
import { SiteHeader } from '@/components/site-header'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from '@/components/ui/empty'
import { allKinds, servedToAgents, type Fact } from '@/model/items'
import { driverGroups, driverLines, howWords, isDriver, type DriverLine } from '@/model/drivers'
import { DriverWayGlyph } from '@/components/footnote/driver-way'
import { waitingLine } from '@/model/waiting'
import { today } from '@/lib/today'
import { closeDock, openDock, openFromRow, useDock } from '@/lib/dock'
import {
  useArrivalRow,
  useListAddress,
  useListKeys,
  usePublishOrder,
  useSearchWords,
  words,
} from '@/lib/list'
import { clicked, flipped, sortingFrom, type SortKey, type Sorting } from '@/lib/sort'
import { inForce, parseWhen, timeShort, trustOf } from '@/lib/timeframe'
import { FreshDot, KindIcon, StatusIcon, TimeGlyph } from '@/components/footnote/columns'
import { useReducedMotion } from '@/hooks/use-reduced-motion'
import { useIsMobile } from '@/hooks/use-mobile'
import { byPointer, moveRows, type Press } from '@/lib/list-motion'
import { changeQuery, href, navigate } from '@/lib/router'
import { useQuery } from '@tanstack/react-query'
import { conflictsQuery, contextPageQuery, useVocabulary } from '@/api/queries'
import { conflictsByItem } from '@/model/conflicts'
import { useDomainList, useDomains, useFacts, useMe } from '@/lib/workspace'
import { APP_URL } from '@/lib/brand'
import { TruncatedText } from '@/components/footnote/truncated'
import { plainText } from '@/lib/mentions'
import { allLoaded, LoadError, RefreshError, useLoadPhase } from '@/components/footnote/load-state'
import { TableBodySkeleton } from '@/components/footnote/list-skeleton'
import { WindowRows, type WindowRowsHandle } from '@/components/footnote/window-rows'
import { heldRows, useRowsAfterFirstFrame } from '@/lib/loading'
import { useLeavingRows } from '@/lib/presence'
import { WhereChip } from '@/components/footnote/tag-chip'
import { useRoute } from '@/lib/router'
import { useSelection } from '@/hooks/use-selection'
import { ContextBulk } from '@/components/footnote/context-bulk'

// Context: what agents should know, as a compact list like the Footnote app's. One quiet bar (All,
// Conflicts or Drivers, Filter, Sort, Group, the archived note, search, count), the filters that are on as
// chips under it, a thin header, and rows of one line at one density, in the list columns'
// design B: the kind as an icon before the title, the scope in its own column at wide widths, the
// status as a circle icon, the time frame as a glyph and a short date, and how fresh the check is as
// one dot. An item in a conflict carries the Conflict chip after its title (FR-220); Conflicts is a
// filter of this list, kept in the address (?show=conflicts), not a list of its own.
//
// Filter (F) is Observability's chip bar (components/obs/filter-bar.tsx) over the items in the
// browser (lib/context-filters.ts): "Metric is Orders", "Market is any of Norway, Sweden", with
// is and is not, and counts beside every value. The chips are in the address in Observability's
// words (?metric=Orders&d.market=norway), so a link or a reload keeps them. A metric or a value in
// a row's Applies to adds itself as a chip, and a list the chips empty says which one to take off.
//
// Drivers (?show=drivers) is the same list read as a tree (FR-150): every driver under the metric it
// moves, a row each with which way, the metric that moves, why, where and when it holds, its status
// and how fresh its check is (model/drivers.ts). A driver whose own metric has drivers opens a step
// deeper. Filter, the search, the quick view and the bar of picked rows work as on All, and the bar
// leads with Confirm again: at a check every 90 days, drivers come due often.

/** Every kind, a driver too (FR-150). */
const KINDS = allKinds
/** The fields Filter offers, in order: what an item is about first. */
const FIELDS = (domains: string[]): Field[] => [
  { key: 'metric', values: [] },
  { key: 'domain', values: domains },
  { key: 'status', values: [...STATUS_KEYS] },
  { key: 'kind', values: [...KINDS] },
  { key: 'conflict', values: [CONFLICTS], one: true },
]
/** Drivers' address: `show=drivers`, beside All and Conflicts. */
const DRIVERS = 'drivers'
/** The fields Filter offers on Drivers: every row is a driver, and a conflict is All's. */
const DRIVER_FIELDS = (domains: string[]): Field[] =>
  FIELDS(domains).filter((f) => f.key !== 'kind' && f.key !== 'conflict')
/** The fields Drivers' chips write to the address, so `show` stays as it is. */
const DRIVER_FIELD_KEYS = CONTEXT_VIEW.fields.filter((k) => k !== 'kind' && k !== 'conflict')
const toggle = <T,>(list: T[], v: T) =>
  list.includes(v) ? list.filter((x) => x !== v) : [...list, v]

/** The sorts, each with its direction in words, as the Footnote app says them. */
const SORTS = {
  checked: {
    label: 'Last checked',
    first: 'desc',
    ways: { desc: 'Newest first', asc: 'Oldest first' },
  },
  title: { label: 'Title', first: 'asc', ways: { asc: 'A to Z', desc: 'Z to A' } },
  domain: { label: 'Domain', first: 'asc', ways: { asc: 'A to Z', desc: 'Z to A' } },
  best: { label: 'Best match', first: 'desc', ways: { desc: 'Closest first' } },
} satisfies Record<string, SortKey>
type Sort = keyof typeof SORTS
/** The column headers that sort, named as the header says them. */
const HEADS = {
  ...SORTS,
  title: { ...SORTS.title, label: 'Context' },
  checked: { ...SORTS.checked, label: 'Checked' },
} satisfies Record<Sort, SortKey>
type Group = (typeof CONTEXT_VIEW.display.group)[number]
const GROUPS: Record<Group, string> = { none: 'No grouping', domain: 'Domain', metric: 'Metric' }

/** When it was last checked; a draft was never checked, so it sorts last. */
const checked = (f: Fact) => (f.checkedOn ? Date.parse(f.checkedOn) : 0)
const count = (n: number) => n.toLocaleString('en-GB')
const items = (n: number) => `${count(n)} context ${n === 1 ? 'item' : 'items'}`
const driversWord = (n: number) => `${count(n)} ${n === 1 ? 'driver' : 'drivers'}`
/** A metric's heading on Drivers: its drivers, then how many need a recheck or wait to be published. */
const groupWords = (l: Extract<DriverLine, { group: string }>) =>
  [
    driversWord(l.rows),
    l.due > 0 && `${count(l.due)} needing a recheck`,
    l.unpublished > 0 && `${count(l.unpublished)} not published yet`,
  ]
    .filter(Boolean)
    .join(', ')
/** The foot's totals: what is published, then what waits for review and what is a draft. */
const totals = (rows: Fact[]) => {
  const waiting = rows.filter((f) => f.status === 'Waiting').length
  const drafts = rows.filter((f) => f.status === 'Draft').length
  return [
    `${count(rows.length - waiting - drafts)} published`,
    waiting > 0 && `${count(waiting)} waiting for review`,
    drafts > 0 && `${count(drafts)} ${drafts === 1 ? 'draft' : 'drafts'}`,
  ]
    .filter(Boolean)
    .join(', ')
}
/** A chip read as a sentence: "Metric is Orders", "Market is any of Norway, Sweden". */
/**
 * A name in a row's Applies to, which filters the list (a name's chip anywhere else opens it):
 * pointed at or in focus its icon turns into a funnel and a tip says "Filter by Orders"; it looks
 * pressed while its filter is on, and a press then takes the filter off again. It has no card and
 * no underline, so it never reads as a chip that opens.
 */
function FilterChip({
  w,
  label,
  on,
  said,
  className,
  onPress,
}: {
  w: string
  label: React.ReactNode
  on: boolean
  /** The filter in words: "Market is Norway". */
  said: string
  className: string
  onPress: (e: React.MouseEvent) => void
}) {
  const [hot, setHot] = React.useState(false)
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <button
            type="button"
            aria-pressed={on}
            aria-label={`Filter by ${said}`}
            className={cn(
              'flex max-w-full rounded-sm outline-none focus-visible:ring-3 focus-visible:ring-ring/50',
              className,
            )}
            onPointerEnter={() => setHot(true)}
            onPointerLeave={() => setHot(false)}
            onFocus={() => setHot(true)}
            onBlur={() => setHot(false)}
            onClick={(e) => {
              e.stopPropagation()
              onPress(e)
            }}
          />
        }
      >
        <WhereChip
          w={w}
          label={label}
          icon={hot ? <ListFilterIcon aria-hidden /> : undefined}
          className={on ? 'ring-1 ring-inset' : undefined}
        />
      </TooltipTrigger>
      <TooltipContent>{on ? `Stop filtering by ${w}` : `Filter by ${w}`}</TooltipContent>
    </Tooltip>
  )
}

const sentenceOf = (c: Chip, words: (key: FilterKey, v: string) => string) => {
  const values = chipValueWords(c, words)
  return `${keyWords(c.key)} ${opWords(c)} ${typeof values === 'string' ? values : values.join(', ')}`
}
const NO_FACTS: Fact[] = []
const NO_LINES: (Line | DriverLine)[] = []
const COLS = 8
/**
 * A line of the list: a group's heading, an item, or an item again under another metric's group
 * (grouped by metric, an item sits under each of its metrics).
 */
type Line = { group: string; rows: number; open: boolean } | Fact | { again: Fact; in: string }
const keyOfLine = (l: Line | DriverLine) =>
  'key' in l
    ? l.key
    : 'group' in l
      ? `group:${l.group}`
      : 'again' in l
        ? `${l.again.id}\n${l.in}`
        : l.id
const factOfLine = (l: Exclude<Line, { group: string }>) => ('again' in l ? l.again : l)
/**
 * The heights the lines are drawn at (h-8 and h-row, a Waiting row with its second line), until
 * taller rows are measured.
 */
const heightOfLine = (l: Line | DriverLine) =>
  'group' in l ? 32 : ('driver' in l ? l.driver : factOfLine(l)).status === 'Waiting' ? 56 : 36

/** By time is loaded with its first visit: the list never waits for its code. */
const ContextTime = React.lazy(() =>
  import('@/pages/context-time').then((m) => ({ default: m.ContextTime })),
)

/** Context: the list, or the same items along a time line (`?view=time`). */
export function ContextPage() {
  const { query } = useRoute()
  return query.get('view') === 'time' ? <ContextByTime /> : <ContextList />
}

/** The page's header, with its two views and Write context. */
function ContextHeader({ view }: { view: 'list' | 'time' }) {
  const dock = useDock()
  return (
    <SiteHeader
      title="Context"
      icon={<NotebookTextIcon />}
      // A phone's header has no room for its two views, Write context, search, the theme and the
      // person at a finger's pitch: search and the theme go in More, as on Ask.
      fold
      views={
        <TextSwitch
          label="View"
          className="ml-1 shrink-0"
          value={view}
          onChange={(v) => void changeQuery({ view: v === 'time' ? 'time' : undefined })}
          options={[
            {
              value: 'list',
              name: 'List',
              label: <span data-narrow="gone">List</span>,
              icon: <ListIcon />,
            },
            {
              value: 'time',
              name: 'By time',
              label: <span data-narrow="gone">By time</span>,
              icon: <CalendarIcon />,
            },
          ]}
        />
      }
    >
      {/* With a context item's quick view or an asked mark open, its own action (Edit, Write context)
          is the one solid blue button. */}
      {/* In a narrow header it is its plus alone, so the install's label beside it keeps its words. */}
      <Button
        variant={dock?.kind === 'context' || dock?.kind === 'asked' ? 'outline' : 'default'}
        data-narrow="icon"
        aria-label="Write context"
        onClick={() => navigate('/context/new')}
      >
        <PlusIcon data-icon="inline-start" />
        <span data-narrow="gone">Write context</span>
      </Button>
    </SiteHeader>
  )
}

/** Context by time: the same read as the list, drawn by its own code. */
function ContextByTime() {
  const load = useQuery({ ...contextPageQuery(), placeholderData: heldRows(useFacts()) })
  const { phase, refreshFailed } = useLoadPhase(load)
  return (
    <div className="flex h-full min-h-0 flex-col">
      <ContextHeader view="time" />
      {phase === 'failed' ? (
        <LoadError what="the context" className="border-b" onRetry={() => void load.refetch()} />
      ) : (
        <>
          {refreshFailed && <RefreshError what="the context" onRetry={() => void load.refetch()} />}
          <React.Suspense fallback={null}>
            <ContextTime facts={load.data ?? NO_FACTS} ready={phase === 'content'} />
          </React.Suspense>
        </>
      )}
    </div>
  )
}

function ContextList() {
  // The shell's shared read holds these rows, so a visit draws them at once; the page's read is that
  // same library, read again only once it is stale (api/queries.ts).
  const load = useQuery({ ...contextPageQuery(), placeholderData: heldRows(useFacts()) })
  const facts = load.data ?? NO_FACTS
  const showRows = useRowsAfterFirstFrame()
  // The pairs the person may read, most asked first: each item's conflict, and the Conflicts filter.
  const conflicts = useQuery(conflictsQuery('all'))
  const conflictOf = React.useMemo(() => conflictsByItem(conflicts.data ?? []), [conflicts.data])
  const domains = useDomains()
  const me = useMe()
  const domainIds = useDomainList().map((d) => d.id)
  const vocabulary = useVocabulary()
  const lexicon = React.useMemo(() => lexiconOf(vocabulary), [vocabulary])
  const metricNames = lexicon.metrics
  const filterRows = React.useMemo(() => filterRowsOf(facts, lexicon), [facts, lexicon])
  const dock = useDock()
  // The list's view is in the address (lib/list.ts), so a reload, a link and Back from an item
  // keep it: a domain page links here filtered to its domain (and to what needs a recheck), a
  // records answer in Ask to what is due, the Inbox's drafts card to the person's drafts.
  useListAddress('/context')
  const [text, setText] = useSearchWords()
  const { query } = useRoute()
  // The list's view (lib/list-view.ts), the Inbox's model too: the chips, in Observability's words
  // (`metric=Orders`, `d.market=norway,sweden`, `!` for is not), and the grouping.
  const address = query.toString()
  const view = React.useMemo(() => viewFrom(CONTEXT_VIEW, new URLSearchParams(address)), [address])
  // Drivers lists drivers alone, so a kind's chip or a conflict's means nothing there.
  const showDrivers = query.get('show') === DRIVERS
  const chips = React.useMemo(
    () =>
      showDrivers ? view.chips.filter((c) => c.key !== 'kind' && c.key !== 'conflict') : view.chips,
    [showDrivers, view.chips],
  )
  const fields = showDrivers ? DRIVER_FIELD_KEYS : CONTEXT_VIEW.fields
  // The rows the list reads and Filter counts: on Drivers, the drivers alone.
  const rows = React.useMemo(
    () => (showDrivers ? filterRows.filter((r) => isDriver(r.fact)) : filterRows),
    [showDrivers, filterRows],
  )
  const onlyConflicts = !!chipOf(chips, 'conflict')
  const statusChip = chipOf(chips, 'status')
  const askedArchived = !!statusChip && !statusChip.not && statusChip.values.includes('archived')
  const setOnlyConflicts = (on: boolean) => changeQuery({ show: on ? CONFLICTS : undefined })
  // The page's frame (header, bar, table head) is drawn at once; only the rows wait. Filtered to
  // conflicts, the rows wait for the pairs too, so the list never says "No conflicts" before it
  // knows. Nothing shows for 150ms, then skeleton rows (docs/design/motion.md).
  const { phase, refreshFailed } = useLoadPhase(onlyConflicts ? allLoaded(load, conflicts) : load)
  const ready = phase === 'content'
  const rowsShown = showRows && ready
  const reduced = useReducedMotion()
  // A pointer change of what the list shows (All or Conflicts, a filter, the sort, the grouping,
  // Show archived) moves the rows on screen to their new places in one view transition; the
  // keyboard and reduced motion change the list at once (lib/list-motion.ts). Typing in Search
  // changes it at once too, as a search must keep up with the hand.
  const move = (press: Press, change: () => void | Promise<unknown>) =>
    moveRows(change, reduced || !byPointer(press))
  // While a search runs and no sort was chosen, the closest matches come first.
  const firstSort: Sort = text.trim() ? 'best' : 'checked'
  const sorting = sortingFrom<Sort>(SORTS, query, firstSort)
  // A sort chosen stays when a search starts, so it is in the address even when it is the first.
  const setSort = (next: Sorting<Sort>) =>
    changeQuery({ sort: next.key, dir: flipped(SORTS, next) ? next.dir : undefined })
  const group = view.display.group
  const setGroup = (next: Group) => changeQuery(displayTo(CONTEXT_VIEW, { group: next }))
  // The groups folded by hand, in the grouping they were folded in.
  const [foldedIn, setFoldedIn] = React.useState({ group, keys: [] as string[] })
  const folded = foldedIn.group === group ? foldedIn.keys : []
  const showArchived = view.display.archived === 'shown'
  const sort = sorting.key
  const way = flipped(SORTS, sorting) ? -1 : 1
  // On Drivers, the archived drivers alone.
  const archived = facts.filter(
    (f) => f.status === 'Archived' && (!showDrivers || isDriver(f)),
  ).length
  // What narrows the list: the chips, the search, conflicts and archived items shown.
  const narrowing = React.useMemo<Narrowing>(
    () => ({
      chips,
      text,
      haystack: (f: Fact) =>
        `${f.title} ${plainText(f.summary)} ${f.where.join(' ')} ${domains[f.domain]?.name} ${f.checkedBy}`,
      conflicted: (id) => conflictOf.has(id),
      showArchived,
    }),
    [chips, text, domains, conflictOf, showArchived],
  )
  // The picker's counts, worked out once for what narrows the list now.
  const source = React.useMemo(
    () => contextSource(rows, narrowing, lexicon),
    [rows, narrowing, lexicon],
  )
  const titleHits = (f: Fact) => words(text).filter((w) => f.title.toLowerCase().includes(w)).length
  const filtered = rows
    .filter((r) => passes(r, narrowing))
    .map((r) => r.fact)
    .sort((a, b) =>
      sort === 'title'
        ? way * a.title.localeCompare(b.title)
        : sort === 'domain'
          ? way * domains[a.domain]!.name.localeCompare(domains[b.domain]!.name)
          : sort === 'best'
            ? titleHits(b) - titleHits(a) || checked(b) - checked(a)
            : // A draft was never checked: it stays last either way.
              Number(!a.checkedOn) - Number(!b.checkedOn) || way * (checked(b) - checked(a)),
    )
  const groups: { key: string; rows: Fact[] }[] =
    group === 'domain'
      ? domainIds
          .map((d) => ({ key: domains[d]!.name, rows: filtered.filter((f) => f.domain === d) }))
          .filter((g) => g.rows.length)
      : group === 'metric'
        ? groupByMetric(filtered, metricNames)
        : [{ key: '', rows: filtered }]
  const visible = groups.flatMap((g) => (folded.includes(g.key) ? [] : g.rows))
  // Drivers: every driver the chips and the search let through, under the metric it moves. The
  // metrics opened or closed by hand are those whose state differs from how they start.
  const [turned, setTurned] = React.useState<ReadonlySet<string>>(new Set())
  const turn = (key: string) =>
    setTurned((now) => {
      const next = new Set(now)
      if (!next.delete(key)) next.add(key)
      return next
    })
  const shownDrivers = showDrivers ? filtered.filter(isDriver) : []
  const driverGroupsShown = driverGroups(shownDrivers)
  const treeLines = showDrivers ? driverLines(driverGroupsShown, turned) : []
  // What the list holds: on Drivers, the drivers alone.
  const listed: Fact[] = showDrivers ? shownDrivers : filtered
  const allInView = showDrivers ? facts.filter(isDriver) : facts
  const noun = showDrivers ? driversWord : items
  // Drivers' count on the switch: those a person may read, archived ones only while shown.
  const driverCount = facts.filter(
    (f) => isDriver(f) && (showArchived || f.status !== 'Archived'),
  ).length
  // An item under two metrics is one stop for the keyboard and one pick, at its first place; a
  // driver again under another driver is drawn, not stopped at.
  const order = showDrivers
    ? treeLines.flatMap((l) => ('driver' in l && !l.again ? [l.driver.id] : []))
    : [...new Set(visible.map((f) => f.id))]
  // One flat list of lines, not a fragment per group: a row keeps its place in the tree when the
  // grouping changes, so it moves to its new place instead of being drawn again.
  const placed = new Set<string>()
  const lines: Line[] = groups.flatMap((g) => {
    const open = !folded.includes(g.key)
    return [
      ...(g.key ? [{ group: g.key, rows: g.rows.length, open }] : []),
      ...(open
        ? g.rows.map((f): Line => {
            if (!placed.has(f.id)) return (placed.add(f.id), f)
            return { again: f, in: g.key }
          })
        : []),
    ]
  })
  const drawn = React.useRef<WindowRowsHandle>(null)
  usePublishOrder('context', order)
  const table = React.useRef<HTMLTableElement>(null)
  const sel = useSelection(order, { scope: table })
  const ahead = useReadAhead()
  // On a phone the checkboxes come with Select, or once a row is ticked.
  const boxes = sel.picking || sel.count > 0

  const filters = chips.length
  const peeked = dock?.kind === 'context' ? dock.id : undefined
  // The two items of the conflict open in the dock are marked as a peeked row is.
  const compared = dock?.kind === 'conflict' ? (dock.id?.split('.') ?? []) : []
  useListKeys({
    list: table,
    order,
    current: peeked,
    docked: !!peeked,
    reveal: (id, then) => drawn.current?.reveal(id, then),
    // With the peek open the cursor's row opens in it; stepped from the peek, the peek keeps the
    // focus. A cursor move takes the place of the address, so Back leaves the list in one press.
    onMove: (id, from) =>
      peeked && openFromRow('context', id, undefined, { focus: from.panel, replace: true }),
    // Escape closes the peek first, then clears the selection, as in the Footnote app.
    onEscape: () => {
      if (peeked) closeDock()
      else if (sel.count) sel.clear()
      else return false
      return true
    },
  })

  const noFilters = chipsTo([], query, fields)
  // Back from an item's page, or a reload with its panel open: its row takes the focus, in view.
  useArrivalRow({
    itemPath: '/context/',
    idOf: (part) => part,
    peeked,
    ready: rowsShown,
    focus: (id) =>
      drawn.current?.reveal(id, (row) => {
        row.querySelector<HTMLElement>('[data-row-open]')?.focus({ preventScroll: true })
        row.scrollIntoView({ block: 'nearest' })
      }),
  })

  const clearFilters = () => void changeQuery(noFilters)
  const clearAll = () => void changeQuery({ ...noFilters, q: undefined })
  useClearFilters(filters > 0 || !!text, clearAll)
  const wordsOf = (key: FilterKey, v: string) =>
    valueWords(key, v, (id) => domains[id]?.name, nameOf)
  // On a phone Filter is a sheet over the list, so what it changes there changes at once: rows
  // moving behind it would draw their pictures over it.
  const sheet = useIsMobile()
  const setChips = (next: Filters, instant?: boolean) =>
    moveRows(() => changeQuery(chipsTo(next, query, fields)), reduced || sheet || !!instant)
  const filterButton = React.useRef<HTMLButtonElement>(null)
  const chipBox = React.useRef<HTMLDivElement>(null)
  const bar = useFilterBar(
    {
      chips,
      onChange: (next, _said, instant) => setChips(next, instant),
      fields: (showDrivers ? DRIVER_FIELDS : FIELDS)(domainIds),
      facet: (key) => facetOf(rows, narrowing, key, domainIds),
      words: wordsOf,
      source,
      onSearch: setText,
      onClearAll: clearFilters,
      // "/" is the search's, and Shift and Esc clear the search with the chips.
      keys: ['f'],
      clearKeys: false,
    },
    { button: filterButton, box: chipBox },
  )
  // Whether a name's filter is on: its value is in its field's chip, which keeps it.
  const isOn = (key: FilterKey, value: string) => {
    const c = chipOf(chips, key)
    return !!c && !c.not && c.values.includes(value)
  }
  // A name in a row's Applies to, pressed: its chip, or its value added to the chip on its field;
  // pressed again while its filter is on, its value taken off.
  const pressChip = (press: Press, key: FilterKey, value: string) => {
    const c = chipOf(chips, key)
    if (c && isOn(key, value)) {
      const next = withValues(
        chips,
        key,
        c.values.filter((v) => v !== value),
        false,
      )
      bar.say(`Removed the filter ${sentenceOf({ key, values: [value] }, wordsOf)}`)
      move(press, () => changeQuery(chipsTo(next, query, fields)))
      return
    }
    const values =
      c && !c.not && value !== ANY && !c.values.includes(ANY) ? [...c.values, value] : [value]
    const next = withValues(chips, key, values, false)
    bar.say(`Added the filter ${sentenceOf(chipOf(next, key)!, wordsOf)}`)
    move(press, () => changeQuery(chipsTo(next, query, fields)))
  }
  // A list the chips empty: each chip with what taking it off would show, and the search too.
  const without =
    listed.length === 0
      ? [
          ...chips.map((c) => ({
            key: c.key,
            said: `Without ${sentenceOf(c, wordsOf)}`,
            n: rows.filter((r) => passes(r, narrowing, c.key)).length,
            off: () => setChips(chips.filter((x) => x.key !== c.key)),
          })),
          ...(text.trim()
            ? [
                {
                  key: 'text' as const,
                  said: `Without the search “${text.trim()}”`,
                  n: rows.filter((r) => passes(r, narrowing, 'text')).length,
                  off: () => setText(''),
                },
              ]
            : []),
        ].filter((w) => w.n > 0)
      : []
  const on = chips.map((c) => sentenceOf(c, wordsOf))
  // Nothing to show under Conflicts because nothing disagrees, not because of a search or a filter.
  const noConflicts = onlyConflicts && !facts.some((f) => conflictOf.has(f.id))

  // Rows that leave (archived or deleted in bulk) fade out first.
  const leaving = useLeavingRows()
  const row = (f: Fact, measure: React.ComponentProps<'tr'>) => {
    const isSel = sel.isSelected(f.id)
    // The names the chips chose come first, so a row filtered to Orders in Norway shows them.
    const scope = chosenFirst(f, chips, nameOf)
    const where =
      scope.length > 2 ? `${scope.slice(0, 2).join(', ')} +${scope.length - 2}` : scope.join(', ')
    const time = parseWhen(f.when)
    const pair = conflictOf.get(f.id)
    return (
      <tr
        {...measure}
        aria-selected={isSel}
        data-state={isSel ? 'selected' : undefined}
        data-peeked={peeked === f.id || compared.includes(f.id) || undefined}
        data-leaving={leaving.has(f.id) || undefined}
        data-vt-move
        className="group/row h-row cursor-pointer border-b text-sm row-fade hover:bg-muted/50 has-[[data-row-open]:focus-visible]:ring-3 has-[[data-row-open]:focus-visible]:ring-ring/50 has-[[data-row-open]:focus-visible]:ring-inset data-peeked:bg-muted data-peeked:shadow-peeked data-[state=selected]:bg-muted @max-xl/main:h-auto"
        onMouseDown={sel.onMouseDown}
        {...ahead(f.id)}
        onClick={(e) => sel.rowClick(f.id, e) || openFromRow('context', f.id)}
      >
        <td
          className={cn(
            'hidden w-9.5 pr-0 pl-4 align-middle md:w-11.5 md:pl-6 @xl/main:table-cell',
            boxes && 'table-cell',
          )}
          onClick={(e) => e.stopPropagation()}
        >
          <Checkbox
            aria-label={`Select ${f.title}`}
            {...sel.checkbox(f.id)}
            className={cn(
              'transition-opacity group-hover/row:opacity-100',
              !sel.count && !isSel && 'opacity-0 focus-visible:opacity-100',
            )}
          />
        </td>
        {/* The kind leads the row; on a phone the status takes its place, as the board draws it. */}
        <td
          className={cn(
            'w-8 px-1.5 align-middle @max-xl/main:w-9 @max-xl/main:pt-2.5 @max-xl/main:pr-0 @max-xl/main:pl-4 @max-xl/main:align-top',
            boxes && '@max-xl/main:pl-2',
          )}
        >
          <KindIcon kind={f.kind} className="@max-xl/main:hidden" />
          <StatusIcon status={f.status} className="@xl/main:hidden" />
        </td>
        <td
          className={cn(
            'max-w-0 px-1.5 align-middle @max-xl/main:px-3 @max-xl/main:py-2',
            f.status === 'Waiting' && 'py-2',
          )}
        >
          <span className="flex min-w-0 items-center gap-1.5 @max-xl/main:items-start">
            <button
              type="button"
              data-row-open={f.id}
              className={cn(
                'flex min-w-0 text-left outline-none hover:underline',
                f.status === 'Archived' && 'text-muted-foreground',
              )}
              onClick={(e) => {
                e.stopPropagation()
                if (!sel.titleClick(f.id, e)) openFromRow('context', f.id)
              }}
            >
              <TruncatedText
                text={f.title}
                className="@max-xl/main:line-clamp-2 @max-xl/main:whitespace-normal"
              >
                <Highlight text={f.title} query={text} />
              </TruncatedText>
            </button>
            {pair && <ConflictBadge pair={pair} itemId={f.id} />}
            {f.origin && (
              <span
                title={`From ${f.origin.tool}: ${f.origin.doc}`}
                className="inline-flex shrink-0"
              >
                <ToolLogo
                  c={lookOf(f.origin.connector)}
                  size="sm"
                  className="size-4 rounded-xs p-0.5"
                />
                <span className="sr-only">From {f.origin.tool}</span>
              </span>
            )}
          </span>
          {/* Waiting for review: who sent it, how long ago, and who decides, on every width. */}
          {f.status === 'Waiting' && (
            <span className="mt-0.5 block min-w-0 truncate text-xs text-muted-foreground @max-xl/main:whitespace-normal">
              {waitingLine(f, domains[f.domain]?.owners ?? [], me.name, today())}
            </span>
          )}
          {/* On a phone the columns fold into a second line: the time frame in words, then the scope. */}
          <span className="mt-0.5 hidden min-w-0 items-center gap-2 text-xs text-muted-foreground @max-xl/main:flex">
            <span className="shrink-0">{timeShort(time)}</span>
            <span className="min-w-0 truncate">
              <Highlight text={where} query={text} />
            </span>
          </span>
        </td>
        {tail(f, scope, time)}
      </tr>
    )
  }

  /** Where an item applies, as the same tag chips as everywhere: two, then how many more. */
  const scopeChips = (f: Fact, scope: string[]) => (
    <>
      {scope.slice(0, 2).map((w) => {
        const label = <Highlight text={w} query={text} />
        const pick = chipOfName(f, w, lexicon)
        if (!pick) return <WhereChip key={w} w={w} label={label} />
        return (
          <FilterChip
            key={w}
            w={w}
            label={label}
            on={isOn(pick.key, pick.value)}
            said={`${keyWords(pick.key)} ${pick.value === ANY ? 'has any value' : `is ${w}`}`}
            className={metricNames.has(w) ? 'min-w-0' : 'shrink-0'}
            onPress={(e) => pressChip(e.nativeEvent, pick.key, pick.value)}
          />
        )
      })}
      {scope.length > 2 && (
        <span className="shrink-0 text-xs tabular-nums">+{scope.length - 2}</span>
      )}
    </>
  )

  /**
   * A row's cells after its title, the same on All and on Drivers: where it applies (on Drivers,
   * beside the title instead), its status, when, how fresh its check is, and its menu.
   */
  const tail = (f: Fact, scope: string[], time: ReturnType<typeof parseWhen>) => {
    const pair = conflictOf.get(f.id)
    return (
      <>
        {!showDrivers && (
          <td className="hidden w-px min-w-50.5 px-1.5 align-middle text-sm text-muted-foreground @min-[60rem]/main:table-cell">
            {/* The column is as wide as the chips it holds, up to 20rem; past that the metric chip is cut first. */}
            <span className="flex max-w-80 min-w-0 items-center gap-1 overflow-hidden">
              {scopeChips(f, scope)}
            </span>
          </td>
        )}
        <td className="hidden w-18 min-w-18 px-1.5 align-middle @xl/main:table-cell">
          <StatusIcon status={f.status} />
        </td>
        <td className="hidden w-39 min-w-39 px-1.5 align-middle @xl/main:table-cell">
          <TimeGlyph time={time} />
        </td>
        <td className="w-19 min-w-19 px-1.5 text-center align-middle @max-xl/main:w-10 @max-xl/main:min-w-10 @max-xl/main:pr-4 @max-xl/main:pl-0">
          <FreshDot fact={f} />
        </td>
        <td
          className="w-10 pr-2 align-middle md:pr-4 @max-xl/main:hidden"
          onClick={(e) => e.stopPropagation()}
        >
          <RowMenu
            title={f.title}
            page={href(`/context/${f.id}`)}
            link={`${APP_URL}/context/${f.id}`}
            extra={[
              ...(pair
                ? [
                    {
                      label: pair.canSettle ? 'Compare and decide' : 'Compare the two',
                      icon: <ArrowLeftRightIcon />,
                      onSelect: () => openDock('conflict', pair.key),
                    },
                  ]
                : []),
              // The keyboard's way to filter by a name in the row, as a press on its chip does.
              ...scope.flatMap((w) => {
                const pick = chipOfName(f, w, lexicon)
                if (!pick) return []
                return [
                  {
                    label: isOn(pick.key, pick.value) ? `Stop filtering by ${w}` : `Filter by ${w}`,
                    icon: <ListFilterIcon />,
                    onSelect: () => pressChip(null, pick.key, pick.value),
                  },
                ]
              }),
            ]}
          />
        </td>
      </>
    )
  }

  /**
   * A driver on Drivers: which way, the metric that moves and why, how its owner knows, then the
   * cells every row has. One whose own metric has drivers opens them a step deeper; a driver again
   * under another is indented by its depth and opens as itself.
   */
  const driverRow = (
    l: Extract<DriverLine, { driver: unknown }>,
    measure: React.ComponentProps<'tr'>,
  ) => {
    const f = l.driver
    const isSel = !l.again && sel.isSelected(f.id)
    const scope = chosenFirst(f, chips, nameOf)
    const time = parseWhen(f.when)
    const how = howWords[f.moves.how]
    return (
      <tr
        {...measure}
        aria-selected={isSel}
        data-state={isSel ? 'selected' : undefined}
        data-peeked={peeked === f.id || undefined}
        data-leaving={leaving.has(f.id) || undefined}
        data-vt-move
        className="group/row h-row cursor-pointer border-b text-sm row-fade hover:bg-muted/50 has-[[data-row-open]:focus-visible]:ring-3 has-[[data-row-open]:focus-visible]:ring-ring/50 has-[[data-row-open]:focus-visible]:ring-inset data-peeked:bg-muted data-peeked:shadow-peeked data-[state=selected]:bg-muted @max-xl/main:h-auto"
        onMouseDown={l.again ? undefined : sel.onMouseDown}
        {...ahead(f.id)}
        onClick={(e) => (!l.again && sel.rowClick(f.id, e)) || openFromRow('context', f.id)}
      >
        <td
          className={cn(
            'hidden w-9.5 pr-0 pl-4 align-middle md:w-11.5 md:pl-6 @xl/main:table-cell',
            boxes && 'table-cell',
          )}
          onClick={(e) => e.stopPropagation()}
        >
          {!l.again && (
            <Checkbox
              aria-label={`Select ${f.title}`}
              {...sel.checkbox(f.id)}
              className={cn(
                'transition-opacity group-hover/row:opacity-100',
                !sel.count && !isSel && 'opacity-0 focus-visible:opacity-100',
              )}
            />
          )}
        </td>
        {/* Which way leads the row; on a phone the status takes its place, as on All. */}
        <td
          className={cn(
            'w-8 px-1.5 align-middle @max-xl/main:w-9 @max-xl/main:pt-2.5 @max-xl/main:pr-0 @max-xl/main:pl-4 @max-xl/main:align-top',
            boxes && '@max-xl/main:pl-2',
          )}
        >
          <DriverWayGlyph way={f.moves.way} className="text-muted-foreground @max-xl/main:hidden" />
          <StatusIcon status={f.status} className="@xl/main:hidden" />
        </td>
        <td
          className={cn(
            'max-w-0 px-1.5 align-middle @max-xl/main:px-3 @max-xl/main:py-2',
            f.status === 'Waiting' && 'py-2',
          )}
        >
          {/* Each step deeper is indented a little, as the tree on a metric's page is. */}
          <span
            className="flex min-w-0 items-center gap-1.5 @max-xl/main:items-start"
            style={l.depth > 1 ? { paddingLeft: `${(l.depth - 1) * 1.25}rem` } : undefined}
          >
            {/* Every name starts at the same place, with a way to open it or not. */}
            <span className="flex h-5 shrink-0 items-center">
              {l.opens ? (
                <button
                  type="button"
                  aria-expanded={l.open}
                  aria-label={`${l.open ? 'Hide' : 'Show'} what moves ${f.moves.from}`}
                  className="flex shrink-0 rounded-sm text-muted-foreground outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50"
                  onClick={(e) => {
                    e.stopPropagation()
                    turn(l.key)
                  }}
                >
                  {l.open ? (
                    <ChevronDownIcon className="size-3.5" aria-hidden />
                  ) : (
                    <ChevronRightIcon className="size-3.5" aria-hidden />
                  )}
                </button>
              ) : (
                <span aria-hidden className="size-3.5" />
              )}
            </span>
            <span className="flex min-w-0 flex-1 flex-col">
              <button
                type="button"
                data-row-open={l.again ? undefined : f.id}
                className={cn(
                  'flex min-w-0 text-left outline-none hover:underline',
                  f.status === 'Archived' && 'text-muted-foreground',
                )}
                onClick={(e) => {
                  e.stopPropagation()
                  if (l.again || !sel.titleClick(f.id, e)) openFromRow('context', f.id)
                }}
              >
                {/* The metric that moves, then why its owner believes it: one line, two on a phone.
                    A screen reader hears its title first, the sentence that names both metrics. */}
                <span className="min-w-0 truncate @max-xl/main:line-clamp-2 @max-xl/main:whitespace-normal">
                  <span className="sr-only">{f.title}. </span>
                  <span className="font-medium">
                    <Highlight text={f.moves.from} query={text} />
                  </span>{' '}
                  <span className="text-muted-foreground">
                    <Highlight text={plainText(f.summary)} query={text} />
                  </span>
                </span>
              </button>
              {f.status === 'Waiting' && (
                <span className="mt-0.5 block min-w-0 truncate text-xs text-muted-foreground @max-xl/main:whitespace-normal">
                  {waitingLine(f, domains[f.domain]?.owners ?? [], me.name, today())}
                </span>
              )}
              {/* On a phone the columns fold into a second line: which way, how its owner knows,
                  when, and where. */}
              <span className="mt-0.5 hidden min-w-0 items-center gap-2 text-xs text-muted-foreground @max-xl/main:flex">
                <DriverWayGlyph way={f.moves.way} className="size-3.5" />
                <span className="shrink-0">{how}</span>
                <span className="shrink-0">{timeShort(time)}</span>
                <span className="min-w-0 truncate">{scope.join(', ')}</span>
              </span>
            </span>
            {/* Where it holds, then how its owner knows, at the row's end: none is every market. */}
            <span className="flex shrink-0 items-center gap-1 @max-xl/main:hidden">
              {scopeChips(f, scope)}
            </span>
            <span className="w-36 shrink-0 text-xs text-muted-foreground @max-xl/main:hidden">
              {how}
            </span>
          </span>
        </td>
        {tail(f, scope, time)}
      </tr>
    )
  }

  const sortTh = (key: 'title' | 'checked', className: string, tip?: string) => (
    <SortTh
      keys={HEADS}
      sorting={sorting}
      by={key}
      onSort={(k, press) => move(press, () => setSort(clicked(SORTS, sorting, k)))}
      className={className}
      tip={tip}
    />
  )

  return (
    <div className="flex h-full min-h-0 flex-col">
      <ContextHeader view="list" />
      {/* One scroller; what it holds (the bar, the table, the totals) sits in the 80rem frame, centred. */}
      <div className="@container/main flex min-h-0 flex-1 flex-col overflow-y-auto *:mx-auto *:w-full *:max-w-wide @min-[80rem]/main:*:border-x">
        {phase === 'failed' ? (
          <LoadError
            what="the context"
            className="border-b"
            onRetry={() =>
              void (onlyConflicts
                ? Promise.all([load.refetch(), conflicts.refetch()])
                : load.refetch())
            }
          />
        ) : ready && facts.length === 0 ? (
          <div className="p-4 md:p-6">
            <Empty className="border border-dashed">
              <EmptyHeader>
                <EmptyMedia variant="icon">
                  <NotebookTextIcon />
                </EmptyMedia>
                <EmptyTitle>No context yet</EmptyTitle>
                <EmptyDescription>
                  A context item is one thing your team wrote down about a number, such as “Returns
                  are counted on the refund day”. Until there is some, agents hear “Nothing is
                  written down for this.” That is the honest answer, not an error.
                </EmptyDescription>
              </EmptyHeader>
              <EmptyContent>
                <Button variant="outline" onClick={() => navigate('/context/new')}>
                  Write the first context item
                </Button>
              </EmptyContent>
            </Empty>
          </div>
        ) : (
          <>
            {refreshFailed && (
              <RefreshError
                what="the context"
                onRetry={() =>
                  void (onlyConflicts
                    ? Promise.all([load.refetch(), conflicts.refetch()])
                    : load.refetch())
                }
              />
            )}
            <ListBar>
              <Button
                ref={filterButton}
                {...bar.button}
                variant="ghost"
                className={cn(barButton, filters > 0 && 'bg-muted text-foreground')}
              >
                <ListFilterIcon />
                Filter
                {filters > 0 && <span className="tabular-nums">{filters}</span>}
              </Button>
              {bar.picker}
              {bar.said}
              {/* Drivers are grouped by the metric each moves, always. */}
              {!showDrivers && (
                <DropdownMenu>
                  <DropdownMenuTrigger
                    render={
                      <Button
                        variant="ghost"
                        className={cn(
                          barButton,
                          barGroup,
                          group !== 'none' && 'bg-muted text-foreground',
                        )}
                      />
                    }
                  >
                    <ListTreeIcon />
                    {group === 'none' ? 'Group' : GROUPS[group]}
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="start" className="w-44">
                    <DropdownMenuGroup>
                      <DropdownMenuLabel>Group by</DropdownMenuLabel>
                      <DropdownMenuRadioGroup
                        value={group}
                        onValueChange={(v, e) => move(e.event, () => setGroup(v as Group))}
                      >
                        {(Object.keys(GROUPS) as Group[]).map((g) => (
                          <DropdownMenuRadioItem key={g} value={g}>
                            {GROUPS[g]}
                          </DropdownMenuRadioItem>
                        ))}
                      </DropdownMenuRadioGroup>
                    </DropdownMenuGroup>
                  </DropdownMenuContent>
                </DropdownMenu>
              )}
              <span
                aria-hidden
                className="mx-1 h-4 w-px bg-border @max-xl/main:mx-0 @max-xl/main:h-0 @max-xl/main:w-full"
              />
              <TextSwitch
                label="Show"
                value={onlyConflicts ? 'conflicts' : showDrivers ? DRIVERS : 'all'}
                onChange={(v, press) =>
                  move(press, () =>
                    changeQuery({
                      show: v === 'all' ? undefined : v,
                      // Drivers are all one kind, grouped by the metric each moves.
                      ...(v === DRIVERS ? { kind: undefined } : {}),
                    }),
                  )
                }
                options={[
                  { value: 'all', label: 'All' },
                  { value: 'conflicts', label: 'Conflicts', count: conflicts.data?.length },
                  { value: DRIVERS, label: 'Drivers', count: driverCount },
                ]}
              />
              {!showDrivers && (
                <SortMenu
                  keys={SORTS}
                  sorting={sorting}
                  onSort={(next, press) => move(press, () => setSort(next))}
                  shown={(Object.keys(SORTS) as Sort[]).filter((k) => k !== 'best' || text.trim())}
                  narrow="@max-3xl/main:sr-only"
                  className="w-60"
                />
              )}
              {/* A phone's rows have no checkboxes until Select. */}
              <Button
                variant="ghost"
                className={cn(barButton, '@xl/main:hidden', boxes && 'text-foreground')}
                onClick={() => (boxes ? sel.clear() : sel.setPicking(true))}
              >
                <ListChecksIcon />
                {boxes ? 'Done selecting' : 'Select'}
              </Button>
              <BarSpacer>
                <SearchField
                  value={text}
                  onChange={setText}
                  placeholder={showDrivers ? 'Search drivers' : 'Search context'}
                />
              </BarSpacer>
              <Count>
                {!ready ? (
                  phase === 'skeleton' && (
                    <span role="status" aria-busy="true" aria-label="Loading" className="sr-only" />
                  )
                ) : listed.length === allInView.length ? (
                  noun(allInView.length)
                ) : (
                  <>
                    <span className="font-semibold text-foreground">{count(listed.length)}</span> of{' '}
                    {noun(allInView.length)}
                  </>
                )}
              </Count>
            </ListBar>
            {filters > 0 && (
              <div
                ref={chipBox}
                className="flex shrink-0 flex-wrap items-center gap-1.5 border-b px-4 py-1.5 md:px-6"
              >
                {bar.chips}
                {filters > 1 && (
                  <ClearButton
                    variant="ghost"
                    className="text-muted-foreground"
                    tip="Clear the filters and the search"
                    onClick={bar.clearAll}
                  >
                    Clear all
                  </ClearButton>
                )}
              </div>
            )}
            <div className="min-w-0 shrink-0">
              <table ref={table} className="w-full border-collapse">
                <thead className="sticky top-0 z-raised">
                  <tr>
                    <th
                      className={cn(
                        thClass,
                        'hidden w-9.5 min-w-9.5 pr-0 pl-4 md:w-11.5 md:min-w-11.5 md:pl-6 @xl/main:table-cell',
                        boxes && 'table-cell',
                      )}
                    >
                      <Checkbox
                        aria-label="Select all context shown"
                        checked={sel.allShown}
                        indeterminate={sel.count > 0 && !sel.allShown}
                        onCheckedChange={sel.toggleAll}
                      />
                    </th>
                    <Th className="w-8 min-w-8 px-1.5 @max-xl/main:w-9 @max-xl/main:min-w-9 @max-xl/main:pr-0 @max-xl/main:pl-4">
                      <span className="sr-only">Kind</span>
                    </Th>
                    {showDrivers ? (
                      <Th className="w-full px-1.5 @max-xl/main:px-3">Driver</Th>
                    ) : (
                      sortTh('title', 'w-full px-1.5 @max-xl/main:px-3')
                    )}
                    {!showDrivers && (
                      <Th
                        data-steady
                        className="hidden w-px min-w-50.5 px-1.5 @min-[60rem]/main:table-cell"
                      >
                        Applies to
                      </Th>
                    )}
                    <Th className="hidden w-18 min-w-18 px-1.5 @xl/main:table-cell">Status</Th>
                    <Th data-steady className="hidden w-39 min-w-39 px-1.5 @xl/main:table-cell">
                      When
                    </Th>
                    {showDrivers ? (
                      <Th className="w-19 min-w-19 px-1.5 text-center @max-xl/main:hidden">
                        Checked
                      </Th>
                    ) : (
                      sortTh(
                        'checked',
                        'w-19 min-w-19 px-1.5 text-center @max-xl/main:hidden',
                        'Checked: recently, over 30 days ago, or needing a recheck',
                      )
                    )}
                    <Th className="hidden w-10 @max-xl/main:table-cell @max-xl/main:pr-4">
                      <span className="sr-only">Checked</span>
                    </Th>
                    <Th className="w-10 pr-2 md:pr-4 @max-xl/main:hidden">
                      <span className="sr-only">Actions</span>
                    </Th>
                  </tr>
                </thead>
                <WindowRows
                  handle={drawn}
                  entries={rowsShown ? (showDrivers ? treeLines : lines) : NO_LINES}
                  keyOf={keyOfLine}
                  estimate={heightOfLine}
                  colSpan={COLS}
                  keep={[peeked, ...compared]}
                  onKeyDown={sel.onKeyDown}
                  before={
                    <>
                      {!ready ? null : noConflicts ? (
                        <tr>
                          <td colSpan={COLS} className="px-6 py-10 text-center text-sm">
                            <p className="font-medium">No conflicts</p>
                            <p className="mt-1 text-muted-foreground">
                              Nothing disagrees. A conflict shows here when an owner marks two items
                              as disagreeing.
                            </p>
                            <Button
                              variant="outline"
                              className="mt-3"
                              onClick={() => void setOnlyConflicts(false)}
                            >
                              Show all context
                            </Button>
                          </td>
                        </tr>
                      ) : showDrivers && !allInView.length ? (
                        <tr>
                          <td colSpan={COLS} className="px-6 py-10 text-center text-sm">
                            <p className="font-medium">No drivers yet</p>
                            <p className="mt-1 text-muted-foreground">
                              A driver says what moves a metric, and which way, as its owner says
                              with a source. Each one shows here under the metric it moves.
                            </p>
                            <Button
                              variant="outline"
                              className="mt-3"
                              onClick={() => void changeQuery({ show: undefined })}
                            >
                              Show all context
                            </Button>
                          </td>
                        </tr>
                      ) : (
                        listed.length === 0 && (
                          <tr>
                            <td colSpan={COLS} className="px-6 py-10 text-center text-sm">
                              <p className="font-medium">
                                {showDrivers ? 'No driver matches' : 'No context matches'}
                              </p>
                              <p className="mt-1 text-muted-foreground">
                                {[text.trim() && `Searching for “${text.trim()}”`, ...on]
                                  .filter(Boolean)
                                  .join(', ')}
                                .{without.length > 0 && ' Take one off to see some.'}
                              </p>
                              {/* What each filter keeps out: taking it off shows this many. */}
                              {without.length > 0 && (
                                <ul
                                  aria-label="Filters to take off"
                                  className="mx-auto mt-3 flex w-full max-w-80 flex-col gap-1.5"
                                >
                                  {without.map((w) => (
                                    <li key={w.key}>
                                      <Button
                                        variant="outline"
                                        className="w-full justify-between font-normal"
                                        onClick={w.off}
                                      >
                                        <span className="truncate">{w.said}</span>
                                        <span className="shrink-0 text-muted-foreground tabular-nums">
                                          {noun(w.n)}
                                        </span>
                                      </Button>
                                    </li>
                                  ))}
                                </ul>
                              )}
                              <ClearButton variant="outline" className="mt-3" onClick={clearAll}>
                                Clear search and filters
                              </ClearButton>
                            </td>
                          </tr>
                        )
                      )}
                      {phase === 'skeleton' && <TableBodySkeleton colSpan={COLS} />}
                    </>
                  }
                  render={(l, measure) =>
                    'key' in l ? (
                      'group' in l ? (
                        <GroupRow
                          {...measure}
                          label={l.group}
                          detail={groupWords(l)}
                          open={l.open}
                          colSpan={COLS}
                          onToggle={() => turn(l.key)}
                        />
                      ) : (
                        driverRow(l, measure)
                      )
                    ) : 'group' in l ? (
                      <GroupRow
                        {...measure}
                        label={l.group}
                        detail={String(l.rows)}
                        open={l.open}
                        colSpan={COLS}
                        onToggle={() => setFoldedIn({ group, keys: toggle(folded, l.group) })}
                      />
                    ) : (
                      row(factOfLine(l), measure)
                    )
                  }
                  after={
                    rowsShown &&
                    !showDrivers && (
                      <AddRow
                        label="Write context"
                        colSpan={COLS}
                        onClick={() => navigate('/context/new')}
                      />
                    )
                  }
                />
                {/* While rows are picked the bar's band holds the foot, so the totals stop sticking over the last rows. */}
                <tfoot
                  className={cn(
                    'z-raised bg-background',
                    !sel.count && 'sticky bottom-0',
                    // Drivers with none to show says so in the list, with no totals of nothing.
                    (!rowsShown || (showDrivers && !listed.length)) && 'hidden',
                  )}
                >
                  <tr className="text-xs whitespace-nowrap text-muted-foreground tabular-nums shadow-hairline-top">
                    <td className={cn('hidden @xl/main:table-cell', boxes && 'table-cell')} />
                    <td />
                    {/* One cell under the rest of the columns: a sentence in a column of its own
                        would set that column's width, and take it from the titles above. The
                        sentences go onto a second line before one of them is cut. */}
                    <td
                      colSpan={COLS - 2}
                      className="h-bar px-1.5 py-2 md:pr-4 @max-xl/main:px-3 @max-xl/main:pr-4"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-0.5">
                        {showDrivers ? (
                          <span>
                            {count(driverGroupsShown.length)}{' '}
                            {driverGroupsShown.length === 1 ? 'metric has' : 'metrics have'}{' '}
                            drivers, {totals(listed)}
                          </span>
                        ) : (
                          <span>{totals(filtered)}</span>
                        )}
                        <span className="flex gap-x-4">
                          {archived > 0 && !askedArchived && (
                            <span className="flex items-center gap-1.5 @max-5xl/main:hidden">
                              <EyeIcon className="size-3.5" aria-hidden />
                              <span>
                                {count(archived)} archived {showArchived ? 'shown' : 'hidden'}
                              </span>
                              <button
                                type="button"
                                className="font-medium text-foreground underline underline-offset-4"
                                onClick={(e) =>
                                  move(e, () =>
                                    changeQuery({ archived: showArchived ? undefined : 'shown' }),
                                  )
                                }
                              >
                                {showArchived ? 'Hide' : 'Show'}
                              </button>
                            </span>
                          )}
                          {/* No agent gets a driver yet (FR-150): none applies to an answer. */}
                          {!showDrivers && (
                            <span className="@max-xl/main:hidden">
                              {count(
                                filtered.filter(
                                  (f) => servedToAgents(f) && inForce(parseWhen(f.when)),
                                ).length,
                              )}{' '}
                              apply today
                            </span>
                          )}
                          <span>
                            {count(listed.filter((f) => trustOf(f) === 'due').length)} needing a
                            recheck
                          </span>
                        </span>
                      </div>
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>
          </>
        )}
      </div>
      {/* Picked rows get their bar in a band of its own under the list, never over a row. */}
      <ContextBulk
        sel={sel}
        facts={facts}
        matching={listed.map((f) => f.id)}
        recheck={showDrivers}
      />
    </div>
  )
}
