import type { HeldValues, ValuePage } from '../../../contract/values.ts'
import type { Vocabulary } from '../../../domain/item.ts'
import {
  listValues,
  searchScope,
  type ScopeSearch,
  type ScopeSearchInput,
  type ScopeUsage,
  type ValueListInput,
} from '../../../domain/scope-search.ts'
import { heldBy, type WrittenValue } from '../../../domain/values.ts'
import type { Term as VocabularyTerm } from '../../../domain/vocabulary.ts'
import type { Queryable } from '../../db/database.ts'
import { heldValues } from '../review/index.ts'

/** The vocabulary of the live edition, in the front end's shape, each list by name. */
export interface VocabularyService {
  get(): Promise<Vocabulary>
  /** A page of terms for the scope picker, recent and often used first (FR-107). */
  search(input: ScopeSearchInput): Promise<ScopeSearch>
  /** A page of a dimension's values for its page, by the picker's matching; null for no dimension. */
  valuePage(input: ValueListInput): Promise<ValuePage | null>
  /** A dimension's values, live or waiting, that hold a word or a code of these values. */
  heldValues(dimension: string, values: readonly WrittenValue[]): Promise<HeldValues['values']>
}

type Term = {
  key: string
  kind: 'metric' | 'dimension' | 'dimension_value' | 'metric_group'
  parent_key: string | null
  name: string
  aliases: string[]
  /** The definitions it names: a family names its variants' (FR-142). */
  definition_refs: string[]
  written_as: string[] | null
}

/**
 * The values context names, by key: those a live item applies to that the person may read, and
 * those a suggestion or a draft of theirs applies to (row security shows them only the proposals
 * they may read). A dimension can hold 100,000 values; these are the few the screens name, so the
 * vocabulary sends these and leaves the rest on the service.
 */
export const namedValueKeys = `
  select distinct k.key from (
    select unnest(s.value_keys) as key
      from serving_items((select seq from live_edition)) s where cl_audience_allows(s.audience_groups)
    union all
    select v ->> 'value' from proposals p,
      lateral jsonb_array_elements(coalesce(p.draft -> 'scope' -> 'dimensionValues', '[]'::jsonb)) v
     where p.subject = 'item' and p.draft is not null and p.discarded_at is null
    union all
    select d.value_key from proposals p join item_version_dimension_values d on d.version_id = p.item_version_id
     where p.subject = 'item' and p.state in ('submitted', 'in_review', 'changes_requested')) k
   where k.key is not null`

/** The part of a key after its prefix: `metric:orders` is `orders`, `val:market/x` is `x`. */
const idOf = (key: string) =>
  key
    .slice(key.indexOf(':') + 1)
    .split('/')
    .pop() ?? key
const byName = (a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name, 'en')
const RECENT_DRAFTS = 20

