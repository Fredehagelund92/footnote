import * as React from 'react'
import {
  CalendarIcon,
  CircleMinusIcon,
  FileTextIcon,
  InfoIcon,
  LinkIcon,
  MapPinIcon,
  PlusIcon,
  ShieldAlertIcon,
  TriangleAlertIcon,
  Undo2Icon,
  type LucideIcon,
} from '@/components/icons'
import { cn, midSentence } from '@/lib/utils'
import { TOUCH_LINK } from '@/lib/touch'
import { safeHref } from '@/lib/host'
import { inPlace } from '@/lib/line-diff'
import { useClashAnswers } from '@/lib/clash-answers'
import { useFacts } from '@/lib/workspace'
import { Fold, ItemFold } from '@/components/footnote/inbox-pane'
import { NewValues } from '@/pages/review'
import { ContextText } from '@/components/footnote/context-text'
import { MentionText } from '@/components/footnote/mention-chip'
import { Marked } from '@/components/footnote/source-review'
import { kindIcons } from '@/components/footnote/kind-icons'
import { Mark } from '@/components/footnote/mark'
import { StateLine } from '@/components/footnote/state-line'
import { WhereChip } from '@/components/footnote/tag-chip'
import { DriverLines } from '@/components/footnote/driver-lines'
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group'
import { Label } from '@/components/ui/label'
import { kindOfLabel } from '@/model/items'
import { dateLabel } from '@/model/validity'
import { agentItems, agentItemsWords, type AgentItem } from '@/model/inbox-pane'
import { fieldRows, type FieldRow } from '@/model/review-fields'
import {
  careLine,
  claimsToCheck,
  clashWords,
  countWord,
  isDriverReview,
  marks,
  moreItemsWords,
  type FieldSide,
  type Relation,
  type Review,
} from '@/model/review'

// A suggestion in the Inbox pane and the dock, led by what it says (decided 3 December 2026): the
// sender's reason in their words, under their name, then the item as agents will read it, its
// change marked in place and what stays the same in one line. Then what needs a look, named: the
// details to compare beside what the source says, or the published item it is about, with the
// question of how they relate. What agents will say, item by item, and every field and the text
// are folded under it. A read's suggestion quotes its document as its source. A suggestion to
// archive its sender took back leads with their words, and its decision is to close it. Its own
// module, so the Inbox's first load holds none of it.

/** The pane's body for a suggestion. `asked` is what agents asked about, for a draft's card. */
export default function SuggestionLead({ r, asked }: { r: Review; asked?: React.ReactNode }) {
  if (r.retire?.withdrawn) return <Withdrawn r={r} />
  const items = agentItems(r)
  return (
    <div className="flex flex-col gap-5">
      {asked && (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2 border bg-band px-4 py-3.5">
          {asked}
        </div>
      )}
      {r.note && !r.drafted && <Why r={r} />}
      <ItemAsRead r={r} />
      {r.clash && <Overlap r={r} />}
      {r.claims && claimsToCheck(r) > 0 && <Details r={r} />}
      {r.newValues && <NewValues values={r.newValues} />}
      <div className="border-b">
        {items && (
          <Fold title="What agents will say" summary={agentItemsWords(items)}>
            <AgentItems items={items} />
          </Fold>
        )}
        {r.clash && <MoreItems r={r} />}
        <Fold title="All fields and the text" summary={allSummary(r)}>
          {r.retire?.reason && <p className="text-muted-foreground">{r.retire.reason}</p>}
          <React.Suspense fallback={<div className="h-40" />}>
            <PaneComparison r={r} />
          </React.Suspense>
        </Fold>
        {r.note && r.drafted && (
          <Fold title="About the draft">
            <blockquote className="border-l-2 pl-3 text-muted-foreground italic">
              “{r.note}”
            </blockquote>
          </Fold>
        )}
      </div>
    </div>
  )
}

const PaneComparison = React.lazy(() => import('@/components/footnote/pane-comparison'))

/** What the closed fold of every field says: the change by kind, or that a new item sets them all. */
const allSummary = (r: Review) =>
  r.mode === 'new'
    ? 'Every field it sets, and its text'
    : r.counts.map((c) => `${c.n} ${countWord(c.kind, c.n)}`).join(', ')

