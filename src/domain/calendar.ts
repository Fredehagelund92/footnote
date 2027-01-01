import { anyDate, isAnyDate, shiftDate, type DateWindow } from './validity.ts'

/*
  Days in short words, time zones and the periods a person may choose: what the web app's first page
  needs of dates. Kept apart from the date reader (dates.ts), which is large and which only some
  pages load, so nothing here may import it.
*/

export const shortMonths = 'Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec'.split(' ')

/** A day as people read it: "14 Oct 2026". */
export const dayWords = (day: string) =>
  `${Number(day.slice(8, 10))} ${shortMonths[Number(day.slice(5, 7)) - 1]} ${day.slice(0, 4)}`

/**
 * The days of a window (end exclusive) as people read them: "7 Oct 2026", "1-7 Oct 2026"; every
 * date (`anyDate`) is "any date".
 */
export function windowWords(window: DateWindow, { upTo = false } = {}): string {
  if (isAnyDate(window)) return 'any date'
  if (window.end === null) return `from ${dayWords(window.start)}`
  const last = shiftDate(window.end, -1)
  if (upTo && window.start === anyDate.start) return `up to ${dayWords(last)}`
  if (last <= window.start) return dayWords(window.start)
  const [from, to] = [dayWords(window.start), dayWords(last)]
  if (window.start.slice(0, 7) === last.slice(0, 7)) return `${from.split(' ')[0]}-${to}`
  if (window.start.slice(0, 4) === last.slice(0, 4))
    return `${from.split(' ').slice(0, 2).join(' ')} to ${to}`
  return `${from} to ${to}`
}

/** Whether a time zone is one the reader can count today in: an IANA name such as Europe/Oslo. */
export function isTimeZone(name: string): boolean {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: name })
    return true
  } catch {
    return false
  }
}

/**
 * The periods a person may choose for a question on Ask's read line (R12): named ones, each read
 * as its words are, any date, or the days they picked, first and last.
 */
export const chosenPeriodNames = [
  'today',
  'any date',
  'last month',
  'last quarter',
  'last year',
] as const
export type ChosenPeriod = (typeof chosenPeriodNames)[number] | { from: string; to: string }
