import * as React from 'react'
import { dateMisfit, misfitWords, type DateFitInput } from '@domain/date-fit'
import { shiftDate } from '@domain/validity'
import { missingDates, validOfWhen, type WhenValue } from '@/lib/when'

/*
  The hint beside When: the text speaks of a time that ended before the dates start, so nobody who
  asks about that time finds the item. It is worked out as the person writes (@domain/date-fit) and
  said once they pause. It never changes a date and never holds back Publish.
*/

type Note = Omit<DateFitInput, 'validity'> & { when: WhenValue }

/**
 * "This says October, but your dates start on 30 December.", for what the editor holds; null when
 * the dates fit, or it can't tell for sure.
 */
export function dateHintOf({ when, ...note }: Note): string | null {
  if (missingDates(when)) return null
  const { from, until } = validOfWhen(when)
  if (!from) return null
  const misfit = dateMisfit({
    ...note,
    validity: { start: from, end: until ? shiftDate(until, 1) : null },
  })
  return misfit && misfitWords(misfit)
}

/** How long the person pauses before the hint is said: no line comes and goes between two words. */
const PAUSE_MS = 900

/** The hint once the person pauses, until the text or the dates fit. */
export function useDateHint(note: Note): string | null {
  const { title, text, kind, written, today, fiscalYearStart, when } = note
  const { mode, from, until } = when
  const found = React.useMemo(
    () =>
      dateHintOf({
        title,
        text,
        kind,
        written,
        today,
        fiscalYearStart,
        when: { mode, from, until },
      }),
    [title, text, kind, written, today, fiscalYearStart, mode, from, until],
  )
  // A page opened on dates that don't fit says so at once.
  const [said, setSaid] = React.useState(!!found)
  if (said && !found) setSaid(false)
  React.useEffect(() => {
    if (!found || said) return
    const timer = setTimeout(() => setSaid(true), PAUSE_MS)
    return () => clearTimeout(timer)
  }, [found, said, title, text, mode, from, until])
  return said ? found : null
}
