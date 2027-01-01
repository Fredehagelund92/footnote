import { dateMisfit, type DateMisfit } from '../../../domain/date-fit.ts'
import type { FiscalYearStart } from '../../../domain/dates.ts'
import type { Draft } from '../../../domain/draft.ts'
import { writtenDay, type Written } from '../../../domain/written-day.ts'
import type { Clock } from '../../clock.ts'

const DAY = 86_400_000

/** What a suggestion says and the dates it has: its own draft, or the version under review. */
type Dated = Pick<Draft, 'title' | 'summary' | 'body' | 'validity' | 'kind'>
/** The day a suggestion's words were written, on this clock. */
function writtenOn(p: Written, clock: Clock): string | null {
  const clockDay = clock.now().toISOString().slice(0, 10)
  return writtenDay(p, Math.round((Date.parse(clock.today()) - Date.parse(clockDay)) / DAY))
}

/** Whether the dates of a file or a suggestion start after the time its words speak of. */
export function misfitOf(
  dated: Dated,
  /** The suggestion, or null for words whose day of writing nobody knows, as in a file. */
  p: Written | null,
  clock: Clock,
  fiscalYearStart: FiscalYearStart | null,
): DateMisfit | null {
  if (!dated.validity) return null
  return dateMisfit({
    title: dated.title ?? '',
    text: [dated.summary, dated.body].filter(Boolean).join('\n'),
    validity: dated.validity,
    kind: dated.kind,
    written: p && writtenOn(p, clock),
    today: clock.today(),
    fiscalYearStart,
  })
}
