import { CircleAlertIcon, RefreshCwIcon } from '@/components/icons'
import { Button } from '@/components/ui/button'
import { toApiError } from '@/api/errors'
import { PRODUCT } from '@/lib/brand'

/**
 * A publish, send or save that failed, said under the header where the button is, not at the foot
 * of the page: what failed and why, that the text is kept, and what to do (Try again, or keep it as
 * a draft). On a phone it wraps, and its buttons share the width.
 */
export function SendFailed({
  verb,
  error,
  onRetry,
  onDraft,
  drafting,
}: {
  /** What the button says: Publish, Send or Save. */
  verb: string
  error: unknown
  onRetry: () => void
  /** Keeps the text as a draft, where the page can. */
  onDraft?: () => void
  drafting?: boolean
}) {
  const why =
    toApiError(error).kind === 'unanswered'
      ? `${PRODUCT} didn't answer.`
      : 'The service hit an error.'
  return (
    <div
      role="alert"
      className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b bg-muted px-4 py-2 text-sm max-sm:flex-col max-sm:items-stretch"
    >
      <p className="flex min-w-0 flex-1 items-center gap-2">
        <CircleAlertIcon className="size-4 shrink-0 text-destructive" aria-hidden />
        <span>
          <span className="font-medium">Couldn't {verb.toLowerCase()}.</span>{' '}
          <span className="text-muted-foreground">{why} Your text is kept here.</span>
        </span>
      </p>
      <div className="flex gap-2 max-sm:*:flex-1">
        <Button variant="outline" onClick={onRetry}>
          <RefreshCwIcon data-icon="inline-start" />
          Try again
        </Button>
        {onDraft && (
          <Button variant="outline" loading={drafting} loadingLabel="Saving…" onClick={onDraft}>
            Save as draft
          </Button>
        )}
      </div>
    </div>
  )
}
