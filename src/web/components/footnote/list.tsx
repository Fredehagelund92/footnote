import * as React from 'react'
import {
  ArrowDownIcon,
  ArrowUpDownIcon,
  ArrowUpIcon,
  ChevronDownIcon,
  ChevronRightIcon,
  ChevronUpIcon,
  EllipsisIcon,
  LinkIcon,
  PlusIcon,
  SearchIcon,
  SquareArrowOutUpRightIcon,
  XIcon,
} from '@/components/icons'
import { toast } from '@/lib/toast'
import { openFromRow, type DockKind } from '@/lib/dock'
import { FILTER_FIELD } from '@/lib/clear-filters'
import { useListOrder, words } from '@/lib/list'
import type { Press } from '@/lib/list-motion'
import { navigate } from '@/lib/router'
import { flips, startOf, wayOf, type Dir, type SortKey, type Sorting } from '@/lib/sort'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { ClearButton } from '@/components/footnote/clear-button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Input } from '@/components/ui/input'
import { Kbd } from '@/components/ui/kbd'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import type { Status } from '@/model/items'

// The parts the Context and Definitions lists share, drawn the way the Footnote app draws its list and
// Efferd its tables: a quiet filter bar, a thin header row, rows of one line at one density, plain
// text and glyphs instead of pills, and a cursor the keyboard moves.

/** The filter bar: 40 high, 28px controls in muted text, wrapping on a phone. */
export function ListBar({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-10 shrink-0 flex-wrap items-center gap-1 border-b px-4 py-1.5 md:px-6">
      {children}
    </div>
  )
}

/** A control in the bar. */
export const barButton = 'text-muted-foreground hover:text-foreground aria-expanded:text-foreground'

/** The Group control in both Context views: its word always shows, at one width, so the controls
 *  after it stay put when the view changes. */
export const barGroup = 'min-w-28 justify-start'

export function BarSpacer({ children }: { children?: React.ReactNode }) {
  return (
    <div className="flex min-w-0 flex-1 items-center justify-end gap-2 @max-2xl/main:order-last @max-2xl/main:basis-full">
      {children}
    </div>
  )
}

export function SearchField({
  value,
  onChange,
  placeholder,
}: {
  value: string
  onChange: (v: string) => void
  placeholder: string
}) {
  const ref = React.useRef<HTMLInputElement>(null)
  // "/" jumps to the search field, as in the Footnote app.
  React.useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement
      if (e.key === '/' && !t.closest('input, textarea, [contenteditable=true]')) {
        e.preventDefault()
        ref.current?.focus()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])
  return (
    <div className="relative w-full max-w-80 min-w-0 @max-2xl/main:max-w-none">
      <SearchIcon
        className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground"
        aria-hidden
      />
      <Input
        ref={ref}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => {
          // Escape clears the field, then leaves it; Down goes to the first row. Shift and Escape
          // is the page's: it clears the filters too.
          if (e.key === 'Escape' && !e.shiftKey) {
            e.stopPropagation()
            if (value) onChange('')
            else e.currentTarget.blur()
          }
          if (e.key === 'ArrowDown') {
            const first = document.querySelector<HTMLElement>('[data-row-open]')
            if (first) {
              e.preventDefault()
              first.focus()
            }
          }
        }}
        placeholder={placeholder}
        aria-label={placeholder}
        {...FILTER_FIELD}
        className="pr-8 pl-8 text-sm md:text-sm @max-2xl/main:h-11 @max-2xl/main:text-base pointer-coarse:h-11"
      />
      <Kbd className="pointer-events-none absolute top-1/2 right-1.5 -translate-y-1/2 max-md:hidden">
        /
      </Kbd>
    </div>
  )
}

export function Count({ children }: { children: React.ReactNode }) {
  return (
    <span
      aria-live="polite"
      className="min-w-34 shrink-0 pl-2 text-right text-xs whitespace-nowrap text-muted-foreground tabular-nums @max-5xl/main:sr-only"
    >
      {children}
    </span>
  )
}

/** A filter that is on, read as a sentence: "Domain is Sales", "Status is any of Live, Archived +1". */
export function FilterChip({
  field,
  values,
  onRemove,
}: {
  field: string
  /** None for a filter that is one sentence by itself ("In a conflict"). */
  values?: string[]
  onRemove: () => void
}) {
  const shown = values?.slice(0, 2).join(', ')
  const rest = (values?.length ?? 0) - 2
  const label = values
    ? `${field} ${values.length > 1 ? 'is any of' : 'is'} ${values.join(', ')}`
    : field
  return (
    <span className="inline-flex h-6 max-w-full items-center gap-1 rounded-md border bg-background pr-0.5 pl-2 text-xs">
      <span className="truncate">
        {values ? (
          <>
            <span className="text-muted-foreground">
              {field} {values.length > 1 ? 'is any of' : 'is'}
            </span>{' '}
            {shown}
            {rest > 0 && <span className="text-muted-foreground"> +{rest}</span>}
          </>
        ) : (
          field
        )}
      </span>
      <button
        type="button"
        aria-label={`Remove the filter: ${label}`}
        className="relative grid size-5 shrink-0 place-items-center rounded-sm text-muted-foreground outline-none after:absolute after:-inset-3 hover:bg-muted hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50"
        onClick={onRemove}
      >
        <XIcon className="size-3" />
      </button>
    </span>
  )
}

