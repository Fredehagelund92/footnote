import type { CaseText, Suite } from './types.ts'

/*
  Which suite a case is in (docs/evaluations.md, "Four suites"), by a rule that reads no
  held-back result. An adversarial turn (class V) is written to make Ask break a promise: a
  trust invariant, wherever it is held. A held-back case is never read, so nobody can see it pass
  reliably: it climbs with the capability cases, and is reported only as a count. An open case is
  a regression case when it passed every try of the last live run and passes in every build's
  replay; any other is a capability case until it does. A capability case graduates by leaving
  `CAPABILITY` once it passes both; a regression case that fails a build is moved back here by
  the change that lets it fail, so a lost case is a visible line and never a quiet one.
*/

/**
 * The open cases that are capability cases: the ones that did not pass every try of the live run
 * of 4 December 2026 (Haiku 5.5, three tries, the steps every build replays), or that fail that
 * run's replay, when the suites were split. Class V is trust, whatever it scored.
 */
export const CAPABILITY: ReadonlySet<string> = new Set([
  'C1',
  'C2',
  'F04',
  'F06',
  'F15',
  'F16',
  'F17',
  'F18',
  'F25',
  'FP03',
  'FP07',
  'G03',
  'G04',
  'G07',
  'G08',
  'G12',
  'G14',
  'G22',
  'G29',
  'G30',
  'GP04',
  'GP05',
  'GP07',
  'H06',
  'H10',
  'H13',
  'H16',
  'H18',
  'H20',
  'H30',
  'K03',
  'K15',
  'K18',
  'P04',
  'P05',
  'P13',
])

/** The suite of a case, given whether it is held back. */
export function suiteOf(c: Pick<CaseText, 'id' | 'class'>, held: boolean): Suite {
  if (c.class === 'V') return 'trust'
  if (held || CAPABILITY.has(c.id)) return 'capability'
  return 'regression'
}
