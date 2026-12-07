import * as React from 'react'
import { keepPreviousData, useQueries, useQuery } from '@tanstack/react-query'
import type { ScopeHit, ScopeSearchInput } from '@/api/client'
import { scopeSearchQuery } from '@/api/queries'
import {
  CheckIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  CircleCheckIcon,
  ClockIcon,
  PlusIcon,
  SearchIcon,
  TriangleAlertIcon,
  XIcon,
} from '@/components/icons'
import { NameChips, withNames } from '@/components/footnote/name-chips'
import { lookOf, ScopeChip } from '@/components/footnote/scope-chips'
import { Button } from '@/components/ui/button'
import { Field, FieldDescription, FieldLabel } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { Kbd } from '@/components/ui/kbd'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from '@/components/ui/sheet'
import { useIsMobile } from '@/hooks/use-mobile'
import { useDebounced } from '@/lib/mentions'
import { anyValue, holds, termOfHit, termWords, toggleTerm } from '@/lib/scope'
import { href } from '@/lib/router'
import { cn } from '@/lib/utils'
import type { ScopeTerm } from '@/model/items'
import { normalizeName } from '@domain/normalize-name'
import { otherNames, valueKeyOf } from '@domain/values'

// "Applies to" (FR-107, FR-126): the item's metrics, dimensions and values as chips, and one picker
// that searches the vocabulary on the server. A dimension can hold thousands of values, so nothing
// lists them all: before anything is typed the picker offers the person's recent terms, the busiest
// metrics and the dimensions without their values; typing finds a few metrics and, per dimension,
// how many values match, the first few and the dimension itself as "any value". "All 2,400 values" searches inside one dimension, in a list that draws
// only the rows in view and reads them a page at a time. Arrows move, Enter adds or takes out,
// Right arrow opens a dimension, Backspace in the empty box leaves it, Esc closes.
//
// A value nobody has added yet is added where the item is written (values without figures, way A
// of the dimension values scout): inside a dimension a row under the list is always there, "New
// value in Channel", or "Add “Paid social” to Channel" while the words name none of its values
// exactly (Enter when nothing matches, Alt+Enter otherwise). Outside one, words that name nothing
// exactly end on "Add “x” as a new value…", which asks which dimension, each with a few of its
// values; words that find nothing at all ask that at once. Either opens a small form in the picker:
// the name, other names people say for it as chips, a word another value has already (with Choose
// for the name), and who publishes it. The value goes with the item to whoever publishes the item,
// and is published with it, other names and all.

/** Rows the service reads at a time inside one dimension. */
const PAGE = 50
/** The list's padding above its first row, in px (`pt-1`). */
const LIST_PADDING = 4
/** Rows drawn beyond the visible ones, so scrolling never shows a gap. */
const OVERSCAN = 6
/** Dimensions whose first values are read to show beside them, when the picker asks which one. */
const EXAMPLE_DIMENSIONS = 8
/** Values shown beside a dimension, as examples. */
const EXAMPLE_VALUES = 3

const count = (n: number, noun: string) =>
  `${n.toLocaleString('en-GB')} ${n === 1 ? noun : noun === 'match' ? 'matches' : `${noun}s`}`
const same = (a: string, b: string) => normalizeName(a) === normalizeName(b)
/** Whether a hit is what the words name exactly: its name, the other name they met, or its key. */
const namedBy = (hit: ScopeHit, words: string, key: string | null) =>
  hit.key === key || same(hit.name, words) || (!!hit.alias && same(hit.alias, words))

/**
 * Who publishes a value added in the picker: it goes with the item, so whoever publishes the item.
 * The writer, as an owner of its domain or an admin, or the person the item goes to.
 */
export type ValueAdds = { domain: string } & (
  { publishes: true; owns: boolean } | { publishes: false; to: string }
)
const whoLine = (adds: ValueAdds) =>
  adds.publishes
    ? `Published with your item. ${adds.owns ? `You own ${adds.domain}.` : `As an admin, you publish in ${adds.domain}.`}`
    : `Goes to ${adds.to || `the owners of ${adds.domain}`} with your item, and is published with it.`

type Row =
  | { id: string; type: 'term'; term: ScopeTerm; label: string; hint?: string }
  | { id: string; type: 'within'; dimension: ScopeHit; count: number; named: boolean }
  /** Adds the words to this dimension, through the form. */
  | { id: string; type: 'add'; dimension: ScopeHit; words: string; hint: string }
  /** "Add “x” as a new value…": asks which dimension. */
  | { id: string; type: 'new'; words: string }

/**
 * A value the words would add to a dimension, with the other names given for it, as "Applies to"
 * holds it; null for no key.
 */
function addedTerm(dimension: ScopeHit, words: string, aliases: string[] = []): ScopeTerm | null {
  const key = valueKeyOf(dimension.key, words)
  return key
    ? {
        key,
        kind: 'value',
        name: words,
        dimension: dimension.name,
        added: true,
        ...(aliases.length ? { aliases } : {}),
      }
    : null
}
/** Whether a value this item adds goes by the words: its name or another name it was given. */
const goesBy = (t: ScopeTerm, words: string) =>
  same(t.name, words) || !!t.aliases?.some((alias) => same(alias, words))