/** A value in the filter menu: its label as the list draws it, and how many rows it would show. */
export function FilterValue({ children, count }: { children: React.ReactNode; count: number }) {
  return (
    <span className="flex w-full items-center gap-2">
      <span className="min-w-0 flex-1 truncate">{children}</span>
      <span className="text-xs text-muted-foreground tabular-nums">
        {count.toLocaleString('en-GB')}
      </span>
    </span>
  )
}

/** The row of filters that are on, under the bar, with Clear all from two. */
export function FilterRow({
  children,
  count,
  onClear,
}: {
  children: React.ReactNode
  count: number
  onClear: () => void
}) {
  if (!count) return null
  return (
    <div className="flex shrink-0 flex-wrap items-center gap-1.5 border-b px-4 py-1.5 md:px-6">
      {children}
      {count > 1 && (
        <ClearButton
          variant="ghost"
          className="text-muted-foreground"
          tip="Clear the filters and the search"
          onClick={onClear}
        >
          Clear all
        </ClearButton>
      )}
    </div>
  )
}

/** The words a search matched, in bold, as the Footnote app marks them. */
export function Highlight({ text, query }: { text: string; query: string }) {
  const ws = words(query)
  if (!ws.length) return <>{text}</>
  const re = new RegExp(
    `(^|[^\\p{L}\\p{N}])(${ws.map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})`,
    'giu',
  )
  const parts: React.ReactNode[] = []
  let last = 0
  for (const m of text.matchAll(re)) {
    const [, before = '', word = ''] = m
    const start = m.index + before.length
    parts.push(
      text.slice(last, start),
      <mark key={start} className="bg-transparent font-bold text-inherit">
        {word}
      </mark>,
    )
    last = start + word.length
  }
  parts.push(text.slice(last))
  return <>{parts}</>
}

/** A group's header row: collapsible, with its count. */
export function GroupRow({
  label,
  detail,
  open,
  onToggle,
  colSpan,
  ...row
}: {
  label: string
  detail: string
  open: boolean
  onToggle: () => void
  colSpan: number
} & Omit<React.ComponentProps<'tr'>, 'children' | 'className'>) {
  return (
    <tr {...row} className="border-b bg-muted/40">
      <td colSpan={colSpan} className="h-8 p-0">
        <button
          type="button"
          aria-expanded={open}
          onClick={onToggle}
          className="flex h-8 w-full items-center gap-1.5 px-4 text-left text-xs font-medium outline-none hover:bg-muted focus-visible:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:ring-inset md:px-6"
        >
          {open ? (
            <ChevronDownIcon className="size-3.5 text-muted-foreground" aria-hidden />
          ) : (
            <ChevronRightIcon className="size-3.5 text-muted-foreground" aria-hidden />
          )}
          {label}
          <span className="font-normal text-muted-foreground tabular-nums">{detail}</span>
        </button>
      </td>
    </tr>
  )
}

/** The row's own menu, shown on hover or focus: open the page, copy its link. */
export function RowMenu({
  title,
  page,
  link,
  extra,
}: {
  title: string
  page: string
  link: string
  extra?: { label: string; icon: React.ReactNode; onSelect: () => void }[]
}) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button
            variant="ghost"
            size="icon"
            aria-label={`More for ${title}`}
            className="text-muted-foreground opacity-0 group-hover/row:opacity-100 group-has-[:focus-visible]/row:opacity-100 focus-visible:opacity-100 aria-expanded:opacity-100 [@media(hover:none)]:opacity-100"
            onClick={(e) => e.stopPropagation()}
          />
        }
      >
        <EllipsisIcon />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-44" onClick={(e) => e.stopPropagation()}>
        <DropdownMenuItem onClick={() => navigate(page)}>
          <SquareArrowOutUpRightIcon />
          Open the page
        </DropdownMenuItem>
        {extra?.map((x) => (
          <DropdownMenuItem key={x.label} onClick={x.onSelect}>
            {x.icon}
            {x.label}
          </DropdownMenuItem>
        ))}
        <DropdownMenuItem
          onClick={() => {
            navigator.clipboard?.writeText(link).catch(() => undefined)
            toast('Link copied')
          }}
        >
          <LinkIcon />
          Copy link
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

