import { extractScope } from '../../../src/domain/scope.ts'
import type { Term } from '../../../src/domain/vocabulary.ts'
import { demoNames } from './names-fixtures.ts'
import type { NameCase } from './names-cases.ts'

/**
 * What Footnote does with a bad name, as an agent meets it:
 * - `read`: it read the name as the one right thing, with no refusal
 * - `placed`: it refused, and said the word is the right thing of another kind (wrong place)
 * - `first`: it refused, and the right thing is the first name it offers
 * - `listed`: it refused, and the right thing is among the names it offers, not first
 * - `list`: it refused with every name of that kind, nothing close
 * - `named`: it refused and offers names that are not the right thing (or the word has none)
 */
export type NameOutcome = 'read' | 'placed' | 'first' | 'listed' | 'list' | 'named'

/** The one right key of a case, or null when nothing in the vocabulary is the right thing. */
export const rightKey = (want: NameCase[3]): string | null => ('key' in want ? want.key : null)

/** The names a slot holds: every metric, every dimension, or the values of one dimension. */
const held = (slot: string, names: readonly Term[]) =>
  slot === 'metric'
    ? names.filter((term) => term.kind === 'metric' || term.kind === 'metric_group')
    : slot === 'dimension'
      ? names.filter((term) => term.kind === 'dimension')
      : names.filter(
          (term) =>
            term.kind === 'dimension_value' && term.parentKey === slot.slice('value:'.length),
        )

/** A bad name put through the structured field an agent sends it in, against the demo names. */
export function readName(
  [slot, word, , want]: NameCase,
  names: readonly Term[] = demoNames,
): NameOutcome {
  const input =
    slot === 'metric'
      ? { metrics: [word] }
      : slot === 'dimension'
        ? { filters: { [word]: [] } }
        : { filters: { [slot.slice('value:'.length)]: [word] } }
  const read = extractScope('', names, '2026-12-09', input)
  const right = rightKey(want)
  const several = 'ambiguous' in want ? want.ambiguous : null
  if (read.status === 'resolved')
    return right && JSON.stringify(read.scope).includes(right) ? 'read' : 'named'
  const options = read.issues[0]?.options ?? []
  // A word that fits several things is read right when it offers exactly those.
  if (several && options.length === several.length && several.every((key) => options.includes(key)))
    return 'first'
  if ('wrong' in want && read.issues[0]?.elsewhere?.key === want.wrong) return 'placed'
  // Every name of the kind is no answer, whether or not the right one is among them.
  if (options.length >= held(slot, names).length) return 'list'
  if (right && options[0] === right) return 'first'
  return right && options.includes(right) ? 'listed' : 'named'
}
