import * as React from 'react'
import { useQueryErrorResetBoundary } from '@tanstack/react-query'
import { mockControls } from '@/api'
import { ApiError } from '@/api/errors'
import { PRODUCT } from '@/lib/brand'
import { CircleAlertIcon } from '@/components/icons'
import { LoadError } from '@/components/footnote/load-state'
import { Button } from '@/components/ui/button'
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from '@/components/ui/empty'

/** Try again on a screen: the reads that failed are read again (the mock's service is back). */
export function useReadsReset() {
  const { reset } = useQueryErrorResetBoundary()
  return () => {
    mockControls?.retried()
    reset()
  }
}

/**
 * A region of a page whose shared read failed, said in its own place, so the rest of the page
 * stays: the comments under an item, not the item.
 */
export function RegionBoundary({ what, children }: { what: string; children: React.ReactNode }) {
  const reset = useReadsReset()
  return (
    <ErrorBoundary region={what} onReset={reset}>
      {children}
    </ErrorBoundary>
  )
}

// Catches a screen that fails to render or to load (a lazy chunk the server no longer serves), so
// one broken page shows what happened and a way back instead of blanking the whole app. A panel
// says so inside its own frame (`frame`), so it keeps its title and Close. A read the service
// failed, that this screen needs, is said as that: with Try again, which reads it again
// (`onReset`), and the request id an admin can look up.
export class ErrorBoundary extends React.Component<
  {
    children: React.ReactNode
    /** What failed, as the message names it: a page, or a panel. */
    what?: 'page' | 'panel'
    frame?: (body: React.ReactNode) => React.ReactNode
    /** What a region of a page is called: a read it needs that failed is said in its place. */
    region?: string
    /** Called before Try again draws the screen again: lets the reads that failed be read again. */
    onReset?: () => void
  },
  { error: Error | null }
> {
  override state = { error: null as Error | null }

  static getDerivedStateFromError(error: Error) {
    return { error }
  }

  override componentDidCatch(error: Error) {
    console.error('[footnote] a screen failed:', error)
  }

  override render() {
    const { error } = this.state
    const { children, what = 'page', frame = (body) => body, onReset, region } = this.props
    if (!error) return children
    const retry = () => {
      onReset?.()
      this.setState({ error: null })
    }
    if (error instanceof ApiError && region) return <LoadError what={region} onRetry={retry} />
    if (error instanceof ApiError) {
      const unanswered = error.kind === 'unanswered'
      return frame(
        <Empty className="h-full" role="alert">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <CircleAlertIcon />
            </EmptyMedia>
            <EmptyTitle>{`This ${what} didn't load`}</EmptyTitle>
            <EmptyDescription>
              {unanswered
                ? `${PRODUCT} didn't answer. Check your connection, then try again.`
                : `${PRODUCT} couldn't read what this ${what} needs. Nothing is lost.`}
            </EmptyDescription>
          </EmptyHeader>
          <EmptyContent>
            <Button onClick={retry}>Try again</Button>
            {error.requestId && (
              <p className="max-w-full text-xs break-all text-muted-foreground">
                Request id <span className="font-mono">{error.requestId}</span>
              </p>
            )}
          </EmptyContent>
        </Empty>,
      )
    }
    const load =
      /dynamically imported module|Importing a module script failed|Failed to fetch/i.test(
        error.message,
      )
    return frame(
      <Empty className="h-full">
        <EmptyHeader>
          <EmptyMedia variant="icon">
            <CircleAlertIcon />
          </EmptyMedia>
          <EmptyTitle>{load ? `This ${what} didn't load` : `This ${what} hit an error`}</EmptyTitle>
          <EmptyDescription>
            {load
              ? `This ${what} couldn't be loaded. Check your connection, then reload.`
              : `This ${what} stopped working. Reload the page to go on.`}
          </EmptyDescription>
        </EmptyHeader>
        <EmptyContent>
          <Button onClick={() => window.location.reload()}>Reload</Button>
        </EmptyContent>
      </Empty>,
    )
  }
}
