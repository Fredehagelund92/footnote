import * as React from 'react'
import { keepPreviousData, useInfiniteQuery, useQuery } from '@tanstack/react-query'
import type { ValuePage } from '@contract/values'
import { normalizeName } from '@domain/normalize-name'
import { namesFit } from '@domain/scope-search'
import {
  pastedLines,
  pastedRows,
  valueKeyOf,
  valuePart,
  type HeldValue,
  type PastedRow,
} from '@domain/values'
import { toApiError } from '@/api/errors'
import {
  heldValuesQuery,
  useVocabulary,
  useWrite,
  valueListQuery,
  waitingValuesQuery,
} from '@/api/queries'
import {
  CircleCheckIcon,
  ClipboardPasteIcon,
  EllipsisIcon,
  EqualIcon,
  GitMergeIcon,
  HourglassIcon,
  PencilIcon,
  PlusIcon,
  SearchIcon,
  TagIcon,
  TriangleAlertIcon,
  XIcon,
} from '@/components/icons'
import { Highlight } from '@/components/footnote/list'
import { NameCard } from '@/components/footnote/name-card'
import { OPENS, TagChip } from '@/components/footnote/tag-chip'
import { ValueForm } from '@/components/footnote/value-form'
import { WindowRows, type WindowRowsHandle } from '@/components/footnote/window-rows'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  Command,
  CommandEmpty,
  CommandInput,
  CommandItem,
  CommandList,
} from '@/components/ui/command'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { FieldError } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { Kbd } from '@/components/ui/kbd'
import { Textarea } from '@/components/ui/textarea'
import type { Definition } from '@/lib/definitions'
import { useAfter } from '@/lib/loading'
import { useDebounced } from '@/lib/mentions'
import { useRoute } from '@/lib/router'
import { toast } from '@/lib/toast'
import { chipTone } from '@/lib/tones'
import { cn } from '@/lib/utils'
import { useDomains, useMe } from '@/lib/workspace'

// A dimension's values on its page and in the side panel (values without figures; the big values
// scout, way A): search first. A dimension can hold 100,000 values, so the list is never read
// whole, whatever its size: the service sends a page of 50 at a time. Without a search the values
// that wait for an owner come first, for whoever added them and whoever publishes them, then the
// values context names, most named first, then one line for the rest, with a way through them A
// to Z. The field at the top finds a value by its name, another name or its code in your data, as
// "Applies to" finds it, the matched words in bold. A click on a value anywhere else opens its
// dimension here, found and lit.
// The table shows each value's other names, the code in your data when one has it, and how many
// context items apply. Two ways to add more: a row at the top of the table, one value after
// another, or a pasted list, whose lines show as the table's new rows before anything is
// published, with the lines that can't go in above it, each with its reason and a way to fix it.
// An owner of the dimension's domain or an admin publishes what is added at once; anyone else's
// wait for one. Footnote reads no value from the data: these are the values context is written
// about. A word or a code another value has is refused at the word: the service says which values
// hold the words written.
// Whoever publishes the values changes one in place (Edit), keeping its key, or merges it into
// another (Merge into…): its words become the other's other names, and the items that apply to it
// apply to the other. A value that waits is changed in place too, before it is published.

const n = (x: number) => x.toLocaleString('en-GB')
const valueCount = (x: number) => `${n(x)} ${x === 1 ? 'value' : 'values'}`
/** The height a row is drawn at before it is measured. */
const ROW = 41

/** A row of the table: a live value, one that waits, or a pasted line that would go in. */
type Row = {
  key: string
  name: string
  aliases: readonly string[]
  codes: readonly string[]
  items: number
  /** A value that waits for an owner: its suggestion, and whether the person decides it. */
  waiting?: { id: string; by: string; mine: boolean; decides: boolean }
  /** A pasted line that goes in when the list is published. */
  fresh?: boolean
  /** A live value a pasted line names again. */
  again?: boolean
}

/**
 * What the table lists, top to bottom: a group's heading, a value, a row that shows the next page
 * of a list, and the line that offers the values no context item names.
 */
type Entry =
  | { kind: 'head'; key: string; label: string; count: number; waits?: boolean }
  | { kind: 'row'; key: string; row: Row }
  | { kind: 'more'; key: string; left: number; busy: boolean; onMore: () => void }
  | { kind: 'rest'; key: string; count: number; busy: boolean; onBrowse: () => void }

const rowEntry = (row: Row): Entry => ({ kind: 'row', key: row.key, row })

/** A value as the service sends it, as a row of the table. */
const rowOf = (v: ValuePage['values'][number]): Row => ({
  key: v.key,
  name: v.name,
  aliases: v.aliases,
  codes: v.writtenAs,
  items: v.items,
})

/** Who publishes what the person adds here, in words, for one value or for several. */
function usePublisher(d: Definition) {
  const me = useMe()
  const domains = useDomains()
  const domain = d.domain ? domains[d.domain] : undefined
  const publishes = me.admin || (!!d.domain && me.owns.includes(d.domain))
  const owns = !!d.domain && me.owns.includes(d.domain)
  const owners = domain?.owners.filter((name) => name !== me.name) ?? []
  // One owner is said by name; several, or none known, as the domain's owners.
  const to = owners.length === 1 ? owners[0]! : null
  const waitsFor = domain
    ? to
      ? `${to}, who owns ${domain.name}`
      : `an owner of ${domain.name}`
    : `an admin, since ${d.name} has no domain`
  return {
    publishes,
    to,
    /** Whom a waiting value waits for, in a short line. */
    waitsFor: domain ? (to ?? `an owner of ${domain.name}`) : 'an admin',
    line: (many: boolean) =>
      publishes
        ? owns
          ? `Published at once: you own ${domain!.name}.`
          : 'Published at once: you are an admin.'
        : `${many ? 'They wait' : 'It waits'} for ${waitsFor}.`,
  }
}

/**
 * One list of a dimension's values from the service, 50 a page: the ones the words find, the ones
 * context names, or the rest. A new search keeps the rows it had until its own first page is in.
 */
function useValueList(dimension: string, q: string, list: 'named' | 'rest', on: boolean) {
  const read = useInfiniteQuery({
    ...valueListQuery({ dimension, q, list }),
    enabled: on,
    placeholderData: q ? keepPreviousData : undefined,
  })
  const pages = read.data?.pages ?? []
  return {
    rows: pages.flatMap((page) => page.values),
    first: pages[0],
    /** The words these rows are for: the last search's, while the next one loads. */
    q: on && read.isPlaceholderData ? null : q,
    pending: on && read.isPending,
    /** When the rows last came in: a redraw waits for it. */
    at: read.dataUpdatedAt,
    more: read.hasNextPage,
    loadingMore: read.isFetchingNextPage,
    next: () => void read.fetchNextPage(),
  }
}

