import * as React from 'react'
import type { FamilyParts } from '@/components/footnote/family-parts'
import type { Definition, Family } from '@/lib/definitions'

// The parts of a family's quick view of its own (FR-142): its name with what it is, the variant a
// search found it by, and under Variants the values its variants hold, the base and the usual
// variant marked in them, and how one is converted from another (definition-panel.tsx). A
// suggested family on the Names card draws with the same parts (suggested-family-peek.tsx). What
// they use of the app comes as their parts (family-parts.ts), so loading them splits nothing.

const Parts = React.createContext<FamilyParts | null>(null)

/** The app's parts a family's panel draws with, from the panel's own provider. */
export function useParts(): FamilyParts {
  const parts = React.useContext(Parts)
  if (!parts) throw new Error('A family panel draws inside FamilyPartsProvider.')
  return parts
}

/** Hands a family's panel the app's parts it draws with. */
export function FamilyPartsProvider({
  parts,
  children,
}: {
  parts: FamilyParts
  children: React.ReactNode
}) {
  return <Parts.Provider value={parts}>{children}</Parts.Provider>
}

const n = (x: number) => x.toLocaleString('en-GB')

/** "Jon Abara", "Jon Abara and Sofia Brandt", "A, B and C", each name in the ink colour. */
export function BoldNames({ names }: { names: readonly string[] }) {
  return names.map((name, i) => (
    <React.Fragment key={name}>
      {i > 0 && (i === names.length - 1 ? ' and ' : ', ')}
      <b>{name}</b>
    </React.Fragment>
  ))
}

/** The family's name with its stacked tile, and what it is in one line under it. */
export function FamilyHead({
  name,
  family,
  count,
  suggested,
  joining,
}: {
  name: string
  family: Pick<Family, 'by'>
  count: number
  suggested?: boolean
  joining?: boolean
}) {
  const P = useParts()
  return (
    <>
      <P.PeekTitle
        lead={<P.TypeTile d={{ type: 'metric', family: { ...family, variants: [] } }} size="lg" />}
      >
        {name}
      </P.PeekTitle>
      <p className="mt-1 pl-10 text-sm text-pretty text-muted-foreground">
        {joining
          ? `Family of ${n(count)} new ${count === 1 ? 'variant' : 'variants'}`
          : `${suggested ? 'Suggested family' : 'Family'} of ${n(count)} metrics`}
        , {P.familyBy({ by: family.by, variants: [] })}
      </p>
    </>
  )
}

/** A value of an axis, as a chip; the base or usual variant's says so inside it. */
type Value = { value: string; marks: string[] }

/** One axis and its values, the marked first; past `max`, the rest wait behind "N more". */
function ValueRow({ axis, values, max }: { axis: string; values: Value[]; max: number }) {
  const P = useParts()
  const [all, setAll] = React.useState(false)
  const shown = all ? values : values.slice(0, max)
  const firstNew = React.useRef<HTMLSpanElement>(null)
  React.useEffect(() => {
    if (all) firstNew.current?.focus()
  }, [all])
  return (
    <div className="grid grid-cols-(--cols-lead-23) items-start gap-3">
      <dt className="pt-0.5 text-xs leading-5 font-medium text-muted-foreground">{axis}</dt>
      <dd className="flex min-w-0 flex-wrap gap-1.5">
        {/* The spaces between chips and in them are for a screen reader: flex lays out none. */}
        {shown.map(({ value, marks }, i) => (
          <React.Fragment key={value}>
            <span
              ref={i === max ? firstNew : undefined}
              tabIndex={i === max ? -1 : undefined}
              className={P.cn(
                'inline-flex h-6 max-w-full items-center gap-1 rounded-md border px-2 text-xs outline-none',
                marks.length ? 'border-foreground/50 font-semibold' : 'text-foreground',
              )}
            >
              <span className="truncate">{value}</span>
              {marks.length > 0 && (
                <>
                  {' '}
                  <span className="font-normal text-muted-foreground">{marks.join(', ')}</span>
                </>
              )}
            </span>{' '}
          </React.Fragment>
        ))}
        {values.length > shown.length && (
          <P.Button
            variant="link"
            className="h-6 px-1.5 text-xs"
            onClick={() => setAll(true)}
            aria-label={`Show ${n(values.length - shown.length)} more values of ${axis}`}
          >
            {n(values.length - shown.length)} more
          </P.Button>
        )}
      </dd>
    </div>
  )
}

/**
 * What tells the family's variants apart, each axis with its values: those marked come first, the
 * rest in the order the variants give them. A long axis shows a few and "N more".
 */
