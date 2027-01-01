import type { NotTold } from '@contract/answer'
import { dayWords, windowWords } from '@domain/calendar'
import { shiftDate } from '@domain/validity'
import { Collapsible, CollapsibleContent } from '@/components/ui/collapsible'
import { FoldTrigger } from '@/components/footnote/fold'
import { openDock } from '@/lib/dock'
import { cn } from '@/lib/utils'

/*
  Held back, and why: one closed line under an answer, "Not told for these dates and this market:
  3", that opens to a small time strip of the published items about the same subject the answer
  did not tell. Each row is an item: its title, a bar where it applies, and its reason in a few
  words; a press opens it in the side panel. The asked days are a band across every row. All of it
  is the service's, from the answer's own result (src/domain/not-told.ts); this only draws it.
*/

const DAY = 86_400_000
const dayNumber = (day: string) => Date.parse(`${day}T00:00:00Z`) / DAY

/** Where days lie on the strip, as percentages of its width: the first day's start to the last's end. */
function placeOn(span: NotTold['span']) {
  const start = dayNumber(span.from)
  const length = Math.max(1, dayNumber(span.to) + 1 - start)
  return (from: string, to: string) => {
    const left = ((dayNumber(from) - start) / length) * 100
    const right = ((dayNumber(to) + 1 - start) / length) * 100
    return { left: `${left}%`, width: `${Math.max(0, right - left)}%` }
  }
}

/** "1 Jan to 5 Jun 2026", "from 1 Jan 2026" while it has no end, "until 5 Jun 2026" from any date. */
const daysWords = (from: string | null, to: string | null) =>
  from && to
    ? windowWords({ start: from, end: shiftDate(to, 1) })
    : from
      ? `from ${dayWords(from)}`
      : to
        ? `until ${dayWords(to)}`
        : 'on any date'

export function NotToldLine({ notTold, className }: { notTold: NotTold; className?: string }) {
  const place = placeOn(notTold.span)
  const band = notTold.asked ? place(notTold.asked.from, notTold.asked.to) : null
  const more = notTold.count - notTold.rows.length
  return (
    <Collapsible className={cn('flex flex-col gap-2 text-xs text-muted-foreground', className)}>
      <p>
        <FoldTrigger
          variant="inline"
          label={`${notTold.heading}: ${notTold.count}`}
          className="-ml-1 px-1 text-xs text-foreground"
        />
      </p>
      <CollapsibleContent>
        <div className="flex max-w-reading flex-col gap-2 rounded-frame border bg-background px-3.5 py-3">
          {notTold.asked && (
            <p className="flex items-center gap-1.5">
              <span
                aria-hidden
                className="h-3 w-4 shrink-0 border-x border-dashed border-input bg-muted"
              />
              Your dates: {daysWords(notTold.asked.from, notTold.asked.to)}
            </p>
          )}
          <div className="relative">
            {band && (
              <span
                aria-hidden
                className="absolute inset-y-0 border-x border-dashed border-input bg-muted"
                style={band}
              />
            )}
            <ul className="relative flex flex-col">
              {notTold.rows.map((row) => (
                <li key={row.id}>
                  <button
                    type="button"
                    onClick={() => openDock('context', row.id)}
                    className="group/row flex min-h-11 w-full flex-col gap-0.5 rounded-sm py-2 text-left outline-none focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:ring-inset"
                  >
                    <span className="text-sm text-foreground underline-offset-4 group-hover/row:underline">
                      {row.title}
                    </span>{' '}
                    <span>
                      {row.why}
                      <span className="sr-only">. Applies {daysWords(row.from, row.to)}.</span>
                    </span>
                    <span aria-hidden className="relative mt-1.5 block h-1.5">
                      <span
                        className={cn(
                          'absolute inset-y-0 min-w-1.5 bg-muted-foreground/40',
                          // An end it does not have runs off the strip's edge, square.
                          row.from && 'rounded-l-full',
                          row.to && 'rounded-r-full',
                        )}
                        style={place(row.from ?? notTold.span.from, row.to ?? notTold.span.to)}
                      />
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
          <p aria-hidden className="flex justify-between gap-3 tabular-nums">
            <span>{dayWords(notTold.span.from)}</span>
            <span>{dayWords(notTold.span.to)}</span>
          </p>
          {more > 0 && <p>{more} more not shown.</p>}
        </div>
      </CollapsibleContent>
    </Collapsible>
  )
}
