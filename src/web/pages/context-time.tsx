import * as React from 'react'
import './context-time.css'
import {
  CalendarIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  CircleAlertIcon,
  CircleCheckIcon,
  CircleDashedIcon,
  CircleMinusIcon,
  ClockIcon,
  InfinityIcon,
  LayersIcon,
  ListFilterIcon,
  ListTreeIcon,
  MessageCircleQuestionMarkIcon,
  PlusIcon,
  ShapesIcon,
  SigmaIcon,
  SplitIcon,
  UserIcon,
} from '@/components/icons'
import { cn } from '@/lib/utils'
import { useClearFilters } from '@/lib/clear-filters'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuShortcut,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from '@/components/ui/empty'
import { Kbd } from '@/components/ui/kbd'
import { Skeleton } from '@/components/ui/skeleton'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { ClearButton } from '@/components/footnote/clear-button'
import {
  BarSpacer,
  barButton,
  barGroup,
  Count,
  FilterChip,
  FilterRow,
  FilterValue,
  Highlight,
  ListBar,
  SearchField,
} from '@/components/footnote/list'
import { TextSwitch } from '@/components/footnote/switches'
import { kindIcons } from '@/components/footnote/kind-icons'
import { DomainDot } from '@/components/footnote/tag-chip'
import { PersonAvatar } from '@/components/footnote/bits'
import { useQuery } from '@tanstack/react-query'
import { askedMarksQuery, useVocabulary, useWrite } from '@/api/queries'
import { DockFrame, DockMissing } from '@/components/dock'
import {
  PeekAttention,
  PeekBand,
  PeekBands,
  PeekFact,
  PeekFacts,
  PeekMeaning,
  PeekTitle,
} from '@/components/footnote/peek'
import { contextKinds, inContext, kindLabel, type Fact, type Kind } from '@/model/items'
import { ownersOf } from '@/model/people'
import { useDomainList, useDomains, useFacts } from '@/lib/workspace'
import type { Domain } from '@/model/people'
import { closeDock, DOCK_TITLE, openDock, openFromButton, openFromRow, useDock } from '@/lib/dock'
import { dayMonthYear, monthYear } from '@/lib/dates'
import { navigate } from '@/lib/router'
import { toast } from '@/lib/toast'
import { useUndo } from '@/lib/undo'
import { useListKeys, usePublishOrder, words, wordsIn } from '@/lib/list'
import { plainText } from '@/lib/mentions'
import { pageKey } from '@/lib/keys'
import { today, todayMs } from '@/lib/today'
import {
  askedPasses,
  axisOf,
  bandOf,
  bandPeak,
  DAY,
  barKey,
  barOf,
  countsOf,
  dimKey,
  edgesOf,
  fitPpd,
  groupKey,
  groupsOf,
  isDim,
  isMarks,
  MARK_D,
  MARK_WORDS,
  moreKey,
  NONE,
  offScreen,
  overviewOf,
  passes,
  placedId,
  rowAt,
  spanOf,
  STATE_LABEL,
  timeAskedOf,
  timeAt,
  timeItemsOf,
  timeLayout,
  TIME_STATES,
  valuesOf,
  xOf,
  ZOOM_ORDER,
  ZOOMS,
  type Bar,
  type FieldKey,
  type MarkSet,
  type Placed,
  type Span,
  type TimeAsked,
  type Filters,
  type GroupBy,
  type TimeGroup,
  type TimeItem,
  type TimeLayout,
  type TimeState,
  type Zoom,
} from '@/lib/time-layout'

// Context by time: the same items as the list, along a time line. Groups run down the side
// (Domain first, then Owner, Kind, Metric or a dimension of the definitions), time runs left to
// right, and each item is a bar that ends where its dates end, filled by its state. An item with no
// dates sits on its group's Always line, which stands still while time scrolls past, and a day
// agents asked about something nothing is written for has a dashed mark. Built to hold thousands of
// items: groups fold to one line each, with a band of where their items start and end, and only
// the rows and the stretch of time near the screen are drawn, about three quarters of a screen past
// each edge, drawn again only once the view scrolls past that. An overview strip over the whole
// span shows where the screen is, and arrows at a row's edge say it goes on. The filters are the
// list's, as sentences under the bar, with the fields every install has and then the dimensions of
// the definitions: values of one field are OR, fields together are AND. A bar opens the item in the
// side panel, which steps through the items with J and K.

/** Above this many items, groups start folded to one line each. */
const FOLD_ABOVE = 400
/** The axis's height, and the names' column's width (and none on a narrow pane). */
const AXIS_H = 44
const GUT = 248
const NARROW_BELOW = 640
/** How long the pointer rests on a bar before its card shows, in ms. */
const HOVER_WAIT = 280
/** How much past the screen is drawn, as a share of the screen, on every side. */
const MARGIN = 0.75
/** The longest a name may make its bar's lane, in px: a longer one is cut with an ellipsis. */
const NAME_MAX = 320
/** The icon, the gap and the padding beside a bar's words, in px. */
const NAME_EXTRA = 34

/** A zoom of the switch: the four steps of the axis, or the whole span on one screen. */
type ZoomChoice = Zoom | 'fit'
const ZOOM_LABEL: Record<ZoomChoice, string> = {
  weeks: 'Weeks',
  months: 'Months',
  quarters: 'Quarters',
  years: 'Years',
  fit: 'Fit',
}
/** Cmd and the wheel zoom between these, in px a day: from the whole span to Weeks. */
const WHEEL_SPEED = 0.0025
/** How long the wheel rests before the lanes are packed again for the zoom it left, in ms. */
const WHEEL_REST = 180
/** The overview strip's height. */
const OVERVIEW_H = 32

const STATE_ICON: Record<TimeState, typeof CircleCheckIcon> = {
  checked: CircleCheckIcon,
  due: CircleAlertIcon,
  ended: CircleMinusIcon,
  waiting: ClockIcon,
}

/** The fields every install has, in the menus' order; the dimensions follow them. */
const FIELDS: { key: Exclude<FieldKey, `dim:${string}`>; label: string; group: boolean }[] = [
  { key: 'state', label: 'State', group: false },
  { key: 'domain', label: 'Domain', group: true },
  { key: 'owner', label: 'Owner', group: true },
  { key: 'kind', label: 'Kind', group: true },
  { key: 'metric', label: 'Metric', group: true },
]
const KINDS = contextKinds

const count = (n: number) => n.toLocaleString('en-GB')
const utc = { utc: true }
/** How often agents asked, as FR-614 lets the reader see it: "9 times", "Fewer than 5 times". */
export const timesWords = (mark: { times: number | null; atLeast: boolean }, minimum: number) =>
  mark.times === null
    ? `Fewer than ${minimum} times`
    : `${mark.atLeast ? 'At least ' : ''}${count(mark.times)} ${mark.times === 1 ? 'time' : 'times'}`
const itemsWord = (n: number) => `${count(n)} context ${n === 1 ? 'item' : 'items'}`

const labelSizes = new Map<string, number>()
let labelPen: CanvasRenderingContext2D | null | undefined
/** How wide a title is drawn, measured once in the bars' own type. */
function labelWidth(title: string) {
  let w = labelSizes.get(title)
  if (w !== undefined) return w
  if (labelPen === undefined) {
    labelPen = document.createElement('canvas').getContext('2d')
    if (labelPen) labelPen.font = `400 14px ${getComputedStyle(document.body).fontFamily}`
  }
  w = Math.min(
    NAME_MAX,
    (labelPen ? labelPen.measureText(title).width : title.length * 7) + NAME_EXTRA,
  )
  labelSizes.set(title, w)
  return w
}

/** A value of a field as people read it: a domain's name, a kind's, "No metric", "Every value". */
function valueLabel(domains: Record<string, Domain>, field: FieldKey, v: string) {
  return field === 'state'
    ? STATE_LABEL[v as TimeState]
    : field === 'domain'
      ? (domains[v]?.name ?? v)
      : field === 'kind'
        ? kindLabel[v as Kind]
        : v !== NONE
          ? v
          : field === 'metric'
            ? 'No metric'
            : field === 'owner'
              ? 'No owner'
              : 'Every value'
}

/** Where a box that holds a name is, with its start for the name (--time-x, in context-time.css). */
const boxAt = (left: number, width: number) =>
  ({ left, width, '--time-x': `${left}px` }) as React.CSSProperties

/** The part of the content that is drawn: rows down to `yb`, time from `xa` to `xb`. */
type Win = { ya: number; yb: number; xa: number; xb: number; width: number; height: number }
const NO_WIN: Win = { ya: 0, yb: 0, xa: 0, xb: 0, width: 0, height: 0 }

function winAround(el: HTMLElement, gut: number): Win {
  const { scrollTop: st, scrollLeft: sl, clientWidth: vw, clientHeight: vh } = el
  return {
    ya: Math.max(0, st - vh * MARGIN),
    yb: st + vh * (1 + MARGIN),
    xa: Math.max(0, sl - (vw - gut) * MARGIN),
    xb: sl + (vw - gut) * (1 + MARGIN),
    width: vw,
    height: vh,
  }
}

/** Whether what is on screen is still inside what is drawn. */
const inside = (el: HTMLElement, w: Win, gut: number) =>
  el.clientWidth === w.width &&
  el.clientHeight === w.height &&
  el.scrollTop >= w.ya &&
  el.scrollTop + el.clientHeight <= w.yb &&
  el.scrollLeft >= w.xa &&
  el.scrollLeft + el.clientWidth - gut <= w.xb

/** How long the zoom moves, from the motion token: none when less motion is asked for. */
const zoomTime = () =>
  parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--dur-3')) || 0

/** The fold of the groups: all start folded or open, and these are the other way round. */
type Fold = { by: GroupBy; all: boolean; except: ReadonlySet<string> }
/** Groups start folded when they hold many items; one group of everything never does. */
const startsFolded = (by: GroupBy, n: number) => by !== 'none' && n > FOLD_ABOVE