type Section = { id: string; heading?: string; count?: string; back?: boolean; rows: Row[] }

const termRow = (hit: ScopeHit, label = hit.name): Row => ({
  id: hit.key,
  type: 'term',
  term: termOfHit(hit),
  label,
  // A family is offered for its variants, which are never offered apart (FR-142).
  ...(hit.variants !== null
    ? {
        hint: `Family · ${hit.variants.toLocaleString('en-GB')} ${hit.variants === 1 ? 'variant' : 'variants'}`,
      }
    : hit.alias
      ? { hint: `also ${hit.alias}` }
      : {}),
})

/** A row's element id inside the list. */
const optionId = (list: string, row: string) => `${list}-${row.replace(/[^a-zA-Z0-9_-]/g, '-')}`

/**
 * The form a new value is added with, in the picker's place: its name, other names people say for
 * it, a word another value of the dimension has already, and who publishes it. The code in your
 * data is given on the dimension's page; its key reads as one already (`paid_social`).
 */
function NewValue({
  dimension,
  words,
  adds,
  added,
  onChoose,
  onAdd,
  onBack,
}: {
  dimension: ScopeHit
  words: string
  adds: ValueAdds
  /** The values this item adds already. */
  added: ScopeTerm[]
  onChoose: (hit: ScopeHit) => void
  onAdd: (term: ScopeTerm) => void
  onBack: () => void
}) {
  const id = React.useId()
  const [name, setName] = React.useState(words)
  const [aliases, setAliases] = React.useState<string[]>([])
  const [alias, setAlias] = React.useState('')
  const [tried, setTried] = React.useState(false)
  const typed = name.trim()
  const debounced = useDebounced(typed)
  const key = valueKeyOf(dimension.key, typed)
  const ours = added.filter((t) => t.dimension === dimension.name)
  // The words another value has: its name, another name of it, or the same key.
  const check = useQuery({
    ...scopeSearchQuery({ q: debounced, dimension: dimension.key, limit: 5 }),
    enabled: !!debounced,
  })
  const taken =
    typed && debounced === typed
      ? check.data?.groups[0]?.values.find((hit) => namedBy(hit, typed, key))
      : undefined
  const mine = typed ? ours.find((t) => t.key === key || goesBy(t, typed)) : undefined
  // The other names, with any still being typed, each checked as the name is.
  const others = otherNames(typed, withNames(aliases, alias))
  const typing = useDebounced(alias.trim())
  const checkedOthers = otherNames(typed, withNames(aliases, typing))
  const otherChecks = useQueries({
    queries: checkedOthers.map((word) =>
      scopeSearchQuery({ q: word, dimension: dimension.key, limit: 5 }),
    ),
  })
  const otherProblem = checkedOthers
    .map((word, i) => {
      const own = ours.find((t) => goesBy(t, word))
      if (own) return `“${word}” names ${own.name}, which this item adds already.`
      const hit = otherChecks[i]?.data?.groups[0]?.values.find((h) =>
        namedBy(h, word, valueKeyOf(dimension.key, word)),
      )
      if (!hit) return null
      return hit.alias && same(hit.alias, word) && !same(hit.name, word)
        ? `“${word}” is another name for ${hit.name}.`
        : `${dimension.name} has ${hit.name} already.`
    })
    .find(Boolean)
  const problem = !typed
    ? tried
      ? 'Write the value’s name.'
      : null
    : !key
      ? 'A name needs a letter or a digit.'
      : mine
        ? `This item adds ${mine.name} already.`
        : taken
          ? taken.alias && same(taken.alias, typed) && !same(taken.name, typed)
            ? `“${typed}” is another name for ${taken.name}.`
            : `${dimension.name} has ${taken.name} already.`
          : null

  const submit = (e: React.FormEvent) => {
    e.preventDefault()
    e.stopPropagation()
    setTried(true)
    // A name still in the box when the form is sent is one of them too.
    const term = addedTerm(dimension, typed, others)
    if (!problem && !otherProblem && term) onAdd(term)
  }
  const Who = adds.publishes ? CircleCheckIcon : ClockIcon

  return (
    <form
      aria-labelledby={`${id}-title`}
      onSubmit={submit}
      onKeyDown={(e) => {
        if (e.key !== 'Escape') return
        e.preventDefault()
        e.stopPropagation()
        onBack()
      }}
      className="flex flex-col gap-3 p-3"
    >
      <button
        type="button"
        onClick={onBack}
        className="-ml-2 flex h-8 w-fit items-center gap-1.5 rounded-sm px-2 text-sm font-medium outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50 [&_svg]:size-4"
      >
        <ChevronLeftIcon aria-hidden />
        <span id={`${id}-title`}>New value in {dimension.name}</span>
      </button>
      <Field>
        <FieldLabel htmlFor={`${id}-name`}>Name</FieldLabel>
        <Input
          id={`${id}-name`}
          autoFocus
          autoComplete="off"
          spellCheck={false}
          value={name}
          aria-invalid={!!problem || undefined}
          aria-describedby={problem ? `${id}-problem` : undefined}
          onChange={(e) => setName(e.target.value)}
        />
        {problem && (
          <p
            id={`${id}-problem`}
            className="flex items-start gap-1.5 text-xs text-destructive [&>svg]:mt-0.5 [&>svg]:size-3 [&>svg]:shrink-0"
          >
            <TriangleAlertIcon aria-hidden />
            <span>
              {problem}
              {taken && !mine && (
                <>
                  {' '}
                  <button
                    type="button"
                    onClick={() => onChoose(taken)}
                    className="font-medium text-primary underline-offset-4 outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/50"
                  >
                    Choose {taken.name}
                  </button>
                </>
              )}
            </span>
          </p>
        )}
      </Field>
      <Field>
        <FieldLabel htmlFor={`${id}-aliases`}>
          Also called <span className="font-normal text-muted-foreground">optional</span>
        </FieldLabel>
        <NameChips
          id={`${id}-aliases`}
          names={aliases}
          text={alias}
          onNames={setAliases}
          onText={setAlias}
          describedBy={`${id}-aliases-help`}
          placeholder="Other words people say"
          invalid={!!otherProblem}
        />
        {otherProblem ? (
          <p
            id={`${id}-aliases-help`}
            className="flex items-start gap-1.5 text-xs text-destructive [&>svg]:mt-0.5 [&>svg]:size-3 [&>svg]:shrink-0"
          >
            <TriangleAlertIcon aria-hidden />
            <span>{otherProblem}</span>
          </p>
        ) : (
          <FieldDescription id={`${id}-aliases-help`} className="text-xs">
            Words people say for it. A comma or Enter adds one.
          </FieldDescription>
        )}
      </Field>
      <p className="flex items-start gap-1.5 text-xs text-muted-foreground [&>svg]:mt-0.5 [&>svg]:size-3 [&>svg]:shrink-0">
        <Who aria-hidden />
        <span>{whoLine(adds)}</span>
      </p>
      <div className="flex justify-end gap-2">
        <Button type="button" variant="ghost" onClick={onBack}>
          Cancel
        </Button>
        <Button type="submit" disabled={!typed || !!problem || !!otherProblem}>
          Add to {dimension.name}
        </Button>
      </div>
    </form>
  )
}

