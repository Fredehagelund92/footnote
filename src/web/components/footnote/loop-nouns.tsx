import * as React from 'react'
import { dayMonthYear, dayMonthYearLong } from '@/lib/dates'
import type { LoopItem, LoopRun, LoopTurn } from '@contract/answer'
import { dimensionHue, nounKindOf } from '@domain/ask-nouns'
import type { Domain } from '@/model/people'
import { kindLabel, type Kind, type Status } from '@/model/items'
import { ownersOf } from '@/model/people'
import type { AnswerActions, ReportLine, SomethingWrong } from '@/components/footnote/answer'
import type { LoopPartsOfAsk } from '@/components/footnote/loop-parts'
import { Marks, answerCode } from '@/components/footnote/source-text'
import { sinceDay } from '@/model/receipt'
import { safeHref } from '@/lib/host'

/** What the loop's answer uses of Ask, handed to it by Ask (loop-parts.ts). */
export type LoopParts = LoopPartsOfAsk & {
  AnswerActions: typeof AnswerActions
  ReportLine: typeof ReportLine
  SomethingWrong: typeof SomethingWrong
}
export const PartsContext = React.createContext<LoopParts | null>(null)
/** Ask's parts, as the answer was given them. */
export function useParts(): LoopParts {
  const parts = React.useContext(PartsContext)
  if (!parts) throw new Error('A loop answer is drawn inside its parts.')
  return parts
}

/*
  The nouns of Ask's loop answers, one look each, the same in the words, the rows, the read line
  and the hover cards: a metric is a solid tinted chip with its sigma; a value of a dimension an
  outline in its dimension's own hue, with the icon its source's value type picks (a tag when it
  gives none); a dimension a dashed outline; a domain its own dot; a person their face and name;
  a day words with a dotted underline; a count bold with what it is out of; a context item a
  number where it is cited. Every hue comes from an id, never a name: no dimension, domain or
  person is special. Each has the one name card every chip has (name-card.tsx), on hover, on
  keyboard focus and on a tap; a press opens the name as it does everywhere: a definition in the
  pane, a value at its row on its dimension's. A metric group that is no family has no
  definition, so it is drawn as a group, whose own card names its metrics.
*/

type Noun = LoopTurn['nouns'][number]
export type Nouns = ReadonlyMap<string, Noun>

const key = (id: string) => id.slice(id.indexOf(':') + 1)

/** A domain of the workspace by a noun's id: its own id, or the service's `area_` one. */
function useDomainOf(id: string | null | undefined): Domain | undefined {
  const P = useParts()
  const domains = P.useDomains()
  if (!id) return undefined
  const k = key(id)
  return domains[k] ?? domains[k.replace(/^area_/, '')]
}

/**
 * A dimension's icon, or its value's: the dimension's own split, or the icon its source's value
 * type picks for a value: a day for time, a globe for places, else a tag.
 */
function DimensionGlyph({ dimension, type }: { dimension: boolean; type: string | null }) {
  const P = useParts()
  const cls = 'size-3 shrink-0'
  if (dimension) return <P.SplitIcon aria-hidden className={cls} />
  if (type === 'time') return <P.CalendarIcon aria-hidden className={cls} />
  if (type === 'geo') return <P.GlobeIcon aria-hidden className={cls} />
  return <P.TagIcon aria-hidden className={cls} />
}

/** A day as the answer says it: "4 August 2026"; `short` as a row says it: "4 Aug 2026". */
export function dayText(day: string, short = false) {
  return short ? dayMonthYear(day) : dayMonthYearLong(day)
}

// 24px tall at the least, so each is a target a pointer can hit (WCAG 2.5.8). The arrow, not the
// text cursor: a chip is a name with a card, and only one whose press opens something points.
const chip =
  'inline-flex min-h-6 max-w-full cursor-default items-center gap-1 rounded-sm px-1.5 py-px align-baseline text-sm font-medium whitespace-nowrap outline-none focus-visible:ring-3 focus-visible:ring-ring/50'

