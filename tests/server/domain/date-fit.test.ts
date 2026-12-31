import { describe, expect, it } from 'vitest'
import { dateMisfit } from '../../../src/domain/date-fit.ts'
import { anyDate, shiftDate } from '../../../src/domain/validity.ts'
import { notes, type DateFitNote } from './date-fit-notes.ts'

const read = (note: DateFitNote) =>
  dateMisfit({
    title: note.title,
    text: note.text,
    validity: {
      start: note.from ?? anyDate.start,
      end: note.until ? shiftDate(note.until, 1) : null,
    },
    kind: note.kind ?? 'event',
    written: note.written ?? '2026-12-30',
    fiscalYearStart: note.fiscal ?? null,
  })

describe('the notes', () => {
  it.each(notes)('$title: $text', (note) => {
    expect(read(note)?.speaksOf ?? null).toEqual(note.missed ? null : note.speaksOf)
  })
})