/**
 * The picker itself: the search box and its list. `value` is what is chosen; `onToggle` adds or
 * takes out one term.
 */
function ScopePicker({
  label,
  value,
  onToggle,
  announcement,
  inputRef,
  adds,
  nothingPublished,
  metrics,
}: {
  label: string
  value: ScopeTerm[]
  onToggle: (t: ScopeTerm) => void
  announcement: string
  inputRef: React.RefObject<HTMLInputElement | null>
  adds: ValueAdds
  nothingPublished?: boolean
  metrics: boolean
}) {
  const ids = React.useId()
  const listId = `${ids}-list`
  const footId = `${listId}-new`
  const listRef = React.useRef<HTMLDivElement>(null)
  const mobile = useIsMobile()
  const rowHeight = mobile ? 44 : 40
  const [query, setQuery] = React.useState('')
  const [within, setWithin] = React.useState<ScopeHit | null>(null)
  // "Add “x” as a new value…" asks which dimension; then the form adds it.
  const [picking, setPicking] = React.useState<string | null>(null)
  const [form, setForm] = React.useState<{ dimension: ScopeHit; words: string } | null>(null)
  const [active, setActive] = React.useState(0)
  const [scrollTop, setScrollTop] = React.useState(0)
  const [viewport, setViewport] = React.useState(288)
  const [spoken, setSpoken] = React.useState('')
  const debounced = useDebounced(query.trim())
  // Clearing the words takes effect at once; only typing waits.
  const q = query.trim() ? debounced : ''
  const typed = query.trim()
  const added = value.filter((t) => t.added)

  // Outside a dimension: recent terms, or what the words find.
  const found = useQuery({
    ...scopeSearchQuery({ q }),
    enabled: !within,
    placeholderData: keepPreviousData,
  })
  // The dimensions, as the picker opens on them: what a new value may be added to.
  const opening = useQuery({ ...scopeSearchQuery({ q: '' }), enabled: !within && !!q })
  // A driver names its metrics in what it moves, so its picker offers dimensions and values only.
  const result = React.useMemo(() => {
    const read = within ? undefined : found.data
    return !read || metrics
      ? read
      : { ...read, metrics: [], recent: read.recent.filter((hit) => hit.kind !== 'metric') }
  }, [within, found.data, metrics])
  // The answer for these very words is in.
  const settled = !within && !!q && q === typed && !!result && !found.isFetching
  const nothing = settled && !result.metrics.length && !result.groups.length
  // Words that name a metric, a dimension or a value exactly offer no new value.
  const exactly =
    settled &&
    (result.metrics.some((hit) => namedBy(hit, typed, null)) ||
      result.groups.some(
        (g) =>
          namedBy(g.dimension, typed, null) ||
          g.values.some((hit) => namedBy(hit, typed, valueKeyOf(g.dimension.key, typed))),
      ) ||
      added.some((t) => same(t.name, typed)))
  // A few values of each dimension a new value may go to, so the right one is plain to see.
  const offered = picking !== null || nothing ? (opening.data?.groups ?? []) : []
  const sampled = offered.filter((g) => g.count > 0).slice(0, EXAMPLE_DIMENSIONS)
  const examples = useQueries({
    queries: sampled.map((g) =>
      scopeSearchQuery({ q: '', dimension: g.dimension.key, limit: EXAMPLE_VALUES }),
    ),
  })
  const exampleOf = (group: { dimension: ScopeHit; count: number }) => {
    if (!group.count) return 'No values yet'
    const first =
      examples[sampled.findIndex((g) => g.dimension.key === group.dimension.key)]?.data?.groups[0]
        ?.values
    return first?.length
      ? `${first.map((hit) => hit.name).join(', ')}${group.count > first.length ? '…' : ''}`
      : count(group.count, 'value')
  }
  const addRows = (words: string): Row[] =>
    valueKeyOf('dim:x', words)
      ? // A dimension this item adds the words to already is not offered again.
        offered
          .filter((g) => !added.some((t) => t.key === valueKeyOf(g.dimension.key, words)))
          .map((group) => ({
            id: `add:${group.dimension.key}`,
            type: 'add',
            dimension: group.dimension,
            words,
            hint: exampleOf(group),
          }))
      : []

  const sections: Section[] = []
  if (picking !== null)
    sections.push({
      id: 'pick',
      heading: `Add “${picking}” to which dimension?`,
      back: true,
      rows: addRows(picking),
    })
  else {
    if (result && !q && result.recent.length)
      sections.push({ id: 'recent', heading: 'Recent', rows: result.recent.map((h) => termRow(h)) })
    // The metrics and the dimensions come with words and without: before any, the busiest metrics
    // and each dimension with a count, so the box never opens on nothing.
    if (result) {
      if (result.metrics.length)
        sections.push({
          id: 'metrics',
          heading: 'Metrics',
          rows: result.metrics.map((h) => termRow(h)),
        })
      for (const group of result.groups) {
        const any = termRow(group.dimension, anyValue(group.dimension.name))
        const values = group.values.map((h) => termRow(h))
        // Words that name the dimension offer "any value" first; words that found values offer them first.
        const rows = group.named ? [any, ...values] : [...values, any]
        if (group.count > group.values.length)
          rows.push({
            id: `within:${group.dimension.key}`,
            type: 'within',
            dimension: group.dimension,
            count: group.count,
            named: group.named,
          })
        sections.push({
          id: group.dimension.key,
          heading: group.dimension.name,
          count: count(group.count, group.named ? 'value' : 'match'),
          rows,
        })
      }
    }
    if (nothing && offered.length)
      sections.push({
        id: 'add',
        heading: `Nothing is called “${typed}”. Add it as a new value of`,
        rows: addRows(typed),
      })
    else if (settled && !nothing && !exactly && valueKeyOf('dim:x', typed))
      sections.push({ id: 'new', rows: [{ id: 'new', type: 'new', words: typed }] })
  }
  const flat = sections.flatMap((s) => s.rows)

  // Inside a dimension: the values this item adds to it first, then the rows in view, a page at a
  // time. The row under the list that adds a new value comes last, at `total`.
  const fresh = within
    ? added.filter(
        (t) =>
          t.dimension === within.name &&
          (!typed || normalizeName(t.name).includes(normalizeName(typed))),
      )
    : []
  const lead = fresh.length
  const pageInput = (page: number): ScopeSearchInput => ({
    q,
    dimension: within?.key,
    limit: PAGE,
    ...(page ? { cursor: String(page * PAGE) } : {}),
  })
  const first = Math.max(0, Math.floor(scrollTop / rowHeight) - OVERSCAN)
  const last = Math.floor((scrollTop + viewport) / rowHeight) + OVERSCAN
  const pageNumbers = [
    ...new Set([0, first, last, active].map((i) => Math.floor(Math.max(0, i - lead) / PAGE))),
  ]
  const pages = useQueries({
    queries: pageNumbers.map((page) => ({
      ...scopeSearchQuery(pageInput(page)),
      enabled: !!within,
      placeholderData: page === 0 ? keepPreviousData : undefined,
    })),
  })
  const pageOf = (page: number) => pages[pageNumbers.indexOf(page)]?.data?.groups[0]
  const total = within ? lead + (pageOf(0)?.count ?? 0) : flat.length
  /** The value at a row of the list, past the ones this item adds. */
  const valueAt = (i: number) =>
    i < lead ? undefined : pageOf(Math.floor((i - lead) / PAGE))?.values[(i - lead) % PAGE]
  const current = Math.min(active, within ? total : Math.max(0, total - 1))
  // A read is open while one is on its way, and while the last letters wait to be sent: "Nothing
  // called" is only said once the answer for these very letters is in.
  const waiting = typed !== '' && typed !== debounced
  const loading = within
    ? pages[0]?.isPending || pages[0]?.isFetching || waiting
    : found.isPending || found.isFetching || waiting
  // Inside a dimension, whether the words name one of its values exactly, as written or another
  // name: then the row under the list adds some other value.
  const typedKey = within && typed ? valueKeyOf(within.key, typed) : null
  const named =
    !!within &&
    !!typed &&
    (fresh.some((t) => t.key === typedKey || same(t.name, typed)) ||
      (pageOf(0)?.values ?? []).some((hit) => namedBy(hit, typed, typedKey)))
  // Said once the answer for these very letters is in: a value is not new while it is still being read.
  const newWords = typed && !loading && !named && valueKeyOf('dim:x', typed) ? typed : ''

  React.useLayoutEffect(() => {
    const list = listRef.current
    if (!list) return
    const measure = () => setViewport(list.clientHeight || 288)
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(list)
    return () => observer.disconnect()
  }, [within, form])
  // Back from the form, the search box has the focus again.
  React.useEffect(() => {
    if (!form) inputRef.current?.focus()
  }, [form, inputRef])

  /** Moves the active row, from the keys, and keeps it in view. */
  const moveTo = (i: number) => {
    setActive(i)
    const list = listRef.current
    if (!list) return
    if (within) {
      if (i >= total) return
      const top = i * rowHeight
      // The row pinned under the values covers the bottom of the list.
      const seen =
        list.clientHeight -
        LIST_PADDING -
        (document.getElementById(footId)?.parentElement?.offsetHeight ?? 0)
      if (top < list.scrollTop) list.scrollTop = top
      else if (top + rowHeight > list.scrollTop + seen) list.scrollTop = top + rowHeight - seen
    } else {
      const row = flat[i]
      if (row)
        document.getElementById(optionId(listId, row.id))?.scrollIntoView({ block: 'nearest' })
    }
  }

  const enter = (dimension: ScopeHit, named: boolean) => {
    setWithin(dimension)
    // Words that named the dimension are done; words that found its values keep searching them.
    if (named) setQuery('')
    setActive(0)
    setScrollTop(0)
    if (listRef.current) listRef.current.scrollTop = 0
    setSpoken(
      `Searching the values of ${dimension.name}. Press Backspace in the empty box to leave.`,
    )
    inputRef.current?.focus()
  }
  const leave = () => {
    if (!within) return
    setSpoken(`Left ${within.name}. Searching everything.`)
    setWithin(null)
    setActive(0)
    inputRef.current?.focus()
  }
  // A pick is done with the letters that found it: the box is empty for the next one.
  const picked = (term: ScopeTerm) => {
    onToggle(term)
    setQuery('')
    setActive(0)
    setScrollTop(0)
    if (listRef.current) listRef.current.scrollTop = 0
  }
  const pick = (words: string) => {
    setPicking(words)
    setActive(0)
    setSpoken(`Add “${words}” to which dimension? Press Escape to go back.`)
  }
  const unpick = () => {
    setPicking(null)
    setActive(0)
  }
  const openForm = (dimension: ScopeHit, words: string) => {
    setForm({ dimension, words })
    setPicking(null)
  }
  const closeForm = () => {
    setForm(null)
    setActive(0)
  }
  const pickAt = (i: number) => {
    if (within) {
      if (i >= total) return openForm(within, newWords)
      const term = i < lead ? fresh[i] : valueAt(i) && termOfHit(valueAt(i)!)
      if (term) picked(term)
      return
    }
    const row = flat[i]
    if (!row) return
    if (row.type === 'within') enter(row.dimension, row.named)
    else if (row.type === 'new') pick(row.words)
    else if (row.type === 'add') openForm(row.dimension, row.words)
    else picked(row.term)
  }

  const onKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    const rows = within ? total + 1 : total
    const step = (n: number) => {
      e.preventDefault()
      if (!rows) return
      moveTo(
        within
          ? Math.min(total, Math.max(0, current + n))
          : (current + Math.sign(n) + total) % total,
      )
    }
    if (e.key === 'ArrowDown') return step(1)
    if (e.key === 'ArrowUp') return step(-1)
    if (within && e.key === 'PageDown') return step(Math.max(1, Math.floor(viewport / rowHeight)))
    if (within && e.key === 'PageUp') return step(-Math.max(1, Math.floor(viewport / rowHeight)))
    if (e.key === 'Enter') {
      e.preventDefault()
      // Alt+Enter adds a new value, whichever row is active.
      if (e.altKey && within) return openForm(within, newWords)
      if (e.altKey && !within && picking === null && typed && valueKeyOf('dim:x', typed))
        return pick(typed)
      pickAt(current)
      return
    }
    if (e.key === 'ArrowRight' && !within && e.currentTarget.selectionStart === query.length) {
      const row = flat[current]
      const dimension =
        row?.type === 'within'
          ? { hit: row.dimension, named: row.named }
          : row?.type === 'term' && row.term.kind === 'dimension'
            ? {
                hit: result?.groups.find((g) => g.dimension.key === row.id)?.dimension,
                named: true,
              }
            : undefined
      if (dimension?.hit) {
        e.preventDefault()
        enter(dimension.hit, dimension.named)
      }
      return
    }
    if (picking !== null && e.key === 'Escape') {
      e.preventDefault()
      e.stopPropagation()
      unpick()
      return
    }
    if (within && (e.key === 'Escape' || (e.key === 'Backspace' && query === ''))) {
      e.preventDefault()
      e.stopPropagation()
      leave()
    }
  }

  const option = (row: { id: string; term?: ScopeTerm }, index: number) => ({
    id: optionId(listId, row.id),
    role: 'option' as const,
    'aria-selected': row.term ? holds(value, row.term) : false,
    'data-active': index === current || undefined,
    onMouseMove: () => index !== current && setActive(index),
    onMouseDown: (e: React.MouseEvent) => e.preventDefault(),
    onClick: () => pickAt(index),
  })
  const rowClass =
    'flex cursor-default items-center gap-2.5 rounded-sm px-2 text-sm outline-hidden select-none data-active:bg-muted [&_svg]:size-4 [&_svg]:shrink-0'

  const termContent = (term: ScopeTerm, text: string, hint?: string) => {
    const { Icon } = lookOf(term)
    return (
      <>
        <Icon aria-hidden className="text-muted-foreground" />
        <span className="min-w-0 flex-1 truncate" title={text}>
          {text}
        </span>
        {term.added && <span className="shrink-0 text-xs text-muted-foreground">new</span>}
        {hint && (
          <span className="max-w-2/5 shrink-0 truncate text-xs text-muted-foreground">{hint}</span>
        )}
        <CheckIcon
          aria-hidden
          className={cn('text-foreground', !holds(value, term) && 'invisible')}
        />
      </>
    )
  }

  const status = announcement || spoken

  if (form)
    return (
      <div className="flex min-h-0 flex-1 flex-col overflow-y-auto">
        <NewValue
          dimension={form.dimension}
          words={form.words}
          adds={adds}
          added={added}
          onBack={closeForm}
          onChoose={(hit) => {
            closeForm()
            const term = termOfHit(hit)
            if (!holds(value, term)) picked(term)
          }}
          onAdd={(term) => {
            closeForm()
            picked(term)
          }}
        />
        <span role="status" className="sr-only">
          {status}
        </span>
      </div>
    )

  const empty = !loading && total === 0
  const activeId = within
    ? current >= total
      ? footId
      : current < lead
        ? optionId(listId, fresh[current]!.key)
        : valueAt(current) && optionId(listId, valueAt(current)!.key)
    : flat[current] && optionId(listId, flat[current].id)

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex h-12 shrink-0 items-center gap-2 border-b px-3">
        <SearchIcon className="size-4 shrink-0 text-muted-foreground" aria-hidden />
        {within && (
          <span
            data-slot="scope-within"
            className="inline-flex h-6 shrink-0 items-center gap-1 rounded-sm bg-muted pr-0.5 pl-1.5 text-xs font-medium"
          >
            <span>
              <span className="sr-only">Searching in </span>
              {within.name}
            </span>
            <button
              type="button"
              aria-label={`Stop searching in ${within.name}`}
              onMouseDown={(e) => e.preventDefault()}
              onClick={leave}
              className="relative grid size-5 place-items-center rounded-xs outline-none after:absolute after:-inset-2 hover:bg-chip-hover focus-visible:ring-3 focus-visible:ring-ring/50"
            >
              <XIcon aria-hidden className="size-3" />
            </button>
          </span>
        )}
        <input
          ref={inputRef}
          type="text"
          role="combobox"
          autoComplete="off"
          spellCheck={false}
          aria-label={within ? `Search the values of ${within.name}` : `Search ${label}`}
          aria-expanded
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={within || total ? activeId || undefined : undefined}
          value={query}
          placeholder={
            within
              ? total
                ? `Search ${count(total, 'value')} of ${within.name}`
                : `Search the values of ${within.name}`
              : metrics
                ? 'Search metrics, dimensions and values'
                : 'Search dimensions and values'
          }
          onChange={(e) => {
            setQuery(e.target.value)
            setPicking(null)
            setActive(0)
            setScrollTop(0)
            if (listRef.current) listRef.current.scrollTop = 0
          }}
          onKeyDown={onKeyDown}
          className="h-full min-w-0 flex-1 bg-transparent text-base outline-hidden placeholder:text-muted-foreground max-sm:text-base"
        />
      </div>
      {within && total > 0 && (
        <div
          aria-hidden
          className="mx-2 flex shrink-0 items-baseline justify-between gap-2 px-2 pt-3 pb-1.5 text-xs text-muted-foreground"
        >
          <span>{within.name}</span>
          <span className="tabular-nums">{count(total, q ? 'match' : 'value')}</span>
        </div>
      )}
      <div
        ref={listRef}
        id={listId}
        role="listbox"
        aria-label={within ? `Values of ${within.name}` : label}
        aria-multiselectable
        onScroll={(e) => setScrollTop(e.currentTarget.scrollTop)}
        className={cn(
          'no-scrollbar max-h-72 min-h-0 scroll-py-1 overflow-x-hidden overflow-y-auto max-md:max-h-none max-md:flex-1',
          // Inside a dimension the pinned row is the list's foot, so the values stop at its edge.
          within ? 'px-1 pt-1' : 'p-1',
        )}
      >
        {within && total > 0 && (
          <div className="relative mx-1" style={{ height: total * rowHeight }}>
            {Array.from({ length: Math.max(0, Math.min(total, last + 1) - first) }, (_, n) => {
              const i = first + n
              const top = i * rowHeight
              const place = { height: rowHeight, transform: `translateY(${top}px)` }
              const own = i < lead ? fresh[i] : undefined
              const hit = valueAt(i)
              if (!own && !hit)
                return (
                  <div
                    key={`wait-${i}`}
                    aria-hidden
                    className="absolute inset-x-0 flex items-center px-2"
                    style={place}
                  >
                    <span className="h-3 w-2/3 rounded-sm bg-muted" />
                  </div>
                )
              const term = own ?? termOfHit(hit!)
              return (
                <div
                  key={term.key}
                  {...option({ id: term.key, term }, i)}
                  aria-setsize={total}
                  aria-posinset={i + 1}
                  className={cn(rowClass, 'absolute inset-x-0')}
                  style={place}
                >
                  {termContent(
                    term,
                    term.name,
                    hit?.alias
                      ? `also ${hit.alias}`
                      : own?.aliases?.length
                        ? `also ${own.aliases.join(', ')}`
                        : undefined,
                  )}
                </div>
              )
            })}
          </div>
        )}
        {!within &&
          sections.map((s) => {
            const heading = `${listId}-${s.id.replace(/[^a-zA-Z0-9_-]/g, '-')}-h`
            return (
              <div
                key={s.id}
                role="presentation"
                className={cn('px-1 py-1', !s.heading && 'border-t')}
              >
                {s.back ? (
                  // Back to what the words found: the heading is the way back.
                  <button
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={unpick}
                    className="flex h-8 w-full items-center gap-1.5 rounded-sm px-2 text-left text-xs font-medium outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50 [&_svg]:size-3.5"
                  >
                    <ChevronLeftIcon aria-hidden />
                    <span id={heading}>{s.heading}</span>
                  </button>
                ) : (
                  s.heading && (
                    <div
                      aria-hidden
                      className="flex items-baseline justify-between gap-2 px-2 pt-2 pb-1.5 text-xs text-muted-foreground"
                    >
                      <span id={heading}>{s.heading}</span>
                      {s.count && (
                        <span id={`${heading}-count`} className="tabular-nums">
                          {s.count}
                        </span>
                      )}
                    </div>
                  )
                )}
                {/* Named with its count: "Campaign, 60 matches". */}
                <div
                  role="group"
                  aria-labelledby={
                    s.heading ? (s.count ? `${heading} ${heading}-count` : heading) : undefined
                  }
                  aria-label={s.heading ? undefined : 'A new value'}
                >
                  {s.rows.map((row) => {
                    const i = flat.indexOf(row)
                    if (row.type === 'new')
                      return (
                        <div
                          key={row.id}
                          {...option(row, i)}
                          className={cn(rowClass, 'h-10 max-sm:h-11')}
                        >
                          <PlusIcon aria-hidden className="text-primary" />
                          <span className="min-w-0 flex-1 truncate">
                            Add “{row.words}” as a new value…
                          </span>
                          {!mobile && <Kbd aria-hidden>⌥↵</Kbd>}
                        </div>
                      )
                    if (row.type === 'add')
                      return (
                        <div
                          key={row.id}
                          {...option(row, i)}
                          aria-label={`Add “${row.words}” to ${row.dimension.name}`}
                          aria-description={row.hint}
                          className={cn(rowClass, 'h-10 max-sm:h-11')}
                        >
                          <PlusIcon aria-hidden className="text-muted-foreground" />
                          <span className="shrink-0">{row.dimension.name}</span>
                          <span className="min-w-0 flex-1 truncate text-right text-xs text-muted-foreground">
                            {row.hint}
                          </span>
                        </div>
                      )
                    if (row.type === 'within')
                      return (
                        <div
                          key={row.id}
                          {...option(row, i)}
                          className={cn(rowClass, 'h-10 text-muted-foreground max-sm:h-11')}
                        >
                          <ChevronRightIcon aria-hidden />
                          <span className="min-w-0 flex-1 truncate">
                            {row.named
                              ? `All ${count(row.count, 'value')} of ${row.dimension.name}`
                              : `All ${count(row.count, 'match')} in ${row.dimension.name}`}
                          </span>
                        </div>
                      )
                    return (
                      <div
                        key={row.id}
                        {...option(row, i)}
                        className={cn(rowClass, 'h-10 max-sm:h-11')}
                      >
                        {termContent(row.term, row.label, row.hint)}
                      </div>
                    )
                  })}
                </div>
              </div>
            )
          })}
        {(empty || (loading && !total)) && (
          <div role="presentation" className="px-3 py-6 text-center text-sm">
            {loading ? (
              <p className="text-muted-foreground">Searching…</p>
            ) : (within ? pages[0]?.isError : found.isError) ? (
              <p className="text-muted-foreground">
                The search didn't answer. Check your connection and type again.
              </p>
            ) : within ? (
              <>
                <p className="font-medium">
                  {typed ? (
                    <>
                      Nothing in {within.name} is called “<span className="break-all">{typed}</span>
                      ”
                    </>
                  ) : (
                    `${within.name} has no values yet`
                  )}
                </p>
                <p className="mt-1 text-xs text-muted-foreground">
                  {typed
                    ? 'Add it below, and writers and agents can name it.'
                    : 'Add the first one, and an item can say it applies to it.'}
                </p>
              </>
            ) : nothingPublished ? (
              // Nothing to find before a name is published: the names wait on a card in the Inbox.
              <p className="text-muted-foreground">
                No metric or dimension is published yet. Their names wait in the{' '}
                <a
                  href={href('/inbox')}
                  className="text-primary underline-offset-4 hover:underline"
                >
                  Inbox
                </a>
                .
              </p>
            ) : typed ? (
              <>
                <p className="font-medium">
                  Nothing called “<span className="break-all">{typed}</span>”
                </p>
                <p className="mt-1 text-xs text-muted-foreground">
                  {metrics
                    ? 'You can only pick metrics, dimensions and values that are published in Definitions.'
                    : 'You can only pick dimensions and values that are published in Definitions.'}
                </p>
              </>
            ) : (
              <p className="text-muted-foreground">
                {metrics
                  ? 'Type to find a metric, a dimension or one of its values.'
                  : 'Type to find a dimension or one of its values.'}
              </p>
            )}
          </div>
        )}
        {within && (
          // Always there, pinned under the values: a new value of this dimension, or the words
          // typed when they name none.
          <div className="sticky bottom-0 -mx-1 border-t bg-popover p-1">
            <div
              id={footId}
              role="option"
              aria-selected={false}
              data-active={current >= total || undefined}
              onMouseMove={() => current < total && setActive(total)}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => pickAt(total)}
              className={cn(rowClass, 'mx-1 h-10 max-sm:h-11')}
            >
              <PlusIcon aria-hidden className="text-primary" />
              <span className="min-w-0 flex-1 truncate">
                {newWords ? `Add “${newWords}” to ${within.name}` : `New value in ${within.name}`}
              </span>
              {!mobile && <Kbd aria-hidden>{total ? '⌥↵' : '↵'}</Kbd>}
            </div>
          </div>
        )}
      </div>
      <span role="status" className="sr-only">
        {status}
      </span>
    </div>
  )
}

