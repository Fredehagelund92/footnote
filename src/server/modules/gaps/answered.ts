/**
 * A missing gap whose topic agents are now answered on (FR-609). Publishing from the gap's card
 * covers it at once; anything published another way (the API, a draft, a merge from the repository)
 * is found here, by asking the engine that answers agents about the gap's own topic. It reads only:
 * no delivery, no count. A gap somebody reported on is left to its card: whether what they missed
 * is written now is the owner's to judge.
 */

import { answer, topicScope } from '../../../domain/answer.ts'
import type { Database, Queryable } from '../../db/database.ts'
import { loadLiveBundle, lockReleases, type ServingBundle } from '../editions/index.ts'
import { createGapsService } from './service.ts'

type Topic = {
  id: string
  metrics: string[]
  values: string[]
  dimensions: string[]
  month: string
  /** The latest month agents asked about and found nothing, for the same domain, metrics and values. */
  askedMonth: string | null
  /** The edition that covered the gap, when it is covered. */
  edition: string | null
}

/**
 * The missing gaps `where` picks whose topic can be asked. Only a topic about a metric or a value
 * can: words Ask could not find name neither, and a partly read topic asked about something
 * Footnote does not know. The months asked are those of the weeks the gap counts, up to the week it
 * was covered.
 */
const topicsOf = (tx: Queryable, where: string, values: readonly unknown[] = []) =>
  tx.query<Topic>(
    `select g.id::text, t.metric_keys as metrics, t.value_keys as values,
            t.dimension_keys as dimensions, t.month::text as month,
            (max(o.month) filter (where c.topic_id is not null))::text as "askedMonth",
            g.resolved_edition_seq::text as edition
       from gaps g join topics t on t.id = g.topic_id
       left join topics o on o.area_id is not distinct from t.area_id and o.metric_keys = t.metric_keys
                         and o.value_keys = t.value_keys and o.dimension_keys = t.dimension_keys
                         and not o.partly_read
       left join topic_week_counts c on c.topic_id = o.id and c.status = 'no_match'
                         and c.week >= date_trunc('week', g.first_seen::timestamp)::date
                         and (g.status = 'open'
                              or c.week <= date_trunc('week', g.status_since at time zone 'UTC')::date)
      where g.type = 'missing' and not t.partly_read
        and cardinality(t.metric_keys) + cardinality(t.value_keys) > 0 and ${where}
      group by g.id, t.id
      order by g.id`,
    [...values],
  )

/**
 * Open, with no report standing on it: none counted since it opened (an agent's, a person's or
 * feedback, all in the week counts), and no feedback saying something is missing still to be counted.
 */
const unreported = `g.status = 'open'
  and not exists (select 1 from gap_weekly_counts w where w.gap_id = g.id and w.reports > 0)
  and not exists (select 1 from feedback f join deliveries d on d.id = f.delivery_id
                   where f.gap_id is null and f.verdict = 'missing' and d.caller = 'agent'
                     and d.topic_id = g.topic_id)`

/** Checked, or Outdated with every part covered. Partial and Conflict do not answer a topic. */
function answers(bundle: ServingBundle, topic: Topic, month: string, today: string) {
  const { state } = answer(bundle, { scope: topicScope({ ...topic, month }) }, { today })
  return state === 'grounded' || state === 'stale'
}

/** Those of the topics agents are answered on now, in their own month and the latest one asked. */
async function answeredOf(tx: Queryable, topics: readonly Topic[], today: string) {
  const bundle = topics.length ? await loadLiveBundle(tx) : null
  if (!bundle) return []
  return topics.filter(
    (topic) =>
      answers(bundle, topic, topic.month, today) &&
      (topic.askedMonth === null || answers(bundle, topic, topic.askedMonth, today)),
  )
}

/**
 * Covers each open missing gap nobody reported on that agents are answered on now. Returns how many.
 * The topics are asked with no lock held; those answered are then asked again under the release
 * lock, taken before the gap rows and the history as a publish does. Each gap's own lock, which
 * `cl_gap_touch` takes first, comes before its row: a report that arrives meanwhile waits, finds the
 * gap covered and opens a new one. A gap or row another transaction holds waits for the next run.
 */
export async function coverAnswered(database: Database, today: string): Promise<number> {
  const found = await database.transaction(null, async (tx) =>
    answeredOf(tx, await topicsOf(tx, unreported), today),
  )
  if (!found.length) return 0
  return database.transaction(null, async (tx) => {
    await lockReleases(tx)
    const free = await tx.query<{ id: string }>(
      `select id::text from gaps where id = any($1::uuid[])
          and pg_try_advisory_xact_lock(hashtextextended('cl.gap:' || topic_id || ':missing', 0))`,
      [found.map((topic) => topic.id)],
    )
    const held = await tx.query<{ id: string }>(
      `select id::text from gaps where id = any($1::uuid[]) and status = 'open'
        order by id for no key update skip locked`,
      [free.map((gap) => gap.id)],
    )
    const topics = await topicsOf(tx, `g.id = any($1::uuid[]) and ${unreported}`, [
      held.map((gap) => gap.id),
    ])
    const answered = await answeredOf(tx, topics, today)
    const gaps = createGapsService(tx)
    for (const topic of answered) await gaps.cover(topic.id, 'What agents get now answers it.')
    return answered.length
  })
}

/**
 * The gaps covered on edition `since` or a later one that agents are answered on now: those the Undo
 * of a publish on `since` could leave unanswered. Read before that Undo, for `reopenUnanswered`.
 */
export async function answeredSince(tx: Queryable, today: string, since: string) {
  const covered = await topicsOf(
    tx,
    `g.status = 'resolved' and g.resolved_edition_seq >= $1::bigint`,
    [since],
  )
  return (await answeredOf(tx, covered, today)).map((topic) => topic.id)
}

/**
 * A publish was undone: a gap this job covered that was answered until then (`before`, from
 * `answeredSince`) is open again when its topic no longer is. A gap covered from its card goes back
 * with that publish's own Undo.
 */
export async function reopenUnanswered(
  tx: Queryable,
  today: string,
  before: readonly string[],
): Promise<void> {
  const covered = await topicsOf(
    tx,
    `g.id = any($1::uuid[]) and g.status = 'resolved'
        and not exists (select 1 from proposals p
                         where p.source_gap_id = g.id and p.state = 'accepted')`,
    [before],
  )
  const answered = new Set(await answeredOf(tx, covered, today))
  const gaps = createGapsService(tx)
  for (const topic of covered)
    if (!answered.has(topic)) await gaps.uncover(topic.id, topic.edition!)
}
