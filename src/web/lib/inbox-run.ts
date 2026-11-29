// Go through: the Inbox one card at a time, as a run with an end. A run is what the list showed
// when it started, in its order, folded groups too. Its cards are kept in this browser under a
// short token the address carries (`?run=`), so a reload, Back and a link opened in this browser
// keep the place. A token this browser does not know starts the run again on all of Needs me.
// Going through decides nothing: a card passed stays in Needs me, and a run never changes a card.

/** A run: the cards it holds, in their order, and what the list showed when it started. */
export type Run = { ids: string[]; label: string }

/** The address's card at the end of a run (`?run=<token>&card=end`). */
export const RUN_END = 'end'

const KEY = 'footnote.inbox.runs'
/** Runs kept in the browser: the last few, so a reload or Back finds them, and no more. */
const KEPT = 10

/** A new run's token: short, as it sits in the address. */
export const newRunToken = () => Math.random().toString(36).slice(2, 10)

type Kept = Run & { token: string }

function isKept(r: unknown): r is Kept {
  if (typeof r !== 'object' || r === null) return false
  const { token, label, ids } = r as Record<string, unknown>
  return (
    typeof token === 'string' &&
    typeof label === 'string' &&
    Array.isArray(ids) &&
    ids.every((id: unknown) => typeof id === 'string')
  )
}

function kept(): Kept[] {
  try {
    const list: unknown = JSON.parse(localStorage.getItem(KEY) ?? '[]')
    return Array.isArray(list) ? list.filter(isKept) : []
  } catch {
    return []
  }
}

/** Keeps a run under its token. A browser that keeps nothing still has the run for this visit. */
export function keepRun(token: string, run: Run): Run {
  try {
    const rest = kept().filter((r) => r.token !== token)
    localStorage.setItem(KEY, JSON.stringify([...rest, { token, ...run }].slice(-KEPT)))
  } catch {
    // Storage is off or full: the run lasts until the page is left.
  }
  return run
}

/** The run kept under `token`, if this browser has it. */
export function readRun(token: string): Run | undefined {
  const r = kept().find((x) => x.token === token)
  return r && { ids: r.ids, label: r.label }
}

/**
 * The cards J and K step through: those of the run that still need you, in the run's order, and
 * the card on show, which stays in its place until the person moves on.
 */
export const runOrder = (run: Run, needing: ReadonlySet<string>, current?: string) =>
  run.ids.filter((id) => needing.has(id) || id === current)

/** The first card of the run that still needs you, or the end. */
export const runFirst = (run: Run, needing: ReadonlySet<string>) =>
  run.ids.find((id) => needing.has(id)) ?? RUN_END

/**
 * The card after `from` that still needs you, or the end: where a decision, or J on the last card,
 * goes. Cards passed before `from` wait for the end, which offers them again.
 */
export function runAfter(run: Run, needing: ReadonlySet<string>, from: string | undefined) {
  const at = from ? run.ids.indexOf(from) : -1
  if (at < 0) return runFirst(run, needing)
  return run.ids.slice(at + 1).find((id) => needing.has(id)) ?? RUN_END
}

/**
 * The card a run shows for the card in the address: that card while it still needs you, else the
 * next one that does (it was decided elsewhere, such as in the review), else the first, else the end.
 */
export function runCard(run: Run, needing: ReadonlySet<string>, asked: string | undefined) {
  if (asked === RUN_END) return RUN_END
  if (asked && run.ids.includes(asked))
    return needing.has(asked) ? asked : runAfter(run, needing, asked)
  return runFirst(run, needing)
}

/** How a run ended: the cards done (by anyone) and those that still need you. */
export function runTally(run: Run, needing: ReadonlySet<string>) {
  const left = run.ids.filter((id) => needing.has(id))
  return { done: run.ids.length - left.length, left }
}
