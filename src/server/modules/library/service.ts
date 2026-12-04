import type {
  IndexedItem,
  LibraryIndex,
  LibraryItem,
  SearchResults,
} from '../../../contract/index.ts'
import { SEARCH_GROUP_MAX } from '../../../contract/index.ts'
import type { ContextItem } from '../../../domain/item.ts'
import type { Clock } from '../../clock.ts'
import type { Queryable } from '../../db/database.ts'
import { liveSeq, standingSplits } from '../../db/family-splits.ts'
import { livePairs } from '../conflicts/index.ts'
import { forReader } from './audience.ts'

/**
 * A library index row as the service reads it: with its scope by key too, which Ask's records
 * read. `GET /library` leaves the scope out (libraryItemSchema): the list reads its names.
 */
export type ScopedItem = LibraryItem & Pick<IndexedItem, 'scope'>
export type ScopedIndex = Omit<LibraryIndex, 'items'> & { items: ScopedItem[] }

/**
 * The library read model: accepted and retired items as the front end shows them, from
 * `v_item_api` (one row per item, its current version). Read only.
 *
 * Audience rule (FR-128, NFR-029, `cl_audience_allows`): an item the rule hides from the reader
 * behaves as if it did not exist, and so does a mention of it in an item they may read. Groups
 * are parked in the first version, so a person reads only items for everyone.
 */
export interface LibraryService {
  getItem(id: string): Promise<ContextItem | null>
  getIndex(): Promise<ScopedIndex>
  /**
   * Which items the person may read, with each one's kind and status: the index's items alone,
   * read in one light statement for what needs no more (Ask's view of the edition).
   */
  getReadable(): Promise<{ id: string; kind: string; status: string }[]>
  /** One item's index row; null for one the person cannot read or that is not in the library. */
  getIndexRow(id: string): Promise<LibraryItem | null>
  /**
   * Search everywhere (the command palette): items the person may read, definitions, domains and
   * people whose names have the words, at most SEARCH_GROUP_MAX of each, best match first.
   */
  search(q: string): Promise<SearchResults>
}

/**
 * The library index's items, for everyone, in id order: one expression, so the catalogue reads
 * them in the same statement as its terms. v_item_index builds only the index's fields, not each
 * item's whole document.
 */
export const libraryIndexItems = `(select coalesce(jsonb_agg(entry order by id collate "C"), '[]')
  from v_item_index where cl_audience_allows(audience_groups))`

/** Escapes LIKE wildcards, so the words are matched literally. */
const likePattern = (words: string) => `%${words.replace(/[\\%_]/g, '\\$&')}%`

