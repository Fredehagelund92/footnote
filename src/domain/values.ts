import * as z from 'zod/mini'
import { normalizeName } from './normalize-name.ts'

/*
  The values of a dimension that people write (values without figures, V1). A value is a name: a
  vocabulary term `val:<dimension>/<id>` with other names, published by an owner like any term
  (FR-125). People add one where they write context ("Add Norway to Market") or in Definitions,
  one at a time or as a pasted list. Footnote never reads a value from the data.
*/

/** The limits on what a person writes for one value, and how many one request may add. */
export const valueLimits = {
  name: 200,
  /** Other names people say for it, as for any term. */
  aliases: 20,
  /** How the data writes it (`NO` for Norway): what an agent's filter may pass. */
  writtenAs: 5,
  /** Values added in one request: a pasted list. */
  perRequest: 500,
  /** Values a writer adds in "Applies to" with one item. */
  perItem: 50,
} as const

/** A dimension of one of these types has no values: a date, a number or a yes or no. */
const typesWithoutValues = new Set(['time', 'number', 'boolean'])

/** Whether a dimension whose definitions have these types can have values. */
export const takesValues = (types: readonly (string | null)[]) =>
  !types.some((type) => type !== null && typesWithoutValues.has(type))

/** A name holds a letter or a digit: "***" names no value. */
const hasLetter = (name: string) => /[\p{L}\p{N}]/u.test(name)

/**
 * The part of a value's key its name makes: lower-case letters a to z, digits and `_`, as every
 * key. A name in other letters ("東京") makes a part from its own characters, so it has a key too.
 */
export function valuePart(name: string): string {
  const plain = name
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
  if (plain || !hasLetter(name)) return plain
  // FNV-1a over the name as it reads: the same name always makes the same part.
  let hash = 0x811c9dc5
  for (const char of normalizeName(name)) {
    hash ^= char.codePointAt(0)!
    hash = Math.imul(hash, 0x01000193) >>> 0
  }
  return `v_${hash.toString(16).padStart(8, '0')}`
}

/** A value's key in its dimension: `val:market/norway` for Norway in `dim:market`. */
export function valueKeyOf(dimensionKey: string, name: string): string | null {
  const part = valuePart(name.trim())
  return part ? `val:${dimensionKey.slice(dimensionKey.indexOf(':') + 1)}/${part}` : null
}

/** A value as a person writes it: its name, other names, and how the data writes it. */
export type WrittenValue = { name: string; aliases: string[]; writtenAs: string[] }

/** A value's other names as kept: each once whatever its case, and never its own name. */
export function otherNames(name: string, aliases: readonly string[]): string[] {
  const seen = new Set([normalizeName(name)])
  return aliases.flatMap((alias) => {
    const word = alias.trim()
    const said = normalizeName(word)
    if (!said || seen.has(said)) return []
    seen.add(said)
    return [word]
  })
}

/**
 * Values from a pasted list, one per line: the name, then any other names after commas ("Norway,
 * Norge"). Blank lines and repeats are left out; a line whose name holds no letter or digit is
 * returned in `unreadable`. Lines copied from a spreadsheet are read as `pastedLines` reads them.
 */
export function pastedValues(
  dimensionKey: string,
  text: string,
): { values: (WrittenValue & { key: string })[]; unreadable: string[] } {
  const values = new Map<string, WrittenValue & { key: string }>()
  const unreadable: string[] = []
  for (const line of pastedLines(dimensionKey, text).lines) {
    if (!line.key) {
      unreadable.push(line.text)
      continue
    }
    if (!values.has(line.key))
      values.set(line.key, {
        key: line.key,
        name: line.name,
        aliases: line.aliases,
        writtenAs: line.writtenAs,
      })
  }
  return { values: [...values.values()], unreadable }
}

/** One line of a pasted list, as read: `at` is its place among the text's lines, from 0. */
export type PastedLine = WrittenValue & { at: number; text: string; key: string | null }

/** Words after commas, each once and never the name. */
const aliasesOf = (name: string, cells: readonly string[]) => [
  ...new Set(
    cells
      .flatMap((cell) => cell.split(','))
      .map((word) => word.trim())
      .filter((word) => word && normalizeName(word) !== normalizeName(name)),
  ),
]

/**
 * A pasted list's lines. A line written by hand is a name, then any other names after commas.
 * Lines copied from a spreadsheet's columns come with tabs between them (`columns`): when every
 * such line's first cell is a word with no space, such as `paid_social` or `NO`, and one differs
 * from its name, the first column is read as the code in your data, then the name, then other
 * names; an empty first cell is a line with no code. `first` says how to read the first column
 * instead, as the person chose it.
 */
