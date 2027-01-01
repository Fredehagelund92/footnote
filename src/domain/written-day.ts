import type { FieldStamps } from './draft-stamps.ts'
import type { Provenance } from './provenance.ts'
import { shiftDate } from './validity.ts'

/** What tells the day a suggestion's words were written. */
export type Written = {
  action: string
  channel: string
  provenance: Provenance | null
  fieldStamps: FieldStamps
  submittedAt: string | null
  createdAt: string
}

/**
 * The day a suggestion's words were written, on the service's calendar; null when nobody knows it.
 * A change to a published item, a file and a document read from a source may hold older words, so
 * "last month" and a month without its year can't be told in them. `shift` is how many days the
 * service's today is from the clock's: a pinned today, as a demo has, moves the day along with it.
 */
export function writtenDay(p: Written, shift: number): string | null {
  if (p.action !== 'create' || p.channel === 'import' || p.provenance?.by === 'source') return null
  const last = (['title', 'summary', 'body'] as const)
    .flatMap((field) => p.fieldStamps[field]?.at ?? [])
    .sort()
    .at(-1)
  return shiftDate((last ?? p.submittedAt ?? p.createdAt).slice(0, 10), shift)
}