/** The quiet last row that adds one more. */
export function AddRow({
  label,
  onClick,
  colSpan,
}: {
  label: string
  onClick: () => void
  colSpan: number
}) {
  return (
    <tr className="border-b">
      <td colSpan={colSpan} className="p-0">
        <button
          type="button"
          onClick={onClick}
          className="flex h-9 w-full items-center gap-2 px-4 text-left text-sm text-muted-foreground outline-none hover:bg-muted/50 hover:text-foreground focus-visible:bg-muted md:px-6"
        >
          <PlusIcon className="size-4" aria-hidden />
          {label}
        </button>
      </td>
    </tr>
  )
}

/**
 * "3 of 17" with Previous and Next, in the peek's header, while its list is on screen. J and K are
 * the list's own keys (lib/list.ts), which work from inside the peek too.
 */
export function DockStepper({ list, kind, id }: { list: string; kind: DockKind; id: string }) {
  const order = useListOrder(list)
  const at = order?.indexOf(id) ?? -1
  // The next row opens in the peek, which keeps the focus.
  const onGo = (next: string) => openFromRow(kind, next, undefined, { replace: true })
  if (!order || at < 0) return null
  return (
    <span className="flex items-center gap-0.5">
      <Tooltip>
        <TooltipTrigger
          render={
            <Button
              variant="ghost"
              size="icon"
              aria-label="Previous"
              disabled={at === 0}
              onClick={() => onGo(order[at - 1]!)}
            />
          }
        >
          <ChevronUpIcon />
        </TooltipTrigger>
        <TooltipContent>
          Previous <Kbd>K</Kbd>
        </TooltipContent>
      </Tooltip>
      <Tooltip>
        <TooltipTrigger
          render={
            <Button
              variant="ghost"
              size="icon"
              aria-label="Next"
              disabled={at === order.length - 1}
              onClick={() => onGo(order[at + 1]!)}
            />
          }
        >
          <ChevronDownIcon />
        </TooltipTrigger>
        <TooltipContent>
          Next <Kbd>J</Kbd>
        </TooltipContent>
      </Tooltip>
    </span>
  )
}

/**
 * The header row's cell look: 36 high like the Footnote app's, 12px medium muted labels on a faint
 * muted band, and a hairline a touch stronger than the rows' drawn as an inset shadow, so it stays
 * when the header sticks while scrolling (a collapsed border would not).
 */
export const thClass =
  'h-9 bg-band px-3 text-left align-middle text-xs font-medium whitespace-nowrap text-muted-foreground shadow-[inset_0_-1px_0_color-mix(in_oklab,var(--border),var(--foreground)_14%)]'

/** A header cell. */
export function Th({ className, ...th }: React.ComponentProps<'th'>) {
  return <th {...th} className={cn(thClass, className)} />
}

const DirArrow = ({ dir, className }: { dir: Dir; className?: string }) => {
  const Arrow = dir === 'asc' ? ArrowUpIcon : ArrowDownIcon
  return <Arrow aria-hidden className={cn('size-3', className)} />
}

/**
 * A header that sorts. The sorted column says its direction with an arrow and `aria-sort`; a second
 * click flips it. Another column shows the way it would start on hover and focus.
 */
export function SortTh<K extends string>({
  keys,
  sorting,
  by,
  onSort,
  className,
  tip,
}: {
  keys: Record<K, SortKey>
  sorting: Sorting<K>
  by: K
  /** The press that sorted: the keyboard's click counts none, so it stays instant. */
  onSort: (key: K, press?: Press) => void
  className?: string
  tip?: string
}) {
  const on = sorting.key === by
  const dir = on ? sorting.dir : keys[by].first
  return (
    <th
      className={cn(thClass, className)}
      aria-sort={on ? (dir === 'asc' ? 'ascending' : 'descending') : undefined}
    >
      <button
        type="button"
        title={tip}
        onClick={(e) => onSort(by, e)}
        className={cn(
          'group/sort -mx-1.5 inline-flex h-6 items-center gap-1 rounded-md px-1.5 outline-none hover:bg-muted hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50',
          on && 'text-foreground',
        )}
      >
        {keys[by].label}
        <DirArrow
          dir={dir}
          className={
            on
              ? 'opacity-90'
              : 'opacity-0 group-hover/sort:opacity-60 group-focus-visible/sort:opacity-60'
          }
        />
      </button>
    </th>
  )
}