const firstName = (name: string) => name.split(' ')[0] ?? name

/** The sender's reason, in their words, under their name in the head: never folded. */
function Why({ r }: { r: Review }) {
  return (
    <figure className="flex flex-col gap-1 border-l-2 pl-3">
      <figcaption className="text-xs font-semibold text-muted-foreground">
        Why, in {firstName(r.from)}'s words
      </figcaption>
      <blockquote className="text-base leading-relaxed text-pretty">{r.note}</blockquote>
    </figure>
  )
}

/* ---------- the item, as agents will read it ---------- */

/** What the item's frame says it is, over its text. No agent gets a driver yet (FR-150). */
function itemHeading(r: Review) {
  const driver = isDriverReview(r)
  if (r.mode === 'retire')
    return driver ? 'The driver to archive' : 'The item agents would stop getting'
  if (r.drafted) return 'A draft, nobody has checked it'
  const reader = driver ? 'As people will read it in Context' : 'As agents will read it'
  if (r.mode === 'edit') return `${reader}, with the changes marked`
  return reader
}

/** The fields the item's frame shows as lines: what it applies to, when, what not to conclude, the source. */
const shownKeys = ['scope', 'validity', 'dontConclude', 'sources'] as const

const lineIcon: Record<FieldRow['key'], LucideIcon> = {
  title: FileTextIcon,
  kind: FileTextIcon,
  domain: FileTextIcon,
  owner: FileTextIcon,
  scope: MapPinIcon,
  validity: CalendarIcon,
  reviewDate: CalendarIcon,
  sources: LinkIcon,
  dontConclude: ShieldAlertIcon,
}

/** "Unchanged: applies to Orders, Norway - when - don't conclude": what a change leaves alone. */
function unchangedWords(rows: readonly FieldRow[]) {
  const words = rows.map((row) =>
    row.type === 'names' && row.after?.length
      ? `applies to ${row.after.join(', ')}`
      : row.label.charAt(0).toLowerCase() + row.label.slice(1),
  )
  return `Unchanged: ${words.join(' - ')}`
}

/**
 * The item as agents will read it: its kind, its text, then what it applies to, when, what not to
 * conclude and its source, each a line with its icon. A change marks what it changes in place,
 * struck through and underlined as the review marks it, and says in one line what it leaves alone.
 */
function ItemAsRead({ r }: { r: Review }) {
  const { before, after } = r.fields
  const side = (after ?? before)!
  const rows = fieldRows(before, after)
  const edit = r.mode === 'edit'
  const shown = rows.filter((row) =>
    edit
      ? row.changed
      : (shownKeys as readonly string[]).includes(row.key) && hasValue(row, side, r.mode),
  )
  const kept = edit
    ? rows.filter((row) => !row.changed && (shownKeys as readonly string[]).includes(row.key))
    : []
  const Kind = kindIcons[kindOfLabel(side.kind) ?? 'note']
  const text = edit ? null : r.mode === 'retire' ? r.source.before : r.source.after
  const words = edit && r.source.before !== r.source.after
  return (
    <section
      aria-label={itemHeading(r)}
      className={cn(
        'flex flex-col border',
        r.drafted && 'border-dashed border-muted-foreground/60',
      )}
    >
      <header className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 border-b bg-band px-4 py-2 text-xs font-semibold text-muted-foreground">
        <span className="flex items-center gap-1.5">
          <Kind aria-hidden className="size-3.5" />
          {side.kind}
        </span>
        <span>{itemHeading(r)}</span>
      </header>
      <div className="flex flex-col gap-4 px-4 py-4">
        <div
          className={cn(
            'flex flex-col gap-2 text-base leading-relaxed text-pretty',
            r.mode === 'retire' && 'text-muted-foreground',
          )}
        >
          {text !== null ? (
            <ContextText text={text} />
          ) : words ? (
            <p className="whitespace-pre-line">
              <InPlaceWords before={r.source.before} after={r.source.after} />
            </p>
          ) : (
            <>
              <ContextText text={r.source.after} />
              <p className="text-sm text-muted-foreground">The words stay the same.</p>
            </>
          )}
        </div>
        {/* A driver says what it moves, which way and how its owner knows (FR-150). */}
        {side.moves && <DriverLines moves={side.moves} />}
        {shown.length > 0 && (
          <ul className="flex flex-col gap-2.5 text-sm">
            {shown.map((row) => (
              <FieldLine key={row.key} row={row} edit={edit} />
            ))}
          </ul>
        )}
        {kept.length > 0 && <p className="text-xs text-muted-foreground">{unchangedWords(kept)}</p>}
        {!edit && <ItemMeta side={side} mode={r.mode} />}
      </div>
    </section>
  )
}

