import * as React from 'react'
import {
  BotIcon,
  CheckIcon,
  ChevronDownIcon,
  ChevronUpIcon,
  CircleCheckIcon,
  CircleDashedIcon,
  CircleIcon,
  EyeIcon,
  KeyboardIcon,
  ListIcon,
  LoaderCircleIcon,
  OctagonXIcon,
  TableIcon,
  TriangleAlertIcon,
  Undo2Icon,
} from '@/components/icons'
import { toast } from '@/lib/toast'
import { and, clip, cn, ended, midSentence } from '@/lib/utils'
import { Statement } from '@/components/footnote/conflict-pair'
import { NotToldLine } from '@/components/footnote/not-told'
import { comparePair, sharedWords, type Compared } from '@/lib/differing-words'
import { SIDE_BY_SIDE } from '@/lib/conflict'
import { ownersOf } from '@/model/people'
import type { Fact } from '@/model/items'
import { AgentAvatar, PersonAvatar, StateLine } from '@/components/footnote/bits'
import { KindLabel } from '@/components/footnote/review-parts'
import { ClaimCheck, InstructionWarning } from '@/components/footnote/review-page-parts'
import { ItemDocument } from '@/components/footnote/item-document'
import { Canvas, Paper } from '@/components/footnote/doc'
import { useQuery } from '@tanstack/react-query'
import { Mark } from '@/components/footnote/mark'
import { ToolLogo } from '@/components/footnote/tool-logo'
import { ResizableAside } from '@/components/resizable-aside'
import { Panel } from '@/components/footnote/panel'
import { SourcePassages } from '@/components/footnote/source-text'
import { SiteHeader } from '@/components/site-header'
import { DropdownMenuItem } from '@/components/ui/dropdown-menu'
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from '@/components/ui/breadcrumb'
import { lookOf } from '@/model/integrations'
import { Button } from '@/components/ui/button'
import { Kbd } from '@/components/ui/kbd'
import { Sheet, SheetContent, SheetHeader, SheetTitle } from '@/components/ui/sheet'
import { Textarea } from '@/components/ui/textarea'
import { DontPublishDialog } from '@/components/footnote/dont-publish-dialog'
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import type { JSONContent } from '@tiptap/core'
import { isTyping, pageKey } from '@/lib/keys'
import { open as openOverlay } from '@/lib/events'
import { useOnline, useSend } from '@/lib/send'
import type { UndoOffer } from '@/api/client'
import { isSignedOut, toApiError } from '@/api/errors'
import type { ReviewAction, ReviewActions } from '@domain/review-actions'
import { useReducedMotion } from '@/hooks/use-reduced-motion'
import { flushSync } from 'react-dom'
import { TOUCH } from '@/lib/touch'
import { changeWords, diffStats, lineDiff } from '@/lib/line-diff'
import {
  CompareBar,
  FieldsDiff,
  TextComparison,
  TextDiff,
  type SourceNotes,
} from '@/components/footnote/source-review'
import { compareCounts, missingWords } from '@/lib/review-compare'
import {
  goToThread,
  SourceThreadsSummary,
  useSourceNotes,
} from '@/components/footnote/source-threads'
import { placeFromKey } from '@/model/source-places'
import { fieldRows } from '@/model/review-fields'
import { useSideChoice } from '@/lib/side-panel'
import { Composer } from '@/components/templates/comment-box/composer'
import { CommentBox } from '@/components/templates/comment-box'
import { useCommentActions } from '@/lib/comments'
import { ChoiceMenu, TextSwitch, ViewToggle } from '@/components/footnote/switches'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { DRAFT_LABEL } from '@/model/ask'
import {
  itemPageQuery,
  useDriversTold,
  useInbox,
  useReviews,
  useSavedQuestions,
  useWrite,
} from '@/api/queries'
import { rememberSending, useHeld, useUndo, type Sending } from '@/lib/undo'
import { publishing, refusedWords, usePublishing } from '@/lib/publishing'
import { checkDraft, itemOfReview, savesQuestion } from '@/lib/saved-check'
import { SavedLine } from '@/components/obs/saved-line'
import {
  careLine,
  clashWords,
  isDriverReview,
  marks,
  moreItemsWords,
  readiness,
  type Relation,
  type Review,
} from '@/model/review'
import { useClashAnswers } from '@/lib/clash-answers'
import {
  decide,
  idle,
  reasonOf,
  sendingOf,
  writingReturn,
  type AskedAction,
  type DecisionEvent,
  type DecisionState,
} from '@/model/review-decision'
import {
  actionsOf,
  clashOutcome,
  draftItem,
  needsCare,
  publishedWords,
  readTime,
  relationTextOf,
} from '@/model/review-page'
import { useIsMobile } from '@/hooks/use-mobile'
import { backToList, navigate, pathNow, plainClick } from '@/lib/router'
import { useDomains, useFacts } from '@/lib/workspace'
import { useInboxRows } from '@/lib/inbox-rows'
import { useMe } from '@/lib/workspace'
import { NewValues, Summary } from '@/pages/review'
import { DriverLines } from '@/components/footnote/driver-lines'
import { TruncatedText } from '@/components/footnote/truncated'
import { useToastFloor } from '@/lib/toast-floor'
import { plainText } from '@/lib/mentions'
import { useWide } from '@/hooks/use-wide'

// The full-screen review, where you work: the queue of waiting suggestions on the left, the change
// in the middle, Try it and the decision on the right. It loads on its own when first opened.

/* ---------- the full screen ---------- */

/** About how long a title is in a toast, before it is cut at a whole word. */
const TOAST_TITLE = 40

/** The folded queue: a slim rail whose button opens it again, with how many are waiting. */
function QueueRail({ count, onShow }: { count: number; onShow: () => void }) {
  return (
    <div className="flex h-full flex-col items-center gap-1 pt-2">
      <Tooltip>
        <TooltipTrigger
          render={
            <Button
              variant="ghost"
              size="icon-lg"
              aria-label={`Show waiting suggestions, ${count} waiting`}
              onClick={onShow}
            />
          }
        >
          <ListIcon />
        </TooltipTrigger>
        <TooltipContent side="right">Show waiting suggestions</TooltipContent>
      </Tooltip>
      <span aria-hidden className="text-xs text-muted-foreground tabular-nums">
        {count}
      </span>
    </div>
  )
}

/**
 * The queue of waiting suggestions, grouped by who sent them. A row says how its decision went:
 * Publishing while the service decides a Publish the review moved on from, then the Inbox's word
 * for it (Published), or Not published with the service's reason.
 */
function Queue({ current, onPick }: { current: string; onPick: (id: string) => void }) {
  const state = useInbox()
  const reviews = useReviews()
  const write = useWrite()
  const sent = usePublishing()
  const senders = [...new Set(reviews.map((r) => r.from))]
  // Only what the owner has read: publishing signs their name on it.
  // Only what needs no look of its own: no claim, overlap, retirement, unchecked value or new link.
  const ready = reviews.filter((r) => !state.done[r.id] && readiness(r).bulk)
  const read = ready.filter((r) => state.reviewed[r.id])
  const apart = reviews.filter((r) => !state.done[r.id] && !readiness(r).bulk).length
  const opened = ready.filter((r) => state.opened[r.id] && !state.reviewed[r.id])
  return (
    <div className="flex h-full min-h-0 flex-col">
      <nav aria-label="Waiting suggestions" className="min-h-0 flex-1 overflow-y-auto px-2 py-3">
        {senders.map((from) => {
          const items = reviews.filter((r) => r.from === from)
          const head = items[0]!
          const agent = head.agent
          return (
            <section key={from} className="pb-3">
              <h2 className="flex items-center gap-2 px-2 pb-1.5 text-xs font-medium text-muted-foreground">
                {head.synced ? (
                  <ToolLogo c={lookOf(head.synced.connector)} size="sm" />
                ) : head.drafted ? (
                  <span
                    aria-hidden
                    className="flex size-5 shrink-0 items-center justify-center rounded-full border border-dashed border-muted-foreground/60"
                  >
                    <CircleDashedIcon className="size-3" />
                  </span>
                ) : (
                  <PersonAvatar name={from} size={20} />
                )}
                <span className="truncate">
                  {from}
                  {agent ? ', via an agent' : ''}
                </span>
                <span className="ml-auto tabular-nums">{items.length}</span>
              </h2>
              <ul className="flex flex-col gap-px">
                {items.map((r) => {
                  const done = state.done[r.id]
                  const ahead = done ? undefined : sent[r.id]
                  const refused = ahead?.state === 'refused' ? ahead : null
                  const care = needsCare(r)
                  const wasRead = state.reviewed[r.id]
                  const on = r.id === current
                  const said = done
                    ? done.label
                    : ahead?.state === 'publishing'
                      ? 'Publishing…'
                      : refused
                        ? 'Not published'
                        : null
                  return (
                    <li key={r.id}>
                      <button
                        type="button"
                        aria-current={on ? 'true' : undefined}
                        onClick={() => onPick(r.id)}
                        className={cn(
                          'flex w-full flex-wrap items-center gap-x-2 rounded-md px-2 py-1.5 text-left text-sm outline-none hover:bg-muted/60 focus-visible:ring-3 focus-visible:ring-ring/50',
                          on && 'bg-muted shadow-hairline',
                          (done || ahead?.state === 'publishing') && 'text-muted-foreground',
                        )}
                      >
                        <span className="flex h-5 shrink-0 items-center">
                          {done ? (
                            <CheckIcon aria-hidden className="size-3.5 shrink-0" />
                          ) : ahead?.state === 'publishing' ? (
                            <LoaderCircleIcon
                              aria-hidden
                              className="size-3.5 shrink-0 animate-spin"
                            />
                          ) : refused ? (
                            <OctagonXIcon
                              aria-hidden
                              className="size-3.5 shrink-0 text-destructive"
                            />
                          ) : care ? (
                            <TriangleAlertIcon
                              aria-label={careLine(r) ?? 'Needs care'}
                              className="size-3.5 shrink-0 text-caution"
                            />
                          ) : on ? (
                            <CircleIcon
                              aria-label="You are here"
                              className="size-3.5 shrink-0 fill-primary text-primary"
                            />
                          ) : wasRead ? (
                            <CircleCheckIcon
                              aria-label="Read"
                              className="size-3.5 shrink-0 text-muted-foreground"
                            />
                          ) : (
                            <CircleIcon
                              aria-hidden
                              className="size-3.5 shrink-0 text-muted-foreground"
                            />
                          )}
                        </span>
                        <TruncatedText text={r.title} className="min-w-0 flex-1 basis-0" />
                        {said && (
                          <span
                            className={cn(
                              'shrink-0 text-xs leading-5',
                              refused ? 'text-destructive' : 'text-muted-foreground',
                            )}
                          >
                            {said}
                          </span>
                        )}
                        {/* Why it was refused, on its own line under the title, in the service's words. */}
                        {refused && (
                          <span className="basis-full pl-5.5 text-xs text-pretty text-muted-foreground">
                            {refusedWords(refused)}
                          </span>
                        )}
                      </button>
                    </li>
                  )
                })}
              </ul>
            </section>
          )
        })}
      </nav>
      <div className="flex min-h-bar shrink-0 flex-col justify-center gap-1 border-t px-3 py-2">
        {/* Opened but not yet counted: the reviewer can say they read them, all at once. */}
        {opened.length > 0 && (
          <button
            type="button"
            onClick={() => opened.forEach((r) => void write('markReviewed', { id: r.id }))}
            className="inline-flex min-h-7 items-center self-center rounded-sm px-1 text-xs text-muted-foreground underline decoration-muted-foreground/40 underline-offset-4 outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50"
          >
            Mark the {opened.length} I've opened as read
          </button>
        )}
        <PublishReady items={read} unread={ready.length - read.length} apart={apart} />
      </div>
    </div>
  )
}

