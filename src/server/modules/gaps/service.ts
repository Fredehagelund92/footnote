import { ORPCError } from '@orpc/client'
import { createHash } from 'node:crypto'
import { settingSchemas } from '../../../contract/admin.ts'
import type {
  AskedMarks,
  Gap,
  GapDetail,
  GapHistoryEntry,
  GapReport,
  GapReportInput,
} from '../../../contract/gaps.ts'
import { topicScope, topicWords } from '../../../domain/answer.ts'
import { contentDigest } from '../../../domain/canonical.ts'
import { monthWords } from '../../../domain/dates.ts'
import { noteFindings, scopeIssueFindings, topicFor } from '../../../domain/gap-reports.ts'
import { textFindings } from '../../../domain/draft.ts'
import {
  dimensionOfValue,
  gapHistoryActions,
  gapMoves,
  gapOrigin,
  readerWeek,
  visibleCount,
  type GapMove,
  type GapStatus,
  type GapType,
} from '../../../domain/gaps.ts'
import type { Queryable } from '../../db/database.ts'
import { scopeOf } from '../../mcp/service.ts'
import { loadLiveBundle, type ServingBundle } from '../editions/index.ts'

type GapRow = {
  id: string
  ref: string
  type: GapType
  status: GapStatus
  severity: number
  openedByCase: number
  firstSeen: string
  lastSeen: string
  statusSince: string
  areaId: string | null
  areaIds: string[]
  metricKeys: string[]
  valueKeys: string[]
  dimensionKeys: string[]
  month: string
  weeks: { week: string; reports: number; personReports: number; noItemCalls: number }[]
  proposals: string[]
  canManage: boolean
  minimum: number
  resolvedEdition: string | null
}

const iso = (column: string) =>
  `to_char(${column} at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"')`
const minimumCount = `(select (value #>> '{}')::int from settings_current where key = 'privacy.min_count')`

/**
 * Gaps a person may see. Owners of the topic's domains and administrators see every gap in full:
 * a topic that spans domains reaches the owners of each (`cl_manages_topic`).
 * Anyone else sees a gap only through weeks where the topic week reaches the minimum count (the
 * one rule of v_topic_weeks) and the gap's own reports and no-item calls reach it too (FR-614), so
 * this is no way around the topic counts. People's reports never count towards it, nor show to
 * such a reader (`readerWeek`): anyone may add them. Drafts can start from the gaps that show
 * (FR-616).
 */
const visibleGaps = `
  with visible as (
    select g.*, t.area_id, t.metric_keys, t.value_keys, t.dimension_keys, t.month,
           cl_topic_domains(t.area_id, t.metric_keys) as area_ids,
           cl_manages_topic(t.area_id, t.metric_keys) as can_manage
      from gaps g join topics t on t.id = g.topic_id),
  shaped as (
    select v.*,
           coalesce((select jsonb_agg(jsonb_build_object('week', w.week::text, 'reports', w.reports,
                                                    'personReports', w.human_reports, 'noItemCalls', w.no_item_calls)
                     order by w.week)
                       from gap_weekly_counts w
                      where w.gap_id = v.id
                        and (v.can_manage
                             or (w.reports - w.human_reports + w.no_item_calls >= ${minimumCount}
                                 and exists (select 1 from v_topic_weeks tw
                                              where tw.topic_id = v.topic_id and tw.week = w.week and tw.shown)))), '[]') as weeks
      from visible v)
  select v.id::text, v.ref, v.type, v.status, v.severity::int, v.opened_by_case::int as "openedByCase",
         v.first_seen::text as "firstSeen", v.last_seen::text as "lastSeen", ${iso('v.status_since')} as "statusSince",
         v.area_id as "areaId", v.area_ids as "areaIds", v.metric_keys as "metricKeys",
         v.value_keys as "valueKeys", v.dimension_keys as "dimensionKeys", v.month::text as month,
         v.weeks,
         coalesce((select array_agg(p.id::text order by p.id) from proposals p
                    where p.source_gap_id = v.id and p.discarded_at is null), '{}') as proposals,
         v.can_manage as "canManage", ${minimumCount} as minimum,
         (select label from editions where seq = v.resolved_edition_seq) as "resolvedEdition"
    from shaped v
   where (v.can_manage or jsonb_array_length(v.weeks) > 0)`