/** Whether a new item's or an archive's line has anything to say. */
function hasValue(row: FieldRow, side: FieldSide, mode: Review['mode']) {
  if (row.key === 'dontConclude') return !!side.dontConclude.trim()
  if (row.key === 'sources') return side.sources.length > 0
  if (row.key === 'scope') return side.scope.length > 0
  return mode !== 'retire' || row.key === 'validity'
}

/** Who owns it and when it is checked next, quietly, under the lines. */
function ItemMeta({ side, mode }: { side: FieldSide; mode: Review['mode'] }) {
  const parts = [
    mode === 'retire' ? `Published, owned by ${side.owner}` : `Owner ${side.owner}`,
    ...(side.reviewDate && mode !== 'retire' ? [`Check date ${dateLabel(side.reviewDate)}`] : []),
  ]
  return <p className="text-xs text-muted-foreground">{parts.join(' - ')}</p>
}

/** A text with its change in place: what went struck through just before what came. */
function InPlaceWords({ before, after }: { before: string; after: string }) {
  const runs = inPlace(before, after)
  return runs.map((run, i) =>
    run.t === 'same' || !run.text.trim() ? (
      <MentionText key={i} text={run.text} />
    ) : (
      // What came straight after what went keeps a hair of room, so 312 and 340 read as two.
      <span key={i} className={cn(run.t === 'add' && runs[i - 1]?.t === 'del' && 'ml-1')}>
        <Marked side={run.t === 'del' ? 'before' : 'after'}>
          <MentionText text={run.text} />
        </Marked>
      </span>
    ),
  )
}

/** One line of the item: its label in muted words, then its value, its change marked in place. */
function FieldLine({ row, edit }: { row: FieldRow; edit: boolean }) {
  const Icon = lineIcon[row.key]
  return (
    <li className="flex items-start gap-2.5 leading-6">
      <Icon aria-hidden className="mt-1 size-4 shrink-0 text-muted-foreground" />
      {/* The value runs on from its label, as a sentence does, and wraps under it. */}
      <div className="min-w-0 flex-1 break-words">
        <span className="mr-1.5 text-muted-foreground">{row.label}</span>
        <FieldValue row={row} edit={edit} />
      </div>
    </li>
  )
}

function FieldValue({ row, edit }: { row: FieldRow; edit: boolean }) {
  const changed = edit && row.changed
  switch (row.type) {
    case 'words':
    case 'value': {
      if (!changed) return <span>{row.after ?? row.before}</span>
      if (row.type === 'words')
        return (
          <span>
            <InPlaceWords before={row.before ?? ''} after={row.after ?? ''} />
          </span>
        )
      return (
        <span>
          <Marked side="before">{row.before}</Marked> <Marked side="after">{row.after}</Marked>
        </span>
      )
    }
    case 'names': {
      const names = [...(row.after ?? row.before ?? []), ...(changed ? row.removed : [])]
      return (
        <span className="inline-flex flex-wrap items-center gap-1 align-middle">
          {names.map((name) =>
            changed && row.added.includes(name) ? (
              <Marked key={name} side="after">
                {name}
              </Marked>
            ) : changed && row.removed.includes(name) ? (
              <Marked key={name} side="before">
                {name}
              </Marked>
            ) : (
              <WhereChip key={name} w={name} named />
            ),
          )}
        </span>
      )
    }
    case 'sources': {
      const now = row.after ?? row.before ?? []
      const was = changed ? (row.before ?? []) : []
      return (
        <>
          {was
            .filter((s) => !now.some((n) => n.url === s.url))
            .map((s, i) => (
              <span key={`was-${i}`} className="mr-1.5 break-all">
                <Marked side="before">{s.url ? addressOf(s.url) : s.quote}</Marked>
              </span>
            ))}
          {now.map((s, i) => {
            const fresh = changed && !was.some((w) => w.url === s.url)
            return <SourceLine key={i} source={s} fresh={fresh} />
          })}
        </>
      )
    }
  }
}

