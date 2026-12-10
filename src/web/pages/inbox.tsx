import type { UndoOffer } from '@/api/client'
import {
  conflictQuery,
  conflictsQuery,
  inboxPageQuery,
  useDefinitions,
  useInbox,
  useReviews,
  useSavedQuestions,
  useSession,
  useWrite,
} from '@/api/queries'
import { FieldDiff, PersonAvatar } from '@/components/footnote/bits'
import { BulkBar, BulkButton } from '@/components/footnote/bulk-bar'
import { Cell } from '@/components/footnote/cell'
import { DemoNote } from '@/components/footnote/demo-intro'
import { suggestionIcon } from '@/components/footnote/change-icons'
import { ConflictPairCompact } from '@/components/footnote/conflict-pair'
import {
  AskedAbout,
  AskedHistory,
  cardIcon,
  Fold,
  ItemFold,
  MoreActions,
  PaneFoot,
  PaneHead,
  PrimaryAction,
  ReportedBy,
} from '@/components/footnote/inbox-pane'
import { ListSkeleton, Loadable } from '@/components/footnote/load-state'
import { Mark } from '@/components/footnote/mark'
import { Panel } from '@/components/footnote/panel'
import { ShowMoreButton } from '@/components/footnote/show-more'
import { TextSwitch } from '@/components/footnote/switches'
import { DomainDot } from '@/components/footnote/tag-chip'
import { ToolLogo } from '@/components/footnote/tool-logo'
import { TruncatedText } from '@/components/footnote/truncated'
import {
  ArrowLeftIcon,
  ArrowLeftRightIcon,
  AtSignIcon,
  BookOpenIcon,
  ChevronDownIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  ChevronUpIcon,
  CircleCheckIcon,
  ClockIcon,
  InboxIcon,
  LinkIcon,
  MailOpenIcon,
  MessageSquareIcon,
  MessageSquareTextIcon,
  SearchIcon,
  TriangleAlertIcon,
  type FlagIcon,
} from '@/components/icons'
import { ResultIcon } from '@/components/obs/result'
import { SiteHeader } from '@/components/site-header'
import { Button } from '@/components/ui/button'
import { CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Checkbox } from '@/components/ui/checkbox'
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from '@/components/ui/empty'
import { Input } from '@/components/ui/input'
import { Kbd } from '@/components/ui/kbd'
import { ResizableHandle, ResizablePanel, ResizablePanelGroup } from '@/components/ui/resizable'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { useIsMobile } from '@/hooks/use-mobile'
import { useSelection, type RowSelection } from '@/hooks/use-selection'
import { FILTER_FIELD, useClearFilters } from '@/lib/clear-filters'
import { useCommentActions, useNewReply, type MentionNote } from '@/lib/comments'
import { askInDock, openDock, openFromRow, useDock } from '@/lib/dock'
import { safeHref } from '@/lib/host'
import {
  countBy,
  cutGroups,
  dueScope,
  firstShown,
  isQuietGap,
  groupOf,
  needs,
  nextInList,
  nextShown,
  placeInGroup,
  rowId,
  rowTitle,
  kindSection,
  rowDomain,
  noLoneRow,
  shownAfterMore,
  startsFolded,
  subjectDomain,
  VIEW_PARAMS,
  useInboxRows,
  type InboxRow,
  type Section,
} from '@/lib/inbox-rows'
import { chipsTo, INBOX_FIELD_KEYS } from '@/lib/obs-chips'
import { todayMs } from '@/lib/today'
import { pageKey } from '@/lib/keys'
import { useListKeys } from '@/lib/list'
import { marksExceptions } from '@/lib/marks'
import { leaveAllThen, leaveThen, reduced, useLeavingRows } from '@/lib/presence'
import { backToList, changeQuery, navigate, openFromList, setQuery, useRoute } from '@/lib/router'
import { useOnline } from '@/lib/send'
import { mayOpenSettings } from '@/lib/settings-access'
import { toast } from '@/lib/toast'
import { TOUCH, TOUCH_LINK } from '@/lib/touch'
import { rememberSending, useUndo } from '@/lib/undo'
import { cn, midSentence } from '@/lib/utils'
import { useAdminsSaid, useDomains, useFacts, useMe } from '@/lib/workspace'
import type { Subject } from '@/model/comments'
import { pairOfKey } from '@/model/conflicts'
import type { Outcome } from '@/model/inbox'
import {
  ASK_SOMEONE,
  askSomeoneCopied,
  splitSecondary,
  UPDATE_IT,
  type InboxCard,
  type Waiting,
} from '@/model/inbox'
import { closesInPane, follows, paneState, primaryLabel } from '@/model/inbox-pane'
import { integrationHref, lookOf } from '@/model/integrations'
import type { DomainId, Fact } from '@/model/items'
import {
  askedWords,
  careLine,
  changeWords,
  flagRowWords,
  gapRowWords,
  type Review,
} from '@/model/review'
import type { RunNav } from '@/pages/inbox-run-mode'
import { QuickHead, QuickReview } from '@/pages/review'
import { andList } from '@domain/family-split'
import { questionPath } from '@domain/question-link'
import { appUrl } from '@/lib/base'
import { useQuery } from '@tanstack/react-query'
import * as React from 'react'
// Read only on an install that is new or has few items published, so kept out of the first load.
const NamesReview = React.lazy(() => import('@/components/footnote/names-review'))
const DraftsReview = React.lazy(() => import('@/components/footnote/drafts-review'))
const Setup = React.lazy(() => import('@/first-use').then((m) => ({ default: m.Setup })))
const NextCard = React.lazy(() => import('@/first-use').then((m) => ({ default: m.NextCard })))
/** Going through the cards: all of it that runs only with ?run= is one lazy module. */
const RunMode = React.lazy(() => import('@/pages/inbox-run-mode'))
// Filter and Display: asked for as the page's code loads, so they are there by the time the
// Inbox's read is (pages/inbox-view-bar.tsx).
const viewBar = import('@/pages/inbox-view-bar')
const InboxViewBar = React.lazy(() => viewBar)
const ViewNote = React.lazy(() => viewBar.then((m) => ({ default: m.ViewNote })))
// The view's own code: how the chips narrow the list and Display arranges it (lib/inbox-view.ts).
const inboxView = import('@/lib/inbox-view')
/** The list as it comes: by need, under its kinds, each row saying when it came. */
const AS_IT_COMES = (rows: InboxRow[]) => ({
  chips: 0,
  rows,
  sectionOf: kindSection,
  days: (_: InboxRow): string | undefined => undefined,
  outside: 0,
  look: undefined,
})

// The Inbox, built like shadcn's Mail example (a list with All and Needs me and a search field, and
// a detail pane with the selected card's one primary action) and dressed as Efferd's dashboard 2:
// a frame of flat cells divided by hairlines. A suggestion's review opens in the dock, which takes
// the detail pane's place, so there is one right panel.

/* ---------- the list ---------- */

/**
 * What a suggestion does, from its review, in a sentence that starts with who it is from:
 * "Ines Duarte changed 2 sentences and 2 links."
 */
function didWords(from: string, r: Review | undefined) {
  if (!r) return from ? `From ${from}.` : ''
  const did =
    r.mode === 'new'
      ? 'suggests a new item'
      : r.mode === 'retire'
        ? 'suggests archiving an item'
        : changeWords(r.counts)
  if (!did) return from ? `From ${from}.` : ''
  return from ? `${from} ${did}.` : `${did[0]!.toUpperCase()}${did.slice(1)}.`
}

/** What a row's suggestion needs before it can go out, from its review: "About the same thing as 2 published items". */
function rowCare(row: InboxRow, reviews: Review[]) {
  if (row.kind !== 'card' || row.done) return undefined
  const review = reviews.find((r) => r.id === row.card.id)
  return review ? careLine(review) : undefined
}

/**
 * The row's second line: who it is from and what it is worth, so the list can be read without
 * opening. A suggestion's `care` (what it needs before it can go out) comes after who it is from.
 */
function meta(row: InboxRow, reviews: Review[], care?: React.ReactNode): React.ReactNode {
  if (row.kind === 'mention') return `Mentioned by ${row.note.from}`
  if (row.kind === 'waiting')
    return row.item.returned
      ? `Returned by ${row.item.returned.by}`
      : row.item.closed
        ? `Closed by ${row.item.closed.by}`
        : `Waiting for ${row.item.waitingFor.split(',')[0]}`
  const { card, done } = row
  if (done) return `${done.label}, ${midSentence(done.at)}`
  if (card.names || card.drafts) return card.line
  const s = card.suggestion
  const from = card.source
    ? `${card.source.tool}, ${card.source.folder}`
    : s
      ? s.agent
        ? `${s.agent}, with ${s.from}'s OK`
        : s.from
      : ''
  if (s || card.source) {
    const review = reviews.find((r) => r.id === card.id)
    const reach = review?.tryIt.reach
    return (
      <>
        {didWords(from, review)}
        {care && <> {care}.</>}
        {reach ? ` ${askedWords(reach)}` : ''}
      </>
    )
  }
  if (card.gap) return gapRowWords(card.gap)
  if (card.flag) return flagRowWords(card.flag)
  if (card.look) return 'Raised by an alert: saved questions answer worse'
  if (card.alert) return `Raised by an alert: ${card.alert.name}`
  return card.due === 'family'
    ? 'Its family was split'
    : card.due === 'source'
      ? 'A definition changed'
      : 'Its check date passed'
}

/**
 * The row's second line; a mention of you, or a reply in a suggestion's comments, takes its place,
 * quietly. What a suggestion needs is its one mark, after who it is from, unless `plain` says every
 * row in the list needs the same look; the row's triangle is the mark's icon.
 */
function RowMeta({ row, plain }: { row: InboxRow; plain: boolean }) {
  const reply = useNewReply(`review:${rowId(row)}`)
  const reviews = useReviews()
  if (row.note)
    return (
      <span className="line-clamp-1 flex items-center gap-1.5 text-xs text-muted-foreground">
        <AtSignIcon className="size-3 shrink-0" aria-hidden />
        Mentioned by {row.note.from}
      </span>
    )
  if (reply && row.kind === 'card' && !row.done)
    return (
      <span className="line-clamp-1 flex items-center gap-1.5 text-xs text-muted-foreground">
        <MessageSquareTextIcon className="size-3 shrink-0" aria-hidden />
        New reply from {reply.from}
      </span>
    )
  const care = rowCare(row, reviews)
  return (
    <span className="line-clamp-2 text-xs text-muted-foreground">
      {meta(
        row,
        reviews,
        care && !plain ? (
          <Mark role="needs" icon={false}>
            {care}
          </Mark>
        ) : (
          care
        ),
      )}
    </span>
  )
}

