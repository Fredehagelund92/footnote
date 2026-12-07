import * as z from 'zod/mini'
import { itemSchema, creationChannels, movesSchema } from './item.ts'
import { dateWindowSchema, calendarDateSchema } from './validity.ts'
import { mentionSchema, mentionsInFields, parseMentions } from './mentions.ts'
import { contentDigest } from './canonical.ts'
import { limits } from './proposal-rules.ts'

const text = (max: number) =>
  z.string().check(z.refine((value) => value.trim().length > 0 && [...value].length <= max))
const metricKey = z.string().check(z.regex(/^(metric|group):[a-z0-9_]+$/))
const dimensionKey = z.string().check(z.regex(/^dim:[a-z0-9_]+$/))
const valueScope = z
  .object({
    dimension: dimensionKey,
    value: z.string().check(z.regex(/^val:[a-z0-9_]+\/[a-z0-9_]+$/)),
  })
  .check(
    z.refine(
      (row) => row.value.split('/')[0] === `val:${row.dimension.slice(4)}`,
      'Value must belong to its dimension',
    ),
  )

/**
 * One source (FR-116). A link, a sentence copied from it and the day it was read. Or, for what is
 * written nowhere a link opens (a decision, a rule someone set, what a person knows), no link:
 * `url` is null and `quote` is one line that says who or what says so, with the day it was written.
 */
