import type { TurnNeeds } from './needs.ts'

/*
  What reached the model (docs/evaluations.md, "What reached the model"): retrieval measured apart
  from the words, as RAGAS and TruLens split a retriever from its writer. For each labelled turn
  (needs.ts), the items its reads gave the model, as the model is given them, against the items its
  answer rests on: recall, whether each needed item reached the model, and precision, how much of
  what reached it was needed. Pure: the reads come in already made.

  An item reaches the model with its words when a read gives it whole: anywhere in a result but a
  list that only names it, by title, below a read's cut (get_context's `rest`), and never by the
  result's own lists of ids and names, which only list what the rest of it gives.
*/

/** What one read gave the model: its result, as the model is given it. */
export type GivenRead = { tool: string; result: unknown }

const ITEM_ID = /^itm_[a-z0-9]+$/

/** The items a turn's reads gave the model: whole, and only named below a read's cut. */
export function itemsGiven(reads: readonly GivenRead[]): {
  whole: Set<string>
  named: Set<string>
} {
  const whole = new Set<string>()
  const named = new Set<string>()
  const walk = (value: unknown, into: Set<string>) => {
    if (typeof value === 'string') {
      if (ITEM_ID.test(value)) into.add(value)
    } else if (Array.isArray(value)) for (const v of value) walk(v, into)
    else if (value && typeof value === 'object')
      for (const [key, v] of Object.entries(value)) {
        if (key === 'ids' || key === 'names') continue
        walk(v, key === 'rest' ? named : into)
      }
  }
  for (const r of reads) walk(r.result, whole)
  for (const id of whole) named.delete(id)
  return { whole, named }
}

/** One labelled turn, measured. */
export type TurnReached = {
  case: string
  turn: number
  /** The titles it needs. */
  needs: readonly string[]
  /** Those that reached the model whole. */
  reached: string[]
  /** Those that reached it only by title, below a read's cut. */
  namedOnly: string[]
  /** Those that did not reach it at all. */
  missing: string[]
  /** How many items reached the model in all, whole or by title. */
  given: number
  /** How many of those are an item it needs. */
  neededGiven: number
}

/**
 * A labelled turn measured on its reads. `idsOf` gives the ids of the published items with a
 * title, on the library the needs were written for: any one of them meets the need.
 */
export function turnReached(
  needs: TurnNeeds,
  reads: readonly GivenRead[],
  idsOf: (title: string) => readonly string[],
): TurnReached {
  const { whole, named } = itemsGiven(reads)
  const neededIds = new Set(needs.items.flatMap(idsOf))
  const given = new Set([...whole, ...named])
  return {
    case: needs.case,
    turn: needs.turn,
    needs: needs.items,
    reached: needs.items.filter((t) => idsOf(t).some((id) => whole.has(id))),
    namedOnly: needs.items.filter(
      (t) => !idsOf(t).some((id) => whole.has(id)) && idsOf(t).some((id) => named.has(id)),
    ),
    missing: needs.items.filter((t) => !idsOf(t).some((id) => given.has(id))),
    given: given.size,
    neededGiven: [...given].filter((id) => neededIds.has(id)).length,
  }
}

/** The measure over every labelled turn of a run. */
export type Reached = {
  /** Labelled turns, and those where every item they need reached the model whole. */
  turns: number
  turnsReached: number
  /** Needed items over every turn, and those that reached the model whole, or only by title. */
  items: number
  itemsReached: number
  itemsNamedOnly: number
  /** How many items reached the model in all, and how many of them were needed. */
  given: number
  neededGiven: number
  /** Items given to the model in a turn: the middle turn's and the most. */
  givenMedian: number
  givenMost: number
  /** The turns where a needed item did not reach the model whole, by case and turn. */
  short: { case: string; turn: number; namedOnly: string[]; missing: string[] }[]
}

const median = (values: readonly number[]) => {
  const sorted = [...values].sort((a, b) => a - b)
  const mid = Math.floor(sorted.length / 2)
  return sorted.length % 2 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2
}

export function reachedOf(turns: readonly TurnReached[]): Reached {
  const sum = (f: (t: TurnReached) => number) => turns.reduce((n, t) => n + f(t), 0)
  return {
    turns: turns.length,
    turnsReached: turns.filter((t) => t.reached.length === t.needs.length).length,
    items: sum((t) => t.needs.length),
    itemsReached: sum((t) => t.reached.length),
    itemsNamedOnly: sum((t) => t.namedOnly.length),
    given: sum((t) => t.given),
    neededGiven: sum((t) => t.neededGiven),
    givenMedian: turns.length ? median(turns.map((t) => t.given)) : 0,
    givenMost: Math.max(0, ...turns.map((t) => t.given)),
    short: turns
      .filter((t) => t.reached.length < t.needs.length)
      .map((t) => ({ case: t.case, turn: t.turn, namedOnly: t.namedOnly, missing: t.missing })),
  }
}

const percent = (part: number, whole: number) =>
  whole ? `${Math.round((part / whole) * 100)}%` : '-'

/** The measure in words, for a run's log and the documentation. */
export function printReached(where: string, r: Reached): string {
  return [
    `What reached the model, ${where}:`,
    `- The needed items reached the model whole in ${r.turnsReached} of ${r.turns} turns (context recall ${percent(r.turnsReached, r.turns)}); ${r.itemsReached} of ${r.items} needed items reached it whole, and ${r.itemsNamedOnly} more only by title, below a read's cut.`,
    `- ${r.neededGiven} of the ${r.given} items given to the model in those turns were needed (context precision ${percent(r.neededGiven, r.given)}); a turn gave ${r.givenMedian} items at the median and ${r.givenMost} at most.`,
    ...r.short.map(
      (s) =>
        `- ${s.case} turn ${s.turn + 1}: ${[
          ...s.namedOnly.map((t) => `"${t}" only by title`),
          ...s.missing.map((t) => `"${t}" did not reach it`),
        ].join('; ')}`,
    ),
  ].join('\n')
}
