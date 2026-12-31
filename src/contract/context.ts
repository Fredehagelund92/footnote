/**
 * Context on the API (docs/product.md, section 3): a context item's page, the items a person
 * opened, changes to many items at once with their skips and Undo (FR-139), restoring an earlier
 * version as a draft (FR-140), the item's related context, publishing in one step as an owner
 * (FR-137), a draft made from pasted text or a link, and what was deleted (Settings, Advanced).
 */
import * as z from 'zod/mini'
import { bulkActions, bulkRowSkipCodes } from '../domain/context-bulk.ts'
import { clashRelations } from '../domain/readiness.ts'
import { draftSchema } from '../domain/draft.ts'
import { newValuesSchema } from '../domain/values.ts'
import { itemKinds, itemSchema } from '../domain/item.ts'
import { itemChecks, itemTrusts } from '../domain/status.ts'
import { reachSchema } from './answer.ts'
import { answerBriefSchema, movedCheckDateSchema, reviewFieldsSchema } from './review-path.ts'
import { savedDraftSchema as savedQuestionDraftSchema } from './saved-questions.ts'
import { undoOfferSchema } from './undo.ts'

const isoDate = z.string().check(z.regex(/^\d{4}-\d{2}-\d{2}$/))
const personId = z.string().check(z.uuid())
const itemIdSchema = z.string().check(z.regex(/^itm_[a-z0-9]{8,16}$/))

/** The most rows one change takes: a long page of the list. */
export const ITEM_BULK_MAX = 200

/** A row of the Context list: a published item by its id, or a draft by its proposal's id. */
const rowId = z.union([itemIdSchema, z.string().check(z.uuid())])

export const itemBulkInputSchema = z.strictObject({
  action: z.enum(bulkActions),
  rows: z.array(rowId).check(z.minLength(1), z.maxLength(ITEM_BULK_MAX)),
  /** Change domain: where to. */
  areaId: z.optional(z.string().check(z.regex(/^[a-z][a-z0-9_]{1,39}$/))),
  /** Change kind: to what. `example` is no longer offered. */
  kind: z.optional(z.enum(['event', 'issue', 'note', 'guide'])),
  /** Add or change owner: who. */
  personId: z.optional(personId),
})

const bulkRowSkipSchema = z.object({
  id: z.string(),
  title: z.string(),
  code: z.enum(bulkRowSkipCodes),
  /** A few words for the line under the bar: "owned by Marketing". */
  why: z.string(),
  /** One sentence, for its tooltip. */
  message: z.string(),
})

/**
 * What a change did. Each row it could change is done or failed: a failed row is left as it was,
 * with why, to try again. `undo` takes back exactly what it did, within limits.undo_seconds.
 */
export const itemBulkResultSchema = z.object({
  done: z.array(z.string()),
  /** Publish: the drafts of `done` sent to their domain's owners as suggestions, not published. */
  sent: z.array(z.string()),
  skipped: z.array(bulkRowSkipSchema),
  failed: z.array(z.object({ id: z.string(), title: z.string(), message: z.string() })),
  /** The rows of `done` published with a check date that had passed, each with its new one. */
  checkDates: z.array(z.object({ id: z.string(), checkDate: z.string() })),
  /** Its line in the History log; null when it changed nothing. */
  change: z.nullable(z.object({ id: z.string(), summary: z.string() })),
  undo: z.nullable(undoOfferSchema),
})

/** A change to many items, as the History log in Settings, Advanced lists it. */
export const itemChangeSchema = z.object({
  id: z.string(),
  action: z.enum(['archived', 'deleted', 'moved', 'kind', 'owners', 'checked', 'published']),
  personId: z.string(),
  at: z.string(),
  summary: z.string(),
  /** The items it changed that the person may read. */
  items: z.array(z.object({ id: z.string(), title: z.string(), areaId: z.string() })),
  /** Items it changed that the audience rule hides from the person: counted, never named. */
  withheld: z.number(),
  undone: z.boolean(),
})