/** Whether a press came from a finger: a tap shows the card first (name-card.tsx says the same). */
const tapped = (e: React.MouseEvent) => {
  const type = (e.nativeEvent as Partial<PointerEvent>).pointerType
  return type ? type === 'touch' : window.matchMedia('(hover: none)').matches
}

/**
 * A trigger with its card: hover opens it after a moment, keyboard focus opens it at once, a press
 * keeps it open; Escape or a press outside closes it. A trigger that opens a quick view (`onOpen`)
 * closes its card on a click instead: the quick view shows the item. A tap on a phone shows the
 * card first, whose Open goes on (`phone` is then true for the card's children): the quick view
 * fills the screen there, and a tap must show what it is about to open.
 */
function HoverCard({
  trigger,
  label,
  children,
  onOpen,
  still,
}: {
  trigger: React.ReactElement<Record<string, unknown>>
  label: string
  children: React.ReactNode | ((card: { phone: boolean; close: () => void }) => React.ReactNode)
  onOpen?: () => void
  /** Inside another control: the chip alone, with no card of its own. */
  still?: boolean
}) {
  const P = useParts()
  const [open, setOpen] = React.useState(false)
  // Opened by a tap: the card keeps its Open for a finger, and stays until a tap outside it.
  const [phone, setPhone] = React.useState(false)
  const byTap = React.useRef(false)
  const returning = React.useRef(false)
  const card = React.useRef<HTMLDivElement>(null)
  if (still) return trigger
  return (
    <P.Popover
      open={open}
      onOpenChange={(next, { reason }) => {
        const o = reason === 'trigger-press' ? !open || next : next
        // A finger leaves no pointer resting on the mark: the card a tap opened stays.
        if (!o && reason === 'trigger-hover' && byTap.current) return
        if (!o && card.current?.contains(document.activeElement)) returning.current = true
        if (!o) byTap.current = false
        if (o && !byTap.current) setPhone(false)
        setOpen(o)
      }}
    >
      <P.PopoverTrigger
        openOnHover
        delay={120}
        closeDelay={100}
        nativeButton={false}
        render={trigger}
        onFocus={(e) => {
          if (returning.current) returning.current = false
          else if (e.currentTarget.matches(':focus-visible')) setOpen(true)
        }}
        onClick={
          onOpen &&
          ((e) => {
            // The press is the quick view's alone: kept from the popover, its hover still works.
            e.preventBaseUIHandler()
            if (tapped(e)) {
              byTap.current = !open
              setPhone(true)
              setOpen(!open)
            } else {
              setOpen(false)
              onOpen()
            }
          })
        }
      />
      <P.PopoverContent
        side="top"
        align="start"
        initialFocus={false}
        ref={card}
        aria-label={label}
        className="w-72 gap-1.5 p-3"
      >
        {typeof children === 'function'
          ? children({ phone, close: () => setOpen(false) })
          : children}
      </P.PopoverContent>
    </P.Popover>
  )
}

const kindWords: Record<string, string> = {
  metric: 'metric',
  dimension: 'dimension',
  value: 'value',
  domain: 'domain',
  person: 'person',
}

/** Whether the words after a noun start with what it is: "in the [Sales] domain". */
export function toldAfter(next: LoopRun | undefined, id: string): boolean {
  const kind = nounKindOf(id)
  return (
    !!kind &&
    next?.t === 'text' &&
    new RegExp(`^\\s*${kindWords[kind]}(?![\\p{L}\\p{N}])`, 'iu').test(next.text)
  )
}

