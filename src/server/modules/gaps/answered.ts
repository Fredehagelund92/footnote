/**
 * A missing gap whose topic agents are now answered on (FR-609). Publishing from the gap's card
 * covers it at once; anything published another way (the API, a draft, a merge from the repository)
 * is found here, by asking the engine that answers agents about the gap's own topic. It reads only:
 * no delivery, no count.
 */

import { answer, topicScope } from '../../../domain/answer.ts'
import type { Queryable } from '../../db/database.ts'
import {
  editionBySeq,
  loadLiveBundle,
  loadServingBundle,
  type ServingBundle,
  type ServingItem,
} from '../editions/index.ts'
import { createGapsService } from './service.ts'

type Topic = {
  id: string
  metrics: string[]
  values: string[]
  dimensions: string[]
  month: string
  /** The edition agents got at the latest report of something missing, if the gap has one. */
  reportedSeq: string | null
}

const topicColumns = `g.id::text, t.metric_keys as metrics, t.value_keys as values,
  t.dimension_keys as dimensions, t.month::text as month,
  g.reported_edition_seq::text as "reportedSeq"`

/**
 * Only a topic about a metric or a value can be asked: words Ask could not find name neither, and a
 * partly read topic asked about something Footnote does not know.
 */
const askable = `g.type = 'missing' and not t.partly_read
  and cardinality(t.metric_keys) + cardinality(t.value_keys) > 0`

/** What an item says and what it applies to: a check of an item changes none of it. */
const saying = (item: ServingItem) =>
  JSON.stringify([
    item.title,
    item.summary,
    item.body ?? '',
    item.notToConclude,
    item.claim,
    item.scope,
    item.validity,
  ])

/**
 * Whether what agents get on `bundle` answers each topic: Checked, or Outdated with every part
 * covered. Partial and Conflict do not. Where someone reported something missing, the answer must
 * also hold what they had not been given then.
 */
function answering(tx: Queryable, bundle: ServingBundle, today: string) {
  const items = new Map(bundle.items.map((item) => [item.id, item]))
  const editions = new Map<string, Promise<ReadonlyMap<string, string>>>()
  const saidAt = (seq: string) => {
    let said = editions.get(seq)
    if (!said) {
      said = editionBySeq(tx, seq)
        .then(({ label }) => loadServingBundle(tx, { seq, label, overlay: '0' }))
        .then((then) => new Map(then.items.map((item) => [item.id, saying(item)])))
      editions.set(seq, said)
    }
    return said
  }
  return async (topic: Topic): Promise<boolean> => {
    const found = answer(
      bundle,
      { scope: topicScope(topic) },
      { today, maxItems: bundle.items.length },
    )
    if (found.state !== 'grounded' && found.state !== 'stale') return false
    if (topic.reportedSeq === null) return true
    const then = await saidAt(topic.reportedSeq)
    return found.items.some((given) => then.get(given.id) !== saying(items.get(given.id)!))
  }
}

/** Covers each open missing gap agents are answered on now. Returns how many. */
export async function coverAnswered(tx: Queryable, today: string): Promise<number> {
  const open = await tx.query<Topic>(
    `select ${topicColumns} from gaps g join topics t on t.id = g.topic_id
      where g.status = 'open' and ${askable}
      order by g.id for update of g`,
  )
  const bundle = open.length ? await loadLiveBundle(tx) : null
  if (!bundle) return 0
  const answered = answering(tx, bundle, today)
  const gaps = createGapsService(tx)
  let covered = 0
  for (const topic of open)
    if (await answered(topic)) {
      await gaps.cover(topic.id, 'What agents get now answers it.')
      covered++
    }
  return covered
}

/**
 * A publish was undone: a gap this job covered on its edition or a later one is open again when the
 * topic is no longer answered. A gap covered from its card goes back with that publish's own Undo.
 */
export async function reopenUnanswered(tx: Queryable, today: string, since: string): Promise<void> {
  const covered = await tx.query<Topic & { edition: string }>(
    `select ${topicColumns}, g.resolved_edition_seq::text as edition
       from gaps g join topics t on t.id = g.topic_id
      where g.status = 'resolved' and g.resolved_edition_seq >= $1::bigint and ${askable}
        and not exists (select 1 from proposals p
                         where p.source_gap_id = g.id and p.state = 'accepted')
      order by g.id`,
    [since],
  )
  const bundle = covered.length ? await loadLiveBundle(tx) : null
  if (!bundle) return
  const answered = answering(tx, bundle, today)
  const gaps = createGapsService(tx)
  for (const topic of covered)
    if (!(await answered(topic))) await gaps.uncover(topic.id, topic.edition)
}
