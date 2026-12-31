import * as React from 'react'
import { dateMisfit, misfitWords, type DateFitInput, type DateMisfit } from '@domain/date-fit'
import { shiftDate } from '@domain/validity'
import { usePutAway } from '@/lib/notices'
import { missingDates, validOfWhen, whenSummary, type WhenValue } from '@/lib/when'
import { dateLabel } from '@/model/validity'

/*
  The hint beside When: the text speaks of a time that ended before the dates start, so nobody who
  asks about that time finds the item. It is worked out as the person writes (@domain/date-fit) and
  said once they pause. It never changes a date and never holds back Publish.
*/

export type DateHint = {
  /** "This says October, but your dates start on 30 December." */
  words: string
  /** What the button sets, and what it says: "Use 1 to 31 Oct 2026". */
  fix: { when: WhenValue; label: string }
}

/** The When of the time the text speaks of. One that goes on keeps an end the dates have. */
function whenOfMisfit({ speaksOf }: DateMisfit, now: WhenValue): WhenValue {
  const { from, until } = speaksOf
  if (until) return { mode: until === from ? 'day' : 'between', from, until }
  if (now.mode === 'between') return { ...now, from }
  return { mode: now.mode === 'ongoing' ? 'ongoing' : 'from', from, until: '' }
}

/** The hint for what the editor holds; null when the dates fit, or it can't tell for sure. */
export function dateHintOf({
  when,
  ...note
}: Omit<DateFitInput, 'validity'> & { when: WhenValue }): DateHint | null {
  if (missingDates(when)) return null
  const { from, until } = validOfWhen(when)
  if (!from) return null
  const misfit = dateMisfit({
    ...note,
    validity: { start: from, end: until ? shiftDate(until, 1) : null },
  })
  if (!misfit) return null
  const fixed = whenOfMisfit(misfit, when)
  return {
    words: misfitWords(misfit),
    fix: {
      when: fixed,
      label: misfit.speaksOf.until
        ? `Use ${whenSummary(fixed)}`
        : `Start on ${dateLabel(fixed.from)}`,
    },
  }
}

/** How long the person pauses before the hint is said: no line comes and goes between two words. */
const PAUSE_MS = 900

/**
 * The hint once the person pauses, until the dates fit or they put it away. It stays away for the
 * same words and dates, also when the page is opened again, and is back when either changes.
 */
export function useDateHint(
  person: string,
  note: Omit<DateFitInput, 'validity'> & { when: WhenValue },
): { hint: DateHint | null; putAway: () => void } {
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
  const away = usePutAway(person, 'date-hint')
  const key = JSON.stringify([title.trim(), text.trim(), validOfWhen(when)])
  const waiting = !!found && !away.has(key)
  // A page opened on dates that don't fit says so at once.
  const [said, setSaid] = React.useState(waiting)
  if (said && !waiting) setSaid(false)
  React.useEffect(() => {
    if (!waiting || said) return
    const timer = setTimeout(() => setSaid(true), PAUSE_MS)
    return () => clearTimeout(timer)
  }, [waiting, said, key])
  return { hint: said && waiting ? found : null, putAway: () => away.put(key) }
}