/**
 * On a one-line row the second line is not drawn, so a mention of you or a new reply on a card
 * keeps a quiet mark after the title; the words stay for a screen reader in the row's second line.
 */
function RowMark({ row, className }: { row: InboxRow; className: string }) {
  const reply = useNewReply(`review:${rowId(row)}`)
  if (row.kind !== 'card') return null
  const Icon = row.note ? AtSignIcon : reply && !row.done ? MessageSquareTextIcon : undefined
  return Icon ? (
    <Icon aria-hidden className={cn('size-3.5 shrink-0 text-muted-foreground', className)} />
  ) : null
}

/**
 * Why a row is there, in a word or two after its title, where the title cannot say it: how often
 * agents asked about a gap. A suggestion, a mention and a report are their own title.
 */
function whyWord(row: InboxRow) {
  const gap = row.kind === 'card' && !row.done ? row.card.gap : undefined
  if (!gap) return undefined
  const asks = gap.history.total
  return asks === null
    ? 'under 5 asks'
    : `${asks}${gap.history.atLeast ? '+' : ''} ${asks === 1 ? 'ask' : 'asks'}`
}

/** When a row came in, short: a time today, a day before. A done card says its outcome instead. */
function rowWhen(row: InboxRow) {
  const today = (when: string) => when.replace(/^Today, /, '')
  if (row.note) return today(row.note.when)
  if (row.kind === 'card') return row.done ? '' : today(row.card.when)
  if (row.kind === 'waiting')
    return today((row.item.returned ?? row.item.closed)?.when ?? row.item.sent)
  return ''
}

/** In the quick view: who answered, and what, with the way to the thread. */
function NewReply({ id }: { id: string }) {
  const reply = useNewReply(`review:${id}`)
  if (!reply) return null
  return (
    <div className="mb-5 flex flex-col gap-1.5 border-l-2 border-primary/60 py-0.5 pl-3 text-sm">
      <p className="flex items-center gap-1.5 font-medium">
        <MessageSquareTextIcon className="size-3.5" aria-hidden />
        New reply from {reply.from}, {midSentence(reply.when)}
      </p>
      <p className="line-clamp-3 text-pretty text-muted-foreground">{reply.excerpt}</p>
      <a
        href={`/inbox/${id}/review`}
        className="w-fit text-primary underline-offset-4 hover:underline"
      >
        Read the comments
      </a>
    </div>
  )
}

/** The icon each row has, for a lazy part of the page that draws rows as the list does. */
function useRowIcon() {
  const reviews = useReviews()
  return (row: InboxRow) => rowIcon(row, reviews)
}

/** A row's icon: the kind of change a suggestion makes, else its card's kind. */
function rowIcon(row: InboxRow, reviews: Review[]) {
  const review =
    row.kind === 'card' && row.card.type === 'suggestion'
      ? reviews.find((r) => r.id === row.card.id)
      : undefined
  return review
    ? suggestionIcon(review)
    : row.kind === 'card'
      ? cardIcon[row.card.type]
      : row.kind === 'waiting' && row.item.returned
        ? cardIcon.returned
        : row.kind === 'waiting' && row.item.closed
          ? cardIcon.closed
          : row.kind === 'mention' || row.note
            ? AtSignIcon
            : ClockIcon
}

/**
 * How a row is laid out as the list's width allows: one line from 384px, the title and the line
 * under it below. Display's One line and Two lines are laid out by the view's code
 * (lib/inbox-view.ts).
 */
const BY_WIDTH = {
  open: 'min-h-14 py-2 @sm:h-row @sm:min-h-0 @sm:py-0',
  words: 'flex-col gap-0.5 @sm:flex-row @sm:items-center @sm:gap-1.5',
  title: 'text-sm leading-snug @sm:line-clamp-1',
  mark: '@max-sm:hidden',
  meta: 'block @sm:sr-only',
  end: 'flex-col items-end gap-1.5 @sm:flex-row @sm:items-center @sm:gap-3',
  when: '@sm:min-w-16',
  done: '@max-sm:hidden',
}
export type RowLook = typeof BY_WIDTH

