import * as React from 'react'
import { ListFilterIcon, SlidersHorizontalIcon } from '@/components/icons'
import { ClearButton } from '@/components/footnote/clear-button'
import { barButton } from '@/components/footnote/list'
import { useFilterBar } from '@/components/obs/filter-bar'
import type { SourceRead, SourceWords, ValueSource } from '@/components/obs/filter-picker'
import { Button } from '@/components/ui/button'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from '@/components/ui/sheet'
import { useIsMobile } from '@/hooks/use-mobile'
import { useReducedMotion } from '@/hooks/use-reduced-motion'
import type { InboxRow } from '@/lib/inbox-rows'
import { inboxFacet, kindWords, viewRowsOf, WAITED_WORDS, type Waited } from '@/lib/inbox-view'
import { byPointer, moveRows, type Press } from '@/lib/list-motion'
import { displayTo, INBOX_VIEW, usualDisplay, viewFrom, type InboxDisplay } from '@/lib/list-view'
import {
  chipsTo,
  INBOX_KIND_KEYS,
  WAITED_KEYS,
  type FieldKey,
  type FilterKey,
  type Filters,
} from '@/lib/obs-chips'
import { changeQuery, useRoute } from '@/lib/router'
import { todayMs } from '@/lib/today'
import { cn } from '@/lib/utils'
import type { DomainId } from '@/model/items'

// The Inbox's own Filter and Display, beside Needs me and All: loaded with the page but apart from
// its first draw, as Observability's chip bar and picker are a lazy part of every page that has
// them. Filter is Context's chip bar (components/obs/filter-bar.tsx) over the Inbox's fields, its
// domain, its kind and how long it has waited, with what each value would show; F opens it.
// Display groups and orders the list, and says how much a row shows. Both are kept in the address
// (lib/list-view.ts), so a reload, a link and Back keep them, and a change moves the rows on the
// screen to their new places (lib/list-motion.ts).

/** What the Filter counts: the cards in the Inbox, as the list is narrowed now. */
const cards = (n: number) => `${n.toLocaleString('en-GB')} ${n === 1 ? 'card' : 'cards'}`
const nothingSaid = () => ''
const INBOX_WORDS: SourceWords = {
  most: 'Most cards',
  said: (f) => cards(f.topics),
  dimension: () => ({ hint: '', said: '' }),
  allCounted: nothingSaid,
  anyValue: nothingSaid,
  noneCounted: '',
  uncounted: nothingSaid,
  uncountedHere: nothingSaid,
  nothing: (typed) => `Nothing matches “${typed}”.`,
  counted: nothingSaid,
  showMore: nothingSaid,
  noMatch: nothingSaid,
  noValue: nothingSaid,
}
const settled = <T,>(data: T | undefined): SourceRead<T> => ({
  data,
  isPending: false,
  isFetching: false,
  isError: false,
  refetch: () => undefined,
})
/** The Inbox's picker has its fields alone: no dimensions, and no values in them to search. */
const INBOX_SOURCE: ValueSource = {
  dimensions: false,
  useDimensions: () => settled({ dimensions: [] }),
  useValues: () => ({
    ...settled(undefined),
    hasNextPage: false,
    isFetchingNextPage: false,
    fetchNextPage: () => undefined,
  }),
  useSearch: () => settled({ groups: [], notAsked: 0 }),
  words: INBOX_WORDS,
}

/** A value as the Inbox's chips say it. */
export const inboxValueWords = (
  key: FilterKey,
  v: string,
  domainName: (id: DomainId) => string | undefined,
) =>
  key === 'domain'
    ? (domainName(v) ?? v)
    : key === 'card'
      ? kindWords(v)
      : key === 'waited'
        ? (WAITED_WORDS[v as Waited] ?? v)
        : v

export type ViewBarProps = {
  /** Needs me and All, first in the bar. */
  show: React.ReactNode
  /** The rows the chips count, before any chip: the tab's and the search's. */
  listed: readonly InboxRow[]
  /** Every row of the Inbox: the domains and kinds the picker lists. */
  all: readonly InboxRow[]
  domainOf: (r: InboxRow) => DomainId | undefined
  domainName: (id: DomainId) => string | undefined
  /** Words typed in the picker search the Inbox. */
  onSearch: (text: string) => void
  /** Clear all: the chips and the search. */
  onClearAll: () => void
}