export function ContextTime({ facts, ready }: { facts: readonly Fact[]; ready: boolean }) {
  const domains = useDomains()
  const domainList = useDomainList()
  const { metrics, dimensions } = useVocabulary()
  const metricNames = React.useMemo(() => new Set(metrics.map((m) => m.name)), [metrics])
  const dock = useDock()
  const peeked = dock?.kind === 'context' ? dock.id : undefined

  const everyItem = React.useMemo(
    () =>
      timeItemsOf(facts, {
        today: today(),
        metrics: metricNames,
        ownersOf: (f) => ownersOf(f, domains),
        words: (f) =>
          wordsIn(
            `${f.title} ${plainText(f.summary)} ${f.where.join(' ')} ${domains[f.domain]?.name ?? ''} ${ownersOf(f, domains).join(' ')}`,
          ),
      }),
    [facts, metricNames, domains],
  )
  const items = everyItem
  // What agents asked that nothing is written for: the marks come when their read does, and the
  // view never waits for them.
  const askedRead = useQuery(askedMarksQuery()).data
  const everyAsked = React.useMemo(
    () =>
      timeAskedOf(askedRead?.marks ?? [], {
        ownersOf: (d) => domains[d]?.owners ?? [],
        words: (m) =>
          wordsIn(
            `${m.title} ${m.metrics.join(' ')} ${m.values.map((v) => v.name).join(' ')} ${m.areaIds.map((a) => domains[a]?.name ?? '').join(' ')}`,
          ),
      }),
    [askedRead, domains],
  )
  // The dimensions of the definitions, then any other an item or a mark names.
  const dims = React.useMemo(() => {
    const names = dimensions.map((d) => d.name)
    for (const one of [...items, ...everyAsked])
      for (const d of Object.keys(one.dims)) if (!names.includes(d)) names.push(d)
    return names
  }, [dimensions, items, everyAsked])

  const [text, setText] = React.useState('')
  const asked = React.useMemo(() => words(text), [text])
  const [filters, setFilters] = React.useState<Filters>({})
  const [groupBy, setGroupBy] = React.useState<GroupBy>('domain')
  const [fold, setFold] = React.useState<Fold>(() => ({
    by: 'domain',
    all: startsFolded('domain', items.length),
    except: new Set(),
  }))
  // The zoom chosen, or null between two after Cmd and the wheel.
  const [zoom, setZoom] = React.useState<ZoomChoice | null>('quarters')
  // The zoom drawn now (it moves to the zoom chosen), and the one the lanes were packed at.
  const [ppd, setPpd] = React.useState(ZOOMS.quarters)
  const [packedAt, setPackedAt] = React.useState(ZOOMS.quarters)
  const [filterOpen, setFilterOpen] = React.useState(false)

  const shown = React.useMemo(
    () => items.filter((i) => passes(i, filters, asked)),
    [items, filters, asked],
  )
  const shownAsked = React.useMemo(
    () => everyAsked.filter((a) => askedPasses(a, filters, asked)),
    [everyAsked, filters, asked],
  )
  const span = React.useMemo(() => spanOf(items, todayMs(), everyAsked), [items, everyAsked])
  // The Always panel lists a line's items under the same filters and search.
  React.useEffect(() => shareView({ filters, asked }), [filters, asked])
  const labelOf = React.useCallback(
    (field: FieldKey, v: string) => valueLabel(domains, field, v),
    [domains],
  )
  const groups = React.useMemo(() => {
    const order =
      groupBy === 'domain'
        ? domainList.map((d) => d.id)
        : groupBy === 'kind'
          ? Object.keys(kindLabel)
          : null
    return groupsOf(shown, groupBy, order ? (v) => order.indexOf(v) : undefined, shownAsked)
  }, [shown, groupBy, domainList, shownAsked])
  const folded = React.useMemo(
    () => new Set(groups.filter((g) => fold.all !== fold.except.has(g.key)).map((g) => g.key)),
    [groups, fold],
  )
  /* ---------- the scroller's size ---------- */

  const scroller = React.useRef<HTMLDivElement>(null)
  const [width, setWidth] = React.useState(0)
  const narrow = width > 0 && width < NARROW_BELOW
  const gut = narrow ? 0 : GUT
  // An Always line's chips take the screen's width past the names, less a little room, and on a
  // phone less the word Always, which the line says itself there.
  const alwaysRoom = Math.max(120, (width || 1000) - gut - 24 - (narrow ? 80 : 0))

  const layout = React.useMemo(
    () => timeLayout(groups, { span, ppd: packedAt, folded, labelWidth, alwaysRoom }),
    [groups, span, packedAt, folded, alwaysRoom],
  )

  // The order a side panel steps through: the items as they read, each once; an Always line's
  // before its group's lanes.
  const order = React.useMemo(() => {
    const seen = new Set<string>()
    for (const row of layout.rows)
      if (row.kind === 'always') for (const item of row.items) seen.add(item.id)
      else if (row.kind === 'lane') for (const b of row.bars) if (!isMarks(b)) seen.add(b.item.id)
    return [...seen]
  }, [layout])
  usePublishOrder('context', order)
  // J and K step the open side panel along the bars, and the panel keeps the focus when the step
  // was made from inside it; the cursor follows to the bar below.
  useListKeys({
    order,
    current: peeked,
    docked: !!peeked,
    onMove: (id, from) =>
      peeked && openFromRow('context', id, undefined, { focus: from.panel, replace: true }),
  })

  /* ---------- what of the scroller is drawn ---------- */

  const [win, setWin] = React.useState<Win>(NO_WIN)
  // The scroller for the overview strip and the edge arrows, which move it.
  const scrollerEl = React.useCallback(() => scroller.current, [])
  const redraw = React.useCallback(() => {
    const el = scroller.current
    if (el) setWin(winAround(el, gut))
  }, [gut])
  React.useLayoutEffect(() => {
    const el = scroller.current
    if (!el) return
    const watch = new ResizeObserver(() => {
      setWidth(el.clientWidth)
      setWin(winAround(el, el.clientWidth < NARROW_BELOW ? 0 : GUT))
    })
    watch.observe(el)
    return () => watch.disconnect()
  }, [])
  const onScroll = () => {
    const el = scroller.current
    if (!el) return
    el.style.setProperty('--time-sl', `${el.scrollLeft}px`)
    if (!inside(el, win, gut)) setWin(winAround(el, gut))
    hideCard()
  }

  // The view opens on today, a little left of the middle, so what is coming shows too.
  const goToday = React.useCallback(
    (smooth: boolean) => {
      const el = scroller.current
      if (!el) return
      const left = xOf(todayMs(), span, ppd) - (el.clientWidth - gut) * 0.62
      el.scrollTo({ left, behavior: smooth && zoomTime() > 0 ? 'smooth' : 'auto' })
    },
    [span, ppd, gut],
  )
  const opened = React.useRef(false)
  React.useLayoutEffect(() => {
    if (opened.current || !ready || !width) return
    opened.current = true
    goToday(false)
    redraw()
    // The rows read before the page's own read may be fewer: fold by what it holds.
    setFold((f) => ({ ...f, all: startsFolded(f.by, items.length), except: new Set() }))
  }, [ready, width, goToday, redraw, items.length])

  /* ---------- zoom: the time under the middle of the screen, or the pointer, stays put ---------- */

  // Fit: the whole span on the screen past the names, with a little room at its end.
  const fit = fitPpd(span, Math.max(200, (width || 1000) - gut - 40))
  const ppdOf = (z: ZoomChoice) => (z === 'fit' ? fit : ZOOMS[z])
  // What - and = step through, from the closest in to the furthest out; Fit only when it is further
  // out than Years, as it is for a span of a few years.
  const steps: ZoomChoice[] = fit < ZOOMS.years ? [...ZOOM_ORDER, 'fit'] : [...ZOOM_ORDER]
  const anchor = React.useRef<{ t: number; x: number } | null>(null)
  const moving = React.useRef(0)
  const resting = React.useRef(0)
  const zoomTo = (next: ZoomChoice) => {
    const el = scroller.current
    setZoom(next)
    window.clearTimeout(resting.current)
    const to = ppdOf(next)
    if (!el || to === ppd) return
    const x = (el.clientWidth - gut) / 2
    anchor.current = { t: timeAt(el.scrollLeft + x, span, ppd), x }
    cancelAnimationFrame(moving.current)
    const from = ppd
    const time = zoomTime()
    const started = performance.now()
    const step = (now: number) => {
      const k = time ? Math.min(1, (now - started) / time) : 1
      const eased = 1 - Math.pow(1 - k, 3)
      setPpd(Math.exp(Math.log(from) + (Math.log(to) - Math.log(from)) * eased))
      if (k < 1) moving.current = requestAnimationFrame(step)
      else setPackedAt(to)
    }
    moving.current = requestAnimationFrame(step)
  }
  // Cmd (or Ctrl, as a trackpad's pinch sends) and the wheel zoom about the pointer, between the
  // whole span and Weeks; the lanes are packed again once the wheel rests.
  const wheel = React.useRef({ ppd, span, gut, fit })
  React.useLayoutEffect(() => {
    wheel.current = { ppd, span, gut, fit }
  })
  const hasScroller = ready && items.length > 0
  React.useEffect(() => {
    const el = scroller.current
    if (!el) return
    const onWheel = (e: WheelEvent) => {
      if (!e.metaKey && !e.ctrlKey) return
      e.preventDefault()
      const { ppd: now, span: at, gut: left, fit: whole } = wheel.current
      const next = Math.min(
        ZOOMS.weeks,
        Math.max(Math.min(whole, ZOOMS.years), now * Math.exp(-e.deltaY * WHEEL_SPEED)),
      )
      if (next === now) return
      const x = Math.max(0, e.clientX - el.getBoundingClientRect().left - left)
      anchor.current = { t: timeAt(el.scrollLeft + x, at, now), x }
      cancelAnimationFrame(moving.current)
      setZoom(
        (Object.keys(ZOOM_LABEL) as ZoomChoice[]).find(
          (z) => Math.abs((z === 'fit' ? whole : ZOOMS[z]) - next) < 1e-6,
        ) ?? null,
      )
      setPpd(next)
      window.clearTimeout(resting.current)
      resting.current = window.setTimeout(() => setPackedAt(next), WHEEL_REST)
    }
    el.addEventListener('wheel', onWheel, { passive: false })
    return () => el.removeEventListener('wheel', onWheel)
  }, [hasScroller])
  React.useEffect(
    () => () => {
      cancelAnimationFrame(moving.current)
      window.clearTimeout(resting.current)
    },
    [],
  )
  React.useLayoutEffect(() => {
    const el = scroller.current
    const at = anchor.current
    if (!el || !at) return
    el.scrollLeft = xOf(at.t, span, ppd) - at.x
    setWin(winAround(el, gut))
    if (ppd === packedAt) anchor.current = null
  }, [ppd, packedAt, span, gut])

  /* ---------- folding ---------- */

  const isFolded = (key: string) => fold.all !== fold.except.has(key)
  const toggleGroup = (key: string, open?: boolean) =>
    setFold((f) => {
      const want = open ?? isFolded(key)
      const except = new Set(f.except)
      if (want === f.all) except.add(key)
      else except.delete(key)
      return { ...f, except }
    })
  const foldAll = (on: boolean) => setFold((f) => ({ ...f, all: on, except: new Set() }))
  const chooseGroup = (by: GroupBy) => {
    setGroupBy(by)
    setFold({ by, all: startsFolded(by, shown.length), except: new Set() })
    scroller.current?.scrollTo({ top: 0 })
  }
  // A filter or search that leaves a few hundred items or fewer opens every group, once for each
  // new narrowing, as a search should read; a group folded after that stays folded.
  const narrowing =
    asked.length || Object.values(filters).some((v) => v?.length)
      ? JSON.stringify([filters, asked])
      : ''
  const [openedFor, setOpenedFor] = React.useState('')
  if (narrowing !== openedFor) {
    setOpenedFor(narrowing)
    if (narrowing && shown.length <= FOLD_ABOVE && (fold.all || fold.except.size))
      setFold((f) => ({ ...f, all: false, except: new Set() }))
  }

  /* ---------- the cursor: the bar or group the keys are on ---------- */

  const [cursor, setCursor] = React.useState<string>()
  const focusAsked = React.useRef(false)
  const findKey = (key: string) =>
    scroller.current?.querySelector<HTMLElement>(`[data-key="${CSS.escape(key)}"]`) ?? null
  // Where a bar or a mark is at the zoom drawn now, which may be between two packings.
  const markX = (p: MarkSet) => xOf(p.marks[0]!.t, span, ppd) + ppd / 2
  const placedNow = (p: Placed): { x0: number; ext: number } => {
    if (ppd === packedAt) return p
    if (!isMarks(p)) return barOf(p.item, span, ppd, labelWidth)
    const x0 = markX(p) - MARK_D / 2
    return { x0, ext: x0 + p.ext - p.x0 }
  }
  /** Brings a bar or a group's line into view. */
  const reveal = (key: string) => {
    const el = scroller.current
    const at = layout.at.get(key)
    if (!el || !at) return
    const row = layout.rows[at.row]!
    const viewH = el.clientHeight - AXIS_H
    if (row.y < el.scrollTop) el.scrollTop = row.y - 8
    else if (row.y + row.h > el.scrollTop + viewH) el.scrollTop = row.y + row.h - viewH + 8
    if (row.kind === 'lane') {
      const bar = placedNow(row.bars[at.index]!)
      const viewW = el.clientWidth - gut
      if (
        bar.x0 + Math.min(bar.ext - bar.x0, 200) < el.scrollLeft + 8 ||
        bar.x0 > el.scrollLeft + viewW - 80
      )
        el.scrollLeft = bar.x0 - Math.min(120, viewW / 4)
    }
    setWin(winAround(el, gut))
  }
  const goTo = (key: string) => {
    focusAsked.current = true
    setCursor(key)
    reveal(key)
  }
  React.useLayoutEffect(() => {
    if (!focusAsked.current || !cursor) return
    const el = findKey(cursor)
    if (!el) return
    focusAsked.current = false
    el.focus({ preventScroll: true })
  })

  // A step in the side panel (J and K, Previous and Next) moves the cursor to that bar, and when
  // the panel closes with nothing in focus, focus goes back to it.
  const [stepped, setStepped] = React.useState<string>()
  const [stepTo, setStepTo] = React.useState<{ key: string; focus: boolean }>()
  if (peeked !== stepped) {
    setStepped(peeked)
    const here = cursor?.split('\n')
    if (!peeked) {
      if (cursor && stepped) setStepTo({ key: cursor, focus: true })
    } else if (!(here?.[1] === peeked && layout.at.has(cursor!))) {
      const group = groups.find((g) => layout.at.has(barKey(g.key, peeked)))
      if (group) {
        setCursor(barKey(group.key, peeked))
        setStepTo({ key: barKey(group.key, peeked), focus: false })
      }
    }
  }
  React.useLayoutEffect(() => {
    if (!stepTo) return
    reveal(stepTo.key)
    const lost = !document.activeElement || document.activeElement === document.body
    if (stepTo.focus && lost) findKey(stepTo.key)?.focus({ preventScroll: true })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stepTo])

  // What the keys move between in a row: its group's line, an Always line's chips (which stand
  // still, so they sit at the screen's left), or a lane's bars and marks.
  const targetsOf = (row: TimeLayout['rows'][number]) => {
    if (row.kind === 'group') return [{ key: groupKey(row.group.key), x: -Infinity }]
    if (row.kind === 'always') {
      const left = scroller.current?.scrollLeft ?? 0
      return [
        ...row.items.slice(0, row.fit).map((item, i) => ({
          key: barKey(row.group.key, item.id),
          x: left + i * 80,
        })),
        ...(row.fit < row.items.length
          ? [{ key: moreKey(row.group.key), x: left + row.fit * 80 }]
          : []),
      ]
    }
    return row.bars.map((b) => ({
      key: barKey(row.group.key, placedId(b)),
      x: b.x0 * (ppd / packedAt),
    }))
  }
  /** What Enter or a press opens: an item, a line's full Always list, or what agents asked. */
  const openAt = (row: TimeLayout['rows'][number], index: number) => {
    if (row.kind === 'always') {
      const item = row.items[index]
      if (item && index < row.fit) openFromRow('context', item.id)
      else
        openFromButton('always', alwaysId(groupBy, row.group.key), findKey(moreKey(row.group.key)))
    } else if (row.kind === 'lane') {
      const p = row.bars[index]!
      if (isMarks(p))
        openFromButton(
          'asked',
          p.marks.map((m) => m.id).join(','),
          findKey(barKey(row.group.key, p.id)),
        )
      else openFromRow('context', p.item.id)
    }
  }
  const onKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey) return
    const at = cursor ? layout.at.get(cursor) : undefined
    const el = scroller.current
    if (!el) return
    const key = e.key
    if (!['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Enter', 'Escape'].includes(key))
      return
    if (key === 'Escape') {
      if (!peeked && dock?.kind !== 'always' && dock?.kind !== 'asked') return
      e.preventDefault()
      closeDock()
      return
    }
    e.preventDefault()
    if (!at) {
      // The first place on screen.
      for (let i = rowAt(layout.rows, el.scrollTop); i < layout.rows.length; i++) {
        const first = targetsOf(layout.rows[i]!)[0]
        if (first) return goTo(first.key)
      }
      return
    }
    const row = layout.rows[at.row]!
    if (key === 'Enter') {
      if (row.kind === 'group') toggleGroup(row.group.key)
      else openAt(row, at.index)
      return
    }
    if (key === 'ArrowLeft' || key === 'ArrowRight') {
      if (row.kind === 'group') return toggleGroup(row.group.key, key === 'ArrowRight')
      const next = targetsOf(row)[at.index + (key === 'ArrowRight' ? 1 : -1)]
      if (next) goTo(next.key)
      return
    }
    const here = targetsOf(row)[at.index]!
    const from = here.x === -Infinity ? el.scrollLeft : here.x
    const step = key === 'ArrowDown' ? 1 : -1
    for (let r = at.row + step; r >= 0 && r < layout.rows.length; r += step) {
      const targets = targetsOf(layout.rows[r]!)
      if (!targets.length) continue
      // The nearest along the time line, and one on screen before one off it.
      const off = (x: number) =>
        x !== -Infinity && (x < el.scrollLeft || x > el.scrollLeft + el.clientWidth - gut) ? 1e7 : 0
      let best = targets[0]!
      for (const t of targets)
        if (
          Math.abs((t.x === -Infinity ? from : t.x) - from) + off(t.x) <
          Math.abs((best.x === -Infinity ? from : best.x) - from) + off(best.x)
        )
          best = t
      return goTo(best.key)
    }
  }

  // The page's own keys while nobody is typing: T today, 1 to 4 the zooms and 0 Fit, - and =
  // zoom out and in, [ and ] fold and open every group, F the filters.
  React.useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!pageKey(e) || e.defaultPrevented) return
      // The next step out, or in, from where the zoom is now, between two steps too.
      const out = steps.find((z) => ppdOf(z) < ppd * 0.999)
      const into = steps.findLast((z) => ppdOf(z) > ppd * 1.001)
      const pick =
        e.key === 't'
          ? () => goToday(true)
          : e.key >= '1' && e.key <= '4'
            ? () => zoomTo(ZOOM_ORDER[Number(e.key) - 1]!)
            : e.key === '0' && !narrow
              ? () => zoomTo('fit')
              : e.key === '-' && out
                ? () => zoomTo(out)
                : e.key === '=' && into
                  ? () => zoomTo(into)
                  : e.key === '['
                    ? () => foldAll(true)
                    : e.key === ']'
                      ? () => foldAll(false)
                      : e.key === 'f'
                        ? () => setFilterOpen(true)
                        : null
      if (!pick) return
      e.preventDefault()
      pick()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  /* ---------- the card over a bar ---------- */

  const [card, setCard] = React.useState<
    (({ item: TimeItem } | { marks: TimeAsked[] }) & { x: number; y: number }) | null
  >(null)
  const cardWait = React.useRef(0)
  const cardOver = React.useRef<string>(undefined)
  const hideCard = () => {
    window.clearTimeout(cardWait.current)
    cardOver.current = undefined
    setCard(null)
  }
  // Armed on every move, not only on entering a bar: a scroll hides the card, and the next move over
  // the same bar brings it back.
  const onPointerMove = (e: React.PointerEvent) => {
    if (e.pointerType !== 'mouse') return
    const over = (e.target as HTMLElement).closest<HTMLElement>('[data-item],[data-asked]')
    const { item: itemId, asked: askedIds } = over?.dataset ?? {}
    const id = itemId ?? (askedIds && `asked:${askedIds}`)
    if (id === cardOver.current) return
    hideCard()
    const item = itemId ? items.find((i) => i.id === itemId) : undefined
    const marks = askedIds
      ? askedIds.split(',').flatMap((a) => everyAsked.filter((m) => m.id === a))
      : []
    if (!item && !marks.length) return
    cardOver.current = id
    const { clientX, clientY } = e
    cardWait.current = window.setTimeout(
      () => setCard(item ? { item, x: clientX, y: clientY } : { marks, x: clientX, y: clientY }),
      HOVER_WAIT,
    )
  }
  React.useEffect(() => () => window.clearTimeout(cardWait.current), [])

  /* ---------- filters ---------- */

  const fieldsOn = (Object.keys(filters) as FieldKey[]).filter((k) => filters[k]?.length)
  const setField = (field: FieldKey, values: string[]) =>
    setFilters((f) => {
      const next = { ...f }
      if (values.length) next[field] = values
      else delete next[field]
      return next
    })
  const clearAll = () => {
    setFilters({})
    setText('')
  }
  useClearFilters(fieldsOn.length > 0 || !!text, clearAll)
  const fieldLabel = (field: FieldKey) =>
    isDim(field) ? field.slice(4) : FIELDS.find((f) => f.key === field)!.label

  /* ---------- drawing ---------- */

  const totalW = gut + xOf(span.t1, span, ppd) + 40
  const height = Math.max(layout.height, win.height - AXIS_H)
  const scale = ppd / packedAt
  const t0 = timeAt(win.xa, span, ppd)
  const t1 = timeAt(win.xb, span, ppd)
  const axis = React.useMemo(() => axisOf(span, ppd, t0, t1), [span, ppd, t0, t1])
  const todayX = gut + xOf(todayMs(), span, ppd)
  const keptRow = cursor ? layout.at.get(cursor)?.row : undefined
  // Each group's starts and ends by week, read once for these groups, and the busiest step of any
  // of them at this zoom: a folded band's greys are against it.
  const bandEdges = React.useMemo(
    () => new Map(groups.map((g) => [g.key, edgesOf(g.timed, span)])),
    [groups, span],
  )
  const peak = React.useMemo(() => bandPeak([...bandEdges.values()], ppd), [bandEdges, ppd])
  const rows: number[] = []
  for (
    let i = rowAt(layout.rows, win.ya);
    i < layout.rows.length && layout.rows[i]!.y < win.yb;
    i++
  )
    rows.push(i)
  if (keptRow !== undefined && !rows.includes(keptRow)) rows.push(keptRow)
  const chosenId = peeked

  const groupIcon = (g: TimeGroup) =>
    groupBy === 'domain' ? (
      <DomainDot id={g.key} />
    ) : groupBy === 'owner' && g.key !== NONE ? (
      <PersonAvatar name={g.key} size={20} />
    ) : groupBy === 'kind' ? (
      React.createElement(kindIcons[g.key as Kind], {
        'aria-hidden': true,
        className: 'size-3.5 text-muted-foreground',
      })
    ) : groupBy === 'metric' ? (
      <SigmaIcon aria-hidden className="size-3.5 text-muted-foreground" />
    ) : groupBy === 'owner' ? (
      <UserIcon aria-hidden className="size-3.5 text-muted-foreground" />
    ) : groupBy === 'none' ? (
      <LayersIcon aria-hidden className="size-3.5 text-muted-foreground" />
    ) : (
      <SplitIcon aria-hidden className="size-3.5 text-muted-foreground" />
    )

  // What the side panel shows: an item, or one or more of what agents asked.
  const chosenMarks = dock?.kind === 'asked' ? (dock.id ?? '') : undefined

  /** A set of asked marks: a dashed circle on the day, how many when more than one. */
  const drawMarks = (g: TimeGroup, packed: MarkSet) => {
    const key = barKey(g.key, packed.id)
    const x = scale === 1 ? packed.x : markX(packed)
    if (x - MARK_D > win.xb || x + (packed.ext - packed.x0) < win.xa) {
      if (key !== cursor) return null
    }
    const ids = packed.marks.map((m) => m.id).join(',')
    const one = packed.marks.length === 1 ? packed.marks[0]!.mark : null
    return (
      <button
        key={key}
        type="button"
        className="time-mark"
        data-key={key}
        data-asked={ids}
        data-chosen={chosenMarks === ids || undefined}
        tabIndex={cursor === key ? 0 : -1}
        aria-label={
          one
            ? `${one.title}. Asked, nothing written. Last asked ${dayMonthYear(one.day)}.`
            : `${packed.marks.length} topics asked, nothing written.`
        }
        style={{ left: gut + x - MARK_D / 2 }}
        onClick={(e) => {
          setCursor(key)
          hideCard()
          openFromButton('asked', ids, e.currentTarget)
        }}
        onFocus={() => setCursor(key)}
      >
        <span className="time-mark-dot">
          <MessageCircleQuestionMarkIcon aria-hidden className="size-3" />
          {!one && <span className="tabular-nums">{count(packed.marks.length)}</span>}
        </span>
        {packed.labelled && <span className="time-mark-words">{MARK_WORDS}</span>}
      </button>
    )
  }

  /** An item without dates on its group's Always line: a chip that stands still. */
  const drawChip = (g: TimeGroup, item: TimeItem) => {
    const key = barKey(g.key, item.id)
    const Icon = kindIcons[item.fact.kind]
    return (
      <button
        key={key}
        type="button"
        className="time-chip"
        data-key={key}
        data-item={item.id}
        data-state={item.state}
        data-chosen={chosenId === item.id || undefined}
        tabIndex={cursor === key ? 0 : -1}
        aria-label={`${item.fact.title}. ${STATE_LABEL[item.state]}. Always.`}
        onClick={() => {
          setCursor(key)
          hideCard()
          openFromRow('context', item.id)
        }}
        onFocus={() => setCursor(key)}
      >
        <Icon
          aria-hidden
          className={cn(
            'size-3.5 shrink-0',
            item.state === 'due' ? 'text-caution' : 'text-muted-foreground',
          )}
        />
        <span>
          <Highlight text={item.fact.title} query={text} />
        </span>
      </button>
    )
  }

  /** A folded group's line: where its items start and end, and the days agents asked. */
  const drawBand = (g: TimeGroup) => {
    const edges = bandEdges.get(g.key)!
    const dashes: number[] = []
    for (const a of g.asked) {
      const x = xOf(a.t, span, ppd) + ppd / 2
      if (x < win.xa || x > win.xb) continue
      if (dashes.every((d) => Math.abs(d - x) >= 6)) dashes.push(x)
    }
    return (
      <div aria-hidden className="time-band">
        {bandOf(edges, ppd, win.xa, win.xb, peak).map((r) => (
          <span
            key={r.x0}
            className="time-band-run"
            data-level={r.level}
            style={{ left: gut + r.x0, width: r.w }}
          />
        ))}
        {dashes.map((x) => (
          <span key={`a${x}`} className="time-band-asked" style={{ left: gut + x }} />
        ))}
      </div>
    )
  }

  const drawBar = (g: TimeGroup, packed: Bar) => {
    const item = packed.item
    if (packed.x0 * scale > win.xb || packed.ext * scale < win.xa) {
      const key = barKey(g.key, item.id)
      if (key !== cursor) return null
    }
    const bar = scale === 1 ? packed : barOf(item, span, ppd, labelWidth)
    const key = barKey(g.key, item.id)
    const Icon = kindIcons[item.fact.kind]
    const open =
      item.start === null || item.start < span.t0
        ? item.end === null
          ? 'both'
          : 'start'
        : item.end === null
          ? 'end'
          : undefined
    const name = (
      <span className="time-name">
        <Icon aria-hidden />
        <span>
          <Highlight text={item.fact.title} query={text} />
        </span>
      </span>
    )
    const common = {
      'data-key': key,
      'data-item': item.id,
      'data-state': item.state,
      'data-chosen': chosenId === item.id || undefined,
      tabIndex: cursor === key ? 0 : -1,
      'aria-label': `${item.fact.title}. ${STATE_LABEL[item.state]}. ${item.fact.when}.`,
      onClick: () => {
        setCursor(key)
        hideCard()
        openFromRow('context', item.id)
      },
      onFocus: () => setCursor(key),
    }
    return bar.beside ? (
      <React.Fragment key={key}>
        <span
          aria-hidden
          className="time-bar"
          data-state={item.state}
          data-open={open}
          data-chosen={common['data-chosen']}
          style={{ left: gut + bar.x0, width: bar.w }}
        />
        <button
          type="button"
          {...common}
          className="time-beside"
          style={boxAt(gut + bar.x0 + bar.w + 2, bar.ext - bar.x0 - bar.w - 2)}
        >
          {name}
        </button>
      </React.Fragment>
    ) : (
      <button
        key={key}
        type="button"
        {...common}
        className="time-bar"
        data-open={open}
        style={boxAt(gut + bar.x0, bar.w)}
      >
        {name}
      </button>
    )
  }

  const filtersMenu = (
    <DropdownMenu open={filterOpen} onOpenChange={setFilterOpen}>
      <Tooltip>
        <TooltipTrigger
          render={
            <DropdownMenuTrigger
              render={
                <Button
                  variant="ghost"
                  className={cn(barButton, fieldsOn.length > 0 && 'bg-muted text-foreground')}
                />
              }
            />
          }
        >
          <ListFilterIcon />
          Filter
          {fieldsOn.length > 0 && <span className="tabular-nums">{fieldsOn.length}</span>}
        </TooltipTrigger>
        <TooltipContent>
          Filter <Kbd>F</Kbd>
        </TooltipContent>
      </Tooltip>
      <DropdownMenuContent align="start" className="w-60">
        {filterOpen && (
          <FilterFields
            items={items}
            filters={filters}
            asked={asked}
            dims={dims}
            domainOrder={domainList.map((d) => d.id)}
            labelOf={labelOf}
            onChange={setField}
          />
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  )

  const groupMenu = (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button
            variant="ghost"
            className={cn(barButton, barGroup, groupBy !== 'none' && 'bg-muted text-foreground')}
          />
        }
      >
        <ListTreeIcon />
        {groupBy === 'none' ? 'Group' : fieldLabel(groupBy)}
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-60">
        <DropdownMenuGroup>
          <DropdownMenuLabel>Group by</DropdownMenuLabel>
          <DropdownMenuRadioGroup value={groupBy} onValueChange={(v) => chooseGroup(v as GroupBy)}>
            {FIELDS.filter((f) => f.group).map((f) => (
              <DropdownMenuRadioItem key={f.key} value={f.key} closeOnClick>
                {f.label}
              </DropdownMenuRadioItem>
            ))}
            {dims.length > 0 && (
              <>
                <DropdownMenuSeparator />
                <DropdownMenuLabel>Dimensions from your definitions</DropdownMenuLabel>
                {dims.map((d) => (
                  <DropdownMenuRadioItem key={d} value={dimKey(d)} closeOnClick>
                    {d}
                  </DropdownMenuRadioItem>
                ))}
              </>
            )}
            <DropdownMenuSeparator />
            <DropdownMenuRadioItem value="none" closeOnClick>
              No grouping
            </DropdownMenuRadioItem>
          </DropdownMenuRadioGroup>
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
        <DropdownMenuGroup>
          <DropdownMenuItem onClick={() => foldAll(true)}>
            Fold every group
            <DropdownMenuShortcut>[</DropdownMenuShortcut>
          </DropdownMenuItem>
          <DropdownMenuItem onClick={() => foldAll(false)}>
            Open every group
            <DropdownMenuShortcut>]</DropdownMenuShortcut>
          </DropdownMenuItem>
        </DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  )

  const published = shown.filter((i) => i.state !== 'waiting').length
  const waiting = shown.length - published
  const t = todayMs()
  const applyToday = shown.filter(
    (i) =>
      i.state !== 'waiting' && (i.start === null || i.start <= t) && (i.end === null || i.end >= t),
  ).length
  const due = shown.filter((i) => i.state === 'due').length

  return (
    <div
      className="time-view @container/main flex min-h-0 flex-1 flex-col"
      data-narrow={narrow || undefined}
    >
      <ListBar>
        {filtersMenu}
        {groupMenu}
        <span
          aria-hidden
          className="mx-1 h-4 w-px bg-border @max-xl/main:mx-0 @max-xl/main:h-0 @max-xl/main:w-full"
        />
        {/* The view's keys live on its controls, as Filter and Today do: the shortcut sheet keeps to
            about thirty rows. */}
        <Tooltip>
          <TooltipTrigger render={<div />}>
            <TextSwitch
              label="Zoom"
              value={zoom ?? ('' as ZoomChoice)}
              onChange={(z) => zoomTo(z)}
              // A phone has no room for a day's width, nor for four years at once.
              options={(Object.keys(ZOOM_LABEL) as ZoomChoice[])
                .filter((z) => !narrow || (z !== 'weeks' && z !== 'fit'))
                .map((z) => ({ value: z, label: ZOOM_LABEL[z] }))}
            />
          </TooltipTrigger>
          <TooltipContent>
            Zoom <Kbd>1</Kbd> to <Kbd>4</Kbd>, <Kbd>0</Kbd> to fit, <Kbd>-</Kbd> and <Kbd>=</Kbd>,
            or <Kbd>⌘</Kbd> and scroll
          </TooltipContent>
        </Tooltip>
        <Tooltip>
          <TooltipTrigger
            render={<Button variant="ghost" className={barButton} onClick={() => goToday(true)} />}
          >
            <CalendarIcon />
            <span className="@max-3xl/main:sr-only">Today</span>
          </TooltipTrigger>
          <TooltipContent>
            Go to today <Kbd>T</Kbd>
          </TooltipContent>
        </Tooltip>
        <BarSpacer>
          <SearchField value={text} onChange={setText} placeholder="Search context" />
        </BarSpacer>
        <Count>
          {!ready ? null : shown.length === items.length ? (
            itemsWord(items.length)
          ) : (
            <>
              <span className="font-semibold text-foreground">{count(shown.length)}</span> of{' '}
              {itemsWord(items.length)}
            </>
          )}
        </Count>
      </ListBar>
      <FilterRow count={fieldsOn.length} onClear={() => setFilters({})}>
        {fieldsOn.map((field) => (
          <FilterChip
            key={field}
            field={fieldLabel(field)}
            values={filters[field]!.map((v) => labelOf(field, v))}
            onRemove={() => setField(field, [])}
          />
        ))}
      </FilterRow>
      {!ready ? (
        <div className="flex flex-col gap-2 p-4 md:p-6" aria-busy="true">
          <span role="status" aria-label="Loading" className="sr-only" />
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <Skeleton key={i} className="h-6 w-full" />
          ))}
        </div>
      ) : items.length === 0 ? (
        <div className="p-4 md:p-6">
          <Empty className="border border-dashed">
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <CalendarIcon />
              </EmptyMedia>
              <EmptyTitle>Nothing published yet</EmptyTitle>
              <EmptyDescription>
                By time shows published context and what waits for review, along the days it holds.
                Drafts show in the list.
              </EmptyDescription>
            </EmptyHeader>
          </Empty>
        </div>
      ) : (
        <>
          <Overview
            scroller={scrollerEl}
            items={shown}
            span={span}
            ppd={ppd}
            gut={gut}
            narrow={narrow}
          />
          <div
            ref={scroller}
            className="time-scroller min-h-0 flex-1"
            role="region"
            aria-label="Items by time. Arrow keys move between them, Enter opens one."
            tabIndex={cursor && findKeyDrawn(rows, layout, cursor) ? -1 : 0}
            onScroll={onScroll}
            onKeyDown={onKeyDown}
            onPointerMove={onPointerMove}
            onPointerLeave={hideCard}
            onPointerDown={hideCard}
            onFocus={(e) => {
              if (e.target !== e.currentTarget || cursor) return
              const first = layout.rows[rowAt(layout.rows, e.currentTarget.scrollTop)]
              const target = first && targetsOf(first)[0]
              if (target) goTo(target.key)
            }}
          >
            <div className="relative" style={{ width: totalW, height: AXIS_H + height }}>
              <EdgeArrows
                scroller={scrollerEl}
                layout={layout}
                scale={scale}
                gut={gut}
                axisH={AXIS_H}
                onGo={goTo}
              />
              <div className="time-axis" style={{ width: totalW }}>
                <div className="time-corner flex items-center justify-between gap-2 px-4 text-xs font-medium text-muted-foreground">
                  <span>{groupBy === 'none' ? 'Context' : fieldLabel(groupBy)}</span>
                  {groupBy !== 'none' && groups.length > 0 && (
                    <button
                      type="button"
                      className="rounded-sm outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50"
                      onClick={() => foldAll(!groups.every((g) => folded.has(g.key)))}
                    >
                      {groups.every((g) => folded.has(g.key)) ? 'Open all' : 'Fold all'}
                    </button>
                  )}
                </div>
                {axis.top.map((a) => (
                  <div
                    key={`top${a.from}`}
                    className="time-tick-top"
                    style={{
                      left: gut + xOf(a.from, span, ppd),
                      width: xOf(a.to, span, ppd) - xOf(a.from, span, ppd),
                    }}
                  >
                    <span>{a.label}</span>
                  </div>
                ))}
                {axis.ticks.map((a) => (
                  <div
                    key={`tick${a.from}`}
                    className="time-tick"
                    style={{
                      left: gut + xOf(a.from, span, ppd),
                      width: xOf(a.to, span, ppd) - xOf(a.from, span, ppd),
                    }}
                  >
                    <span>{a.label}</span>
                  </div>
                ))}
                <span className="time-today-label" style={{ left: todayX }}>
                  Today
                </span>
              </div>
              <div className="time-body" style={{ height }}>
                <div className="time-future" style={{ left: todayX, width: totalW - todayX }} />
                {axis.lines.map((l) => (
                  <div
                    key={`${l.strong ? 's' : 'l'}${l.t}`}
                    className="time-line"
                    data-strong={l.strong || undefined}
                    style={{
                      left: gut + xOf(l.t, span, ppd),
                      top: Math.max(0, win.ya - AXIS_H),
                      height: Math.min(height, win.yb) - Math.max(0, win.ya - AXIS_H),
                    }}
                  />
                ))}
                <div className="time-today" style={{ left: todayX, height }} />
                <div className="time-gut-fill absolute top-0" style={{ height }} />
                {layout.rows.length === 0 && (
                  <div
                    className="sticky left-0 px-6 py-10 text-center text-sm"
                    style={{ width: Math.min(totalW, win.width) }}
                  >
                    <p className="font-medium">No context matches</p>
                    <p className="mt-1 text-muted-foreground">
                      {[
                        text.trim() && `Searching for “${text.trim()}”`,
                        ...fieldsOn.map(
                          (f) =>
                            `${fieldLabel(f)} is ${filters[f]!.map((v) => labelOf(f, v)).join(' or ')}`,
                        ),
                      ]
                        .filter(Boolean)
                        .join(', ')}
                      .
                    </p>
                    <ClearButton variant="outline" className="mt-3" onClick={clearAll}>
                      Clear search and filters
                    </ClearButton>
                  </div>
                )}
                {rows.map((i) => {
                  const row = layout.rows[i]!
                  const g = row.group
                  if (row.kind === 'group') {
                    const n = g.timed.length + g.always.length
                    const dueN =
                      g.timed.filter((i) => i.state === 'due').length +
                      g.always.filter((i) => i.state === 'due').length
                    return (
                      <div
                        key={groupKey(g.key)}
                        className="time-row time-group"
                        style={{ top: row.y, height: row.h, width: totalW }}
                      >
                        <button
                          type="button"
                          data-key={groupKey(g.key)}
                          tabIndex={cursor === groupKey(g.key) ? 0 : -1}
                          aria-expanded={row.open}
                          aria-describedby={dueN ? `time-due-${i}` : undefined}
                          className="time-group-name gap-2 pr-4 text-left text-sm font-medium"
                          onFocus={() => setCursor(groupKey(g.key))}
                          onClick={(e) => {
                            setCursor(groupKey(g.key))
                            if (e.altKey) foldAll(row.open)
                            else toggleGroup(g.key)
                          }}
                        >
                          <ChevronRightIcon
                            aria-hidden
                            className="time-chevron size-3.5 text-muted-foreground"
                          />
                          {groupIcon(g)}
                          <span className="min-w-0 flex-1 truncate">
                            {groupBy === 'none' ? 'All context' : labelOf(groupBy, g.key)}
                          </span>
                          {dueN > 0 && (
                            <Tooltip>
                              <TooltipTrigger
                                render={<span className="time-due-count tabular-nums" />}
                              >
                                <span className="time-swatch" data-state="due" />
                                {count(dueN)}
                              </TooltipTrigger>
                              <TooltipContent>{count(dueN)} needing a recheck</TooltipContent>
                            </Tooltip>
                          )}
                          <span className="text-xs font-normal text-muted-foreground tabular-nums">
                            {count(n)}
                          </span>
                        </button>
                        {dueN > 0 && (
                          <span id={`time-due-${i}`} className="sr-only">
                            {count(dueN)} needing a recheck
                          </span>
                        )}
                        {!row.open && drawBand(g)}
                      </div>
                    )
                  }
                  if (row.kind === 'always') {
                    const more = row.items.length - row.fit
                    return (
                      <div
                        key={`${groupKey(g.key)}\nalways`}
                        className="time-row time-always"
                        style={{ top: row.y, height: row.h, width: totalW }}
                      >
                        <div className="time-lane-gut time-always-gut">
                          <InfinityIcon aria-hidden className="size-3.5" />
                          Always
                        </div>
                        <div className="time-chips">
                          <span className="time-always-tag">
                            <InfinityIcon aria-hidden className="size-3.5" />
                            Always
                          </span>
                          {row.items.slice(0, row.fit).map((item) => drawChip(g, item))}
                          {more > 0 && (
                            <button
                              type="button"
                              className="time-more"
                              data-key={moreKey(g.key)}
                              tabIndex={cursor === moreKey(g.key) ? 0 : -1}
                              onFocus={() => setCursor(moreKey(g.key))}
                              onClick={(e) => {
                                setCursor(moreKey(g.key))
                                openFromButton('always', alwaysId(groupBy, g.key), e.currentTarget)
                              }}
                            >
                              {count(more)} more
                            </button>
                          )}
                        </div>
                      </div>
                    )
                  }
                  return (
                    <div
                      key={`${groupKey(g.key)}\n${row.y}`}
                      className="time-row"
                      style={{ top: row.y, height: row.h, width: totalW }}
                    >
                      <div className="time-lane-gut" />
                      {row.bars.map((b) => (isMarks(b) ? drawMarks(g, b) : drawBar(g, b)))}
                    </div>
                  )
                })}
              </div>
            </div>
          </div>
        </>
      )}
      {ready && items.length > 0 && (
        <div className="flex h-bar shrink-0 items-center gap-6 px-4 text-xs whitespace-nowrap text-muted-foreground tabular-nums shadow-hairline-top md:px-6">
          <span>
            {count(published)} published
            {waiting > 0 && `, ${count(waiting)} not published yet`}
          </span>
          <span className="max-sm:hidden">{count(applyToday)} apply today</span>
          <span>{count(due)} needing a recheck</span>
          <Legend />
        </div>
      )}
      {card &&
        ('item' in card ? (
          <TimeCard {...card} labelOf={labelOf} />
        ) : (
          <AskedCard {...card} minimum={askedRead?.minimumCount ?? 5} />
        ))}
    </div>
  )
}