function InboxList({
  rows,
  sectionOf,
  domainOf,
  days: daysOf,
  rowLook,
  folded,
  onFold,
  drawn,
  hidden,
  quiet,
  onMore,
  selected,
  onSelect,
  sel,
  list,
  search,
}: {
  rows: InboxRow[]
  /** The part of the list each row is in, under its header: its kind, unless Display says else. */
  sectionOf: (r: InboxRow) => Section
  domainOf: (r: InboxRow) => DomainId | undefined
  /** How long a row has waited, when Display says to say it: "3 days". */
  days: (r: InboxRow) => string | undefined
  /** How a row is laid out, when Display says one line or two. */
  rowLook?: RowLook
  /** The groups whose rows are folded away; their header stays, with the count. */
  folded: ReadonlySet<string>
  onFold: (group: string) => void
  /** The rows drawn: each group's first few. */
  drawn: ReadonlySet<string>
  /** How many rows each group keeps back, and its Show more. */
  hidden: ReadonlyMap<string, number>
  /** How many of a group's rows nobody asked about this week: they wait behind one quiet line. */
  quiet: ReadonlyMap<string, number>
  onMore: (group: string) => void
  selected?: string
  /** `pointer` is false for a key (a click with detail 0), which keeps the pane change instant. */
  onSelect: (id: string, pointer: boolean, key?: boolean) => void
  sel: RowSelection
  list: React.RefObject<HTMLUListElement | null>
  /** What the search holds: a change of it shows and removes rows at once. */
  search: string
}) {
  const { opened } = useInbox()
  const me = useMe()
  const domains = useDomains()
  const reviews = useReviews()
  const look = rowLook ?? BY_WIDTH
  const leaving = useLeavingRows()
  // Rows added after the list first shows open in; the first ones are simply there. A search
  // changes the list at once both ways, as does a group folded by key, so the mark is off in the
  // commit that shows its rows.
  const [armed, setArmed] = React.useState(false)
  const [instant, setInstant] = React.useState(false)
  const [calm, setCalm] = React.useState(0)
  const [searched, setSearched] = React.useState(search)
  if (searched !== search) {
    setSearched(search)
    setInstant(true)
  }
  React.useEffect(() => {
    let frame = requestAnimationFrame(() => {
      frame = requestAnimationFrame(() => {
        setArmed(true)
        setInstant(false)
      })
    })
    return () => cancelAnimationFrame(frame)
  }, [search, calm])
  // A group folded with the pointer shuts its rows first, as a row that leaves does (150ms), and
  // its chevron turns with them; a key, or a search, folds it at once.
  const fold = (group: string, pointer: boolean) => {
    if (!pointer) {
      setInstant(true)
      setCalm((c) => c + 1)
    } else if (!folded.has(group) && !reduced()) {
      const ids = rows.filter((r) => sectionOf(r).key === group && drawn.has(rowId(r))).map(rowId)
      return void leaveAllThen([`fold:${group}`, ...ids], () => onFold(group))
    }
    onFold(group)
  }
  // What a suggestion needs is marked on its row, unless every row needs the same look.
  const plain = !marksExceptions(rows, (row) => !!rowCare(row, reviews))
  // How many rows each part of the list and each sync read holds, counted once.
  const inGroups = countBy(rows, (r) => sectionOf(r).key)
  const inReads = countBy(rows, (r) => (r.kind === 'card' && r.card.source?.read) || '')
  // The selected row stays in sight: on a click, on J and K, and on a link straight to a card. A
  // card opened by its address is found before the list has its shape (the two panes and the week
  // line are still arriving), so the row is brought back as the list or its box changes size,
  // until the person scrolls the list themselves.
  React.useEffect(() => {
    const ul = list.current
    const box = ul?.parentElement
    if (!ul || !box || !selected) return
    const show = () => {
      const row = ul.querySelector<HTMLElement>(`[data-row="${CSS.escape(selected)}"]`)
      row?.scrollIntoView({ block: 'nearest' })
      // The first card of a group keeps its group's header (or its read's band) in sight above it.
      const above = row?.previousElementSibling
      if (above && !above.hasAttribute('data-row')) above.scrollIntoView({ block: 'nearest' })
    }
    show()
    const watch = new ResizeObserver(show)
    watch.observe(ul)
    watch.observe(box)
    const release = () => watch.disconnect()
    const moves = ['wheel', 'touchmove', 'keydown', 'pointerdown'] as const
    for (const move of moves) box.addEventListener(move, release, { passive: true })
    return () => {
      release()
      for (const move of moves) box.removeEventListener(move, release)
    }
  }, [list, selected])
  return (
    <ul
      ref={list}
      data-arrive={(armed && !instant) || undefined}
      className="flex flex-col divide-y divide-border border-b"
      onKeyDown={sel.onKeyDown}
    >
      {rows.map((row, i) => {
        const id = rowId(row)
        const Icon = rowIcon(row, reviews)
        // A suggestion that needs care says so on its row, before it is opened.
        const care = rowCare(row, reviews)
        const section = sectionOf(row)
        const group = section.key
        const firstOfGroup = i === 0 || sectionOf(rows[i - 1]!).key !== group
        const lastOfGroup = i === rows.length - 1 || sectionOf(rows[i + 1]!).key !== group
        const more = folded.has(group) ? 0 : (hidden.get(group) ?? 0)
        const isDrawn = drawn.has(id)
        const inGroup = inGroups.get(group)
        const domain = domainOf(row)
        const why = whyWord(row)
        const days = daysOf(row)
        const source = row.kind === 'card' ? row.card.source : undefined
        const prev = rows[i - 1]
        // Suggestions from one sync read sit under one header: "From Google Drive, today 06:00".
        const firstOfRead =
          source && !(prev?.kind === 'card' && prev.card.source?.read === source.read)
        const fromRead = source ? inReads.get(source.read) : 0
        const done = row.kind === 'card' && !!row.done && !row.note
        // The dot is "not opened yet": it goes once the card was opened here or in the review.
        const unread = row.note
          ? true
          : row.kind === 'card'
            ? !row.done && !opened[row.card.id]
            : row.kind === 'waiting' && !!row.item.closed && !opened[row.item.id]
        const isSelected = selected === id
        const ticked = sel.isSelected(id)
        return (
          <React.Fragment key={id}>
            {/* A list Display does not group has no headers. */}
            {firstOfGroup && group && (
              <li data-vt-move>
                <button
                  type="button"
                  aria-expanded={!folded.has(group)}
                  onClick={(e) => fold(group, e.detail > 0)}
                  className="flex h-8 w-full items-end gap-1.5 px-4 pb-1.5 text-left text-xs font-medium text-muted-foreground outline-none hover:text-foreground focus-visible:bg-muted/50 focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:ring-inset @md:px-6"
                >
                  {section.label}
                  <span className="font-normal tabular-nums">
                    {inGroup}
                    {section.group === 'check' && ` ${dueScope(me)}`}
                  </span>
                  <ChevronDownIcon
                    aria-hidden
                    className={cn(
                      'size-3.5 shrink-0 transition-[rotate] duration-(--dur-3) ease-move',
                      (folded.has(group) || leaving.has(`fold:${group}`)) && '-rotate-90',
                    )}
                  />
                </button>
              </li>
            )}
            {firstOfRead && isDrawn && (
              <li className="flex h-10 items-center gap-2 bg-band px-4 text-xs @md:px-6">
                <ToolLogo c={lookOf(source.connector)} size="sm" />
                <span className="truncate font-medium">
                  From {source.tool}, {midSentence(source.read)}
                </span>
                <span className="shrink-0 text-muted-foreground @max-md:hidden">
                  {fromRead} new {fromRead === 1 ? 'suggestion' : 'suggestions'}
                </span>
                {/* The read's page is in an admin's Settings: an owner reads the header alone. */}
                {mayOpenSettings(integrationHref(source.connector), me) && (
                  <span className="ml-auto shrink-0 whitespace-nowrap">
                    <a
                      href={`${integrationHref(source.connector)}?state=suggestions`}
                      className={cn(
                        'text-muted-foreground underline-offset-4 hover:text-foreground hover:underline',
                        TOUCH_LINK,
                      )}
                    >
                      About this read
                    </a>
                  </span>
                )}
              </li>
            )}
            {isDrawn && (
              <li
                data-row={id}
                data-vt-move
                data-leaving={leaving.has(id) || undefined}
                onMouseDown={sel.onMouseDown}
                className={cn(
                  'group/row row-presence hover:bg-muted/50 has-[[data-row-open]:active]:bg-muted has-[[data-row-open]:focus-visible]:bg-muted/50 has-[[data-row-open]:focus-visible]:ring-3 has-[[data-row-open]:focus-visible]:ring-ring/50 has-[[data-row-open]:focus-visible]:ring-inset',
                  ticked &&
                    'bg-primary/[0.06] hover:bg-primary/10 dark:bg-primary/12 dark:hover:bg-primary/16',
                  isSelected && 'bg-muted hover:bg-muted',
                )}
              >
                <div className="flex">
                  {/* On a wide list each row has a checkbox, as in Context: shown on a hover, and on every row while rows are ticked. */}
                  <span className="hidden shrink-0 items-center pr-1 pl-5 @md:flex">
                    <Checkbox
                      aria-label={`Select ${rowTitle(row)}`}
                      {...sel.checkbox(id)}
                      className={cn(
                        'transition-opacity group-hover/row:opacity-100',
                        !sel.count && !ticked && 'opacity-0 focus-visible:opacity-100',
                      )}
                    />
                  </span>
                  <button
                    type="button"
                    data-row-open={id}
                    aria-current={isSelected || undefined}
                    onClick={(e) => {
                      e.currentTarget.focus({ preventScroll: true })
                      return sel.rowClick(id, e) || onSelect(id, e.detail > 0, !e.detail)
                    }}
                    className={cn(
                      'flex min-w-0 flex-1 items-center gap-3 px-4 text-left outline-none @md:pr-6 @md:pl-0',
                      look.open,
                    )}
                  >
                    <span
                      aria-hidden={!care}
                      className={cn(
                        'flex w-5 shrink-0 justify-center [&_svg]:size-4',
                        done && 'text-muted-foreground',
                      )}
                    >
                      {care ? (
                        <TriangleAlertIcon aria-label={care} className="text-caution" />
                      ) : source ? (
                        <ToolLogo c={lookOf(source.connector)} size="sm" />
                      ) : (
                        <Icon />
                      )}
                    </span>
                    {/* One line on a wide list (the title, a mark, the domain, the day); on a narrow one the title and the line under it. */}
                    <span className={cn('flex min-w-0 flex-1', look.words)}>
                      <TruncatedText
                        text={rowTitle(row)}
                        lines={rowLook ? 1 : 2}
                        className={cn(
                          look.title,
                          done ? 'text-muted-foreground' : 'text-foreground',
                        )}
                      />
                      <RowMark row={row} className={look.mark} />
                      {why && (
                        <span
                          className={cn(
                            'max-w-row-why shrink-0 truncate text-xs text-muted-foreground tabular-nums',
                            look.mark,
                          )}
                        >
                          {why}
                        </span>
                      )}
                      <span className={look.meta}>
                        <RowMeta row={row} plain={plain} />
                      </span>
                    </span>
                    {/* The domain is a dot from 384 px of list, with its name from 512 px. */}
                    {domain && domains[domain] && (
                      <span className="hidden max-w-32 shrink-0 items-center gap-1.5 text-xs text-muted-foreground @sm:flex">
                        <DomainDot id={domain} className="size-2" />
                        <span className="truncate @max-lg:sr-only">{domains[domain].name}</span>
                      </span>
                    )}
                    <span className={cn('flex shrink-0', look.end)}>
                      <span
                        className={cn(
                          'text-right text-xs whitespace-nowrap text-muted-foreground tabular-nums',
                          look.when,
                        )}
                      >
                        {row.kind === 'card' && row.done && !row.note ? (
                          <span className={look.done}>{row.done.label}</span>
                        ) : (
                          (days ?? rowWhen(row))
                        )}
                      </span>
                      {unread ? (
                        <span
                          className="size-1.5 rounded-full bg-foreground"
                          aria-label="Not opened yet"
                        />
                      ) : (
                        <span className="size-1.5" />
                      )}
                    </span>
                  </button>
                </div>
              </li>
            )}
            {lastOfGroup && more > 0 && (
              <li data-leaving={leaving.has(`fold:${group}`) || undefined} className="row-presence">
                <div className="flex items-center py-1 pl-9 @md:pl-15">
                  {more <= (quiet.get(group) ?? 0) ? (
                    <Button
                      variant="ghost"
                      className="w-fit text-muted-foreground"
                      onClick={() => onMore(group)}
                    >
                      Show {more} not asked about this week
                    </Button>
                  ) : (
                    <ShowMoreButton
                      more={more}
                      next={nextShown(more)}
                      onClick={() => onMore(group)}
                      className="w-fit"
                    />
                  )}
                </div>
              </li>
            )}
          </React.Fragment>
        )
      })}
    </ul>
  )
}

/* ---------- the detail pane ---------- */

/** An icon button whose tooltip names it, and its key when it has one. */
function IconAction({
  label,
  icon: Icon,
  onClick,
  disabled,
  shortcut,
}: {
  label: string
  icon: typeof FlagIcon
  onClick: () => void
  disabled?: boolean
  shortcut?: string
}) {
  return (
    <Tooltip>
      <TooltipTrigger
        render={<Button variant="ghost" size="icon" disabled={disabled} onClick={onClick} />}
      >
        <Icon />
        <span className="sr-only">{label}</span>
      </TooltipTrigger>
      <TooltipContent>
        {label}
        {shortcut && <Kbd className="ml-1">{shortcut}</Kbd>}
      </TooltipContent>
    </Tooltip>
  )
}

/** How the pane moves: J and K through the list, back to it on a phone, and where in it you are. */
type PaneNav = {
  onStep: (d: 1 | -1) => void
  onBack?: () => void
  /** Where the back arrow goes, said beside it ("21 drafts"): a draft open in its card's place. */
  backLabel?: string
  /** "3 of 20 in Needs me". */
  position?: string
  /** The new card's body fades in (a pointer pick or a decision); J and K stay at once. */
  fade?: boolean
  /** Going through the cards one by one: the bar says where in the run, with the way back to the list. */
  run?: RunNav['run']
}

/**
 * The pane's frame, the shared panel anatomy: a quiet 48 px bar with where you are in the list and
 * the arrows, one scrolling body that opens on the card's head, and the foot with the decision. In
 * a run the bar says where in the run, the arrows go across, and the way back leads to the list.
 */
function InboxPanel({
  label,
  nav: { onStep, onBack, backLabel, position, fade, run },
  foot,
  children,
}: {
  label: string
  nav: PaneNav
  foot?: React.ReactNode
  children: React.ReactNode
}) {
  return (
    <Panel
      label={label}
      title={run ? run.title : (position ?? label)}
      quietTitle
      className="group/pane"
      bodyClassName={fade ? 'dock-swap' : undefined}
      leading={
        run
          ? run.leading
          : onBack &&
            (backLabel ? (
              <Button
                variant="ghost"
                aria-label={`Back to ${backLabel}`}
                className="-ml-1 text-muted-foreground"
                onClick={onBack}
              >
                <ArrowLeftIcon />
                {backLabel}
              </Button>
            ) : (
              <Button variant="ghost" size="icon" aria-label="Back to the list" onClick={onBack}>
                <ArrowLeftIcon />
              </Button>
            ))
      }
      actions={
        <>
          <IconAction
            label="Previous"
            shortcut="K"
            icon={run ? ChevronLeftIcon : ChevronUpIcon}
            onClick={() => onStep(-1)}
          />
          <IconAction
            label="Next"
            shortcut="J"
            icon={run ? ChevronRightIcon : ChevronDownIcon}
            onClick={() => onStep(1)}
          />
        </>
      }
      footer={foot}
    >
      {children}
    </Panel>
  )
}

/**
 * A card's actions. What changes context goes through the send state: offline it waits, and with
 * ?state=failed the first try fails and says so, with Try again. Opening the review just navigates.
 */
