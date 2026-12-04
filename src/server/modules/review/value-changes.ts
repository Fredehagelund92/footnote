import { ORPCError } from '@orpc/client'
import type {
  ChangeValue,
  ChangeValueResult,
  MergeValues,
  MergeValuesResult,
} from '../../../contract/values.ts'
import { missing } from '../../../contract/refusals.ts'
import { contentDigest } from '../../../domain/canonical.ts'
import type { ItemVersion } from '../../../domain/item-version.ts'
import { normalizeName } from '../../../domain/normalize-name.ts'
import { otherNames, valueLimits, valueRefusal } from '../../../domain/values.ts'
import { termDigestContent } from '../../../domain/vocabulary.ts'
import type { Clock } from '../../clock.ts'
import type { Queryable } from '../../db/database.ts'
import { lockReleases, publishEdition } from '../editions/index.ts'
import { insertVersion, readVersions } from '../proposals/index.ts'
import { draftOf, gatePasses, readGate, runChecks } from './checks.ts'
import { insertDecision, proposalEvents } from './records.ts'
import { recordTermVersions } from './term-versions.ts'
import {
  capacityIn,
  createValuesService,
  heldValues,
  liveDimension,
  readWritten,
  type Dimension,
} from './values.ts'

/*
  Changing and merging a dimension's values (FR-136; the dimension values scout, slice 4), by an
  owner of the value's domain or an admin, as for publishing it.

  A live value changes as every term does (FR-125): a `change` version that keeps its key, an
  accepted proposal, a decision and an edition. A value that waits for an owner is changed where it
  waits, by the one who publishes it, so they can fix it before they do (the Names card's Edit):
  its suggestion takes the new version, and its timeline says what changed.

  Merging one value into another makes the first part of the second in one edition: its name,
  other names and codes become the second's other names and codes, every context item agents get
  that applies to it gets a new version that applies to the second, checked as any change is and
  accepted by the person merging, and the first goes out of service (edition_close_value), which
  the database allows only once no item agents get names it. A person merges only when they may
  accept a change to every such item.
*/

/** A live value of a dimension, as its version has it. */
type LiveValue = {
  key: string
  versionId: string
  name: string
  aliases: string[]
  writtenAs: string[]
  areaId: string | null
  dimensionKey: string
}

/** A live item agents get that applies to a value, and its domain. */
type Applying = { itemId: string; versionId: string; areaId: string; area: string }

const sameList = (a: readonly string[], b: readonly string[]) =>
  a.length === b.length && a.every((word, i) => word === b[i])

/** Each word once, whatever its case, in the order given. */
const eachOnce = (words: readonly string[]) => {
  const seen = new Set<string>()
  return words.filter((word) => {
    const said = normalizeName(word)
    if (seen.has(said)) return false
    seen.add(said)
    return true
  })
}

