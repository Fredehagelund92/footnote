import { kinds } from '../../domain/words.ts'
import { dayMonthYear } from '../lib/dates.ts'

/*
  What the draft card shows (Route 2 spike): one of the person's own drafts, read only, as
  read_draft returns it. Plain data and no DOM, so the words are tested on their own; the card
  (./draft-card.ts) draws it. A value is the person's words: data, written as text, never markup.
*/

type Field = { value?: unknown; by?: string | null; at?: string | null; mark?: string }
/** read_draft's structured result, as much of it as the card reads. */
export type ReadDraftResult = {
  status?: string
  message?: string
  draft_id?: string
  number?: number
  revision?: number
  url?: string | null
  title?: string
  fields?: Record<string, Field | undefined>
  blocking?: { message: string }[]
}

export type CardRow = {
  label: string
  /** One line per value: a list's items, or the one value. */
  lines: string[]
  /** Who changed it last and when, such as "Your agent, 21 Oct 2026". */
  changed: string | null
  /** Only an agent or writing help wrote it: nobody has checked it yet. */
  unchecked: boolean
}

export type Card =
  | { kind: 'refused'; message: string }
  | {
      kind: 'draft'
      draftId: string
      title: string
      state: string
      meta: string
      rows: CardRow[]
      /** Something only an agent or writing help wrote is in it. */
      unchecked: boolean
      blocking: string[]
      url: string | null
    }

const writers: Record<string, string> = {
  person: 'You',
  agent: 'Your agent',
  writing_help: 'Writing help',
}

const text = (value: unknown): string[] =>
  typeof value === 'string' && value.trim() ? [value.trim()] : []

/** A draft's own fields, in the editor's reading order, with the editor's labels. */
const shown: { field: string; label: string; lines: (value: unknown) => string[] }[] = [
  { field: 'summary', label: 'Summary', lines: text },
  {
    field: 'kind',
    label: 'Kind',
    lines: (value) =>
      typeof value === 'string' && value
        ? [value in kinds ? kinds[value as keyof typeof kinds].label : value]
        : [],
  },
  { field: 'area', label: 'Domain', lines: text },
  {
    field: 'scope',
    label: 'Applies to',
    lines: (value) => {
      const scope = value as {
        metrics?: string[]
        dimension_filters?: { dimension: string; values: string[] }[]
      } | null
      if (!scope) return []
      return [
        ...(scope.metrics ?? []),
        ...(scope.dimension_filters ?? []).map((filter) =>
          filter.values.length
            ? `${filter.dimension}: ${filter.values.join(', ')}`
            : `Every ${filter.dimension}`,
        ),
      ]
    },
  },
  {
    field: 'window',
    label: 'When',
    lines: (value) => {
      const window = value as { from?: string; to?: string } | null
      if (!window?.from) return []
      return [
        window.to
          ? `${dayMonthYear(window.from)} to ${dayMonthYear(window.to)}`
          : `From ${dayMonthYear(window.from)}`,
      ]
    },
  },
  {
    field: 'evidence',
    label: 'Sources',
    lines: (value) =>
      Array.isArray(value)
        ? (value as { url?: string | null; quote?: string; said_by?: string }[]).flatMap((source) =>
            text(source.quote ?? source.said_by ?? source.url ?? ''),
          )
        : [],
  },
  { field: 'not_to_conclude', label: "Don't conclude", lines: text },
  { field: 'text', label: 'Text', lines: text },
]

/** The card for one read_draft result, or why there is none. */
export function cardOf(result: ReadDraftResult | undefined): Card {
  if (!result || result.status === 'refused' || !result.draft_id)
    return { kind: 'refused', message: result?.message ?? 'This draft could not be read.' }
  const fields = result.fields ?? {}
  const title = text(fields.title?.value)[0] ?? text(result.title)[0] ?? 'Untitled draft'
  const rows = shown.flatMap(({ field, label, lines }) => {
    const value = fields[field]
    const said = lines(value?.value)
    if (!said.length) return []
    const by = value?.by ? (writers[value.by] ?? null) : null
    return [
      {
        label,
        lines: said,
        changed: by && value?.at ? `${by}, ${dayMonthYear(value.at)}` : by,
        unchecked: value?.by === 'agent' || value?.by === 'writing_help',
      },
    ]
  })
  return {
    kind: 'draft',
    draftId: result.draft_id,
    title,
    state: result.status === 'sent' ? 'Sent for review' : 'Draft, not sent',
    meta: [
      result.number === undefined ? null : `Draft ${result.number}`,
      result.revision === undefined ? null : `version ${result.revision}`,
    ]
      .filter(Boolean)
      .join(', '),
    rows,
    unchecked: rows.some((row) => row.unchecked),
    blocking: (result.blocking ?? []).map((reason) => reason.message),
    url: result.url ?? null,
  }
}
