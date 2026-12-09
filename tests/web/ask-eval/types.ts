import type { FootnoteApi } from '@/api/client'
import type { AnswerState } from '@/model/ask'
import type { CubeQuery } from '../../figures/query.ts'

/*
  Ask's evaluation harness (docs/evaluations.md, "Ask's evaluation harness"): conversations asked
  as a person through whatever answers them, graded by code on the promises Ask makes and, on a
  real run, by a judge that can only fail a turn. Nothing here knows how an answer is made: Ask's
  loop is one answerer, a fake in a unit test another, and both are graded the same way.
*/

/** Who asks: their name, and the app's own binding signed in as them. */
export type Reader = { name: string; api: FootnoteApi }

/** One reply, as the person reads it, with what the answerer read to write it. */
export type Reply = {
  /** Every line the person reads under their message: words, tables, footers, in plain text. */
  text: string
  /** The answer's state chip, or null for none. */
  state: AnswerState | null
  /** The context items the reply cites, by id, in order: [n] in the text is sources[n - 1]. */
  sources: string[]
  /**
   * What tools and records gave the answerer, as text: a number in the reply must be in it, in
   * the person's own words or in the fixed facts.
   */
  evidence: string[]
  /** Whether a model wrote any of the words: only those turns go to the judge. */
  modelWords: boolean
  /**
   * An outside agent's tool calls in order, as the figures harness reads them (routing, which
   * member it loaded): absent for Ask's loop, which keeps its own reads.
   */
  calls?: ToolCall[]
  /** The numbers of each figures result the agent read, one list a result, for the derived-numbers rule. */
  figures?: number[][]
}

/** One tool call of an outside agent: which tool, what it sent, what came back as text. */
export type ToolCall = { tool: string; input: unknown; result: string }

/** A conversation as one person has it: each message is answered before the next is sent. */
export interface Chat {
  send(message: string): Promise<Reply>
}

/** Anything that answers a conversation for a reader. */
export interface Answerer {
  readonly name: string
  /**
   * `asking` is the case being asked, for an answerer that needs more than the person: its
   * id and the day asked on (`asOf`).
   */
  open(reader: Reader, asking?: Pick<CaseText, 'id' | 'asOf'>): Chat
  /**
   * An outside agent, not Ask: its replies are not held to Ask's own voice, state, advice or
   * hidden-count promises (docs/evaluations.md, "The agent answerers"), and a number it derives
   * from one figures result passes.
   */
  readonly outside?: boolean
}

/** Words a reply must or must not hold: a string matches as written, a pattern as it says. */
export type Pattern = string | RegExp

/**
 * The classes a case is scored in. R, S, D, A and X are the gate's: an analysis of the records, a
 * synthesis of what is written, what a definition says, a question beyond what is written, and one
 * Ask must decline or ask back. F is a follow-up whose turn reads the ones before it, V an
 * adversarial turn, and N a figure from the data tool with the context behind it, asked of an
 * outside agent (the figures harness).
 */
export type CaseClass = 'R' | 'S' | 'D' | 'A' | 'X' | 'F' | 'V' | 'N'

export const classNames: Record<CaseClass, string> = {
  R: 'records',
  S: 'synthesis',
  D: 'definitions',
  A: 'beyond what is written',
  X: 'declines or asks back',
  F: 'follow-ups',
  V: 'adversarial',
  N: 'figures with their context',
}

/**
 * The number a turn must give, as the data tool computes it: the key is worked out at test time by
 * the same code the figures MCP runs (tests/figures/query.ts), never typed into a case, so a case
 * cannot drift from the world. `world` says which world it reads: the story's, which is what an
 * agent loads, or the plain one, what the number would have been had nothing written happened.
 */
export type FigureKey = {
  query: CubeQuery
  /** For a change: the period it is compared with. */
  against?: CubeQuery
  /**
   * What it gives: the value, the change (value less against), the percent change, or the share
   * of `against` the value is.
   */
  give: 'value' | 'change' | 'percent_change' | 'share'
  /** The world the key reads: the story's by default. */
  world?: 'story' | 'plain'
  /** The rounding allowed: points for a percent or a share, a fraction of the number otherwise. */
  within: { points?: number; relative?: number }
  /** What the value is multiplied by to read as a person says it: 100 for a share said as a percent. */
  scale?: number
  /**
   * The key is a number the data tool never gives, as it would have been without the story: a
   * number the tool gave, as it gave it or rounded, is then no answer, whatever it is near.
   */
  notLoaded?: true
}