/** A draft someone deleted: Settings, Advanced, Deleted. */
export const deletedDraftSchema = z.object({
  id: z.string(),
  title: z.string(),
  areaId: z.nullable(z.string()),
  personId: z.nullable(z.string()),
  at: z.string(),
})

/** What a version of an item changed, as its History says it. */
export const versionKinds = [
  'published',
  'wording',
  'link',
  'dates',
  'checked',
  'moved',
  'retyped',
  'owners',
  'archived',
  // The Conflict flag set or removed, or a conflict settled with a reason (FR-220).
  'conflict',
] as const

export const itemVersionEntrySchema = z.object({
  /** The version's number; null for what changed beside the versions (archived, owners). */
  version: z.nullable(z.number()),
  kind: z.enum(versionKinds),
  personId: z.nullable(z.string()),
  on: isoDate,
  /** The field it changed, and its words before and after, for the read-only difference. */
  field: z.string(),
  before: z.string(),
  after: z.string(),
  /** Its words can come back as a draft (Restore as a draft): a version that changed the words. */
  restorable: z.boolean(),
  /**
   * The agent that sent the suggestion this version published, by its name then, and the person
   * it sent it for (FR-420); absent for a version no agent suggested.
   */
  agent: z.optional(z.object({ name: z.string(), personId: z.string() })),
  /**
   * When this version was published under an owner's policy, without a review round (FR-421): the
   * decision, whether it was undone, and whether the signed-in person may undo it now (an owner of
   * the domain or an admin, while this version is live). `personId` is the owner who set it.
   */
  policy: z.optional(
    z.object({ decisionId: z.string(), undone: z.boolean(), undoable: z.boolean() }),
  ),
})

/** A context item's page: the item as published, what its list row reads, and its history. */
export const itemPageSchema = z.object({
  item: itemSchema,
  lastChecked: z.nullable(z.object({ on: isoDate, personId: z.string() })),
  trust: z.enum(itemTrusts),
  check: z.nullable(z.enum(itemChecks)),
  chips: z.array(z.string()),
  /** Its own owners, besides its domain's; empty when its domain's owners answer for it. */
  owners: z.array(z.string()),
  /** Newest first. */
  history: z.array(itemVersionEntrySchema),
  /** Whether the person may change it: an owner of its domain or an admin. */
  canChange: z.boolean(),
  /**
   * The live items it is in a conflict with, either way round (FR-220): agents get both with the
   * Conflict state. Only items the person may read.
   */
  conflicts: z.array(z.string()),
  /**
   * The same conflicts as the item's warning says them, in the same order: the pair's address
   * (holder first, as the conflict view reads it), whether the person may settle it one way or
   * another, and how many agent questions got both as a Conflict in the last 7 days. With these
   * the warning needs no read of the pair.
   */
  pairs: z.array(
    z.object({
      key: z.string(),
      otherId: z.string(),
      canSettle: z.boolean(),
      asked: z.number().check(z.int(), z.minimum(0)),
    }),
  ),
})

export const restoreAsDraftInputSchema = z.strictObject({
  id: itemIdSchema,
  version: z.number().check(z.int(), z.minimum(1)),
})
export const restoredDraftSchema = z.object({ proposalId: z.string() })

/** Two versions of an item to compare, by their numbers: `from` the earlier one shown as before. */
export const compareVersionsInputSchema = z.strictObject({
  id: itemIdSchema,
  from: z.number().check(z.int(), z.minimum(1)),
  to: z.number().check(z.int(), z.minimum(1)),
})

/**
 * Two versions of an item as History compares them, the way the review compares a suggestion:
 * every field of each, typed, and the stored text of each, mentions as the app's tokens.
 */
export const versionPairSchema = z.object({
  fields: z.object({ before: reviewFieldsSchema, after: reviewFieldsSchema }),
  source: z.object({ before: z.string(), after: z.string() }),
})

