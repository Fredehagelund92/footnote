/**
 * The review of Footnote v1 on the API (docs/product.md, section 4; design contract, section 5.3): one
 * read for the review page (`review.sheet`), and its decisions. The sheet holds the suggestion's
 * difference by kind (src/domain/doc-diff.ts), its claims against the copied sentence
 * (claim-check.ts), a clash with live context, what agents say before and after (the answer
 * engine), and the Ready line (readiness.ts). Publish takes the whole change; a clash waits for the
 * owner's answer (FR-225); "Publish the N you've read" takes only plain changes that were read
 * (FR-226); every decision can be undone by its maker within a short window (FR-227).
 */
import * as z from 'zod/mini'
import { answerStates } from '../domain/answer.ts'
import { claimVerdicts } from '../domain/claim-check.ts'
import { changeKinds, docFields } from '../domain/doc-diff.ts'
import { marks } from '../domain/markdown-blocks.ts'
import { driverHows } from '../domain/drivers.ts'
import { driverWays, itemKinds } from '../domain/item.ts'
import { clashRelations, readinessStates } from '../domain/readiness.ts'
import { notToldSchema, reachSchema } from './answer.ts'
import { REVIEW_SHEETS_MAX } from './limits.ts'
import { commentInputBodySchema } from './comments.ts'
import { editionSchema, reviewProposalSchema } from './review.ts'
import { savedDraftSchema } from './saved-questions.ts'
import { undoOfferSchema, undoTokenSchema } from './undo.ts'

const markSchema = z.enum(marks)
const textField = z.enum(['title', 'text', 'notToConclude', 'quote'])
const span = z.object({ from: z.nullable(z.string()), until: z.nullable(z.string()) })

/**
 * What a driver says (FR-150), as its review reads it: the metric that moves and the metric it
 * moves, by name, which way, and how its owner knows (part of how it is calculated, shown by its
 * source, or believed).
 */
export const namedMovesSchema = z.object({
  from: z.string(),
  to: z.string(),
  way: z.enum(driverWays),
  how: z.enum(driverHows),
})
export type NamedMoves = z.infer<typeof namedMovesSchema>

/** A run of text in a change. */
export const runSchema = z.union([
  z.strictObject({ t: z.enum(['same', 'add', 'del']), text: z.string() }),
  z.strictObject({
    t: z.literal('fmt'),
    text: z.string(),
    added: z.array(markSchema),
    removed: z.array(markSchema),
  }),
])
const blockShape = z.union([
  z.strictObject({ type: z.enum(['paragraph', 'quote', 'rule']) }),
  z.strictObject({ type: z.literal('heading'), level: z.number() }),
  z.strictObject({ type: z.enum(['bullet', 'number']), depth: z.number() }),
])
const listType = z.enum(['bullet', 'number'])

/** One change under its kind label (FR-224). */
export const changeBlockSchema = z.union([
  z.strictObject({
    kind: z.literal('wording'),
    field: textField,
    runs: z.array(runSchema),
    changes: z.number(),
    rewrite: z.boolean(),
  }),
  z.strictObject({
    kind: z.literal('wording'),
    field: z.literal('kind'),
    before: z.string(),
    after: z.string(),
  }),
  z.strictObject({ kind: z.enum(['added', 'removed']), field: textField, text: z.string() }),
  z.strictObject({
    kind: z.enum(['added', 'removed']),
    field: z.literal('where'),
    parts: z.array(z.string()),
  }),
  z.strictObject({
    kind: z.literal('added'),
    field: z.literal('when'),
    from: z.string(),
    until: z.nullable(z.string()),
  }),
  z.strictObject({
    kind: z.enum(['added', 'removed']),
    field: z.literal('sources'),
    url: z.nullable(z.string()),
    quote: z.nullable(z.string()),
  }),
  z.strictObject({
    kind: z.literal('formatting'),
    field: z.literal('text'),
    change: z.strictObject({ what: z.literal('list'), was: listType, now: listType }),
    items: z.array(z.string()),
  }),
  z.strictObject({
    kind: z.literal('formatting'),
    field: z.literal('text'),
    change: z.union([
      z.strictObject({
        what: z.literal('marks'),
        added: z.array(markSchema),
        removed: z.array(markSchema),
      }),
      z.strictObject({ what: z.literal('list'), was: listType, now: listType }),
      z.strictObject({ what: z.literal('block'), was: blockShape, now: blockShape }),
    ]),
    runs: z.array(runSchema),
  }),
  z.strictObject({
    kind: z.literal('link'),
    field: z.enum(['text', 'sources']),
    text: z.string(),
    before: z.nullable(z.string()),
    after: z.nullable(z.string()),
  }),
  z.strictObject({
    kind: z.literal('link'),
    field: z.literal('text'),
    mention: z.strictObject({
      target: z.string(),
      label: z.string(),
      change: z.enum(['added', 'removed']),
    }),
  }),
  z.strictObject({
    kind: z.literal('order'),
    field: z.literal('text'),
    steps: z.array(z.strictObject({ text: z.string(), from: z.nullable(z.number()) })),
    moved: z.number(),
  }),
  z.strictObject({
    kind: z.literal('dates'),
    field: z.enum(['when', 'checkDate']),
    before: span,
    after: span,
  }),
])