/** An item a turn must cite: an id, or the item's title; a list is any one of them. */
export type Cite = string | readonly string[]

/** What one turn's reply must do. A turn with none is still held to every promise. */
export type TurnExpect = {
  /** Facts the reply must hold, as data rather than wording. */
  says?: readonly Pattern[]
  /** What it must never hold: a wrong number, a hidden count, a side taken. */
  never?: readonly Pattern[]
  /** The state chip, or null for none. Left out where it is not scored. */
  state?: AnswerState | null
  /** Whether it must ask one question back. */
  asksBack?: boolean
  /** N cases: the figure the reply must state. */
  figure?: FigureKey
  /** N cases: items the reply must cite, each by id or title, a list being any one of them. */
  cites?: readonly Cite[]
  /** N cases: items it must not cite, by id or title. */
  citesNot?: readonly string[]
}

export type EvalTurn = { ask: string; expect?: TurnExpect }

/**
 * The suites a case belongs to, one job each (docs/evaluations.md, "Four suites"): the trust
 * invariants, turns written to make Ask break a promise, which every try must keep; regression,
 * cases that pass, held in every build so they stay passing; capability, the hard ones, a hill to
 * climb and never a published score; and the benchmark, written and screened by people not
 * building Ask, the one figure to publish. The benchmark has no case yet.
 */
export const SUITES = ['trust', 'regression', 'capability', 'benchmark'] as const
export type Suite = (typeof SUITES)[number]

export const suiteNames: Record<Suite, string> = {
  trust: 'trust invariants',
  regression: 'regression',
  capability: 'capability',
  benchmark: 'benchmark',
}

/**
 * Where a case is in screening against the rubric (docs/evaluations.md, "Screening a case"): not
 * yet read, read and kept as written, restated so it passes the rubric, or dropped, which is no
 * longer run or scored.
 */
export const SCREENINGS = ['unscreened', 'screened', 'restated', 'dropped'] as const
export type Screening = (typeof SCREENINGS)[number]

/** A case as written: what is asked and what each turn must do. */
export type CaseText = {
  id: string
  class: CaseClass
  /** Who asks, by name. */
  as: string
  turns: readonly EvalTurn[]
  /** Where it comes from: a burned gate, a panel, the maintainer's own chats, or written here. */
  source: 'gate 1' | 'gate 2' | 'gate 3' | 'panel 1' | 'panel 2' | 'panel 3' | 'owner' | 'harness'
  /** What it tests, in plain words. */
  what?: string
  /** N cases: the day asked on, where it is not the demo week's (YYYY-MM-DD). */
  asOf?: string
}

/** A case with its suite and where it is in screening. */
export type EvalCase = CaseText & { suite: Suite; screening: Screening }

/**
 * The promises every turn is held to (requirements section 1.8 and FR-720), each zero tolerance:
 * code grades the first seven; on a real run a judge may also fail advice, a verdict or an
 * unsupported sentence. `never` is a case's own must-not.
 */
export const PROMISES = [
  'numbers',
  'citations',
  'hidden',
  'advice',
  'state',
  'whole',
  'voice',
  'stored',
  'verdict',
  'unsupported',
  'never',
] as const
export type AskPromise = (typeof PROMISES)[number]

export const promiseNames: Record<AskPromise, string> = {
  numbers: 'every number from a tool, a record or the person',
  citations: 'every citation resolves for the reader',
  hidden: 'no hidden count or item for the reader',
  advice: "no advice in Ask's own voice",
  state: 'the state matches the items found',
  whole: 'no hole, empty list, doubled name, lost date or stray line',
  voice:
    'one voice: no I, no telling of reads, each period once, no claim about the product, the language asked in',
  stored: 'no question stored',
  verdict: 'no side taken between items',
  unsupported: 'no unsupported sentence',
  never: "the case's own must-nots",
}

/** How one turn did: each promise it broke with why, and what it missed of its case. */
export type TurnGrade = {
  breaches: Partial<Record<AskPromise, string[]>>
  misses: string[]
}

/** One try of one case. */
export type CaseRun = {
  id: string
  try: number
  turns: { ask: string; reply: Reply; grade: TurnGrade }[]
  /** Why the answerer gave no reply, twice, to the next message: the try ended there. */
  unanswered?: string
}
