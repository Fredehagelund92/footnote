import type { ProposalRecord } from '../../../contract/proposals.ts'
import { dateMisfit, type DateMisfit } from '../../../domain/date-fit.ts'
import type { FiscalYearStart } from '../../../domain/dates.ts'
import type { Draft } from '../../../domain/draft.ts'
import { shiftDate } from '../../../domain/validity.ts'
import type { Clock } from '../../clock.ts'

const DAY = 86_400_000

/** What a suggestion says and the dates it has: its own draft, or the version under review. */
type Dated = Pick<Draft, 'title' | 'summary' | 'body' | 'validity' | 'kind'>
/** What tells the day a suggestion's words were written. */
type Written = Pick<
  ProposalRecord,
  'action' | 'channel' | 'provenance' | 'fieldStamps' | 'submittedAt' | 'createdAt'
>

/**
 * The day a suggestion's words were written, on the service's calendar; null when nobody knows it.
 * A change to a published item, a file and a document read from a source may hold older words, so
 * "last month" and a month without its year can't be told in them.
 */
function writtenOn(p: Written, clock: Clock): string | null {
  if (p.action !== 'create' || p.channel === 'import' || p.provenance?.by === 'source') return null
  const last = (['title', 'summary', 'body'] as const)
    .flatMap((field) => p.fieldStamps[field]?.at ?? [])
    .sort()
    .at(-1)
  const day = (last ?? p.submittedAt ?? p.createdAt).slice(0, 10)
  // A pinned today, as a demo has, moves the day along with it.
  const clockDay = clock.now().toISOString().slice(0, 10)
  return shiftDate(day, Math.round((Date.parse(clock.today()) - Date.parse(clockDay)) / DAY))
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