/** An address as people read it, without its scheme. */
const addressOf = (url: string) => url.replace(/^https?:\/\//, '')

/** A source: its address, a link where it may be followed, and the sentence copied from it. */
function SourceLine({ source, fresh }: { source: FieldSide['sources'][number]; fresh: boolean }) {
  const href = safeHref(source.url)
  const address = source.url && addressOf(source.url)
  const link = address && (
    <a
      href={href ?? undefined}
      target="_blank"
      rel="noreferrer"
      // On the added mark's tint the link keeps the text's ink, its underline the mark's.
      className={cn(
        'break-all underline-offset-4 hover:underline',
        fresh ? 'text-foreground' : 'text-primary',
        TOUCH_LINK,
      )}
    >
      {address}
      <span className="sr-only"> (opens in a new tab)</span>
    </a>
  )
  return (
    <>
      {link && (
        <span className="break-all">
          {fresh ? <Marked side="after">{link}</Marked> : href ? link : address}
        </span>
      )}
      {source.quote && (
        // A source with no link is its line, who or what says so: it reads on from the label.
        <q className={cn('text-muted-foreground italic', link && 'mt-1 block')}>
          {source.url ? source.quote : <MentionText text={source.quote} />}
        </q>
      )}
    </>
  )
}

/* ---------- where it came from, and what to compare ---------- */

const verdictWord = { same: 'Same', check: 'Check', different: 'Different' } as const

/**
 * The details an agent or a draft wrote that the source's sentence does not plainly say, each
 * beside what the source says, and the source itself: nothing here is marked as checked.
 */
function Details({ r }: { r: Review }) {
  const c = r.claims!
  const source = (r.fields.after ?? r.fields.before)?.sources[0]
  const href = safeHref(source?.url ?? null)
  return (
    <section aria-label={careLine(r)} className="flex flex-col border">
      <header className="flex items-center gap-2 border-b px-4 py-2.5 text-sm">
        <TriangleAlertIcon aria-hidden className="size-4 shrink-0 text-caution" />
        <Mark role="needs" icon={false}>
          {careLine(r)}
        </Mark>
      </header>
      <table className="w-full text-sm">
        <thead className="text-xs text-muted-foreground">
          <tr className="border-b">
            <th scope="col" className="px-4 py-2 text-left font-semibold">
              It says
            </th>
            <th scope="col" className="px-2 py-2 text-left font-semibold">
              The source says
            </th>
            <th scope="col" className="w-20 px-4 py-2 text-right font-semibold">
              <span className="sr-only">How they compare</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {c.rows.map((row, i) => (
            <tr key={i} className="border-b align-top last:border-b-0">
              <td className="px-4 py-2">{row.claim}</td>
              <td
                className={cn('px-2 py-2', row.same !== 'same' && 'text-muted-foreground italic')}
              >
                {row.source}
              </td>
              <td
                className={cn(
                  'px-4 py-2 text-right text-xs font-semibold',
                  row.same === 'same' ? 'text-muted-foreground' : 'text-caution',
                )}
              >
                {verdictWord[row.same]}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="border-t px-4 py-2.5 text-xs leading-relaxed text-muted-foreground">
        The source
        {source?.url && (
          <>
            ,{' '}
            {href ? (
              <a
                href={href}
                target="_blank"
                rel="noreferrer"
                className={cn(
                  'break-all text-primary underline-offset-4 hover:underline',
                  TOUCH_LINK,
                )}
              >
                {addressOf(source.url)}
                <span className="sr-only"> (opens in a new tab)</span>
              </a>
            ) : (
              source.url
            )}
          </>
        )}
        : <q className="italic">{c.sentence}</q>
      </p>
    </section>
  )
}

/* ---------- a published item about the same thing ---------- */

const relationOptions: { value: Relation; label: string }[] = [
  { value: 'replaces', label: 'It replaces it' },
  { value: 'disagree', label: 'They disagree: agents give both sides' },
  { value: 'unrelated', label: 'They are about different things' },
]
/**
 * The same answers for a driver, which clashes only with a published driver about the same two
 * metrics (FR-225): no agent gets either yet, and unrelated means both hold.
 */
const driverRelationOptions: { value: Relation; label: string }[] = [
  { value: 'replaces', label: 'It replaces the old one' },
  { value: 'disagree', label: 'They disagree: each is marked so' },
  { value: 'unrelated', label: 'Both hold' },
]

const plain = (text: string) =>
  marks(text)
    .map((x) => x.text)
    .join('')

/**
 * A suggestion about the same thing as a published item: the two side by side, by name, and how
 * they relate, asked in place. The answer goes with it to the review, and Publish sends it.
 */
function Overlap({ r }: { r: Review }) {
  const [answers, answer] = useClashAnswers(r)
  const c = r.clash!
  const suggested = (r.fields.after ?? r.fields.before)!
  const driver = isDriverReview(r)
  return (
    <div className="flex flex-col gap-4">
      {/* The row's words, marked once here too: each item it names follows, with its question. */}
      <p className="flex items-start gap-2 text-sm">
        <TriangleAlertIcon aria-hidden className="mt-0.5 size-4 shrink-0 text-caution" />
        <Mark role="needs" icon={false}>
          {clashWords(c.items.length, driver)}
        </Mark>
      </p>
      {c.items.map((item) => (
        <section
          key={item.factId}
          aria-label={`About the same thing as “${item.title}”`}
          className="flex flex-col gap-3"
        >
          <div className="grid border @pane-split:grid-cols-2">
            <div className="flex min-w-0 flex-col gap-1.5 px-4 py-3.5">
              <span className="text-xs font-semibold text-muted-foreground">Published</span>
              <span className="text-sm font-semibold">{item.title}</span>
              <p className="text-sm leading-relaxed text-pretty">{plain(item.theirs)}</p>
            </div>
            <div className="flex min-w-0 flex-col gap-1.5 border-t bg-caution/8 px-4 py-3.5 @pane-split:border-t-0 @pane-split:border-l">
              <span className="text-xs font-semibold text-muted-foreground">Suggested</span>
              <span className="text-sm font-semibold">{suggested.title}</span>
              <div className="text-sm leading-relaxed text-pretty">
                <ContextText text={r.source.after.split('\n\n')[0] ?? ''} dense />
              </div>
            </div>
          </div>
          <RelateQuestion
            title={item.title}
            options={driver ? driverRelationOptions : relationOptions}
            value={answers[item.factId] ?? 'unrelated'}
            onChange={(v) => answer(item.factId, v)}
          />
        </section>
      ))}
    </div>
  )
}

function RelateQuestion({
  title,
  options,
  value,
  onChange,
}: {
  title: string
  options: readonly { value: Relation; label: string }[]
  value: Relation
  onChange: (v: Relation) => void
}) {
  const id = React.useId()
  return (
    <div className="flex flex-col gap-3 border px-4 py-3.5">
      <p id={id} className="text-sm font-semibold">
        How does it relate to “{title}”?
      </p>
      <RadioGroup
        aria-labelledby={id}
        value={value}
        onValueChange={(v) => onChange(v as Relation)}
        className="gap-2.5"
      >
        {options.map((o) => (
          // Under a finger the whole row is the answer, as tall as a fingertip needs.
          <Label
            key={o.value}
            className="flex items-center gap-2.5 text-sm font-normal pointer-coarse:min-h-11"
          >
            <RadioGroupItem value={o.value} />
            {o.label}
          </Label>
        ))}
      </RadioGroup>
    </div>
  )
}

/** The other items agents get for the same topic, which share nothing with it but the topic. */
function MoreItems({ r }: { r: Review }) {
  const clashing = new Set(r.clash!.items.map((i) => i.factId))
  const more = (r.tryIt.after.items ?? []).filter((i) => !clashing.has(i.id) && i.id !== r.itemId)
  if (!more.length) return null
  return (
    <Fold title={moreItemsWords(more.length, r.tryIt.question)} summary="Not about the same thing">
      <ul className="flex flex-col gap-1.5">
        {more.map((i) => (
          <li key={i.id} className="flex items-start gap-2">
            <FileTextIcon aria-hidden className="mt-1 size-4 shrink-0 text-muted-foreground" />
            {i.title}
          </li>
        ))}
      </ul>
    </Fold>
  )
}

/* ---------- what agents will say ---------- */

const itemChange: Record<NonNullable<AgentItem['change']>, { icon: LucideIcon; words: string }> = {
  new: { icon: PlusIcon, words: 'New' },
  reworded: { icon: FileTextIcon, words: 'New words' },
  gone: { icon: CircleMinusIcon, words: 'Archived' },
}

/**
 * The items agents get once it is decided, under the topic they are asked for: a new one marked,
 * the one with new words said so, an archived one struck through. The answer line shows when the
 * decision changes it.
 */
function AgentItems({ items }: { items: NonNullable<ReturnType<typeof agentItems>> }) {
  return (
    <div className="flex flex-col gap-3">
      <p className="w-fit rounded-surface border bg-background px-3 py-1.5 text-sm">
        {items.topic}
      </p>
      {items.items.length ? (
        <ul className="flex flex-col border">
          {items.items.map((i) => {
            const c = i.change && itemChange[i.change]
            const Icon = c?.icon ?? FileTextIcon
            return (
              <li
                key={i.id}
                className={cn(
                  'flex items-center gap-2 border-b px-3 py-2 last:border-b-0',
                  i.change === 'new' && 'bg-[var(--mark-add)]',
                  i.change === 'gone' && 'bg-[var(--mark-del)]',
                )}
              >
                <Icon aria-hidden className="size-4 shrink-0 text-muted-foreground" />
                <span
                  className={cn(
                    'min-w-0 flex-1',
                    i.change === 'gone' && 'line-through decoration-[var(--mark-del-line)]',
                  )}
                >
                  {c && <span className="sr-only">{c.words}: </span>}
                  {i.title}
                </span>
                {c && i.change !== 'gone' && (
                  <span aria-hidden className="text-xs font-semibold text-muted-foreground">
                    {c.words}
                  </span>
                )}
              </li>
            )
          })}
        </ul>
      ) : (
        <p className="text-muted-foreground">Agents find nothing written down for this.</p>
      )}
      {items.state && (
        <div className="flex flex-col gap-1">
          <span className="text-xs font-semibold text-muted-foreground">
            The answer, once you decide
          </span>
          <StateLine state={items.state} sentence />
        </div>
      )}
    </div>
  )
}

/* ---------- an archive its sender took back ---------- */

/** A suggestion to archive its sender took back: their words lead, and closing it changes nothing. */
function Withdrawn({ r }: { r: Review }) {
  const w = r.retire!.withdrawn!
  const facts = useFacts()
  const fact = facts.find((f) => f.id === r.retire!.factId)
  return (
    <div className="flex flex-col gap-5">
      <figure className="flex flex-col gap-2 border border-dashed bg-muted/40 px-4 py-3.5">
        <figcaption className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
          <Undo2Icon aria-hidden className="size-4 text-muted-foreground" />
          <span className="font-semibold">{firstName(w.by)} took it back</span>
          <span className="text-muted-foreground">in the comments, {midSentence(w.when)}</span>
        </figcaption>
        <blockquote className="text-base leading-relaxed text-pretty">“{w.quote}”</blockquote>
        <a
          href={`/inbox/${r.id}/review`}
          className={cn(
            'w-fit text-sm text-primary underline-offset-4 hover:underline',
            TOUCH_LINK,
          )}
        >
          Read the comments
        </a>
      </figure>
      <p className="flex items-start gap-2 text-sm">
        <InfoIcon aria-hidden className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
        <span>
          The item stays published as it is. Closing this suggestion changes nothing for agents.
        </span>
      </p>
      {fact && (
        <div className="border-b">
          <ItemFold fact={fact} />
        </div>
      )}
    </div>
  )
}
