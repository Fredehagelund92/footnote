import type { RuntimeDefinition, RuntimeMessage } from '../../domain/connector-runtime.ts'
import {
  CALC_MAX,
  columnsOf,
  descriptionCopy,
  meaningMark,
  synonymsOf,
} from '../../domain/definition-helpers.ts'
import { manifest } from './manifest.ts'
import { importedModelsKey, quotedName } from './unverified.ts'

/*
  Snowflake semantic views, made into definitions: pure, with no network, no folder and no clock.
  A view's definition is the YAML Snowflake gives (SYSTEM$READ_YAML_FROM_SEMANTIC_VIEW), parsed in
  the connector's worker; the live read and a file a pipeline wrote give the same document, so
  both routes come through here (docs/connectors/authoring.md, "Mapping rules").

  - A semantic view is a group. Each public dimension and metric of its logical tables is
    `snowflake:<view>.<table>/<member>`, and each of its derived metrics `snowflake:<view>.<metric>`.
  - Left out: facts (the helpers metrics are built on), private members, dimensions labelled as
    filters, a table's key columns Snowflake lists as dimensions, relationships, verified
    queries, custom instructions and sample values. None of their SQL or text crosses.
  - Snowflake stores an unquoted name in capitals: it reads in lower case, so `TOTAL_REVENUE` is
    `total_revenue`. A quoted name keeps its case.
  - Snowflake has no label and names no domain: every title is null, and each view warns
    `missing_domain` for an administrator to map.
  - The mark is the meaning: a member's calculation, with the calculations it builds on, its type,
    its aggregation rules and its description. Never its synonyms, its table's base table, the
    database or the order of the document. Keys Snowflake adds later are read past, never refused.
*/

type Warning = Extract<RuntimeMessage, { type: 'warning' }>
type Record_ = Record<string, unknown>

/** One view's document, as the worker parsed it, and the file it came from, if any. */
export interface ViewDocument {
  document: unknown
  /**
   * The file the view came from, relative to the folder read; null when read from Snowflake. It
   * only decides which of two views of one name is kept.
   */
  file: string | null
}

const isRecord = (value: unknown): value is Record_ =>
  typeof value === 'object' && value !== null && !Array.isArray(value)
const records = (value: unknown): Record_[] => (Array.isArray(value) ? value.filter(isRecord) : [])
const text = (value: unknown): string | null =>
  typeof value === 'string' && value.trim() ? value : null
const texts = (value: unknown): string[] =>
  Array.isArray(value) ? value.flatMap((entry) => (typeof entry === 'string' ? [entry] : [])) : []

/**
 * Whether a document is a semantic view's definition: a name, and logical tables, derived metrics
 * or imports. Another tool's file, Snowflake's other exports and a dbt or Cube file are not.
 */
export function isSemanticView(document: unknown): document is Record_ {
  return (
    isRecord(document) &&
    text(document.name) !== null &&
    (Array.isArray(document.tables) ||
      Array.isArray(document.metrics) ||
      Array.isArray(document.imports))
  )
}

/** An identifier Snowflake stores in capitals when it is not quoted. */
const unquoted = /^[A-Za-z_][A-Za-z0-9_$]*$/
/** A name that can stand in a ref: what goes between its dots and slashes. */
const refPart = /^[A-Za-z0-9_-]{1,200}$/

/**
 * A name as Footnote reads it: an unquoted identifier in lower case, since Snowflake stores it in
 * capitals; a quoted one as written, in lower case only when it is all capitals.
 */
export function nameOf(raw: unknown): string | null {
  const given = text(raw)?.trim()
  if (!given) return null
  const quoted = quotedName.exec(given)
  const name = quoted ? quoted[1]!.replaceAll('""', '"') : given
  if (!quoted && unquoted.test(name)) return name.toLowerCase()
  return /\p{Ll}/u.test(name) ? name : name.toLowerCase()
}

/** The key a reference finds a name by: Snowflake's own, whatever the case it was read in. */
const keyOf = (name: string) => name.toLowerCase()