/** The whole difference of a suggestion, the same every time for the same versions. */
export const docDiffSchema = z.object({
  mode: z.enum(['new', 'edit', 'retire']),
  blocks: z.array(changeBlockSchema),
  counts: z.array(z.object({ kind: z.enum(changeKinds), n: z.number() })),
  unchanged: z.array(z.enum(docFields)),
  values: z.array(
    z.object({
      what: z.enum(['number', 'date', 'source']),
      field: z.union([z.enum(docFields), z.literal('quote')]),
      before: z.nullable(z.string()),
      after: z.nullable(z.string()),
    }),
  ),
  only: z.nullable(z.enum(changeKinds)),
})

/** One line of the stored Markdown in the Source view. */
export const sourceRowSchema = z.object({
  t: z.enum([' ', '-', '+']),
  line: z.string(),
  words: z.optional(z.array(z.object({ text: z.string(), changed: z.boolean() }))),
})

export const claimRowSchema = z.object({
  claim: z.string(),
  source: z.nullable(z.string()),
  verdict: z.enum(claimVerdicts),
})

/** The Ready line, with the publish rules it decides and its words. */
export const readinessSchema = z.object({
  state: z.enum(readinessStates),
  ok: z.boolean(),
  bulk: z.boolean(),
  publishable: z.boolean(),
  claimsToCheck: z.number(),
  unsourced: z.array(z.string()),
  relation: z.nullable(z.enum(clashRelations)),
  title: z.string(),
  text: z.string(),
})

/**
 * What agents say for the suggestion's own question: the answer line, the sentence, its items and
 * what it did not tell.
 */
export const answerBriefSchema = z.object({
  state: z.enum(answerStates),
  say: z.string(),
  items: z.array(z.object({ id: z.string(), title: z.string(), kind: z.enum(itemKinds) })),
  /** What it did not tell, and why; left out when it told everything. */
  notTold: z.optional(notToldSchema),
})

/** A live item agents would get in the same answer as the suggestion (FR-225), and the owner's answer. */
export const clashSchema = z.object({
  itemId: z.string(),
  title: z.string(),
  /** What the live item says, beside what the suggestion says. */
  summary: z.string(),
  relation: z.nullable(z.enum(clashRelations)),
})

/**
 * One side of a suggestion's fields as the review's Fields table compares them: the version agents
 * get now, or the suggested one. Names are resolved for the reader (the domain, the owner, what it
 * applies to); `validity.until` is the first day it no longer applies, as stored.
 */
export const reviewFieldsSchema = z.object({
  title: z.string(),
  kind: z.enum(itemKinds),
  domain: z.object({ id: z.string(), name: z.string() }),
  /** Null while nobody owns it yet, as a draft can be sent. */
  owner: z.nullable(z.object({ id: z.string(), name: z.nullable(z.string()) })),
  scope: z.array(z.string()),
  validity: span,
  reviewDate: z.nullable(z.string()),
  /** Each source: its link, or null for one with no link, whose quote says who or what says so. */
  sources: z.array(z.object({ url: z.nullable(z.string()), quote: z.nullable(z.string()) })),
  notToConclude: z.string(),
  /** What a driver says, its two metrics by name (FR-150); only a driver has it. */
  moves: z.optional(namedMovesSchema),
})
export type ReviewFields = z.infer<typeof reviewFieldsSchema>

export const reviewIdInputSchema = z.object({ id: z.string().check(z.uuid()) })

/**
 * Where a suggestion a content source's read made comes from (CON-603, CON-611): the source and
 * the tool it reads, the scope and document, the read that made it, and the document's quote. A
 * suggestion a person sent has none.
 */