export default function InboxViewBar({
  show,
  listed,
  all,
  domainOf,
  domainName,
  onSearch,
  onClearAll,
}: ViewBarProps) {
  const reduced = useReducedMotion()
  // The view in the address (lib/list-view.ts): its chips and Display's choices.
  const { query } = useRoute()
  const address = query.toString()
  const { chips, display } = React.useMemo(
    () => viewFrom(INBOX_VIEW, new URLSearchParams(address)),
    [address],
  )
  const onChips = (next: Filters) => void changeQuery(chipsTo(next, query, INBOX_VIEW.fields))
  const onDisplay = (change: Partial<InboxDisplay>) =>
    void changeQuery(displayTo(INBOX_VIEW, change))
  // On a phone Filter and Display are sheets over the list, so what they change there changes at
  // once: rows moving behind a sheet would draw their pictures over it.
  const sheet = useIsMobile()
  const button = React.useRef<HTMLButtonElement>(null)
  const box = React.useRef<HTMLDivElement>(null)
  const words = (key: FilterKey, v: string) => inboxValueWords(key, v, domainName)
  // What the picker lists and counts: the domains A to Z and the kinds in the order of need that
  // the Inbox holds, each counted over the tab's and the search's rows.
  const every = viewRowsOf(all, domainOf, todayMs())
  const rows = viewRowsOf(listed, domainOf, todayMs())
  const domains = [...new Set(every.flatMap((r) => (r.domain ? [r.domain] : [])))].sort((a, b) =>
    (domainName(a) ?? a).localeCompare(domainName(b) ?? b),
  )
  const kinds = INBOX_KIND_KEYS.filter((k) => every.some((r) => r.kind === k))
  const bar = useFilterBar(
    {
      chips,
      onChange: (next, _said, instant) =>
        moveRows(() => onChips(next), reduced || sheet || !!instant),
      fields: [
        { key: 'domain', values: domains },
        { key: 'card', values: kinds },
        { key: 'waited', values: [...WAITED_KEYS] },
      ],
      facet: (key: FieldKey) =>
        inboxFacet(
          rows,
          chips,
          key,
          key === 'domain' ? domains : key === 'card' ? kinds : WAITED_KEYS,
        ),
      words,
      source: INBOX_SOURCE,
      onSearch,
      onClearAll,
      // Shift and Esc clear the search with the chips, the page's own.
      keys: ['f'],
      clearKeys: false,
    },
    { button, box },
  )
  const change = (next: Partial<InboxDisplay>, press?: Press) =>
    moveRows(() => onDisplay(next), reduced || sheet || !byPointer(press))
  return (
    <>
      <div className="col-span-full mt-3 flex min-w-0 items-center gap-1">
        {show}
        <span className="ml-auto flex shrink-0 items-center gap-1">
          <Button
            ref={button}
            {...bar.button}
            variant="ghost"
            className={cn(barButton, chips.length > 0 && 'bg-muted text-foreground')}
          >
            <ListFilterIcon />
            Filter
            {chips.length > 0 && <span className="tabular-nums">{chips.length}</span>}
          </Button>
          <DisplayButton display={display} sheet={sheet} onChange={change} />
        </span>
      </div>
      {bar.picker}
      {bar.said}
      {chips.length > 0 && (
        <div ref={box} className="col-span-full mt-2 flex flex-wrap items-center gap-1.5">
          {bar.chips}
          {chips.length > 1 && (
            <ClearButton
              variant="ghost"
              className="ml-auto text-muted-foreground"
              tip="Clear the filters and the search"
              onClick={bar.clearAll}
            >
              Clear all
            </ClearButton>
          )}
        </div>
      )}
    </>
  )
}

/** Display's choices, each said as the list will be shown. */
const CHOICES = [
  {
    param: 'group',
    label: 'Group by',
    options: [
      { value: 'kind', label: 'Kind' },
      { value: 'domain', label: 'Domain' },
      { value: 'waited', label: 'Waiting' },
      { value: 'none', label: 'None' },
    ],
  },
  {
    param: 'sort',
    label: 'Order',
    options: [
      { value: 'need', label: 'By need' },
      { value: 'oldest', label: 'Oldest first' },
      { value: 'newest', label: 'Newest first' },
    ],
  },
  {
    param: 'rows',
    label: 'Rows',
    options: [
      { value: 'fit', label: 'By width' },
      { value: 'one', label: 'One line' },
      { value: 'two', label: 'Two lines' },
    ],
  },
  {
    param: 'time',
    label: 'Each row says',
    options: [
      { value: 'came', label: 'When it came' },
      { value: 'waited', label: 'How long it waited' },
    ],
  },
] as const satisfies {
  param: keyof InboxDisplay
  label: string
  options: { value: string; label: string }[]
}[]