/** One noun as its chip, with its card. */
export function NounChip({
  id,
  nouns,
  still,
  told,
}: {
  id: string
  nouns: Nouns
  /** Inside another control, such as a button: drawn, with no card and no press of its own. */
  still?: boolean
  /** The words right after it say what it is ("the Sales domain"): a screen reader hears it once. */
  told?: boolean
}) {
  const P = useParts()
  const noun = nouns.get(id)
  const kind = nounKindOf(id)
  const domain = useDomainOf(kind === 'domain' ? id : null)
  const name = noun?.name ?? (kind === 'domain' ? domain?.name : undefined) ?? key(id)
  // Its name as shown, then what it is, said to a screen reader: "Orders, metric".
  const said = told ? null : ((kind && kindWords[kind]) ?? 'name')
  const button = (
    className: string,
    style?: React.CSSProperties,
    body?: React.ReactNode,
    what: string | null = said,
  ) => (
    <span
      role={still ? undefined : 'button'}
      tabIndex={still ? undefined : 0}
      style={style}
      className={P.cn(chip, className)}
    >
      {body}
      {what && <span className="sr-only">, {what}</span>}
    </span>
  )
  switch (kind) {
    case 'metric': {
      const tone = P.chipTone('metric')
      if (noun?.plainGroup)
        return (
          <HoverCard
            label={name}
            still={still}
            trigger={button(
              tone.className,
              tone.style,
              <>
                <P.FolderIcon aria-hidden className="size-3 shrink-0" />
                <span className="min-w-0 truncate">{name}</span>
              </>,
              told ? null : 'metric group',
            )}
          >
            <GroupCard name={name} />
          </HoverCard>
        )
      const chipped = button(
        P.cn(tone.className, 'cursor-pointer'),
        tone.style,
        <>
          <P.SigmaIcon aria-hidden className="size-3 shrink-0" />
          <span className="min-w-0 truncate">{name}</span>
        </>,
      )
      return still ? (
        chipped
      ) : (
        <P.NameCard of={{ kind: 'metric', name }} label={name} trigger={chipped} />
      )
    }
    case 'value':
    case 'dimension': {
      const dimension = kind === 'value' ? noun?.of : { id, name }
      // The outline in the dimension's own hue, the chip dot's: 3:1 or more in both themes.
      const style = {
        '--chip-h': dimensionHue(dimension?.id ?? id),
        borderColor: 'oklch(0.62 0.14 var(--chip-h))',
      } as React.CSSProperties
      // A value opens at its row on its dimension's definition: it has no page of its own yet.
      const chipped = button(
        P.cn(
          'border bg-transparent text-chip-foreground',
          kind === 'dimension' && 'border-dashed',
          (kind === 'dimension' || dimension?.name) && 'cursor-pointer',
        ),
        style,
        <>
          <DimensionGlyph dimension={kind === 'dimension'} type={noun?.type ?? null} />
          <span className="min-w-0 truncate">{name}</span>
        </>,
      )
      return still ? (
        chipped
      ) : (
        <P.NameCard
          of={
            kind === 'value'
              ? { kind: 'value', name, of: dimension?.name }
              : { kind: 'dimension', name }
          }
          label={name}
          trigger={chipped}
        />
      )
    }
    case 'domain': {
      const hue = P.domainHue(key(id).replace(/^area_/, ''))
      const chipped = button(
        'bg-muted text-foreground',
        undefined,
        <>
          {/* Its hue's dot, or a neutral ring for a domain with none (the sandbox), as DomainDot. */}
          <span
            aria-hidden
            style={hue === null ? undefined : ({ '--chip-h': hue } as React.CSSProperties)}
            className={P.cn(
              'size-2 shrink-0 self-center rounded-full',
              hue === null ? 'border border-muted-foreground' : 'bg-chip-dot',
            )}
          />
          <span className="min-w-0 truncate">{name}</span>
        </>,
      )
      return still ? (
        chipped
      ) : (
        <P.NameCard
          of={{ kind: 'domain', id: domain?.id ?? key(id).replace(/^area_/, '') }}
          label={name}
          trigger={chipped}
        />
      )
    }
    case 'person':
      return <PersonChip name={name} still={still} />
    default:
      return <>{name}</>
  }
}

export function PersonChip({ name, still }: { name: string; still?: boolean }) {
  const P = useParts()
  const chipped = (
    <span
      role={still ? undefined : 'button'}
      tabIndex={still ? undefined : 0}
      className={P.cn(chip, 'pr-0 pl-0.5 font-normal')}
    >
      <span aria-hidden className="inline-flex">
        <P.PersonAvatar name={name} size={16} />
      </span>
      {/* The name alone sets the chip's baseline, so it sits on the line with the words around
          it, not the initials in the face. */}
      <span className="min-w-0 self-baseline truncate">{name}</span>
      <span className="sr-only">, person</span>
    </span>
  )
  return still ? (
    chipped
  ) : (
    <P.NameCard of={{ kind: 'person', name }} label={name} trigger={chipped} />
  )
}

