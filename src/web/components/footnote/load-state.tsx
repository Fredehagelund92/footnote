import * as React from 'react'
import { ViewTransition } from 'react'
import { CloudAlertIcon, RefreshCwIcon, WifiOffIcon } from '@/components/icons'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { NotFound } from '@/components/footnote/not-found'
import { Skeleton } from '@/components/ui/skeleton'
import { ArrivedAfterWait, useDelayedBusy } from '@/lib/loading'
import { useOnline } from '@/lib/send'
import { toApiError } from '@/api/errors'
import { PRODUCT } from '@/lib/brand'
import { CopiedIcon, useCopied } from '@/components/footnote/copied-icon'

// Loading, a failed load and being offline, said calmly in the page's own shape: skeleton rows
// where the rows go, a sheet where the document goes, and one centred message with Try again when a load fails.

/** Rows of a list while it loads: hairline rows at the list's own height. */
export function ListSkeleton({ rows = 8, className }: { rows?: number; className?: string }) {
  return (
    <div
      role="status"
      aria-busy="true"
      aria-label="Loading"
      className={cn('flex flex-col', className)}
    >
      <div className="flex h-11 items-center gap-3 border-b px-4">
        <Skeleton className="h-4 w-24" />
        <Skeleton className="ml-auto h-7 w-56 max-w-2/5" />
      </div>
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="flex h-12 items-center gap-3 border-b px-4">
          <Skeleton className="size-4 shrink-0 rounded-full" />
          <Skeleton className="h-3.5" style={{ width: `${38 + ((i * 17) % 34)}%` }} />
          <Skeleton className="ml-auto h-3.5 w-20 max-sm:hidden" />
          <Skeleton className="h-3.5 w-12" />
        </div>
      ))}
    </div>
  )
}

/** A document while it loads: the title, a few lines of text, the owner line. */
export function PageSkeleton() {
  return (
    <div role="status" aria-busy="true" aria-label="Loading" className="flex flex-col gap-4">
      <Skeleton className="h-8 w-3/4" />
      <div className="mt-2 flex max-w-reading flex-col gap-2.5">
        <Skeleton className="h-4 w-full" />
        <Skeleton className="h-4 w-11/12" />
        <Skeleton className="h-4 w-2/3" />
      </div>
      <div className="mt-4 flex flex-col gap-2 border-t pt-4">
        <Skeleton className="h-3.5 w-1/2" />
        <Skeleton className="h-3.5 w-1/3" />
      </div>
    </div>
  )
}

/** A side panel while its item loads: a few labelled sections of short lines. */
export function SideSkeleton() {
  return (
    <div role="status" aria-busy="true" aria-label="Loading" className="flex flex-col">
      {[3, 4, 2].map((n, i) => (
        <div key={i} className="flex flex-col gap-2.5 border-b px-4 py-4">
          <Skeleton className="h-3.5 w-24" />
          {Array.from({ length: n }, (_, j) => (
            <Skeleton key={j} className="h-3" style={{ width: `${55 + (((i + j) * 11) % 35)}%` }} />
          ))}
        </div>
      ))}
    </div>
  )
}

/** Observability's numbers while they load: the four cells, each a label, a number and a line. */
export function KpiSkeleton({ n = 4 }: { n?: number }) {
  return (
    <div className="grid grid-cols-2 gap-px border-t bg-border @3xl/main:grid-cols-4">
      {Array.from({ length: n }, (_, i) => (
        <div key={i} className="flex flex-col gap-2 bg-background px-4 py-3 md:px-5 md:py-4">
          <Skeleton className="h-3 w-24" />
          <Skeleton className="h-7 w-16" />
          <Skeleton className="h-3 w-28" />
        </div>
      ))}
    </div>
  )
}

/** A chart while it loads: its title and line, then bars at rest along the baseline. */
export function ChartSkeleton({ height = 260 }: { height?: number }) {
  return (
    <div className="flex flex-col gap-3 px-4 py-4 md:px-5">
      <Skeleton className="h-4 w-36" />
      <Skeleton className="h-3 w-64 max-w-full" />
      <div className="mt-2 flex items-end gap-skeleton border-b px-skeleton-pad" style={{ height }}>
        {[48, 62, 30, 26, 70, 58, 50].map((h, i) => (
          <Skeleton key={i} className="flex-1 rounded-none" style={{ height: `${h}%` }} />
        ))}
      </div>
    </div>
  )
}