export const syncedSchema = z.object({
  /** The source, its connector's id (`type`) and the tool it reads, as people say it. */
  source: z.object({ id: z.string(), name: z.string(), type: z.string(), tool: z.string() }),
  /** The scope the document is in, as the source names it (a folder). */
  scope: z.string(),
  document: z.object({ title: z.string(), link: z.string() }),
  read: z.object({ id: z.string(), at: z.string() }),
  /** At most 500 characters of the document: all the core keeps of it (CON-605). */
  quote: z.string(),
})
export type Synced = z.infer<typeof syncedSchema>

/** The review page's one read. */
export const reviewSheetSchema = z.object({
  proposal: reviewProposalSchema,
  mode: z.enum(['new', 'edit', 'retire']),
  /**
   * Who sent it, by name, and whether an AI agent or writing help wrote it with them; null when
   * a content source's read made it, which `synced` names.
   */
  from: z.nullable(z.object({ personId: z.string(), name: z.nullable(z.string()) })),
  writtenBy: z.nullable(z.enum(['agent', 'source', 'writing_help'])),
  /** The agent that sent it, by its name then (FR-420); null for anything an agent didn't send. */
  agent: z.nullable(z.string()),
  synced: z.nullable(syncedSchema),
  /** Started from a Nothing written yet card, by the card's gap. */
  gapId: z.nullable(z.string()),
  /** The reason the sender gave, if any. */
  note: z.nullable(z.string()),
  /**
   * A suggestion to archive its sender took back in the comments: who, when, and the comment's
   * words. It waits until an owner closes it or archives anyway.
   */
  withdrawn: z.nullable(
    z.object({
      commentId: z.string(),
      by: z.object({ personId: z.string(), name: z.nullable(z.string()) }),
      at: z.string(),
      quote: z.string(),
    }),
  ),
  diff: docDiffSchema,
  /**
   * The two versions the review compares: the one agents get now (null for a new item) and the
   * suggested one (null for an archive). A comment on a line or a field names them.
   */
  versions: z.object({ before: z.nullable(z.string()), after: z.nullable(z.string()) }),
  /**
   * Every field of the two versions, typed, for the Fields table: before is null for a new item,
   * after is null for an archive. Unlike `diff`, it also carries the domain and the owner.
   */
  fields: z.object({
    before: z.nullable(reviewFieldsSchema),
    after: z.nullable(reviewFieldsSchema),
  }),
  source: z.object({ before: z.string(), after: z.string(), rows: z.array(sourceRowSchema) }),
  /** The claims against the sentence copied from the source, when an agent or the assistant wrote it. */
  claims: z.nullable(z.object({ sentence: z.string(), rows: z.array(claimRowSchema) })),
  /**
   * The words of the suggested version that read like orders to a language model (NFR-024), by
   * the field they are in: the reviewer is warned of them, and nothing acts on them. Empty when
   * there are none, and for an archive.
   */
  instructionLike: z.array(z.object({ field: textField, words: z.array(z.string()) })),
  /**
   * That the suggested version speaks of a time that ended before its dates start: "This says
   * October, but its dates start on 30 December." Absent when the dates fit, when that can't be
   * told for sure, and for an archive. It informs; Publish never waits on it.
   */
  dateHint: z.optional(z.string()),
  /**
   * Values its writer added in "Applies to" that no vocabulary has yet, each with its dimension's
   * name and the other names its writer gave: publishing the suggestion publishes them too, in its
   * domain (values without figures).
   */
  newValues: z.array(
    z.object({ name: z.string(), dimension: z.string(), aliases: z.array(z.string()) }),
  ),
  clashes: z.array(clashSchema),
  /** Live items whose scope and dates overlap, for information; only a clash holds Publish. */
  overlaps: z.array(z.object({ id: z.string(), title: z.string(), kind: z.enum(itemKinds) })),
  readiness: readinessSchema,
  /** How long its change must be on screen before it counts as read, in milliseconds. */
  readMs: z.number(),
  read: z.object({ opened: z.boolean(), read: z.boolean() }),
  /** What agents say for its own question, now and with it published (no model). */
  tryIt: z.object({ question: z.string(), before: answerBriefSchema, after: answerBriefSchema }),
  reach: z.nullable(reachSchema),
  /**
   * The saved questions the person manages that answer from its item, checked against the draft
   * (FR-526): shown before Publish, never kept, and never a reason Publish waits.
   */
  saved: z.array(savedDraftSchema),
  /**
   * Whether a waiting suggestion is still written against the version agents get (stale once the
   * item has a new live version or was archived since): a stale one is returned or closed, not
   * published as it is. A decided one is current.
   */
  standing: z.enum(['current', 'stale']),
  /** Whether the person may publish it now, and why not when they may not. */
  canPublish: z.boolean(),
  whyNot: z.nullable(z.string()),
})
export type ReviewSheet = z.infer<typeof reviewSheetSchema>