/** Display: how the list is grouped and ordered, and how much each row shows. */
function DisplayButton({
  display,
  sheet,
  onChange,
}: {
  display: InboxDisplay
  sheet: boolean
  onChange: (change: Partial<InboxDisplay>, press?: Press) => void
}) {
  const [open, setOpen] = React.useState(false)
  const usual = usualDisplay(INBOX_VIEW, display)
  const trigger = (
    <Button
      variant="ghost"
      className={cn(barButton, !usual && 'bg-muted text-foreground')}
      aria-label={usual ? 'Display' : 'Display, changed'}
    />
  )
  const body = (
    <div className="flex flex-col gap-2">
      {CHOICES.map((c) => (
        <div key={c.param} className="flex items-center justify-between gap-3">
          <span className="text-sm text-muted-foreground">{c.label}</span>
          <Select
            items={[...c.options]}
            value={display[c.param] as string}
            onValueChange={(v, e) => v && onChange({ [c.param]: v }, e.event)}
          >
            <SelectTrigger size="sm" aria-label={c.label} className="w-44 pointer-coarse:h-11">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectGroup>
                {c.options.map((o) => (
                  <SelectItem key={o.value} value={o.value}>
                    {o.label}
                  </SelectItem>
                ))}
              </SelectGroup>
            </SelectContent>
          </Select>
        </div>
      ))}
      <div className="mt-1 flex items-center justify-end border-t pt-2">
        <Button
          variant="ghost"
          className="text-muted-foreground"
          disabled={usual}
          onClick={(e) =>
            onChange(
              Object.fromEntries(
                Object.entries(INBOX_VIEW.display).map(([p, values]) => [p, values[0]]),
              ),
              e,
            )
          }
        >
          Show as it comes
        </Button>
      </div>
    </div>
  )
  const label = (
    <>
      <SlidersHorizontalIcon />
      Display
    </>
  )
  if (sheet)
    return (
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetTrigger render={trigger}>{label}</SheetTrigger>
        <SheetContent side="bottom" className="max-h-bottom-sheet gap-0 pb-safe">
          <SheetHeader className="pb-2">
            <SheetTitle>Display</SheetTitle>
            <SheetDescription className="sr-only">
              How the Inbox is grouped and ordered, and how much each row shows.
            </SheetDescription>
          </SheetHeader>
          <div className="min-h-0 overflow-y-auto px-4 pb-4">{body}</div>
        </SheetContent>
      </Sheet>
    )
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger render={trigger}>{label}</PopoverTrigger>
      <PopoverContent align="end" aria-label="Display" className="w-80 p-3">
        {body}
      </PopoverContent>
    </Popover>
  )
}

/**
 * Under a list the chips narrow: what the chips and the search left empty, with the way to clear
 * them; or, since a view only narrows, how many cards need the person outside the filters, with
 * the way to them, so a filter never hides work without saying so.
 */
export function ViewNote({
  search,
  outside,
  onClear,
}: {
  search?: string
  outside?: number
  onClear: () => void
}) {
  if (outside)
    return (
      <p className="px-6 py-4 text-sm text-muted-foreground">
        {outside === 1 ? 'One more card needs' : `${outside} more cards need`} you outside these
        filters.{' '}
        <button
          type="button"
          className="font-medium text-foreground underline underline-offset-4"
          onClick={onClear}
        >
          Show {outside === 1 ? 'it' : 'them'}
        </button>
      </p>
    )
  return (
    <div className="px-6 py-4 text-sm text-muted-foreground">
      <p>
        {search
          ? `No cards match “${search}” with these filters.`
          : 'No cards match these filters.'}
      </p>
      <ClearButton variant="outline" className="mt-3" onClick={onClear}>
        Clear search and filters
      </ClearButton>
    </div>
  )
}