export const evidenceEntrySchema = z.object({
  url: z.nullable(z.string().check(z.url(), z.regex(/^https?:\/\//), z.maxLength(limits.url))),
  quote: text(limits.quote),
  date: calendarDateSchema,
})

/** Governed version content, separate from the library projection and mutable source flags. */
export const itemVersionSchema = z
  .strictObject({
    kind: itemSchema.shape.kind,
    areaId: text(limits.areaId),
    title: text(limits.title),
    summary: z.string().check(z.refine((value) => [...value].length <= limits.summary)),
    body: z.optional(z.string().check(z.refine((value) => [...value].length <= limits.body))),
    summaryMarkup: z.optional(z.string()),
    bodyMarkup: z.optional(z.string()),
    mentions: z.array(mentionSchema).check(z.maxLength(limits.mentions)),
    /**
     * `dimensions` names a dimension with any value ("market: any value", FR-126): the item applies
     * whenever a question names that dimension or one of its values, and never when it names neither.
     */
    scope: z.object({
      metrics: z.array(metricKey),
      dimensions: z._default(z.array(dimensionKey), []),
      dimensionValues: z.array(valueScope),
    }),
    validity: dateWindowSchema,
    reviewDate: z.nullable(calendarDateSchema),
    /** At least one, but on a suggestion sent from a question link (below). */
    evidence: z.array(evidenceEntrySchema),
    references: z.array(text(limits.reference)),
    changeMarks: z.record(z.string(), text(limits.reference)),
    claimLevel: itemSchema.shape.claimLevel,
    claimAuthority: z.optional(text(limits.claimAuthority)),
    claimQuote: z.optional(text(limits.claimQuote)),
    riskLevel: itemSchema.shape.riskLevel,
    audience: z.object({ kind: z.literal('everyone') }),
    ownerId: text(limits.ownerId),
    /** Who proposed it; null for a version a content source's read made (CON-603). */
    proposerId: z.nullable(text(limits.ownerId)),
    createdVia: z.enum(creationChannels),
    notToConclude: text(limits.notToConclude),
    replaces: z.array(z.string().check(z.regex(/^itm_[a-z0-9]{8,16}$/))),
    conflicts: z.array(z.string().check(z.regex(/^itm_[a-z0-9]{8,16}$/))),
    /**
     * What a driver says (FR-150): its two metrics live here, never in its scope, so a question
     * never matches a driver as context. Its scope holds only the place it holds in.
     */
    moves: z.optional(movesSchema),
  })
  .check(
    z.refine(
      (value) =>
        value.kind === 'driver' ||
        value.scope.metrics.length +
          value.scope.dimensions.length +
          value.scope.dimensionValues.length >
          0,
      'An item needs scope; mentions do not count',
    ),
    z.refine((value) => (value.kind === 'driver') === (value.moves !== undefined), {
      message: 'A driver says which metric moves which, and only a driver does',
      path: ['moves'],
    }),
    z.refine((value) => value.moves === undefined || value.moves.from !== value.moves.to, {
      message: 'A driver names two different metrics',
      path: ['moves'],
    }),
    z.refine((value) => value.kind !== 'driver' || value.scope.metrics.length === 0, {
      message: 'A driver names its metrics in what it moves, not in where it applies',
      path: ['scope'],
    }),
    // A driver is a claim that does not end by itself: it always has a check date, even with an
    // end date, and it cannot be switched off (FR-127, FR-150).
    z.refine((value) => value.kind !== 'driver' || value.reviewDate !== null, {
      message: 'A driver always has a check date',
      path: ['reviewDate'],
    }),
    z.refine(
      (value) =>
        !value.scope.dimensionValues.some((row) => value.scope.dimensions.includes(row.dimension)),
      'A dimension with any value cannot also list its values',
    ),
    z.refine(
      (value) => (value.createdVia === 'source') === (value.proposerId === null),
      'A version has a proposer unless a content source made it',
    ),
    // The person who knows what happened often has no link to where it is written: a suggestion
    // from the question page may come without a source, and its owner adds or confirms one before
    // it is published (publishable, below). A driver is its owner's claim, and its summary says
    // why they believe it: it needs no source (FR-150).
    z.refine(
      (value) =>
        value.evidence.length > 0 || value.createdVia === 'question' || value.kind === 'driver',
      { message: 'An item needs at least one source', path: ['evidence'] },
    ),
    z.refine(
      (value) => value.validity.end !== null || value.reviewDate !== null,
      'An open-ended item needs a review date',
    ),
    z.refine(
      (value) =>
        value.claimLevel === 'effect_stated'
          ? value.claimAuthority !== undefined && value.claimQuote !== undefined
          : value.claimAuthority === undefined && value.claimQuote === undefined,
      'An effect claim needs an authority and quote',
    ),
    z.refine(
      (value) =>
        [
          value.scope.metrics,
          value.scope.dimensions,
          value.scope.dimensionValues.map((row) => row.value),
          value.references,
          value.replaces,
          value.conflicts,
        ].every((keys) => new Set(keys).size === keys.length),
      'Duplicate references are not allowed',
    ),
    z.refine(
      (value) =>
        Object.keys(value.changeMarks).every((key) => value.references.includes(key)) &&
        value.references.every((key) => Object.hasOwn(value.changeMarks, key)),
      'Each reference needs its reviewed change mark',
    ),
    z.refine(
      (value) =>
        (['summary', 'body'] as const).every((field) => {
          const markup = field === 'summary' ? value.summaryMarkup : value.bodyMarkup
          if (markup === undefined) return true
          const parsed = parseMentions(markup)
          return parsed.errors.length === 0 && parsed.text === value[field]
        }),
      'Mention markup must be valid and equal its plain text',
    ),
    z.refine((value) => {
      const parsed = mentionsInFields(value)
      return (
        parsed.length === value.mentions.length &&
        parsed.every((mention, index) => {
          const row = value.mentions[index]!
          return (
            mention.field === row.field &&
            mention.position === row.position &&
            mention.target === row.target &&
            mention.label === row.label
          )
        })
      )
    }, 'Mention rows must match the markup in field order'),
    z.refine(
      (value) =>
        [
          value.title,
          value.notToConclude,
          value.claimAuthority ?? '',
          value.claimQuote ?? '',
          ...value.evidence.map((row) => row.quote),
        ].every((field) => parseMentions(field).mentions.length === 0),
      'Mentions are only allowed in summary and body',
    ),
  )
export type ItemVersion = z.infer<typeof itemVersionSchema>

/**
 * Whether a version may be published: only with a source, but a driver, which needs none
 * (FR-150). A version without one, sent from a question link, waits until its owner adds or
 * confirms one.
 */
export const publishable = (version: Pick<ItemVersion, 'evidence' | 'kind'>) =>
  version.kind === 'driver' || version.evidence.length > 0

/**
 * What a version's two digests are taken over: `content` is all of it, with its lists in a
 * stable order; `core` leaves out the review date and change marks, which a recheck (CON-211)
 * moves. Two versions have the same digest exactly when these are the same canonical JSON.
 */
export function itemVersionDigestInput(input: ItemVersion): { content: unknown; core: unknown } {
  const parsed = itemVersionSchema.parse(input)
  const value = {
    ...parsed,
    references: [...parsed.references].sort(),
    scope: {
      metrics: [...parsed.scope.metrics].sort(),
      dimensions: [...parsed.scope.dimensions].sort(),
      dimensionValues: [...parsed.scope.dimensionValues].sort((a, b) =>
        a.value < b.value ? -1 : a.value > b.value ? 1 : 0,
      ),
    },
    replaces: [...parsed.replaces].sort(),
    conflicts: [...parsed.conflicts].sort(),
  }
  const { reviewDate: _review, changeMarks: _marks, ...core } = value
  const defined = (fields: object) =>
    Object.fromEntries(Object.entries(fields).filter(([, field]) => field !== undefined))
  return { content: defined(value), core: defined(core) }
}

export function itemVersionDigests(input: ItemVersion): Promise<{ content: string; core: string }> {
  const { content, core } = itemVersionDigestInput(input)
  return Promise.all([contentDigest(content), contentDigest(core)]).then(([content, core]) => ({
    content,
    core,
  }))
}

/** The schema of an item file as written: a field with a default, such as `scope.dimensions`, may be left out. */
export function itemJsonSchema() {
  return z.toJSONSchema(itemVersionSchema, { io: 'input' })
}