/**
 * A metric group's card, for one that is no family: what it is and the metrics its tool puts in
 * it, by name. It has no definition of its own, so nothing opens one.
 */
function GroupCard({ name }: { name: string }) {
  const P = useParts()
  const metrics = P.useDefinitions().filter((d) => d.type === 'metric' && d.group === name)
  const tool = metrics.find((d) => d.tool)?.tool
  // Six by name at most, then how many more: "A, B and 3 more".
  const named = metrics.slice(0, 6).map((d) => d.name)
  if (metrics.length > named.length)
    named.push(`${(metrics.length - named.length).toLocaleString('en-GB')} more`)
  return (
    <>
      <p className="text-xs text-muted-foreground">Metric group{tool ? ` · in ${tool}` : ''}</p>
      <p className="text-sm font-medium">{name}</p>
      <p className="text-sm text-muted-foreground">
        A group {tool ?? 'its tool'} puts metrics under, with no definition of its own.
      </p>
      {named.length > 0 && (
        <p className="text-sm text-muted-foreground">
          Its metrics:{' '}
          {named.length < 2 ? named[0] : `${named.slice(0, -1).join(', ')} and ${named.at(-1)}`}.
        </p>
      )}
    </>
  )
}

/** A context item's kind as the reads name it ("rule", "warning") or as the app does. */
const kindOf = (kind: string): Kind =>
  kind === 'warning'
    ? 'issue'
    : kind === 'event' || kind === 'guide' || kind === 'issue'
      ? kind
      : 'note'

/** Why an item is due is its check date passing: a read gives no reason, or says so. */
const datePassed = (why: string | null | undefined) => !why || /check date/i.test(why)

/** Whether an item needs a recheck: due, or a read said it may be out of date; archived never does. */
export const needsRecheck = (item: Pick<LoopItem, 'status' | 'outOfDate'>) =>
  item.status !== 'archived' && (item.status === 'due' || !!item.outOfDate)

/**
 * What the library says of an item an answer cites, which the answer's own row does not hold: who
 * last checked it, and the day its check date passed when that is why it needs a recheck.
 */
export function useNoteChecks() {
  const facts = useParts().useFacts()
  return (item: Pick<LoopItem, 'id' | 'status' | 'outOfDate'>) => {
    const fact = facts.find((f) => f.id === item.id)
    return {
      by: fact?.checkedBy || null,
      since:
        needsRecheck(item) && datePassed(item.outOfDate) && fact?.reviewDate
          ? fact.reviewDate
          : null,
    }
  }
}

/**
 * A row's status as the Context list says it, with its day: "Live · checked 12 Sep 2026". An item
 * that needs a recheck says since when, when it is known: "Needs a recheck since 2 Oct 2026"; a
 * reason that is no date ("its definition changed") is said as the read gave it.
 */
export function statusWords(
  item: Pick<LoopItem, 'status' | 'checked' | 'outOfDate'>,
  since?: string | null,
) {
  const due = item.status === 'due' || !!item.outOfDate
  const day = due
    ? since
      ? `since ${sinceDay(since)}`
      : datePassed(item.outOfDate)
        ? null
        : item.outOfDate
    : item.checked
      ? `checked ${dayText(item.checked, true)}`
      : null
  return {
    due,
    words: (item.status === 'archived' ? 'Archived' : due ? 'Needs a recheck' : 'Live') as Status,
    day,
    /** A day that follows the words as part of them ("Needs a recheck since 2 Oct 2026"). */
    joined: due && !!since,
  }
}

/**
 * Why an item needs a look before its words are trusted, or null when it is fine: archived, or
 * needing a recheck (due, or a read said it may be out of date). One name for it, the page's.
 */
export function useNeedsLook() {
  return (item: Pick<LoopItem, 'status' | 'outOfDate'>) =>
    item.status === 'archived' ? 'Archived' : needsRecheck(item) ? 'Needs a recheck' : null
}