/** Context related to an item or a definition, as agents follow it one step, for people. */
export const relatedNodeSchema = z.object({
  /** A `term` is a term written in Definitions, by `term:<id>`. */
  type: z.enum(['item', 'metric', 'dimension', 'dimension_value', 'area', 'term', 'other']),
  id: z.string(),
  label: z.string(),
  /**
   * How it relates: mentions, mentioned_by, applies_to, replaces, replaced_by, conflicts_with.
   */
  relation: z.string(),
  status: z.string(),
  kind: z.optional(z.enum(itemKinds)),
  /** The domain it belongs to: an item's, or a metric's or a dimension's when it has one. */
  areaId: z.optional(z.string()),
})
export const relatedSchema = z.object({
  /** The domain of the item or the definition the links start from, when it has one. */
  areaId: z.optional(z.string()),
  nodes: z.array(relatedNodeSchema),
  /** Neighbours the person may not see: counted, never named. */
  withheld: z.number(),
})

/** A synced definition whose related context is read: a metric or a dimension, by its key. */
export const definitionRelatedInputSchema = z.strictObject({
  key: z.string().check(z.regex(/^(?:metric|dim):[a-z0-9_]+$/)),
})

/**
 * Publish in one step (FR-137): an owner of the draft's domain, or an admin, publishes it at once;
 * anyone else sends it to the domain's owners as a suggestion.
 */
export const publishItemInputSchema = z.strictObject({
  draft: draftSchema,
  /** Values the writer added in "Applies to" that the vocabulary has no term for yet. */
  newValues: z.optional(newValuesSchema),
  /** The item it changes; left out for a new item. */
  itemId: z.optional(itemIdSchema),
  /**
   * The version of the item the writer started from, as its page read it; sent with `itemId`. A
   * change refuses once someone has published other words since then (a check alone is not that),
   * so an older view never removes a newer change.
   */
  version: z.optional(z.number().check(z.int(), z.minimum(1))),
  /**
   * The draft it finishes, or the person's suggestion an owner returned: it takes these words and
   * is sent as itself, instead of a new suggestion beside it. Its item, when it changes one, is its
   * own. An owner of its domain or an admin publishes a draft someone else wrote as itself, or a
   * suggestion waiting for their review with their edits (Edit then publish); it keeps its writer.
   */
  draftId: z.optional(z.string().check(z.uuid())),
  /** What is wrong with the current version, for a suggested change. */
  reason: z.optional(z.string().check(z.maxLength(500))),
  /**
   * The gap it was written for, from a Nothing written yet card (FR-609), which the person must manage: once
   * it is published, by the person or by an owner after them, the gap is covered and its card
   * leaves the Inbox.
   */
  gapId: z.optional(z.string().check(z.uuid())),
  /**
   * How it relates to each live item it clashes with, as the owner said in the editor: an owner's
   * publish waits for every one (FR-225), as Publish in the review does. An answer for an item it
   * does not clash with is left out.
   */
  relations: z.optional(
    z
      .array(
        z.strictObject({
          itemId: itemIdSchema,
          relation: z.enum(clashRelations),
        }),
      )
      .check(z.maxLength(20)),
  ),
})
export const publishItemResultSchema = z.union([
  z.object({
    published: z.literal(true),
    itemId: z.string(),
    proposalId: z.string(),
    edition: z.nullable(z.string()),
    checkDate: movedCheckDateSchema,
    undo: undoOfferSchema,
  }),
  z.object({
    published: z.literal(false),
    proposalId: z.string(),
    /** The owners it waits for. */
    ownerIds: z.array(z.string()),
  }),
])

/**
 * Save as draft (FR-139): the words kept as the person's own draft, which only they read and agents
 * never get, to finish later. A new item, a change to the published item named, or a draft of theirs
 * saved again.
 */