/**
 * "Publish the 3 you've read": only suggestions the owner has read here (the whole change on
 * screen for a few seconds, or marked read), never one that needs care, nor a retirement, so
 * "Checked by" stays true for every one of them. It lists them before it publishes, and Undo puts
 * all of them back.
 */
function PublishReady({
  items,
  unread,
  apart,
}: {
  items: Review[]
  unread: number
  apart: number
}) {
  const write = useWrite()
  const undo = useUndo()
  const [confirm, setConfirm] = React.useState(false)
  const sender = useSend()
  const n = items.length
  // Each one is published as a single Publish would, and Undo takes back exactly these, whatever else happened since.
  const publishAll = async () => {
    const published = await write('publishReviews', { ids: items.map((r) => r.id) })
    setConfirm(false)
    undo.offer(`Published ${n}`, published.undo, {
      description:
        "Agents get them from the next question. The ones you haven't read are still waiting.",
      undone: { title: `Back: ${n} waiting again`, description: 'Nothing was published.' },
    })
  }
  const button = (
    <Button
      variant="outline"
      className="w-full"
      disabled={!n || !sender.online}
      onClick={() => setConfirm(true)}
    >
      {n
        ? `Publish the ${n} you've read`
        : unread
          ? 'Read one to publish it'
          : 'Nothing else is ready'}
    </Button>
  )
  return (
    <>
      <Tooltip>
        <TooltipTrigger
          render={<span className="w-full" tabIndex={n && sender.online ? undefined : 0} />}
        >
          {button}
        </TooltipTrigger>
        <TooltipContent className="max-w-64">
          {!sender.online ? "Offline: publishing waits until you're back. " : ''}
          {unread ? `${unread} more ${unread === 1 ? 'is' : 'are'} ready but not read yet. ` : ''}
          Only what you've read, so “Checked by” stays true.
          {apart
            ? ` ${apart} ${apart === 1 ? 'needs' : 'need'} a look of ${apart === 1 ? 'its' : 'their'} own first (a detail to compare, a new link or an unchecked value) and ${apart === 1 ? 'stays' : 'stay'} out of it.`
            : ''}
        </TooltipContent>
      </Tooltip>
      <Dialog open={confirm} onOpenChange={setConfirm}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Publish the {n} you've read?</DialogTitle>
            <DialogDescription>
              Each goes out with you as the one who checked it. Undo puts all of them back.
            </DialogDescription>
          </DialogHeader>
          <ul aria-label="To publish" className="flex min-w-0 flex-col divide-y border-y text-sm">
            {items.map((r) => (
              <li key={r.id} className="flex items-center gap-2 py-2">
                <CircleCheckIcon aria-hidden className="size-3.5 shrink-0 text-muted-foreground" />
                <span className="min-w-0 flex-1 truncate">{r.title}</span>
                <span className="shrink-0 text-xs text-muted-foreground">{r.from}</span>
              </li>
            ))}
          </ul>
          {sender.state === 'failed' && (
            <p role="alert" className="text-sm">
              <span className="font-medium">Couldn't publish them.</span>{' '}
              <span className="text-muted-foreground">Nothing changed. Try again.</span>
            </p>
          )}
          <DialogFooter>
            <DialogClose render={<Button variant="outline" />}>Cancel</DialogClose>
            <Button
              disabled={!sender.online}
              loading={sender.state === 'sending'}
              loadingLabel="Publishing…"
              onClick={() => sender.send(publishAll)}
            >
              {`Publish ${n}`}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  )
}

/**
 * Under the change: whether it counts as read for "Publish the ones you've read". The end of the
 * change on screen for long enough counts (longer for a longer change), with a quiet bar while it
 * does; so does Mark as read. Opening and leaving does not.
 */
function ReadMark({ r }: { r: Review }) {
  const state = useInbox()
  const write = useWrite()
  const ref = React.useRef<HTMLParagraphElement>(null)
  const read = !!state.reviewed[r.id]
  const counts = !state.done[r.id] && readiness(r).bulk
  const ms = readTime(r)
  const [visible, setVisible] = React.useState(false)
  React.useEffect(() => {
    const el = ref.current
    if (!el || read || !counts) return
    // The time left carries over when the end of the change scrolls away and back.
    let left = ms
    let since = 0
    let timer = 0
    const seen = new IntersectionObserver(([e]) => {
      window.clearTimeout(timer)
      if (e?.isIntersecting) {
        since = Date.now()
        timer = window.setTimeout(() => void write('markReviewed', { id: r.id }), left)
      } else if (since) left = Math.max(0, left - (Date.now() - since))
      setVisible(!!e?.isIntersecting)
    })
    seen.observe(el)
    return () => {
      seen.disconnect()
      window.clearTimeout(timer)
    }
    // The write only changes with the query client.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [r.id, read, counts, ms])
  if (!counts) return null
  return (
    <p
      ref={ref}
      className="flex min-h-7 flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground"
    >
      {read ? (
        <>
          <CircleCheckIcon aria-hidden className="size-3.5 text-primary" />
          Read. It can be published with the others you've read.
        </>
      ) : (
        <>
          <CircleIcon aria-hidden className="size-3.5" />
          Counts as read after about {Math.round(ms / 1000)} seconds here.
          <span
            aria-hidden
            className="h-0.5 w-16 overflow-hidden rounded-full bg-muted motion-reduce:hidden"
          >
            <span
              className="block h-full origin-left bg-primary/70"
              style={{
                animation: `readfill ${ms}ms linear forwards`,
                animationPlayState: visible ? 'running' : 'paused',
              }}
            />
          </span>
          <button
            type="button"
            onClick={() => void write('markReviewed', { id: r.id })}
            className="inline-flex min-h-6 items-center rounded-sm px-1 text-foreground underline decoration-foreground/30 underline-offset-4 outline-none hover:decoration-foreground focus-visible:ring-3 focus-visible:ring-ring/50"
          >
            Mark as read
          </button>
        </>
      )}
    </p>
  )
}

/** Which view of the change shows: the source (the review), or a preview of the rich text. */
type View = 'source' | 'preview'

/**
 * N and P through the changes of the source, a field row or a place in the text, in reading
 * order: the one stepped to is ringed, focused and scrolled to at once (keys are instant).
 */
function ChangeSteps({
  within,
  count,
}: {
  within: React.RefObject<HTMLElement | null>
  count: number
}) {
  const [at, setAt] = React.useState(-1)
  // The first N goes to the first change, the first P to the last; then round and round.
  const step = React.useCallback(
    (d: 1 | -1) => setAt((a) => (a < 0 ? (d > 0 ? 0 : count - 1) : (a + d + count) % count)),
    [count],
  )
  // The stop stepped to is ringed, focused and in view, at once.
  React.useEffect(() => {
    const all = [...(within.current?.querySelectorAll<HTMLElement>('[data-review-change]') ?? [])]
    all.forEach((el, k) => el.toggleAttribute('data-active', k === at))
    all[at]?.focus({ preventScroll: true })
    all[at]?.scrollIntoView({ block: 'nearest' })
  }, [at, within])
  React.useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!pageKey(e)) return
      if (e.key === 'n') step(1)
      if (e.key === 'p') step(-1)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [step])
  if (!count) return null
  return (
    <span className="flex shrink-0 items-center gap-1 text-xs text-muted-foreground tabular-nums">
      {at < 0 ? `${count} ${count === 1 ? 'change' : 'changes'}` : `Change ${at + 1} of ${count}`}
      <Tooltip>
        <TooltipTrigger
          render={
            <Button
              variant="ghost"
              size="icon"
              aria-label="Previous change"
              onClick={() => step(-1)}
            />
          }
        >
          <ChevronUpIcon />
        </TooltipTrigger>
        <TooltipContent>
          Previous change <Kbd>P</Kbd>
        </TooltipContent>
      </Tooltip>
      <Tooltip>
        <TooltipTrigger
          render={
            <Button variant="ghost" size="icon" aria-label="Next change" onClick={() => step(1)} />
          }
        >
          <ChevronDownIcon />
        </TooltipTrigger>
        <TooltipContent>
          Next change <Kbd>N</Kbd>
        </TooltipContent>
      </Tooltip>
    </span>
  )
}

/**
 * The arrows and C on the source: Up and Down move between its lines and field rows (from a
 * change N or P stepped to, into it), and C comments on the one in focus, or on the last line of
 * the change in focus. Only while nobody types, and only with the focus in the source.
 */
