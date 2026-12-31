import { Button } from '@/components/ui/button'
import type { DateHint } from '@/lib/date-hint'
import type { WhenValue } from '@/lib/when'

/**
 * The line under When for a text that speaks of a time before its dates start, with the one press
 * that sets them and the one that puts the line away. The sentence is a status, so a screen reader
 * says it when it comes; the buttons are not part of what is said.
 */
export function DateHintLine({
  hint,
  onUse,
  onKeep,
}: {
  hint: DateHint | null
  onUse: (when: WhenValue) => void
  onKeep: () => void
}) {
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <p role="status" className="text-xs text-muted-foreground">
        {hint?.words}
      </p>
      {hint && (
        <span className="flex flex-wrap items-center gap-1.5">
          <Button variant="outline" onClick={() => onUse(hint.fix.when)}>
            {hint.fix.label}
          </Button>
          <Button variant="ghost" onClick={onKeep}>
            Keep my dates
          </Button>
        </span>
      )}
    </div>
  )
}