function useActions(card: InboxCard, review?: Review) {
  const me = useMe()
  const online = useOnline()
  const decide = React.useContext(Decide)
  const write = useWrite()
  const run = (d: Decision) => decide(card, d)
  const primary = () => {
    // A suggestion to archive its sender took back closes here: nothing changes for agents.
    if (closesInPane(review))
      return run({
        outcome: 'Closed',
        message: `Closed “${review!.title}”`,
        description: 'Nothing changes: the context item stays live.',
        send: () => write('closeReview', { id: review!.id }),
      })
    switch (card.type) {
      case 'suggestion':
        return openFromList(`/inbox/${card.id}/review`)
      case 'gap':
        // A draft waits: the same review as any suggestion. With none yet, the editor opens on the
        // scope, for this card, with writing help asking what happened: publishing what is
        // written there closes it.
        return card.gap?.draft
          ? openFromList(`/inbox/${card.id}/review`)
          : navigate('/context/new', {
              gap: card.id,
              metric: card.gap?.scope[0],
              about: card.gap?.scope[1],
              from: 'inbox',
            })
      case 'flag':
        // A report that names no context item has one thing to decide.
        return card.factId ? openDock('context', card.factId, { flag: card.id }) : notAProblem()
      case 'look':
        return navigate(`/observability/quality?domain=${card.domain}`)
      case 'alert':
        return navigate(card.alert!.href)
      case 'check':
        return run({
          outcome: 'Checked',
          // About a family that was split, it is kept for each of its metrics.
          ...(card.splitInto
            ? {
                message: card.primary.replace(/^Keep/, 'Kept'),
                description: `It is about ${andList(card.splitInto)} now, and no longer due.`,
              }
            : {
                message: 'Checked: still true',
                description: 'It comes back when it needs a recheck.',
              }),
          patch: {
            status: 'Live',
            outOfDate: undefined,
            checkedBy: me.name,
            checkedOn: '22 Oct 2026',
          },
        })
    }
  }
  function notAProblem() {
    run({
      outcome: 'Not a problem',
      message: 'Report closed',
      description: 'The context item stays as it is.',
    })
  }
  const secondary: Record<string, () => void> = {
    'Not something we write down': () =>
      run({
        outcome: 'Closed',
        message: 'Closed',
        description: 'Agents keep saying honestly that nothing is written down.',
      }),
    'Not a problem': notAProblem,
    // The item's editor, with writing help asking what changed since it was checked.
    [UPDATE_IT]: () => navigate(`/context/${card.factId}/edit`, { from: 'inbox' }),
    Archive: () =>
      run({
        outcome: 'Archived',
        message: 'Archived',
        description: 'Agents stop getting it from the next question.',
        patch: { status: 'Archived' },
      }),
  }
  // Ask someone who knows: the link is made, then copied as the service answers. Footnote sends
  // nothing; the owner pastes it where the company talks.
  secondary[ASK_SOMEONE] = () => {
    const link = new Promise<string>((resolve, reject) => {
      write('copyQuestionLink', { card: card.id }, ({ id }) =>
        resolve(appUrl(questionPath(id))),
      ).catch(reject)
    })
    copyLater(link).then(
      // A link to this computer itself opens for nobody else: said, before it is sent.
      () => toast('Link copied', { description: askSomeoneCopied(window.location.origin) }),
      // The service's refusal, or the browser's when it would not copy, says what to do.
      (error: Error) => toast.error("Couldn't copy the link", { description: error.message }),
    )
  }
  // Only what writes needs the connection; Review and Edit only open a page.
  const writes =
    card.type === 'check' || (card.type === 'flag' && !card.factId) || closesInPane(review)
  return { primary, secondary, online, writes }
}

/**
 * Copies words the service is still making: a browser keeps the press that asked for them as the
 * reason to copy, which a write after the answer would have lost.
 */
const copyLater = (text: Promise<string>) =>
  navigator.clipboard.write([
    new ClipboardItem({ 'text/plain': text.then((t) => new Blob([t], { type: 'text/plain' })) }),
  ])

/**
 * The card's link once copied, and what people answered there (asked-on.tsx): loaded only for a
 * card with a link, handed what it uses of the Inbox, so the first load is split no further.
 */
const AskedOn = React.lazy(() => import('@/components/footnote/asked-on'))
const runParts = {
  Panel,
  ArrowLeftIcon,
  Button,
  Kbd,
  Tooltip,
  TooltipContent,
  TooltipTrigger,
  changeQuery,
  backToList,
  useListKeys,
}
const askedParts = { PersonAvatar, LinkIcon, midSentence }

/**
 * A decision on a card: what it is called, what the toast says, and what it changes on the item.
 * `send` writes it where a card's own decision is not the write, as closing a suggestion is.
 */
type Decision = {
  outcome: string
  message: string
  description?: string
  patch?: Partial<Fact>
  send?: () => Promise<{ undo: UndoOffer }>
}
const Decide = React.createContext<(card: InboxCard, d: Decision) => void>(() => {})

/**
 * Where a card came from, in one short line after its summary: who or what raised it, and when.
 * A suggestion's line is its sender's (Sender), and a report's its reporter's (ReportedBy), so
 * neither is here.
 */
function from(card: InboxCard) {
  const when = midSentence(card.when)
  const s = card.suggestion
  if (card.source) return `From ${card.source.tool}, ${card.source.folder}, ${when}`
  if (s)
    return s.agent ? `From ${s.agent}, with ${s.from}'s OK, ${when}` : `From ${s.from}, ${when}`
  // What agents asked says its own days, under the line: only a card people raised from Ask says so.
  if (card.gap)
    return card.gap.times === 0 && card.gap.told
      ? `From Ask, where someone found nothing, ${when}`
      : undefined
  if (card.look || card.alert)
    return `Raised by ${card.alert ? `the alert rule ${card.alert.name}` : 'an alert'}, ${when}`
  return `Due ${when}, from an automatic check`
}

