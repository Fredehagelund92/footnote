import * as React from 'react'
import { storageKey } from '@/lib/brand'
import { passagesChanged } from '@/lib/passage-diff'
import { fieldRows } from '@/model/review-fields'
import { isDriverReview, type Review } from '@/model/review'

// The comparison's own state: what it counts (the parts that change, the stops N and P go
// through), and whether a person's review shows only the fields that change, as they last left the
// switch: on until they turn it off, then the way they left it, on every review in this browser.

const key = (person: string) => storageKey(`review-only-changed:${person}`)

function read(person: string) {
  try {
    return localStorage.getItem(key(person)) !== 'all'
  } catch {
    return true
  }
}

export function useOnlyChanged(person: string) {
  const [only, setOnlyState] = React.useState(() => read(person))
  // Another person signed in on the same page reads their own choice.
  const [was, setWas] = React.useState(person)
  if (was !== person) {
    setWas(person)
    setOnlyState(read(person))
  }
  const setOnly = React.useCallback(
    (next: boolean) => {
      setOnlyState(next)
      try {
        localStorage.setItem(key(person), next ? 'changed' : 'all')
      } catch {
        // Storage can be blocked; the switch still works on this page.
      }
    },
    [person],
  )
  return [only, setOnly] as const
}

/**
 * What the comparison counts for a review: the fields that change and that stay the same, as many
 * as the rows of the Fields table, and the stops N and P step through in the text as it
 * reads (each changed field row and each changed passage).
 */
export function compareCounts(r: Pick<Review, 'fields' | 'source'>) {
  const rows = fieldRows(r.fields.before, r.fields.after)
  const fields = rows.filter((x) => x.changed).length
  const passages = passagesChanged(r.source.before, r.source.after)
  return { changed: fields, same: rows.length - fields, fields, passages }
}

/**
 * What stands in the text's empty column: for a new item, nothing yet and what agents hear today;
 * for an archive, nothing and what they hear once it goes. Empty for an edit.
 */
export function missingWords(r: Pick<Review, 'mode' | 'tryIt'> & Partial<Pick<Review, 'fields'>>) {
  if (r.mode === 'edit') return undefined
  const heard = r.mode === 'new' ? r.tryIt.before : r.tryIt.after
  const nothing = r.mode === 'new' ? 'Nothing yet.' : 'Nothing.'
  // No agent gets a driver yet (FR-150): what they hear stays as it is.
  if (r.fields && isDriverReview({ fields: r.fields })) return nothing
  if (!heard.text) return `${nothing} Agents hear Not found.`
  const hear = r.mode === 'new' ? 'agents hear' : 'agents will hear'
  return `${nothing} Asked “${r.tryIt.question}”, ${hear}: “${heard.text}”`
}