export default function DimensionValues({ d }: { d: Definition }) {
  const write = useWrite()
  const id = React.useId()
  const vocabulary = useVocabulary()
  const publisher = usePublisher(d)
  const waitingRead = useQuery(waitingValuesQuery(d.name)).data
  const waiting = React.useMemo(() => waitingRead ?? [], [waitingRead])
  const dimension = vocabulary.dimensions.find((x) => x.name === d.name)
  const dimensionKey = `dim:${dimension?.id ?? valuePart(d.name)}`
  const total = dimension?.count ?? d.valueCount ?? 0
  // The value a click elsewhere opened this dimension at (`?value=Norway`): found, lit, in sight.
  const at = useRoute().query.get('value')
  const [q, setQ] = React.useState(at ?? '')
  const [arrived, setArrived] = React.useState(at)
  if (at !== arrived) {
    setArrived(at)
    if (at) setQ(at)
  }
  const asked = useDebounced(q.trim())
  const [browse, setBrowse] = React.useState(false)
  const [mode, setMode] = React.useState<'list' | 'add' | 'paste'>('list')
  // Words a search found nothing for, to add as a value.
  const [adding, setAdding] = React.useState<string | undefined>()
  const [deciding, setDeciding] = React.useState<string | null>(null)
  // The row being changed in place, or merged into another, by its key in the table.
  const [open, setOpen] = React.useState<{ key: string; as: 'edit' | 'merge' } | null>(null)
  const section = React.useRef<HTMLElement>(null)
  const field = React.useRef<HTMLInputElement>(null)
  // The row whose button takes focus once the row open in place has closed and the table drawn.
  const [refocus, setRefocus] = React.useState<string | null>(null)
  /** Closes the row open in place, and gives focus back to a row's button: its own, or another's. */
  const close = (focus = open?.key) => {
    setOpen(null)
    setRefocus(focus ?? null)
  }
  const empty = !total && !waiting.length
  // An empty dimension opens on the paste box: a list is how most dimensions get their values.
  const shown = empty && mode === 'list' ? 'paste' : mode

  const found = useValueList(dimensionKey, asked, 'named', !!asked)
  const named = useValueList(dimensionKey, '', 'named', !asked)
  const rest = useValueList(dimensionKey, '', 'rest', !asked && browse)
  const namedCount = named.first?.count ?? 0
  const restCount = Math.max(0, total - namedCount)
  // "Browse A to Z" says it is loading only when the page is slow to come.
  const browsing = useAfter(rest.pending)
  const searching = useAfter(!!q.trim() && (found.pending || found.q !== q.trim()), 300)

  /** The waiting values as the person may hold them: by the words each is written with. */
  const waitingHeld = React.useMemo<HeldValue[]>(
    () =>
      waiting.map((w) => ({
        key: w.key,
        name: w.name,
        words: [w.name, ...w.aliases],
        codes: w.writtenAs,
        waiting: true,
      })),
    [waiting],
  )
  /** A waiting value's key, by suggestion: what it is changed under. */
  const waitingKey = React.useMemo(() => new Map(waiting.map((w) => [w.id, w.key])), [waiting])

  const waitingRows = React.useMemo<Row[]>(
    () =>
      // By suggestion: two people can suggest the same value, and each waits as a row.
      waiting
        .map((w) => ({
          key: `waiting:${w.id}`,
          name: w.name,
          aliases: w.aliases,
          codes: w.writtenAs,
          items: 0,
          waiting: { id: w.id, by: w.by.name ?? 'Someone', mine: w.mine, decides: w.decides },
        }))
        .sort((a, b) => a.name.localeCompare(b.name, 'en')),
    [waiting],
  )

  const more = (list: ReturnType<typeof useValueList>, count: number, key: string): Entry[] =>
    list.more
      ? [
          {
            kind: 'more',
            key,
            left: count - list.rows.length,
            busy: list.loadingMore,
            onMore: list.next,
          },
        ]
      : []

  const shownQ = found.q ?? asked
  const entries: Entry[] = asked
    ? [
        ...waitingRows
          .filter((r) => namesFit([r.name, ...r.aliases, ...r.codes], shownQ))
          .map(rowEntry),
        ...found.rows.map((v) => rowEntry(rowOf(v))),
        ...more(found, found.first?.count ?? 0, 'more:found'),
      ]
    : [
        ...(waitingRows.length
          ? [
              {
                kind: 'head' as const,
                key: 'head:waiting',
                label: waiting.some((w) => w.decides) ? 'Waiting for you' : 'Waiting for an owner',
                count: waitingRows.length,
                waits: true,
              },
              ...waitingRows.map(rowEntry),
            ]
          : []),
        ...(namedCount
          ? [
              {
                kind: 'head' as const,
                key: 'head:named',
                label: 'Named by context',
                count: namedCount,
              },
              ...named.rows.map((v) => rowEntry(rowOf(v))),
              ...more(named, namedCount, 'more:named'),
            ]
          : []),
        ...(restCount && named.first
          ? browse && rest.first
            ? [
                {
                  kind: 'head' as const,
                  key: 'head:rest',
                  label: 'Not named yet, A to Z',
                  count: restCount,
                },
                ...rest.rows.map((v) => rowEntry(rowOf(v))),
                ...more(rest, rest.first.count, 'more:rest'),
              ]
            : [
                {
                  kind: 'rest' as const,
                  key: 'rest',
                  count: restCount,
                  busy: browsing,
                  onBrowse: () => setBrowse(true),
                },
              ]
          : []),
      ]
  const rows = entries.flatMap((e) => (e.kind === 'row' ? [e.row] : []))
  // The values the words find: the service's, and the ones that wait.
  const matches = asked ? (found.first?.count ?? 0) + rows.filter((r) => r.waiting).length : 0
  const settled = !!asked && found.q === q.trim() && !found.pending
  const nothing = settled && !rows.length

  React.useEffect(() => {
    if (!refocus || open) return
    const button = section.current?.querySelector<HTMLElement>(
      `[data-row="${CSS.escape(refocus)}"] button`,
    )
    if (!button) return
    button.focus()
    setRefocus(null)
  }, [refocus, open, found.at, named.at, rest.at, waiting])

  // Browse A to Z goes once its first page is in: the focus it had, lost with the button, goes on
  // to the first value it lists.
  const firstRest = rest.rows[0]?.key
  React.useEffect(() => {
    if (!firstRest || document.activeElement !== document.body) return
    section.current?.querySelector<HTMLElement>(`[data-stop="${CSS.escape(firstRest)}"]`)?.focus()
  }, [firstRest])

  // "/" goes to the field, unless another search on the page took it first.
  React.useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement
      if (e.key !== '/' || e.defaultPrevented) return
      if (t.closest('input, textarea, [contenteditable=true]')) return
      e.preventDefault()
      field.current?.focus()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const decide = async (row: Row, accept: boolean) => {
    if (!row.waiting) return
    setDeciding(row.waiting.id)
    try {
      await write('decideValues', {
        accept: accept ? [row.waiting.id] : [],
        leaveOut: accept ? [] : [row.waiting.id],
      })
      toast(accept ? `${row.name} is published` : `${row.name} is left out`)
    } catch (error) {
      toast(toApiError(error).message)
    } finally {
      setDeciding(null)
    }
  }

  const search = (words: string) => {
    setQ(words)
    field.current?.focus()
  }
  const addTyped = (words: string) => {
    setAdding(words)
    setMode('add')
  }

  return (
    <section
      ref={section}
      aria-labelledby={`${id}-label`}
      className="@container flex flex-col gap-2"
    >
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
        <h3 id={`${id}-label`} className="text-sm font-medium">
          Values{' '}
          {total > 0 && (
            <span className="text-xs font-normal text-muted-foreground tabular-nums">
              {n(total)}
            </span>
          )}
        </h3>
        <span className="flex items-center gap-1">
          <Button
            variant="ghost"
            aria-pressed={shown === 'add'}
            onClick={() => {
              setAdding(undefined)
              setMode(shown === 'add' ? 'list' : 'add')
            }}
          >
            <PlusIcon data-icon="inline-start" />
            Add value
          </Button>
          <Button
            variant="ghost"
            aria-pressed={shown === 'paste'}
            onClick={() => setMode(shown === 'paste' && !empty ? 'list' : 'paste')}
          >
            <ClipboardPasteIcon data-icon="inline-start" />
            Paste a list
          </Button>
        </span>
      </div>
      {shown === 'paste' ? (
        <PasteList
          d={d}
          dimensionKey={dimensionKey}
          waiting={waitingHeld}
          empty={empty}
          publisher={publisher}
          onClose={() => setMode('list')}
        />
      ) : (
        <>
          {(total > 0 || waiting.length > 0) && (
            // The door to the list: it stays in sight while the rows scroll under it.
            <div className="sticky top-0 z-raised -mx-1 bg-background px-1 py-1">
              <div className="relative">
                <SearchIcon
                  aria-hidden
                  className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground"
                />
                <Input
                  ref={field}
                  value={q}
                  autoComplete="off"
                  spellCheck={false}
                  aria-label={`Search the values of ${d.name}`}
                  placeholder={`Search ${valueCount(total)} by name or code`}
                  onChange={(e) => setQ(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Escape') {
                      // Escape clears the words, then leaves the field.
                      e.stopPropagation()
                      if (q) setQ('')
                      else e.currentTarget.blur()
                    }
                    if (e.key === 'ArrowDown' || (e.key === 'Enter' && rows.length)) {
                      const first = section.current?.querySelector<HTMLElement>('[data-stop]')
                      if (!first) return
                      e.preventDefault()
                      first.focus()
                    }
                  }}
                  className="pr-8 pl-8 pointer-coarse:h-11"
                />
                {q ? (
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label="Clear the search"
                    className="absolute top-1/2 right-1.5 -translate-y-1/2"
                    onClick={() => search('')}
                  >
                    <XIcon />
                  </Button>
                ) : (
                  <Kbd className="pointer-events-none absolute top-1/2 right-1.5 -translate-y-1/2 max-md:hidden">
                    /
                  </Kbd>
                )}
              </div>
            </div>
          )}
          {/* How many the words find, said once typing rests. */}
          <p aria-live="polite" className="sr-only">
            {settled
              ? matches
                ? `${valueCount(matches)} ${matches === 1 ? 'matches' : 'match'}`
                : 'No value matches'
              : ''}
          </p>
          {searching && (
            <p className="text-xs text-muted-foreground">Searching {valueCount(total)}…</p>
          )}
          {nothing && shown !== 'add' ? (
            <NoMatch
              d={d}
              words={q.trim()}
              near={found.first?.didYouMean ?? null}
              onSearch={search}
              onAdd={addTyped}
            />
          ) : (
            <ValuesTable
              d={d}
              entries={entries}
              query={asked ? shownQ : ''}
              lit={at}
              onField={(key) => {
                field.current?.focus()
                if (key) setQ((was) => was + key)
              }}
              before={(cols) =>
                shown === 'add' && (
                  <AddRow
                    key={adding}
                    cols={cols}
                    d={d}
                    dimensionKey={dimensionKey}
                    held={waitingHeld}
                    start={adding}
                    publisher={publisher}
                    onClose={() => setMode('list')}
                  />
                )
              }
              menu={(row) =>
                row.waiting
                  ? row.waiting.decides && (
                      <Button
                        variant="ghost"
                        size="icon"
                        aria-label={`Edit ${row.name}`}
                        onClick={() => setOpen({ key: row.key, as: 'edit' })}
                      >
                        <PencilIcon />
                      </Button>
                    )
                  : publisher.publishes && (
                      <RowMenu
                        name={row.name}
                        onEdit={() => setOpen({ key: row.key, as: 'edit' })}
                        onMerge={
                          total > 1 ? () => setOpen({ key: row.key, as: 'merge' }) : undefined
                        }
                      />
                    )
              }
              menus={publisher.publishes || waiting.some((w) => w.decides)}
              open={open?.key}
              inline={(row) =>
                open?.key !== row.key ? null : open.as === 'merge' ? (
                  <MergeValue d={d} dimensionKey={dimensionKey} row={row} onClose={close} />
                ) : (
                  <ValueForm
                    label={`Edit ${row.name}`}
                    dimension={d.name}
                    dimensionKey={dimensionKey}
                    changing={row.waiting ? waitingKey.get(row.waiting.id) : row.key}
                    keyOf={() => (row.waiting ? (waitingKey.get(row.waiting.id) ?? null) : row.key)}
                    held={waitingHeld.filter(
                      (h) => h.key !== (row.waiting ? waitingKey.get(row.waiting.id) : row.key),
                    )}
                    value={row}
                    submit={row.waiting ? 'Save' : 'Publish changes'}
                    line={
                      row.waiting ? (
                        <Who
                          publishes={false}
                          line="It still waits: publish it once it is right."
                        />
                      ) : (
                        <Who publishes line={publisher.line(false)} />
                      )
                    }
                    onCancel={() => close()}
                    onSubmit={async (written) => {
                      const done = await write('changeValue', {
                        ...(row.waiting ? { suggestion: row.waiting.id } : { key: row.key }),
                        ...written,
                      })
                      toast(
                        done.outcome === 'published'
                          ? `Changes to ${done.value.name} are published`
                          : `${done.value.name} is saved. It still waits to be published.`,
                      )
                      close()
                    }}
                  />
                )
              }
              actions={(row) =>
                row.waiting?.decides ? (
                  <span className="flex justify-end gap-1">
                    <Button
                      variant="outline"
                      disabled={deciding === row.waiting.id}
                      onClick={() => void decide(row, true)}
                      aria-label={`Publish ${row.name}`}
                    >
                      Publish
                    </Button>
                    <Button
                      variant="ghost"
                      disabled={deciding === row.waiting.id}
                      onClick={() => void decide(row, false)}
                      aria-label={`Leave out ${row.name}`}
                    >
                      Leave out
                    </Button>
                  </span>
                ) : null
              }
              waitsFor={publisher.waitsFor}
            />
          )}
        </>
      )}
    </section>
  )
}

