import type { NotTold } from '@contract/answer'
import type { AnswerState } from './ask'
import type { Kind } from './items'
import type { SavedResult } from './saved-questions'

/**
 * The editor's Try it (FR-108): what agents get for a question today, and what they would get with
 * the draft published, as the review reads it, with no model. It says what agents are handed,
 * never what any agent will write from it.
 */
export type DraftTry = {
  /** The draft's own topic, "Orders in Spain", or the question as it was asked. */
  question: string
  /** The id the draft is answered under: its item's, or TRY_ITEM_ID for a new one. */
  draftId: string
  before: TriedSide
  after: TriedSide
  /** Questions agents asked this week that would get the draft; null when none could be counted. */
  reach: number | null
  /** The saved questions the draft touches, each checked against it: shown only, never kept. */
  saved: SavedTouched[]
}

/** One side: the answer line, the sentence that says what applies, and the items agents get. */
export type TriedSide = {
  state: AnswerState
  /** "1 context item applies to Orders in Spain. Nothing else was looked up." */
  say: string
  items: { id: string; title: string; kind: Kind; summary: string }[]
  notTold?: NotTold
}

/** One saved question a draft touches, and what it does to its answer. */
export type SavedTouched = {
  id: string
  question: string
  result: SavedResult
  why: string
  before: string
  now: string
}