function useSourceKeys(within: React.RefObject<HTMLElement | null>, notes: SourceNotes) {
  const comment = React.useRef(notes.comment)
  React.useEffect(() => {
    comment.current = notes.comment
  }, [notes.comment])
  React.useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!pageKey(e) || e.shiftKey) return
      const root = within.current
      const el = document.activeElement
      if (!root || !(el instanceof HTMLElement) || !root.contains(el)) return
      const places = [...root.querySelectorAll<HTMLElement>('[data-source-place]')]
      const change = el.matches('[data-review-change]:not([data-source-place])') ? el : null
      const inside = change ? places.filter((p) => change.contains(p)) : []
      const here = el.matches('[data-source-place]') ? el : null
      if (e.key === 'c') {
        const target = here ?? inside.at(-1)
        const at = target && placeFromKey(target.dataset.sourcePlace ?? '')
        if (!at) return
        e.preventDefault()
        comment.current(at)
        return
      }
      if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return
      const from = here ? places.indexOf(here) : -1
      const to = change
        ? e.key === 'ArrowDown'
          ? places.indexOf(inside[0]!)
          : places.indexOf(inside[0]!) - 1
        : here
          ? from + (e.key === 'ArrowDown' ? 1 : -1)
          : -1
      const next = places[to]
      if (!next) return
      e.preventDefault()
      next.focus({ preventScroll: true })
      next.scrollIntoView({ block: 'nearest' })
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [within])
}

/** Who suggested it and when, as the bar says it: "by Ines Duarte, from a chat, 22 Oct 2026". */
function suggestedBy(r: Review) {
  const by = r.drafted
    ? `a draft from ${r.drafted.questions} questions agents asked`
    : r.synced
      ? `from ${r.synced.tool}, read ${midSentence(r.synced.read)}`
      : r.agent
        ? `by ${r.agent}, with ${r.from}'s OK, ${r.on}`
        : r.helped
          ? `by ${r.from}, written with writing help, ${r.on}`
          : `by ${r.from}, ${r.via === 'editor' ? 'in the editor' : `from ${r.via}`}, ${r.on}`
  return r.mode === 'retire' ? `to archive it, ${by}` : by
}

/**
 * The review of the source, as "the comparison": what agents will read, exactly. The bar of what
 * is compared, the fields as a table, then the text as a reader sees it, now beside suggested; S
 * shows the stored text as lines instead, kept while you go through the queue. Two sides in, so
 * the parts know nothing of suggestions; the comments on its lines and fields come in as `notes`.
 */
function SourceReview({ r, me, owners }: { r: Review; me: string; owners: string[] }) {
  const ref = React.useRef<HTMLDivElement>(null)
  const notes = useSourceNotes({ subject: `review:${r.id}`, versions: r.versions, me, owners })
  useSourceKeys(ref, notes)
  const [linesChoice, setLines] = useSideChoice('review-lines')
  const lines = !!linesChoice
  React.useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (pageKey(e) && e.key === 's') setLines(!lines)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [lines, setLines])
  const { before, after } = r.fields
  const counted = React.useMemo(() => compareCounts(r), [r])
  // Each changed field row and each changed passage, or place in the lines, is a stop.
  const count =
    counted.fields +
    (lines ? diffStats(lineDiff(r.source.before, r.source.after)).changes : counted.passages)
  const toggle = (
    <ViewToggle
      pressed={lines}
      onPressedChange={setLines}
      icon={<TableIcon />}
      text="Lines"
      on="Show the lines"
      off="Show the text as it reads"
    />
  )
  return (
    <section aria-label="The source" ref={ref} className="flex flex-col gap-6 py-2">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
        <p className="text-xs text-pretty text-muted-foreground">
          {/* No agent gets a driver yet (FR-150): people read it on its metrics' pages. */}
          {isDriverReview(r)
            ? 'What people will read, exactly.'
            : 'What agents will read, exactly.'}
          <span className="pointer-coarse:hidden">
            {' '}
            N and P step through the changes, the arrows through the {lines ? 'lines' : 'passages'},
            C comments on one, and S shows the {lines ? 'text as it reads' : 'lines'}.
          </span>
        </p>
        <ChangeSteps within={ref} count={count} />
      </div>
      <CompareBar
        mode={r.mode}
        now={
          r.mode === 'new'
            ? 'nothing is published yet'
            : isDriverReview(r)
              ? 'published'
              : 'published, what agents get'
        }
        suggested={suggestedBy(r)}
        by={
          r.agent ? (
            <AgentAvatar />
          ) : r.drafted || r.synced ? undefined : (
            <PersonAvatar name={r.from} />
          )
        }
        changed={counted.changed}
        same={counted.same}
      />
      <FieldsDiff before={before} after={after} person={me} notes={notes} />
      {lines ? (
        <TextDiff before={r.source.before} after={r.source.after} notes={notes} action={toggle} />
      ) : (
        <TextComparison
          before={r.source.before}
          after={r.source.after}
          notes={notes}
          action={toggle}
          missing={missingWords(r)}
        />
      )}
    </section>
  )
}

/**
 * The suggested version as its context item's page will show it once published: the same view
 * and sheet, fed with the draft. What only publishing sets says so; the item's history and
 * comments are its page's own.
 */
function Preview({ r }: { r: Review }) {
  const facts = useFacts()
  const { cards } = useInbox()
  const domains = useDomains()
  const id = itemOfReview(r, cards)
  // The live item as its page reads it, for an edit: what the suggestion leaves alone comes from it.
  const page = useQuery({ ...itemPageQuery(id ?? ''), enabled: !!id && r.mode === 'edit' })
  const live = r.mode === 'edit' ? (page.data?.item ?? facts.find((f) => f.id === id)) : undefined
  // Until the live item's page has loaded, `live` is the list's shorter read of it, which draws
  // the scope as plain words; the preview waits for the page so the chips are not redrawn.
  const loading = !!id && r.mode === 'edit' && page.isPending
  const item = loading ? undefined : draftItem(r, live, domains)
  return (
    <section aria-label="Preview" className="flex flex-col">
      <p className="pb-2 text-xs text-muted-foreground">
        {loading
          ? 'Loading the item.'
          : item
            ? 'The context item as it will read once you publish it.'
            : 'Archived, it has no page agents read.'}
      </p>
      {item && (
        <Canvas className="-mx-4 flow-root sm:mx-0 sm:rounded-frame">
          <Paper>
            <ItemDocument fact={item} heading="h3" preview />
          </Paper>
        </Canvas>
      )}
    </section>
  )
}

/**
 * The change: first what must be known, the same in every view (a withdrawal, the item to
 * archive, words that read like orders, where a synced suggestion came from, the claim check), then the source or its preview,
 * then the live items it overlaps. No view can hide the claim check or the overlaps.
 */
function TheChange({
  r,
  view,
  me,
  owners,
}: {
  r: Review
  view: View
  me: string
  owners: string[]
}) {
  const facts = useFacts()
  const { cards } = useInbox()
  const item = itemOfReview(r, cards)
  const fact = facts.find((f) => f.id === item)
  const gate = !!r.claims
  const moves = (r.fields.after ?? r.fields.before)?.moves
  return (
    <div className="flex flex-col">
      {r.retire?.withdrawn && (
        <section
          aria-label="What the comment decided"
          className="mb-6 flex flex-col gap-2 rounded-frame border border-dashed bg-muted/40 p-4"
        >
          <p className="flex items-center gap-2 text-sm font-medium">
            <Undo2Icon aria-hidden className="size-4 text-muted-foreground" />
            Withdrawn in the comments
          </p>
          <blockquote className="text-sm italic">“{r.retire.withdrawn.quote}”</blockquote>
          <p className="text-xs text-muted-foreground">
            {r.retire.withdrawn.by}, {midSentence(r.retire.withdrawn.when)}. Archive is still
            possible, but no longer the suggestion.
          </p>
        </section>
      )}
      {r.retire && fact && (
        <section className="flex flex-col gap-3 py-2">
          <header className="flex items-center gap-2">
            <KindLabel kind="Removed" />
            <span className="text-xs text-muted-foreground">
              The context item, as agents get it now
            </span>
          </header>
          <div className="relative rounded-frame border p-4">
            <span
              className={cn(
                'absolute top-3 right-3 rotate-2 rounded-md border-2 px-2 py-0.5 text-xs font-semibold tracking-wide',
                r.retire.withdrawn
                  ? 'border-muted-foreground/50 text-muted-foreground'
                  : 'border-[var(--mark-del-line)] text-[var(--mark-del-line)]',
              )}
            >
              {r.retire.withdrawn ? 'Withdrawn' : 'Will be archived'}
            </span>
            <p className="pr-28 font-medium">{fact.title}</p>
            <p className="mt-1 text-sm text-muted-foreground">{plainText(fact.summary)}</p>
          </div>
          <p className="text-sm text-muted-foreground">
            <span className="font-medium text-foreground">{r.retire.used} questions</span> used it
            this week. {r.retire.checkFirst}
          </p>
        </section>
      )}
      {r.newValues && (
        <div className="mb-6 border-b pb-6">
          <NewValues values={r.newValues} />
        </div>
      )}
      {r.instructionLike && <InstructionWarning found={r.instructionLike} />}
      {r.synced && <SyncedFrom r={r} />}
      {r.claims && <ClaimCheck claims={r.claims} from={r.from} drafted={!!r.drafted} />}
      {/* A driver says what it moves, which way and how its owner knows (FR-150). */}
      {moves && (
        <div className="mb-6 border-b pb-6">
          <DriverLines moves={moves} />
        </div>
      )}
      <div className={cn((gate || r.retire) && 'mt-6 border-t pt-4')}>
        {view === 'source' ? <SourceReview r={r} me={me} owners={owners} /> : <Preview r={r} />}
      </div>
      {r.clash && (
        <div className="mt-6 border-t pt-4">
          <Clash r={r} />
        </div>
      )}
    </div>
  )
}

/** Where a synced suggestion came from: the document, the quote Footnote kept, and what the source does not set. */
function SyncedFrom({ r }: { r: Review }) {
  const s = r.synced!
  return (
    <section className="mb-6 flex flex-col gap-3 border-b pb-6">
      <header className="flex items-center gap-2">
        <ToolLogo c={lookOf(s.connector)} size="sm" />
        <span className="text-sm font-medium">From the document</span>
        <span className="text-xs text-muted-foreground">
          {s.folder} / {s.doc}, read {s.read.toLowerCase()}
        </span>
      </header>
      <blockquote className="border-l-2 pl-3 text-sm">
        <SourcePassages text={s.quote} />
      </blockquote>
      <dl className="grid gap-x-4 gap-y-1.5 text-sm sm:grid-cols-(--cols-lead-40)">
        <dt className="text-muted-foreground">Set by the document</dt>
        <dd>The title, what agents should know, where and when it applies</dd>
        <dt className="text-muted-foreground">Not set by it</dt>
        <dd>Who owns it: you decide that when you publish</dd>
      </dl>
      <p className="text-xs text-muted-foreground">
        Only a link, the title and this quote are kept, never the document. If the document changes,
        its suggestion is replaced.
      </p>
    </section>
  )
}

