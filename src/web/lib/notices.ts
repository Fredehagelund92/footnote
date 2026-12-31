import * as React from 'react'
import { storageKey } from '@/lib/brand'

// Notice strips, by kind (owner's decision, 3 Dec 2026), kept in this browser for the person, as
// writing help and Settings' help aside keep theirs:
// - Why something is read-only ("From Cube - change them there"): stays, as every control a person
//   cannot use keeps its reason in sight. No close.
// - Live status with a count ("10 of 30 have no context yet"): closes until it changes. What it
//   counted is kept, and the strip comes back when something new joins: a closed strip never hides
//   a problem that grew.
// - A nudge or first step (Connect your AI, the demo's note): closes for good.
// - Safety and state ("Paused. Agents hear that context is paused"): stays while it is true, as
//   one person may not hide what changes what agents get. No close.
// Losing what is kept (another browser, cleared data) only brings a strip back once.

const key = (person: string, id: string) => storageKey(`notice:${id}:${person}`)

function read(person: string, id: string) {
  try {
    return localStorage.getItem(key(person, id))
  } catch {
    return null
  }
}

function keep(person: string, id: string, value: string) {
  try {
    localStorage.setItem(key(person, id), value)
  } catch {
    // Storage can be blocked; the strip still closes for this page.
  }
}

/** A nudge the person closed stays closed for them in this browser. */
export function useNudge(person: string, id: string) {
  const [closed, setClosed] = React.useState(() => read(person, id) === 'closed')
  const close = React.useCallback(() => {
    setClosed(true)
    keep(person, id, 'closed')
  }, [person, id])
  return { shown: !closed, close }
}

/**
 * A count the person closed stays closed until one of what it counts is new to them: `counted` is
 * what the strip counts now (the definitions with no context, by name), and closing keeps it.
 */
export function useCountNotice(person: string, id: string, counted: readonly string[]) {
  const [kept, setKept] = React.useState(() => {
    const raw = read(person, id)
    if (!raw) return null
    try {
      const list: unknown = JSON.parse(raw)
      return Array.isArray(list) ? new Set(list.map(String)) : null
    } catch {
      return null
    }
  })
  const close = () => {
    setKept(new Set(counted))
    keep(person, id, JSON.stringify(counted))
  }
  return { shown: !kept || counted.some((c) => !kept.has(c)), close }
}

/** A short name for words, so what was put away is known again without keeping the words. */
function nameOf(words: string) {
  let hash = 5381
  for (let i = 0; i < words.length; i++) hash = (Math.imul(hash, 33) ^ words.charCodeAt(i)) >>> 0
  return `${hash.toString(36)}.${words.length}`
}

/** How many put-away hints a browser remembers: the oldest are forgotten first. */
const PUT_AWAY_KEPT = 100

/**
 * Hints the person put away, each known by the words it was about: one stays away for the same
 * words, and other words are another hint.
 */
export function usePutAway(person: string, id: string) {
  const [names, setNames] = React.useState(() =>
    (read(person, id) ?? '').split(' ').filter(Boolean),
  )
  return {
    has: (words: string) => names.includes(nameOf(words)),
    put: (words: string) => {
      const next = [...names, nameOf(words)].slice(-PUT_AWAY_KEPT)
      setNames(next)
      keep(person, id, next.join(' '))
    },
  }
}
