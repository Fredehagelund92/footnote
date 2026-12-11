import type { RuntimeDefinition, RuntimeMessage } from '../../domain/connector-runtime.ts'
import {
  CALC_MAX,
  columnsOf,
  descriptionCopy,
  meaningMark,
  synonymsOf,
} from '../../domain/definition-helpers.ts'
import { manifest } from './manifest.ts'
import { unverified } from './unverified.ts'

/*
  The metric views Unity Catalog lists, made into definitions: pure, with no request and no clock,
  so a test compares it with the fixture's expected definitions. Each metric view is a group,
  `<schema>.<view>`, and each of its measures a metric and each of its fields a dimension, under
  `databricks:<schema>.<view>.<member>`. The catalog is a setting, not part of a ref, so a source
  moved from one catalog to another (a test catalog to the production one) keeps its refs.

  A metric view says what it means in two places: its YAML (`view_definition`), which holds the
  calculations, joins and filter, and its columns, which hold each member's type and the words
  Unity Catalog moved out of the YAML (comment, display name, synonyms, format). Both are read and
  merged before anything is hashed, so a member whose words move from one place to the other keeps
  its mark. Everything is read tolerantly: a key this does not know is never read, hashed or
  refused, and `unverified.ts` names every key it does read.

  The mark of a member is its calculation with the calculations it is built from (the measures its
  `MEASURE()` calls read, the fields its window orders by), the joins its expression goes through,
  the view's source and, for a measure, the view's filter, then its type, title, description and
  format: never its other names, and never the catalog its source names.
*/

type Warning = Extract<RuntimeMessage, { type: 'warning' }>
type Kind = 'metric' | 'dimension'
type Json = Record<string, unknown>

/** One metric view as the runtime hands it over: Unity Catalog's table, with its YAML parsed. */
export interface MetricView {
  schema: string
  name: string
  /** The YAML as JSON, or null when it is not YAML that holds one mapping. */
  spec: unknown
  columns: unknown
  properties: unknown
}

/** The versions of the metric view YAML this reads all of (Databricks' feature availability). */
const knownVersions = new Set(['0.1', '1.1'])
/** The aggregates a measure's value type names, when they are all its calculation is. */
const aggregates = new Set(['sum', 'count', 'avg', 'min', 'max', 'median'])
/** Column types that hold a date or a time. */
const timeTypes = new Set(['date', 'timestamp', 'timestamp_ntz'])
/** The longest ref and name Footnote keeps. */
const NAME_MAX = 500

const isRecord = (value: unknown): value is Json =>
  typeof value === 'object' && value !== null && !Array.isArray(value)
const recordOf = (value: unknown): Json => (isRecord(value) ? value : {})
const listOf = (value: unknown): unknown[] => (Array.isArray(value) ? value : [])
/** A text that says something, trimmed; null for anything else. */
const textOf = (value: unknown): string | null =>
  typeof value === 'string' && value.trim() ? value.trim() : null
/** A value Unity Catalog may give as JSON in a string, or as it is. */
function jsonOf(value: unknown): unknown {
  if (typeof value !== 'string') return value
  try {
    return JSON.parse(value) as unknown
  } catch {
    return null
  }
}
const firstText = (...values: unknown[]) => values.map(textOf).find((text) => text !== null) ?? null
const lower = (value: string) => value.toLowerCase()
const byCodePoint = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0)

/**
 * A name as one part of a ref: lower case, since Databricks compares names without regard to
 * case, with each character a ref cannot hold written as `-` and its UTF-8 bytes in hex.
 * `Total Revenue` is `total-20revenue`. It is fixed and can be read back.
 */
export function refPart(name: string): string {
  let part = ''
  for (const character of lower(name))
    if (/^[a-z0-9_]$/.test(character)) part += character
    else
      for (const byte of new TextEncoder().encode(character))
        part += `-${byte.toString(16).padStart(2, '0')}`
  return part
}

/** SQL with its quoted texts and comments blanked, so nothing in them is read as a name. */
const withoutLiterals = (sql: string) =>
  sql.replace(/'(?:[^'\\]|\\.|'')*'|--[^\n]*|\/\*[\s\S]*?\*\//g, ' ')