/** Whether the cursor's element is among the rows drawn, so the region gives Tab to it. */
function findKeyDrawn(rows: number[], layout: TimeLayout, key: string) {
  const at = layout.at.get(key)
  return !!at && rows.includes(at.row)
}

/** The filter menu's fields, each a list of its values with what each would show. */
function FilterFields({
  items,
  filters,
  asked,
  dims,
  domainOrder,
  labelOf,
  onChange,
}: {
  items: readonly TimeItem[]
  filters: Filters
  asked: readonly string[]
  dims: readonly string[]
  domainOrder: readonly string[]
  labelOf: (field: FieldKey, v: string) => string
  onChange: (field: FieldKey, values: string[]) => void
}) {
  const field = (key: FieldKey, label: string, icon: React.ReactNode) => {
    const chosen = filters[key] ?? []
    const counts = countsOf(items, filters, asked, key)
    // Every value an item has, and those chosen: fixed fields in their own order, the rest A to Z
    // with "every" or "no" first.
    const known = new Set<string>(chosen)
    for (const item of items)
      for (const v of key === 'state' || key === 'kind' || key === 'domain'
        ? []
        : valuesOf(item, key))
        known.add(v)
    const values =
      key === 'state'
        ? (TIME_STATES as string[])
        : key === 'kind'
          ? [...KINDS]
          : key === 'domain'
            ? [...domainOrder]
            : [...known].sort((a, b) => (a === NONE ? -1 : b === NONE ? 1 : a.localeCompare(b)))
    return (
      <DropdownMenuSub key={key}>
        <DropdownMenuSubTrigger>
          {icon}
          <span className="flex-1">{label}</span>
          {chosen.length > 0 && (
            <span className="text-xs text-muted-foreground tabular-nums">{chosen.length} on</span>
          )}
        </DropdownMenuSubTrigger>
        <DropdownMenuSubContent className="w-64">
          <DropdownMenuGroup>
            <DropdownMenuLabel>{label}</DropdownMenuLabel>
            {values.map((v) => (
              <DropdownMenuCheckboxItem
                key={v}
                checked={chosen.includes(v)}
                onCheckedChange={(on) =>
                  onChange(key, on ? [...chosen, v] : chosen.filter((x) => x !== v))
                }
              >
                <FilterValue count={counts.get(v) ?? 0}>
                  <span className="flex min-w-0 items-center gap-2">
                    {key === 'state' && <span aria-hidden className="time-swatch" data-state={v} />}
                    {key === 'domain' && <DomainDot id={v} />}
                    <span className="truncate">{labelOf(key, v)}</span>
                  </span>
                </FilterValue>
              </DropdownMenuCheckboxItem>
            ))}
          </DropdownMenuGroup>
          {key === 'state' && (
            <>
              <DropdownMenuSeparator />
              <p className="max-w-56 px-1.5 py-1 text-xs text-muted-foreground">
                Not published yet means sent for review: you can see it, agents don’t get it yet.
              </p>
            </>
          )}
        </DropdownMenuSubContent>
      </DropdownMenuSub>
    )
  }
  const icon = { className: 'text-muted-foreground', 'aria-hidden': true } as const
  return (
    <>
      <DropdownMenuGroup>
        <DropdownMenuLabel>Filter by</DropdownMenuLabel>
        {field('state', 'State', <CircleDashedIcon {...icon} />)}
        {field('domain', 'Domain', <LayersIcon {...icon} />)}
        {field('owner', 'Owner', <UserIcon {...icon} />)}
        {field('kind', 'Kind', <ShapesIcon {...icon} />)}
        {field('metric', 'Metric', <SigmaIcon {...icon} />)}
      </DropdownMenuGroup>
      {dims.length > 0 && (
        <>
          <DropdownMenuSeparator />
          <DropdownMenuGroup>
            <DropdownMenuLabel>Dimensions from your definitions</DropdownMenuLabel>
            {dims.map((d) => field(dimKey(d), d, <SplitIcon {...icon} />))}
          </DropdownMenuGroup>
        </>
      )}
    </>
  )
}