/** The words a new draft is kept from: a new item, or a change to a published one. */
export const newDraftShape = {
  draft: draftSchema,
  /** Values the writer added in "Applies to" that the vocabulary has no term for yet. */
  newValues: z.optional(newValuesSchema),
  /** The published item it changes; left out for a new item. */
  itemId: z.optional(itemIdSchema),
  /** The version of the item the words were written from, sent with `itemId`. */
  version: z.optional(z.number().check(z.int(), z.minimum(1))),
  /** What is wrong with the current version, for a change. */
  reason: z.optional(z.string().check(z.maxLength(500))),
  /** The gap it was written for, from a Nothing written yet card: the card shows the draft as its own. */
  gapId: z.optional(z.string().check(z.uuid())),
}
export const saveDraftInputSchema = z
  .strictObject({
    ...newDraftShape,
    /** The person's own draft these words replace. */
    draftId: z.optional(z.string().check(z.uuid())),
    /**
     * With `draftId`, the revision of the draft the words were written from: once their agent
     * changed it since, nothing is saved (409, with the draft as it is now).
     */
    revision: z.optional(z.number().check(z.int(), z.minimum(1))),
  })
  .check(
    z.refine((input) => input.draftId === undefined || input.revision !== undefined, {
      message: 'A draft saved again names the revision it was written from.',
      path: ['revision'],
    }),
  )
export const savedDraftSchema = z.object({ proposalId: z.string(), revision: z.number() })

/**
 * The editor's Try it: the words being written, kept nowhere, with a question in words or none for
 * the draft's own topic. What agents get today and with it published, as the review reads it.
 */
export const tryDraftInputSchema = z.strictObject({
  draft: draftSchema,
  newValues: z.optional(newValuesSchema),
  /** The published item it changes; left out for a new item. */
  itemId: z.optional(itemIdSchema),
  /** A question in words; left out, the draft's own topic is asked, as the review asks it. */
  question: z.optional(z.string().check(z.minLength(1), z.maxLength(2000))),
})
export type TryDraftInput = z.infer<typeof tryDraftInputSchema>
/**
 * One side of Try it: the answer line, the sentence that says what applies, and the items agents
 * get, each with the words they read first, as the answer engine hands them over.
 */
const triedSideSchema = z.object({
  ...answerBriefSchema.shape,
  items: z.array(
    z.object({ id: z.string(), title: z.string(), kind: z.enum(itemKinds), summary: z.string() }),
  ),
})
/**
 * What the answer engine hands agents for the question, today and with the draft published (no
 * model), how many questions agents asked this week would get the draft (FR-614), and the saved
 * questions the person manages whose answer the draft touches (FR-526). Shown only, never kept.
 */
export const draftTrySchema = z.object({
  /** The draft's topic as people say it ("Orders in Spain"), or the question as it was asked. */
  question: z.string(),
  before: triedSideSchema,
  after: triedSideSchema,
  reach: z.nullable(reachSchema),
  saved: z.array(savedQuestionDraftSchema),
})
export type DraftTry = z.infer<typeof draftTrySchema>

/**
 * Someone who left with drafts they never sent (FR-139): counted for an admin, who may delete them
 * without reading them. Their words are theirs alone.
 */
export const leftDraftsSchema = z.object({
  personId: z.string(),
  name: z.string(),
  drafts: z.number(),
})
export const clearLeftDraftsInputSchema = z.strictObject({ personId: z.string().check(z.uuid()) })
export const clearedDraftsSchema = z.object({ deleted: z.number() })

/** A draft made from pasted text or a link, with no model: every field it could read filled in. */
export const draftFromTextInputSchema = z.strictObject({
  text: z.string().check(z.minLength(1), z.maxLength(20_000)),
})
export const draftFromTextSchema = z.object({
  draft: draftSchema,
  /** The fields it guessed, for the writer to check: "dates", "kind". */
  unsure: z.array(z.string()),
})

export type ItemBulkInput = z.infer<typeof itemBulkInputSchema>
export type ItemBulkResult = z.infer<typeof itemBulkResultSchema>
export type ItemChange = z.infer<typeof itemChangeSchema>
export type DeletedDraft = z.infer<typeof deletedDraftSchema>
export type ItemVersionEntry = z.infer<typeof itemVersionEntrySchema>
export type ItemPage = z.infer<typeof itemPageSchema>
export type VersionPair = z.infer<typeof versionPairSchema>
export type RelatedContext = z.infer<typeof relatedSchema>
export type PublishItemResult = z.infer<typeof publishItemResultSchema>
export type DraftFromText = z.infer<typeof draftFromTextSchema>
export type SavedDraft = z.infer<typeof savedDraftSchema>
export type LeftDrafts = z.infer<typeof leftDraftsSchema>
