import * as React from 'react'
import { useQuery } from '@tanstack/react-query'
import { normalizeName } from '@domain/normalize-name'
import {
  clashWords,
  pastedLines,
  pastedRows,
  valueClash,
  valueKeyOf,
  valuePart,
  type HeldValue,
  type PastedRow,
  type ValueClash,
} from '@domain/values'
import { toApiError } from '@/api/errors'
import { useVocabulary, useWrite, waitingValuesQuery } from '@/api/queries'
import {
  CircleCheckIcon,
  ClipboardPasteIcon,
  EqualIcon,
  HourglassIcon,
  PlusIcon,
  TagIcon,
  TriangleAlertIcon,
} from '@/components/icons'
import { FoldTrigger } from '@/components/footnote/fold'
import { NameCard } from '@/components/footnote/name-card'
import { NameChips, withNames } from '@/components/footnote/name-chips'
import { OPENS, TagChip } from '@/components/footnote/tag-chip'
import { WindowRows, type WindowRowsHandle } from '@/components/footnote/window-rows'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Collapsible, CollapsibleContent } from '@/components/ui/collapsible'
import { Field, FieldDescription, FieldError, FieldLabel } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import type { Definition } from '@/lib/definitions'
import { useRoute } from '@/lib/router'
import { toast } from '@/lib/toast'
import { chipTone } from '@/lib/tones'
import { cn } from '@/lib/utils'
import { useDomains, useFacts, useMe } from '@/lib/workspace'

// A dimension's values on its page (values without figures; the dimension values scout, way B): a
// table of its values with their other names, the code in your data when one has it, and how many
// context items apply to each. Values that wait for an owner are in it too, for whoever added them
// and whoever publishes them: the one sees who they wait for, the other publishes them there or
// leaves them out. Two ways to add more: a row at the top of the table, one value after another,
// or a pasted list, whose lines show as the table's new rows before anything is published, with
// the lines that can't go in above it, each with its reason and a way to fix it. An owner of the
// dimension's domain or an admin publishes what is added at once; anyone else's wait for one.
// Footnote reads no value from the data: these are the values context is written about. A value
// has no page of its own yet: a click on one anywhere else opens its dimension here, at its row,
// lit. A long list (Campaign has 2,400) draws only the rows in view.
// The code in your data (`NO` for Norway) waits under a fold: most values never need one, and the
// line under it says, in the value's own words, what it does: an agent's filter finds the value by
// it, a question never does. The name as snake_case (`paid_social` for Paid social) is the value's
// key, read as a code already. A word or a code another value has is refused at the word.

const n = (x: number) => x.toLocaleString('en-GB')
const valueCount = (x: number) => `${n(x)} ${x === 1 ? 'value' : 'values'}`
/** Words after commas, each once: "Norge, NO" is two. */
const words = (text: string) => [
  ...new Set(
    text
      .split(',')
      .map((word) => word.trim())
      .filter(Boolean),
  ),
]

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