/** Rows inside a frame: a dot or icon, a line and a short line, a number at the end. */
export function RowsSkeleton({ rows = 6, tall }: { rows?: number; tall?: boolean }) {
  return (
    <div className="flex flex-col">
      {Array.from({ length: rows }, (_, i) => (
        <div
          key={i}
          className={cn('flex items-center gap-3 border-t px-4 md:px-5', tall ? 'h-16' : 'h-12')}
        >
          <Skeleton className="size-4 shrink-0 rounded-full" />
          <div className="flex min-w-0 flex-1 flex-col gap-1.5">
            <Skeleton className="h-3.5" style={{ width: `${35 + ((i * 17) % 30)}%` }} />
            {tall && <Skeleton className="h-3" style={{ width: `${25 + ((i * 11) % 25)}%` }} />}
          </div>
          <Skeleton className="h-3.5 w-12" />
        </div>
      ))}
    </div>
  )
}

/** After this many failed tries the request id is offered: the first failure is likely a blip. */
const ID_FROM_TRY = 2
/** How long a read refused as too many at once waits before it is tried again, in seconds. */
const BUSY_WAIT = 10

/**
 * What a failed load says, by what failed: the service answering with an error, no answer at all,
 * or too many requests at once. Nothing says "check the connection" unless the connection is out.
 */
export function failureWords(error: unknown, what: string, retriesItself = true) {
  // A read that gave no reason failed; only one that is known to have got no answer says so.
  const failure = toApiError(error)
  if (error === undefined)
    return {
      title: `${PRODUCT} couldn't load ${what}.`,
      body: 'The service hit an error. Nothing is lost.',
    }
  if (failure.status === 429)
    return {
      title: `${PRODUCT} is busy.`,
      body: `Too many reads at once for ${what}. ${retriesItself ? 'It tries again by itself.' : 'Try again in a moment.'}`,
    }
  if (failure.kind === 'unanswered')
    return {
      title: `No answer from ${PRODUCT}.`,
      body: retriesItself
        ? `Nothing is lost. ${what[0]?.toUpperCase() ?? ''}${what.slice(1)} loads by itself when ${PRODUCT} answers again.`
        : `Nothing is lost. Try again when ${PRODUCT} answers.`,
    }
  return {
    title: `${PRODUCT} couldn't load ${what}.`,
    body: 'The service hit an error. Nothing is lost.',
  }
}

export function RequestId({ id }: { id: string }) {
  const [copied, copy] = useCopied()
  return (
    <div className="flex max-w-full flex-col items-center gap-1 text-xs text-muted-foreground">
      <p>If it keeps happening, give your admin this id.</p>
      <button
        type="button"
        onClick={() => copy(id)}
        className="inline-flex max-w-full items-center gap-1.5 rounded-sm font-mono break-all text-foreground outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
      >
        {id}
        <CopiedIcon copied={copied} className="shrink-0" />
        <span className="sr-only">Copy the id</span>
      </button>
    </div>
  )
}

/**
 * A load that failed: what didn't load and why, that nothing is lost, and Try again, centred in the
 * region that was to show it. From the second failure it also gives the request id, with Copy, for
 * an admin to look up. A read refused as too many at once tries again by itself after ten seconds,
 * counting down. Offline there is nothing to retry: it says so, and the read goes again by itself
 * when the connection is back.
 */