/** Snowflake's value types, by the word before any precision: `NUMBER(38,0)` is `NUMBER`. */
const knownTypes = new Set(
  [
    'NUMBER DECIMAL NUMERIC INT INTEGER BIGINT SMALLINT TINYINT BYTEINT DECFLOAT',
    'FLOAT FLOAT4 FLOAT8 DOUBLE REAL',
    'VARCHAR CHAR CHARACTER STRING TEXT NCHAR NVARCHAR NVARCHAR2 BINARY VARBINARY BOOLEAN',
    'DATE DATETIME TIME TIMESTAMP TIMESTAMP_LTZ TIMESTAMP_NTZ TIMESTAMP_TZ',
    'VARIANT OBJECT ARRAY MAP GEOGRAPHY GEOMETRY VECTOR FILE',
  ]
    .join(' ')
    .split(' '),
)
const timeTypes = new Set(['DATE', 'DATETIME', 'TIME'])

/** The word for a type, without its precision; null when there is none. */
function baseType(dataType: unknown): string | null {
  const given = text(dataType)
  if (!given) return null
  const word = given.trim().toUpperCase().replace(/\(.*$/s, '').replace(/\s+/g, ' ').trim()
  return word === 'DOUBLE PRECISION' ? 'DOUBLE' : word
}

/** The type as the mark sees it: Snowflake's spelling, without spaces. */
const markType = (dataType: unknown) => text(dataType)?.toUpperCase().replace(/\s+/g, '') ?? null

/**
 * A SQL calculation as the mark sees it: the same in any layout and case, since Snowflake writes
 * an unquoted name in capitals on read-back. Quoted names and literals keep their case.
 */
export function normalSql(expression: string): string {
  const parts = expression.match(/'(?:[^']|'')*'|"(?:[^"]|"")*"|[^'"]+|['"]/g) ?? []
  return parts
    .map((part) =>
      part.startsWith("'") || part.startsWith('"')
        ? part
        : part
            .toUpperCase()
            .replace(/\s+/g, ' ')
            .replace(/ ?([(),*+/=<>|;:-]) ?/g, '$1'),
    )
    .join('')
    .trim()
}

/** A name a calculation reads, as written: `orders.total_revenue` or `total_revenue`. */
interface Reference {
  table: string | null
  name: string
}

const identifier = String.raw`"(?:[^"]|"")+"|[A-Za-z_][A-Za-z0-9_$]*`
const referencePattern = new RegExp(
  String.raw`'(?:[^']|'')*'|(${identifier})(?:\s*\.\s*(${identifier}))?(?:\s*\.\s*(${identifier}))?`,
  'g',
)

/** The names a calculation reads: one or two parts each; literals and longer paths are none. */
function referencesOf(expression: string): Reference[] {
  const found: Reference[] = []
  for (const match of expression.matchAll(referencePattern)) {
    if (!match[1] || match[3]) continue
    const first = nameOf(match[1])
    const second = match[2] ? nameOf(match[2]) : null
    if (first === null) continue
    found.push(second === null ? { table: null, name: first } : { table: first, name: second })
  }
  return found
}

type MemberKind = 'dimension' | 'time_dimension' | 'fact' | 'metric'

/** A member of a view: where it sits, what it is, and the record the document gives. */
interface Member {
  view: string
  /** Its logical table; null for a derived metric. */
  table: string | null
  kind: MemberKind
  name: string
  record: Record_
  /** Imported from another view: it builds meaning, but is that view's to send. */
  imported: boolean
}

const isPrivate = (record: Record_) =>
  text(record.access_modifier)?.trim().toLowerCase() === 'private_access'
const isFilter = (record: Record_) =>
  texts(record.labels).some((label) => label.trim().toLowerCase() === 'filter')

/** The members a view defines and the members it imports, found by table and name. */
class ViewIndex {
  /** By table key, then member key. */
  readonly tables = new Map<string, Map<string, Member>>()
  /** Derived metrics, by key. */
  readonly derived = new Map<string, Member>()
  /** The columns a table joins on, by table key: its keys and its relationships' columns. */
  readonly keyColumns = new Map<string, Set<string>>()

  add(member: Member) {
    if (member.table === null) {
      if (!this.derived.has(keyOf(member.name))) this.derived.set(keyOf(member.name), member)
      return
    }
    const table = this.tables.get(keyOf(member.table)) ?? new Map<string, Member>()
    this.tables.set(keyOf(member.table), table)
    const existing = table.get(keyOf(member.name))
    // A view's own member wins over one it imports, and a metric over a dimension of its name.
    if (
      existing &&
      (existing.imported === member.imported ? existing.kind === 'metric' : !existing.imported)
    )
      return
    table.set(keyOf(member.name), member)
  }

