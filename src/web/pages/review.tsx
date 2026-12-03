import * as React from 'react'
import { CircleDashedIcon, PlusIcon } from '@/components/icons'
import { cn, midSentence } from '@/lib/utils'
import { DockFrame, DockMissing } from '@/components/dock'
import { AgentAvatar, PersonAvatar } from '@/components/footnote/bits'
import { KindLabel } from '@/components/footnote/review-parts'
import { ToolLogo } from '@/components/footnote/tool-logo'
import { lookOf } from '@/model/integrations'
import { newValuesWords, type Review } from '@/model/review'
import { navigate } from '@/lib/router'
import { useInbox, useReviews } from '@/api/queries'
import { AskedAbout, PaneFoot, PaneHead, PrimaryAction } from '@/components/footnote/inbox-pane'
import { paneState, reviewAction, reviewFollows, type PaneState } from '@/model/inbox-pane'
import type { DomainId } from '@/model/items'

// Reviewing a suggestion, in two places. The quick view (in the Inbox pane and the dock) leads with
// the suggestion as agents will read it, its change marked in place, and opens the review; it
// never publishes. The full-screen review is where you work: the queue of waiting suggestions on
// the left, the change in the middle, Try it and the decision on the right. Both have the change
// as the comparison too: the Fields table and the text, now and suggested, every change at once.

/* ---------- the summary, shared by both ---------- */

/**
 * Who sent a suggestion, and when. `short` is the quick view's line under the summary: who and
 * where it came from, without the review's longer account of a draft or a read.
 */
export function Sender({ r, when, short }: { r: Review; when?: string; short?: boolean }) {
  if (r.drafted && short)
    return (
      <p className="flex items-center gap-2 text-sm text-muted-foreground">
        <CircleDashedIcon aria-hidden className="size-4 shrink-0" />
        <span>A draft from what agents asked and {r.drafted.from}</span>
      </p>
    )
  if (r.drafted)
    return (
      <p className="flex items-center gap-2 text-sm text-muted-foreground">
        <span
          aria-hidden
          className="flex size-7 shrink-0 items-center justify-center rounded-full border border-dashed border-muted-foreground/60"
        >
          <CircleDashedIcon className="size-3.5" />
        </span>
        <span>
          <span className="font-medium text-foreground">A draft</span> from {r.drafted.questions}{' '}
          questions agents asked this week and {r.drafted.from}. Nobody has checked it yet.
        </span>
      </p>
    )
  if (r.synced)
    return (
      <p className="flex items-center gap-2 text-sm text-muted-foreground">
        <ToolLogo c={lookOf(r.synced.connector)} size="sm" />
        <span>
          From <span className="font-medium text-foreground">{r.synced.tool}</span>,{' '}
          {r.synced.folder}, read {midSentence(when ?? r.synced.read)}
          {short ? '' : '. Created by the read, not by a person.'}
        </span>
      </p>
    )
  return (
    <p className="flex items-center gap-2 text-sm text-muted-foreground">
      {r.agent ? <AgentAvatar /> : <PersonAvatar name={r.from} />}
      <span>
        {r.agent ? (
          <>
            <span className="font-medium text-foreground">{r.agent}</span>, with{' '}
            <span className="font-medium text-foreground">{r.from}</span>'s OK, {when ?? r.on}
          </>
        ) : (
          <>
            <span className="font-medium text-foreground">{r.from}</span>,{' '}
            {r.helped
              ? 'written with writing help'
              : r.via === 'editor'
                ? 'in the editor'
                : `from ${r.via}`}
            , {when ?? r.on}
          </>
        )}
      </span>
    </p>
  )
}