/** The card over a bar: its title, state, days, what it applies to and who answers for it. */
function TimeCard({
  item,
  x,
  y,
  labelOf,
}: {
  item: TimeItem
  x: number
  y: number
  labelOf: (field: FieldKey, v: string) => string
}) {
  const Icon = STATE_ICON[item.state]
  const left = Math.min(x + 14, window.innerWidth - 300)
  const top = y + 18 + 160 > window.innerHeight ? y - 170 : y + 18
  return (
    <div
      aria-hidden
      className="time-card z-overlay flex flex-col gap-1.5 rounded-md bg-popover p-3 text-xs text-popover-foreground shadow-md ring-1 ring-foreground/10"
      style={{ left, top }}
    >
      <p className="text-sm font-medium">{item.fact.title}</p>
      <p className="flex items-center gap-1.5">
        <Icon
          aria-hidden
          className={cn(
            'size-3.5',
            item.state === 'due' ? 'text-caution' : 'text-muted-foreground',
          )}
        />
        {STATE_LABEL[item.state]}
      </p>
      <p className="flex items-center gap-1.5">
        <CalendarIcon aria-hidden className="size-3.5 text-muted-foreground" />
        {item.fact.when}
      </p>
      {item.fact.where.length > 0 && (
        <p className="flex items-center gap-1.5">
          <SigmaIcon aria-hidden className="size-3.5 shrink-0 text-muted-foreground" />
          <span className="truncate">{item.fact.where.join(', ')}</span>
        </p>
      )}
      <p className="flex items-center gap-1.5">
        <UserIcon aria-hidden className="size-3.5 shrink-0 text-muted-foreground" />
        <span className="truncate">
          {[item.owners.join(', '), labelOf('domain', item.fact.domain)].filter(Boolean).join(', ')}
        </span>
      </p>
    </div>
  )
}

