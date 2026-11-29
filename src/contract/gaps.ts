import * as z from 'zod/mini'
import { tryItInputSchema } from './connect.ts'
import {
  gapHistoryActions,
  gapNoteSources,
  gapOrigins,
  gapStatuses,
  gapTypes,
} from '../domain/gaps.ts'

const gapId = z.string().check(z.uuid())
/** A count below the minimum is null: hidden (FR-614). */
const shownCount = z.nullable(z.number())

/** What a topic is about. Built only from the scope used; never question text (FR-604). */
export const topicSchema = z.object({
  areaId: z.nullable(z.string()),
  /**
   * The domains of the topic: its area, or for a topic without one the domains its metrics have in
   * the live edition, sorted. Two or more when the topic spans domains; the owners of each see it.
   */
  areaIds: z._default(z.array(z.string()), []),
  metrics: z.array(z.string()),
  /** Dimensions the questions named without a value ("orders by market"). */
  dimensions: z._default(z.array(z.string()), []),
  dimensionValues: z.array(z.object({ dimension: z.string(), value: z.string() })),
  month: z.string(),
})
export const gapSchema = z.object({
  id: z.string(),
  ref: z.string(),
  topic: topicSchema,
  type: z.enum(gapTypes),
  status: z.enum(gapStatuses),
  severity: z.number(),
  openedBy: z.enum(gapOrigins),
  firstSeen: z.string(),
  lastSeen: z.string(),
  statusSince: z.string(),
  /**
   * report calls, people's reports and negative feedback. Hidden below the minimum for readers
   * who cannot manage the gap.
   */
  reports: shownCount,
  /**
   * The part of `reports` that people made from Try it or the assistant (case 5). Only for readers
   * who manage the gap: anyone may add to it, so for anyone else it is always null, and left out
   * of `reports` and of which weeks show, so a reader cannot uncover a hidden count by adding to it.
   */
  personReports: shownCount,
  /** Agent calls about the topic that found nothing, since the gap was first seen. Hidden likewise. */
  noItemCalls: shownCount,
  weeks: z.array(
    z.object({
      week: z.string(),
      reports: shownCount,
      personReports: shownCount,
      noItemCalls: shownCount,
    }),
  ),
  /** The suggestions written for it (`proposals.source_gap_id`) that were not deleted. */
  proposals: z.array(z.string()),
  /** Whether the signed-in person may set it aside or open it again, and read its notes. */
  canManage: z.boolean(),
})
export const gapNoteSchema = z.object({
  id: z.string(),
  source: z.enum(gapNoteSources),
  note: z.string(),
  createdHour: z.string(),
})
/** One step of a gap's lifecycle from the history log: what happened and the hour, never who. */
export const gapHistoryEntrySchema = z.object({
  action: z.enum(gapHistoryActions),
  hour: z.string(),
  details: z.record(z.string(), z.unknown()),
})
export const gapDetailSchema = z.extend(gapSchema, {
  /** Only owners of the area and administrators read notes (FR-611); null for anyone else. */
  notes: z.nullable(z.array(gapNoteSchema)),
  /**
   * The live edition when the gap was covered (FR-610): the one that carries the context published
   * for it. Null while it is not covered, and for a gap covered before Footnote recorded the edition:
   * unknown stays unknown.
   */
  resolvedEdition: z.nullable(z.string()),
  /** The gap's moves, oldest first, for the same readers as the notes; null for anyone else. */
  history: z.nullable(z.array(gapHistoryEntrySchema)),
})
export const gapIdInputSchema = z.strictObject({ id: gapId })
/**
 * FR-606 case 5: a signed-in person says something is missing about the scope they asked about
 * (Ask's Tell the owner, decision 7 of the chat audit), as an agent's report of kind missing does.
 * The topic comes from the scope only (FR-604), resolved as get_context resolves it, so an unknown
 * term is refused. The note is optional and short (FR-611); nothing names the person (FR-608), and
 * no words of the question are sent.
 *
 * A `word` is a word Ask's reads found nothing under, when its answer names nothing the workspace
 * knows (Ask's Tell an admin): sent alone, with no metric, value, days or note, it counts against
 * the topic of no metric and no value this month, which reaches the admins, and is kept as the
 * report's note, under the note's rules (FR-611).
 */
export const gapReportInputSchema = z.strictObject({
  ...tryItInputSchema.shape,
  type: z.enum(gapTypes),
  note: z.optional(z.string().check(z.minLength(1), z.maxLength(500))),
  word: z.optional(z.string().check(z.minLength(1), z.maxLength(80))),
})
/** The gap the report counted against. A reader who does not manage it may not see it yet. */
export const gapReportSchema = z.object({ id: z.string() })
/** Topic detail only for weeks a topic reaches the minimum count (FR-614). */
export const topicCountsSchema = z.object({
  minimumCount: z.number(),
  rows: z.array(
    z.object({
      topic: topicSchema,
      week: z.string(),
      calls: z.number(),
      noItemCalls: shownCount,
      noItemShare: z.nullable(z.number()),
    }),
  ),
  /** Topic weeks below the minimum, counted but not shown. */
  hiddenTopicWeeks: z.number(),
})

/**
 * An open gap as Context by time marks it: what it is about and the day agents last asked, for
 * everyone who can open Context. Never the words of a question or who asked (FR-602, FR-608), and
 * only the gaps and counts FR-614 shows the reader (`visibleGaps`): an owner of the topic's domains
 * or an admin sees every open gap, with a count under the minimum hidden; anyone else sees a gap
 * only through the weeks it reaches the minimum. A topic of words Ask could not find is left out:
 * its words are all it has.
 */
export const askedMarkSchema = z.object({
  id: z.string(),
  /** The topic in words, with the month it is about: "Orders in Spain, October 2026". */
  title: z.string(),
  /** The domains of the topic (`topicSchema.areaIds`). */
  areaIds: z.array(z.string()),
  /** Its metrics, by name, as Context names an item's metrics. */
  metrics: z.array(z.string()),
  /** Its dimension values, each with its dimension, by name, as an item's `values`. */
  values: z.array(z.object({ dimension: z.string(), name: z.string() })),
  /** The last day agents asked about it that the reader may see, "2026-11-12". */
  day: z.string(),
  /** How many times agents asked about it, or null when that is under the minimum. */
  times: shownCount,
  /**
   * The count leaves out parts hidden from this reader, so it is a floor: "at least". The parts are
   * never added up, so nothing hidden can be worked out by subtraction.
   */
  atLeast: z.boolean(),
  /** Whether the signed-in person may set it aside (Not something we write down). */
  canManage: z.boolean(),
})
export const askedMarksSchema = z.object({
  /** The minimum count under which none is shown (FR-614): "Fewer than 5". */
  minimumCount: z.number(),
  marks: z.array(askedMarkSchema),
})

export type Gap = z.infer<typeof gapSchema>
export type GapDetail = z.infer<typeof gapDetailSchema>
export type GapHistoryEntry = z.infer<typeof gapHistoryEntrySchema>
export type TopicCounts = z.infer<typeof topicCountsSchema>
export type AskedMark = z.infer<typeof askedMarkSchema>
export type AskedMarks = z.infer<typeof askedMarksSchema>
export type GapReportInput = z.infer<typeof gapReportInputSchema>
export type GapReport = z.infer<typeof gapReportSchema>
