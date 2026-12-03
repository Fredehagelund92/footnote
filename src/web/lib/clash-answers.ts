import * as React from 'react'
import type { Relation, Review } from '@/model/review'

// The owner's answers to a clash before they publish (FR-225): how the suggestion relates to each
// live item about the same thing. They may give one in the Inbox pane or on the review, so both
// read and write the same answers, kept for this visit to the app; Publish sends them. One that
// is not given reads as the service's answer, else Unrelated, as the editor reads one left alone.

const chosen = new Map<string, Record<string, Relation>>()
const listeners = new Set<() => void>()
const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => listeners.delete(listener)
}
const none: Record<string, Relation> = {}

/** The answers a suggestion has, by the live item's id, and the way to give one. */
export function useClashAnswers(
  r: Pick<Review, 'id' | 'clash'> | undefined,
): [Record<string, Relation>, (factId: string, relation: Relation) => void] {
  const id = r?.id ?? ''
  const given = React.useSyncExternalStore(
    subscribe,
    () => chosen.get(id) ?? none,
    () => none,
  )
  const answers = React.useMemo(
    () => ({
      ...Object.fromEntries(
        (r?.clash?.items ?? []).map((c) => [c.factId, c.relation ?? 'unrelated']),
      ),
      ...given,
    }),
    [r?.clash, given],
  )
  const answer = React.useCallback(
    (factId: string, relation: Relation) => {
      chosen.set(id, { ...chosen.get(id), [factId]: relation })
      listeners.forEach((listener) => listener())
    },
    [id],
  )
  return [answers, answer]
}
