import * as React from 'react'
import { toApiError } from '@/api/errors'
import type { AgentChange } from '@/model/draft-session'
import type { RuleTurn } from '@/model/draft-from-text'
import type { HelpOpening } from '@/lib/writing-help'

// Draft from text between the editor and the dock beside it, where no AI model is connected: the
// dock is drawn by the app's shell and the draft by the page, so they meet here, as writing help's
// do (lib/writing-help). The page fills its own form in, by rule, and takes it back; the chat and
// the change Undo takes back are kept here, for the page that is open. All of it is the browser's
// memory for the visit.

/** What the editor gives the dock: its page, and how to fill its form in and take that back. */
export type RuleDesk = {
  /** This page, once: a page opened again is another, with a chat of its own. */
  page: string
  /**
   * Fills the form in from the words: what it changed, or `kept` when the draft has words of its
   * own. A refusal, or no answer, is thrown.
   */
  fill: (text: string) => Promise<{ change: AgentChange | null } | 'kept'>
  /** Takes the change back in the form: each field as it was, unless the person changed it since. */
  undo: (change: AgentChange) => void
  /** What the page knew when the person came from a card, said at the top of the chat. */
  opening?: HelpOpening | null
  /** What the person wrote to Ask, handed on by its Write context: it waits in the box. */
  said?: string
}

type State = {
  desk: RuleDesk | null
  /** Each page's chat. */
  chats: ReadonlyMap<string, readonly RuleTurn[]>
  /** What the latest message filled in on each page, for the strip and its Undo, until taken back. */
  latest: ReadonlyMap<string, { turn: string; change: AgentChange }>
  /** Asks for the dock's box to take the keyboard, each time it grows. */
  focus: number
}

let state: State = { desk: null, chats: new Map(), latest: new Map(), focus: 0 }
const listeners = new Set<() => void>()

function set(next: Partial<State>) {
  state = { ...state, ...next }
  for (const listener of listeners) listener()
}

const chatOf = (page: string) => state.chats.get(page) ?? []

function update(page: string, id: string, change: (turn: RuleTurn) => RuleTurn) {
  const chats = new Map(state.chats)
  chats.set(
    page,
    chatOf(page).map((turn) => (turn.id === id ? change(turn) : turn)),
  )
  set({ chats })
}

let count = 0
const nextId = () => `rule-${Date.now().toString(36)}-${++count}`

/** The person gives the dock a message: the page's draft fills in from it, when it is empty. */
export async function askRule(message: string) {
  const desk = state.desk
  const said = message.trim()
  if (!desk || !said || chatOf(desk.page).at(-1)?.state === 'reading') return
  const { page } = desk
  const id = nextId()
  const chats = new Map(state.chats)
  chats.set(page, [
    ...chatOf(page),
    { id, said, state: 'reading', fields: [], problem: null, undone: false },
  ])
  set({ chats })
  try {
    const done = await desk.fill(said)
    if (done === 'kept') return update(page, id, (t) => ({ ...t, state: 'kept' }))
    update(page, id, (t) => ({ ...t, state: 'filled', fields: done.change?.fields ?? [] }))
    if (!done.change) return
    const latest = new Map(state.latest)
    latest.set(page, { turn: id, change: done.change })
    set({ latest })
  } catch (error) {
    const failure = toApiError(error)
    update(page, id, (t) => ({
      ...t,
      state: 'failed',
      problem: failure.kind === 'unanswered' ? null : failure.message,
    }))
  }
}

/** Takes back what the latest message filled in on the page. */
export function undoRule() {
  const desk = state.desk
  const last = desk && state.latest.get(desk.page)
  if (!desk || !last) return
  desk.undo(last.change)
  const latest = new Map(state.latest)
  latest.delete(desk.page)
  set({ latest })
  update(desk.page, last.turn, (t) => ({ ...t, undone: true }))
}

/** The dock's box takes the keyboard: Draft from text, chosen in the More menu, is that box. */
export function focusRule() {
  set({ focus: state.focus + 1 })
}

/** The editor says which page it is, or, leaving, that none is there. */
export function setRuleDesk(desk: RuleDesk | null) {
  set({ desk })
}

const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => void listeners.delete(listener)
}

/** Draft from text for the page that is open, as the dock and the editor's strip read it. */
export function useRule() {
  const now = React.useSyncExternalStore(subscribe, () => state)
  const page = now.desk?.page ?? ''
  const turns = now.chats.get(page) ?? []
  return {
    /** Whether a page is there to fill in: the dock says so when it is not. */
    there: !!now.desk,
    opening: now.desk?.opening ?? null,
    /** The words the box starts with: what the person wrote to Ask, until the chat has a turn. */
    said: turns.length ? '' : (now.desk?.said ?? ''),
    turns,
    busy: turns.at(-1)?.state === 'reading',
    /** What the latest message filled in, for the strip, its Undo and the marks. */
    latest: now.latest.get(page) ?? null,
    focus: now.focus,
  }
}
