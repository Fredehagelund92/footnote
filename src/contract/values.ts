/**
 * The values of a dimension people add in Definitions (values without figures, V1): one at a time
 * or as a pasted list. An owner of the dimension's domain, or an admin, publishes them at once; a
 * value anyone else adds waits for an owner on the Names card (FR-125, FR-141). See
 * `src/domain/values.ts`.
 */
import * as z from 'zod/mini'
import { valueLimits } from '../domain/values.ts'

const text = z.string().check(z.trim(), z.minLength(1), z.maxLength(valueLimits.name))

export const writtenValueSchema = z.strictObject({
  name: text,
  /** Other names people say for it ("Norge"). */
  aliases: z._default(z.array(text).check(z.maxLength(valueLimits.aliases)), []),
  /** How the data writes it ("NO"), as an agent's filter passes it. */
  writtenAs: z._default(z.array(text).check(z.maxLength(valueLimits.writtenAs)), []),
})

export const addValuesSchema = z.strictObject({
  /** The dimension, by key: `dim:market`. */
  dimension: z.string().check(z.regex(/^dim:[a-z0-9_]+$/)),
  values: z.array(writtenValueSchema).check(z.minLength(1), z.maxLength(valueLimits.perRequest)),
})

export const addValuesResultSchema = z.object({
  /** Published now, by an owner or an admin, or waiting for an owner on the Names card. */
  outcome: z.enum(['published', 'waiting']),
  /** The values added, by key, in the order given. */
  values: z.array(z.object({ key: z.string(), name: z.string() })),
  /** The edition that made them live; null while they wait. */
  edition: z.nullable(z.string()),
})

/** A dimension's values that wait for an owner, as its page lists them (`vocabulary.waitingValues`). */
export const waitingValuesInputSchema = z.strictObject({
  /** The dimension, by key: `dim:market`. */
  dimension: z.string().check(z.regex(/^dim:[a-z0-9_]+$/)),
})

export const waitingValuesSchema = z.object({
  /**
   * The values that wait, by name: the ones the person added, and the ones the person may publish
   * as an owner of the dimension's domain or an admin. Nobody else sees them.
   */
  values: z.array(
    z.object({
      /** The suggestion, by id: `vocabulary.decideValues` publishes it or leaves it out. */
      id: z.string(),
      key: z.string(),
      name: z.string(),
      aliases: z.array(z.string()),
      writtenAs: z.array(z.string()),
      by: z.object({ personId: z.string(), name: z.nullable(z.string()) }),
      at: z.string(),
      /** The person added it. */
      mine: z.boolean(),
      /** The person may publish it, or leave it out. */
      decides: z.boolean(),
    }),
  ),
})

/** Waiting values a person publishes or leaves out on the dimension's page, by suggestion. */
export const decideValuesSchema = z
  .strictObject({
    accept: z.array(z.string().check(z.uuid())).check(z.maxLength(valueLimits.perRequest)),
    leaveOut: z.array(z.string().check(z.uuid())).check(z.maxLength(valueLimits.perRequest)),
  })
  .check(
    z.refine(
      (input) => input.accept.length + input.leaveOut.length > 0,
      'Choose a value to publish or to leave out.',
    ),
  )

export const decideValuesResultSchema = z.object({
  /** The edition that made the published ones live; null when none was published. */
  edition: z.nullable(z.string()),
  accepted: z.number(),
  leftOut: z.number(),
})

const valueKey = z.string().check(z.regex(/^val:[a-z0-9_]+\/[a-z0-9_]+$/))

/**
 * A value changed by whoever publishes it, an owner of its domain or an admin: a live one, by key,
 * is published at once as a new version of it, keeping its key; a waiting one, by suggestion, is
 * changed where it waits, to be published after (the Names card's Edit).
 */
export const changeValueSchema = z
  .strictObject({
    /** A live value, by key: `val:channel/email`. */
    key: z.optional(valueKey),
    /** A value that waits for an owner, by its suggestion. */
    suggestion: z.optional(z.string().check(z.uuid())),
    ...writtenValueSchema.shape,
  })
  .check(
    z.refine(
      (input) => (input.key === undefined) !== (input.suggestion === undefined),
      'Name the value: a live one by key, or a waiting one by its suggestion.',
    ),
  )

export const changeValueResultSchema = z.object({
  /** Published now, or changed where it waits for an owner. */
  outcome: z.enum(['published', 'changed']),
  value: z.object({ key: z.string(), name: z.string() }),
  /** The edition that made the change live; null for a value that waits. */
  edition: z.nullable(z.string()),
})

/**
 * One live value merged into another of the same dimension, by an owner or an admin: its name,
 * other names and codes become the other's other names and codes, the context items that apply to
 * it apply to the other, and it is gone, all in one edition.
 */
export const mergeValuesSchema = z
  .strictObject({
    /** The value that goes, by key: `val:channel/newsletter`. */
    value: valueKey,
    /** The value it becomes part of, by key: `val:channel/email`. */
    into: valueKey,
  })
  .check(z.refine((input) => input.value !== input.into, 'Choose another value to merge it into.'))

export const mergeValuesResultSchema = z.object({
  into: z.object({ key: z.string(), name: z.string() }),
  /** The context items that moved to it. */
  items: z.number(),
  edition: z.string(),
})

export type AddValues = z.infer<typeof addValuesSchema>
export type ChangeValue = z.infer<typeof changeValueSchema>
export type ChangeValueInput = z.input<typeof changeValueSchema>
export type ChangeValueResult = z.infer<typeof changeValueResultSchema>
export type MergeValues = z.infer<typeof mergeValuesSchema>
export type MergeValuesResult = z.infer<typeof mergeValuesResultSchema>
export type WaitingValues = z.infer<typeof waitingValuesSchema>
export type DecideValues = z.infer<typeof decideValuesSchema>
export type DecideValuesResult = z.infer<typeof decideValuesResultSchema>
export type AddValuesResult = z.infer<typeof addValuesResultSchema>
export type WrittenValueInput = z.input<typeof writtenValueSchema>