  keyColumn(table: string, column: string) {
    const columns = this.keyColumns.get(keyOf(table)) ?? new Set<string>()
    columns.add(keyOf(column))
    this.keyColumns.set(keyOf(table), columns)
  }

  /** The member a reference names, from where the calculation sits; null for a column. */
  resolve(reference: Reference, from: Member): Member | null {
    if (reference.table !== null)
      return this.tables.get(keyOf(reference.table))?.get(keyOf(reference.name)) ?? null
    // A derived metric reads the view's other derived metrics by their names alone.
    if (from.table === null) {
      const derived = this.derived.get(keyOf(reference.name))
      return derived && derived !== from ? derived : null
    }
    return null
  }

  /** Whether a qualified reference names a table the view knows. */
  knowsTable(table: string) {
    return this.tables.has(keyOf(table))
  }
}

/** Each member of a view document's tables and derived metrics, as `imported` says. */
function membersOf(view: string, document: Record_, imported: boolean): Member[] {
  const members: Member[] = []
  for (const table of records(document.tables)) {
    const tableName = nameOf(table.name)
    if (tableName === null) continue
    for (const kind of ['dimensions', 'time_dimensions', 'facts', 'metrics'] as const)
      for (const record of records(table[kind]))
        members.push({
          view,
          table: tableName,
          kind: kind === 'dimensions' ? 'dimension' : (kind.slice(0, -1) as MemberKind),
          name: nameOf(record.name) ?? '',
          record,
          imported,
        })
  }
  for (const record of records(document.metrics))
    members.push({
      view,
      table: null,
      kind: 'metric',
      name: nameOf(record.name) ?? '',
      record,
      imported,
    })
  return members.filter((member) => member.name !== '')
}

/** The index of one view: what it defines, then what its imports hold, for references. */
function indexOf(view: string, document: Record_): ViewIndex {
  const index = new ViewIndex()
  for (const member of membersOf(view, document, false)) index.add(member)
  for (const model of records(document[importedModelsKey]))
    for (const member of membersOf(view, model, true)) index.add(member)
  for (const table of records(document.tables)) {
    const name = nameOf(table.name)
    if (name === null) continue
    const keys = [
      ...texts(isRecord(table.primary_key) ? table.primary_key.columns : []),
      ...records(table.unique_keys).flatMap((key) => texts(key.columns)),
    ]
    for (const column of keys) index.keyColumn(name, nameOf(column) ?? column)
    // A table named only by an import still takes its members' references.
    if (!index.tables.has(keyOf(name))) index.tables.set(keyOf(name), new Map())
  }
  for (const relationship of records(document.relationships)) {
    const left = nameOf(relationship.left_table)
    const right = nameOf(relationship.right_table)
    for (const pair of records(relationship.relationship_columns)) {
      const leftColumn = nameOf(pair.left_column)
      const rightColumn = nameOf(pair.right_column)
      if (left && leftColumn) index.keyColumn(left, leftColumn)
      if (right && rightColumn) index.keyColumn(right, rightColumn)
    }
  }
  return index
}

/**
 * A dimension that is only a key column of its table, as Snowflake lists the columns a table joins
 * on: its name is the column it reads, that column is a key or a relationship's column, and it
 * says nothing more. People never ask for one.
 */
function isKeyColumn(member: Member, index: ViewIndex): boolean {
  if (member.kind !== 'dimension' || member.table === null) return false
  const { record } = member
  if (text(record.description) || synonymsOf(record.synonyms).length) return false
  const expression = text(record.expr)
  const read = expression ? referencesOf(expression) : []
  if (read.length !== 1 || keyOf(read[0]!.name) !== keyOf(member.name)) return false
  if (read[0]!.table !== null && keyOf(read[0]!.table) !== keyOf(member.table)) return false
  return index.keyColumns.get(keyOf(member.table))?.has(keyOf(member.name)) ?? false
}

/** What a calculation builds on: the members it reads, or that one it needs is missing. */
interface Calculation {
  /** The meaning: the calculation and what it builds on, without any member's words. */
  meaning: unknown
  /** The members it reads, at every depth. */
  inputs: Member[]
  /** The columns it reads, through the facts and dimensions it builds on. */
  columns: string[]
}

/** The calculations of a view's members, each worked out once. */
class Calculations {
  readonly #index: ViewIndex
  readonly #done = new Map<Member, Calculation | null>()