/** The card over an asked mark: what agents asked about, and when, never the question. */
function AskedCard({
  marks,
  x,
  y,
  minimum,
}: {
  marks: TimeAsked[]
  x: number
  y: number
  minimum: number
}) {
  const left = Math.min(x + 14, window.innerWidth - 300)
  const top = y + 18 + 140 > window.innerHeight ? y - 150 : y + 18
  const one = marks.length === 1 ? marks[0]!.mark : null
  return (
    <div
      aria-hidden
      className="time-card z-overlay flex flex-col gap-1.5 rounded-md bg-popover p-3 text-xs text-popover-foreground shadow-md ring-1 ring-foreground/10"
      style={{ left, top }}
    >
      <p className="text-sm font-medium">
        {one ? one.title : `${count(marks.length)} topics asked, nothing written`}
      </p>
      {one ? (
        <>
          <p className="flex items-center gap-1.5">
            <MessageCircleQuestionMarkIcon aria-hidden className="size-3.5 text-caution" />
            Asked, nothing written: {timesWords(one, minimum).toLowerCase()}
          </p>
          <p className="flex items-center gap-1.5">
            <CalendarIcon aria-hidden className="size-3.5 text-muted-foreground" />
            Last asked {dayMonthYear(one.day)}
          </p>
        </>
      ) : (
        marks.slice(0, 4).map((m) => (
          <p key={m.id} className="flex items-center gap-1.5">
            <MessageCircleQuestionMarkIcon aria-hidden className="size-3.5 shrink-0 text-caution" />
            <span className="truncate">{m.mark.title}</span>
          </p>
        ))
      )}
      {!one && marks.length > 4 && (
        <p className="text-muted-foreground">and {count(marks.length - 4)} more</p>
      )}
    </div>
  )
}