export function createLibraryService(database: Queryable, clock: Clock): LibraryService {
  /**
   * The library index's rows, or one item's (`id`): each row is the item's index entry with what
   * the list's columns read from it.
   */
  async function indexRows(id: string | null): Promise<ScopedItem[]> {
    const today = clock.today()
    // Each row is the item's index entry with what the list's columns read from it: the last
    // acceptance of its version (a recheck is one; the rule of cl_version_review), its trust
    // today by the rule of itemTrust in src/domain/status.ts, and its scope by name. Each is read
    // in one pass, joined by version. The scope's keys come from the entry, which holds them,
    // rather than from the scope's tables again, whose row security checks each row's version.
    const [row] = await database.query<{ items: ScopedItem[] }>(
      `with listed as materialized (
         select i.id, i.entry, i.version_id
           from v_item_index i
          where cl_audience_allows(i.audience_groups) and ($2::text is null or i.id = $2)),
       checked as (
         select distinct on (d.item_version_id) d.item_version_id as version_id,
                (d.decided_at at time zone 'UTC')::date as day, d.decided_by
           from decisions d join listed on listed.version_id = d.item_version_id
          where d.outcome = 'accept'
          order by d.item_version_id, d.decided_at desc, d.id desc),
       names as materialized (
         select t.key, t.name from serving_vocabulary((select seq from live_edition)) t),
       -- A family split back into its metrics reads as them, which it still applies to (FR-142).
       keys as (
         select 1 as part, l.version_id, k.key,
                case when k.key like 'metric:%' then substr(k.key, 8) else k.key end as id
           from listed l, jsonb_array_elements_text(l.entry->'scope'->'metrics') m(id)
           cross join lateral (
             select unnest(coalesce(
                      (select x.variants from ${standingSplits(liveSeq)} x
                        where x.family_key = m.id),
                      array[case when m.id like 'group:%' then m.id else 'metric:' || m.id end])) as key) k
         union all
         select 2, l.version_id, 'dim:' || d.id, d.id
           from listed l, jsonb_array_elements_text(l.entry->'scope'->'dimensions') d(id)
         union all
         select 3, l.version_id, 'val:' || (v->>'dimension') || '/' || (v->>'value'), v->>'value'
           from listed l, jsonb_array_elements(l.entry->'scope'->'dimensionValues') v),
       chips as (
         select k.version_id,
                jsonb_agg(coalesce(n.name, k.id) order by k.part, k.key collate "C") as names
           from keys k left join names n on n.key = k.key
          group by k.version_id),
       -- Each value with its dimension, as the vocabulary names both (the ids when it has no name).
       vals as (
         select l.version_id,
                jsonb_agg(jsonb_build_object(
                  'dimension', coalesce(dn.name, v->>'dimension'),
                  'name', coalesce(vn.name, v->>'value'))
                  order by ((v->>'dimension') || '/' || (v->>'value')) collate "C") as pairs
           from listed l, jsonb_array_elements(l.entry->'scope'->'dimensionValues') v
           left join names dn on dn.key = 'dim:' || (v->>'dimension')
           left join names vn on vn.key = 'val:' || (v->>'dimension') || '/' || (v->>'value')
          group by l.version_id),
       pairs as materialized (select p.holder, p.other from ${livePairs} p),
       partners as (
         select x.id, jsonb_agg(x.other order by x.other collate "C") as ids
           from (select holder as id, other from pairs union all select other, holder from pairs) x
           join listed l on l.id = x.id
          where exists (select 1 from v_item_list r
                         where r.id = x.other and cl_audience_allows(r.audience_groups))
          group by x.id),
       -- What a driver says (FR-150), its two metrics by name as its chips are; read for drivers only.
       moves as (
         select l.version_id, jsonb_build_object('moves', jsonb_build_object(
                  'from', coalesce(nf.name, substr(v.moves_from, strpos(v.moves_from, ':') + 1)),
                  'to', coalesce(nt.name, substr(v.moves_to, strpos(v.moves_to, ':') + 1)),
                  'way', v.moves_way,
                  'how', case when v.moves_part then 'part'
                              when v.claim = 'effect_stated' then 'shown'
                              else 'believed' end)) as said
           from listed l
           join item_versions v on v.id = l.version_id and v.moves_from is not null
           left join names nf on nf.key = v.moves_from
           left join names nt on nt.key = v.moves_to
          where l.entry->>'kind' = 'driver')
       select coalesce(jsonb_agg(l.entry || coalesce(mv.said, '{}') || jsonb_build_object(
                'lastChecked', case when c.version_id is null then null else jsonb_build_object(
                  'on', to_char(c.day, 'YYYY-MM-DD'), 'personId', c.decided_by::text) end,
                'trust', case when l.entry->>'status' = 'retired' then 'ended'
                              when l.entry->>'checkFlag' is not null
                                or (l.entry->>'reviewDate')::date < $1::date then 'needs_check'
                              when (l.entry->'validity'->>'end')::date <= $1::date then 'ended'
                              else 'current' end,
                'check', case when l.entry->>'status' = 'retired' then null
                              when l.entry->>'checkFlag' = 'source_missing' then 'source_gone'
                              when l.entry->>'checkFlag' = 'needs_check' then 'source_changed'
                              when (l.entry->>'reviewDate')::date < $1::date then 'date'
                              else null end,
                'chips', coalesce(ch.names, '[]'),
                'values', coalesce(vs.pairs, '[]'),
                'owners', coalesce(o.ids, '[]'),
                'conflicts', coalesce(pt.ids, '[]'),
                'opened', exists (select 1 from item_reads r
                                   where r.person_id = cl_person() and r.item_id = l.id))
                order by l.id collate "C"), '[]') as items
         from listed l
         left join checked c on c.version_id = l.version_id
         left join chips ch on ch.version_id = l.version_id
         left join vals vs on vs.version_id = l.version_id
         left join partners pt on pt.id = l.id
         left join moves mv on mv.version_id = l.version_id
         left join (select item_id, jsonb_agg(person_id::text order by person_id) as ids
                      from item_owners group by item_id) o on o.item_id = l.id`,
      [today, id],
    )
    return row?.items ?? []
  }

  return {
    async getItem(id) {
      const [row] = await database.query<{ doc: ContextItem }>(
        'select doc from v_item_api where id = $1 and cl_audience_allows(audience_groups)',
        [id],
      )
      return row ? ((await forReader(database, [row.doc]))[0] ?? null) : null
    },

    async getIndex() {
      return {
        items: await indexRows(null),
        loadedAt: clock.now().toISOString(),
        today: clock.today(),
      }
    },
    async getReadable() {
      return database.query<{ id: string; kind: string; status: string }>(
        `select id, kind::text as kind, status::text as status
           from v_item_list where cl_audience_allows(audience_groups) order by id collate "C"`,
      )
    },
    async getIndexRow(id) {
      return (await indexRows(id))[0] ?? null
    },

    async search(q) {
      const words = q.trim()
      if (!words) return { items: [], definitions: [], domains: [], people: [] }
      // An item matches on its words (the title, summary and body search vector) or on part of a
      // word in its title or summary, as people type; the rest match on part of a name. A name
      // that starts with the words comes first in each group. A definition's name matches with
      // its brackets and dashes read as spaces too: "revenue usd" finds "Revenue (USD)".
      const plain = words.replace(/[\s\p{P}\p{S}]+/gu, ' ').trim()
      const [row] = await database.query<SearchResults>(
        `with q as (select $1::text as anywhere, $2::text as start,
                           websearch_to_tsquery('simple', $3) as words, $5::text as plain),
         items as (
           select a.id, a.kind::text as kind, a.area_id as "areaId", a.status::text as status,
                  a.title, a.summary, a.title ilike q.start as starts, ts_rank(v.search, q.words) as rank
             from v_item_list a join item_versions v on v.id = a.version_id cross join q
            where cl_audience_allows(a.audience_groups)
              and (v.search @@ q.words or a.title ilike q.anywhere or a.summary ilike q.anywhere)
            order by starts desc, rank desc, a.title collate "en-x-icu", a.id collate "C"
            limit $4),
         vocabulary as materialized (select * from serving_vocabulary((select seq from live_edition))),
         -- A family of metrics (FR-142) is found by its name and by its variants' names, and is
         -- the one entry for them: a variant is never a result of its own. Found by a variant's
         -- name alone, it says which.
         families as (
           select f.key, f.name, f.aliases,
                  (select count(*) from vocabulary v where v.parent_key = f.key)::int as variants
             from vocabulary f
            where f.kind = 'metric_group' and cardinality(f.definition_refs) > 0),
         named as (
           select t.*, n.said
             from vocabulary t
             cross join lateral unnest(array[t.name] || t.aliases) n(said)
            where t.kind in ('metric', 'dimension') or t.key in (select key from families)),
         found as (
           select coalesce(f.key, t.key) as key,
                  case when t.kind = 'dimension' then 'dimension' else 'metric' end as kind,
                  coalesce(f.name, t.name) as name, coalesce(f.aliases, t.aliases, '{}') as aliases,
                  t.name ilike q.start
                    or (q.plain <> ''
                        and btrim(regexp_replace(t.name, '[[:space:][:punct:]]+', ' ', 'g')) ilike q.plain || '%') as starts,
                  case when f.key is not null then t.name end as variant
             from named t left join families f on f.key = t.parent_key cross join q
            where t.said ilike q.anywhere
               or (q.plain <> '' and regexp_replace(t.said, '[[:space:][:punct:]]+', ' ', 'g') ilike '%' || q.plain || '%')),
         definitions as (
           select d.*, (select json_build_object('variants', f.variants, 'matched', d.matched)
                          from families f where f.key = d.key) as family
             from (select f.key, f.kind, f.name, f.aliases, bool_or(f.starts) as starts,
                          case when bool_and(f.variant is not null) then min(f.variant) end as matched
                     from found f group by f.key, f.kind, f.name, f.aliases) d
            order by d.starts desc, d.name collate "en-x-icu", d.key collate "C"
            limit $4),
         domains as (
           select a.id, a.name, a.name ilike q.start as starts
             from areas a cross join q
            where a.archived_at is null and a.name ilike q.anywhere
            order by starts desc, a.name collate "en-x-icu", a.id collate "C"
            limit $4),
         people as (
           select p.id::text as id, p.display_name as name, p.display_name ilike q.start as starts
             from people p cross join q
            where p.deactivated_at is null and p.erased_at is null and p.display_name ilike q.anywhere
            order by starts desc, p.display_name collate "en-x-icu", p.id
            limit $4)
         select
           (select coalesce(json_agg(json_build_object('id', i.id, 'kind', i.kind, 'areaId', i."areaId",
                     'status', i.status, 'title', i.title, 'summary', i.summary)
                     order by i.starts desc, i.rank desc, i.title collate "en-x-icu", i.id collate "C"), '[]')
              from items i) as items,
           (select coalesce(json_agg(json_build_object('key', d.key, 'kind', d.kind, 'name', d.name,
                     'aliases', d.aliases, 'family', d.family) order by d.starts desc, d.name collate "en-x-icu", d.key collate "C"), '[]')
              from definitions d) as definitions,
           (select coalesce(json_agg(json_build_object('id', d.id, 'name', d.name)
                     order by d.starts desc, d.name collate "en-x-icu", d.id collate "C"), '[]')
              from domains d) as domains,
           (select coalesce(json_agg(json_build_object('id', p.id, 'name', p.name)
                     order by p.starts desc, p.name collate "en-x-icu", p.id), '[]')
              from people p) as people`,
        [
          likePattern(words),
          `${likePattern(words).slice(1)}`,
          words,
          SEARCH_GROUP_MAX,
          // No punctuation: nothing in it reads as a pattern.
          plain,
        ],
      )
      return row ?? { items: [], definitions: [], domains: [], people: [] }
    },
  }
}