  constructor(index: ViewIndex) {
    this.#index = index
  }

  /** A member's calculation, or null when it reads a member the view does not hold. */
  of(member: Member, seen: ReadonlySet<Member> = new Set()): Calculation | null {
    if (this.#done.has(member)) return this.#done.get(member)!
    if (seen.has(member)) return null
    const calculation = this.#work(member, new Set([...seen, member]))
    this.#done.set(member, calculation)
    return calculation
  }

  #work(member: Member, seen: ReadonlySet<Member>): Calculation | null {
    const { record } = member
    const expression = text(record.expr) ?? ''
    const inputs: Member[] = []
    const reads: { key: string; meaning: unknown }[] = []
    const columns: string[] = []
    const memberNames = new Set<string>()
    for (const reference of referencesOf(expression)) {
      const input = this.#index.resolve(reference, member)
      if (input === null) {
        // A name alone is a column or a function. A table's member may read its base table's
        // columns as `table.column`, so only a table the view lacks is missing there; a derived
        // metric reads metrics only, so any `table.name` it cannot find is.
        if (
          reference.table !== null &&
          (member.table === null || !this.#index.knowsTable(reference.table))
        )
          return null
        continue
      }
      memberNames.add(keyOf(reference.name))
      const calculation = this.of(input, seen)
      if (calculation === null) return null
      const key = `${input.table ?? ''}/${keyOf(input.name)}`
      if (!reads.some((read) => read.key === key)) reads.push({ key, meaning: calculation.meaning })
      if (!inputs.includes(input)) inputs.push(input)
      for (const deeper of calculation.inputs) if (!inputs.includes(deeper)) inputs.push(deeper)
      // A metric's columns are its own and its helpers': a fact or dimension, not another metric.
      if (input.kind !== 'metric') columns.push(...calculation.columns)
    }
    for (const column of columnsOf(expression))
      if (!memberNames.has(keyOf(column))) columns.push(column)
    reads.sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0))
    const lod = text(record.lod_dimension_type)
    return {
      meaning: {
        kind: member.kind === 'metric' ? 'metric' : member.kind === 'fact' ? 'fact' : 'dimension',
        expr: normalSql(expression),
        type: markType(record.data_type),
        reads: reads.map((read) => read.meaning),
        // What changes how a metric adds up, by name.
        nonAdditive: records(record.non_additive_dimensions).map((entry) => [
          keyOf(nameOf(entry.table) ?? ''),
          keyOf(nameOf(entry.dimension) ?? ''),
          text(entry.sort_direction)?.toLowerCase() ?? 'ascending',
          text(entry.null_order)?.toLowerCase() ?? null,
        ]),
        using: texts(record.using_relationships)
          .map((name) => keyOf(nameOf(name) ?? name))
          .sort(),
        lod: lod
          ? [
              lod.toLowerCase(),
              records(record.lod_dimensions)
                .map(
                  (entry) =>
                    `${keyOf(nameOf(entry.table) ?? '')}.${keyOf(nameOf(entry.dimension) ?? '')}`,
                )
                .sort(),
            ]
          : null,
      },
      inputs,
      columns: [...new Set(columns)],
    }
  }
}

/** What a read of the views gives: definitions, the warnings to send first, and if it is whole. */
export interface Mapped {
  definitions: RuntimeDefinition[]
  warnings: Warning[]
  complete: boolean
  /** The views read, by name. */
  views: string[]
}

const byRef = (a: RuntimeDefinition, b: RuntimeDefinition) =>
  a.ref < b.ref ? -1 : a.ref > b.ref ? 1 : 0
const byWarning = (a: Warning, b: Warning) =>
  `${a.code}\u0000${a.target}` < `${b.code}\u0000${b.target}` ? -1 : 1

/**
 * Every definition the views hold, with the warnings to send before them and whether the read is
 * whole. The order of the views, of their members and of their keys never matters.
 */