/** What the foot's swatches mean: each state's fill, and an asked mark. */
function Legend() {
  return (
    <span className="time-legend ml-auto flex items-center gap-4">
      {TIME_STATES.map((st) => (
        <span key={st} className="flex items-center gap-1.5">
          <span aria-hidden className="time-swatch" data-state={st} />
          {STATE_LABEL[st]}
        </span>
      ))}
      <span className="flex items-center gap-1.5">
        <span aria-hidden className="time-mark-dot" data-small />
        {MARK_WORDS}
      </span>
    </span>
  )
}

/**
 * The overview strip: the whole span at once, where items start and end in three greys, the years,
 * today, and the stretch on screen as a window. Drag the window, or press the strip to go there;
 * Left and Right move by half a screen.
 */
function Overview({
  scroller,
  items,
  span,
  ppd,
  gut,
  narrow,
}: {
  scroller: () => HTMLDivElement | null
  items: readonly TimeItem[]
  span: Span
  ppd: number
  gut: number
  narrow: boolean
}) {
  const track = React.useRef<HTMLDivElement>(null)
  const pane = React.useRef<HTMLDivElement>(null)
  const [trackW, setTrackW] = React.useState(0)
  React.useLayoutEffect(() => {
    const el = track.current
    if (!el) return
    const watch = new ResizeObserver(() => setTrackW(el.clientWidth))
    watch.observe(el)
    return () => watch.disconnect()
  }, [])
  const edges = React.useMemo(() => edgesOf(items, span), [items, span])
  const runs = React.useMemo(() => overviewOf(edges, trackW), [edges, trackW])
  const at = (t: number) => ((t - span.t0) / (span.t1 - span.t0)) * trackW
  const years: number[] = []
  for (let y = new Date(span.t0).getUTCFullYear(); Date.UTC(y, 0, 1) < span.t1; y++)
    years.push(Date.UTC(y, 0, 1))

  // The window follows the scroller as it moves, without drawing the view again.
  React.useEffect(() => {
    const el = scroller()
    const box = pane.current
    const strip = track.current
    if (!el || !box || !strip || !trackW) return
    const place = () => {
      const total = span.t1 - span.t0
      const ta = Math.max(span.t0, timeAt(el.scrollLeft, span, ppd))
      const tb = Math.min(span.t1, timeAt(el.scrollLeft + el.clientWidth - gut, span, ppd))
      const a = ((ta - span.t0) / total) * trackW
      const b = ((tb - span.t0) / total) * trackW
      box.style.left = `${a}px`
      box.style.width = `${Math.max(6, b - a)}px`
      strip.setAttribute('aria-valuenow', String(Math.round(((ta - span.t0) / total) * 100)))
      strip.setAttribute('aria-valuetext', `${monthYear(ta, utc)} to ${monthYear(tb, utc)}`)
    }
    place()
    el.addEventListener('scroll', place, { passive: true })
    const watch = new ResizeObserver(place)
    watch.observe(el)
    return () => {
      el.removeEventListener('scroll', place)
      watch.disconnect()
    }
  }, [scroller, span, ppd, gut, trackW])

  /** Where a place on the strip is, as the scroller's own: its left edge at the middle of the screen. */
  const scrollFor = (clientX: number) => {
    const el = scroller()!
    const t =
      span.t0 +
      ((clientX - track.current!.getBoundingClientRect().left) / trackW) * (span.t1 - span.t0)
    return xOf(t, span, ppd) - (el.clientWidth - gut) / 2
  }
  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    const el = scroller()
    if (!el || !trackW || e.button !== 0) return
    e.preventDefault()
    if (e.target !== pane.current) el.scrollLeft = scrollFor(e.clientX)
    const from = { x: e.clientX, left: el.scrollLeft }
    const perPx = xOf(span.t1, span, ppd) / trackW
    const strip = e.currentTarget
    strip.setPointerCapture(e.pointerId)
    const move = (m: PointerEvent) => {
      el.scrollLeft = from.left + (m.clientX - from.x) * perPx
    }
    const up = () => {
      strip.removeEventListener('pointermove', move)
      strip.removeEventListener('pointerup', up)
      strip.removeEventListener('pointercancel', up)
    }
    strip.addEventListener('pointermove', move)
    strip.addEventListener('pointerup', up)
    strip.addEventListener('pointercancel', up)
  }
  const onKeyDown = (e: React.KeyboardEvent) => {
    const el = scroller()
    if (!el) return
    const half = (el.clientWidth - gut) / 2
    const to =
      e.key === 'ArrowLeft'
        ? el.scrollLeft - half
        : e.key === 'ArrowRight'
          ? el.scrollLeft + half
          : e.key === 'Home'
            ? 0
            : e.key === 'End'
              ? el.scrollWidth
              : null
    if (to === null) return
    e.preventDefault()
    el.scrollTo({ left: to, behavior: zoomTime() > 0 ? 'smooth' : 'auto' })
  }
  const first = new Date(span.t0).getUTCFullYear()
  const last = new Date(span.t1 - DAY).getUTCFullYear()
  return (
    <div className="time-overview" style={{ height: OVERVIEW_H }}>
      {!narrow && (
        <div className="time-overview-corner">
          <CalendarIcon aria-hidden className="size-3.5" />
          {first} to {last}
        </div>
      )}
      <div
        ref={track}
        className="time-overview-track"
        role="slider"
        tabIndex={0}
        aria-label="Where the view is in time"
        aria-valuemin={0}
        aria-valuemax={100}
        onPointerDown={onPointerDown}
        onKeyDown={onKeyDown}
      >
        {runs.map((r) => (
          <span
            key={r.x0}
            className="time-overview-run"
            data-level={r.level}
            style={{ left: r.x0, width: r.w }}
          />
        ))}
        {years.map((t) => (
          <span key={t} className="time-overview-year" style={{ left: at(t) }}>
            {new Date(t).getUTCFullYear()}
          </span>
        ))}
        <span className="time-overview-today" style={{ left: at(todayMs()) }} />
        <div ref={pane} className="time-overview-window" />
      </div>
    </div>
  )
}