/**
 * A search that finds nothing: what was looked for, the words a near miss probably meant, and a
 * way to add the words as a value, or to clear them.
 */
function NoMatch({
  d,
  words,
  near,
  onSearch,
  onAdd,
}: {
  d: Definition
  words: string
  near: ValuePage['didYouMean']
  onSearch: (words: string) => void
  onAdd: (words: string) => void
}) {
  return (
    <div className="flex flex-col items-center gap-2 rounded-md border border-dashed p-6 text-center text-sm">
      <p>
        No value of {d.name} matches <b className="font-medium">“{words}”</b>.
      </p>
      {near && (
        <p>
          Did you mean{' '}
          <button
            type="button"
            className="font-medium underline underline-offset-2 hover:text-primary"
            onClick={() => onSearch(near.q)}
          >
            {near.q}
          </button>
          ? <span className="text-muted-foreground">{valueCount(near.count)}</span>
        </p>
      )}
      <span className="flex flex-wrap justify-center gap-2">
        {valueKeyOf('dim:x', words) && (
          <Button variant="outline" onClick={() => onAdd(words)}>
            <PlusIcon data-icon="inline-start" />
            Add “{words}”
          </Button>
        )}
        <Button variant="ghost" onClick={() => onSearch('')}>
          Clear the search
        </Button>
      </span>
    </div>
  )
}

