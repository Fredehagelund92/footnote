import { answers, lines } from './demo.ts'

/*
  What the notes section shows (landing/components/Scope.astro, #why): the demo's Norway note, and
  four questions about it, each with whether the note is sent for it. A note says one place, the
  dates it holds for and a day to check it by; it is sent for a question that names that place and
  falls inside those dates, and past its check date it is sent with a warning. The note is the
  first screen's footnote (landing/demo.ts). The questions are made up for the section; each row's
  badge and sentence follow from `fits`, so they cannot say more than the note does.
*/

const norway = answers.find((answer) => answer.key === 'norway')!.notes[0]!
const [about, place, dates] = norway.scope!
const checked = norway.who[1]!

/** The note, in the words the app shows it in, and as dates `fits` can compare. */
export const note = {
  title: norway.title,
  about: about!,
  place: place!,
  dates: dates!,
  checkBy: norway.checkBy!,
  /** Who checked it, as the footnote under the first screen says it. */
  checked: `${checked.lead}${checked.name}${checked.tail}`,
  /** The first day it holds for, and the day it is to be checked by. */
  from: '2026-08-04',
  checkOn: '2027-01-01',
}

/** A question: the place it names, the month it is about, and the day it is asked when that matters. */
export type Ask = { place: string; month: string; on?: string }

export const asks: readonly Ask[] = [
  { place: 'Norway', month: '2026-10' },
  { place: 'Sweden', month: '2026-10' },
  { place: 'Norway', month: '2026-03' },
  { place: 'Norway', month: '2026-10', on: '2027-01-02' },
]

const months = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
]

/** "October 2026" for 2026-10. */
export const monthWords = (month: string) => {
  const [year, number] = month.split('-')
  return `${months[Number(number) - 1]} ${year}`
}

/** "4 August 2026" for 2026-08-04. */
export const dayWords = (day: string) => {
  const [year, month, date] = day.split('-')
  return `${Number(date)} ${months[Number(month) - 1]} ${year}`
}

/** Whether the note is sent for a question, and which of its words fit. A month is inside the dates when its last day is. */
export function fits(ask: Ask) {
  const place = ask.place === note.place
  const monthEnd = `${ask.month}-31`
  const dates = monthEnd >= note.from
  const outdated = ask.on !== undefined && ask.on >= note.checkOn
  return { place, dates, sent: place && dates, outdated: place && dates && outdated }
}

export type Row = {
  ask: Ask
  fit: ReturnType<typeof fits>
  badge: 'sent' | 'none' | 'old'
  /** The words on the badge. */
  label: string
  /** Why, in a sentence. */
  why: string
}

/** A row for each question: the badge the note gets, and the sentence that says why. */
export function row(ask: Ask): Row {
  const fit = fits(ask)
  const [label, badge] = fit.outdated
    ? ([`Sent, marked ${lines.stale.label}`, 'old'] as const)
    : fit.sent
      ? (['Sent', 'sent'] as const)
      : (['Not sent', 'none'] as const)
  const why = fit.outdated
    ? `Your agent gets the note and is told it may be out of date. Its check date, ${note.checkBy}, has passed.`
    : fit.sent
      ? 'Your agent gets the note. The place and the dates both fit.'
      : !fit.place
        ? `The note is about ${note.place}, so your agent does not get it for ${ask.place}.`
        : `The note starts on ${dayWords(note.from)}, so your agent does not get it for ${monthWords(ask.month).split(' ')[0]}.`
  return { ask, fit, badge, label, why }
}

export const rows = asks.map(row)