export function createVocabularyService(database: Queryable): VocabularyService {
  /** The live vocabulary, or one dimension of it and its values. */
  const terms = (dimension?: string) =>
    database.query<Term>(
      `select key, kind::text as kind, parent_key, name, aliases, definition_refs, written_as
         from serving_vocabulary((select seq from live_edition))
        ${dimension === undefined ? '' : 'where key = $1 or parent_key = $1'}`,
      dimension === undefined ? [] : [dimension],
    )
  const searchTerms = async (dimension?: string): Promise<VocabularyTerm[]> =>
    (await terms(dimension)).map((term) => ({
      key: term.key,
      kind: term.kind,
      name: term.name,
      aliases: term.aliases,
      parentKey: term.parent_key,
      areaId: null,
      definitionRefs: term.definition_refs,
      ...(term.written_as?.length ? { writtenAs: term.written_as } : {}),
    }))
  /**
   * The person's recent terms come from their own newest drafts (row security shows them only
   * their own), and the uses from the live edition: a dimension counts every item about it.
   */
  const usage = async (): Promise<ScopeUsage> => {
    // One after the other: a transaction's client runs one query at a time.
    const recent = await database.query<{ key: string }>(
      `with mine as (
           select p.draft -> 'scope' as scope, p.updated_at from proposals p
            where p.proposer_id = cl_person()
              and p.draft is not null and p.discarded_at is null
            order by p.updated_at desc limit ${RECENT_DRAFTS}),
         keys as (
           select k.key, m.updated_at from mine m,
             lateral (select jsonb_array_elements_text(coalesce(m.scope -> 'metrics', '[]')) as key
                      union all select jsonb_array_elements_text(coalesce(m.scope -> 'dimensions', '[]'))
                      union all select v ->> 'value' from jsonb_array_elements(coalesce(m.scope -> 'dimensionValues', '[]')) v) k)
         select key from keys group by key order by max(updated_at) desc`,
    )
    const uses = await database.query<{ key: string; uses: number }>(
      `select key, count(distinct item_id)::int as uses from (
           select s.item_id, unnest(s.metrics || s.value_keys || s.dimension_keys
                  || array(select 'dim:' || split_part(substr(v, 5), '/', 1) from unnest(s.value_keys) v)) as key
             from serving_items((select seq from live_edition)) s where cl_audience_allows(s.audience_groups)) k
          group by key`,
    )
    return {
      recent: recent.map((row) => row.key),
      uses: Object.fromEntries(uses.map((row) => [row.key, row.uses])),
    }
  }
  return {
    async get() {
      const rows = await terms()
      const named = new Set(
        (await database.query<{ key: string }>(namedValueKeys)).map((row) => row.key),
      )
      const byKey = new Map(rows.map((term) => [term.key, term]))
      // Each dimension's values in one pass: a dimension can hold 100,000.
      const valuesOf = new Map<string, Term[]>()
      for (const term of rows)
        if (term.kind === 'dimension_value' && term.parent_key) {
          const list = valuesOf.get(term.parent_key)
          if (list) list.push(term)
          else valuesOf.set(term.parent_key, [term])
        }
      const metrics = rows
        .filter((term) => term.kind === 'metric')
        .map((term) => ({
          id: idOf(term.key),
          name: term.name,
          group: (term.parent_key && byKey.get(term.parent_key)?.name) ?? '',
        }))
      const dimensions = rows
        .filter((term) => term.kind === 'dimension')
        .map((dimension) => {
          const values = valuesOf.get(dimension.key) ?? []
          return {
            id: idOf(dimension.key),
            name: dimension.name,
            count: values.length,
            values: values
              .filter((value) => named.has(value.key))
              .map((value) => ({ id: idOf(value.key), name: value.name, aliases: value.aliases }))
              .sort(byName),
          }
        })
      const families = rows
        .filter((term) => term.kind === 'metric_group' && term.definition_refs.length)
        .map((family) => ({
          key: family.key,
          name: family.name,
          variants: rows.filter((term) => term.parent_key === family.key).length,
        }))
      return {
        metrics: metrics.sort(byName),
        families: families.sort(byName),
        dimensions: dimensions.sort(byName),
      }
    },
    async search(input) {
      const vocabulary = await searchTerms()
      const used = await usage()
      return searchScope(vocabulary, used, input)
    },
    async valuePage(input) {
      const vocabulary = await searchTerms(input.dimension)
      const used = await usage()
      const page = listValues(vocabulary, used, input)
      if (!page) return null
      return {
        values: page.values.map(({ term, hit, code }) => ({
          key: term.key,
          name: term.name,
          aliases: term.aliases,
          writtenAs: term.writtenAs ?? [],
          items: hit.uses,
          alias: hit.alias,
          code,
        })),
        count: page.count,
        total: page.total,
        nextCursor: page.nextCursor,
        didYouMean: page.didYouMean && { q: page.didYouMean.query, count: page.didYouMean.count },
      }
    },
    async heldValues(dimension, values) {
      const held = await heldValues(database, dimension)
      return heldBy(dimension, values, held.sort(byName)).map((value) => ({
        key: value.key,
        name: value.name,
        words: value.words,
        codes: value.codes ?? [],
        waiting: value.waiting,
      }))
    },
  }
}
