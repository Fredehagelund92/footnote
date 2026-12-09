import { dayMonth, dayMonthYear } from '@/lib/dates'
import { today } from '@/lib/today'

/*
  The receipt beside an answer's state: how many notes it rests on, who last checked them and when,
  built from the notes the answer cites. Checked gets a line it never had; Outdated says how many
  of its notes need a recheck and since when. Pure: the page hands it each note's own facts.
*/

/** One cited note: when it was last checked and by whom, and whether it needs a recheck, since when. */
export type ReceiptNote = {
  /** The day it was last checked (ISO), when it was. */
  checked: string | null
  /** Who last checked it, by name, when the library says. */
  by: string | null
  /** It needs a recheck (its check date passed, a definition or a source changed). */
  due: boolean
  /** The day its check date passed (ISO), when that is why it needs one and the library has it. */
  since: string | null
}

/** A part of the receipt: plain words, words that stand out, or the day an overdue note fell due. */
export type ReceiptPart = string | { strong: string } | { late: string }

const noun = (n: number) => (n === 1 ? 'note' : 'notes')
const day = (iso: string) => dayMonthYear(iso)

/** The day a note fell due, short: "2 Oct", with its year only when it is not this one. */
export const sinceDay = (iso: string) =>
  iso.slice(0, 4) === today().slice(0, 4) ? dayMonth(iso) : dayMonthYear(iso)

/**
 * The receipt of the notes an answer cites, or null when it cites none. For one note: who checked
 * it and when. For several, the oldest check, the weakest link, and who made it. When some need a
 * recheck: how many, and the earliest day one fell due.
 */
export function receiptOf(notes: readonly ReceiptNote[]): ReceiptPart[] | null {
  const n = notes.length
  if (!n) return null
  const due = notes.filter((x) => x.due)
  if (due.length) {
    const since = due.flatMap((x) => (x.since ? [x.since] : [])).sort()[0]
    return [
      `${due.length} of ${n} ${noun(n)}. `,
      since ? { late: `Needs a recheck since ${sinceDay(since)}.` } : { late: 'Needs a recheck.' },
    ]
  }
  const dated = notes.filter((x) => x.checked)
  const unchecked = n - dated.length
  if (!dated.length) return [`From ${n} ${noun(n)}, not checked yet.`]
  // The first of the oldest when two share the day.
  const oldest = dated.reduce((a, b) => (b.checked! < a.checked! ? b : a))
  if (n === 1)
    return [
      'From 1 note, checked ',
      ...(oldest.by ? ['by ', { strong: oldest.by }, ' '] : []),
      'on ',
      { strong: day(oldest.checked!) },
      '.',
    ]
  return [
    `From ${n} notes. Oldest check `,
    { strong: day(oldest.checked!) },
    ...(oldest.by ? [', by ', { strong: oldest.by }] : []),
    '.',
    ...(unchecked ? [` ${unchecked} not checked yet.`] : []),
  ]
}

/** The receipt as plain words, for a screen reader and a test. */
export const receiptText = (parts: readonly ReceiptPart[]) =>
  parts.map((p) => (typeof p === 'string' ? p : 'strong' in p ? p.strong : p.late)).join('')