/** A status with its dot, as the Context list draws it: live green, needs a recheck amber. */
function StatusMark({ status }: { status: Status }) {
  const dot = status === 'Live' ? 'bg-good' : status === 'Needs a recheck' ? 'bg-caution' : 'bg-off'
  return (
    <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
      <span aria-hidden className={`size-2 shrink-0 rounded-full ${dot}`} />
      {status}
    </span>
  )
}

/**
 * The source a reader points at under the answer, by its number: its marks in the words light up
 * with it, so a source chip and the sentences it backs are seen together.
 */
export const LitSource = React.createContext<{
  lit: number | null
  light: (n: number | null) => void
}>({ lit: null, light: () => {} })

// The element is 24 px (WCAG 2.5.8) around the 17 px mark, and its hit area 41.
const boxBase =
  'group relative inline-flex size-6 -translate-y-1.5 cursor-default items-center justify-center align-middle outline-none after:absolute after:-inset-[8.5px]'
const markBase =
  'inline-flex h-[17px] min-w-[17px] items-center justify-center rounded-[5px] bg-muted px-1 text-[11px] font-bold text-foreground tabular-nums transition-colors group-hover:bg-accent group-focus-visible:ring-3 group-focus-visible:ring-ring/50'
const dueMark =
  'bg-caution/10 text-caution ring-1 ring-caution ring-inset group-hover:bg-caution/10'

/**
 * A citation: its number where it is cited, the size of a footnote's, raised from the line; a note
 * that needs a recheck has an amber edge, so it is seen in the words. Its card says who owns the
 * item and when it was checked; a press opens the item, and a tap shows the card first. `row`:
 * the same mark at 20 px, beside its source's title.
 */
export function CiteMark({ n, item, row }: { n: number; item?: LoopItem; row?: boolean }) {
  const P = useParts()
  const { lit } = React.useContext(LitSource)
  const due = !!item && needsRecheck(item)
  const box = P.cn(boxBase, row && 'ml-1 size-auto translate-y-0')
  const mark = P.cn(
    markBase,
    row && 'h-5 min-w-5 px-1.5 text-xs font-medium',
    due && dueMark,
    lit === n && 'bg-foreground text-background group-hover:bg-foreground',
  )
  if (!item)
    return (
      <span className={box} aria-label={`Source ${n}`}>
        <span className={mark}>{n}</span>
      </span>
    )
  return (
    <HoverCard
      label={item.title}
      trigger={
        <span
          role="button"
          tabIndex={0}
          aria-label={`Source ${n}: ${item.title}${due ? ', needs a recheck' : ''}`}
          // A click opens the item; a tap shows its card first.
          className={P.cn(box, 'cursor-pointer')}
        >
          <span className={mark}>{n}</span>
        </span>
      }
      onOpen={() => P.openDock('context', item.id)}
    >
      {({ phone, close }) => <ItemCard item={item} phone={phone} close={close} />}
    </HoverCard>
  )
}

/**
 * An item's card: its kind, domain and status, what it says, then who owns it, when it was last
 * checked and by whom, and when it is next due, amber once it is past.
 */