/** The New pill of a value a pasted list adds. */
const NewPill = () => (
  <Badge variant="outline" className="border-primary/40 text-primary">
    New
  </Badge>
)

/** A value's other names as chips, and its code in your data, the words a search found in bold. */
function Said({ row, codes, query }: { row: Row; codes: boolean; query: string }) {
  return (
    <>
      {row.aliases.map((word) => (
        <TagChip key={word} tone="term" icon={<EqualIcon aria-hidden />} className="max-w-48">
          {/* In a span of its own: bold letters in the chip's flex box would spread apart. */}
          <span>
            <Highlight text={word} query={query} />
          </span>
        </TagChip>
      ))}
      {codes &&
        row.codes.map((code) => (
          <code key={code} className="font-mono text-xs text-muted-foreground">
            <Highlight text={code} query={query} />
          </code>
        ))}
    </>
  )
}

/**
 * The values as a table: name, other names, the code in your data when any value has one, and how
 * many items apply, with the lists' headings, the rows that show more and the line that offers the
 * rest between them. In a narrow place (a phone, the side panel) the other names and the code go
 * under the name. `before` is the add row; `actions` a waiting value's Publish and Leave out.
 * The arrows go from row to row, as from the field; typing on the list goes back to the field.
 */
function ValuesTable({
  d,
  entries,
  query = '',
  lit,
  onField,
  before,
  actions,
  menu,
  menus,
  open,
  inline,
  waitsFor,
}: {
  d: Definition
  entries: readonly Entry[]
  /** The words the rows were found by, in bold. */
  query?: string
  lit?: string | null
  /** Back to the search field, with the key typed on the list, if one was. */
  onField?: (key: string | null) => void
  /** The add row, as wide as the table's columns. */
  before?: (cols: number) => React.ReactNode
  actions?: (row: Row) => React.ReactNode
  /** A row's own menu, at its end: Edit and Merge into… */
  menu?: (row: Row) => React.ReactNode
  /** Whether any row has a menu, so the table keeps a column for it. */
  menus?: boolean
  /** The row open in place, by key: it stays drawn wherever the table is scrolled. */
  open?: string
  /** What a row open in place shows instead of itself: the form that edits or merges it. */
  inline?: (row: Row) => React.ReactNode
  waitsFor: string
}) {
  const handle = React.useRef<WindowRowsHandle>(null)
  const rows = entries.flatMap((e) => (e.kind === 'row' ? [e.row] : []))
  const litKey = rows.find((r) => r.name === lit && !r.waiting)?.key
  React.useEffect(() => {
    if (!litKey) return
    // A frame later, once the page above the table has its height: centred, it stays so.
    let frame = 0
    handle.current?.reveal(litKey, (row) => {
      frame = requestAnimationFrame(() => row.scrollIntoView({ block: 'center' }))
    })
    return () => cancelAnimationFrame(frame)
  }, [litKey])
  const codes = rows.some((r) => r.codes.length)
  const aliased = rows.some((r) => r.aliases.length)
  const acting = rows.some((r) => r.waiting?.decides)
  const cols = 3 + (codes ? 1 : 0) + (acting ? 1 : 0) + (menus ? 1 : 0)
  const tone = chipTone('dimension')
  // The rows the arrows stop at: each value, and the buttons that show more.
  const stops = entries.filter((e) => e.kind !== 'head')

  /** Moves the focus to another stop, drawing it first when it is out of sight. */
  const go = (from: HTMLElement, step: number | 'first' | 'last') => {
    const at = stops.findIndex((e) => e.key === from.dataset.stop)
    const to =
      step === 'first'
        ? 0
        : step === 'last'
          ? stops.length - 1
          : Math.max(-1, Math.min(stops.length - 1, at + step))
    if (to < 0) return onField?.(null)
    const key = stops[to]?.key
    if (key)
      handle.current?.reveal(key, (row) =>
        (row.matches('[data-stop]') ? row : row.querySelector<HTMLElement>('[data-stop]'))?.focus(),
      )
  }

  return (
    <table
      aria-label={`Values of ${d.name}`}
      // Each row's place among all of them, for a screen reader: only the rows in sight are drawn.
      aria-rowcount={entries.length + 1}
      className="w-full text-sm"
    >
      <thead>
        <tr aria-rowindex={1} className="border-b text-left text-xs text-muted-foreground">
          <th scope="col" className="py-2 pr-2 pl-2 font-normal">
            Name
          </th>
          <th
            scope="col"
            className="py-2 pr-2 font-normal @max-lg:hidden"
            // The other names take the room the name leaves, when a value has any; they share it
            // with the code, and with Publish and Leave out when a value waits for the person.
            style={aliased ? { width: `${58 - (codes ? 20 : 0) - (acting ? 22 : 0)}%` } : undefined}
          >
            Also called
          </th>
          {codes && (
            <th
              scope="col"
              className="py-2 pr-2 font-normal @max-lg:hidden"
              style={{ width: '20%' }}
            >
              Code in your data
            </th>
          )}
          <th scope="col" className="w-16 py-2 text-right font-normal">
            Items
          </th>
          {acting && (
            <th scope="col" className="py-2 font-normal @max-lg:hidden">
              <span className="sr-only">Publish or leave out</span>
            </th>
          )}
          {menus && (
            <th scope="col" className="w-9 py-2 font-normal">
              <span className="sr-only">Edit or merge</span>
            </th>
          )}
        </tr>
      </thead>
      <WindowRows
        entries={entries}
        keyOf={(e) => e.key}
        estimate={(e) => (e.kind === 'rest' ? 96 : ROW)}
        colSpan={cols}
        keep={[litKey, open]}
        handle={handle}
        before={before?.(cols)}
        onKeyDown={(e) => {
          const from = (e.target as HTMLElement).closest<HTMLElement>('[data-stop]')
          if (!from || e.target !== from) return
          const page = 10
          const steps: Record<string, number | 'first' | 'last'> = {
            ArrowDown: 1,
            ArrowUp: -1,
            PageDown: page,
            PageUp: -page,
            Home: 'first',
            End: 'last',
          }
          const step = steps[e.key]
          if (step !== undefined) {
            e.preventDefault()
            return go(from, step)
          }
          // Enter opens the value's card; Shift F10 or the menu key its menu.
          if (e.key === 'Enter' && from.matches('tr')) {
            e.preventDefault()
            return from.querySelector<HTMLElement>('[role=button]')?.click()
          }
          if (e.key === 'ContextMenu' || (e.key === 'F10' && e.shiftKey)) {
            e.preventDefault()
            return from.querySelector<HTMLElement>('[data-row] button')?.click()
          }
          // Words typed on the list go to the field; a space on a button still presses it.
          const typed = e.key.length === 1 && !e.metaKey && !e.ctrlKey && !e.altKey
          if (typed && (e.key !== ' ' || from.matches('tr'))) {
            e.preventDefault()
            onField?.(e.key)
          }
        }}
        render={(entry, measure) => {
          const index = entries.indexOf(entry) + 2
          if (entry.kind === 'head')
            return (
              <tr {...measure} key={entry.key} aria-rowindex={index} className="border-b">
                <th
                  colSpan={cols}
                  scope="rowgroup"
                  className="py-2 pl-2 text-left text-xs font-medium text-muted-foreground"
                >
                  <span className="flex items-center gap-2">
                    {entry.waits && <HourglassIcon aria-hidden className="size-3.5 shrink-0" />}
                    {entry.label}
                    <span className="font-normal tabular-nums">{n(entry.count)}</span>
                  </span>
                </th>
              </tr>
            )
          if (entry.kind === 'more')
            return (
              <tr {...measure} key={entry.key} aria-rowindex={index} className="border-b">
                <td colSpan={cols} className="py-1">
                  <Button
                    variant="ghost"
                    data-stop={entry.key}
                    disabled={entry.busy}
                    onClick={entry.onMore}
                    className="w-full justify-start"
                  >
                    {entry.busy ? 'Loading…' : `Show ${n(Math.min(50, entry.left))} more`}
                    <span className="text-xs text-muted-foreground tabular-nums">
                      {n(entry.left)} left
                    </span>
                  </Button>
                </td>
              </tr>
            )
          if (entry.kind === 'rest')
            return (
              <tr {...measure} key={entry.key} aria-rowindex={index}>
                <td colSpan={cols} className="py-3 pl-2">
                  <p className="max-w-reading text-sm text-muted-foreground">
                    <b className="font-medium text-foreground tabular-nums">{n(entry.count)}</b>{' '}
                    more {entry.count === 1 ? 'value is' : 'values are'} not named by any context
                    item yet. Search to find one, or go through them A to Z.
                  </p>
                  <Button
                    variant="outline"
                    data-stop={entry.key}
                    disabled={entry.busy}
                    onClick={entry.onBrowse}
                    className="mt-2"
                  >
                    {entry.busy ? 'Loading…' : 'Browse A to Z'}
                  </Button>
                </td>
              </tr>
            )
          const row = entry.row
          const form = inline?.(row)
          if (form)
            return (
              <tr
                {...measure}
                key={row.key}
                aria-rowindex={index}
                data-value={row.name}
                className="border-b bg-muted/50"
              >
                <td colSpan={cols} className="p-3">
                  {form}
                </td>
              </tr>
            )
          const isLit = row.key === litKey
          const said = row.aliases.length > 0 || (codes && row.codes.length > 0)
          return (
            <tr
              {...measure}
              key={row.key}
              aria-rowindex={index}
              data-value={row.name}
              data-stop={row.key}
              tabIndex={-1}
              aria-current={isLit ? 'true' : undefined}
              className={cn(
                // 44 px tall for a finger.
                'border-b outline-none focus-visible:bg-muted pointer-coarse:h-11',
                isLit && tone.className,
                row.fresh && 'bg-primary/[0.06]',
              )}
              style={isLit ? tone.style : undefined}
            >
              <td
                className="py-2 pr-2 align-top"
                // The left edge of a lit value in the dimension chips' outline hue, as Ask outlines
                // a value; of a new one in the primary blue.
                style={
                  isLit
                    ? { boxShadow: 'inset 2px 0 0 oklch(0.62 0.14 var(--chip-h))' }
                    : row.fresh
                      ? { boxShadow: 'inset 2px 0 0 var(--primary)' }
                      : undefined
                }
              >
                {/* The icon stays beside the name, however long the name is. */}
                <span className="flex min-h-6 min-w-0 items-start gap-2.5 pl-2">
                  <span className="flex h-6 shrink-0 items-center text-muted-foreground">
                    {row.waiting ? (
                      <HourglassIcon aria-hidden className="size-3.5" />
                    ) : (
                      <TagIcon aria-hidden className="size-3.5" />
                    )}
                  </span>
                  <span className="flex min-h-6 min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
                    {row.waiting || row.fresh ? (
                      <span className="font-medium">
                        <Highlight text={row.name} query={query} />
                      </span>
                    ) : (
                      <NameCard
                        of={{ kind: 'value', name: row.name, of: d.name }}
                        label={row.name}
                        here
                        trigger={
                          <span className={cn('rounded-sm font-medium', OPENS)}>
                            <Highlight text={row.name} query={query} />
                          </span>
                        }
                      />
                    )}
                    {row.fresh && <NewPill />}
                    {row.again && (
                      <span className="text-xs text-muted-foreground">in your list</span>
                    )}
                    {row.waiting && (
                      <span className="text-xs text-muted-foreground">
                        {row.waiting.decides
                          ? `${row.waiting.mine ? 'You' : row.waiting.by} suggested it`
                          : `Waits for ${waitsFor}`}
                      </span>
                    )}
                  </span>
                </span>
                {said && (
                  <span className="flex flex-wrap items-center gap-1 pt-1 pl-8 @lg:hidden">
                    <Said row={row} codes={codes} query={query} />
                  </span>
                )}
                {/* In a narrow place Publish and Leave out go under the name, as its words do. */}
                {acting && row.waiting?.decides && (
                  <span className="flex pt-1 pl-8 @lg:hidden">{actions?.(row)}</span>
                )}
              </td>
              <td className="py-2 pr-2 align-top @max-lg:hidden">
                <span className="flex min-h-6 flex-wrap items-center gap-1">
                  <Said row={row} codes={false} query={query} />
                </span>
              </td>
              {codes && (
                <td className="py-2 pr-2 align-top @max-lg:hidden">
                  <span className="flex min-h-6 flex-wrap items-center gap-1">
                    {row.codes.map((code) => (
                      <code key={code} className="font-mono text-xs">
                        <Highlight text={code} query={query} />
                      </code>
                    ))}
                  </span>
                </td>
              )}
              <td className="py-2 text-right align-top leading-6 text-muted-foreground tabular-nums">
                {row.items ? n(row.items) : ''}
              </td>
              {acting && <td className="py-1 align-top @max-lg:hidden">{actions?.(row)}</td>}
              {menus && (
                // Focus comes back here, by the row's key, once the row closes after an edit.
                <td data-row={row.key} className="py-1 text-right align-top">
                  {menu?.(row)}
                </td>
              )}
            </tr>
          )
        }}
      />
    </table>
  )
}