// Unrelated first, as in the editor: most overlaps keep it. For a driver it is Both hold (FR-225).
const relationLabels = { unrelated: 'Unrelated', disagree: 'Disagrees', replaces: 'Replaces it' }
const driverRelationLabels = {
  unrelated: 'Both hold',
  disagree: 'They disagree',
  replaces: 'Replaces it',
}
const relationsOf = (r: Review) => {
  const driver = isDriverReview(r)
  const text = relationTextOf(r)
  return (['unrelated', 'disagree', 'replaces'] as const).map((value) => ({
    value,
    label: (driver ? driverRelationLabels : relationLabels)[value],
    hint: text[value].hint,
  }))
}
/** The owner's answer for each live item the suggestion overlaps, by its id, and how to give one. */
const RelationContext = React.createContext<
  [Record<string, Relation>, (factId: string, r: Relation) => void]
>([{}, () => undefined])

/**
 * A clash with live context: the suggestion once, then each live item about the same thing beside
 * its own choice, so one answer never stands for another item. The service names only those
 * (src/domain/same-thing.ts); the other items agents get for the same topic are named under them,
 * with nothing to answer.
 */
function Clash({ r }: { r: Review }) {
  const [answers, answer] = React.useContext(RelationContext)
  const facts = useFacts()
  const c = r.clash!
  const plain = (text: string) =>
    marks(text)
      .map((x) => x.text)
      .join('')
  const mine = plain(c.mine)
  // Ordered by the words each shares with the suggestion, most first.
  const items = c.items
    .map((item) => {
      const theirs = plain(item.theirs)
      return { item, theirs, pair: comparePair(mine, theirs), shared: sharedWords(mine, theirs) }
    })
    .sort((x, y) => y.shared - x.shared)
  const clashing = new Set(c.items.map((i) => i.factId))
  const more = (r.tryIt.after.items ?? []).filter((i) => !clashing.has(i.id) && i.id !== r.itemId)
  const driver = isDriverReview(r)
  const relations = relationsOf(r)
  const text = relationTextOf(r)
  const start = driver ? 'Both hold' : 'Unrelated'
  return (
    <section className="flex flex-col gap-4 py-2">
      <header className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <TriangleAlertIcon aria-hidden className="size-4 shrink-0 text-caution" />
        <Mark role="needs" icon={false} className="text-sm">
          {clashWords(items.length, driver)}
        </Mark>
        <span className="text-sm text-muted-foreground">
          {items.length > 1
            ? `Each starts as ${start}; change the ones that relate.`
            : `Starts as ${start}; change it if they relate.`}
        </span>
      </header>
      {items.map(({ item, pair }, i) => {
        const relation = answers[item.factId]
        const live = facts.find((f) => f.id === item.factId)
        return (
          <div key={item.factId} className="flex flex-col gap-3">
            {items.length > 1 && (
              <p className="text-sm font-medium">
                {i + 1} of {items.length}
              </p>
            )}
            <ClashPair r={r} title={item.title} live={live} pair={pair} />
            {/* One row, as in the editor: the question, and its answer as a menu that says what
                each answer does. What the answer does shows once it is more than Unrelated. */}
            <div className="flex items-baseline gap-3 border-y py-1.5">
              <div className="min-w-0 flex-1 pb-1">
                <p className="text-sm">How do they relate?</p>
                {relation !== 'unrelated' && (
                  <p
                    className={cn(
                      'mt-0.5 text-xs text-muted-foreground',
                      relation === 'replaces' && 'text-caution',
                    )}
                  >
                    {relation ? text[relation].hint : 'Pick how they relate.'}
                  </p>
                )}
              </div>
              <ChoiceMenu
                label={`How this relates to ${item.title}`}
                options={relations}
                value={relation}
                onChange={(v) => answer(item.factId, v)}
                quiet="unrelated"
                className="-mr-2"
              />
            </div>
          </div>
        )
      })}
      {more.length > 0 && (
        <div className="flex flex-col gap-1 rounded-frame border p-3">
          <p className="text-sm font-medium">{moreItemsWords(more.length, r.tryIt.question)}</p>
          <p className="text-xs text-muted-foreground">
            {more.map((x) => x.title).join('; ')}. Not about the same thing, so nothing to answer.
          </p>
        </div>
      )}
    </section>
  )
}