function ItemCard({ item, phone, close }: { item: LoopItem; phone: boolean; close: () => void }) {
  const P = useParts()
  // Its card is showing: the quick view it opens is read ahead.
  P.useReadCitedAhead([item.id], true)
  const fact = P.useFacts().find((f) => f.id === item.id)
  const domains = P.useDomains()
  const domain = useDomainOf(item.domain)
  const Icon = P.kindIcons[kindOf(item.kind)]
  const { by, since } = useNoteChecks()(item)
  const status = statusWords(item, since)
  const owners = fact ? ownersOf(fact, domains) : (domain?.owners ?? [])
  const checker = by ?? (fact?.checkedBy || null)
  const next = fact?.reviewDate
  return (
    <>
      <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
        <Icon aria-hidden className="size-3.5" />
        {kindLabel[kindOf(item.kind)]}
        {domain && ` in ${domain.name}`}
        {status.words !== 'Live' && (
          <span className={status.due ? 'font-medium text-caution' : undefined}>
            {`\u00a0· ${status.words}`}
          </span>
        )}
      </p>
      <p className="text-sm leading-snug font-medium">{item.title}</p>
      {fact?.summary && (
        <p className="line-clamp-3 text-sm text-muted-foreground">{fact.summary}</p>
      )}
      <dl className="flex flex-col gap-0.5 text-xs">
        {owners.length > 0 && (
          <div className="flex gap-3">
            <dt className="w-20 shrink-0 text-muted-foreground">Owners</dt>
            <dd>
              {owners.map((name, i) => (
                <React.Fragment key={name}>
                  {i > 0 && (i === owners.length - 1 ? ' and ' : ', ')}
                  <P.NameCard
                    of={{ kind: 'person', name }}
                    label={name}
                    trigger={
                      <b className="cursor-pointer rounded-sm underline decoration-muted-foreground/50 decoration-dotted underline-offset-4 outline-none hover:decoration-foreground focus-visible:ring-3 focus-visible:ring-ring/50">
                        {name}
                      </b>
                    }
                  />
                </React.Fragment>
              ))}
            </dd>
          </div>
        )}
        <div className="flex gap-3">
          <dt className="w-20 shrink-0 text-muted-foreground">Checked</dt>
          <dd>
            {item.checked
              ? `${dayText(item.checked, true)}${checker ? `, by ${checker}` : ''}`
              : 'Not checked yet'}
          </dd>
        </div>
        {(since || next) && (
          <div className="flex gap-3">
            <dt className="w-20 shrink-0 text-muted-foreground">Next check</dt>
            <dd className={since ? 'font-semibold text-caution' : undefined}>
              {since ? `was due ${sinceDay(since)}` : dayText(next!, true)}
            </dd>
          </div>
        )}
      </dl>
      <button
        type="button"
        onClick={() => {
          close()
          P.openDock('context', item.id)
        }}
        className={
          phone
            ? 'flex h-11 w-full items-center justify-center rounded-md border text-sm font-medium outline-none focus-visible:ring-3 focus-visible:ring-ring/50'
            : 'w-fit rounded-sm text-sm font-medium text-primary underline-offset-4 outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/50'
        }
      >
        Open it
      </button>
    </>
  )
}

/** The characters a run takes as the answer draws it: what the reveal counts (`Runs` `upTo`). */
export function runLength(run: LoopRun, nouns: Nouns): number {
  switch (run.t) {
    case 'text':
      return run.text.length
    case 'noun':
      return (nouns.get(run.id)?.name ?? key(run.id)).length
    case 'cite':
      return 1
    case 'count':
      return run.value.length + (run.of ? run.of.length + 1 : 0)
    case 'date':
      return dayText(run.day).length
  }
}

/** How a word, a chip or a mark comes in as the words are revealed: a fade (none with reduced motion). */
const wordIn = 'animate-in fade-in-0 duration-(--ask-word-fade)'

/**
 * Runs of words as the answer draws them. A noun gets its chip the first time the answer names it
 * (`seen`), plain words after; punctuation right after a chip stays with it on the line. With
 * `upTo`, only that many characters show (`runLength`): plain words a whole word at a time, a chip,
 * mark, count or day whole once the reveal is past it, each fading in as it comes.
 */