export function Summary({
  r,
  size = 'lg',
  stats,
}: {
  r: Review
  size?: 'lg' | 'md'
  /** What the change counts, in place of the counts by kind: the review's source says lines and fields. */
  stats?: React.ReactNode
}) {
  const changed = r.counts.reduce((n, c) => n + c.n, 0)
  return (
    <div className="flex flex-col gap-4">
      <Sender r={r} />
      {/* The full review moves focus here after J, K or a decision, so the next Tab starts at the change. */}
      <h2
        id={size === 'lg' ? 'change-heading' : undefined}
        tabIndex={size === 'lg' ? -1 : undefined}
        className={cn(
          'leading-snug font-semibold tracking-tight text-balance outline-none',
          size === 'lg' ? 'text-xl sm:text-2xl' : 'text-xl',
        )}
      >
        {r.summary}
      </h2>
      {stats ?? (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          {r.counts.map((c) => (
            <KindLabel key={c.kind} kind={c.kind} n={c.n} />
          ))}
          {r.unchanged.length > 0 && (
            <span className="text-xs text-muted-foreground tabular-nums">
              {r.unchanged.length} fields unchanged
            </span>
          )}
          <span className="sr-only">{changed} changed</span>
        </div>
      )}
      {r.formattingOnly && (
        <p className="rounded-frame border border-dashed bg-muted/40 px-3 py-2 text-sm">
          <span className="font-medium">Formatting only. The words are the same.</span>{' '}
          <span className="text-muted-foreground">
            {r.counts[0]!.n} formatting changes, no words or links changed.
          </span>
        </p>
      )}
      {/* The values that moved are not repeated here: the comparison below marks each one. */}
      {r.note && (
        <blockquote className="border-l-2 pl-3 text-sm text-muted-foreground italic">
          “{r.note}”
        </blockquote>
      )}
    </div>
  )
}

/* ---------- the quick view ---------- */

/** The values a suggestion adds, which publishing it publishes too (values without figures). */
export function NewValues({ values }: { values: NonNullable<Review['newValues']> }) {
  return (
    <p className="flex items-start gap-2 text-sm">
      <PlusIcon aria-hidden className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
      <span>{newValuesWords(values)}</span>
    </p>
  )
}

/** The quick view's body, loaded once a suggestion is opened: the first screen loads this module. */
const SuggestionLead = React.lazy(() => import('@/components/footnote/suggestion-lead'))

/**
 * What the Inbox pane and the dock show under the card's head: the suggestion itself, as agents
 * will read it, and what needs a look, with what agents will say and every field folded under it
 * (components/footnote/suggestion-lead.tsx). `asked` is what agents asked about, for a Nothing
 * written yet card's draft, never their words.
 */
export function QuickReview({ r, asked }: { r: Review; asked?: React.ReactNode }) {
  return (
    <React.Suspense fallback={<div className="h-40" />}>
      <SuggestionLead r={r} asked={asked} />
    </React.Suspense>
  )
}

/** The head of a suggestion's quick view: its state, title, summary and a short line on who sent it. */
export function QuickHead({
  r,
  state = paneState({ type: r.drafted ? 'gap' : 'suggestion' }, r),
  title = r.title,
  domain,
  when,
}: {
  r: Review
  /** The card's state, when the card is known; otherwise the review's own. */
  state?: PaneState
  /** The card's title, which names what agents asked for a draft; otherwise the review's own. */
  title?: string
  domain?: DomainId
  when?: string
}) {
  return (
    <PaneHead
      state={state}
      domain={domain}
      title={title}
      // A new item's text leads the body, so its first sentence is not said twice; one its sender
      // took back no longer does what the summary says.
      summary={r.mode === 'new' || r.retire?.withdrawn ? undefined : r.summary}
      from={<Sender r={r} when={when} short />}
    />
  )
}

/** The review in the dock: the quick view, and the decision it opens. No publishing here. */
export function ReviewSheet({ cardId }: { cardId: string }) {
  const r = useReviews().find((x) => x.id === cardId)
  const state = useInbox()
  if (!r)
    return (
      <DockFrame title="Review">
        <DockMissing>Nothing to review here. Someone may have handled it already.</DockMissing>
      </DockFrame>
    )
  const done = state.done[r.id]
  const card = state.cards.find((c) => c.id === r.id)
  return (
    // The bar names what it is, quietly, as a peek's does; the title is in the head, once.
    <DockFrame
      title="Review"
      quietTitle
      foot={
        done ? (
          <p className="flex h-bar items-center px-4 text-sm text-muted-foreground @md:px-7">
            {done.label}.
          </p>
        ) : (
          <PaneFoot follows={reviewFollows(r)}>
            <PrimaryAction keyHint={false} onClick={() => navigate(`/inbox/${r.id}/review`)}>
              {reviewAction(r)}
            </PrimaryAction>
          </PaneFoot>
        )
      }
    >
      <QuickHead r={r} title={card?.title} domain={card?.domain} />
      <div className="px-4 pb-6 @md:px-7">
        <QuickReview
          r={r}
          asked={card?.gap && <AskedAbout scope={card.gap.scope} times={card.gap.times} />}
        />
      </div>
    </DockFrame>
  )
}