export async function mapDefinitions(views: readonly ViewDocument[]): Promise<Mapped> {
  const definitions: RuntimeDefinition[] = []
  const warnings: Warning[] = []
  const warned = new Set<string>()
  let complete = true
  const warn = (code: string, target: string) => {
    const key = `${code}\u0000${target}`
    if (warned.has(key)) return
    warned.add(key)
    warnings.push({ type: 'warning', code, target })
  }
  const own = (code: string) => `${manifest.id}.${code}`
  const seenViews = new Set<string>()

  // In name order, so which of two views of one name is kept never depends on the input's order.
  const ordered = views
    .filter((view) => isSemanticView(view.document))
    .map((view) => ({ ...view, name: nameOf((view.document as Record_).name)! }))
    .sort((a, b) =>
      a.name < b.name ? -1 : a.name > b.name ? 1 : (a.file ?? '') < (b.file ?? '') ? -1 : 1,
    )

  for (const { document: raw, name: view } of ordered) {
    const document = raw as Record_
    if (!refPart.test(view)) {
      warn(own('unusable_name'), view.slice(0, 200))
      continue
    }
    if (seenViews.has(keyOf(view))) {
      warn(own('same_name'), view)
      continue
    }
    seenViews.add(keyOf(view))
    // Snowflake names no domain: an administrator maps each view.
    warn('missing_domain', view)
    if (records(document.imports).length) warn(own('imports_views'), view)

    const index = indexOf(view, document)
    const calculations = new Calculations(index)
    const sent = new Map<string, RuntimeDefinition>()
    const members = membersOf(view, document, false)
    /** The ref a member would have, or null when its names cannot make one. */
    const refOf = (member: Member) =>
      member.table === null
        ? `${manifest.refPrefix}:${view}.${member.name}`
        : `${manifest.refPrefix}:${view}.${member.table}/${member.name}`
    const isDefinition = (member: Member) =>
      !member.imported &&
      member.kind !== 'fact' &&
      !isPrivate(member.record) &&
      !isFilter(member.record) &&
      !isKeyColumn(member, index)

    // Metrics first, so a dimension that shares a metric's name gives way to it.
    const order = (member: Member) => (member.kind === 'metric' ? 0 : 1)
    for (const member of [...members].sort((a, b) => order(a) - order(b))) {
      if (!isDefinition(member)) continue
      const label =
        member.table === null ? `${view}.${member.name}` : `${view}.${member.table}/${member.name}`
      if (!refPart.test(member.name) || (member.table !== null && !refPart.test(member.table))) {
        warn(own('unusable_name'), label.slice(0, 500))
        continue
      }
      const ref = refOf(member)
      if (sent.has(ref)) {
        warn(own('same_name'), label)
        continue
      }
      const calculation = calculations.of(member)
      if (calculation === null) {
        warn(own('unresolved_metric'), label)
        complete = false
        continue
      }
      const { record } = member
      const description = descriptionCopy(text(record.description))
      if (description.cut) warn(own('description_cut'), label)
      const kind = member.kind === 'metric' ? 'metric' : 'dimension'
      const type = baseType(record.data_type)
      if (type !== null && !knownTypes.has(type)) warn(own('unknown_type'), label)
      const valueType =
        kind === 'dimension' &&
        (member.kind === 'time_dimension' ||
          (type !== null && (timeTypes.has(type) || type.startsWith('TIMESTAMP'))))
          ? 'time'
          : type !== null && knownTypes.has(type)
            ? type.toLowerCase()
            : null
      const definition: RuntimeDefinition = {
        ref,
        kind,
        name: ref.slice(manifest.refPrefix!.length + 1),
        title: null,
        descriptionCopy: description.copy,
        valueType,
        visibleGroups: null,
        areaHint: null,
        domainSource: 'none',
        // Both routes give the same definition: a view has no file in Snowflake to link to.
        modelFile: null,
        synonyms: synonymsOf(record.synonyms),
        baseName: member.name,
        changeMark: await meaningMark({
          kind,
          calculation: calculation.meaning,
          description: text(record.description),
        }),
      }
      if (kind === 'metric')
        definition.calc = {
          refs: calculation.inputs
            .filter((input) => isDefinition(input) && refPart.test(input.name))
            .map(refOf)
            .filter((inputRef, at, all) => inputRef !== ref && all.indexOf(inputRef) === at)
            .slice(0, CALC_MAX),
          columns: calculation.columns.slice(0, CALC_MAX),
        }
      sent.set(ref, definition)
    }
    // A metric names only the inputs this read sends.
    for (const definition of sent.values())
      if (definition.calc)
        definition.calc.refs = definition.calc.refs.filter((input) => sent.has(input))
    definitions.push(...sent.values())
  }
  definitions.sort(byRef)
  warnings.sort(byWarning)
  return { definitions, warnings, complete, views: [...seenViews].sort() }
}