export function Runs({
  runs,
  nouns,
  items,
  seen,
  upTo,
}: {
  runs: readonly LoopRun[]
  nouns: Nouns
  items: ReadonlyMap<number, LoopItem>
  seen?: Set<string>
  upTo?: number
}) {
  // Where each run ends, in the characters the reveal counts.
  const ends: number[] = []
  for (const r of runs) ends.push((ends.at(-1) ?? 0) + runLength(r, nouns))
  return (
    <>
      {runs.map((r, i) => {
        const from = i ? ends[i - 1]! : 0
        // Plain words go a word at a time, the same spans from the first word to the last, so a
        // word that is in never fades in again; their mark and their link come with the first.
        if (upTo !== undefined && r.t === 'text')
          return upTo - from < (/^\s*\S+/.exec(r.text)?.[0].length ?? 0) ? null : (
            <Styled key={i} run={r}>
              <Typed text={r.text} upTo={upTo - from} />
            </Styled>
          )
        if (upTo !== undefined && ends[i]! > upTo) return null
        const drawn = run(r, i)
        return upTo === undefined ? (
          drawn
        ) : (
          <span key={i} className={wordIn}>
            {drawn}
          </span>
        )
      })}
    </>
  )

  function run(r: LoopRun, i: number) {
    switch (r.t) {
      case 'text':
        return (
          <Styled key={i} run={r}>
            {r.text}
          </Styled>
        )
      case 'noun': {
        if (seen?.has(r.id))
          return <React.Fragment key={i}>{nouns.get(r.id)?.name ?? key(r.id)}</React.Fragment>
        seen?.add(r.id)
        return <NounChip key={i} id={r.id} nouns={nouns} told={toldAfter(runs[i + 1], r.id)} />
      }
      case 'cite':
        return <CiteMark key={i} n={r.n} item={items.get(r.n)} />
      case 'count':
        return (
          <React.Fragment key={i}>
            <span className="font-semibold tabular-nums">{r.value}</span>
            {r.of && ` ${r.of}`}
          </React.Fragment>
        )
      case 'date':
        return (
          <time
            key={i}
            dateTime={r.day}
            className="tabular-nums underline decoration-dotted underline-offset-4"
          >
            {dayText(r.day)}
          </time>
        )
    }
  }
}

/**
 * Plain words as the model set them in Markdown: bold, italic, struck through or as code, and on
 * their link, which opens in a new tab as the help's own links do. A link only ever goes to a web
 * or mail address or a help page that exists; any other is plain words.
 */
function Styled({
  run,
  children,
}: {
  run: Extract<LoopRun, { t: 'text' }>
  children: React.ReactNode
}) {
  const P = useParts()
  let node = (
    <Marks marks={run.marks ?? []} code={answerCode}>
      {children}
    </Marks>
  )
  const link = run.link
  const href = !link
    ? null
    : 'url' in link
      ? safeHref(link.url)
      : P.docTitle(link.slug)
        ? P.docHref(link.slug, link.id)
        : null
  if (href)
    node = (
      <a
        href={href}
        target="_blank"
        rel="noreferrer"
        className="rounded-xs text-primary underline underline-offset-4 outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
      >
        {node}
        <span className="sr-only"> (opens in a new tab)</span>
      </a>
    )
  return <>{node}</>
}

/**
 * Plain words cut at a reveal: the whole words within `upTo` characters, each fading in, with the
 * spaces before them, and those after the last word, so a chip or a day after them keeps its space.
 */
function Typed({ text, upTo }: { text: string; upTo: number }) {
  const words = [...text.matchAll(/\s*\S+(?:\s+$)?|^\s+$/g)].filter(
    (m) => m.index + m[0].length <= upTo,
  )
  return (
    <>
      {words.map((m) => (
        <span key={m.index} className={wordIn}>
          {m[0]}
        </span>
      ))}
    </>
  )
}

/**
 * One item as a row: its kind's icon, its title (its number first when the answer cites it), and
 * a line with what it applies to, its domain, its status and its day, so two items with the same
 * title are told apart. A press opens it.
 */