export function LoadError({
  what,
  onRetry,
  className,
  error,
  failures = 1,
}: {
  what: string
  onRetry: () => void
  className?: string
  /** What the read failed with: it words the failure and gives the request id. */
  error?: unknown
  /** How many times the read has failed: the request id comes from the second. */
  failures?: number
}) {
  const online = useOnline()
  const failure = toApiError(error)
  const words = failureWords(error, what)
  const busy = failure.status === 429
  const [count, setCount] = React.useState({ error, left: BUSY_WAIT })
  const left = count.error === error ? count.left : BUSY_WAIT
  const retry = React.useRef(onRetry)
  React.useEffect(() => {
    retry.current = onRetry
  })
  React.useEffect(() => {
    if (!busy || !online) return
    let n = BUSY_WAIT
    const tick = window.setInterval(() => {
      n -= 1
      if (n <= 0) {
        n = BUSY_WAIT
        retry.current()
      }
      setCount({ error, left: n })
    }, 1000)
    return () => window.clearInterval(tick)
  }, [busy, online, error])
  const id = failure.requestId
  return (
    <div
      role="alert"
      className={cn(
        'flex h-full min-h-48 animate-in flex-col items-center justify-center gap-3 p-6 text-center duration-(--dur-2) fade-in-0',
        className,
      )}
    >
      {online ? (
        <CloudAlertIcon aria-hidden className="size-5 shrink-0 text-muted-foreground" />
      ) : (
        <WifiOffIcon aria-hidden className="size-5 shrink-0 text-muted-foreground" />
      )}
      <div className="max-w-md min-w-0 text-sm">
        {online ? (
          <>
            <p className="font-medium">{words.title}</p>
            <p className="text-muted-foreground">
              {words.body}
              {busy && left > 0 ? ` Trying again in ${left} s.` : ''}
            </p>
          </>
        ) : (
          <>
            <p className="font-medium">Couldn't load {what}.</p>
            <p className="text-muted-foreground">
              You're offline. It loads by itself when the connection is back.
            </p>
          </>
        )}
      </div>
      {online && (
        <Button variant="outline" onClick={onRetry}>
          <RefreshCwIcon data-icon="inline-start" />
          Try again
        </Button>
      )}
      {online && id && failures >= ID_FROM_TRY && <RequestId id={id} />}
    </div>
  )
}

/** A context item's page, or its editor, when the item is not there. */
export function NoSuchItem() {
  return (
    <NotFound
      title="There is no context item here"
      way={{ href: '/context', label: 'Open Context' }}
    >
      It may be a draft only its writer can see, or one that was deleted, or the link may be old.
    </NotFound>
  )
}

/**
 * A refresh that failed on a page already on screen: one quiet line above it, with Try again. The page
 * stays as it was, with what was typed in it.
 */
export function RefreshError({
  what,
  onRetry,
  className,
}: {
  what: string
  onRetry: () => void
  className?: string
}) {
  return (
    <div
      role="status"
      className={cn(
        'flex min-h-9 animate-in items-center gap-2 border-b bg-muted px-4 py-1.5 text-sm duration-(--dur-2) fade-in-0',
        className,
      )}
    >
      <CloudAlertIcon aria-hidden className="size-4 shrink-0 text-muted-foreground" />
      <span className="min-w-0 flex-1">
        <span className="font-medium">Couldn't refresh {what}.</span>{' '}
        <span className="text-muted-foreground">What you see may be out of date.</span>
      </span>
      <Button variant="ghost" onClick={onRetry}>
        <RefreshCwIcon data-icon="inline-start" />
        Try again
      </Button>
    </div>
  )
}

/**
 * What Loadable needs of a read: TanStack Query's own states. `isRefetchError` is a failure of a
 * read that has already brought its data: the page has something to show. `isPaused` is a read
 * waiting for the connection: offline, nothing is sent.
 */
export type LoadState = {
  isPending: boolean
  isError: boolean
  isRefetchError: boolean
  isFetching: boolean
  isPaused: boolean
  refetch: () => unknown
  /** What the read failed with, and how many times it has: they word the failure (LoadError). */
  error?: unknown
  errorUpdateCount?: number
}

/**
 * One state for several reads of one region: it waits for all, and fails when one does. It is a
 * failed refresh only when every read that failed has data to show.
 */
export function allLoaded(...reads: LoadState[]): LoadState {
  const failed = reads.filter((r) => r.isError)
  return {
    isPending: reads.some((r) => r.isPending && !r.isError),
    isError: failed.length > 0,
    isRefetchError: failed.length > 0 && failed.every((r) => r.isRefetchError),
    isFetching: reads.some((r) => r.isFetching),
    isPaused: reads.some((r) => r.isPending && r.isPaused),
    refetch: () => failed.forEach((r) => r.refetch()),
    error: failed[0]?.error,
    errorUpdateCount: Math.max(0, ...failed.map((r) => r.errorUpdateCount ?? 0)),
  }
}

/** What a read shows now: see `useLoadPhase`. */
export type LoadPhase = 'quiet' | 'skeleton' | 'failed' | 'content'