/** A backticked name as it is meant: `` `Total Revenue` `` is `Total Revenue`. */
const unquoted = (name: string) =>
  name.startsWith('`') ? name.slice(1, -1).replace(/``/g, '`') : name

/** The measures a calculation reads with `MEASURE(name)`, by name, each once. */
export function measureNamesOf(expr: string): string[] {
  const names: string[] = []
  for (const match of withoutLiterals(expr).matchAll(
    /\bmeasure\s*\(\s*(`(?:[^`]|``)*`|[A-Za-z_]\w*)\s*\)/gi,
  )) {
    const name = unquoted(match[1]!)
    if (!names.some((known) => lower(known) === lower(name))) names.push(name)
  }
  return names
}

/** The names a calculation qualifies another with (`customer` of `customer.region`), lower case. */
function qualifiersOf(expr: string): Set<string> {
  const names = new Set<string>()
  for (const match of withoutLiterals(expr).matchAll(/(`(?:[^`]|``)*`|[A-Za-z_]\w*)\s*\./g))
    names.add(lower(unquoted(match[1]!)))
  return names
}

/**
 * The aggregate a measure is, when its calculation is one call of it, a filter after it allowed:
 * `sum` of `SUM(amount)` and of `SUM(amount) FILTER (WHERE region = 'EU')`. Null otherwise.
 */
export function aggregateOf(expr: string): string | null {
  const sql = withoutLiterals(expr).trim()
  const call = /^([A-Za-z_]\w*)\s*\(/.exec(sql)
  if (!call || !aggregates.has(lower(call[1]!))) return null
  let depth = 0
  let end = -1
  for (let i = call[0].length - 1; i < sql.length; i++) {
    if (sql[i] === '(') depth++
    else if (sql[i] === ')' && --depth === 0) {
      end = i
      break
    }
  }
  if (end < 0) return null
  const rest = sql.slice(end + 1).trim()
  return rest === '' || /^filter\s*\([\s\S]*\)$/i.test(rest) ? lower(call[1]!) : null
}

/** A calculation as its meaning: its words with their spacing made one. */
const exprMeaning = (expr: string | null) => expr?.replace(/\s+/g, ' ').trim() ?? null

/** A name of another table, without the catalog this source reads: the environment it names. */
function withoutCatalog(sql: string | null, catalog: string): string | null {
  if (sql === null) return null
  const escaped = catalog.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  return sql.replace(new RegExp(`(^|[^\\w.\`])\`?${escaped}\`?\\.(?=[\\w\`])`, 'gi'), '$1')
}

/**
 * A format as the YAML writes it, `{ type: currency, currency_code: USD }`, from any of the three
 * shapes Unity Catalog gives (`unverified.formatTypePrefix`); null for none.
 */
function formatOf(...candidates: unknown[]): Json | null {
  for (const candidate of candidates.map(jsonOf)) {
    if (!isRecord(candidate)) continue
    if (typeof candidate.type === 'string') return { ...candidate, type: lower(candidate.type) }
    const keys = Object.keys(candidate)
    if (keys.length === 1 && isRecord(candidate[keys[0]!])) {
      const type = lower(keys[0]!)
      const named = type.startsWith(unverified.formatTypePrefix)
        ? type.slice(unverified.formatTypePrefix.length)
        : type
      return { ...recordOf(candidate[keys[0]!]), type: named || type }
    }
  }
  return null
}

/** A window measure's windows, each as its keys say it. */
function windowsOf(value: unknown): Json[] | null {
  const windows = listOf(jsonOf(value)).filter(isRecord)
  if (!windows.length) return null
  return windows.map((window) => ({
    order: textOf(window.order) && lower(textOf(window.order)!),
    range: textOf(window.range)?.replace(/\s+/g, ' ').toLowerCase() ?? null,
    semiadditive: textOf(window.semiadditive) && lower(textOf(window.semiadditive)!),
    offset: textOf(window.offset) ?? (typeof window.offset === 'number' ? window.offset : null),
  }))
}

/** A measure's level of detail (`partition`), as its keys say it. */
function partitionOf(value: unknown): Json | null {
  if (!isRecord(value)) return null
  const names = (list: unknown) =>
    listOf(list)
      .flatMap((name) => textOf(name) ?? [])
      .map(lower)
  return {
    include: names(value.include),
    exclude: names(value.exclude),
    outer_aggregate: textOf(value.outer_aggregate) && lower(textOf(value.outer_aggregate)!),
  }
}

/** A join as its meaning: where it reads from and how, by its path among the joins. */
interface Join {
  path: string
  meaning: Json
}

/** Every join of a metric view, nested ones too, by name, lower case. */
function joinsOf(value: unknown, catalog: string, parent = ''): Map<string, Join> {
  const joins = new Map<string, Join>()
  for (const raw of listOf(value)) {
    if (!isRecord(raw)) continue
    const name = textOf(raw.name)
    if (name === null) continue
    const path = parent ? `${parent}.${lower(name)}` : lower(name)
    joins.set(lower(name), {
      path,
      meaning: {
        path,
        source: exprMeaning(withoutCatalog(textOf(raw.source), catalog)),
        on: exprMeaning(textOf(raw.on)),
        using: listOf(raw.using).flatMap((column) => textOf(column) ?? []),
        cardinality: textOf(raw.cardinality) && lower(textOf(raw.cardinality)!),
        rely: raw.rely ?? null,
      },
    })
    for (const [nested, join] of joinsOf(raw.joins, catalog, path)) joins.set(nested, join)
  }
  return joins
}

/** The joins a calculation goes through, with the joins they are nested in, in path order. */
function joinsUsed(expr: string | null, joins: Map<string, Join>): Json[] {
  if (expr === null) return []
  const used = new Map<string, Json>()
  const byPath = new Map([...joins.values()].map((join) => [join.path, join]))
  for (const name of qualifiersOf(expr)) {
    const join = joins.get(name)
    if (!join) continue
    const parts = join.path.split('.')
    for (let i = 1; i <= parts.length; i++) {
      const path = parts.slice(0, i).join('.')
      const found = byPath.get(path)
      if (found) used.set(path, found.meaning)
    }
  }
  return [...used.entries()].sort(([a], [b]) => byCodePoint(a, b)).map(([, meaning]) => meaning)
}

/** A column as this reads it: its name, its type, and the metadata Unity Catalog keeps on it. */
interface Column {
  name: string
  type: string | null
  comment: string | null
  /** `type_json.metadata`: what Spark keeps of the metric view on the column. */
  spark: Json
  /** `semantic_metadata`, inside it: the agent metadata. */
  semantic: Json
  /** The column's own `metadata`. */
  own: Json
}

function columnOf(raw: unknown): Column | null {
  if (!isRecord(raw)) return null
  const name = textOf(raw.name)
  if (name === null) return null
  const typeJson = recordOf(jsonOf(raw.type_json))
  const spark = recordOf(typeJson.metadata)
  const type = firstText(raw.type_name, typeof typeJson.type === 'string' ? typeJson.type : null)
  return {
    name,
    // The type without its size: `decimal` of `decimal(28,2)`, which a runtime may infer anew.
    type: type === null ? null : lower(type).replace(/\(.*$/, '').trim() || null,
    comment: textOf(raw.comment),
    spark,
    semantic: recordOf(jsonOf(spark[unverified.columnKeys.semantic])),
    own: recordOf(raw.metadata),
  }
}

/** One measure or field, merged from the YAML and its column. */
interface Member {
  kind: Kind
  name: string
  column: Column
  yaml: Json
  expr: string | null
}

/** What a read of the metric views gives: the definitions, the warnings, and whether it is whole. */
export interface Mapped {
  definitions: RuntimeDefinition[]
  warnings: Warning[]
  complete: boolean
}

/**
 * Every definition the metric views give, with the warnings to send before them and whether the
 * read is whole. A metric view whose YAML or columns this cannot read is left out, and the read is
 * then in part. Refs and warnings are sorted, so the order of the answer never matters.
 */
export async function mapDefinitions(
  views: readonly MetricView[],
  catalog: string,
): Promise<Mapped> {
  const definitions: RuntimeDefinition[] = []
  const warnings: Warning[] = []
  let complete = true
  const warn = (code: string, target: string) =>
    warnings.push({ type: 'warning', code, target: [...target].slice(0, 500).join('') })
  const own = (code: string) => `${manifest.id}.${code}`

  for (const view of views) {
    const group = `${view.schema}.${view.name}`
    const spec = isRecord(view.spec) ? view.spec : null
    const yamlMembers = (key: string) => listOf(spec?.[key]).filter(isRecord)
    const yamlFields = [...yamlMembers('fields'), ...yamlMembers('dimensions')]
    const yamlMeasures = yamlMembers('measures')
    const columns = listOf(view.columns).map(columnOf)
    if (
      spec === null ||
      (!yamlFields.length && !yamlMeasures.length) ||
      !columns.length ||
      columns.some((column) => column === null) ||
      // Unity Catalog's names hold no dot: one that does is not a name this can group by.
      view.schema.includes('.') ||
      view.name.includes('.')
    ) {
      warn(own('unreadable_view'), group)
      complete = false
      continue
    }
    const version =
      typeof spec.version === 'number' ? spec.version.toFixed(1) : textOf(spec.version)
    if (version === null || !knownVersions.has(version)) warn(own('unknown_version'), group)

    const properties = recordOf(view.properties)
    const source = exprMeaning(
      withoutCatalog(
        firstText(
          spec.source,
          properties[unverified.propertyKeys.sourceName],
          properties[unverified.propertyKeys.sourceSql],
        ),
        catalog,
      ),
    )
    const filter = exprMeaning(firstText(spec.filter, properties[unverified.propertyKeys.filter]))
    const parameters = listOf(spec.parameters)
      .filter(isRecord)
      .map((parameter) => ({
        name: textOf(parameter.name) && lower(textOf(parameter.name)!),
        data_type: textOf(parameter.data_type) && lower(textOf(parameter.data_type)!),
        default: parameter.default ?? null,
      }))
      .sort((a, b) => byCodePoint(a.name ?? '', b.name ?? ''))
    const joins = joinsOf(spec.joins, catalog)
    const yamlByName = new Map<string, { kind: Kind; yaml: Json }>()
    for (const [kind, list] of [
      ['dimension', yamlFields],
      ['metric', yamlMeasures],
    ] as const)
      for (const yaml of list) {
        const name = textOf(yaml.name)
        if (name !== null && !yamlByName.has(lower(name)))
          yamlByName.set(lower(name), { kind, yaml })
      }

    // The members, from the columns: what the metric view holds once Databricks expanded it.
    const members = new Map<string, Member>()
    for (const column of columns as Column[]) {
      const said = textOf(column.spark[unverified.columnKeys.type])
      const fromYaml = yamlByName.get(lower(column.name))
      const kind: Kind | null =
        said && lower(said) === unverified.memberTypes.measure
          ? 'metric'
          : said && lower(said) === unverified.memberTypes.dimension
            ? 'dimension'
            : (fromYaml?.kind ?? null)
      if (kind === null) continue
      const target = `${group}.${column.name}`
      if (members.has(lower(column.name))) {
        warn(own('same_name'), target)
        continue
      }
      const yaml = fromYaml?.kind === kind ? fromYaml.yaml : {}
      members.set(lower(column.name), {
        kind,
        name: column.name,
        column,
        yaml,
        expr: firstText(yaml.expr, column.spark[unverified.columnKeys.expr]),
      })
    }
    if (!members.size) {
      warn(own('unreadable_view'), group)
      complete = false
      continue
    }

    // What each calculation means, with what it is built from: hashed once, and built on by digest.
    const calculations = new Map<string, Promise<string>>()
    const calculationOf = (member: Member, path: readonly string[]): Promise<string> => {
      const key = lower(member.name)
      if (path.includes(key)) return meaningMark({ cycle: key })
      const known = calculations.get(key)
      if (known) return known
      const digest = (async () => {
        const inputs = async (names: string[], kind: Kind) =>
          Promise.all(
            [...new Set(names.map(lower))].sort(byCodePoint).map(async (name) => {
              const input = members.get(name)
              return [
                name,
                input?.kind === kind ? await calculationOf(input, [...path, key]) : null,
              ]
            }),
          )
        if (member.kind === 'dimension')
          return meaningMark({
            expr: exprMeaning(member.expr),
            source,
            joins: joinsUsed(member.expr, joins),
          })
        const windows = windowsOf(
          member.yaml.window ?? member.column.spark[unverified.columnKeys.window],
        )
        const partition = partitionOf(member.yaml.partition)
        const fields = [
          ...(windows ?? []).flatMap((window) =>
            typeof window.order === 'string' ? [window.order] : [],
          ),
          ...((partition?.include as string[] | undefined) ?? []),
          ...((partition?.exclude as string[] | undefined) ?? []),
        ]
        return meaningMark({
          expr: exprMeaning(member.expr),
          windows,
          partition,
          source,
          filter,
          parameters,
          joins: joinsUsed(member.expr, joins),
          measures: await inputs(member.expr ? measureNamesOf(member.expr) : [], 'metric'),
          fields: await inputs(fields, 'dimension'),
        })
      })()
      calculations.set(key, digest)
      return digest
    }

    let named = 0
    for (const member of members.values()) {
      const name = `${group}.${member.name}`
      const ref = `${manifest.refPrefix}:${refPart(view.schema)}.${refPart(view.name)}.${refPart(member.name)}`
      if (member.name.includes('.') || ref.length > NAME_MAX || [...name].length > NAME_MAX) {
        warn(own('unkept_name'), name)
        continue
      }
      named++
      const { column, yaml } = member
      const title = firstText(
        column.semantic.display_name,
        column.own.display_name,
        yaml.display_name,
      )
      const description = firstText(
        column.comment,
        column.spark[unverified.columnKeys.comment],
        yaml.comment,
      )
      const copy = descriptionCopy(description)
      if (copy.cut) warn(own('description_cut'), name)
      const synonyms = synonymsOf(
        [column.semantic.synonyms, column.own.synonyms, yaml.synonyms].find(Array.isArray),
      )
      const format = formatOf(column.semantic.format, column.own.format, yaml.format)
      const valueType =
        member.kind === 'metric'
          ? member.expr && aggregateOf(member.expr)
          : column.type === null
            ? null
            : timeTypes.has(column.type)
              ? 'time'
              : 'categorical'
      const calc =
        member.kind === 'metric' && member.expr !== null
          ? {
              refs: measureNamesOf(member.expr)
                .filter((input) => members.get(lower(input))?.kind === 'metric')
                .map(
                  (input) =>
                    `${manifest.refPrefix}:${refPart(view.schema)}.${refPart(view.name)}.${refPart(members.get(lower(input))!.name)}`,
                )
                .slice(0, CALC_MAX),
              columns: columnsOf(
                member.expr.replace(/\bmeasure\s*\(\s*(`(?:[^`]|``)*`|\w+)\s*\)/gi, ' 0 '),
              ),
            }
          : null
      definitions.push({
        ref,
        kind: member.kind,
        name,
        title,
        descriptionCopy: copy.copy,
        valueType: valueType || null,
        visibleGroups: null,
        // A metric view names no domain: each one is mapped to a domain in Integrations.
        areaHint: null,
        domainSource: 'none',
        modelFile: null,
        synonyms,
        ...(calc ? { calc } : {}),
        changeMark: await meaningMark({
          kind: member.kind,
          type: column.type,
          title,
          description,
          format,
          calculation: await calculationOf(member, []),
        }),
      })
    }
    if (named) warn('missing_domain', group)
  }
  definitions.sort((a, b) => byCodePoint(a.ref, b.ref))
  warnings.sort((a, b) => byCodePoint(`${a.code} ${a.target}`, `${b.code} ${b.target}`))
  return { definitions, warnings, complete }
}