/**
 * The arrows at a lane's edge, when what it holds goes on past the screen with nothing over that
 * edge: a press goes to the nearest bar or mark that way. Drawn again as the scroller moves, which
 * redraws only these.
 */
function EdgeArrows({
  scroller,
  layout,
  scale,
  gut,
  axisH,
  onGo,
}: {
  scroller: () => HTMLDivElement | null
  layout: TimeLayout
  scale: number
  gut: number
  axisH: number
  onGo: (key: string) => void
}) {
  const [view, setView] = React.useState({ sl: 0, st: 0, vw: 0, vh: 0 })
  React.useEffect(() => {
    const el = scroller()
    if (!el) return
    let frame = 0
    const read = () => {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(() =>
        setView({ sl: el.scrollLeft, st: el.scrollTop, vw: el.clientWidth, vh: el.clientHeight }),
      )
    }
    read()
    el.addEventListener('scroll', read, { passive: true })
    const watch = new ResizeObserver(read)
    watch.observe(el)
    return () => {
      cancelAnimationFrame(frame)
      el.removeEventListener('scroll', read)
      watch.disconnect()
    }
  }, [scroller])
  if (!view.vw) return null
  const xa = view.sl
  const xb = view.sl + view.vw - gut
  const arrows: React.ReactNode[] = []
  for (
    let i = rowAt(layout.rows, view.st);
    i < layout.rows.length && layout.rows[i]!.y + layout.rows[i]!.h <= view.st + view.vh - axisH;
    i++
  ) {
    const row = layout.rows[i]!
    if (row.kind !== 'lane' || row.y < view.st) continue
    const { before, after } = offScreen(row.bars, xa, xb, scale)
    const top = axisH + row.y + (row.h - 24) / 2
    for (const [p, side] of [
      [before, 'before'],
      [after, 'after'],
    ] as const)
      if (p)
        arrows.push(
          <button
            key={`${i}${side}`}
            type="button"
            tabIndex={-1}
            className="time-edge"
            aria-label={side === 'before' ? 'Earlier in this row' : 'Later in this row'}
            style={{ top, left: side === 'before' ? gut + xa + 4 : view.sl + view.vw - 28 }}
            onClick={() => onGo(barKey(row.group.key, placedId(p)))}
          >
            {side === 'before' ? (
              <ChevronLeftIcon aria-hidden className="size-3.5" />
            ) : (
              <ChevronRightIcon aria-hidden className="size-3.5" />
            )}
          </button>,
        )
  }
  return <>{arrows}</>
}