export function ValueRows({
  by,
  values,
  marked = [],
}: {
  by: readonly string[]
  values: readonly (readonly string[])[]
  /** Variants whose values are marked, each value with what it is ("base", "usual"). */
  marked?: { values: readonly string[]; mark: string }[]
}) {
  return (
    <dl className="flex flex-col gap-2.5">
      {by.map((axis, i) => {
        const marksOf = (value: string) =>
          marked.flatMap((m) => (m.values[i] === value ? [m.mark] : []))
        const all = (values[i] ?? []).map((value) => ({ value, marks: marksOf(value) }))
        const ordered = [
          ...all.filter((v) => v.marks.length),
          ...all.filter((v) => !v.marks.length),
        ]
        return <ValueRow key={axis} axis={axis} values={ordered} max={i === 0 ? 8 : 6} />
      })}
    </dl>
  )
}

/** "USD and app": values in a sentence. */
const listed = (values: readonly string[]) => {
  const said = values.filter(Boolean)
  return said.length < 2 ? (said[0] ?? '') : `${said.slice(0, -1).join(', ')} and ${said.at(-1)}`
}

/** "EUR · web": a variant by the values that tell it apart. */
const valuesSaid = (values: readonly string[]) => values.filter(Boolean).join(' · ')

/** The values each axis holds, each once, in the order the variants give them. */
const axisValuesOf = (family: Family) =>
  family.by.map((_, i) => [
    ...new Set(family.variants.flatMap((v) => (v.values[i] ? [v.values[i]] : []))),
  ])

/** The variant a search found the family by, named, with its own words when they differ. */
export function FoundBy({ family, name }: { family: Family; name: string }) {
  const P = useParts()
  const variant = family.variants.find((v) => v.name.toLowerCase() === name.toLowerCase())
  if (!variant) return null
  const differs = family.meaning?.differing.includes(variant.name)
  return (
    <div
      role="note"
      className="mt-4 flex items-start gap-2.5 rounded-frame border bg-muted/60 py-2.5 pr-3 pl-3 text-sm"
    >
      <P.SearchIcon aria-hidden className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
      <div className="min-w-0 break-words">
        <p>
          Found by its variant <b className="font-semibold">{variant.name}</b>
        </p>
        <p className="mt-0.5 text-xs leading-5 text-muted-foreground">
          {!variant.description ? (
            'Its tool gives no words for it.'
          ) : differs || !family.meaning?.words ? (
            <P.SourceText text={variant.description} />
          ) : (
            `Same words as the family, with ${listed(variant.values)}.`
          )}
        </p>
      </div>
    </div>
  )
}

/** An owner's pick of the variant Ask reads when a question names none of the values. */
function UsualDialog({
  name,
  family,
  onClose,
}: {
  name: string
  family: Family
  onClose: () => void
}) {
  const P = useParts()
  const write = P.useWrite()
  const [member, setMember] = React.useState<string | null>(
    family.variants.find((v) => v.name === family.usual?.member)?.name ?? null,
  )
  const saving = P.useReported<void>({
    wasnt: `The usual variant of ${name} wasn't changed.`,
    done: () => {
      P.toast(member ? `Ask uses ${member} for ${name}` : `${name} has no usual variant`)
      onClose()
    },
  })
  const sending = saving.state === 'sending'
  const by = family.by.join(' or ').toLowerCase()
  return (
    <P.Dialog open onOpenChange={(open) => !open && !sending && onClose()}>
      <P.DialogContent className="sm:max-w-lg">
        <form
          noValidate
          className="contents"
          onSubmit={(event) => {
            event.preventDefault()
            saving.act(() =>
              write('setFamilyUsual', { name, member, revision: family.usual?.revision ?? 0 }),
            )
          }}
        >
          <P.DialogHeader>
            <P.DialogTitle>The usual {name}</P.DialogTitle>
            <P.DialogDescription>
              The variant Ask uses when a question names no {by}. Each variant keeps its own name
              for questions that name one.
            </P.DialogDescription>
          </P.DialogHeader>
          <P.Command className="rounded-md border" label="Variants">
            <P.CommandInput placeholder="Find a variant" />
            <P.CommandList className="max-h-56">
              <P.CommandEmpty>No variant has these words in its name.</P.CommandEmpty>
              <P.CommandItem
                value="No usual variant"
                data-checked={member === null || undefined}
                onSelect={() => setMember(null)}
              >
                No usual variant
                {member === null && <span className="sr-only"> (current)</span>}
              </P.CommandItem>
              {family.variants.map((v) => (
                <P.CommandItem
                  key={v.name}
                  value={v.name}
                  data-checked={v.name === member || undefined}
                  onSelect={() => setMember(v.name)}
                >
                  {v.name}
                  {v.name === member && <span className="sr-only"> (current)</span>}
                </P.CommandItem>
              ))}
            </P.CommandList>
          </P.Command>
          {saving.problem && (
            <p role="alert" className="text-sm text-destructive">
              {saving.problem}
            </p>
          )}
          <P.DialogFooter>
            <P.DialogClose render={<P.Button type="button" variant="outline" disabled={sending} />}>
              Cancel
            </P.DialogClose>
            <P.Button type="submit" disabled={sending}>
              Save
            </P.Button>
          </P.DialogFooter>
        </form>
      </P.DialogContent>
    </P.Dialog>
  )
}

