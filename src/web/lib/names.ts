import type { Vocabulary } from '@/api/client'
import { valueLookup } from '@/lib/value-lookup'
import { openDock } from '@/lib/dock'
import { navigate } from '@/lib/router'
import { mayOpenSettings } from '@/lib/settings-access'
import type { Person } from '@/model/people'

// A name in Footnote's words, wherever it shows as a chip: a metric, a dimension, a term, a value
// of a dimension, a domain or a person. Each one has one card (name-card.tsx) and one place it
// opens: a definition in the side panel, a value at its row on its dimension's definition (a
// value has no page of its own yet), a domain's page and a person's sheet in Settings for those who
// may open them. The card's words (name-card-body.tsx) count the context items that apply to it
// from the library the browser holds, and link to Context filtered to them.

export type NameRef =
  | { kind: 'metric' | 'dimension' | 'term'; name: string }
  /** A value by its name, with its dimension's name when it is known. */
  | { kind: 'value'; name: string; of?: string }
  | { kind: 'domain'; id: string }
  | { kind: 'person'; name: string }

/** A value's dimension in the vocabulary: by its name, else the first whose values context names it in. */
function dimensionOfValue(ref: { name: string; of?: string }, vocabulary: Vocabulary) {
  return ref.of
    ? vocabulary.dimensions.find((d) => d.name === ref.of)
    : valueLookup(vocabulary).find(ref.name)?.dimension
}

/** A value with its dimension filled in from the vocabulary, when it was not given. */
export function withDimension(ref: NameRef, vocabulary: Vocabulary): NameRef {
  if (ref.kind !== 'value' || ref.of) return ref
  const of = dimensionOfValue(ref, vocabulary)?.name
  return of ? { ...ref, of } : ref
}

/** A value's key from a mention's (`market/norway`): its name and its dimension's, from the vocabulary. */
export function valueOfKey(key: string, label: string, vocabulary: Vocabulary): NameRef {
  const d = vocabulary.dimensions.find((x) => x.id === key.split('/')[0])
  const name = label || valueLookup(vocabulary).byKey(`val:${key}`)?.name || ''
  return { kind: 'value', name, of: d?.name }
}

/**
 * Where a name opens, when it opens anywhere: a definition in the side panel, a value at its row
 * on its dimension's, a domain's page and a person's sheet for those whom Settings lets in. Null
 * for a name with nowhere to go (a value of no known dimension, a person for most people).
 */
export function openerOf(ref: NameRef, me: Pick<Person, 'admin' | 'owns'>): (() => void) | null {
  switch (ref.kind) {
    case 'metric':
    case 'dimension':
    case 'term':
      return () => openDock('def', ref.name)
    case 'value': {
      const of = ref.of
      return of ? () => openDock('def', of, { value: ref.name }) : null
    }
    case 'domain': {
      const path = `/settings/domains/${ref.id}`
      return mayOpenSettings(path, me) ? () => navigate(path) : null
    }
    case 'person':
      return me.admin ? () => navigate('/settings/people', { person: ref.name }) : null
  }
}