/* ---------- the side panels: a group's Always line in full, and what agents asked ---------- */

/** By time's filters and search as they are now: the Always panel lists a line's items under them. */
type SharedView = { filters: Filters; asked: readonly string[] }
let sharedView: SharedView = { filters: {}, asked: [] }
const viewWatchers = new Set<() => void>()
function shareView(next: SharedView) {
  sharedView = next
  for (const watch of viewWatchers) watch()
}
const useSharedView = () =>
  React.useSyncExternalStore(
    (watch) => {
      viewWatchers.add(watch)
      return () => viewWatchers.delete(watch)
    },
    () => sharedView,
  )

/** An Always panel's id: the field the groups are by and the group's value. */
const alwaysId = (by: GroupBy, key: string) => JSON.stringify([by, key])
function alwaysOf(id: string): [GroupBy, string] | null {
  try {
    const parsed: unknown = JSON.parse(id)
    return Array.isArray(parsed) &&
      parsed.length === 2 &&
      parsed.every((p) => typeof p === 'string')
      ? (parsed as [GroupBy, string])
      : null
  } catch {
    return null
  }
}

/** A group's Always line in full, in the side panel: "N more" opens it. */
export function AlwaysDock({ id }: { id: string }) {
  const all = useFacts()
  const facts = React.useMemo(() => all.filter(inContext), [all])
  const domains = useDomains()
  const { metrics } = useVocabulary()
  const { filters, asked } = useSharedView()
  const group = alwaysOf(id)
  const items = React.useMemo(() => {
    if (!group) return []
    const [by, key] = group
    const metricNames = new Set(metrics.map((m) => m.name))
    return timeItemsOf(facts, {
      today: today(),
      metrics: metricNames,
      ownersOf: (f) => ownersOf(f, domains),
      words: (f) =>
        wordsIn(
          `${f.title} ${plainText(f.summary)} ${f.where.join(' ')} ${domains[f.domain]?.name ?? ''} ${ownersOf(f, domains).join(' ')}`,
        ),
    })
      .filter(
        (i) =>
          i.always && (by === 'none' || valuesOf(i, by).includes(key)) && passes(i, filters, asked),
      )
      .sort((a, b) => a.fact.title.localeCompare(b.fact.title))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [facts, domains, metrics, filters, asked, id])
  if (!group)
    return (
      <DockFrame title="Always">
        <DockMissing>This Always line isn't there any more.</DockMissing>
      </DockFrame>
    )
  const [by, key] = group
  const name = by === 'none' ? 'All context' : valueLabel(domains, by, key)
  return (
    <DockFrame title="Always" quietTitle>
      <PeekBands>
        <PeekBand first>
          <PeekTitle>Always in {name}</PeekTitle>
          <PeekMeaning>
            <p className="text-sm text-muted-foreground">
              Context that holds whatever the date. It has no start or end, so it stands on its own
              line while time moves past.
            </p>
          </PeekMeaning>
        </PeekBand>
        <PeekBand flush label={`${count(items.length)} context items`}>
          {items.length === 0 ? (
            <DockMissing>Nothing on this line fits the filters and search now.</DockMissing>
          ) : (
            <ul className="flex flex-col py-2">
              {items.map((item) => {
                const Icon = kindIcons[item.fact.kind]
                const State = STATE_ICON[item.state]
                return (
                  <li key={item.id}>
                    <button
                      type="button"
                      className="flex min-h-9 w-full items-center gap-2.5 px-4 py-1.5 text-left text-sm outline-none hover:bg-muted focus-visible:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50 @md:px-5"
                      onClick={() => openDock('context', item.id)}
                    >
                      <Icon aria-hidden className="size-3.5 shrink-0 text-muted-foreground" />
                      <span className="min-w-0 flex-1 truncate">{item.fact.title}</span>
                      <span
                        className={cn(
                          'flex shrink-0 items-center gap-1 text-xs',
                          item.state === 'due' ? 'text-caution' : 'text-muted-foreground',
                        )}
                      >
                        <State aria-hidden className="size-3.5" />
                        {STATE_LABEL[item.state]}
                      </span>
                    </button>
                  </li>
                )
              })}
            </ul>
          )}
        </PeekBand>
      </PeekBands>
    </DockFrame>
  )
}

/**
 * What agents asked that nothing is written for, in the side panel: the topic, the last day and how
 * often, as the reader may see it, never a question or who asked. Write context starts it in the
 * editor; an owner of its domain or an admin may say it is not something we write down. Marks
 * merged at a zoom open as a list, each to its own.
 */
export function AskedDock({ id }: { id: string }) {
  const read = useQuery(askedMarksQuery())
  const domains = useDomains()
  const write = useWrite()
  const undo = useUndo()
  const title = DOCK_TITLE.asked
  if (!read.data)
    return (
      <DockFrame title={title} waiting>
        {null}
      </DockFrame>
    )
  const { marks: all, minimumCount } = read.data
  const marks = id.split(',').flatMap((one) => all.filter((m) => m.id === one))
  if (!marks.length)
    return (
      <DockFrame title={title}>
        <DockMissing>
          Nothing is open here now: context was written for it, or it was set aside.
        </DockMissing>
      </DockFrame>
    )
  if (marks.length > 1)
    return (
      <DockFrame title={title} quietTitle>
        <PeekBands>
          <PeekBand first>
            <PeekTitle>{count(marks.length)} topics asked, nothing written</PeekTitle>
            <PeekMeaning>
              <p className="text-sm text-muted-foreground">
                Agents asked about these close together, and nothing is written for them yet.
              </p>
            </PeekMeaning>
          </PeekBand>
          <PeekBand flush label="What agents asked about">
            <ul className="flex flex-col py-2">
              {marks.map((m) => (
                <li key={m.id}>
                  <button
                    type="button"
                    className="flex min-h-9 w-full items-center gap-2.5 px-4 py-1.5 text-left text-sm outline-none hover:bg-muted focus-visible:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50 @md:px-5"
                    onClick={() => openDock('asked', m.id)}
                  >
                    <MessageCircleQuestionMarkIcon
                      aria-hidden
                      className="size-3.5 shrink-0 text-caution"
                    />
                    <span className="min-w-0 flex-1 truncate">{m.title}</span>
                    <span className="shrink-0 text-xs text-muted-foreground">
                      {dayMonthYear(m.day)}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </PeekBand>
        </PeekBands>
      </DockFrame>
    )
  const mark = marks[0]!
  const writeContext = () =>
    navigate('/context/new', {
      // Only an owner of its domain or an admin links what they write to it, so publishing closes it.
      gap: mark.canManage ? `gap:${mark.id}` : undefined,
      metric: mark.metrics[0],
      about: mark.values[0]?.name,
    })
  const setAside = async () => {
    try {
      const done = await write('decideCard', { card: `gap:${mark.id}`, outcome: 'Closed' })
      closeDock()
      undo.offer('Closed', done.undo, {
        description: 'Agents keep saying honestly that nothing is written down.',
      })
    } catch (error) {
      toast.error("Couldn't close it", {
        description: error instanceof Error ? error.message : undefined,
      })
    }
  }
  const names = mark.areaIds.map((a) => domains[a]?.name ?? a)
  return (
    <DockFrame
      title={title}
      quietTitle
      footer={
        <>
          {mark.canManage && (
            <Button variant="outline" onClick={() => void setAside()}>
              Not something we write down
            </Button>
          )}
          <Button onClick={writeContext}>
            <PlusIcon data-icon="inline-start" />
            Write context
          </Button>
        </>
      }
    >
      <PeekBands>
        <PeekBand first>
          <PeekTitle>{mark.title}</PeekTitle>
          <PeekAttention icon={MessageCircleQuestionMarkIcon}>
            <b className="font-semibold">Nothing is written for this yet.</b> Agents last asked on{' '}
            {dayMonthYear(mark.day)}.
          </PeekAttention>
        </PeekBand>
        <PeekBand label="What agents asked about">
          <PeekFacts>
            <PeekFact icon={MessageCircleQuestionMarkIcon}>
              Asked <b>{timesWords(mark, minimumCount).toLowerCase()}</b>
            </PeekFact>
            {(mark.metrics.length > 0 || mark.values.length > 0) && (
              <PeekFact icon={SigmaIcon}>
                About <b>{[...mark.metrics, ...mark.values.map((v) => v.name)].join(', ')}</b>
              </PeekFact>
            )}
            {names.length > 0 && (
              <PeekFact icon={LayersIcon}>
                In <b>{names.join(', ')}</b>
              </PeekFact>
            )}
          </PeekFacts>
          <p className="mt-4 text-xs text-muted-foreground">
            Only what was asked about and the day are kept, never the question or who asked.
          </p>
        </PeekBand>
      </PeekBands>
    </DockFrame>
  )
}
