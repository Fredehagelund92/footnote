import type { Answer, AnswerBundle, LeftOut } from './answer.ts'
import { dayWords } from './calendar.ts'
import { listWords } from './proposal-attributes.ts'
import { heldBackWords } from './say.ts'
import { anyDate, isAnyDate, shiftDate } from './validity.ts'

/*
  Held back, and why: the published items about what was asked that an answer did not tell, each
  with its reason in a few words and the days it applies on, for one small time strip under the
  answer. It is drawn from the answer's own result (`leftOut`), after the answer is made, and never
  given to a model: the answer stays as it is. Only items the reader may read are listed; an item
  for another group is never named, and one that applies but was cut is not held back.
*/

/** At most this many rows are listed; the count says how many there are. */
export const NOT_TOLD_SHOWN = 5

export type NotToldRow = {
  id: string
  title: string
  kind: string
  /**
   * The first and the last day it applies on, both included: `from` is null when it applies from
   * any date, `to` while it has no end.
   */
  from: string | null
  to: string | null
  /** Why it was not told, in a few words: "ended 5 Jun 2026", "about France, you asked Norway". */
  why: string
}
export type NotTold = {
  /** "Not told for these dates and this market", by the dimensions the question names. */
  heading: string
  /** Every item not told the reader may read, past the rows shown too. */
  count: number
  rows: NotToldRow[]
  /** The strip's days, from the earliest row to today or the asked days' end, both included. */
  span: { from: string; to: string }
  /** The days asked, both included; null when the question was read at any date. */
  asked: { from: string; to: string } | null
}

/** The reasons an item is held back that keep their own words (say.ts), not a near miss's. */
const heldBack = new Set(['source_visibility', 'stopped', 'high_risk_unverified'])

/** A name as a sentence says it: "Market" is "market", "SKU" stays. */
const inSentence = (name: string) =>
  /^\p{Lu}\p{Ll}/u.test(name) ? `${name[0]!.toLowerCase()}${name.slice(1)}` : name

/**
 * What `answer` did not tell, from its left-out items, for `today`. `readable` says which items
 * the reader may read; an item it refuses is neither listed nor counted. Null when there is none.
 */
export function notToldOf(
  bundle: AnswerBundle,
  answer: Pick<Answer, 'scope' | 'leftOut' | 'leftOutMore'>,
  today: string,
  readable: (id: string) => boolean = () => true,
): NotTold | null {
  const scope = answer.scope
  if (!scope) return null
  const byId = new Map(bundle.items.map((item) => [item.id, item]))
  const nameOf = (key: string) => bundle.terms.find((term) => term.key === key)?.name ?? key
  const why = (left: LeftOut): string | null => {
    const item = byId.get(left.id)
    if (!item) return null
    if (heldBack.has(left.reason)) return heldBackWords[left.reason]![0].replace(/^is /, '')
    if (left.reason === 'replaced') {
      const by = left.replacedBy && readable(left.replacedBy) ? byId.get(left.replacedBy) : null
      return by ? `replaced by “${by.title}”` : 'replaced by a newer item'
    }
    if (left.reason === 'dates') {
      const { start, end } = item.validity
      if (end !== null && end <= scope.window.start) {
        const last = shiftDate(end, -1)
        return `${last < today ? 'ended' : 'ends'} ${dayWords(last)}`
      }
      return `${start > today ? 'starts' : 'started'} ${dayWords(start)}`
    }
    if (left.reason === 'values') {
      const off = Object.entries(scope.filters).find(
        ([dimension, asked]) =>
          asked.length &&
          item.scope.dimensionValues.some((row) => row.dimension === dimension) &&
          !item.scope.dimensionValues.some(
            (row) => row.dimension === dimension && asked.includes(row.value),
          ),
      )
      if (!off) return null
      const [dimension, asked] = off
      const its = item.scope.dimensionValues
        .filter((row) => row.dimension === dimension)
        .map((row) => nameOf(row.value))
      return `about ${listWords(its)}, you asked ${listWords(asked.map(nameOf))}`
    }
    if (left.reason === 'dimension') {
      const unnamed = item.scope.dimensions.find((d) => !Object.hasOwn(scope.filters, d))
      return unnamed ? `only when you name the ${inSentence(nameOf(unnamed))}` : null
    }
    return null
  }
  const rows = answer.leftOut.flatMap((left): NotToldRow[] => {
    const item = byId.get(left.id)
    const words = readable(left.id) ? why(left) : null
    return item && words
      ? [
          {
            id: item.id,
            title: item.title,
            kind: item.kind,
            from: item.validity.start <= anyDate.start ? null : item.validity.start,
            to: item.validity.end === null ? null : shiftDate(item.validity.end, -1),
            why: words,
          },
        ]
      : []
  })
  const count = rows.length + answer.leftOutMore
  if (!count) return null
  const atAnyDate = isAnyDate(scope.window)
  const asked =
    atAnyDate || scope.window.end === null
      ? null
      : { from: scope.window.start, to: shiftDate(scope.window.end, -1) }
  const shown = rows.slice(0, NOT_TOLD_SHOWN)
  const days = [
    today,
    ...(asked ? [asked.from, asked.to] : []),
    ...shown.flatMap((row) => [row.from, row.to].filter((day) => day !== null)),
  ].sort()
  const parts = [
    ...(atAnyDate ? [] : ['these dates']),
    ...Object.entries(scope.filters).map(([dimension, values]) => {
      const name = inSentence(nameOf(dimension))
      return values.length === 1 ? `this ${name}` : `these values of ${name}`
    }),
  ]
  return {
    heading: parts.length ? `Not told for ${listWords(parts)}` : 'Not told for this question',
    count,
    rows: shown,
    span: { from: days[0]!, to: days.at(-1)! },
    asked,
  }
}