/** One overlap in the conflict view's split rows: this suggestion against the live item, with where it comes from. */
function ClashPair({
  r,
  title,
  live,
  pair,
}: {
  r: Review
  title: string
  live: Fact | undefined
  pair: [Compared, Compared]
}) {
  const domains = useDomains()
  const [ref, wide] = useWide<HTMLDivElement>(SIDE_BY_SIDE)
  const side = (
    label: string,
    heading: string,
    stmt: Compared,
    meta: React.ReactNode,
    second?: boolean,
  ) => (
    <div
      role="group"
      aria-label={`${label}: ${heading}`}
      className={cn('flex min-w-0 flex-col', second && (wide ? 'border-l' : 'border-t'))}
    >
      <div className="flex flex-col gap-0.5 border-b bg-muted/40 p-3">
        <span className="text-xs text-muted-foreground">{label}</span>
        <span className="text-sm font-medium">{heading}</span>
      </div>
      <div className="border-b p-3">
        <Statement c={stmt} />
      </div>
      <div className="p-3 text-sm text-muted-foreground">{meta}</div>
    </div>
  )
  return (
    <div
      ref={ref}
      className={cn(
        'grid overflow-hidden rounded-frame border',
        wide ? 'grid-cols-2' : 'grid-cols-1',
      )}
    >
      {/* A driver's title is what it says: the sentence its fields make (FR-150). */}
      {side(
        'This suggestion',
        r.mode === 'new' && !isDriverReview(r) ? 'New context' : r.title,
        pair[0],
        r.from,
      )}
      {side(
        'Live now',
        title,
        pair[1],
        live ? (
          <>
            {domains[live.domain]?.name ?? live.domain}, owned by {and(ownersOf(live, domains))}.
            {live.checkedOn && ` Checked ${live.checkedOn}.`}{' '}
            {live.source && (
              <a
                href={live.source}
                target="_blank"
                rel="noreferrer"
                className="break-all text-primary underline underline-offset-4"
              >
                {live.source.replace(/^https?:\/\//, '')}
                <span className="sr-only"> (opens in a new tab)</span>
              </a>
            )}
          </>
        ) : null,
        true,
      )}
    </div>
  )
}

/** Try it: Footnote's answer from the context, with the draft or as published. */
function TryItPanel({ r }: { r: Review }) {
  const driversTold = useDriversTold()
  // Try it answers from the context a question matches, and a driver is never that (FR-150): what
  // it says stays as it is, whatever is decided.
  if (isDriverReview(r))
    return (
      <section className="flex flex-col gap-3 border-b p-4">
        <h3 className="text-sm font-medium">What agents will say</h3>
        <p className="text-sm text-muted-foreground">
          {driversTold
            ? "The same as now. Agents read drivers only on questions that ask why, as its owner's claim; people read this one on its metrics' pages."
            : "The same as now. Agents don't get drivers yet; people read this one on its metrics' pages."}
        </p>
      </section>
    )
  return <TryItAnswers r={r} />
}

/** Try it's answers, before and with the change. */
function TryItAnswers({ r }: { r: Review }) {
  const { cards } = useInbox()
  const [version, setVersion] = React.useState<'draft' | 'published'>('draft')
  // Links the suggestion adds or removes: whether an answer would follow them.
  const linked = r.blocks.flatMap((b) => (b.kind === 'Link' && 'mention' in b ? [b.mention] : []))
  const a = version === 'draft' ? r.tryIt.after : r.tryIt.before
  const same = r.tryIt.after.text === r.tryIt.before.text
  return (
    <section className="flex flex-col gap-3 border-b p-4">
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
        <h3 className="text-sm font-medium">What agents will say</h3>
        <TextSwitch
          label="Which version answers"
          lead="Answer as"
          separator="-"
          className="text-xs"
          value={version}
          onChange={setVersion}
          options={[
            { value: 'draft', label: 'With this change' },
            { value: 'published', label: 'Published' },
          ]}
        />
      </div>
      {/* A driver has no question of its own: agents don't get it (FR-150). */}
      {r.tryIt.question && <p className="text-sm text-muted-foreground">“{r.tryIt.question}”</p>}
      <div className="flex flex-col gap-2 rounded-frame border bg-muted/30 p-3">
        <StateLine state={a.state} draft={version === 'draft'} sentence>
          {version === 'draft' && a.state === 'grounded' ? DRAFT_LABEL : undefined}
        </StateLine>
        <p className="text-sm leading-relaxed">{a.text}</p>
        <p className="text-xs text-muted-foreground">
          {version === 'draft'
            ? 'What agents will say after you publish, from this draft.'
            : 'What agents say today, from the checked context.'}
        </p>
        {a.notTold && <NotToldLine notTold={a.notTold} />}
      </div>
      {same && <p className="text-xs text-muted-foreground">Same answer before and after.</p>}
      <p className="text-sm text-muted-foreground">
        {r.tryIt.reach} questions agents asked this week would get this version.
      </p>
      <SavedLine r={r} domain={cards.find((c) => c.id === r.id)?.domain ?? 'sales'} />
      {linked.map((m) => (
        <p key={m.id} className="text-sm text-muted-foreground">
          {m.change === 'removed'
            ? `The answer no longer links to ${m.label}.`
            : `The answer would follow the new link to ${m.label}, one step, to read what it means.`}
        </p>
      ))}
    </section>
  )
}

/** What a decision did, said in a toast with Undo as the review moves on. */
type Finished = {
  outcome: string
  message: string
  description: string
  /** Takes back exactly this decision, while the service takes it. */
  undo: UndoOffer
  /** What Undo puts back on this screen beyond the decision: a returned note, back in the editor. */
  afterUndo?: () => void
}

type DecisionProps = {
  r: Review
  /**
   * Where the decision is, shared by the panel and the phone's bar; a Publish the review moved on
   * from shows here as being sent, or refused, when its suggestion is opened again.
   */
  flow: DecisionState
  /** What may be done now (src/domain/review-actions.ts). */
  actions: ReviewActions
  /** Offline nothing is sent. */
  online: boolean
  /** Asks to archive or to close with a reason (a dialog first), or opens the note. */
  ask: (action: AskedAction) => void
  /** Closes the dialog or the note, keeping what was written. */
  cancel: () => void
  /** Publish, close, and the confirmed archive. */
  press: (action: ReviewAction) => void
  /** Sends the note written in the panel. */
  sendNote: (note: JSONContent) => void
  /** Does the failed action again. */
  retry: () => void
  /** The note being written, kept when it closes, so Esc never loses it. */
  draft?: JSONContent
  /** The reason a Close is given, kept the same way; a withdrawn suggestion to archive needs none. */
  closeReason: string
  onCloseReason: (reason: string) => void
  onDraft: (d: JSONContent | null) => void
  /** Previous and next, for the phone bar (the header keeps them on wider screens). */
  onStep?: (d: 1 | -1) => void
  /** The phone's bar carries the failure and its Try again, so the panel above says it only once. */
  barBelow?: boolean
  /** The panel beside or under the change; on a phone, also a bar stuck to the bottom edge. */
  variant?: 'panel' | 'bar'
}

/**
 * Archiving takes context away from agents, so it asks first. One dialog for the whole page: the
 * panel and the phone's bar are two views of one decision, and a phone mounts both.
 */
function ArchiveDialog({
  r,
  flow,
  cancel,
  press,
}: Pick<DecisionProps, 'r' | 'flow' | 'cancel' | 'press'>) {
  const withdrawn = r.retire?.withdrawn
  return (
    r.retire && (
      <Dialog open={flow.kind === 'confirmingArchive'} onOpenChange={(open) => !open && cancel()}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Archive the context item?</DialogTitle>
            <DialogDescription>
              Agents stop getting “{r.title}” from the next question; {r.retire.used} questions used
              it this week.
              {withdrawn
                ? ` ${withdrawn.by.split(' ')[0]} withdrew this suggestion in the comments.`
                : ''}{' '}
              Undo is there for a moment after.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <DialogClose render={<Button variant="outline" />}>Cancel</DialogClose>
            <Button
              variant={withdrawn ? 'destructive' : 'default'}
              onClick={() => press('archive')}
            >
              Archive
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    )
  )
}

/**
 * A suggestion to archive its sender did not take back closes with the owner's reason: the
 * decision keeps it. Nothing changes for agents. A new item or a change closes the same way, as
 * Don't publish: its sender reads the reason in their Inbox. One dialog for the whole page, as
 * Archive's.
 */
function CloseDialog({
  r,
  flow,
  cancel,
  press,
  closeReason,
  onCloseReason,
}: Pick<DecisionProps, 'r' | 'flow' | 'cancel' | 'press' | 'closeReason' | 'onCloseReason'>) {
  if (!r.retire)
    return (
      <DontPublishDialog
        title={r.title}
        sender={r.synced || r.drafted ? null : r.from}
        open={flow.kind === 'confirmingClose'}
        onCancel={cancel}
        reason={closeReason}
        onReason={onCloseReason}
        onConfirm={() => press('close')}
      />
    )
  return (
    <Dialog open={flow.kind === 'confirmingClose'} onOpenChange={(open) => !open && cancel()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Close the suggestion?</DialogTitle>
          <DialogDescription>
            Nothing changes for agents: “{r.title}” is not archived by it. Say why you close it; the
            reason is kept with the decision.
          </DialogDescription>
        </DialogHeader>
        <Textarea
          aria-label="Why you close it"
          placeholder="Why you close it"
          rows={3}
          value={closeReason}
          onChange={(e) => onCloseReason(e.target.value)}
        />
        <DialogFooter>
          <DialogClose render={<Button variant="outline" />}>Cancel</DialogClose>
          <Button disabled={!closeReason.trim()} onClick={() => press('close')}>
            Close the suggestion
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

/** What Command and Z says while an action is still being sent. */
const stillWords: Record<ReviewAction, string> = {
  publish: 'Still publishing',
  archive: 'Still archiving',
  return: 'Still returning',
  close: 'Still closing',
}

/** What a failed action is called in "Couldn't ...". */
const failedVerb: Record<ReviewAction, string> = {
  publish: 'publish',
  archive: 'archive it',
  return: 'return it',
  close: 'close it',
}

/** Ready, Overlaps and the decision: one primary action that fits the state. */
function Decision({
  r,
  flow,
  actions,
  online,
  ask,
  cancel,
  press,
  sendNote,
  retry,
  draft,
  onDraft,
  onStep,
  barBelow = false,
  variant = 'panel',
}: DecisionProps) {
  // At the foot of the window, the decision is a floor toasts stay above.
  const floor = useToastFloor<HTMLDivElement>()
  const state = useInbox()
  const reviews = useReviews()
  const me = useMe()
  const [answers] = React.useContext(RelationContext)
  // What the answers do, once every live item it overlaps has one.
  const settled = clashOutcome(r, answers)
  const first = r.from.split(' ')[0]
  const done = state.done[r.id]
  const returning = writingReturn(flow)
  const sending = sendingOf(flow)
  const blockedBySend = !online || sending !== null
  const withdrawn = r.retire?.withdrawn
  // The button of an action: it keeps its place, spinning, while it is the one being sent.
  const busy = (action: ReviewAction) => sending === action
  const held = (action: ReviewAction) =>
    (blockedBySend && !busy(action)) || !!actions.blockedBy[action]
  // Offline nothing is sent; a failed try changed nothing. Both said at the button, never "Published".
  // The one action offline turns off, by name.
  const mainVerb =
    actions.primary === 'close' ? 'Close' : actions.primary === 'archive' ? 'Archive' : 'Publish'
  const failed = flow.kind === 'failed' ? flow : null
  const problem = !online ? (
    <p role="status" className="text-sm text-muted-foreground">
      <span className="font-medium text-foreground">You're offline.</span> {mainVerb} is off until
      you're back; nothing is lost.
    </p>
  ) : failed && !(barBelow && variant === 'panel' && failed.action !== 'return') ? (
    <div role="alert" className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-sm">
      <span>
        <span className="font-medium">Couldn't {failedVerb[failed.action]}.</span>{' '}
        <span className="text-muted-foreground">
          {failed.reason ? `${failed.reason} ` : ''}Nothing changed
          {failed.action === 'return' ? '; your note is kept' : ''}.
        </span>
      </span>
      {/* A failed note retries beside its editor; a failed decision retries from the buttons below. */}
      {failed.action === 'return' && (
        <Button variant="outline" onClick={retry}>
          Try again
        </Button>
      )}
    </div>
  ) : null
  // What Command and Enter does here, if anything: the hint only shows when the key acts.
  const keyAction =
    done || flow.kind !== 'idle' || blockedBySend || !actions.ready ? null : actions.primary
  // Command and Enter does what the button says (the panel listens; the phone bar is the same decision).
  React.useEffect(() => {
    if (variant !== 'panel') return
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Enter' || !(e.metaKey || e.ctrlKey) || !keyAction || isTyping(e.target)) return
      e.preventDefault()
      if (keyAction === 'archive') ask('archive')
      else if (keyAction === 'close' && !withdrawn) ask('close')
      else press(keyAction)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  // A draft that would make a saved question worse says so instead of a plain Ready; it never stops Publish.
  const drift = checkDraft(r, useSavedQuestions(), itemOfReview(r, state.cards))
  const base = readiness(r, settled ? { hint: settled } : null)
  const ready =
    drift?.look && !r.retire?.withdrawn && !r.stale
      ? r.retire
        ? {
            ok: false,
            bulk: false,
            title: 'To check before archiving',
            text: `${drift.look === 1 ? '1 saved question answers' : `${drift.look} saved questions answer`} from it and would hear nothing is written down. Archive anyway if you meant it.`,
          }
        : {
            ok: false,
            bulk: false,
            title: 'A draft to check',
            text: `${drift.look === 1 ? '1 saved question needs' : `${drift.look} saved questions need`} a look with it. Publish anyway if you meant it.`,
          }
      : base
  const ReadyIcon = ready.ok ? CircleCheckIcon : CircleDashedIcon

  // Beside Don't publish the row holds three buttons, so it says Send back, as a phone does; its
  // name stays Send back with a note.
  const dontPublish = !r.retire && actions.can.includes('close')
  const returnButton = (
    <Button
      size="lg"
      variant="outline"
      disabled={sending !== null}
      onClick={() => ask('return')}
      {...(dontPublish ? { 'aria-label': 'Send back with a note' } : {})}
    >
      <span>
        Send back<span className={dontPublish ? 'hidden' : 'max-sm:hidden'}> with a note</span>
      </span>
    </Button>
  )
  // The buttons, the same in the panel and in the phone's bar.
  const offered = r.drafted ? (
    <>
      <Button size="lg" variant="outline" onClick={() => navigate('/context/new', { gap: r.id })}>
        <span>
          Edit<span className="max-sm:hidden"> the first version</span>
        </span>
      </Button>
      <Button
        size="lg"
        className="ml-auto"
        disabled={held('publish')}
        loading={busy('publish')}
        loadingLabel="Publishing…"
        onClick={() => press('publish')}
      >
        Publish
      </Button>
    </>
  ) : actions.primary === 'return' ? (
    <>
      <Button
        size="lg"
        variant="outline"
        disabled={held('publish')}
        loading={busy('publish')}
        loadingLabel="Publishing…"
        onClick={() => press('publish')}
      >
        Publish anyway
      </Button>
      {/* Three do not fit the side panel: there it takes a line of its own, under the two. */}
      {dontPublish && (
        <Button
          size="lg"
          variant="ghost"
          className="order-last"
          disabled={blockedBySend}
          onClick={() => ask('close')}
        >
          Don't publish
        </Button>
      )}
      <Button
        size="lg"
        className="ml-auto"
        disabled={sending !== null}
        onClick={() => ask('return')}
        {...(dontPublish ? { 'aria-label': 'Send back with a note' } : {})}
      >
        <span>
          Send back<span className={dontPublish ? 'hidden' : 'max-sm:hidden'}> with a note</span>
        </span>
      </Button>
    </>
  ) : (
    <>
      {actions.can.includes('archive') && withdrawn ? (
        <Button size="lg" variant="outline" disabled={blockedBySend} onClick={() => ask('archive')}>
          Archive anyway
        </Button>
      ) : actions.primary === 'archive' && actions.can.includes('close') ? (
        // An owner who does not want it archived closes it, with a reason.
        <Button size="lg" variant="outline" disabled={blockedBySend} onClick={() => ask('close')}>
          Don't archive
        </Button>
      ) : actions.can.includes('return') ? (
        returnButton
      ) : null}
      {/* A new item or a change the owner does not want: closed with a reason its sender reads. */}
      {dontPublish && (
        <Button size="lg" variant="ghost" disabled={blockedBySend} onClick={() => ask('close')}>
          Don't publish
        </Button>
      )}
      {actions.primary === 'close' ? (
        <Button
          size="lg"
          className="ml-auto"
          disabled={held('close')}
          loading={busy('close')}
          loadingLabel="Closing…"
          onClick={() => (withdrawn ? press('close') : ask('close'))}
        >
          Close the suggestion
        </Button>
      ) : actions.primary === 'archive' ? (
        <Button
          size="lg"
          className="ml-auto"
          disabled={held('archive')}
          loading={busy('archive')}
          loadingLabel="Archiving…"
          onClick={() => ask('archive')}
        >
          <span>
            Archive<span className="max-sm:hidden"> the context item</span>
          </span>
        </Button>
      ) : r.sourceless ? (
        // Sent from a question link without a source: the editor is where the owner adds one.
        <Button
          size="lg"
          className="ml-auto"
          disabled={blockedBySend}
          onClick={() => navigate(`/context/${r.id}/edit`)}
        >
          {r.sourceless === 'add' ? 'Add a source' : 'Confirm the source'}
        </Button>
      ) : (
        <Button
          size="lg"
          className="ml-auto"
          disabled={held('publish')}
          loading={busy('publish')}
          loadingLabel="Publishing…"
          onClick={() => press('publish')}
        >
          Publish
        </Button>
      )}
    </>
  )

  // After a failed decision there is one way forward: Try again, with Return beside it where it is offered.
  const shownActions =
    failed && failed.action !== 'return' ? (
      <>
        {actions.can.includes('return') && returnButton}
        <Button size="lg" className="ml-auto" onClick={retry}>
          Try again
        </Button>
      </>
    ) : (
      offered
    )

  // On a phone: the state in words and where you are, then the two actions at full touch size.
  if (variant === 'bar') {
    if (returning) return null
    const at = reviews.findIndex((x) => x.id === r.id)
    return (
      <div
        ref={floor}
        className={cn(
          'flex shrink-0 flex-col gap-2 border-t bg-background px-4 pt-2.5 pb-safe-sm',
          TOUCH,
        )}
      >
        {done ? (
          <p className="flex min-h-11 items-center gap-2 text-sm text-muted-foreground">
            <CircleCheckIcon className="size-4" aria-hidden /> {done.label}, {midSentence(done.at)}.
          </p>
        ) : (
          <>
            {problem ?? (
              <p className="flex items-center gap-2 text-sm">
                {careLine(r) ? (
                  <TriangleAlertIcon aria-hidden className="size-4 shrink-0 text-caution" />
                ) : (
                  <ReadyIcon className="size-4 shrink-0" aria-hidden />
                )}
                <span className="min-w-0 flex-1 font-medium text-pretty">
                  {careLine(r) ? (
                    <Mark role="needs" icon={false}>
                      {careLine(r)}
                    </Mark>
                  ) : (
                    ready.title
                  )}
                </span>
                <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
                  {at + 1} of {reviews.length}
                </span>
                {onStep && (
                  <span className="-mr-2 flex shrink-0">
                    <Button
                      variant="ghost"
                      size="icon"
                      aria-label="Previous suggestion"
                      disabled={at === 0}
                      onClick={() => onStep(-1)}
                    >
                      <ChevronUpIcon />
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon"
                      aria-label="Next suggestion"
                      disabled={at === reviews.length - 1}
                      onClick={() => onStep(1)}
                    >
                      <ChevronDownIcon />
                    </Button>
                  </span>
                )}
              </p>
            )}
            <div className="flex gap-2 *:data-[slot=button]:h-11 *:data-[slot=button]:flex-1">
              {shownActions}
            </div>
          </>
        )}
      </div>
    )
  }

  return (
    <div ref={floor} id="decision" className="flex scroll-mt-4 flex-col">
      {/* Once decided, the panel says what happened, never what was true before. */}
      <section hidden={!!done} className="flex flex-col gap-3 border-b p-4">
        <p className="flex items-start gap-2 text-sm">
          <ReadyIcon className="mt-0.5 size-4 shrink-0" aria-hidden />
          <span>
            <span className="font-medium">{ready.title}.</span>{' '}
            <span className="text-muted-foreground">{ready.text}</span>
          </span>
        </p>
        <p className="text-sm text-muted-foreground">
          <span className="font-medium text-foreground">Overlaps:</span>{' '}
          {ended(r.clash ? r.clash.items.map((c) => c.title).join('; ') : 'none')}
        </p>
      </section>
      <section className="flex min-h-25 flex-col justify-center gap-3 p-4">
        {done ? (
          <p className="flex items-center gap-2 text-sm text-muted-foreground">
            <CircleCheckIcon className="size-4" aria-hidden /> {done.label}, {midSentence(done.at)}.
          </p>
        ) : returning ? (
          // The note is the first comment of the suggestion's thread, so the reply lands in the same place.
          <div className="flex flex-col gap-2">
            <p className="text-sm font-medium">A note for {r.from}</p>
            <p className="text-xs text-muted-foreground">
              It goes into the comments, where {first} can answer.
            </p>
            <Composer
              author={me.name}
              avatar={false}
              autoFocus
              label={`A note for ${r.from}`}
              placeholder="What would make it ready?"
              submitLabel={`Return to ${first}`}
              initialContent={draft}
              onDraft={onDraft}
              clearOnPost={false}
              postDisabled={blockedBySend}
              onCancel={cancel}
              onPost={sendNote}
            />
            {problem}
          </div>
        ) : (
          <div className="flex flex-col gap-2">
            {problem}
            {/* Desktop decisions are full size: 36px, 13px text. */}
            <div className="flex flex-wrap gap-2">{shownActions}</div>
            {draft && (
              <p className="text-xs text-muted-foreground">
                Your note for {first} is kept. Send back with a note opens it again.
              </p>
            )}
            {/* The key is for people with a keyboard, and only when it acts: never on a touch screen. */}
            {keyAction && (
              <p className="text-right text-xs text-muted-foreground pointer-coarse:hidden">
                <Kbd>⌘</Kbd> <Kbd>Enter</Kbd> to{' '}
                {keyAction === 'close' ? 'close it; nothing changes' : keyAction}
              </p>
            )}
          </div>
        )}
      </section>
    </div>
  )
}

/**
 * Everything in the queue decided: how it went, Undo for the last one, and the way back. A Publish
 * still being sent counts as publishing, and one refused as not published, never as published.
 */
function AllDone({ last, title, onUndo }: { last: Finished; title: string; onUndo: () => void }) {
  const undoable = useHeld(last.undo)
  const state = useInbox()
  const reviews = useReviews()
  const sent = usePublishing()
  const tally = new Map<string, number>()
  for (const r of reviews) {
    const p = sent[r.id]?.state
    const o =
      state.done[r.id]?.label ??
      (p === 'publishing' ? 'Publishing' : p === 'refused' ? 'Not published' : undefined)
    if (o) tally.set(o, (tally.get(o) ?? 0) + 1)
  }
  const refused = tally.get('Not published') ?? 0
  const parts = [...tally.entries()]
    .sort((a, b) => b[1] - a[1])
    .map(([o, n]) => `${n} ${o.toLowerCase()}`)
  return (
    <div className="mx-auto flex max-w-xl flex-col items-start gap-4 px-4 py-16 sm:px-8">
      <CircleCheckIcon aria-hidden className="size-6 text-primary" />
      <h2
        id="change-heading"
        tabIndex={-1}
        className="text-xl font-semibold tracking-tight outline-none sm:text-2xl"
      >
        {refused
          ? `${reviews.length - refused} of ${reviews.length} handled`
          : `All ${reviews.length} handled`}
      </h2>
      <p className="text-sm text-muted-foreground">
        {parts.join(', ')}. Agents get what was published from the next question.
      </p>
      <p className="text-sm text-muted-foreground">
        Last: <span className="text-foreground">{title}</span>, {last.outcome.toLowerCase()}.
      </p>
      <div className="flex flex-wrap gap-2">
        {undoable && (
          <Button variant="outline" onClick={onUndo}>
            <Undo2Icon data-icon="inline-start" />
            Undo the last one
          </Button>
        )}
        <Button onClick={() => backToList('/inbox', { card: undefined })}>Back to the Inbox</Button>
      </div>
    </div>
  )
}

/** What the source changes, counted as the source counts it: fields, then sentences of text. */
function SourceStats({ r }: { r: Review }) {
  const { before, after } = r.fields
  const fields = before && after ? fieldRows(before, after).filter((x) => x.changed).length : null
  const text = diffStats(lineDiff(r.source.before, r.source.after))
  // A new item is all new and an archive all gone: nothing in it is a change to count.
  const whole = r.mode === 'new' ? 'All new' : r.mode === 'retire' ? 'All of it archived' : null
  const parts = whole
    ? [whole]
    : [
        fields === null
          ? null
          : fields
            ? `${fields} ${fields === 1 ? 'field' : 'fields'} changed`
            : 'No field changed',
        text.changes ? `${changeWords(text)} in the text` : 'No change to the text',
      ].filter(Boolean)
  return <p className="text-xs text-muted-foreground">{parts.join('. ')}.</p>
}

/** The full-screen review: queue, change, and decision. J and K move, Esc goes back to the Inbox. */
export function ReviewPage({ id }: { id: string }) {
  const driversTold = useDriversTold()
  const reviews = useReviews()
  const r = reviews.find((x) => x.id === id)
  const me = useMe()
  const state = useInbox()
  const { waiting: sent } = useInboxRows()
  const domains = useDomains()
  const write = useWrite()
  const undo = useUndo()
  const commentActions = useCommentActions()
  const isMobile = useIsMobile()
  // The source is the review; the preview is a second look, kept while you go through the queue.
  // `?view=preview` opens with it.
  const [previewChoice, setPreview] = useSideChoice('review-preview')
  const view: View =
    (previewChoice ??
    (typeof window !== 'undefined' &&
      new URLSearchParams(window.location.search).get('view') === 'preview'))
      ? 'preview'
      : 'source'
  const [queueOpen, setQueueOpen] = React.useState(false)
  const [mainRef, wide] = useWide<HTMLDivElement>()
  // The queue keeps its column from 80rem of pane up; below that it folds to a slim rail, opened on request.
  const [roomyRef, roomy] = useWide<HTMLDivElement>(1280)
  const [queuePeek, setQueuePeek] = React.useState(false)
  const paneRef = React.useCallback(
    (el: HTMLDivElement | null) => {
      mainRef(el)
      roomyRef(el)
    },
    [mainRef, roomyRef],
  )
  const [drafts, setDrafts] = React.useState<Record<string, JSONContent>>({})
  const [closeReasons, setCloseReasons] = React.useState<Record<string, string>>({})
  // One decision for the panel and the phone bar; a new suggestion starts clean.
  const online = useOnline()
  const [flow, step] = React.useReducer(decide, id, idle)
  if (flow.id !== id) step({ type: 'open', id })
  // A Publish the review moved on from: opened again, its decision says it is being sent, or why
  // it was refused, until the Inbox has its outcome.
  const ahead = usePublishing()
  const sentAhead = state.done[id] ? undefined : ahead[id]
  const shown: DecisionState =
    flow.kind !== 'idle' || !sentAhead
      ? flow
      : sentAhead.state === 'publishing'
        ? { kind: 'sending', id, action: 'publish' }
        : {
            kind: 'failed',
            id,
            action: 'publish',
            failure: sentAhead.failure,
            reason: sentAhead.reason,
          }
  const returning = writingReturn(shown)
  const openId = React.useRef(id)
  React.useEffect(() => {
    openId.current = id
  }, [id])
  const reduced = useReducedMotion()
  // The owner's answers to a clash, given here or in the Inbox pane, over the ones the service
  // already has; an overlap with none arrives answered Unrelated, as the editor's panel reads one
  // left alone.
  const [answers, answer] = useClashAnswers(r)
  const at = reviews.findIndex((x) => x.id === id)
  // The next suggestion crossfades in (150ms) where the browser can; with reduced motion it cuts.
  // A step through the suggestions takes the place of the address, as a cursor move does, so Esc
  // and Back still lead to the Inbox in one press.
  const go = React.useCallback(
    (to: string) => {
      const open = () => navigate(`/inbox/${to}/review`, undefined, { replace: true })
      if (reduced || !document.startViewTransition) return open()
      document.startViewTransition(() => flushSync(open))
    },
    [reduced],
  )
  // Esc goes back to the Inbox it was opened from, on the card of the suggestion last open.
  const leave = React.useCallback(() => backToList('/inbox', { card: id }), [id])
  // Opening the review is reading its new reply and any mention of you: the Inbox markers go.
  // Opening it also counts as reading it, for "Publish the ones you've read".
  React.useEffect(() => {
    void commentActions.seen(`review:${id}`)
    void commentActions.seenMention(`review:${id}`)
    void write('markOpened', { ids: [id] })
    // Once per suggestion opened.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, me.name])

  // After the last decision: the review shows that everything is handled, with Undo for that last one.
  const [allDone, setAllDone] = React.useState<Finished | null>(null)
  const [allFor, setAllFor] = React.useState(id)
  if (allFor !== id) {
    setAllFor(id)
    setAllDone(null)
  }
  // Focus goes to the change's heading, never to the page top, unless someone is typing.
  const focusChange = React.useCallback(() => {
    requestAnimationFrame(() => {
      if (isTyping(document.activeElement)) return
      document.getElementById('change-heading')?.focus({ preventScroll: true })
    })
  }, [])
  React.useEffect(() => focusChange(), [id, focusChange])

  // Page keys never act while someone types (a note, a comment). Esc closes an open note first,
  // keeping what was written; only then does it go back to the Inbox. "?" is the app's shortcut
  // sheet, which lists these too.
  React.useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!pageKey(e)) return
      if (e.key === 'Escape') return returning ? step({ type: 'cancel' }) : leave()
      if (e.key === 'j' && at < reviews.length - 1) go(reviews[at + 1]!.id)
      if (e.key === 'k' && at > 0) go(reviews[at - 1]!.id)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [at, go, leave, returning, reviews, step])

  if (!r) {
    // An old link: say why it is empty, and offer the next suggestion that still waits. The sender
    // of one that waits on others is told who can review it.
    const waiting = reviews.find((x) => !state.done[x.id])
    const own = sent.find((w) => w.card === id || w.id === id)
    return (
      <div className="flex h-full min-h-0 flex-col">
        <SiteHeader title="Review" />
        <div className="flex flex-1 flex-col items-center justify-center gap-3 p-6 text-center">
          <p className="font-medium">{own ? 'Not yours to review' : 'Nothing to review here'}</p>
          <p className="max-w-sm text-sm text-pretty text-muted-foreground">
            {own
              ? `${own.title} is waiting for ${own.waitingFor}, who can review it. You'll see in your Inbox when it is published or returned.`
              : 'This suggestion is not waiting for you. It may be published, returned or withdrawn, or the link is from before it was.'}
          </p>
          <div className="flex flex-wrap justify-center gap-2">
            {waiting && <Button onClick={() => go(waiting.id)}>Open the next suggestion</Button>}
            <Button variant="outline" onClick={() => backToList('/inbox', { card: undefined })}>
              Back to the Inbox
            </Button>
          </div>
        </div>
      </div>
    )
  }

  // The next suggestion that still waits: after this one, or else the first before it. One being
  // published is not waiting; one refused is.
  const waits = (x: Review) =>
    x.id !== r.id && !state.done[x.id] && ahead[x.id]?.state !== 'publishing'
  const nextWaiting = reviews.find((x, i) => i > at && waits(x)) ?? reviews.find(waits)
  // What a decision did, in a toast with Undo while the service takes it, as Command and Z does
  // from any screen, unless a decision made after it holds the key (`sent`). Undo opens the
  // suggestion again, wherever the person is by then.
  const said = (f: Finished, of: string, sent: Sending) =>
    undo.offer(f.message, f.undo, {
      description: f.description,
      sent,
      onUndone: () => {
        f.afterUndo?.()
        setAllDone((d) => (d?.undo.token === f.undo.token ? null : d))
        if (pathNow() === `/inbox/${of}/review`) focusChange()
        else go(of)
      },
    })
  // A decision sent here: the review moves on once the service said yes, to the next suggestion,
  // or says everything is handled after the last one.
  const onDone = (f: Finished, sent: Sending) => {
    said(f, r.id, sent)
    // The person moved on while it was sending: the write stands, and its toast says so.
    if (openId.current !== r.id) return
    step({ type: 'ok', id: r.id })
    if (nextWaiting) return go(nextWaiting.id)
    setAllDone(f)
    focusChange()
  }
  const onDraft = (d: JSONContent | null) =>
    setDrafts((all) => {
      const { [r.id]: _, ...rest } = all
      return d ? { ...rest, [r.id]: d } : rest
    })
  const first = r.from.split(' ')[0]
  // What each action writes, and what it says it did.
  const commits: Record<ReviewAction, (note?: JSONContent, reason?: string) => Promise<Finished>> =
    {
      publish: async () => {
        const { undo } = await write('publishReview', {
          id: r.id,
          ...(r.clash ? { relations: answers } : {}),
          saveQuestion: savesQuestion(r.id),
        })
        return {
          undo,
          outcome: 'Published',
          message: `Published “${r.title}”`,
          description: publishedWords(r, answers, driversTold),
        }
      },
      archive: async () => {
        const { undo } = await write('archiveReview', { id: r.id })
        return {
          undo,
          outcome: 'Archived',
          message: `Archived “${r.title}”`,
          description: 'Agents stop getting it from the next question.',
        }
      },
      // A withdrawn retirement closes as it is, any other with the owner's reason: nothing changes.
      // A new item or a change is not published, and its sender reads why (Don't publish).
      close: async (_, reason) => {
        const { undo } = await write('closeReview', { id: r.id, ...(reason ? { reason } : {}) })
        return {
          undo,
          outcome: 'Closed',
          message: `Closed “${r.title}”`,
          description: r.retire
            ? reason
              ? 'Nothing changes for agents.'
              : 'Nothing changes: the context item stays live.'
            : r.synced || r.drafted
              ? "It won't be published, so agents never get it."
              : `It won't be published. ${first} reads why in their Inbox.`,
        }
      },
      return: async (words) => {
        // The note becomes the first comment; if the return fails, it stays in the editor. The
        // decision sends a Return only with its note.
        const note = words!
        const { undo } = await write('returnReview', { id: r.id, note })
        onDraft(null)
        return {
          undo,
          outcome: 'Returned',
          message: `Returned “${r.title}” to ${first}`,
          description: `${first} sees your note in the comments. Agents don't get the change, or the note.`,
          // Undo takes the note back out of the comments and keeps it as a draft.
          afterUndo: () => onDraft(note),
        }
      },
    }
  const actions = actionsOf(r, answers)
  // A Publish with another suggestion waiting is answered at once: the review opens that one, and
  // this one's row says Publishing until the service says yes, or why it refused. Nothing says
  // Published before then, and a refusal changed nothing.
  const publishAhead = (to: string) => {
    const { id: of, title } = r
    publishing.start(of)
    const waiting = rememberSending(`Still publishing “${title}”`)
    commits.publish().then(
      (f) => {
        publishing.answered(of)
        said(f, of, waiting)
      },
      (error: unknown) => {
        waiting.failed()
        const e = toApiError(error)
        const refused = { state: 'refused', failure: e.kind, reason: reasonOf(e) } as const
        publishing.refused(of, refused.failure, refused.reason)
        if (isSignedOut(error)) return
        // The title is cut at a few words, and Open sits under the reason, so the reason keeps the
        // toast's width: beside it the words wrapped to a column of four lines.
        toast.error(`Couldn't publish “${clip(title, TOAST_TITLE)}”`, {
          description: refusedWords(refused),
          action: { label: 'Open', onClick: () => go(of) },
          stacked: true,
        })
      },
    )
    go(to)
  }
  // One way to start a write, whichever panel asked: the reducer says whether it may, and holds
  // the action and its note, so a failure is retried as itself.
  const send = (event: Extract<DecisionEvent, { type: 'press' | 'retry' }>) => {
    const next = decide(shown, event)
    if (!online || next === shown || next.kind !== 'sending') return
    if (next.action === 'publish' && nextWaiting) return publishAhead(nextWaiting.id)
    // A Publish refused after the review moved on is tried again here, as a new press.
    const again = shown !== flow
    if (again) publishing.clear(r.id)
    step(again ? { type: 'press', action: next.action, actions } : event)
    const waiting = rememberSending(`${stillWords[next.action]} “${r.title}”`)
    commits[next.action](next.note, next.reason).then(
      (f) => onDone(f, waiting),
      (error: unknown) => {
        waiting.failed()
        const { kind } = toApiError(error)
        step({ type: 'error', id: r.id, failure: kind, reason: reasonOf(toApiError(error)) })
      },
    )
  }
  const undoAllDone = () => {
    if (!allDone) return
    const { afterUndo } = allDone
    void undo.takeBack(allDone.undo).then((back) => {
      if (!back) return
      setAllDone(null)
      focusChange()
      afterUndo?.()
    })
  }
  const decision = {
    r,
    flow: shown,
    actions,
    online,
    ask: (action: AskedAction) => {
      const asked: DecisionEvent = { type: 'ask', action, actions }
      if (decide(flow, asked) === flow) return
      step(asked)
      // Returning from the phone's bar opens the note where the decision is written.
      if (action === 'return')
        requestAnimationFrame(() =>
          document
            .getElementById('decision')
            ?.scrollIntoView({ block: 'start', behavior: 'smooth' }),
        )
    },
    cancel: () => step({ type: 'cancel' }),
    press: (action: ReviewAction) =>
      send({
        type: 'press',
        action,
        actions,
        ...(action === 'close' ? { reason: closeReasons[r.id] ?? '' } : {}),
      }),
    sendNote: (note: JSONContent) => send({ type: 'press', action: 'return', actions, note }),
    // A failed note goes again as the editor holds it now, so an edit made after the failure is sent.
    retry: () =>
      send({ type: 'retry', actions, note: drafts[r.id], reason: closeReasons[r.id] ?? '' }),
    draft: drafts[r.id],
    onDraft,
    closeReason: closeReasons[r.id] ?? '',
    onCloseReason: (reason: string) => setCloseReasons((all) => ({ ...all, [r.id]: reason })),
  }
  const queue = (
    <Queue current={r.id} onPick={(to) => (setQueueOpen(false), setQueuePeek(false), go(to))} />
  )
  // The owners of the domain: their comments say "Owner", since their word settles it.
  const owners = domains[state.cards.find((c) => c.id === r.id)?.domain ?? '']?.owners ?? []
  // A thread is on the source: from the preview, going to one shows the source first.
  const toThread = (threadId: string) => {
    if (view === 'source') return goToThread(threadId)
    setPreview(false)
    requestAnimationFrame(() => requestAnimationFrame(() => goToThread(threadId)))
  }
  const threadsSummary = (
    <SourceThreadsSummary
      key={`threads-${r.id}`}
      subject={`review:${r.id}`}
      versions={r.versions}
      onGo={toThread}
    />
  )
  const side = (
    <>
      {threadsSummary}
      <TryItPanel key={`try-${r.id}`} r={r} />
      <Decision key={`d-${r.id}`} {...decision} barBelow={isMobile} />
    </>
  )

  return (
    <RelationContext.Provider value={[answers, answer]}>
      <div key={r.id} className="flex h-full min-h-0 flex-col bg-background">
        <SiteHeader
          deep={{ href: `/inbox?card=${r.id}`, label: 'Back to the Inbox', onBack: leave }}
          more={
            <DropdownMenuItem onClick={() => setQueueOpen(true)}>
              <ListIcon />
              Waiting suggestions
            </DropdownMenuItem>
          }
          title={
            <Breadcrumb className="min-w-0">
              <BreadcrumbList className="flex-nowrap text-sm">
                <BreadcrumbItem data-narrow="gone">
                  <BreadcrumbLink href={`/inbox?card=${r.id}`} onClick={plainClick(leave)}>
                    Inbox
                  </BreadcrumbLink>
                </BreadcrumbItem>
                <BreadcrumbSeparator data-narrow="gone" />
                <BreadcrumbItem data-narrow="gone">
                  <span>Review</span>
                </BreadcrumbItem>
                <BreadcrumbSeparator data-narrow="gone" />
                <BreadcrumbItem className="min-w-0">
                  <h1 className="flex min-w-0">
                    <BreadcrumbPage className="flex min-w-0 items-center gap-1.5 font-medium">
                      {r.agent && (
                        <BotIcon aria-hidden className="size-3.5 shrink-0 text-muted-foreground" />
                      )}
                      <span className="truncate">{r.title}</span>
                    </BreadcrumbPage>
                  </h1>
                </BreadcrumbItem>
              </BreadcrumbList>
            </Breadcrumb>
          }
        >
          <span data-narrow="gone" className="shrink-0 text-xs text-muted-foreground tabular-nums">
            {at + 1} of {reviews.length}
          </span>
          <div className="flex items-center gap-1">
            <Tooltip>
              <TooltipTrigger
                render={
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label="Keyboard shortcuts"
                    className="pointer-coarse:hidden"
                    onClick={() => openOverlay('shortcuts')}
                  />
                }
              >
                <KeyboardIcon />
              </TooltipTrigger>
              <TooltipContent>
                Keyboard shortcuts <Kbd>?</Kbd>
              </TooltipContent>
            </Tooltip>
            <ViewToggle
              pressed={view === 'preview'}
              onPressedChange={setPreview}
              icon={<EyeIcon />}
              // On a phone the header keeps room for the title: the icon alone, named for a screen reader.
              text={isMobile ? undefined : 'Preview'}
              on="Show the preview"
              off="Show the source"
            />
            {!isMobile && (
              <>
                <Tooltip>
                  <TooltipTrigger
                    render={
                      <Button
                        variant="ghost"
                        size="icon"
                        aria-label="Previous suggestion"
                        disabled={at === 0}
                        onClick={() => go(reviews[at - 1]!.id)}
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
                        aria-label="Next suggestion"
                        disabled={at === reviews.length - 1}
                        onClick={() => go(reviews[at + 1]!.id)}
                      />
                    }
                  >
                    <ChevronDownIcon />
                  </TooltipTrigger>
                  <TooltipContent>
                    Next <Kbd>J</Kbd>
                  </TooltipContent>
                </Tooltip>
              </>
            )}
          </div>
        </SiteHeader>
        {/* Under a finger every control below the header is at least 44px, the phone bar's actions too. */}
        <div ref={paneRef} className={cn('@container/main flex min-h-0 flex-1', TOUCH)}>
          {!isMobile && (
            <ResizableAside
              side="left"
              storageKey="review-queue"
              defaultWidth={264}
              min={220}
              max={360}
              label="Waiting suggestions"
              collapsed={!roomy && !queuePeek}
              onCollapsedChange={(c) => setQueuePeek(!c)}
              rail={<QueueRail count={reviews.length} onShow={() => setQueuePeek(true)} />}
              railWidth={48}
              className="border-r"
            >
              {queue}
            </ResizableAside>
          )}
          <main className="@container min-w-0 flex-1 overflow-y-auto">
            {allDone ? (
              <AllDone last={allDone} title={r.title} onUndo={undoAllDone} />
            ) : (
              <>
                {/* The next suggestion fades in after a decision or J and K, so the change is seen. */}
                <div className="mx-auto flex max-w-3xl animate-in flex-col gap-8 px-4 py-6 duration-(--dur-3) fade-in-0 sm:px-8 sm:py-10">
                  <Summary r={r} stats={view === 'source' ? <SourceStats r={r} /> : undefined} />
                  <div className="flex flex-col gap-4 border-t pt-6">
                    <TheChange r={r} view={view} me={me.name} owners={owners} />
                    <ReadMark r={r} />
                  </div>
                  <CommentBox
                    key={r.id}
                    subject={`review:${r.id}`}
                    versions={r.versions}
                    me={me.name}
                    owners={owners}
                    note={
                      r.agent
                        ? `Sent by ${r.agent}, with ${r.from}'s OK. ${r.from.split(' ')[0]} answers here; agents never read or write comments.`
                        : undefined
                    }
                    className="border-t pt-6"
                  />
                </div>
                {!wide && <div className="border-t">{side}</div>}
              </>
            )}
          </main>
          {/* Beside the change when there is room, under it when there isn't: once, never twice. */}
          {wide && !allDone && (
            <ResizableAside
              side="right"
              storageKey="review-side"
              defaultWidth={340}
              min={300}
              max={480}
              label="Try it and decide"
              className="border-l"
            >
              {/* The shared panel: Try it scrolls in the body; the decision stays in reach as the footer. */}
              <Panel
                title="Try it and decide"
                footer={<Decision key={`d-${r.id}`} {...decision} barBelow={isMobile} />}
              >
                {threadsSummary}
                <TryItPanel key={`try-${r.id}`} r={r} />
              </Panel>
            </ResizableAside>
          )}
        </div>
        {/* On a phone the decision stays in reach: a bar along the bottom edge. */}
        {isMobile && !allDone && (
          <Decision
            key={`bar-${r.id}`}
            {...decision}
            variant="bar"
            onStep={(d) => go(reviews[at + d]!.id)}
          />
        )}
        {/* Which suggestion is open, said once for a screen reader after J, K or a decision. */}
        <p role="status" aria-live="polite" className="sr-only">
          {allDone
            ? `All ${reviews.length} handled.`
            : `Suggestion ${at + 1} of ${reviews.length}: ${r.title}`}
        </p>
        <ArchiveDialog {...decision} />
        <CloseDialog {...decision} />
        <Sheet open={queueOpen} onOpenChange={setQueueOpen}>
          <SheetContent side="left" className="w-popover-phone gap-0 bg-background p-0">
            <SheetHeader className="border-b">
              <SheetTitle>Waiting for {me.name.split(' ')[0]}</SheetTitle>
            </SheetHeader>
            {queue}
          </SheetContent>
        </Sheet>
      </div>
    </RelationContext.Provider>
  )
}
