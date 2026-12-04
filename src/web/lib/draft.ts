import * as React from 'react'
import type { Fact } from '@/model/items'

// The context item being written in the editor, so Try it in the dock can ask against it: the
// words as they are, and whether it is a new item or a change to a published one.

export type HeldDraft = { fact: Fact; isNew: boolean }

let current: HeldDraft | null = null
const listeners = new Set<() => void>()

export function setDraft(draft: HeldDraft | null) {
  current = draft
  listeners.forEach((l) => l())
}

export function useDraft() {
  return React.useSyncExternalStore(
    (l) => {
      listeners.add(l)
      return () => listeners.delete(l)
    },
    () => current,
  )
}