export function pastedLines(
  dimensionKey: string,
  text: string,
  first?: 'code' | 'name',
): { lines: PastedLine[]; columns: boolean; codeFirst: boolean } {
  const all = text.split(/\r?\n/).map((line, at) => ({
    line,
    at,
    cells: line.split('\t').map((cell) => cell.trim()),
  }))
  const filled = (cells: readonly string[]) => cells.filter(Boolean).length
  const columns = all.some(({ cells }) => filled(cells) > 1)
  const rows = all.filter(({ cells }) => filled(cells) > 1).map(({ cells }) => cells)
  const codeFirst =
    first === 'code' ||
    (first === undefined &&
      columns &&
      rows.every(([code]) => /^[\p{L}\p{N}_.-]*$/u.test(code!)) &&
      rows.some(([code, name]) => code && normalizeName(code) !== normalizeName(name!)))
  const lines: PastedLine[] = []
  for (const { line, at, cells } of all) {
    if (!filled(cells)) continue
    const tabbed = cells.length > 1
    const code = codeFirst && tabbed ? cells[0]! : ''
    // The name is the cell after the code; its commas, and the cells after it, are other names.
    const [nameCell = '', ...others] = tabbed ? cells.slice(codeFirst ? 1 : 0) : [cells[0]!]
    const [head = '', ...inName] = nameCell.split(',')
    const more = [...inName, ...others]
    const name = head.trim()
    const aliases = aliasesOf(name, more)
    if (!name && !code && !aliases.length) continue
    lines.push({
      at,
      text: line.trim(),
      name,
      aliases,
      writtenAs: code ? [code] : [],
      key: name ? valueKeyOf(dimensionKey, name) : null,
    })
  }
  return { lines, columns, codeFirst }
}

/**
 * A pasted line as it would go in: `new`, `there` (the dimension has a value of that name, so the
 * line adds nothing), or `fix` with why, in words, and the other name or code to leave out when
 * leaving it out lets the line go in.
 */
export type PastedRow = PastedLine &
  (
    | { status: 'new' | 'there'; other?: string }
    | { status: 'fix'; why: string; drop?: { field: 'alias' | 'code'; word: string } }
  )

/**
 * Each pasted line against the dimension's values (`held`, live and waiting) and the lines above
 * it: what goes in, what is there already, and what needs a change first.
 */
export function pastedRows(
  dimension: string,
  lines: readonly PastedLine[],
  held: readonly HeldValue[],
): PastedRow[] {
  const listed: HeldValue[] = []
  return lines.map((line): PastedRow => {
    if (!line.name)
      return {
        ...line,
        status: 'fix',
        why: line.writtenAs[0]
          ? `“${line.writtenAs[0]}” has a code but no name. Write its name.`
          : 'This line has other names but no name. Write its name.',
      }
    if (!line.key)
      return {
        ...line,
        status: 'fix',
        why: `“${line.name}” has no letter or digit to name a value with.`,
      }
    if (listed.some((v) => v.key === line.key))
      return { ...line, status: 'fix', why: `${line.name} is in your list twice.` }
    const clash = valueClash({ ...line, key: line.key }, held)
    if (clash?.same && clash.field === 'name' && !clash.other.waiting)
      return { ...line, status: 'there', other: clash.other.name }
    const twin = clash ? null : valueClash({ ...line, key: line.key }, listed)
    const found = clash ?? twin
    if (found) {
      const drop = found.field === 'name' ? undefined : { field: found.field, word: found.word }
      const why = twin
        ? found.field === 'code'
          ? `${found.other.name} in your list has the code ${found.word} already.`
          : `“${found.word}” names ${found.other.name} in your list already.`
        : clashWords(found, dimension)
      return { ...line, status: 'fix', why, ...(drop ? { drop } : {}) }
    }
    listed.push({
      key: line.key,
      name: line.name,
      words: [line.name, ...line.aliases],
      codes: line.writtenAs,
      waiting: false,
    })
    return { ...line, status: 'new' }
  })
}

/** The dimension key of a value key: `dim:market` for `val:market/norway`. */
export const dimensionOfValue = (key: string) => `dim:${key.slice(4, key.indexOf('/'))}`

/**
 * A value a dimension has, live or waiting for an owner, by the words it is written with and the
 * codes your data stores for it (`NO`), when those are known.
 */
export type HeldValue = {
  key: string
  name: string
  words: string[]
  codes?: string[]
  waiting: boolean
}

/**
 * What a new value says that another value of the dimension has already, or null: its key, its
 * name or another name of it (`same` when the word is that value's own name), or a code in your
 * data. A code finds a value only when one value has it, and a value's key part (`paid_search`)
 * is read as a code of it.
 */
export type ValueClash = {
  field: 'name' | 'alias' | 'code'
  word: string
  other: HeldValue
  same: boolean
}

/** A held value has this word as its name or another name of it. */
const namedBy = (h: HeldValue, word: string) =>
  h.words.some((w) => normalizeName(w) === normalizeName(word))