/**
 * "Applies to" in the editor's property list: the chosen terms as chips, then a ghost "Add" that
 * opens the picker (a bottom sheet on a phone). Choosing a term keeps the picker open, so several
 * can be chosen in a row.
 */
export function ScopeField({
  labelId,
  label,
  value,
  onChange,
  placeholder,
  adds,
  nothingPublished,
  metrics = true,
}: {
  labelId: string
  label: string
  value: ScopeTerm[]
  onChange: (terms: ScopeTerm[]) => void
  placeholder: string
  /** Who publishes a value added here, which the form says. */
  adds: ValueAdds
  /** No metric or dimension is published yet, so the list says where their names wait. */
  nothingPublished?: boolean
  /** Whether the picker offers metrics. A driver names its two metrics in what it moves, not here. */
  metrics?: boolean
}) {
  const [open, setOpen] = React.useState(false)
  const [announcement, setAnnouncement] = React.useState('')
  const mobile = useIsMobile()
  const input = React.useRef<HTMLInputElement>(null)
  const addId = React.useId()

  const toggle = (t: ScopeTerm) => {
    const next = toggleTerm(value, t)
    onChange(next.terms)
    const replaced = next.replaced.length
      ? t.kind === 'dimension'
        ? ` It replaces ${count(next.replaced.length, 'value')} of ${t.name}.`
        : ` It replaces ${anyValue(t.dimension ?? '')}.`
      : ''
    setAnnouncement(`${next.removed ? 'Took out' : 'Added'} ${termWords(t)}.${replaced}`)
  }
  const remove = (t: ScopeTerm) => {
    onChange(value.filter((x) => x !== t))
    setAnnouncement(`Took out ${termWords(t)}.`)
  }

  const picker = (
    <ScopePicker
      label={label}
      value={value}
      onToggle={toggle}
      announcement={announcement}
      inputRef={input}
      adds={adds}
      nothingPublished={nothingPublished}
      metrics={metrics}
    />
  )

  const trigger = (
    <button
      type="button"
      data-prop-value
      aria-labelledby={`${labelId} ${addId}-t`}
      className={cn(
        'inline-flex h-6 items-center gap-1 rounded-sm px-2 text-xs text-muted-foreground transition-colors outline-none hover:bg-muted hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 data-popup-open:bg-muted',
        !value.length && '-ml-2 h-8 text-sm',
      )}
    >
      <PlusIcon aria-hidden className="size-3 shrink-0" />
      <span id={`${addId}-t`}>{value.length ? 'Add' : placeholder}</span>
    </button>
  )

  return (
    <div className="flex min-h-8 flex-wrap items-center gap-1.5 py-1">
      {value.map((t) => (
        <ScopeChip key={t.key || `${t.kind}:${t.name}`} term={t} onRemove={() => remove(t)} />
      ))}
      {mobile ? (
        <Sheet open={open} onOpenChange={setOpen}>
          <SheetTrigger render={trigger} />
          <SheetContent
            side="bottom"
            initialFocus={input}
            className="gap-0 pb-safe data-[side=bottom]:h-bottom-sheet"
          >
            <SheetHeader className="pb-2">
              <SheetTitle>{label}</SheetTitle>
            </SheetHeader>
            <div className="flex min-h-0 flex-1 flex-col px-4">{picker}</div>
            <div className="flex justify-end border-t px-4 pt-3">
              <Button variant="secondary" onClick={() => setOpen(false)}>
                Done
              </Button>
            </div>
          </SheetContent>
        </Sheet>
      ) : (
        <Popover open={open} onOpenChange={setOpen}>
          <PopoverTrigger render={trigger} />
          <PopoverContent
            align="start"
            initialFocus={input}
            aria-label={label}
            className="w-96 overflow-hidden p-0"
          >
            {picker}
          </PopoverContent>
        </Popover>
      )}
    </div>
  )
}
