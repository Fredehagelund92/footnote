/*
  Which metric of a family is converted from which (D2), the input of the family finder "from a
  rate" (FR-142) and of what a family means. A connector sends each metric's calculation names
  (`calc`: the definitions it takes, by ref, and the columns its own calculation reads); the core
  keeps them read only, replaced at each read, and finds from those names alone a metric of the
  same view that reads another's inputs and one column more, whose name is the other's in another
  currency (`revenue_usd`, reading `revenue_eur` and `exchange_rate_usd`, of `revenue_eur`, reading
  `revenue_eur`), by that column. Both tests must hold: the names say one is worked out from the
  other, and the one word their names differ by says in which currency each is.

  No calculation is kept or read here (CON-207): only refs and column names. These names are only
  read to find families; they are never shown as a tree or as a relation between metrics. Pure: the
  catalogue service and the mock binding find the same conversions from the same members.
*/
import { isCurrencyCode } from './currencies.ts'
import { memberOf } from './term-candidates.ts'
import { viewOf } from './source-views.ts'

/**
 * The names a metric's calculation reads, as its source names them: definitions by ref, columns by
 * name. What the family finder reads, never a calculation.
 */
export type CalcNames = { refs: readonly string[]; columns: readonly string[] }

/** A metric as the conversions need it. */
export type ConversionMember = {
  ref: string
  /** Its name in the source: `orders.revenue_usd`. */
  name: string
  calc: CalcNames | null
}

/**
 * A conversion of one metric into another: the metric it is converted from, by which column, and
 * the currency each is in, as the word their names differ by says it (`EUR`, `USD`).
 */
export type Conversion = { from: string; to: string; by: string; currencies: [string, string] }

/** The one word two names in the tool differ by, as `[a, b]`: `eur` and `usd`. Null otherwise. */
function differingWord(a: string, b: string): [string, string] | null {
  const left = memberOf(a).split('_')
  const right = memberOf(b).split('_')
  if (left.length !== right.length) return null
  const at = left.flatMap((word, i) => (word === right[i] ? [] : [i]))
  return at.length === 1 ? [left[at[0]!]!, right[at[0]!]!] : null
}

/** What a metric takes, as a key that is the same whatever the order its source names them in. */
const inputsKey = (view: string | null, refs: Iterable<string>, columns: Iterable<string>) =>
  JSON.stringify([view, [...new Set(refs)].sort(), [...new Set(columns)].sort()])

/** A source's metrics by what they take: each conversion is looked up, never searched for. */
function byInputs(members: readonly ConversionMember[]) {
  const index = new Map<string, ConversionMember[]>()
  for (const member of members) {
    const calc = member.calc
    if (!calc || (!calc.refs.length && !calc.columns.length)) continue
    const key = inputsKey(viewOf(member.name), calc.refs, calc.columns)
    index.set(key, [...(index.get(key) ?? []), member])
  }
  return index
}

/**
 * The metrics `to` could be converted from, each with its column: one of the same view that takes
 * the same definitions and every column `to` reads but one, the column it is converted by, whose
 * name in the tool is `to`'s in another currency.
 */
function convertedFrom(to: ConversionMember, index: ReturnType<typeof byInputs>) {
  if (!to.calc) return []
  const columns = [...new Set(to.calc.columns)]
  return columns.flatMap((by) =>
    (
      index.get(
        inputsKey(
          viewOf(to.name),
          to.calc!.refs,
          columns.filter((column) => column !== by),
        ),
      ) ?? []
    ).flatMap((from) => {
      const words = from.ref === to.ref ? null : differingWord(from.name, to.name)
      return words?.every(isCurrencyCode)
        ? [
            {
              from: from.ref,
              to: to.ref,
              by,
              currencies: [words[0].toUpperCase(), words[1].toUpperCase()] as [string, string],
            },
          ]
        : []
    }),
  )
}

/**
 * The conversions among one source's metrics: each metric converted from exactly one other. A
 * metric two others could each be converted from is neither's, so a guess is never shown.
 */
export function conversionsOf(members: readonly ConversionMember[]): Conversion[] {
  const index = byInputs(members)
  return members
    .flatMap((to) => {
      const found = convertedFrom(to, index)
      return found.length === 1 ? found : []
    })
    .sort((a, b) => (a.to < b.to ? -1 : a.to > b.to ? 1 : 0))
}