/** A held value has this code in your data, or its key's part is it (`paid_search`). */
const codedBy = (h: HeldValue, code: string) =>
  [h.key.slice(h.key.indexOf('/') + 1), ...(h.codes ?? [])].some(
    (c) => normalizeName(c) === normalizeName(code),
  )

export function valueClash(
  value: { key: string; name: string; aliases: readonly string[]; writtenAs?: readonly string[] },
  held: readonly HeldValue[],
): ValueClash | null {
  const same = (h: HeldValue, word: string) => normalizeName(h.name) === normalizeName(word)
  const twin = held.find((h) => h.key === value.key)
  if (twin) return { field: 'name', word: value.name, other: twin, same: true }
  for (const [field, word] of [
    ['name', value.name] as const,
    ...value.aliases.map((alias) => ['alias', alias] as const),
  ]) {
    const other = held.find((h) => namedBy(h, word))
    if (other) return { field, word, other, same: same(other, word) }
  }
  for (const code of value.writtenAs ?? []) {
    const other = held.find((h) => codedBy(h, code))
    if (other) return { field: 'code', word: code, other, same: false }
  }
  return null
}

/**
 * The held values that values being written could clash with, as `valueClash` reads them: one
 * with a key their names make, a word of theirs, or a code of theirs. The service sends these, so
 * a dimension's page says a clash at the word without holding every value of the dimension.
 */
export function heldBy(
  dimensionKey: string,
  values: readonly WrittenValue[],
  held: readonly HeldValue[],
): HeldValue[] {
  // By sets, not word by word: a pasted list against 100,000 values.
  const keys = new Set(values.flatMap((v) => valueKeyOf(dimensionKey, v.name) ?? []))
  const words = new Set(values.flatMap((v) => [v.name, ...v.aliases]).map(normalizeName))
  const codes = new Set(values.flatMap((v) => v.writtenAs).map(normalizeName))
  words.delete('')
  codes.delete('')
  return held.filter(
    (h) =>
      keys.has(h.key) ||
      h.words.some((w) => words.has(normalizeName(w))) ||
      [h.key.slice(h.key.indexOf('/') + 1), ...(h.codes ?? [])].some((c) =>
        codes.has(normalizeName(c)),
      ),
  )
}

/** What a clash says, about the word: "“Email” already names Email." */
export function clashWords(clash: ValueClash, dimension: string): string {
  const { other, word } = clash
  if (clash.field === 'code')
    return `${other.name} has the code ${word} in your data already. A code finds one value.`
  if (clash.same)
    return other.waiting
      ? `${other.name} waits for an owner of ${dimension} already.`
      : `${dimension} has ${other.name} already.`
  return `“${word}” already names ${other.name}${other.waiting ? ', which waits for an owner' : ''}. A word can name one value only.`
}

/**
 * Why a value can't be added to a dimension, or null: a dimension of dates, numbers or yes and no
 * has no values, and a word or a code another value has already is that value's. `held` are the
 * dimension's values, live and waiting; `types` its definitions' types.
 */
export function valueRefusal(
  dimension: { name: string; types: readonly (string | null)[] },
  value: { key: string; name: string; aliases: readonly string[]; writtenAs?: readonly string[] },
  held: readonly HeldValue[],
): string | null {
  if (!takesValues(dimension.types))
    return `${dimension.name} holds dates, numbers or yes and no, which have no values to add.`
  const clash = valueClash(value, held)
  return clash && clashWords(clash, dimension.name)
}

/**
 * The values a draft adds ("Add Norway to Market") that its scope still names and that are not
 * live (`live`, by key), each once.
 */
export function addedValues(
  draft: {
    scope?: { dimensionValues: readonly { value: string }[] }
    newValues?: NewValues
  },
  live: ReadonlySet<string>,
): NewValues {
  const named = new Set(draft.scope?.dimensionValues.map((v) => v.value) ?? [])
  const seen = new Set<string>()
  return (draft.newValues ?? []).filter((value) => {
    if (!named.has(value.key) || live.has(value.key) || seen.has(value.key)) return false
    seen.add(value.key)
    return true
  })
}

/**
 * The values a writer added in "Applies to" that the vocabulary has no term for yet ("Add Norway
 * to Market"), by the key the item's scope names each with, with any other names people say for
 * it: the suggestion's own, as its reason is, never part of the item. They go to the owner with it
 * and are published with it.
 */
export const newValuesSchema = z
  .array(
    z.strictObject({
      key: z.string().check(z.regex(/^val:[a-z0-9_]+\/[a-z0-9_]+$/)),
      name: z.string().check(z.trim(), z.minLength(1), z.maxLength(valueLimits.name)),
      aliases: z.optional(
        z
          .array(z.string().check(z.trim(), z.minLength(1), z.maxLength(valueLimits.name)))
          .check(z.maxLength(valueLimits.aliases)),
      ),
    }),
  )
  .check(z.maxLength(valueLimits.perItem))
export type NewValues = z.infer<typeof newValuesSchema>
