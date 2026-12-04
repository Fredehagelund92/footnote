import { type Draft, type FormatFinding, formatDraft, textFindings } from '../../../domain/draft.ts'
import type { ItemVersion } from '../../../domain/item-version.ts'
import { mentionsInFields, parseMentions } from '../../../domain/mentions.ts'
import { relevantRefs } from '../../../domain/vocabulary.ts'
import type { Queryable } from '../../db/database.ts'
import { normalizeName } from '../../../domain/normalize-name.ts'
import {
  dimensionOfValue,
  otherNames,
  valueRefusal,
  type NewValues,
} from '../../../domain/values.ts'

type LiveTerm = {
  key: string
  kind: string
  name: string
  aliases: string[]
  definition_refs: string[]
  area_id: string | null
}
type Definition = {
  ref: string
  kind: 'metric' | 'dimension' | 'group'
  missing: boolean
  area_hint: string | null
  change_mark: string
  name: string
  value_type: string | null
}
/** What level 1 checks a draft against, by key. */
type FormatReference = {
  /** The live edition's terms. */
  known: Map<string, LiveTerm>
  /** Every definition the sources hold. */
  defs: Map<string, Definition>
  /** People read the term's name, or Cube's title for a definition no term names, never a ref. */
  termNames: Map<string, string>
  areaNames: Map<string, string>
  limit: number
}

/**
 * The reference of a transaction, kept for its live edition: an import or a bulk decision checks
 * many drafts against the same terms and definitions, which at 2,000 terms take a quarter of a
 * second to read. Nothing changes a reference once it is built.
 */
const references = new WeakMap<Queryable, { seq: string | null; reference: FormatReference }>()

/**
 * The live terms, every definition, the domains' names and the mention limit, in one statement.
 * The live edition's number comes first: when it is the one a reference of this transaction was
 * built for, the rest is not read (a CASE never runs the subqueries of a branch it does not take).
 */
async function formatReference(tx: Queryable): Promise<FormatReference> {
  const held = references.get(tx)
  const [row] = await tx.query<{
    seq: string | null
    terms: LiveTerm[] | null
    definitions: Definition[] | null
    areas: { id: string; name: string }[] | null
    limit: number | null
  }>(
    `with live as (select (select seq::text from live_edition) as seq),
     fresh as (select seq, held is null or seq is distinct from held as read
                 from live, (select $1::text as held) h)
     select seq,
       case when read then (select coalesce(json_agg(json_build_object('key', t.key, 'kind', t.kind,
                 'name', t.name, 'aliases', t.aliases, 'definition_refs', t.definition_refs,
                 'area_id', t.area_id)), '[]')
          from serving_vocabulary((select seq from live_edition)) t) end as terms,
       case when read then (select coalesce(json_agg(json_build_object('ref', d.ref, 'kind', d.kind,
                 'missing', d.missing_since_snapshot is not null, 'area_hint', d.area_hint,
                 'change_mark', d.change_mark, 'name', coalesce(d.title, d.name),
                 'value_type', d.value_type)), '[]')
          from definitions d) end as definitions,
       case when read then (select coalesce(json_agg(json_build_object('id', a.id, 'name', a.name)), '[]')
          from areas a) end as areas,
       (select least(50,greatest(0,value::int)) from settings_current
         where key='limits.mentions_per_version') as limit
     from fresh`,
    [held ? (held.seq ?? '') : null],
  )
  if (held && held.seq === row!.seq && row!.terms === null) return held.reference
  const terms = row!.terms ?? []
  const reference: FormatReference = {
    known: new Map(terms.map((t) => [t.key, t])),
    defs: new Map((row!.definitions ?? []).map((d) => [d.ref, d])),
    termNames: new Map(
      terms.flatMap((t) => t.definition_refs.map((ref) => [ref, t.name] as const)),
    ),
    areaNames: new Map((row!.areas ?? []).map((a) => [a.id, a.name])),
    limit: row!.limit ?? 50,
  }
  references.set(tx, { seq: row!.seq, reference })
  return reference
}