function toGap(row: GapRow): Gap {
  const {
    openedByCase,
    areaId,
    areaIds,
    metricKeys,
    valueKeys,
    dimensionKeys,
    month,
    weeks,
    minimum,
    resolvedEdition: _resolvedEdition,
    ...rest
  } = row
  const shown = weeks.map((week) => {
    if (row.canManage) return week
    const { shown: _shown, ...counts } = readerWeek(week, minimum)
    return { week: week.week, ...counts }
  })
  const total = (pick: (week: (typeof shown)[number]) => number | null) => {
    const sum = shown.reduce((acc, week) => acc + (pick(week) ?? 0), 0)
    return row.canManage || sum >= minimum ? sum : null
  }
  return {
    ...rest,
    openedBy: gapOrigin(openedByCase),
    topic: {
      areaId,
      areaIds,
      metrics: metricKeys,
      dimensions: dimensionKeys,
      dimensionValues: valueKeys.map((value) => ({ dimension: dimensionOfValue(value), value })),
      month,
    },
    reports: total((week) => week.reports),
    // Never for a reader: anyone may add to it (readerWeek).
    personReports: row.canManage ? total((week) => week.personReports) : null,
    noItemCalls: total((week) => week.noItemCalls),
    weeks: shown,
  }
}

/** The most open gaps Context by time marks, the latest asked first. */
const ASKED_MARKS = 2000

/**
 * The open gaps as Context by time marks them (`askedMarkSchema`), named on the live edition as
 * the Inbox names them: none while nothing is live. A reader who does not manage a gap gets only
 * the parts of its weeks FR-614 shows them, never added to a hidden one, and its last day only up
 * to the end of the last week it shows.
 */
function askedMarksOf(rows: readonly GapRow[], bundle: ServingBundle | null, minimum: number) {
  if (!bundle) return { minimumCount: minimum, marks: [] }
  const names = new Map(bundle.terms.map((t) => [t.key, t.name]))
  const name = (key: string) => names.get(key) ?? key.slice(key.indexOf(':') + 1)
  const marks = rows.flatMap((row) => {
    const gap = toGap(row)
    let calls = 0
    let atLeast = false
    for (const week of gap.weeks) {
      const parts = [week.reports, row.canManage ? -(week.personReports ?? 0) : 0, week.noItemCalls]
      if (parts.includes(null)) atLeast = true
      for (const part of parts) calls += part ?? 0
    }
    // The end of the last week shown: a later day would say agents asked in a hidden week.
    const lastWeek = gap.weeks.at(-1)?.week
    const shownTo = lastWeek
      ? new Date(Date.parse(`${lastWeek}T00:00:00Z`) + 6 * 86_400_000).toISOString().slice(0, 10)
      : row.lastSeen
    const scope = topicScope({
      metrics: row.metricKeys,
      values: row.valueKeys,
      dimensions: row.dimensionKeys,
      month: row.month,
    })
    return [
      {
        id: row.id,
        title: `${topicWords(bundle, scope)}, ${monthWords(row.month)}`,
        areaIds: row.areaIds.length ? row.areaIds : row.areaId ? [row.areaId] : [],
        metrics: row.metricKeys.map(name),
        values: row.valueKeys.map((key) => ({
          dimension: name(dimensionOfValue(key)),
          name: name(key),
        })),
        day: row.canManage || row.lastSeen < shownTo ? row.lastSeen : shownTo,
        // A reader sees a gap only through weeks that reach the minimum, so it was asked at least so often.
        times: row.canManage ? visibleCount(calls, minimum) : Math.max(calls, minimum),
        atLeast: !row.canManage && (atLeast || calls < minimum),
        canManage: row.canManage,
      },
    ]
  })
  return { minimumCount: minimum, marks }
}

/** The baseline's default, for a database that has lost the setting. */
const DEFAULT_GAP_REPORTS_PER_MINUTE = 5

/** A person's gap reports per minute (`limits.gap_reports_per_minute`, FR-408). */
export async function gapReportsPerMinute(tx: Queryable): Promise<number> {
  const [row] = await tx.query<{ value: unknown }>(
    "select value from settings_current where key = 'limits.gap_reports_per_minute'",
  )
  const parsed = settingSchemas['limits.gap_reports_per_minute'].safeParse(row?.value)
  return parsed.success ? parsed.data.person : DEFAULT_GAP_REPORTS_PER_MINUTE
}

function rejectSensitive(text: string, field: string) {
  const findings = textFindings(text, field)
  if (findings.length)
    throw new ORPCError('UNPROCESSABLE_CONTENT', {
      message: 'Remove the email address, phone number or secret from the text.',
      data: { findings },
    })
}