export default function DimensionValues({ d }: { d: Definition }) {
  const write = useWrite()
  const id = React.useId()
  const facts = useFacts()
  const vocabulary = useVocabulary()
  const publisher = usePublisher(d)
  const values = React.useMemo(() => d.values ?? [], [d.values])
  const waitingRead = useQuery(waitingValuesQuery(d.name)).data
  const waiting = React.useMemo(() => waitingRead ?? [], [waitingRead])
  // The value a click elsewhere opened this dimension at (`?value=Norway`): lit, and in sight.
  const at = useRoute().query.get('value')
  const [mode, setMode] = React.useState<'list' | 'add' | 'paste'>('list')
  const [deciding, setDeciding] = React.useState<string | null>(null)
  const empty = !values.length && !waiting.length
  // An empty dimension opens on the paste box: a list is how most dimensions get their values.
  const shown = empty && mode === 'list' ? 'paste' : mode

  // The keys as the vocabulary names the values, so a word, a name or a code is matched as the
  // service matches it; a value the vocabulary doesn't hold yet takes the key its name makes.
  const dimension = vocabulary.dimensions.find((x) => x.name === d.name)
  const dimensionKey = `dim:${dimension?.id ?? valuePart(d.name)}`
  const keyOf = React.useCallback(
    (name: string) => {
      const i = dimension?.valueNames.indexOf(name) ?? -1
      return i >= 0
        ? `val:${dimension!.id}/${dimension!.valueIds[i]}`
        : (valueKeyOf(dimensionKey, name) ?? name)
    },
    [dimension, dimensionKey],
  )
  const held = React.useMemo<HeldValue[]>(
    () => [
      ...values.map((v) => ({
        key: keyOf(v.name),
        name: v.name,
        words: [v.name, ...v.aliases],
        codes: v.writtenAs,
        waiting: false,
      })),
      ...waiting.map((w) => ({
        key: w.key,
        name: w.name,
        words: [w.name, ...w.aliases],
        codes: w.writtenAs,
        waiting: true,
      })),
    ],
    [values, waiting, keyOf],
  )

  // How many context items apply to each value, as its card counts them: none archived.
  const items = React.useMemo(() => {
    const count = new Map<string, number>()
    for (const f of facts) {
      if (f.status === 'Archived') continue
      for (const name of new Set(
        (f.values ?? []).filter((v) => v.dimension === d.name).map((v) => v.name),
      ))
        count.set(name, (count.get(name) ?? 0) + 1)
    }
    return count
  }, [facts, d.name])

  const rows = React.useMemo<Row[]>(
    () =>
      [
        ...values.map((v) => ({
          key: keyOf(v.name),
          name: v.name,
          aliases: v.aliases,
          codes: v.writtenAs,
          items: items.get(v.name) ?? 0,
        })),
        // By suggestion: two people can suggest the same value, and each waits as a row.
        ...waiting.map((w) => ({
          key: `waiting:${w.id}`,
          name: w.name,
          aliases: w.aliases,
          codes: w.writtenAs,
          items: 0,
          waiting: { id: w.id, by: w.by.name ?? 'Someone', mine: w.mine, decides: w.decides },
        })),
      ].sort((a, b) => a.name.localeCompare(b.name, 'en')),
    [values, waiting, items, keyOf],
  )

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

  return (
    <section aria-labelledby={`${id}-label`} className="@container flex flex-col gap-2">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
        <h3 id={`${id}-label`} className="text-sm font-medium">
          Values{' '}
          {values.length > 0 && (
            <span className="text-xs font-normal text-muted-foreground tabular-nums">
              {n(values.length)}
            </span>
          )}
        </h3>
        <span className="flex items-center gap-1">
          <Button
            variant="ghost"
            aria-pressed={shown === 'add'}
            onClick={() => setMode(shown === 'add' ? 'list' : 'add')}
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
          rows={rows}
          held={held}
          empty={empty}
          publisher={publisher}
          onClose={() => setMode('list')}
        />
      ) : (
        <ValuesTable
          d={d}
          rows={rows}
          lit={at}
          before={(cols) =>
            shown === 'add' && (
              <AddRow
                cols={cols}
                d={d}
                dimensionKey={dimensionKey}
                held={held}
                publisher={publisher}
                onClose={() => setMode('list')}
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
    </section>
  )
}

/** The New pill of a value a pasted list adds. */
const NewPill = () => (
  <Badge variant="outline" className="border-primary/40 text-primary">
    New
  </Badge>
)

/** A value's other names as chips, and its code in your data. */
function Said({ row, codes }: { row: Row; codes: boolean }) {
  return (
    <>
      {row.aliases.map((word) => (
        <TagChip key={word} tone="term" icon={<EqualIcon aria-hidden />} className="max-w-48">
          {word}
        </TagChip>
      ))}
      {codes &&
        row.codes.map((code) => (
          <code key={code} className="font-mono text-xs text-muted-foreground">
            {code}
          </code>
        ))}
    </>
  )
}

/**
 * The values as a table: name, other names, the code in your data when any value has one, and how
 * many items apply. In a narrow place (a phone, the side panel) the other names and the code go
 * under the name. `before` is the add row; `actions` a waiting value's Publish and Leave out.
 */
function ValuesTable({
  d,
  rows,
  lit,
  before,
  actions,
  waitsFor,
}: {
  d: Definition
  rows: readonly Row[]
  lit?: string | null
  /** The add row, as wide as the table's columns. */
  before?: (cols: number) => React.ReactNode
  actions?: (row: Row) => React.ReactNode
  waitsFor: string
}) {
  const handle = React.useRef<WindowRowsHandle>(null)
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
  const acting = rows.some((r) => r.waiting?.decides)
  const cols = 3 + (codes ? 1 : 0) + (acting ? 1 : 0)
  const tone = chipTone('dimension')
  return (
    <table aria-label={`Values of ${d.name}`} className="w-full text-sm">
      <thead>
        <tr className="border-b text-left text-xs text-muted-foreground">
          <th scope="col" className="py-2 pr-2 pl-2 font-normal">
            Name
          </th>
          <th
            scope="col"
            className="py-2 pr-2 font-normal @max-lg:hidden"
            // The other names take the room the name leaves; they share it with the code, and with
            // Publish and Leave out when a value waits for the person.
            style={{ width: `${58 - (codes ? 20 : 0) - (acting ? 22 : 0)}%` }}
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
        </tr>
      </thead>
      <WindowRows
        entries={rows}
        keyOf={(r) => r.key}
        estimate={() => 41}
        colSpan={cols}
        keep={[litKey]}
        handle={handle}
        before={before?.(cols)}
        render={(row, measure) => {
          const isLit = row.key === litKey
          const said = row.aliases.length > 0 || (codes && row.codes.length > 0)
          return (
            <tr
              {...measure}
              key={row.key}
              data-value={row.name}
              aria-current={isLit ? 'true' : undefined}
              className={cn('border-b', isLit && tone.className, row.fresh && 'bg-primary/[0.06]')}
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
                <span className="flex min-h-6 min-w-0 flex-wrap items-center gap-x-2 gap-y-1 pl-2">
                  {row.waiting ? (
                    <HourglassIcon aria-hidden className="size-3.5 text-muted-foreground" />
                  ) : (
                    <TagIcon aria-hidden className="size-3.5 text-muted-foreground" />
                  )}
                  {row.waiting || row.fresh ? (
                    <span className="font-medium">{row.name}</span>
                  ) : (
                    <NameCard
                      of={{ kind: 'value', name: row.name, of: d.name }}
                      label={row.name}
                      here
                      trigger={
                        <span className={cn('rounded-sm font-medium', OPENS)}>{row.name}</span>
                      }
                    />
                  )}
                  {row.fresh && <NewPill />}
                  {row.again && <span className="text-xs text-muted-foreground">in your list</span>}
                  {row.waiting && (
                    <span className="text-xs text-muted-foreground">
                      {row.waiting.decides
                        ? `${row.waiting.mine ? 'You' : row.waiting.by} suggested it`
                        : `Waits for ${waitsFor}`}
                    </span>
                  )}
                </span>
                {said && (
                  <span className="flex flex-wrap items-center gap-1 pt-1 pl-2 @lg:hidden">
                    <Said row={row} codes={codes} />
                  </span>
                )}
                {/* In a narrow place Publish and Leave out go under the name, as its words do. */}
                {acting && row.waiting?.decides && (
                  <span className="flex pt-1 pl-2 @lg:hidden">{actions?.(row)}</span>
                )}
              </td>
              <td className="py-2 pr-2 align-top @max-lg:hidden">
                <span className="flex min-h-6 flex-wrap items-center gap-1">
                  <Said row={row} codes={false} />
                </span>
              </td>
              {codes && (
                <td className="py-2 pr-2 align-top @max-lg:hidden">
                  <span className="flex min-h-6 flex-wrap items-center gap-1">
                    {row.codes.map((code) => (
                      <code key={code} className="font-mono text-xs">
                        {code}
                      </code>
                    ))}
                  </span>
                </td>
              )}
              <td className="py-2 text-right align-top leading-6 text-muted-foreground tabular-nums">
                {row.items ? n(row.items) : ''}
              </td>
              {acting && <td className="py-1 align-top @max-lg:hidden">{actions?.(row)}</td>}
            </tr>
          )
        }}
      />
    </table>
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
  publisher,
  onClose,
}: {
  cols: number
  d: Definition
  dimensionKey: string
  held: readonly HeldValue[]
  publisher: ReturnType<typeof usePublisher>
  onClose: () => void
}) {
  const write = useWrite()
  const id = React.useId()
  const nameBox = React.useRef<HTMLInputElement>(null)
  const [name, setName] = React.useState('')
  const [aliases, setAliases] = React.useState<string[]>([])
  const [alias, setAlias] = React.useState('')
  const [code, setCode] = React.useState('')
  const [problem, setProblem] = React.useState<string | null>(null)
  const [busy, setBusy] = React.useState(false)
  // Each value starts its code folded again: most need none.
  const [round, setRound] = React.useState(0)
  const named = withNames(aliases, alias)
  const key = name.trim() ? valueKeyOf(dimensionKey, name.trim()) : null
  const clash: ValueClash | null = key
    ? valueClash({ key, name: name.trim(), aliases: named, writtenAs: words(code) }, held)
    : null

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!name.trim()) return setProblem('Write the value’s name.')
    if (clash) return nameBox.current?.focus()
    setBusy(true)
    setProblem(null)
    try {
      const done = await write('addValues', {
        dimension: d.name,
        values: [{ name: name.trim(), aliases: named, writtenAs: words(code) }],
      })
      const what = done.values[0]?.name ?? 'The value'
      toast(
        done.outcome === 'published'
          ? `${what} is published`
          : `${what} waits for ${publisher.waitsFor}`,
      )
      setName('')
      setAliases([])
      setAlias('')
      setCode('')
      setRound((r) => r + 1)
      nameBox.current?.focus()
    } catch (error) {
      setProblem(toApiError(error).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <tr className="border-b bg-muted/50">
      <td colSpan={cols} className="p-3">
        <form
          onSubmit={(e) => void submit(e)}
          aria-label="Add a value"
          className="flex flex-col gap-3"
        >
          <div className="grid gap-3 @lg:grid-cols-2">
            <Field>
              <FieldLabel htmlFor={`${id}-name`}>Name</FieldLabel>
              <Input
                ref={nameBox}
                id={`${id}-name`}
                autoFocus
                autoComplete="off"
                value={name}
                aria-invalid={clash?.field === 'name' || undefined}
                aria-describedby={clash ? `${id}-clash` : undefined}
                onChange={(e) => setName(e.target.value)}
              />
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
                describedBy={clash?.field === 'alias' ? `${id}-clash` : `${id}-aliases-help`}
                invalid={clash?.field === 'alias'}
              />
              <FieldDescription id={`${id}-aliases-help`}>
                Words people say for it. A comma or Enter adds one.
              </FieldDescription>
            </Field>
          </div>
          {clash && (
            <p id={`${id}-clash`} className="flex items-start gap-2 text-sm text-destructive">
              <TriangleAlertIcon aria-hidden className="mt-0.5 size-3.5 shrink-0" />
              <span>
                {clashWords(clash, d.name)}
                {clash.field === 'alias' && ' Remove it here.'}
              </span>
            </p>
          )}
          <CodeInYourData
            key={round}
            id={`${id}-written`}
            dimension={d.name}
            name={name.trim()}
            code={code}
            onCode={setCode}
            invalid={clash?.field === 'code'}
          />
          {problem && <FieldError>{problem}</FieldError>}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="flex items-center gap-2 text-sm text-muted-foreground">
              {publisher.publishes ? (
                <CircleCheckIcon aria-hidden className="size-3.5 shrink-0" />
              ) : (
                <HourglassIcon aria-hidden className="size-3.5 shrink-0" />
              )}
              {publisher.line(false)}
            </p>
            <span className="ml-auto flex gap-2">
              <Button type="button" variant="ghost" onClick={onClose}>
                Done
              </Button>
              <Button type="submit" disabled={busy || !name.trim() || !!clash}>
                {publisher.publishes ? 'Publish' : 'Suggest'}
              </Button>
            </span>
          </div>
          <p className="text-xs text-muted-foreground">
            Enter adds it and opens the next one, so a short list goes in without the mouse.
          </p>
        </form>
      </td>
    </tr>
  )
}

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
 * A pasted list, as the table it makes: the lines show as the table's new rows, in name order,
 * before anything is published; a value already there says it is in your list. The lines that
 * can't go in wait above the table, each with its reason and a way to fix it; one being fixed stays
 * there, marked ready, until Done. One bar at the bottom says what goes in and who publishes it.
 */
function PasteList({
  d,
  dimensionKey,
  rows,
  held,
  empty,
  publisher,
  onClose,
}: {
  d: Definition
  dimensionKey: string
  rows: readonly Row[]
  held: readonly HeldValue[]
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
  const again = new Set(
    there.map((l) => normalizeName(l.status === 'there' ? (l.other ?? l.name) : l.name)),
  )

  const table: Row[] = [
    ...rows.map((r) => (again.has(normalizeName(r.name)) ? { ...r, again: true } : r)),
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
      {(rows.length > 0 || going.length > 0) && (
        <ValuesTable d={d} rows={table} waitsFor={publisher.waitsFor} />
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

/**
 * The code your data stores for a value, folded: most values need none. It opens by itself when
 * it holds one, and the line under it says what the code does with this value's own words. The
 * name as snake_case needs none written: the value's key is read as a code.
 */
function CodeInYourData({
  id,
  dimension,
  name,
  code,
  onCode,
  invalid,
}: {
  id: string
  dimension: string
  name: string
  code: string
  onCode: (code: string) => void
  /** Another value has the code: the field is marked, and opens. */
  invalid?: boolean
}) {
  const codes = words(code)
  const [open, setOpen] = React.useState(codes.length > 0)
  // The name as a code in the data, such as paid_social for Paid social: the value's key reads as
  // one, so an agent's filter finds it with nothing written.
  const example = name && valuePart(name)
  const plain = example && normalizeName(example) !== normalizeName(name) ? example : null
  const read = plain && !codes.some((c) => normalizeName(c) === plain) ? [...codes, plain] : codes
  return (
    <Collapsible open={open || invalid} onOpenChange={setOpen} className="flex flex-col gap-2">
      <p>
        <FoldTrigger
          variant="inline"
          // Folded again, it still says the code it holds, which is sent with the value.
          label={`Your data stores a code for it${!open && codes.length ? `: ${codes.join(', ')}` : ''}`}
          className="-ml-1 px-1 text-sm text-muted-foreground"
        />
      </p>
      <CollapsibleContent>
        <Field>
          <FieldLabel htmlFor={id}>Code in your data</FieldLabel>
          <Input
            id={id}
            autoComplete="off"
            spellCheck={false}
            value={code}
            placeholder={plain ? undefined : 'NO'}
            aria-invalid={invalid || undefined}
            aria-describedby={`${id}-line`}
            onChange={(e) => onCode(e.target.value)}
          />
          <p
            id={`${id}-line`}
            aria-live="polite"
            className="rounded-md bg-muted/50 px-2.5 py-2 text-xs leading-relaxed text-muted-foreground"
          >
            {codes.length ? (
              <>
                An agent that filters {dimension} by{' '}
                <span className="font-mono text-foreground">{read.join(' or ')}</span> finds{' '}
                <span className="font-medium text-foreground">{name || 'this value'}</span>. Words
                in a question never use it, so “{codes[0]}” in a sentence stays a plain word.
              </>
            ) : plain ? (
              <>
                An agent that filters {dimension} by{' '}
                <span className="font-mono text-foreground">{plain}</span> finds {name} already,
                with no code written. Fill this in only when your data stores something else, such
                as <span className="font-mono text-foreground">NO</span> for Norway.
              </>
            ) : (
              <>
                Fill it in only when your data stores something other than the name, such as{' '}
                <span className="font-mono text-foreground">NO</span> for Norway. Leave it empty
                when your data says “{name || 'the name'}”.
              </>
            )}
          </p>
        </Field>
      </CollapsibleContent>
    </Collapsible>
  )
}