/**
 * Where a read is, by the loading rules: `quiet` for the first 150ms of a load (nothing yet, so a
 * fast load never flashes a skeleton), `skeleton` after that, held at least 300ms, `failed` when a
 * load ended in an error with nothing to show, or waits offline with nothing to show (LoadError
 * says the connection is out), and `content` otherwise. `refreshFailed` is a
 * refresh that failed on a page already shown, and `waited` that the person saw the skeleton.
 * Loadable swaps a whole region by it; a page that draws its frame at once (a list's bar and
 * table head) reads it to hold back only its rows.
 */
export function useLoadPhase(query: LoadState) {
  // A read that failed with nothing to show; one that failed on a refresh keeps its page.
  const loadFailed = query.isError && !query.isRefetchError
  // A first load waiting offline is never sent: a skeleton for it would never end. A retry also
  // waits while the tab is hidden; that one goes on its own when the tab is back.
  const online = useOnline()
  const offline = query.isPending && query.isPaused && !online
  const failed = (loadFailed && !query.isFetching) || offline
  const refreshFailed = query.isRefetchError && !query.isFetching
  // Pending is the first load; a failed one read again is a retry.
  const busy = !offline && ((query.isPending && !query.isError) || (loadFailed && query.isFetching))
  const shown = useDelayedBusy(busy)
  // Whether the person saw the skeleton: what arrives after it may grow in, once.
  const [waited, setWaited] = React.useState(false)
  if (shown && !waited) setWaited(true)
  const phase: LoadPhase = shown ? 'skeleton' : busy ? 'quiet' : failed ? 'failed' : 'content'
  return { phase, refreshFailed, waited }
}

/**
 * Shows its content, or the loading or failed state of `query`, the read it shows. A load that ends
 * within 150ms shows nothing in between; a longer one shows the page-shaped skeleton for at least
 * 300ms, and the content then fades in through a <ViewTransition>. A failed load says so with Try again,
 * which reads again. A refresh that fails on a page already shown keeps the page, and says so in one
 * line above it. `quiet` is a second region of the same load (a side panel): it shows its own
 * skeleton, and leaves the failure to the main region.
 */
export function Loadable({
  what,
  skeleton,
  children,
  errorClassName,
  refreshClassName,
  quiet,
  query,
}: {
  what: string
  skeleton: React.ReactNode
  children: React.ReactNode
  errorClassName?: string
  /** Where the line of a failed refresh sits in the page: the page's own padding or margin. */
  refreshClassName?: string
  quiet?: boolean
  query: LoadState
}) {
  const { phase, refreshFailed, waited } = useLoadPhase(query)
  if (phase === 'skeleton')
    return (
      <ViewTransition key="loading" exit="vt-leave">
        <div>{skeleton}</div>
      </ViewTransition>
    )
  // Under 150ms: nothing yet, so a fast load never flashes a skeleton.
  if (phase === 'quiet')
    return <div role="status" aria-busy="true" aria-label="Loading" className="min-h-24" />
  if (phase === 'failed')
    return quiet ? null : (
      <LoadError
        what={what}
        className={errorClassName}
        error={query.error}
        failures={query.errorUpdateCount}
        onRetry={() => void query.refetch()}
      />
    )
  // The line takes its own place beside the content, so the content stays mounted as it comes and goes.
  return (
    <>
      {refreshFailed && !quiet && (
        <RefreshError
          what={what}
          className={refreshClassName}
          onRetry={() => void query.refetch()}
        />
      )}
      <ViewTransition key="content" enter="vt-arrive" update="none">
        <ArrivedAfterWait.Provider value={waited}>{children}</ArrivedAfterWait.Provider>
      </ViewTransition>
    </>
  )
}

/** Offline: one quiet line across the top of the page; what people write stays on this device. */
export function OfflineBanner() {
  const online = useOnline()
  if (online) return null
  return (
    <div
      role="status"
      className="flex min-h-9 shrink-0 items-center gap-2 border-b bg-muted px-4 py-1.5 text-sm md:px-6"
    >
      <WifiOffIcon aria-hidden className="size-4 shrink-0 text-muted-foreground" />
      <span>
        <span className="font-medium">You're offline.</span>{' '}
        <span className="text-muted-foreground">
          What you write stays on this device; publishing waits until you're back.
        </span>
      </span>
    </div>
  )
}