export async function checkDraft(
  tx: Queryable,
  draft: Draft,
  proposer: string | null,
  channel: ItemVersion['createdVia'],
  itemId: string | null,
  /** The values its writer added in "Applies to" (values without figures). */
  newValues: NewValues = [],
) {
  const result = formatDraft(draft, proposer, channel)
  const add = (
    code: string,
    field: string,
    message: string,
    severity: FormatFinding['severity'] = 'error',
  ) => result.findings.push({ code, field, message, severity })
  const { known, defs, termNames, areaNames, limit } = await formatReference(tx)
  if (mentionsInFields(draft).length > limit)
    add('mention_limit', 'summaryMarkup', `You can add at most ${limit} mentions.`)
  // A term's definitions that matter to this item: of a dimension in several views, those in the
  // views of the item's metrics (CON-209).
  const metricRefs = (draft.scope?.metrics ?? []).flatMap(
    (key) => known.get(key)?.definition_refs ?? [],
  )
  const sourceMissing = (term: LiveTerm) =>
    relevantRefs(term.definition_refs, metricRefs).some(
      (ref) => !defs.has(ref) || defs.get(ref)?.missing,
    )
  // The dimensions that have values in the live edition, by key: `val:market/norway` is market's.
  const valued = new Set(
    [...known.values()].flatMap((t) =>
      t.kind === 'dimension_value' ? [`dim:${t.key.slice(4, t.key.indexOf('/'))}`] : [],
    ),
  )
  for (const key of draft.scope?.dimensions ?? []) {
    const term = known.get(key)
    if (term && term.kind !== 'dimension')
      add('unknown_scope', 'scope', `"Any" works only for a dimension, not for ${term.name}.`)
    // FR-505: a dimension with any value is broad, so the reviewer is told; it never blocks. With
    // no values kept, no question names one of them: only one that names the dimension gets it.
    else if (term)
      add(
        'broad_scope',
        'scope',
        valued.has(key)
          ? `Broad: it applies to all of ${term.name}, so agents get it for any question about ${term.name}.`
          : `Broad: it applies to all of ${term.name}. No values of ${term.name} are kept yet, so agents get it only when a question names ${term.name} itself, not one of its values.`,
        'warning',
      )
  }
  // A value the writer added in "Applies to" goes to the owner with the item, and is published with
  // it (values without figures): said, never refused, when its dimension is live and takes values.
  // Its other names are checked as its name is: against the dimension's values, and against the
  // other values the item adds to it.
  const added = new Map(
    newValues.map((value) => [
      value.key,
      { name: value.name, aliases: otherNames(value.name, value.aliases ?? []) },
    ]),
  )
  const newValue = (dimension: string, key: string) => {
    const value = added.get(key)
    const of = known.get(dimension)
    if (value === undefined || of?.kind !== 'dimension' || dimensionOfValue(key) !== dimension)
      return false
    const { name, aliases } = value
    const held = [...known.values()].flatMap((t) =>
      t.kind === 'dimension_value' && dimensionOfValue(t.key) === dimension
        ? [{ key: t.key, name: t.name, words: [t.name, ...t.aliases], waiting: false }]
        : [],
    )
    const types = of.definition_refs.map((ref) => defs.get(ref)?.value_type ?? null)
    const words = [name, ...aliases].map(normalizeName)
    const twin = [...added].find(
      ([other, v]) =>
        other !== key &&
        dimensionOfValue(other) === dimension &&
        [v.name, ...v.aliases].some((word) => words.includes(normalizeName(word))),
    )?.[1]
    const refusal =
      (textFindings({ name, aliases }).length
        ? 'A value is a name: it may not hold an email address, a phone number or a key.'
        : null) ??
      valueRefusal({ name: of.name, types }, { key, name, aliases }, held) ??
      (twin ? `This item adds ${twin.name} to ${of.name} with the same word.` : null)
    if (refusal) add('new_value', 'scope', refusal)
    else
      add(
        'new_value',
        'scope',
        `New value: ${name} (${of.name}${aliases.length ? `, also ${aliases.join(', ')}` : ''}). Publishing this item publishes it too.`,
        'warning',
      )
    return true
  }
  const handled = new Set(
    (draft.scope?.dimensionValues ?? []).flatMap(({ dimension, value }) =>
      !known.has(value) && newValue(dimension, value) ? [value] : [],
    ),
  )
  for (const key of [
    ...(draft.scope?.metrics ?? []),
    ...(draft.scope?.dimensions ?? []),
    ...(draft.scope?.dimensionValues.flatMap((v) => [v.dimension, v.value]) ?? []),
  ]) {
    const term = known.get(key)
    if (!term && handled.has(key)) continue
    if (!term)
      add('unknown_scope', 'scope', `We don't know the name ${key}. Choose one from the list.`)
    else if (sourceMissing(term))
      add(
        'source_missing',
        'scope',
        `The definition of ${term.name} is missing from its source.`,
        'warning',
      )
  }
  // A driver's two metrics (FR-150): each a live metric, as a scope's metric is.
  for (const key of draft.moves ? [draft.moves.from, draft.moves.to] : []) {
    const term = known.get(key)
    if (!term || !['metric', 'metric_group'].includes(term.kind))
      add('unknown_metric', 'moves', `We don't know the metric ${key}. Choose one from the list.`)
    else if (sourceMissing(term))
      add(
        'source_missing',
        'moves',
        `The definition of ${term.name} is missing from its source.`,
        'warning',
      )
  }
  for (const ref of draft.references ?? []) {
    const definition = defs.get(ref)
    if (!definition) add('unknown_definition', 'references', `We don't know the definition ${ref}.`)
    else if (definition.missing)
      add(
        'source_missing',
        'references',
        `The definition ${ref} is missing from its source.`,
        'warning',
      )
    else {
      if (draft.changeMarks?.[ref] !== definition.change_mark)
        add(
          'source_changed',
          'changeMarks',
          `The definition ${ref} changed. Check that the item still holds.`,
          'warning',
        )
      // Only a metric belongs to a domain: a dimension such as market is in every view.
      if (
        definition.kind === 'metric' &&
        definition.area_hint &&
        definition.area_hint !== draft.areaId
      )
        add(
          'domain_mismatch',
          'areaId',
          `Cube puts ${termNames.get(ref) ?? definition.name} in ${areaNames.get(definition.area_hint) ?? definition.area_hint}`,
          'warning',
        )
    }
  }
  // FR-132 refuses a new mention of a target that is not there: a link the item's published
  // version has already is kept, as Related shows it, retired and never followed. Read only
  // when a mention would be refused, so a draft whose links are all there costs no more.
  let published: Promise<Set<string>> | undefined
  const kept = (target: string) =>
    (published ??= itemId
      ? tx
          .query<{ target: string }>(
            `select coalesce(m.term_key,'item:'||m.item_id,'area:'||m.area_id,'term:'||m.term_id::text) as target
               from item_version_service s join item_version_mentions m on m.version_id=s.version_id
              where s.item_id=$1 and s.editions @> (select seq from live_edition)`,
            [itemId],
          )
          .then((rows) => new Set(rows.map((row) => row.target)))
      : Promise.resolve(new Set<string>())).then((set) => set.has(target))
  /** Refuses a mention of a target that is not there, unless the published version has it. */
  const missing = async (
    field: string,
    target: string,
    message: string,
    code = 'mention_target',
  ) => {
    if (!(await kept(target))) add(code, field, message)
  }
  for (const field of ['summary', 'body'] as const) {
    const markup = field === 'summary' ? draft.summaryMarkup : draft.bodyMarkup
    if (markup === undefined) continue
    const parsed = parseMentions(markup)
    if (parsed.errors.length)
      add('mention_syntax', field, "A mention isn't written right. Remove it, then add it again.")
    for (const mention of parsed.mentions) {
      const target = mention.target
      if (target === `item:${itemId}`) add('self_mention', field, "An item can't mention itself.")
      else if (target.startsWith('item:')) {
        // A driver is mentioned only by another driver: agents get no driver (FR-150).
        const rows = await tx.query(
          "select 1 from item_version_service s join item_versions v on v.id=s.version_id where s.item_id=$1 and s.editions @> (select seq from live_edition) and cl_audience_allows(v.audience_groups) and (v.kind <> 'driver' or $2)",
          [target.slice(5), draft.kind === 'driver'],
        )
        if (!rows.length)
          await missing(field, target, "An item you mention isn't accepted, or you can't see it.")
      } else if (target.startsWith('area:')) {
        if (
          !(
            await tx.query('select 1 from areas where id=$1 and archived_at is null', [
              target.slice(5),
            ])
          ).length
        )
          await missing(field, target, `We couldn't find the domain ${target.slice(5)}.`)
      } else if (target.startsWith('term:')) {
        // A term written in Definitions, while it is there (FR-138).
        if (
          !(
            await tx.query('select 1 from terms where id=$1 and deleted_at is null', [
              target.slice(5),
            ])
          ).length
        )
          await missing(field, target, "A term you mention isn't in Definitions any more.")
      } else {
        const term = known.get(target)
        if (!term) await missing(field, target, `We don't know the name ${target}.`)
        else if (sourceMissing(term))
          await missing(
            field,
            target,
            `The definition of ${term.name} is missing from its source.`,
            'mention_source_missing',
          )
      }
    }
  }
  // A driver stays a driver, and nothing else becomes one (FR-150).
  if (itemId && draft.kind) {
    const [item] = await tx.query<{ kind: string }>('select kind::text from items where id=$1', [
      itemId,
    ])
    if (item && (item.kind === 'driver') !== (draft.kind === 'driver'))
      add('driver_kind', 'kind', 'A driver stays a driver, and nothing else becomes one.')
  }
  // A driver replaces or disagrees with a driver only, and any other item with no driver (FR-150).
  for (const target of [...(draft.replaces ?? []), ...(draft.conflicts ?? [])]) {
    if (
      target === itemId ||
      !(
        await tx.query(
          "select 1 from item_version_service s join item_versions v on v.id=s.version_id where s.item_id=$1 and s.editions @> (select seq from live_edition) and cl_audience_allows(v.audience_groups) and (v.kind = 'driver') = $2",
          [target, draft.kind === 'driver'],
        )
      ).length
    )
      add(
        'item_reference',
        'replaces',
        draft.kind === 'driver'
          ? 'Name another published driver.'
          : 'Name another published context item.',
      )
  }
  if (
    draft.ownerId &&
    !(
      await tx.query(
        `select 1 from area_assignments a join people p on p.id=a.person_id where a.area_id=$1 and a.person_id=$2 and a.role='owner' and a.valid_at @> now() and p.deactivated_at is null and p.erased_at is null`,
        [draft.areaId, draft.ownerId],
      )
    ).length
  )
    add('owner', 'ownerId', 'Choose an active owner of this domain.')
  return result
}