/**
 * FR-606 case 5: a person says something is missing about the scope they asked about (Ask's Tell
 * the owner). The scope is resolved on the live edition as get_context resolves it, so a term
 * outside the vocabulary is refused and a scope without dates is read at today; the topic comes
 * from it alone (FR-604). One report counts against the topic's gap as an agent's report of kind
 * missing does (FR-308), so it reaches the topic's owners as a card in their Inbox. The function
 * writes no person, and nothing here logs who asked (FR-608, FR-613). The retry key makes a double
 * press or a retry count once. A word Ask's reads found nothing under (Ask's Tell an admin) is
 * sent alone: it counts against the topic of no metric and no value this month, which only admins
 * manage, and is kept as the report's note, under the note's rules (FR-606 case 5, FR-611).
 */
export async function reportGap(
  tx: Queryable,
  today: string,
  person: string,
  input: GapReportInput,
  retryKey: string,
): Promise<GapReport> {
  const bundle = await loadLiveBundle(tx)
  if (!bundle)
    throw new ORPCError('PRECONDITION_FAILED', {
      message: "Agents don't get any context yet. Ask an admin to finish the setup.",
    })
  const { type, word, ...rest } = input
  // A word no read could find goes alone, as the note of the topic of nothing this month.
  if (word !== undefined && Object.values(rest).some((v) => v !== undefined))
    throw new ORPCError('UNPROCESSABLE_CONTENT', {
      message: 'Send the word alone, with no metric, value, dates or note.',
    })
  const { note: given, ...scopeInput } = rest
  const note = word ?? given
  const topic =
    word !== undefined
      ? topicFor({ metrics: [], filters: {}, window: { start: today } }, bundle.metricArea)
      : (() => {
          const { scope } = scopeOf({ ...scopeInput, question: '' }, bundle, today)
          if (scope.status !== 'resolved')
            throw new ORPCError('UNPROCESSABLE_CONTENT', {
              message: "Add the metric, the value or the dates it's about.",
              data: { findings: scopeIssueFindings(scope.issues) },
            })
          return topicFor(scope.scope, bundle.metricArea)
        })()
  if (note !== undefined) {
    const findings = noteFindings(note)
    if (findings.length)
      throw new ORPCError('UNPROCESSABLE_CONTENT', {
        message: 'Remove the email address, phone number or secret from the text.',
        data: { findings },
      })
  }
  const [row] = await tx
    .query<{ id: string }>(
      `select cl_report_gap_person($1,$2,$3,$4,$5,$6,$7,$8,decode($9,'hex'),decode($10,'hex'))::text as id`,
      [
        topic.key,
        topic.area,
        topic.metrics,
        topic.values,
        topic.dimensions,
        topic.month,
        type,
        note ?? null,
        // Bound to the caller, so one person's key never meets another's, and kept only as a
        // digest with the key, which the page alone holds: it names no one.
        createHash('sha256').update(`${person}:${retryKey}`).digest('hex'),
        await contentDigest(input),
      ],
    )
    .catch((error: unknown) => {
      // The function refuses a retry key used for another report (22023).
      if (error instanceof Error && 'code' in error && error.code === '22023')
        throw new ORPCError('UNPROCESSABLE_CONTENT', { message: error.message })
      throw error
    })
  return { id: row!.id }
}