export const reviewSheetsInputSchema = z.strictObject({
  ids: z.array(z.string().check(z.uuid())).check(z.minLength(1), z.maxLength(REVIEW_SHEETS_MAX)),
})
/** Each sheet asked for, in the order asked; one that went, or the person may not read, is left out. */
export const reviewSheetsSchema = z.object({ sheets: z.array(reviewSheetSchema) })

export const publishInputSchema = z.strictObject({
  id: z.string().check(z.uuid()),
  revision: z.number().check(z.int(), z.minimum(1)),
  /** How it relates to each live item it clashes with; Publish waits for every one (FR-225). */
  relations: z.optional(
    z
      .array(
        z.strictObject({
          itemId: z.string().check(z.minLength(1), z.maxLength(64)),
          relation: z.enum(clashRelations),
        }),
      )
      .check(z.maxLength(20)),
  ),
  reason: z.optional(z.string().check(z.minLength(1), z.maxLength(500))),
})
/**
 * The item's new check date, when the one it was published with had passed: a published item is
 * never due on its first day (FR-135). Null when it kept its own.
 */
export const movedCheckDateSchema = z.nullable(z.string())

export const publishResultSchema = z.object({
  proposal: reviewProposalSchema,
  edition: z.nullable(editionSchema),
  checkDate: movedCheckDateSchema,
  undo: undoOfferSchema,
})

export const returnInputSchema = z.strictObject({
  id: z.string().check(z.uuid()),
  revision: z.number().check(z.int(), z.minimum(1)),
  /** The note for the sender: it becomes the first comment of the suggestion's discussion. */
  note: z.string().check(z.trim(), z.minLength(1), z.maxLength(2000)),
  /** The note as the comment box wrote it, with its mentions; left out, the comment is its words. */
  body: z.optional(commentInputBodySchema),
})
export const returnResultSchema = z.object({
  proposal: reviewProposalSchema,
  undo: undoOfferSchema,
})

/**
 * Closes a suggestion: nothing changes. A suggestion to archive its sender took back in the
 * comments needs no reason; any other is closed with the owner's reason, kept with the decision.
 * A new item or a change closed is not published, and its sender reads the reason in their Inbox.
 */
export const closeInputSchema = z.strictObject({
  id: z.string().check(z.uuid()),
  revision: z.number().check(z.int(), z.minimum(1)),
  reason: z.optional(z.string().check(z.trim(), z.minLength(1), z.maxLength(500))),
})
export const closeResultSchema = z.object({
  proposal: reviewProposalSchema,
  undo: undoOfferSchema,
})

export const markReadInputSchema = z.strictObject({
  id: z.string().check(z.uuid()),
  /** The suggested version that was read: a read counts for it only. */
  itemVersionId: z.string().check(z.uuid()),
})

export const publishReadInputSchema = z.strictObject({
  ids: z.array(z.string().check(z.uuid())).check(z.minLength(1), z.maxLength(50)),
})
/** Why "Publish the N you've read" left one out (FR-226). */
export const publishSkipCodes = [
  'not_read',
  'needs_care',
  'not_waiting',
  'not_allowed',
  'refused',
] as const
export const publishReadResultSchema = z.object({
  published: z.array(
    z.object({
      id: z.string(),
      edition: z.nullable(z.string()),
      checkDate: movedCheckDateSchema,
    }),
  ),
  skipped: z.array(
    z.object({ id: z.string(), code: z.enum(publishSkipCodes), message: z.string() }),
  ),
  /** Takes back every one published, together; null when none was. */
  undo: z.nullable(undoOfferSchema),
})

export const undoInputSchema = z.strictObject({ token: undoTokenSchema })
export const undoResultSchema = z.object({
  /** The edition that served again what was taken back; null when nothing had been published. */
  edition: z.nullable(z.string()),
})