export function createValueChanges(tx: Queryable, clock: Clock) {
  const values = createValuesService(tx)

  async function liveValue(key: string): Promise<LiveValue> {
    const [row] = await tx.query<LiveValue>(
      `select s.term_key as key,v.id::text as "versionId",v.name,v.aliases,v.written_as as "writtenAs",
              v.area_id as "areaId",v.parent_key as "dimensionKey"
         from vocab_term_service s join vocab_term_versions v on v.id=s.version_id
         join vocab_terms t on t.key=s.term_key
        where s.editions @> (select seq from live_edition) and t.key=$1 and t.kind='dimension_value'`,
      [key],
    )
    if (!row) throw new ORPCError('NOT_FOUND', { message: missing('this value') })
    return row
  }

  async function areaName(areaId: string | null) {
    if (!areaId) return null
    const [row] = await tx.query<{ name: string }>('select name from areas where id=$1', [areaId])
    return row?.name ?? areaId
  }

  /** The capacity the person changes a value in: an owner of its domain, or an admin. */
  async function mayChange(value: { areaId: string | null; name: string }, verb: string) {
    const capacity = await capacityIn(tx, value.areaId)
    if (capacity) return capacity
    const area = await areaName(value.areaId)
    throw new ORPCError('FORBIDDEN', {
      message: area
        ? `Only an owner of ${area} or an admin ${verb} ${value.name}.`
        : `Only an admin ${verb} ${value.name}, since it has no domain.`,
    })
  }

  /** The value as written, checked against the dimension's other values (`key` is its own). */
  async function checked(dimension: Dimension, key: string, written: ChangeValue) {
    const read = readWritten(dimension.key, written, 'name')
    if ('findings' in read)
      throw new ORPCError('UNPROCESSABLE_CONTENT', {
        message: read.findings[0]!.message,
        data: { findings: read.findings },
      })
    const others = (await heldValues(tx, dimension.key)).filter((held) => held.key !== key)
    const refusal = valueRefusal(dimension, { ...read, key }, others)
    if (refusal) throw new ORPCError('UNPROCESSABLE_CONTENT', { message: refusal })
    return read
  }

  const unchanged = (
    before: { name: string; aliases: readonly string[]; writtenAs: readonly string[] },
    after: { name: string; aliases: readonly string[]; writtenAs: readonly string[] },
  ) =>
    before.name === after.name &&
    sameList(before.aliases, after.aliases) &&
    sameList(before.writtenAs, after.writtenAs)

  const NOTHING = 'Nothing changed. Change its name, another name or a code first.'

  /** A live value changed and published at once, keeping its key. */
  async function changeLive(key: string, input: ChangeValue): Promise<ChangeValueResult> {
    const value = await liveValue(key)
    const capacity = await mayChange(value, 'changes')
    const dimension = await liveDimension(tx, value.dimensionKey)
    const read = await checked(dimension, value.key, input)
    if (unchanged(value, read)) throw new ORPCError('UNPROCESSABLE_CONTENT', { message: NOTHING })
    const reason = `Changed ${value.name} of ${dimension.name}.`
    const recorded = await recordTermVersions(
      tx,
      [
        {
          key: value.key,
          kind: 'dimension_value',
          parentKey: dimension.key,
          name: read.name,
          aliases: read.aliases,
          writtenAs: read.writtenAs,
          areaId: value.areaId,
          definitionRefs: [],
          action: 'change',
          base: value.versionId,
          capacity,
        },
      ],
      { channel: 'form', reason },
    )
    const edition = await publishEdition(
      tx,
      { reason: 'vocabulary_changed', vocabulary: recorded.versions },
      value.areaId,
    )
    await recorded.decided(edition.label)
    return {
      outcome: 'published',
      value: { key: value.key, name: read.name },
      edition: edition.label,
    }
  }

  /**
   * A waiting value changed where it waits, by one who publishes it: its suggestion takes a new
   * version, still the suggester's, and stays to be published or left out.
   */
  async function changeWaiting(id: string, input: ChangeValue): Promise<ChangeValueResult> {
    const row = (await values.waitingRows()).find((waiting) => waiting.id === id)
    if (!row)
      throw new ORPCError('CONFLICT', {
        message: 'This value no longer waits for you. Look at the latest list, then try again.',
      })
    const dimension = await liveDimension(tx, row.dimension.key)
    const read = await checked(dimension, row.key, input)
    if (unchanged(row, read)) throw new ORPCError('UNPROCESSABLE_CONTENT', { message: NOTHING })
    const term = {
      key: row.key,
      kind: 'dimension_value' as const,
      parentKey: dimension.key,
      name: read.name,
      aliases: read.aliases,
      writtenAs: read.writtenAs,
      areaId: row.areaId,
      definitionRefs: [],
    }
    const digest = await contentDigest(termDigestContent(term))
    const [version] = await tx.query<{ id: string }>(
      `insert into vocab_term_versions(term_key,version_no,name,aliases,written_as,area_id,parent_key,proposer_id,content_digest)
       select $1,(select coalesce(max(version_no),0)+1 from vocab_term_versions where term_key=$1),
              $2,$3,$4,$5,$6,p.proposer_id,decode($7,'hex')
         from proposals p where p.id=$8
       returning id::text`,
      [row.key, read.name, read.aliases, read.writtenAs, row.areaId, dimension.key, digest, id],
    )
    const [updated] = await tx.query<{ revision: number }>(
      `update proposals set vocab_version_id=$2,draft=draft||$3::jsonb where id=$1 returning revision`,
      [id, version!.id, JSON.stringify(term)],
    )
    const changes = {
      ...(row.name !== read.name ? { name: { before: row.name, after: read.name } } : {}),
      ...(!sameList(row.aliases, read.aliases)
        ? { aliases: { before: row.aliases, after: read.aliases } }
        : {}),
      ...(!sameList(row.writtenAs, read.writtenAs)
        ? { writtenAs: { before: row.writtenAs, after: read.writtenAs } }
        : {}),
    }
    await proposalEvents(tx, [
      {
        p: { id, areaId: row.areaId, state: 'submitted', revision: updated!.revision },
        kind: 'edited',
        data: { versionId: version!.id, changes },
        audit: 'proposal.edited',
      },
    ])
    return { outcome: 'changed', value: { key: row.key, name: read.name }, edition: null }
  }

  async function change(input: ChangeValue): Promise<ChangeValueResult> {
    await lockReleases(tx)
    return input.key === undefined
      ? changeWaiting(input.suggestion!, input)
      : changeLive(input.key, input)
  }

  /** The live items agents get that apply to a value, as the person may read them. */
  const applying = (key: string) =>
    tx.query<Applying>(
      `select s.item_id as "itemId",s.version_id::text as "versionId",v.area_id as "areaId",
              coalesce(a.name,v.area_id) as area
         from item_version_service s join item_versions v on v.id=s.version_id
         left join areas a on a.id=v.area_id
        where s.editions @> (select seq from live_edition)
          and exists (select 1 from item_version_dimension_values d
                       where d.version_id=s.version_id and d.value_key=$1)
        order by s.item_id`,
      [key],
    )

  async function merge(input: MergeValues): Promise<MergeValuesResult> {
    await lockReleases(tx)
    const gone = await liveValue(input.value)
    const into = await liveValue(input.into)
    if (gone.dimensionKey !== into.dimensionKey)
      throw new ORPCError('UNPROCESSABLE_CONTENT', {
        message: `${gone.name} and ${into.name} are values of different dimensions. Merge a value into one of its own dimension.`,
      })
    const dimension = await liveDimension(tx, into.dimensionKey)
    await mayChange(gone, 'merges')
    const capacity = await mayChange(into, 'merges a value into')

    // The words and codes of the one that goes become the other's. Its key's own part was read as
    // a code of it (paid_social), so it is kept as one, unless a name of it says the same.
    const aliases = otherNames(into.name, [...into.aliases, gone.name, ...gone.aliases])
    if (aliases.length > valueLimits.aliases)
      throw new ORPCError('UNPROCESSABLE_CONTENT', {
        message: `${into.name} would have ${aliases.length} other names, and a value has at most ${valueLimits.aliases}. Take some out first.`,
      })
    const said = new Set([into.name, ...aliases].map(normalizeName))
    const part = gone.key.slice(gone.key.indexOf('/') + 1)
    const writtenAs = eachOnce([
      ...into.writtenAs,
      ...gone.writtenAs,
      ...(said.has(normalizeName(part)) ? [] : [part]),
    ])
    if (writtenAs.length > valueLimits.writtenAs)
      throw new ORPCError('UNPROCESSABLE_CONTENT', {
        message: `${into.name} would have ${writtenAs.length} codes in your data, and a value has at most ${valueLimits.writtenAs}. Take some out first.`,
      })

    // Every item that applies to it moves, so the person must be able to accept a change to each.
    const items = await applying(gone.key)
    const capacities = new Map<string, Awaited<ReturnType<typeof capacityIn>>>()
    for (const areaId of new Set(items.map((item) => item.areaId)))
      capacities.set(areaId, await capacityIn(tx, areaId))
    const barred = items.filter((item) => !capacities.get(item.areaId))
    if (barred.length) {
      const area = barred[0]!.area
      const count = barred.filter((item) => item.area === area).length
      throw new ORPCError('FORBIDDEN', {
        message: `${count === 1 ? 'A context item' : `${count} context items`} in ${area} ${count === 1 ? 'applies' : 'apply'} to ${gone.name}. Only an owner of ${area} or an admin can move ${count === 1 ? 'it' : 'them'} to ${into.name}, so ask one to merge it.`,
      })
    }

    const reason = `Merged ${gone.name} into ${into.name}.`
    const [me] = await tx.query<{ id: string }>('select cl_person()::text as id')
    const lives = await readVersions(
      tx,
      items.map((item) => item.versionId),
    )
    const moved: { proposalId: string; areaId: string; decisionId: string | null }[] = []
    const served: string[] = []
    for (const live of lives) {
      if (live.audienceGroups !== null)
        throw new ORPCError('CONFLICT', {
          message: `“${live.version.title}” limits who can see it, so it can't move to ${into.name} here. Ask the data team.`,
        })
      const version: ItemVersion = {
        ...live.version,
        scope: {
          ...live.version.scope,
          dimensionValues: [
            ...new Map(
              live.version.scope.dimensionValues.map((row) => {
                const value = row.value === gone.key ? into.key : row.value
                return [value, { ...row, value }] as const
              }),
            ).values(),
          ],
        },
      }
      const inserted = await insertVersion(tx, live.itemId, version, live.id, { editedBy: me!.id })
      const [proposal] = await tx.query<{ id: string }>(
        `insert into proposals(action,state,area_id,item_id,item_version_id,proposer_id,channel,draft,reason,submitted_at)
         values('change','submitted',$1,$2,$3,cl_person(),'form',$4,$5,now()) returning id::text`,
        [version.areaId, live.itemId, inserted.id, JSON.stringify(draftOf(version)), reason],
      )
      const [stored] = await readVersions(tx, [inserted.id])
      await runChecks(tx, clock, { id: proposal!.id, channel: 'form' }, stored!)
      const gate = await readGate(tx, inserted.id)
      if (!gatePasses(gate))
        throw new ORPCError('UNPROCESSABLE_CONTENT', {
          message: `“${version.title}” fails a check once it applies to ${into.name}. Change it first, then merge.`,
          data: { gate },
        })
      const decisionId = await insertDecision(tx, {
        proposalId: proposal!.id,
        itemVersionId: inserted.id,
        areaId: version.areaId,
        capacity: capacities.get(version.areaId)!,
        outcome: 'accept',
        reason,
      })
      moved.push({ proposalId: proposal!.id, areaId: version.areaId, decisionId })
      served.push(inserted.id)
    }

    const recorded = await recordTermVersions(
      tx,
      [
        {
          key: into.key,
          kind: 'dimension_value',
          parentKey: dimension.key,
          name: into.name,
          aliases,
          writtenAs,
          areaId: into.areaId,
          definitionRefs: [],
          action: 'change',
          base: into.versionId,
          capacity,
        },
      ],
      { channel: 'form', reason },
    )
    const edition = await publishEdition(
      tx,
      {
        reason: 'vocabulary_changed',
        note: reason,
        serve: served,
        vocabulary: recorded.versions,
        closeValues: [gone.key],
      },
      into.areaId,
    )
    await recorded.decided(edition.label)
    if (moved.length) {
      const closed = await tx.query<{ id: string; revision: number }>(
        `update proposals set state='accepted',closed_at=now() where id=any($1::uuid[])
         returning id::text,revision`,
        [moved.map((m) => m.proposalId)],
      )
      const revisionOf = new Map(closed.map((p) => [p.id, p.revision]))
      await proposalEvents(
        tx,
        moved.map((m) => ({
          p: {
            id: m.proposalId,
            areaId: m.areaId,
            state: 'accepted',
            revision: revisionOf.get(m.proposalId)!,
          },
          kind: 'decided',
          data: {
            decisionId: m.decisionId,
            outcome: 'accept',
            capacity: capacities.get(m.areaId),
            reason,
            edition: edition.label,
          },
          audit: 'decision.accept',
        })),
      )
    }
    return { into: { key: into.key, name: into.name }, items: items.length, edition: edition.label }
  }

  return { change, merge }
}