export function ItemRow({
  item,
  nouns,
  twin,
}: {
  item: LoopItem
  nouns: Nouns
  /** Another row has the same title. */
  twin?: boolean
}) {
  const P = useParts()
  const ahead = P.useReadAhead()
  const Icon = P.kindIcons[kindOf(item.kind)]
  const status = statusWords(item, useNoteChecks()(item).since)
  const values = item.about.filter((id) => id.startsWith('value:'))
  return (
    <li className="flex flex-col gap-1">
      <span className="flex items-start gap-2 text-sm">
        {item.n ? (
          <CiteMark n={item.n} item={item} row />
        ) : (
          <Icon aria-hidden className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
        )}
        <button
          type="button"
          {...ahead(item.id)}
          onClick={() => P.openDock('context', item.id)}
          className="rounded-sm text-left font-medium underline-offset-4 outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/50"
        >
          {item.n && <Icon aria-hidden className="mr-1 inline size-3.5 text-muted-foreground" />}
          {item.title}
        </button>
      </span>
      <span className="ml-6 flex flex-wrap items-center gap-x-1.5 gap-y-1 text-xs text-muted-foreground">
        {values.map((id) => (
          <NounChip key={id} id={id} nouns={nouns} />
        ))}
        {item.domain && <NounChip id={item.domain} nouns={nouns} />}
        {/* One run of words, a no-break space before each dot: a wrapped line never starts with one. */}
        <span className="min-w-0">
          <StatusMark status={status.words} />
          {status.day && `\u00a0${status.joined ? '' : '· '}${status.day}`}
          {twin && '\u00a0· another item with the same title'}
        </span>
      </span>
    </li>
  )
}

/**
 * A cited item in one line across its column: its number, its kind's icon and its title, cut to
 * the line when long (the number's card and the name say it whole), then at the line's end why it
 * needs a look, in words that stand out from the line's muted ones, and what can be done about it,
 * or with `day` the day it was last checked. Its domain, status and the rest are on the card. A
 * press on the title opens it, and pointing at the line lights its marks in the words. Where the
 * column is narrow (under 28rem, a phone) the end goes under the title, so the title keeps its
 * words, and a checked day is left to the card.
 */
export function CompactItemRow({
  item,
  action,
  note,
  day,
}: {
  item: LoopItem
  action?: React.ReactNode
  /** A line of its own under the row, such as who can check it. */
  note?: React.ReactNode
  day?: boolean
}) {
  const P = useParts()
  const ahead = P.useReadAhead()
  const { light } = React.useContext(LitSource)
  const Icon = P.kindIcons[kindOf(item.kind)]
  const domain = useDomainOf(item.domain)
  const status = statusWords(item, useNoteChecks()(item).since)
  const named = useNeedsLook()(item)
  // The one name for an item that needs a recheck, with its day or reason: "Needs a recheck since 2 Oct 2026".
  const why =
    named === 'Needs a recheck' && status.day
      ? `${named}${status.joined ? ' ' : ': '}${status.day}`
      : named
  const muted = why === 'Archived'
  const on = () => light(item.n ?? null)
  const off = () => light(null)
  const end = why ? (
    <>
      <span
        className={`inline-flex items-center gap-1.5 text-xs font-medium whitespace-nowrap ${muted ? 'text-muted-foreground' : 'text-caution'}`}
      >
        <span aria-hidden className={`size-2 rounded-full ${muted ? 'bg-off' : 'bg-caution'}`} />
        {why}
      </span>
      {action}
    </>
  ) : (
    action
  )
  return (
    <li
      className="flex min-w-0 items-start gap-2 text-sm"
      onPointerEnter={on}
      onPointerLeave={off}
      onFocus={on}
      onBlur={off}
    >
      {/* The number and the icon keep to the title's line when the end goes under it. */}
      <span className="flex h-7 shrink-0 items-center gap-2">
        {item.n && <CiteMark n={item.n} item={item} row />}
        <Icon aria-hidden className="size-3.5 shrink-0 text-muted-foreground" />
      </span>
      <span className="flex min-w-0 flex-1 flex-wrap items-center gap-x-2">
        <button
          type="button"
          {...ahead(item.id)}
          onClick={() => P.openDock('context', item.id)}
          className="h-7 min-w-0 flex-1 truncate rounded-sm text-left underline-offset-4 outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/50"
        >
          {item.title}
        </button>
        {end ? (
          <span className="flex shrink-0 items-center gap-1.5 @max-md:basis-full">{end}</span>
        ) : (
          day &&
          item.checked && (
            <span className="shrink-0 text-xs whitespace-nowrap text-muted-foreground @max-md/sources:sr-only">
              <span className="sr-only">, </span>
              {domain && `${domain.name}, `}checked {dayText(item.checked, true)}
            </span>
          )
        )}
        {note && <span className="basis-full text-xs text-muted-foreground">{note}</span>}
      </span>
    </li>
  )
}