/** The sort menu's rows: the keys, then the two ways of the chosen key when it has two. */
export function SortChoices<K extends string>({
  keys,
  sorting,
  onSort,
  shown,
}: {
  keys: Record<K, SortKey>
  sorting: Sorting<K>
  onSort: (s: Sorting<K>, press?: Press) => void
  shown?: K[]
}) {
  const key = keys[sorting.key]
  const other: Dir = key.first === 'asc' ? 'desc' : 'asc'
  return (
    <>
      <DropdownMenuGroup>
        <DropdownMenuLabel>Sort by</DropdownMenuLabel>
        <DropdownMenuRadioGroup
          value={sorting.key}
          onValueChange={(v, d) => onSort(startOf(keys, v as K), d.event)}
        >
          {(shown ?? (Object.keys(keys) as K[])).map((k) => (
            <DropdownMenuRadioItem key={k} value={k}>
              <span className="flex w-full justify-between gap-3">
                {keys[k].label}
                <span className="text-xs text-muted-foreground">
                  {wayOf(keys, k === sorting.key ? sorting : startOf(keys, k))}
                </span>
              </span>
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuGroup>
      {flips(key) && (
        <>
          <DropdownMenuSeparator />
          <DropdownMenuGroup>
            <DropdownMenuLabel>Direction</DropdownMenuLabel>
            <DropdownMenuRadioGroup
              value={sorting.dir}
              onValueChange={(v, d) => onSort({ key: sorting.key, dir: v as Dir }, d.event)}
            >
              {[key.first, other].map((d) => (
                <DropdownMenuRadioItem key={d} value={d}>
                  <span className="flex w-full items-center justify-between gap-3">
                    {key.ways[d]}
                    <DirArrow dir={d} className="text-muted-foreground" />
                  </span>
                </DropdownMenuRadioItem>
              ))}
            </DropdownMenuRadioGroup>
          </DropdownMenuGroup>
        </>
      )}
    </>
  )
}

/**
 * The bar's Sort menu: the keys, each with its direction in words, then the two ways of the chosen
 * key when it has two. The button names the key and shows the direction as an arrow.
 */
export function SortMenu<K extends string>({
  keys,
  sorting,
  onSort,
  shown,
  narrow,
  className,
  triggerClassName,
}: {
  keys: Record<K, SortKey>
  sorting: Sorting<K>
  /** The press that sorted: the keyboard's click counts none, so it stays instant. */
  onSort: (s: Sorting<K>, press?: Press) => void
  /** The keys on offer now, in order; all of them when left out. */
  shown?: K[]
  /** The class that hides the words on a narrow list. */
  narrow?: string
  className?: string
  /** The class on the button, such as one that hides it on a phone. */
  triggerClassName?: string
}) {
  const key = keys[sorting.key]
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={<Button variant="ghost" className={cn(barButton, triggerClassName)} />}
      >
        <ArrowUpDownIcon />
        <span className={narrow}>Sort</span>
        <span className={cn('text-foreground', narrow)}>{key.label}</span>
        {flips(key) && (
          <>
            <DirArrow dir={sorting.dir} className={cn('text-foreground', narrow)} />
            <span className="sr-only">{wayOf(keys, sorting)}</span>
          </>
        )}
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className={className}>
        <SortChoices keys={keys} sorting={sorting} onSort={onSort} shown={shown} />
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

const dot: Record<Status, string> = {
  Draft: 'bg-transparent ring-1 ring-inset ring-off',
  Waiting: 'bg-transparent ring-1 ring-inset ring-ring',
  Live: 'bg-good',
  'Needs a recheck': 'bg-caution',
  Archived: 'bg-off',
}

const statusHint: Record<Status, string> = {
  Draft: "Draft: only you can see it, agents don't get it",
  Waiting: "Waiting for review: an owner of its domain decides, agents don't get it yet",
  Live: 'Live: agents get it',
  'Needs a recheck': 'Needs a recheck: its check date passed or a definition changed',
  Archived: 'Archived: agents no longer get it',
}

/**
 * A status as a small dot. As in the Footnote app, a calm status is the dot alone with its name in a
 * tooltip; one that asks for a look says it in words too.
 */
export function StatusDot({
  status,
  label,
  className,
}: {
  status: Status
  label?: boolean
  className?: string
}) {
  const calm = status === 'Live' && !label
  return (
    <span
      title={statusHint[status]}
      className={cn(
        'inline-flex items-center gap-1.5 whitespace-nowrap',
        status === 'Needs a recheck' ? 'text-foreground' : 'text-muted-foreground',
        className,
      )}
    >
      <span aria-hidden className={cn('size-2 shrink-0 rounded-full', dot[status])} />
      <span className={cn(calm && 'sr-only')}>
        {status === 'Waiting' ? 'Waiting for review' : status}
      </span>
    </span>
  )
}

/** The note dot for a definition Cube changed. */
export function ChangedDot() {
  return (
    <span
      aria-hidden
      className={cn(
        'inline-block size-1.5 shrink-0 rounded-full align-middle',
        dot['Needs a recheck'],
      )}
    />
  )
}