/** A live value's menu, for whoever publishes the values: Edit, and Merge into… */
function RowMenu({
  name,
  onEdit,
  onMerge,
}: {
  name: string
  onEdit: () => void
  /** None when the dimension has no other value to merge it into. */
  onMerge?: () => void
}) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={<Button variant="ghost" size="icon" aria-label={`Edit or merge ${name}`} />}
      >
        <EllipsisIcon />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-44">
        <DropdownMenuItem onClick={onEdit}>
          <PencilIcon />
          Edit
        </DropdownMenuItem>
        {onMerge && (
          <DropdownMenuItem onClick={onMerge}>
            <GitMergeIcon />
            Merge into…
          </DropdownMenuItem>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

/**
 * One value merged into another, in its row: find the other by name, as the service finds it, read
 * what the merge does in plain words, then merge. Its name and other names become the other's
 * other names, its codes go with it, and the context items that apply to it apply to the other.
 */
function MergeValue({
  d,
  dimensionKey,
  row,
  onClose,
}: {
  d: Definition
  dimensionKey: string
  row: Row
  /** Closes it, with the row that takes focus: the one merged into, once merged. */
  onClose: (focus?: string) => void
}) {
  const write = useWrite()
  const id = React.useId()
  const [query, setQuery] = React.useState('')
  const asked = useDebounced(query.trim())
  const [into, setInto] = React.useState<Row | null>(null)
  const [problem, setProblem] = React.useState<string | null>(null)
  const [busy, setBusy] = React.useState(false)
  const go = React.useRef<HTMLButtonElement>(null)
  // A value chosen, focus goes to the button that merges it; chosen again, back to the search.
  React.useEffect(() => {
    if (into) go.current?.focus()
  }, [into])
  // The values the words find, or with none the ones context names most: never the whole list.
  const read = useInfiniteQuery({
    ...valueListQuery({ dimension: dimensionKey, q: asked, list: 'named' }),
    placeholderData: keepPreviousData,
  })
  const page = read.data?.pages[0]
  // "No other value" is said only once the answer for these very words is in.
  const settled = asked === query.trim() && !read.isPlaceholderData && !read.isPending
  const shown = (page?.values ?? [])
    .filter((v) => v.key !== row.key)
    .slice(0, 6)
    .map(rowOf)
  const said = [row.name, ...row.aliases]

  const merge = async () => {
    if (!into) return
    setBusy(true)
    setProblem(null)
    try {
      const done = await write('mergeValues', { value: row.key, into: into.key })
      toast(`${row.name} is merged into ${done.into.name}`)
      onClose(into.key)
    } catch (error) {
      setProblem(toApiError(error).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div
      role="group"
      aria-labelledby={`${id}-title`}
      className="flex flex-col gap-3"
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          e.stopPropagation()
          onClose()
        }
      }}
    >
      <p id={`${id}-title`} className="flex items-center gap-2 text-sm font-medium">
        <GitMergeIcon aria-hidden className="size-3.5 text-muted-foreground" />
        Merge {row.name} into another value of {d.name}
      </p>
      {into ? (
        <div className="flex flex-col gap-2 rounded-md border bg-background p-3 text-sm">
          <p className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <TagIcon aria-hidden className="size-3.5 text-muted-foreground" />
            <span className="font-medium">{into.name}</span>
            <span className="text-muted-foreground">also</span>
            {[...into.aliases, ...said].map((word) => (
              <TagChip
                key={word}
                tone="term"
                icon={<EqualIcon aria-hidden />}
                className={cn('max-w-48', said.includes(word) && 'bg-primary/[0.06]')}
              >
                {word}
              </TagChip>
            ))}
            <Button variant="ghost" className="ml-auto" onClick={() => setInto(null)}>
              Choose another
            </Button>
          </p>
          <p className="max-w-reading text-muted-foreground">
            {row.name} becomes another name of {into.name}
            {row.codes.length > 0 &&
              `, and its ${row.codes.length === 1 ? 'code' : 'codes'} in your data ${row.codes.join(', ')} ${row.codes.length === 1 ? 'goes' : 'go'} with it`}
            .{' '}
            {row.items
              ? `The ${row.items === 1 ? 'context item' : `${n(row.items)} context items`} that ${row.items === 1 ? 'applies' : 'apply'} to ${row.name} will apply to ${into.name}.`
              : `No context item applies to ${row.name}.`}{' '}
            {row.name} is then no longer a value of {d.name}.
          </p>
        </div>
      ) : (
        <Command shouldFilter={false} className="h-auto rounded-md border bg-background">
          <CommandInput
            autoFocus
            aria-label={`Find the value to merge ${row.name} into`}
            placeholder={`Find a value of ${d.name}`}
            value={query}
            onValueChange={setQuery}
          />
          <CommandList>
            {settled && <CommandEmpty>No other value of {d.name} is called that.</CommandEmpty>}
            {shown.map((r) => (
              <CommandItem key={r.key} value={r.key} onSelect={() => setInto(r)}>
                <TagIcon aria-hidden className="text-muted-foreground" />
                <span className="font-medium">{r.name}</span>
                {r.aliases.length > 0 && (
                  <span className="truncate text-muted-foreground">
                    also {r.aliases.join(', ')}
                  </span>
                )}
              </CommandItem>
            ))}
          </CommandList>
        </Command>
      )}
      {problem && <FieldError>{problem}</FieldError>}
      <span className="flex justify-end gap-2">
        <Button variant="ghost" onClick={() => onClose()}>
          Cancel
        </Button>
        <Button ref={go} disabled={busy || !into} onClick={() => void merge()}>
          {into ? `Merge into ${into.name}` : 'Merge'}
        </Button>
      </span>
    </div>
  )
}

/**
 * The row at the top of the table that adds one value: its name, other names, and the code in your
 * data under a fold. A word or a code another value has is said at the word, before it is sent.
 * Enter adds it and opens the next one, so a short list goes in without the mouse.
 */
function AddRow({
  cols,
  d,
  dimensionKey,
  held,
  start,
  publisher,
  onClose,
}: {
  cols: number
  d: Definition
  dimensionKey: string
  /** The values that wait: the service says which live ones hold the words. */
  held: readonly HeldValue[]
  /** The name to start from: the words a search found nothing for. */
  start?: string
  publisher: ReturnType<typeof usePublisher>
  onClose: () => void
}) {
  const write = useWrite()
  return (
    <tr className="border-b bg-muted/50">
      <td colSpan={cols} className="p-3">
        <ValueForm
          label="Add a value"
          dimension={d.name}
          dimensionKey={dimensionKey}
          start={start}
          keyOf={(name) => valueKeyOf(dimensionKey, name)}
          held={held}
          submit={publisher.publishes ? 'Publish' : 'Suggest'}
          cancel="Done"
          again
          line={<Who publishes={publisher.publishes} line={publisher.line(false)} />}
          onCancel={onClose}
          onSubmit={async (written) => {
            const done = await write('addValues', { dimension: d.name, values: [written] })
            const what = done.values[0]?.name ?? 'The value'
            toast(
              done.outcome === 'published'
                ? `${what} is published`
                : `${what} waits for ${publisher.waitsFor}`,
            )
          }}
        />
      </td>
    </tr>
  )
}

/** Who publishes what the form sends, with its mark. */
const Who = ({ publishes, line }: { publishes: boolean; line: string }) => (
  <>
    {publishes ? (
      <CircleCheckIcon aria-hidden className="size-3.5 shrink-0" />
    ) : (
      <HourglassIcon aria-hidden className="size-3.5 shrink-0" />
    )}
    {line}
  </>
)

/** A line of the text with its name, other names or code changed: the rest as it was pasted. */
function lineWith(
  row: PastedRow,
  columns: boolean,
  codeFirst: boolean,
  change: Partial<PastedRow>,
) {
  const next = { ...row, ...change }
  if (!columns) return [next.name, ...next.aliases].join(', ')
  // A line with no code keeps its empty first cell, so its name is still read as the name.
  const others = next.aliases.join(', ')
  const cells = [
    ...(codeFirst ? [next.writtenAs[0] ?? ''] : []),
    next.name,
    ...(others ? [others] : []),
  ]
  return cells.join('\t')
}

/**
 * A pasted list, as the table it makes: the lines show as the table's rows, in name order, before
 * anything is published; a value already there says it is in your list. The service says which of
 * the dimension's values hold the pasted words (a dimension can hold 100,000). The lines that
 * can't go in wait above the table, each with its reason and a way to fix it; one being fixed stays
 * there, marked ready, until Done. One bar at the bottom says what goes in and who publishes it.
 */
function PasteList({
  d,
  dimensionKey,
  waiting,
  empty,
  publisher,
  onClose,
}: {
  d: Definition
  dimensionKey: string
  /** The values that wait, as the person may hold them. */
  waiting: readonly HeldValue[]
  empty: boolean
  publisher: ReturnType<typeof usePublisher>
  onClose: () => void
}) {
  const write = useWrite()
  const id = React.useId()
  const [text, setText] = React.useState('')
  const [first, setFirst] = React.useState<'code' | 'name' | undefined>()
  // The lines being fixed, by their place in the text: they stay with the fixes until Done.
  const [fixing, setFixing] = React.useState<ReadonlySet<number>>(new Set())
  const [problem, setProblem] = React.useState<string | null>(null)
  const [busy, setBusy] = React.useState(false)
  const read = pastedLines(dimensionKey, text, first)
  // The dimension's values that hold the pasted words, asked for once typing rests.
  const asking = useDebounced(
    JSON.stringify(
      read.lines
        .filter((l) => l.name)
        .map(({ name, aliases, writtenAs }) => ({ name, aliases, writtenAs })),
    ),
  )
  const asked = React.useMemo(
    () => JSON.parse(asking) as { name: string; aliases: string[]; writtenAs: string[] }[],
    [asking],
  )
  const holding = useQuery({
    ...heldValuesQuery({ dimension: dimensionKey, values: asked }),
    enabled: asked.length > 0,
    placeholderData: keepPreviousData,
  }).data
  const held = [...waiting, ...(holding ?? []).filter((h) => !waiting.some((w) => w.key === h.key))]
  const lines = pastedRows(d.name, read.lines, held)
  const fresh = lines.filter((l) => l.status === 'new')
  const there = lines.filter((l) => l.status === 'there')
  const textLines = text.split(/\r?\n/)
  // A line being fixed whose name was cleared reads as no value, but stays here to be written again.
  const cleared = [...fixing]
    .filter((at) => at < textLines.length && !textLines[at]!.trim())
    .map((at): PastedRow => ({
      at,
      text: '',
      name: '',
      aliases: [],
      writtenAs: [],
      key: null,
      status: 'fix',
      why: 'Write its name, or skip it.',
    }))
  const fixes = [...lines.filter((l) => l.status === 'fix' || fixing.has(l.at)), ...cleared].sort(
    (a, b) => a.at - b.at,
  )
  const toFix = fixes.filter((l) => l.status === 'fix').length
  const going = fresh.filter((l) => !fixing.has(l.at))
  // The values a line names again, each once, as they are: in your list.
  const again = [
    ...new Map(
      there.flatMap((l) => {
        const other = normalizeName(l.status === 'there' ? (l.other ?? l.name) : l.name)
        const h = held.find((x) => !x.waiting && normalizeName(x.name) === other)
        return h ? [[h.key, h] as const] : []
      }),
    ).values(),
  ]

  const table: Row[] = [
    ...again.map((h) => ({
      key: h.key,
      name: h.name,
      aliases: h.words.filter((w) => w !== h.name),
      codes: h.codes ?? [],
      items: 0,
      again: true,
    })),
    ...going.map((l) => ({
      key: `new:${l.at}`,
      name: l.name,
      aliases: l.aliases,
      codes: l.writtenAs,
      items: 0,
      fresh: true,
    })),
  ].sort((a, b) => a.name.localeCompare(b.name, 'en'))

  const setLine = (at: number, line: string | null) => {
    const next = [...textLines]
    if (line === null) next.splice(at, 1)
    else next[at] = line
    setText(next.join('\n'))
  }
  const skip = (at: number) => {
    setLine(at, null)
    // The lines after it move up one.
    setFixing(new Set([...fixing].filter((x) => x !== at).map((x) => (x > at ? x - 1 : x))))
  }
  const done = (at: number) => setFixing(new Set([...fixing].filter((x) => x !== at)))

  const publish = async () => {
    if (!going.length) return
    setBusy(true)
    setProblem(null)
    try {
      const sent = await write('addValues', {
        dimension: d.name,
        values: going.map(({ name, aliases, writtenAs }) => ({ name, aliases, writtenAs })),
      })
      toast(
        sent.outcome === 'published'
          ? `${valueCount(sent.values.length)} ${sent.values.length === 1 ? 'is' : 'are'} published`
          : `${valueCount(sent.values.length)} ${sent.values.length === 1 ? 'waits' : 'wait'} for ${publisher.waitsFor}`,
      )
      // What still needs a change stays in the box; the rest is done.
      const kept = new Set(fixes.map((l) => l.at))
      const left = textLines.filter((_, at) => kept.has(at))
      setText(left.join('\n'))
      setFixing(new Set())
      if (!left.length) onClose()
    } catch (error) {
      setProblem(toApiError(error).message)
    } finally {
      setBusy(false)
    }
  }

  const hero = empty && !text.trim()
  const verb = publisher.publishes
    ? `Publish ${going.length ? valueCount(going.length) : 'values'}`
    : publisher.to
      ? `Send ${going.length ? valueCount(going.length) : 'values'} to ${publisher.to}`
      : `Suggest ${going.length ? valueCount(going.length) : 'values'}`

  return (
    <div className="flex flex-col gap-3">
      <div
        className={cn(
          'flex flex-col gap-2 rounded-md bg-muted/50 p-3',
          hero && 'items-center border border-dashed p-6 text-center',
        )}
      >
        {hero && (
          <>
            <p className="font-medium">Paste {d.name}’s values</p>
            <p className="max-w-reading text-sm text-muted-foreground">
              Copy the list from your data tool, a spreadsheet or a message, and paste it here.
              Nothing is published until you say so.
            </p>
          </>
        )}
        <Textarea
          id={`${id}-list`}
          autoFocus
          aria-label="Values to add, one per line"
          spellCheck={false}
          rows={hero ? 5 : 3}
          value={text}
          placeholder={'Affiliate, Partners\nPaid social\nReferral'}
          onChange={(e) => setText(e.target.value)}
          // Columns pasted from a spreadsheet line up: a code such as paid_social fits one stop.
          style={{ tabSize: '7rem' }}
          className={cn('border-0 bg-background shadow-none', hero && 'max-w-md text-left')}
        />
        <p className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
          <span>One value per line</span>
          <span>
            Other names after commas: <b className="font-medium text-foreground">North, Northern</b>
          </span>
          {read.columns ? (
            <span>
              Two columns: the first is read as{' '}
              {read.codeFirst ? 'the code in your data' : 'the name'}.{' '}
              <button
                type="button"
                className="underline underline-offset-2 hover:text-foreground"
                onClick={() => setFirst(read.codeFirst ? 'name' : 'code')}
              >
                Read it as {read.codeFirst ? 'the name' : 'the code'}
              </button>
            </span>
          ) : (
            <span>From a spreadsheet, copy the code and name columns</span>
          )}
        </p>
      </div>
      {fixes.length > 0 && (
        <div role="group" aria-labelledby={`${id}-fixes`} className="flex flex-col gap-2">
          <p
            id={`${id}-fixes`}
            className={cn(
              'flex items-center gap-2 text-sm font-medium',
              toFix ? 'text-destructive' : 'text-muted-foreground',
            )}
          >
            <TriangleAlertIcon aria-hidden className="size-3.5 shrink-0" />
            {toFix
              ? `${n(toFix)} ${toFix === 1 ? 'line needs' : 'lines need'} a change before ${toFix === 1 ? 'it goes' : 'they go'} in`
              : 'Lines you changed'}
          </p>
          {fixes.map((line) => (
            <div
              key={line.at}
              className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b pb-2"
            >
              <Input
                aria-label={`Name on line ${n(line.at + 1)}`}
                autoComplete="off"
                value={line.name}
                aria-invalid={line.status === 'fix' || undefined}
                className="w-56 max-w-full @max-lg:basis-full"
                onChange={(e) => {
                  setFixing(new Set([...fixing, line.at]))
                  setLine(
                    line.at,
                    lineWith(line, read.columns, read.codeFirst, { name: e.target.value }),
                  )
                }}
              />
              <span
                className={cn(
                  'flex min-w-0 flex-1 items-center gap-1.5 text-sm @max-lg:basis-full',
                  line.status === 'fix' ? 'text-destructive' : 'text-muted-foreground',
                )}
              >
                {line.status === 'fix' ? (
                  line.why
                ) : (
                  <>
                    <CircleCheckIcon aria-hidden className="size-3.5 shrink-0" />
                    {line.status === 'there' ? 'It is there already.' : 'Ready to go in.'}
                  </>
                )}
              </span>
              <span className="ml-auto flex gap-1">
                {line.status === 'fix' && line.drop && (
                  <Button
                    variant="ghost"
                    onClick={() => {
                      // Ready now, it stays with the fixes until Done, as a line being fixed does.
                      setFixing(new Set([...fixing, line.at]))
                      setLine(
                        line.at,
                        lineWith(
                          line,
                          read.columns,
                          read.codeFirst,
                          line.drop!.field === 'code'
                            ? { writtenAs: [] }
                            : { aliases: line.aliases.filter((a) => a !== line.drop!.word) },
                        ),
                      )
                    }}
                  >
                    Leave out “{line.drop.word}”
                  </Button>
                )}
                {line.status === 'fix' ? (
                  <Button variant="ghost" onClick={() => skip(line.at)}>
                    Skip it
                  </Button>
                ) : (
                  <Button variant="outline" onClick={() => done(line.at)}>
                    Done
                  </Button>
                )}
              </span>
            </div>
          ))}
        </div>
      )}
      {table.length > 0 && (
        <ValuesTable d={d} entries={table.map(rowEntry)} waitsFor={publisher.waitsFor} />
      )}
      {problem && <FieldError>{problem}</FieldError>}
      {lines.length > 0 && (
        <div
          role="group"
          aria-label="What goes in"
          className="sticky bottom-0 z-raised flex flex-wrap items-center gap-x-4 gap-y-2 rounded-md border bg-background px-3 py-2 shadow-lift"
        >
          <p className="flex flex-wrap items-baseline gap-x-2 text-sm">
            <b className="font-medium">
              {going.length
                ? `${n(going.length)} new ${going.length === 1 ? 'value' : 'values'}`
                : 'Nothing new yet'}
            </b>
            {there.length > 0 && (
              <span className="text-muted-foreground">
                {n(there.length)} {there.length === 1 ? 'is' : 'are'} already there
              </span>
            )}
            {toFix > 0 && <span className="text-destructive">{n(toFix)} to change</span>}
          </p>
          <p className="flex items-center gap-2 text-xs text-muted-foreground">
            {publisher.publishes ? (
              <CircleCheckIcon aria-hidden className="size-3.5 shrink-0" />
            ) : (
              <HourglassIcon aria-hidden className="size-3.5 shrink-0" />
            )}
            {publisher.line(going.length !== 1)}
          </p>
          <span className="ml-auto flex gap-2">
            <Button
              variant="ghost"
              onClick={() => {
                setText('')
                setFixing(new Set())
                onClose()
              }}
            >
              Cancel
            </Button>
            <Button disabled={busy || !going.length} onClick={() => void publish()}>
              {verb}
            </Button>
          </span>
        </div>
      )}
    </div>
  )
}