/**
 * A family's variants in its quick view, under Variants: what tells them apart, the conversions,
 * the usual variant, which an owner picks, and the way to all of them on its page.
 */
export function VariesBy({
  d,
  family,
  canChange,
}: {
  d: Definition
  family: Family
  canChange: boolean
}) {
  const P = useParts()
  const [picking, setPicking] = React.useState(false)
  // The variant every conversion starts at, never converted itself: none when they start at two.
  const to = new Set((family.conversions ?? []).map((c) => c.to))
  const from = new Set((family.conversions ?? []).map((c) => c.from).filter((v) => !to.has(v)))
  const base = from.size === 1 ? family.variants.find((v) => from.has(v.name)) : undefined
  const usual = family.variants.find((v) => v.name === family.usual?.member)
  const gone = !!family.usual?.member && !usual
  const { lines, more } = P.conversionLines(family)
  const converted = new Set(
    (family.conversions ?? []).flatMap((c) => {
      const valuesOf = (name: string) => family.variants.find((v) => v.name === name)?.values ?? []
      const [from, to] = [valuesOf(c.from), valuesOf(c.to)]
      return to.flatMap((value, i) => (value !== from[i] ? [i] : []))
    }),
  )
  const by = family.by.join(' or ').toLowerCase()
  const page = `/definitions/${encodeURIComponent(d.name)}`
  const link = 'font-medium text-primary underline-offset-4 hover:underline'
  return (
    <section aria-label="Varies by">
      <ValueRows
        by={family.by}
        values={axisValuesOf(family)}
        marked={[
          ...(base
            ? [{ values: base.values.map((v, i) => (converted.has(i) ? v : '')), mark: 'base' }]
            : []),
          ...(usual ? [{ values: usual.values, mark: 'usual' }] : []),
        ]}
      />
      {lines.length > 0 && (
        <div className="mt-3 flex flex-col gap-1">
          {lines.map((line) => (
            <p
              key={`${line.to}${line.from}${line.by}`}
              className="flex items-start gap-2 text-xs leading-5 text-muted-foreground"
            >
              <P.ArrowRightIcon aria-hidden className="mt-0.75 size-3.5 shrink-0" />
              <span className="min-w-0 break-words">
                <b className="font-semibold text-foreground">{line.to}</b> is converted from{' '}
                <b className="font-semibold text-foreground">{line.from}</b> by the column{' '}
                <code className="font-mono">{line.by}</code>.
              </span>
            </p>
          ))}
          {more > 0 && (
            <p className="text-xs leading-5 text-muted-foreground">
              {n(more)} more conversions are on its page.
            </p>
          )}
        </div>
      )}
      {(usual || gone || canChange) && (
        <p className="mt-3 text-xs leading-5 text-muted-foreground">
          {usual ? (
            <>
              Ask uses <b className="font-semibold text-foreground">{valuesSaid(usual.values)}</b>{' '}
              when a question names no {by}.
              {canChange && (
                <>
                  {' '}
                  <P.Button
                    variant="link"
                    className="h-auto p-0 text-xs"
                    onClick={() => setPicking(true)}
                    aria-label={`Change the usual variant of ${d.name}`}
                  >
                    Change
                  </P.Button>
                </>
              )}
            </>
          ) : (
            (gone || canChange) && (
              <>
                {gone &&
                  `The usual variant, ${family.usual!.member}, is no longer in this family.${canChange ? ' ' : ''}`}
                {canChange && (
                  <>
                    <P.Button
                      variant="link"
                      className="h-auto p-0 text-xs"
                      onClick={() => setPicking(true)}
                    >
                      Pick the variant Ask uses
                    </P.Button>{' '}
                    when a question names no {by}.
                  </>
                )}
              </>
            )
          )}
        </p>
      )}
      <p className="mt-1.5 text-xs leading-5">
        <a href={P.href(page)} className={link}>
          See all {n(family.variants.length)} variants
        </a>
      </p>
      {picking && <UsualDialog name={d.name} family={family} onClose={() => setPicking(false)} />}
    </section>
  )
}

/** "dbt:orders.revenue_eur_web and 249 more": the variants' ids in their tool. */
export function RefsSaid({ refs }: { refs: readonly string[] }) {
  if (!refs.length) return null
  return (
    <span>
      <span className="font-mono text-xs break-all">{refs[0]}</span>
      {refs.length > 1 && (
        <span className="text-muted-foreground"> and {n(refs.length - 1)} more</span>
      )}
    </span>
  )
}
