import type { Vocabulary } from '@/api/client'

// The one place a value is looked up by name or by key in the vocabulary the shell holds. The
// vocabulary carries only the values context names (a dimension can hold 100,000): a value no item
// or suggestion names is not found here, and a list of a dimension's values reads the service
// (`getValuePage`). Each vocabulary read builds its lookup once.

type Dimension = Vocabulary['dimensions'][number]

/** A value context names: its key (`val:market/norway`), its name and its dimension. */
export type NamedValue = { key: string; name: string; dimension: Dimension }

export type ValueLookup = {
  /** A value by its name: in the dimension of this name, else in the first that names one so. */
  find: (name: string, dimension?: string) => NamedValue | undefined
  /** A value by its key: `val:market/norway`. */
  byKey: (key: string) => NamedValue | undefined
  /** Every value context names, dimension by dimension. */
  all: readonly NamedValue[]
}

const lookups = new WeakMap<Vocabulary, ValueLookup>()

export function valueLookup(vocabulary: Vocabulary): ValueLookup {
  const known = lookups.get(vocabulary)
  if (known) return known
  const all = vocabulary.dimensions.flatMap((dimension) =>
    dimension.values.map((v) => ({ key: `val:${dimension.id}/${v.id}`, name: v.name, dimension })),
  )
  const byKey = new Map(all.map((v) => [v.key, v]))
  // By name, the first dimension that names a value so first, as the vocabulary lists them.
  const byName = new Map<string, NamedValue>()
  const byNameIn = new Map<string, NamedValue>()
  for (const v of all) {
    if (!byName.has(v.name)) byName.set(v.name, v)
    byNameIn.set(`${v.dimension.name}\n${v.name}`, v)
  }
  const lookup: ValueLookup = {
    find: (name, dimension) =>
      dimension === undefined ? byName.get(name) : byNameIn.get(`${dimension}\n${name}`),
    byKey: (key) => byKey.get(key),
    all,
  }
  lookups.set(vocabulary, lookup)
  return lookup
}
