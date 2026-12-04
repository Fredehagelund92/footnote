import type { Vocabulary } from '@/api/client'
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

/** A value's dimension in the vocabulary: by its name, else the first that lists the value. */
function dimensionOfValue(ref: { name: string; of?: string }, vocabulary: Vocabulary) {
  return ref.of
    ? vocabulary.dimensions.find((d) => d.name === ref.of)
    : vocabulary.dimensions.find((d) => d.valueNames.includes(ref.name))
}

/** A value with its dimension filled in from the vocabulary, when it was not given. */
export function withDimension(ref: NameRef, vocabulary: Vocabulary): NameRef {
  if (ref.kind !== 'value' || ref.of) return ref
  const of = dimensionOfValue(ref, vocabulary)?.name
  return of ? { ...ref, of } : ref
}

/** A value's key from a mention's (`market/norway`): its name and its dimension's, from the vocabulary. */
export function valueOfKey(key: string, label: string, vocabulary: Vocabulary): NameRef {
  const [dimId, valueId] = key.split('/')
  const d = vocabulary.dimensions.find((x) => x.id === dimId)
  const i = d ? d.valueIds.indexOf(valueId ?? '') : -1
  return { kind: 'value', name: label || (d && i >= 0 ? d.valueNames[i] : '') || '', of: d?.name }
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

/** How many values the palette lists for some words. */
const VALUES_SHOWN = 5

/**
 * The values the words find, for the palette: those whose name has the words, in any dimension, the
 * name itself first, then those that start with them and those with a word that does. Two
 * letters at least, as the Filter's list asks; a dimension can hold thousands, so only the first
 * few come back.
 */
export function valuesFound(vocabulary: Vocabulary, words: string) {
  const q = words.trim().toLowerCase()
  if (q.length < 2) return []
  const found: { rank: number; name: string; of: string }[] = []
  for (const d of vocabulary.dimensions)
    for (const name of d.valueNames) {
      const at = name.toLowerCase().indexOf(q)
      if (at < 0) continue
      const rank =
        name.length === q.length ? 0 : at === 0 ? 1 : /[\s\-_/(]/.test(name[at - 1] ?? '') ? 2 : 3
      found.push({ rank, name, of: d.name })
    }
  // A stable sort: within a rank the vocabulary's own order stands.
  return found
    .sort((a, b) => a.rank - b.rank)
    .slice(0, VALUES_SHOWN)
    .map(({ name, of }) => ({ name, of }))
}
