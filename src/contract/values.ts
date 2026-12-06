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

/**
 * A page of a dimension's values, as its page lists them (`vocabulary.valuePage`): the values the
 * words find, ranked as "Applies to" ranks them; with no words, the values context names, most
 * named first, or the rest, A to Z. The whole list is never sent, whatever its size.
 */
export const valuePageInputSchema = z.strictObject({
  /** The dimension, by key: `dim:campaign`. */
  dimension: z.string().check(z.regex(/^dim:[a-z0-9_]+$/)),
  /** Each word starts a word of a value's name, another name of it or its code in your data. */
  q: z._default(z.string().check(z.maxLength(200)), ''),
  /** With no words: `named`, the values context names, or `rest`, the ones no item names. */
  list: z._default(z.enum(['named', 'rest']), 'named'),
  /** Where the page starts, from the last page's `nextCursor`. */
  cursor: z.optional(z.string().check(z.regex(/^\d{1,6}$/))),
  limit: z.optional(z.number().check(z.int(), z.minimum(1), z.maximum(50))),
})

export const valuePageSchema = z.object({
  values: z.array(
    z.object({
      key: z.string(),
      name: z.string(),
      aliases: z.array(z.string()),
      writtenAs: z.array(z.string()),
      /** The live context items that apply to it, that the person may read. */
      items: z.number().check(z.int(), z.minimum(0)),
      /** The other name the words found it by, when not its name. */
      alias: z.nullable(z.string()),
      /** The code in your data the words found it by, when not a name. */
      code: z.nullable(z.string()),
    }),
  ),
  /** How many values the words find, or the list holds. */
  count: z.number().check(z.int(), z.minimum(0)),
  /** Every live value of the dimension. */
  total: z.number().check(z.int(), z.minimum(0)),
  nextCursor: z.nullable(z.string()),
  /**
   * When the words find nothing: the words a near miss probably meant ("Norway Black" for "norwy
   * black"), and how many values they find. Null otherwise.
   */
  didYouMean: z.nullable(
    z.object({ q: z.string(), count: z.number().check(z.int(), z.minimum(1)) }),
  ),
})

/**
 * The values of a dimension, live or waiting, that hold a word or a code of the values given, or
 * their keys (`vocabulary.heldValues`): what a value being written may not repeat, said at the
 * word before it is sent, as adding it would refuse it.
 */
export const heldValuesInputSchema = z.strictObject({
  /** The dimension, by key: `dim:market`. */
  dimension: z.string().check(z.regex(/^dim:[a-z0-9_]+$/)),
  values: z
    .array(
      z.strictObject({
        name: z.string().check(z.maxLength(valueLimits.name)),
        aliases: z._default(
          z
            .array(z.string().check(z.maxLength(valueLimits.name)))
            .check(z.maxLength(valueLimits.aliases)),
          [],
        ),
        writtenAs: z._default(
          z
            .array(z.string().check(z.maxLength(valueLimits.name)))
            .check(z.maxLength(valueLimits.writtenAs)),
          [],
        ),
      }),
    )
    .check(z.maxLength(valueLimits.perRequest)),
})

export const heldValuesSchema = z.object({
  values: z.array(
    z.object({
      key: z.string(),
      name: z.string(),
      /** Its name and its other names. */
      words: z.array(z.string()),
      codes: z.array(z.string()),
      /** It waits for an owner. */
      waiting: z.boolean(),
    }),
  ),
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
export type ValuePageInput = z.input<typeof valuePageInputSchema>
export type ValuePage = z.infer<typeof valuePageSchema>
export type HeldValuesInput = z.input<typeof heldValuesInputSchema>
export type HeldValues = z.infer<typeof heldValuesSchema>
