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

export type AddValues = z.infer<typeof addValuesSchema>
export type WaitingValues = z.infer<typeof waitingValuesSchema>
export type DecideValues = z.infer<typeof decideValuesSchema>
export type DecideValuesResult = z.infer<typeof decideValuesResultSchema>
export type AddValuesResult = z.infer<typeof addValuesResultSchema>
export type WrittenValueInput = z.input<typeof writtenValueSchema>