function CardDetail({
  card,
  done,
  note,
  nav,
  next,
}: {
  card: InboxCard
  done?: Outcome
  note?: MentionNote
  nav: PaneNav
  next: () => void
}) {
  const reviews = useReviews()
  // A suggestion's pane is the quick view: what changes, and the decision that opens the full screen.
  const review = reviews.find((r) => r.id === card.id)
  const { primary, secondary, online, writes } = useActions(card, review)
  const me = useMe()
  const isMobile = useIsMobile()
  const admins = useAdminsSaid()
  // An alert whose page is in an admin's Settings, such as a tool that could not be read: anyone
  // else is told who looks into it, and has no button to a page that refuses them.
  const opens = !card.alert || mayOpenSettings(card.alert.href, me)
  // Opening a card in the quick view is reading it: its unread dot goes.
  const write = useWrite()
  const facts = useFacts()
  React.useEffect(() => {
    void write('markOpened', { ids: [card.id] })
    // Once per card opened.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [card.id])
  const waits = !online
  const fact = card.factId ? facts.find((f) => f.id === card.factId) : undefined
  const s = card.suggestion
  const changed = s?.changes.filter((c) => c.before !== c.after) ?? []
  const offline = !online && (writes || card.secondary.some((l) => l !== UPDATE_IT))
  const { next: beside, more } = splitSecondary(card.secondary)

  const foot = done ? (
    <div className="flex h-bar items-center gap-3 px-4 @md:pl-7">
      <p className="flex flex-1 items-center gap-2 text-sm text-muted-foreground">
        <CircleCheckIcon className="size-4" aria-hidden /> {done.label}, {midSentence(done.at)}.
      </p>
      {note && <MentionDone subject={note.subject} next={next} />}
    </div>
  ) : (
    <PaneFoot
      // Three controls at most, so the words stay beside them where the row holds both.
      fit
      follows={
        offline
          ? "Offline: changes wait until you're back."
          : opens
            ? follows(card, review, isMobile)
            : `An admin looks into it${admins}.`
      }
    >
      {beside && (
        <Button
          variant="outline"
          size="lg"
          disabled={beside !== UPDATE_IT && waits}
          onClick={() => secondary[beside]?.()}
        >
          {beside}
        </Button>
      )}
      {more.length > 0 && (
        <MoreActions
          labels={more}
          disabled={(label) => label !== UPDATE_IT && waits}
          onPick={(label) => secondary[label]?.()}
        />
      )}
      {opens && (
        <PrimaryAction disabled={writes && !online} onClick={primary}>
          {primaryLabel(card, review)}
        </PrimaryAction>
      )}
    </PaneFoot>
  )

  return (
    <InboxPanel label={card.title} nav={nav} foot={foot}>
      {review ? (
        <QuickHead
          r={review}
          state={paneState(card, review)}
          title={card.title}
          domain={card.domain}
          when={midSentence(card.when)}
        />
      ) : (
        <PaneHead
          state={paneState(card)}
          domain={card.domain}
          title={card.title}
          // A report's words are its reporter's, so they are quoted under their name, not the summary.
          summary={card.flag ? undefined : card.line}
          from={
            card.flag ? <ReportedBy flag={card.flag} when={midSentence(card.when)} /> : from(card)
          }
        />
      )}
      {/* J and K move between cards often: the next card is there at once. */}
      <div className="max-w-2xl px-4 pb-6 @md:px-7">
        {review ? (
          <>
            {note && <MentionBlock note={note} href={`/inbox/${card.id}/review`} />}
            {/* A withdrawal leads the body with the same words: the reply is not said twice. */}
            {!review.retire?.withdrawn && <NewReply id={card.id} />}
            <QuickReview
              r={review}
              asked={card.gap && <AskedAbout scope={card.gap.scope} times={card.gap.times} />}
            />
          </>
        ) : (
          // No answers to compare: the point and its decision, with the evidence folded (D's layout).
          <div className="flex flex-col gap-5 text-sm leading-relaxed text-pretty">
            <p className="text-muted-foreground">
              {card.detail}
              {card.flag &&
                (card.flag.via === 'Ask'
                  ? ' Only what was sent is kept: their words and the question.'
                  : ' Only the words it sent are kept, not the person it answered.')}
            </p>
            {card.flag?.question && <ReportedQuestion question={card.flag.question} />}
            {card.flag && <ReportedWords flag={card.flag} title={card.title} />}
            {card.changed && card.changed.length > 0 && (
              <React.Suspense fallback={null}>
                <ChangedDefinitions names={card.changed} />
              </React.Suspense>
            )}
            {card.asked && (
              <React.Suspense fallback={null}>
                <AskedOn asked={card.asked} parts={askedParts} />
              </React.Suspense>
            )}
            {card.look && <LookList ids={card.look.questions} />}
            {card.alert?.rule === 'disagree' && <AlertPair pair={card.alert.pair} />}
            {card.gap && <AskedHistory history={card.gap.history} />}
            <div className="border-b empty:hidden">
              {s && (
                <Fold title="What changes">
                  <div>
                    {(s.factId
                      ? changed
                      : s.changes.filter((c) =>
                          ['What agents should know', 'Where', 'When'].includes(c.label),
                        )
                    ).map((c) => (
                      <FieldDiff key={c.label} {...c} />
                    ))}
                  </div>
                </Fold>
              )}
              {s?.note && (
                <Fold title={`Why ${s.from} suggested it`}>
                  <blockquote className="border-l-2 pl-3 text-muted-foreground italic">
                    “{s.note}”
                  </blockquote>
                </Fold>
              )}
              {fact && card.type !== 'suggestion' && (
                // The way to the item's page shows here unless the card's decision is that way.
                <ItemFold
                  fact={fact}
                  link={primaryLabel(card, review) !== 'Open the context item'}
                  // A recheck and a report are about the item's words: they show at once.
                  defaultOpen={card.type === 'check' || card.type === 'flag'}
                />
              )}
            </div>
          </div>
        )}
      </div>
    </InboxPanel>
  )
}

/**
 * The question a report from Ask was sent about, as its sender asked it, and the way to ask it
 * again: Ask opens beside the Inbox with it typed in, not yet sent, as the owner, who may see more
 * than the sender did. The question goes to Ask in memory, never in the address.
 */
function ReportedQuestion({ question }: { question: string }) {
  return (
    <figure className="flex flex-col items-start gap-2">
      {/* Who asked is named once, above their words in the head. */}
      <figcaption className="font-medium">The question they asked</figcaption>
      <blockquote className="border-l-2 pl-3 text-pretty">{question}</blockquote>
      <Button variant="outline" className="mt-1" onClick={() => askInDock(question)}>
        <MessageSquareIcon data-icon="inline-start" />
        Try this question
      </Button>
    </figure>
  )
}

/**
 * The right words and the link a report from Ask was sent with, as its sender wrote them, and the
 * way to the suggestion the words became, while it waits for an owner.
 */
function ReportedWords({ flag, title }: { flag: NonNullable<InboxCard['flag']>; title: string }) {
  const link = safeHref(flag.link ?? null)
  if (!flag.correction && !link) return null
  return (
    <div className="flex flex-col items-start gap-2">
      {flag.correction && (
        <figure className="flex flex-col gap-2">
          <figcaption className="font-medium">The words they suggest</figcaption>
          <blockquote className="border-l-2 pl-3 text-pretty">{flag.correction}</blockquote>
        </figure>
      )}
      {link && (
        <p>
          <span className="font-medium">Link they sent:</span>{' '}
          <a
            href={link}
            target="_blank"
            rel="noreferrer"
            className="break-all text-primary underline-offset-4 hover:underline"
          >
            {link.replace(/^https?:\/\//, '')}
            <span className="sr-only"> (opens in a new tab)</span>
          </a>
        </p>
      )}
      {flag.suggestion && (
        <>
          <p className="text-muted-foreground">
            A suggestion on “{title}”. Ask and agents keep the item as it is until an owner
            publishes it.
          </p>
          <Button
            variant="outline"
            className="mt-1"
            onClick={() => navigate(`/inbox/${flag.suggestion}/review`)}
          >
            Review the suggestion
          </Button>
        </>
      )}
    </div>
  )
}

/**
 * The way to each definition that changed in its tool, beside a Needs a recheck card that says it
 * changed: opened beside the Inbox. Only the ones the person can read, which are in their
 * Definitions; a single one is "the definition", as the card's line names it.
 */
function ChangedDefinitions({ names }: { names: readonly string[] }) {
  const definitions = useDefinitions()
  const shown = [...new Set(names)].filter((n) => definitions.some((d) => d.name === n))
  if (!shown.length) return null
  return (
    <div className="flex flex-wrap gap-2">
      {shown.map((name) => (
        <Button
          key={name}
          variant="outline"
          aria-label={`See the definition of ${name}`}
          onClick={() => openDock('def', name)}
        >
          <BookOpenIcon data-icon="inline-start" />
          {shown.length === 1 ? 'See the definition' : `See ${name}`}
        </Button>
      ))}
    </div>
  )
}

/** The saved questions an alert raised, each with what it answered and what it answers now. */
function LookList({ ids }: { ids: string[] }) {
  const all = useSavedQuestions()
  const qs = ids.map((id) => all.find((q) => q.id === id)).filter((q) => !!q)
  return (
    <ul className="flex flex-col border-y">
      {qs.map((q) => (
        <li key={q.id} className="flex gap-2.5 border-b py-3 last:border-b-0">
          <ResultIcon result={q.result} className="mt-0.5" />
          <div className="min-w-0">
            <p className="font-medium">{q.question}</p>
            <p className="text-muted-foreground">{q.why}</p>
          </div>
        </li>
      ))}
    </ul>
  )
}

/** Who mentioned you, when, and what they wrote, with the way to the thread. */
function MentionBlock({
  note,
  href,
  link = 'Read the comments',
}: {
  note: MentionNote
  href?: string
  link?: string
}) {
  return (
    <div className="mb-5 flex flex-col gap-1.5 border-l-2 border-primary/60 py-0.5 pl-3 text-sm">
      <p className="flex items-center gap-1.5 font-medium">
        <AtSignIcon className="size-3.5" aria-hidden />
        {note.from} mentioned you, {midSentence(note.when)}
      </p>
      <p className="line-clamp-3 text-pretty text-muted-foreground">{note.excerpt}</p>
      {href && (
        <a href={href} className="w-fit text-primary underline-offset-4 hover:underline">
          {link}
        </a>
      )}
    </div>
  )
}

/** Clears a mention from Needs you; the comment itself stays. */
function MentionDone({ subject, next }: { subject: Subject; next: () => void }) {
  const commentActions = useCommentActions()
  return (
    <PrimaryAction
      onClick={() => {
        void commentActions.seenMention(subject)
        toast('Done', { description: 'The comment stays in the comments.' })
        next()
      }}
    >
      Done
    </PrimaryAction>
  )
}

const CommentBox = React.lazy(() =>
  import('@/components/templates/comment-box').then((m) => ({ default: m.CommentBox })),
)

/** The thread itself, to read and answer without leaving the Inbox. */
function Thread({ subject, domain }: { subject: Subject; domain: DomainId }) {
  const me = useMe()
  const domains = useDomains()
  return (
    <React.Suspense fallback={null}>
      <CommentBox
        subject={subject}
        me={me.name}
        owners={domains[domain]?.owners ?? []}
        className="border-t pt-5"
      />
    </React.Suspense>
  )
}

/** When, in the middle of a sentence: "on 3 Nov 2026", "today, 09:12". */
const dayWhen = (when: string) => (/^\d/.test(when) ? `on ${when}` : midSentence(when))

function WaitingDetail({
  item,
  note,
  nav,
  next,
}: {
  item: Waiting
  note?: MentionNote
  nav: PaneNav
  next: () => void
}) {
  const returned = item.returned
  const closed = item.closed
  const write = useWrite()
  return (
    <InboxPanel
      label={item.title}
      nav={nav}
      foot={
        closed ? (
          // Read once: Done takes it out of Needs me, and it stays under All for two weeks.
          <PaneFoot follows="It stays under All for two weeks.">
            <PrimaryAction
              onClick={() => {
                void write('markOpened', { ids: [item.id] })
                if (note) void write('markMentionSeen', { subject: note.subject })
                next()
              }}
            >
              Done
            </PrimaryAction>
          </PaneFoot>
        ) : returned ? (
          // Its words open in the editor; sending them again puts it back with the owners.
          <PaneFoot follows="It waits on the owners again once you send it.">
            <PrimaryAction keyHint={false} onClick={() => navigate(`/context/${item.card}/edit`)}>
              Edit and send again
            </PrimaryAction>
          </PaneFoot>
        ) : (
          note && (
            <PaneFoot>
              <MentionDone subject={note.subject} next={next} />
            </PaneFoot>
          )
        )
      }
    >
      <PaneHead
        state={
          closed
            ? { label: 'Closed', icon: 'closed', tone: 'neutral' }
            : returned
              ? { label: 'Returned', icon: 'returned', tone: 'warn' }
              : { label: 'Waiting on others', icon: 'waiting', tone: 'neutral' }
        }
        domain={item.domain}
        title={item.title}
        summary={
          closed
            ? `${closed.by} closed it with the reason below. It won't be published, so agents never get it.`
            : returned
              ? `${returned.by} returned it with a note, in the comments below. Edit it and send it again.`
              : `Waiting for ${item.waitingFor}. You'll see here when it is published or returned.`
        }
        from={`Your suggestion, ${closed ? `closed ${dayWhen(closed.when)}` : returned ? `returned ${dayWhen(returned.when)}` : `sent ${item.sent.toLowerCase() === 'today' ? 'today' : `on ${item.sent}`}`}`}
      />
      <div className="flex max-w-2xl flex-col gap-4 px-4 pb-6 text-sm @md:px-7">
        {closed && (
          <section aria-label="Why it was closed" className="flex flex-col gap-1">
            <h3 className="font-medium">Closed by {closed.by}</h3>
            <blockquote className="border-l-2 pl-3 text-pretty text-muted-foreground">
              {closed.reason}
            </blockquote>
          </section>
        )}
        {note && <MentionBlock note={note} />}
        <Thread subject={`review:${item.card}`} domain={item.domain} />
      </div>
    </InboxPanel>
  )
}

/** A mention on something that isn't in your Inbox otherwise: someone else's context item or suggestion. */
function MentionDetail({
  subject,
  title,
  note,
  nav,
  next,
}: {
  subject: Subject
  title: string
  note: MentionNote
  nav: PaneNav
  next: () => void
}) {
  const [kind, id] = subject.split(':')
  const facts = useFacts()
  const domains = useDomains()
  const { cards } = useInbox()
  const fact = kind === 'context' ? facts.find((f) => f.id === id) : undefined
  const domain = subjectDomain(subject, facts, cards) ?? 'sales'
  return (
    <InboxPanel
      label={title}
      nav={nav}
      foot={
        <PaneFoot follows="Reply to the comment, or mark it done">
          <MentionDone subject={note.subject} next={next} />
        </PaneFoot>
      }
    >
      <PaneHead
        state={{ label: 'Mentioned you', icon: 'mention', tone: 'neutral' }}
        domain={domain}
        title={title}
        from={`A comment on ${fact ? 'a context item' : 'a suggestion'} in ${domains[domain]?.name}`}
      />
      <div className="flex max-w-2xl flex-col gap-4 px-4 pb-6 text-sm @md:px-7">
        <MentionBlock
          note={note}
          href={fact ? `/context/${fact.id}` : undefined}
          link="Open the context item"
        />
        <Thread subject={subject} domain={domain} />
      </div>
    </InboxPanel>
  )
}

/** The names a read made, in the Inbox's pane: the one card that publishes them (FR-141). */
function NamesDetail({ card, nav, next }: { card: InboxCard; nav: PaneNav; next: () => void }) {
  const write = useWrite()
  const { query } = useRoute()
  const show = query.get('show')
  React.useEffect(() => {
    void write('markOpened', { ids: [card.id] })
    // Once per card opened.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [card.id])
  return (
    <React.Suspense fallback={<ListSkeleton />}>
      <NamesReview
        onFinished={next}
        onOpenFamily={(key) => openFromRow('family', key)}
        show={show === 'families' || show === 'names' ? show : undefined}
        onShow={(next) => setQuery({ show: next })}
        frame={(body, foot) => (
          <InboxPanel label={card.title} nav={nav} foot={foot}>
            {body}
          </InboxPanel>
        )}
      />
    </React.Suspense>
  )
}

/** The person's own drafts that wait for them, in the Inbox's pane: one card publishes them all (FR-139). */
function DraftsDetail({ card, nav, next }: { card: InboxCard; nav: PaneNav; next: () => void }) {
  const write = useWrite()
  React.useEffect(() => {
    void write('markOpened', { ids: [card.id] })
    // Once per card opened.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [card.id])
  return (
    <React.Suspense fallback={<ListSkeleton />}>
      <DraftsReview
        card={card}
        onFinished={next}
        frame={(body, foot, reading) => (
          <InboxPanel
            label={card.title}
            nav={reading ? { ...reading, fade: false } : nav}
            foot={foot}
          >
            {body}
          </InboxPanel>
        )}
      />
    </React.Suspense>
  )
}

/* ---------- setup and all done ---------- */

/**
 * What agents asked this week, in counts only: the quiet sign that it is working. The week is the
 * last 7 full days, so on the day an agent first asks, the line says it asked today. It counts the
 * whole workspace, whoever reads it, and says so.
 */
function WeekLine() {
  const { week } = useInbox()
  if (week.asked === 0)
    return week.askedToday ? (
      <>Across the workspace, agents asked today, for the first time this week.</>
    ) : (
      <>Across the workspace, agents asked nothing this week.</>
    )
  // As Ask's Asked this week says it: a floor when the total would give a small count away.
  if (week.asked === null)
    return week.askedAtLeast >= 5 ? (
      <>Across the workspace, agents asked {week.askedAtLeast}+ times this week.</>
    ) : (
      <>Across the workspace, agents asked fewer than 5 times this week.</>
    )
  if (week.found === null || week.nothing === null)
    return <>Across the workspace, agents asked {week.asked} times this week.</>
  const most = week.mostAbout ? `, most about ${week.mostAbout}` : ''
  return (
    <>
      <span className="max-sm:hidden">
        Across the workspace, agents asked {week.asked} times this week. {week.found} found
        something written down; {week.nothing} found nothing written down{most}.
      </span>
      <span className="sm:hidden">
        Across the workspace, agents asked {week.asked} times this week; {week.nothing} found
        nothing written down.
      </span>
    </>
  )
}

function AllDone({
  waitingCount,
  arrive,
  onShown,
}: {
  waitingCount: number
  arrive: boolean
  onShown: () => void
}) {
  React.useEffect(onShown, [onShown])
  return (
    <Empty className="done-arrive py-10" data-arrive={arrive || undefined}>
      <EmptyHeader>
        <EmptyMedia variant="icon">
          <CircleCheckIcon />
        </EmptyMedia>
        <EmptyTitle>Nothing needs you</EmptyTitle>
        <EmptyDescription className="text-xs">
          No new suggestion, report or unanswered question waits for you.
          {waitingCount > 0 &&
            ` ${waitingCount === 1 ? 'One suggestion of yours is' : `${waitingCount} of yours are`} waiting on others, under All.`}
        </EmptyDescription>
      </EmptyHeader>
      <EmptyContent>
        <Button variant="outline" onClick={() => navigate('/ask')}>
          <MessageSquareIcon data-icon="inline-start" />
          Ask a question
        </Button>
      </EmptyContent>
    </Empty>
  )
}

/* ---------- the page ---------- */

export function InboxPage() {
  const load = useQuery(inboxPageQuery())
  const inbox = useInbox()
  const { install } = useSession()
  const write = useWrite()
  const undo = useUndo()
  const commentActions = useCommentActions()
  const { query } = useRoute()
  const isMobile = useIsMobile()
  const dock = useDock()
  // A decision shows at once, while it is saved; a failed save takes it back by itself.
  const [decided, addDecided] = React.useOptimistic(
    inbox.done,
    (done, d: { card: string; outcome: string }) => ({
      ...done,
      [d.card]: { label: d.outcome, at: 'Just now' },
    }),
  )
  const { needing, rows, waiting: mineWaiting } = useInboxRows(decided)
  const tab = query.get('tab') === 'all' ? 'all' : 'needs'
  const [search, setSearch] = React.useState('')
  // Clear all, and Shift and Esc: the search, and the chips of the view (lib/list-view.ts).
  const clearChips = () => void changeQuery(chipsTo([], query, INBOX_FIELD_KEYS))
  const clearAll = () => {
    setSearch('')
    clearChips()
  }
  const facts = useFacts()
  const domains = useDomains()
  const domainOf = (r: InboxRow) => rowDomain(r, facts, inbox.cards)
  // The last card leaving while the page is open ends on a calm "Nothing needs you"; a page that
  // opens already empty just shows it.
  const emptied = needing.length === 0
  const [wasEmptied, setWasEmptied] = React.useState(emptied)
  const [arrive, setArrive] = React.useState(false)
  if (emptied !== wasEmptied) {
    setWasEmptied(emptied)
    setArrive(emptied)
  }
  // Once shown, the entrance is spent. Cleared in a transition: an urgent render would drop the
  // in-flight optimistic decision and flip `emptied` back and forth.
  const onShown = React.useCallback(() => {
    React.startTransition(() => setArrive(false))
  }, [])

  // The tab's rows and the search's, before the chips: what the chips count.
  const listed = rows.filter((r) => {
    if (tab === 'needs' && !needs(r, inbox.opened)) return false
    const text = r.kind === 'card' ? `${r.card.title} ${r.card.line}` : rowTitle(r)
    return text.toLowerCase().includes(search.toLowerCase())
  })
  // As it comes, the list is in the order of need under its kinds. With a view in the address
  // (the chips that narrow it, Display's grouping, order and rows), it is shaped by the view's own
  // code, which waits for nothing: it was asked for with the page's.
  const viewed = VIEW_PARAMS.some((p) => query.has(p))
  const {
    chips,
    rows: shaped,
    sectionOf,
    days,
    outside,
    look,
  } = viewed
    ? React.use(inboxView).shape(listed, rows, query, {
        domainOf,
        domainName: (id) => domains[id]?.name,
        opened: inbox.opened,
        today: todayMs(),
      })
    : AS_IT_COMES(listed)
  useClearFilters(!!search || chips > 0, clearAll)
  const sectionKey = (r: InboxRow) => sectionOf(r).key
  const visible =
    tab === 'needs'
      ? [...new Set(shaped.map(sectionKey))].flatMap((key) => {
          const rs = shaped.filter((r) => sectionKey(r) === key)
          return [...rs.filter((r) => !isQuietGap(r)), ...rs.filter(isQuietGap)]
        })
      : shaped
  // Groups fold by hand; a long run of checks starts folded, unless a link points into it. A
  // search shows every match. A list with no grouping has no header to fold.
  const [byHand, setByHand] = React.useState<Partial<Record<string, boolean>>>({})
  const linked = rows.find((r) => rowId(r) === query.get('card'))
  const linkedGroup = linked && sectionKey(linked)
  const sections = [...new Map(visible.map((r) => [sectionKey(r), sectionOf(r)])).values()]
  const sizes = countBy(visible, sectionKey)
  const folded = new Set(
    sections
      .filter(({ key, group }) => {
        const count = sizes.get(key) ?? 0
        const kept = !!group && !(search || linkedGroup === key) && startsFolded(group, count)
        return key && count && (byHand[key] ?? kept)
      })
      .map((s) => s.key),
  )
  const toggleFold = (g: string) => setByHand((b) => ({ ...b, [g]: !folded.has(g) }))
  // What the list holds past its folds, and so what J and K, the pane's arrows and the card after a
  // decision walk through. A group shows its first few; the walk draws the rest as it reaches them.
  const shown = visible.filter((r) => !folded.has(sectionKey(r)))
  // Going through the cards one by one (?run=) is its own lazy module, which owns the card on show;
  // the list is not drawn meanwhile.
  const runToken = query.get('run') ?? undefined
  // ?card=none is the cleared selection (Esc): the pane says so instead of opening the first card.
  const cleared = query.get('card') === 'none'
  const selectedId = runToken
    ? undefined
    : cleared
      ? undefined
      : (query.get('card') ?? (isMobile ? undefined : shown[0] && rowId(shown[0])))
  const selected = rows.find((r) => rowId(r) === selectedId)
  // Each group shows its first six and a Show more, so a long group never buries the next; a search
  // shows every match. The card on show is always drawn, however far down its group it is.
  const [more, setMore] = React.useState<Partial<Record<string, number>>>({})
  // On Needs me, a gap nobody asked about this week sits behind one quiet line at the end of its
  // group; All lists it as any other.
  const quiet = countBy(tab === 'needs' ? visible.filter(isQuietGap) : [], sectionKey)
  const first = (g: string) => {
    const count = sizes.get(g) ?? 0
    return Math.min(firstShown(count, !!g), count - (quiet.get(g) ?? 0))
  }
  const limit = (g: string) => (search ? Infinity : (more[g] ?? first(g)))
  const place = selectedId ? placeInGroup(shown, selectedId, sectionKey) : undefined
  if (place && place.n > limit(place.group)) {
    const to = noLoneRow(sizes.get(place.group) ?? 0, place.n)
    setMore((m) => ({ ...m, [place.group]: to }))
  }
  const { drawn, hidden } = cutGroups(shown, limit, sectionKey)
  const showMore = (g: string) =>
    setMore((m) => {
      const count = sizes.get(g) ?? 0
      const shown = m[g] ?? first(g)
      // The quiet line shows the gaps behind it all at once.
      const onlyQuiet = count - shown <= (quiet.get(g) ?? 0)
      return { ...m, [g]: onlyQuiet ? count : shownAfterMore(count, shown) }
    })
  // How the card on show was picked: a pointer pick or a decision fades its body in, a key does not.
  const [picked, setPicked] = React.useState<{ id?: string; fade: boolean; key?: boolean }>({
    fade: false,
  })
  const frameRef = React.useRef<HTMLDivElement>(null)
  const paneRef = React.useRef<HTMLDivElement>(null)
  const listRef = React.useRef<HTMLUListElement>(null)
  const primary = () => frameRef.current?.querySelector<HTMLButtonElement>('button[data-primary]')
  const rowButton = (id: string) =>
    listRef.current?.querySelector<HTMLElement>(`[data-row-open="${CSS.escape(id)}"]`)
  // The card on show, in the address. On a wide screen the pane follows the cursor, so a pick takes
  // the place of the address and Back leaves the Inbox in one press. On a phone a card opens over
  // the list as a page of its own: Back, or the card's back arrow, returns to the list.
  const show = (card: string | undefined, extra?: Record<string, string | undefined>) => {
    const changes = { card, draft: undefined, ...extra }
    const all = { ...Object.fromEntries(query), ...changes }
    if (isMobile && card && !selectedId) openFromList('/inbox', all)
    else if (isMobile && !card && selectedId) backToList('/inbox', all, { replace: true })
    else void changeQuery(changes, { replace: true })
  }
  // Enter on a row opens the card and moves the focus to the pane's one decision, or with none
  // there keeps it on the row.
  const select = (id?: string, pointer = false, key = false) => {
    // On a phone the whole card slides in; its body does not fade on top of that.
    setPicked({ id, fade: pointer && !isMobile, key })
    show(id ?? (isMobile ? undefined : 'none'))
  }
  React.useEffect(() => {
    if (picked.key && picked.id && picked.id === selectedId)
      (primary() ?? rowButton(picked.id))?.focus()
  }, [picked, selectedId])
  // The card Esc put away, or the run left on: its row takes the focus once the list shows, so the
  // place is kept.
  const putAway = React.useRef<string | undefined>(undefined)
  React.useEffect(() => {
    const id = putAway.current
    if (!id || runToken || (selectedId && selectedId !== id)) return
    putAway.current = undefined
    rowButton(id)?.focus({ preventScroll: true })
  }, [selectedId, runToken])
  const ids = runToken ? [] : shown.map(rowId)
  const online = useOnline()
  // Ticking, Shift and a click, and Cmd and A take the rows drawn: what the person sees.
  const sel = useSelection(drawn.map(rowId), { scope: listRef })
  // A key that walks past a group's first few draws the row, then hands it over to be focused.
  const asked = React.useRef<{ id: string; then: (row: HTMLElement) => void }>(undefined)
  const rowItem = (id: string) =>
    listRef.current?.querySelector<HTMLElement>(`[data-row="${CSS.escape(id)}"]`)
  React.useLayoutEffect(() => {
    const want = asked.current
    const row = want && rowItem(want.id)
    if (!want || !row) return
    asked.current = undefined
    want.then(row)
  })
  const reveal = (id: string, then: (row: HTMLElement) => void) => {
    const row = rowItem(id)
    if (row) return then(row)
    asked.current = { id, then }
    const p = placeInGroup(shown, id, sectionKey)
    if (p) {
      const to = noLoneRow(sizes.get(p.group) ?? 0, p.n)
      setMore((m) => ({ ...m, [p.group]: Math.max(m[p.group] ?? first(p.group), to) }))
    }
  }
  // Ticked rows, read: the dot goes, and a mention or a new reply is marked seen.
  const markRead = () => {
    const picked = rows.filter((r) => sel.isSelected(rowId(r)))
    for (const r of picked) {
      if (r.kind === 'card') {
        void write('markOpened', { ids: [r.card.id] })
        void commentActions.seen(`review:${r.card.id}`)
      }
      if (r.kind === 'waiting' && r.item.closed) void write('markOpened', { ids: [r.item.id] })
      if (r.note) void commentActions.seenMention(r.note.subject)
    }
    toast(`Marked ${picked.length} as read`)
    sel.clear()
  }
  // What J and K step through: the list on show.
  const step = (d: 1 | -1) => {
    const i = ids.indexOf(selectedId ?? '')
    // With nothing selected, either key opens the first card.
    const nextId = i < 0 ? ids[0] : ids[Math.min(ids.length - 1, Math.max(0, i + d))]
    if (nextId) select(nextId)
  }
  // After acting on a card, move to the next one down the list on screen that needs you: a search
  // or a fold keeps the walk inside what the person sees.
  const next = () => {
    const id = nextInList(ids, selectedId, new Set(needing.map(rowId)))
    setPicked({ id, fade: true })
    show(id, { dock: undefined })
  }

  // Go through (W): a run over what the list shows under Needs me, in its order, folded groups too.
  const runnable = tab === 'needs' ? visible.map(rowId) : []
  const runLabel = search
    ? `Needs me, matching “${search}”`
    : chips
      ? `Needs me, with ${chips === 1 ? 'a filter' : `${chips} filters`}`
      : 'Needs me'
  const goThrough = (cards: string[], label: string) =>
    void import('@/lib/inbox-run').then(({ keepRun, newRunToken }) => {
      const token = newRunToken()
      keepRun(token, { ids: cards, label })
      const changes = { run: token, card: cards[0], dock: undefined, draft: undefined }
      // A run is a step from the list, so Back and Esc return to it; another run takes its place.
      if (runToken) void changeQuery(changes, { replace: true })
      else openFromList('/inbox', { ...Object.fromEntries(query), ...changes })
    })
  // The run was left on a card: its row takes the focus once the list shows, so the place is kept.
  const leftRun = (card: string | undefined) => {
    putAway.current = card
    setPicked({ id: isMobile ? undefined : card, fade: false })
  }
  const onPageKey = React.useEffectEvent((e: KeyboardEvent) => {
    if ((e.key !== 'w' && e.key !== 'W') || e.defaultPrevented || !pageKey(e)) return
    if (runToken || !runnable.length || install === 'new') return
    e.preventDefault()
    goThrough(runnable, runLabel)
  })
  React.useEffect(() => {
    window.addEventListener('keydown', onPageKey)
    return () => window.removeEventListener('keydown', onPageKey)
  }, [])

  // The page's list keys (lib/list.ts): J and K step through the cards, Enter on the card on show
  // presses its primary action. A draft open in its card's place takes J and K for its own drafts.
  useListKeys({
    list: runToken ? undefined : listRef,
    order: ids,
    reveal,
    current: selectedId,
    panel: paneRef,
    // Stepped from inside the pane, the next card's one decision takes the focus.
    onMove: (id, from) => select(id, false, from.panel),
    onOpen: sel.count ? undefined : () => primary()?.click(),
    // Esc clears the selection: on a phone the list comes back, on a wide screen the pane empties,
    // and the card's row keeps the focus. Ticked rows clear first, in the selection's own Esc. A
    // panel open in the card's place (a family opened from the Names card) takes its own Esc and
    // closes: the card comes back.
    onEscape: () => {
      if (!selected || sel.count) return false
      putAway.current = selectedId
      select(undefined)
      return true
    },
  })

  /**
   * A decision on a card, without a wait: the row goes now and the next card opens, with Undo;
   * the save runs behind it (it takes as long as a send, and with ?decide=fail or ?state=failed the
   * mock fails each card's first one), and if it fails the card comes back with Try again. Undo
   * then stays for as long as the service's answer says it takes it.
   */
  const decide = (card: InboxCard, d: Decision, advance: () => void) => {
    let undone = false
    let gone = false
    let saved: UndoOffer | undefined
    advance()
    // Pressed as the save lands, this button can outlive the swap to the offer's own: take it
    // back now when the answer is in, else when it comes. Command and Z does the same.
    const takeBackWhenIn = () => {
      undone = true
      if (saved) void undo.takeBack(saved)
    }
    const said = toast(d.message, {
      description: d.description,
      duration: Infinity,
      action: { label: 'Undo', onClick: takeBackWhenIn },
      onDismiss: () => {
        gone = true
      },
    })
    const waiting = rememberSending('Still saving that decision', () => {
      toast.dismiss(said)
      takeBackWhenIn()
    })
    void leaveThen(card.id, () =>
      React.startTransition(async () => {
        addDecided({ card: card.id, outcome: d.outcome })
        try {
          const decided = d.send
            ? await d.send()
            : await write('decideCard', {
                card: card.id,
                outcome: d.outcome,
                patch: d.patch,
              })
          saved = decided.undo
          // Undo was pressed while it was being saved: it is taken back as soon as it is in.
          if (undone) {
            waiting.undone()
            await undo.takeBack(decided.undo)
          } else if (!gone)
            undo.offer(d.message, decided.undo, {
              id: said,
              description: d.description,
              sent: waiting,
            })
          // Its toast was closed: Command and Z still takes it back while the service holds it.
          else undo.remember(d.message, decided.undo, { sent: waiting })
        } catch {
          waiting.failed()
          toast.dismiss(said)
          if (undone) return
          toast.error("Couldn't save that decision", {
            description: 'Nothing changed. The card is back in the Inbox.',
            action: { label: 'Try again', onClick: () => decide(card, d, advance) },
          })
        }
      }),
    )
  }

  if (install === 'new')
    return (
      <React.Suspense fallback={null}>
        <Setup due={needing.filter((r) => groupOf(r) === 'check').length} />
      </React.Suspense>
    )

  const allDone = tab === 'needs' && needing.length === 0
  // Needs me and All: a filter, not navigation, so quiet words with counts.
  const showSwitch = (
    <TextSwitch
      label="Show"
      value={tab}
      onChange={(v) => setQuery({ tab: v === 'all' ? 'all' : undefined, card: undefined })}
      options={[
        { value: 'needs', label: 'Needs me', count: needing.length },
        { value: 'all', label: 'All', count: rows.length },
      ]}
    />
  )

  const back = isMobile ? () => select(undefined) : undefined
  // The place in the list as the tab counts it: folded groups are in it, so folding changes nothing.
  const at = visible.findIndex((r) => rowId(r) === selectedId)
  const nav: PaneNav = {
    onStep: step,
    onBack: back,
    fade: !!selectedId && picked.id === selectedId && picked.fade,
    position:
      at < 0
        ? undefined
        : `${at + 1} of ${visible.length} in ${tab === 'all' ? 'All' : 'Needs me'}`,
  }
  // The card's pane: in the list, the card selected; in a run, the card it shows, with its own way on.
  const detailOf = (selected: InboxRow | undefined, nav: PaneNav, next: () => void) =>
    selected ? (
      selected.kind === 'card' && selected.card.type === 'names' ? (
        <NamesDetail key={selected.card.id} card={selected.card} nav={nav} next={next} />
      ) : selected.kind === 'card' && selected.card.type === 'drafts' ? (
        <DraftsDetail key={selected.card.id} card={selected.card} nav={nav} next={next} />
      ) : selected.kind === 'card' ? (
        <CardDetail
          key={selected.card.id}
          card={selected.card}
          done={selected.done}
          note={selected.note}
          nav={nav}
          next={next}
        />
      ) : selected.kind === 'waiting' ? (
        <WaitingDetail
          key={selected.item.id}
          item={selected.item}
          note={selected.note}
          nav={nav}
          next={next}
        />
      ) : (
        <MentionDetail
          key={selected.subject}
          subject={selected.subject}
          title={selected.title}
          note={selected.note}
          nav={nav}
          next={next}
        />
      )
    ) : (
      <Cell className="h-full justify-center">
        <Empty>
          <EmptyHeader>
            <EmptyTitle>Nothing selected</EmptyTitle>
            <EmptyDescription className="text-xs">
              Pick a card on the left, or press J to open the first.
            </EmptyDescription>
          </EmptyHeader>
        </Empty>
      </Cell>
    )

  const pane = (
    <div ref={paneRef} data-pane className="h-full min-h-0">
      {detailOf(selected, nav, next)}
    </div>
  )
  const list = (
    <div className="flex h-full min-h-0 flex-col gap-0">
      <Cell className="h-full min-h-0 gap-0 py-0">
        <CardHeader className="border-b px-4 py-4 md:px-5">
          <CardTitle className="text-base @max-sm/card-header:col-span-full">
            {tab === 'all' ? 'Everything' : 'Needs you'}
          </CardTitle>
          {/* Both tabs' lines share one cell, the other one hidden, so the line is as tall as the
              longer of them and the bar under it stays where it is between Needs me and All. */}
          <CardDescription className="grid @max-sm/card-header:col-span-full">
            <p className={cn('col-start-1 row-start-1', tab === 'all' && 'invisible')}>
              <WeekLine />
            </p>
            <p className={cn('col-start-1 row-start-1', tab !== 'all' && 'invisible')}>
              Yours, waiting on others, and done.
            </p>
          </CardDescription>
          {/* Needs me and All, then Filter and Display: one bar under the introduction. Until
              Filter's code is in, the bar is the switch alone. */}
          <React.Suspense
            fallback={
              <div className="col-span-full mt-3 flex min-w-0 items-center">{showSwitch}</div>
            }
          >
            <InboxViewBar
              show={showSwitch}
              listed={listed}
              all={rows}
              domainOf={domainOf}
              domainName={(id) => domains[id]?.name}
              onSearch={setSearch}
              onClearAll={clearAll}
            />
          </React.Suspense>
          <form
            className="col-span-full mt-3 flex items-center gap-2"
            onSubmit={(e) => e.preventDefault()}
          >
            <div className="relative min-w-0 flex-1">
              {/* In the middle of the field at any height: under a finger the field is 44px. */}
              <SearchIcon
                className="absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground"
                aria-hidden
              />
              <Input
                placeholder="Search the Inbox"
                aria-label="Search the Inbox"
                {...FILTER_FIELD}
                className="pl-8"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>
            {/* One card at a time, over what the list shows: an outline, as the pane holds the decision. */}
            {runnable.length > 0 && (
              <Tooltip>
                <TooltipTrigger
                  render={
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => goThrough(runnable, runLabel)}
                    />
                  }
                >
                  <ChevronRightIcon data-icon="inline-start" />
                  Go through
                </TooltipTrigger>
                <TooltipContent>
                  One card at a time
                  <Kbd className="ml-1">W</Kbd>
                </TooltipContent>
              </Tooltip>
            )}
          </form>
        </CardHeader>
        {/* The rows take focus, not the box they scroll in: no stop without a ring. */}
        <div tabIndex={-1} className="@container min-h-0 flex-1 overflow-y-auto outline-none">
          {allDone ? (
            <AllDone waitingCount={mineWaiting.length} arrive={arrive} onShown={onShown} />
          ) : visible.length === 0 ? (
            chips ? (
              <React.Suspense fallback={null}>
                <ViewNote search={search} onClear={clearAll} />
              </React.Suspense>
            ) : (
              <p className="px-6 py-4 text-sm text-muted-foreground">No cards match “{search}”.</p>
            )
          ) : (
            <InboxList
              rows={visible}
              sectionOf={sectionOf}
              domainOf={domainOf}
              days={days}
              rowLook={look}
              folded={folded}
              onFold={toggleFold}
              search={search}
              drawn={new Set(drawn.map(rowId))}
              hidden={hidden}
              quiet={quiet}
              onMore={showMore}
              selected={selectedId}
              onSelect={select}
              sel={sel}
              list={listRef}
            />
          )}
          {/* A view only narrows: what needs the person past its filters is said, with the way to it. */}
          {outside > 0 && !allDone && (
            <React.Suspense fallback={null}>
              <ViewNote outside={outside} onClear={clearChips} />
            </React.Suspense>
          )}
          {/* Under what already waits: a card that needs the person comes first. */}
          {tab === 'needs' && !search && (
            <React.Suspense fallback={null}>
              <NextCard />
            </React.Suspense>
          )}
        </div>
        <BulkBar
          label="Selected cards"
          count={sel.count}
          onClear={sel.clear}
          note={
            online
              ? undefined
              : { text: "You're offline. Changes are off until you're back; nothing is lost." }
          }
        >
          <BulkButton
            reason={online ? undefined : "Off while you're offline. Nothing is lost."}
            onClick={markRead}
          >
            <MailOpenIcon />
            <span className="max-sm:sr-only">Mark as read</span>
          </BulkButton>
        </BulkBar>
      </Cell>
    </div>
  )

  // A run: the card on show where the list was, with what comes next beside it, or the run's end.
  const runPane = runToken && (
    <React.Suspense fallback={null}>
      <RunMode
        key={runToken}
        parts={runParts}
        query={query}
        isMobile={isMobile}
        dock={!!dock}
        token={runToken}
        rows={rows}
        needing={needing}
        renderCard={(card, runNav, runNext) => (
          <Decide.Provider value={(c, d) => decide(c, d, runNext)}>
            {detailOf(card, runNav, runNext)}
          </Decide.Provider>
        )}
        useRowIcon={useRowIcon}
        onLeave={leftRun}
        onAgain={goThrough}
      />
    </React.Suspense>
  )

  const panes = runPane ? (
    runPane
  ) : isMobile ? (
    <div
      key={selected ? 'card' : 'list'}
      className={cn('h-full min-h-0', selected ? 'dock-enter' : !allDone && 'dock-swap')}
    >
      {selected ? pane : list}
    </div>
  ) : allDone || dock ? (
    <div className="h-full min-h-0">{list}</div>
  ) : (
    <ResizablePanelGroup orientation="horizontal" id="inbox">
      <ResizablePanel id="inbox-list" defaultSize="42" minSize={320}>
        {list}
      </ResizablePanel>
      <ResizableHandle className="w-px bg-border" />
      <ResizablePanel id="inbox-detail" defaultSize="58" minSize={360}>
        {pane}
      </ResizablePanel>
    </ResizablePanelGroup>
  )

  return (
    <div className="flex h-full min-h-0 flex-col">
      <SiteHeader title="Inbox" icon={<InboxIcon />}>
        <Button
          variant="outline"
          size="icon"
          aria-label="Ask in the side panel"
          onClick={() => openDock('ask')}
        >
          <MessageSquareIcon />
        </Button>
      </SiteHeader>
      <DemoNote hidden={isMobile && !!(selected || runToken)} />
      {/* On a phone an open card is a screen of its own, edge to edge, not a box inside the frame. */}
      {/* Under a finger the list and the card are 44px controls; the header keeps its own size, as on every page. */}
      <div
        className={cn(
          '@container/main flex min-h-0 flex-1 flex-col',
          !(isMobile && (selected || runToken)) && 'p-4 md:p-6',
          TOUCH,
        )}
        ref={frameRef}
      >
        <div
          className={cn(
            'mx-auto flex h-full min-h-0 w-full max-w-wide flex-col gap-px',
            !(isMobile && (selected || runToken)) && 'bg-border p-px',
          )}
        >
          <div className="min-h-0 flex-1 bg-background">
            <Loadable what="the Inbox" skeleton={<ListSkeleton />} query={load}>
              <Decide.Provider value={(c, d) => decide(c, d, next)}>{panes}</Decide.Provider>
            </Loadable>
          </div>
        </div>
      </div>
    </div>
  )
}

/**
 * A Conflict alert's pair (FR-220): the two items its topic gets, compact, and the way to the
 * comparison. The alert carries the pair its topic gave when it was raised; its items find the row.
 */
function AlertPair({ pair: key }: { pair: string | undefined }) {
  const rows = useQuery(conflictsQuery('all')).data ?? []
  const row = pairOfKey(rows, key)
  const pair = useQuery({ ...conflictQuery(row?.key ?? ''), enabled: !!row }).data
  if (!row || !pair) return null
  return (
    <div className="flex flex-col gap-3">
      <ConflictPairCompact pair={pair} />
      <div>
        <Button onClick={() => openDock('conflict', pair.key)}>
          <ArrowLeftRightIcon data-icon="inline-start" />
          {row.canSettle ? 'Compare and decide' : 'Compare the two'}
        </Button>
      </div>
    </div>
  )
}