/** A gap and its state. Runs as the API role inside the caller's transaction. */
export function createGapsService(tx: Queryable) {
  async function row(id: string): Promise<GapRow> {
    const [found] = await tx.query<GapRow>(`${visibleGaps} and v.id = $1`, [id])
    if (!found)
      throw new ORPCError('NOT_FOUND', {
        message: "We couldn't find this gap, or you can't see it.",
      })
    return found
  }
  async function managed(id: string) {
    const found = await row(id)
    if (!found.canManage)
      throw new ORPCError('FORBIDDEN', {
        message: 'Only an owner of the domain or an admin can do this.',
      })
    return found
  }
  async function audit(
    gap: { ref: string; areaId: string | null },
    action: string,
    details: Record<string, unknown> = {},
  ) {
    await tx.query(
      // The job that covers answered gaps is no person.
      `insert into audit_log(actor_id,actor_kind,action,area_id,subject_type,subject_id,details)
       values(cl_person(),case when cl_person() is null then 'system' else 'person' end,
              $1,$2,'gap',$3,$4)`,
      [action, gap.areaId, gap.ref, JSON.stringify(details)],
    )
  }
  async function get(id: string): Promise<GapDetail> {
    const found = await row(id)
    const detail = { ...toGap(found), resolvedEdition: found.resolvedEdition }
    // Row security on gap_notes holds the same rule (FR-611); this only names the answer.
    if (!found.canManage) return { ...detail, notes: null, history: null }
    const notes = await tx.query<NonNullable<GapDetail['notes']>[number]>(
      `select id::text, source, note, ${iso('created_hour')} as "createdHour"
         from gap_notes where gap_id = $1 order by created_hour, id`,
      [id],
    )
    const history = await tx.query<GapHistoryEntry>(
      `select action, ${iso('hour')} as hour, details from cl_gap_history($1) where action = any($2)`,
      [id, gapHistoryActions],
    )
    return { ...detail, notes, history }
  }
  /**
   * One of a gap's moves (`gapMoves`), from the state it starts in, or null when the gap is in
   * another state now. Covering records the live edition (none when no edition is live yet).
   */
  async function moved(
    gap: { id: string; ref: string; areaId: string | null },
    move: GapMove,
    reason?: string,
  ) {
    const { from, to } = gapMoves[move]
    const [changed] = await tx
      .query<{ edition: string | null }>(
        `update gaps g set status = $3::gap_status, status_since = date_trunc('hour', now(), 'UTC'),
                resolved_edition_seq = case when $3::gap_status = 'resolved' then (select seq from live_edition) end
          where g.id = $1 and g.status = $2::gap_status
         returning (select label from editions where seq = g.resolved_edition_seq) as edition`,
        [gap.id, from, to],
      )
      .catch((error: unknown) => {
        if (error instanceof Error && 'code' in error && error.code === '23505')
          throw new ORPCError('CONFLICT', {
            message: 'This topic already has an open gap of this type.',
          })
        throw error
      })
    if (!changed) return null
    await audit(gap, 'gap.status_changed', {
      from,
      to,
      ...(changed.edition ? { edition: changed.edition } : {}),
      ...(reason === undefined ? {} : { reason }),
    })
    return changed
  }

  return {
    get,
    /** The open gaps the person may see, as Context by time marks them (`askedMarksOf`). */
    async asked(bundle: ServingBundle | null): Promise<AskedMarks> {
      const rows = await tx.query<GapRow>(
        `${visibleGaps} and v.status = 'open'
            and cardinality(v.metric_keys) + cardinality(v.value_keys) + cardinality(v.dimension_keys) > 0
            and exists (select 1 from gap_weekly_counts w
                         where w.gap_id = v.id and w.reports - w.human_reports + w.no_item_calls > 0)
          order by v.last_seen desc, v.id limit ${ASKED_MARKS}`,
      )
      const [setting] = await tx.query<{ minimum: number }>(`select ${minimumCount} as minimum`)
      return askedMarksOf(rows, bundle, setting?.minimum ?? 5)
    },
    /**
     * FR-609: an owner of the topic's domains or an admin sets a gap aside, or opens a set-aside
     * gap again. A gap that is no longer where the move starts is a conflict.
     */
    async move(id: string, move: 'set_aside' | 'reopen', reason?: string): Promise<GapDetail> {
      const gap = await managed(id)
      if (reason !== undefined) rejectSensitive(reason, 'reason')
      if (!(await moved(gap, move, reason)))
        throw new ORPCError('CONFLICT', {
          message:
            move === 'reopen' ? 'Someone already opened this again.' : "This gap isn't open now.",
        })
      return get(id)
    },
    /**
     * The gap a publish names: only a person who may manage it (an owner of its topic's domains or
     * an admin, as its Nothing written yet card reaches) links context to it, so nobody closes another
     * domain's gap. It is refused otherwise.
     */
    async linkable(id: string): Promise<void> {
      await managed(id)
    },
    /**
     * An open gap is covered, for `reason`: context written for it was published, whoever published
     * it, or agents are answered on its topic. One set aside or covered already stays as it is.
     */
    async cover(id: string, reason: string): Promise<void> {
      const [gap] = await tx.query<{ id: string; ref: string; areaId: string | null }>(
        `select g.id::text, g.ref, t.area_id as "areaId" from gaps g join topics t on t.id = g.topic_id
          where g.id = $1 for no key update of g`,
        [id],
      )
      if (gap) await moved(gap, 'cover', reason)
    },
    /**
     * The publish that covered a gap on `edition` was undone: the gap is open again, unless
     * something else changed it since or its topic has an open gap of the same type by now.
     */
    async uncover(id: string, edition: string): Promise<void> {
      const [gap] = await tx.query<{ id: string; ref: string; areaId: string | null }>(
        `select g.id::text, g.ref, t.area_id as "areaId" from gaps g join topics t on t.id = g.topic_id
          where g.id = $1 and g.status = 'resolved' and g.resolved_edition_seq = $2::bigint
            and not exists (select 1 from gaps o where o.topic_id = g.topic_id and o.type = g.type
                                                   and o.status = 'open')
            for update of g`,
        [id, edition],
      )
      if (gap) await moved(gap, 'uncover', 'Undone.')
    },
  }
}

export type GapsService = ReturnType<typeof createGapsService>
