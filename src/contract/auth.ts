import * as z from 'zod/mini'
import { areaSchema, personSchema } from '../domain/item.ts'
import { PERSON_NAME_MAX, WORKSPACE_NAME_MAX } from './limits.ts'

export const globalRoleSchema = z.enum(['administrator'])
export const areaRoleSchema = z.enum(['owner'])
export const assignmentSchema = z.object({ areaId: z.string(), role: areaRoleSchema })
export const permissionsSchema = z.object({
  roles: z.array(globalRoleSchema),
  assignments: z.array(assignmentSchema),
})
export const meSchema = z.extend(personSchema, { permissions: permissionsSchema })
/**
 * The signed-in person's session, with the label naming this install (FOOTNOTE_PROFILE_LABEL) for
 * the header, null when none is set, and whether an AI model is connected: without one
 * (MODELS=mock), Ask's answers list what is written, and Ask says so.
 */
export const sessionSchema = z.object({
  person: meSchema,
  csrfToken: z.string(),
  profileLabel: z.nullable(z.string()),
  modelConnected: z.boolean(),
})
/**
 * Someone the local sign-in offers (the dev identity connector), with the roles they hold now and
 * the domains those roles are in, so a person chooses whom to be by what they may do.
 */
export const signInPersonSchema = z.object({
  email: z.string(),
  name: z.string(),
  initials: z.string(),
  roles: z.array(globalRoleSchema),
  assignments: z.array(
    z.object({
      role: areaRoleSchema,
      area: z.pick(areaSchema, { id: true, name: true, label: true }),
    }),
  ),
})
export const roleInputSchema = z.object({ personId: z.uuid(), role: globalRoleSchema })
export const assignmentInputSchema = z.extend(roleInputSchema, {
  areaId: z.string().check(z.regex(/^[a-z][a-z0-9_]{1,39}$/)),
  role: areaRoleSchema,
})
/** One change of a batch: give or remove a role across Footnote, or a role in one area. */
const op = z.enum(['grant', 'revoke'])
export const grantChangeSchema = z.union([
  z.strictObject({ op, personId: z.uuid(), role: globalRoleSchema }),
  z.strictObject({
    op,
    personId: z.uuid(),
    areaId: assignmentInputSchema.shape.areaId,
    role: areaRoleSchema,
  }),
])
/** The most changes one step may make; a whole domain's team, or a bulk change, fits well. */
export const GRANT_BATCH_MAX = 200

/**
 * Why a step that would leave a domain without an owner is refused, and what to do instead
 * (FR-804): a domain that has owners keeps at least one.
 */
export const lastOwnerMessage = (area: string) =>
  `${area} must keep at least one owner. Make someone else an owner first, or in the same step, then remove this one.`
export const grantsAppliedSchema = z.object({
  /** Shared by the history entries of this step. */
  batchId: z.string(),
  /** Each change as asked, in the same order, and whether it changed anything. */
  changes: z.array(
    z.union([
      z.object({
        op,
        personId: z.string(),
        role: globalRoleSchema,
        changed: z.boolean(),
      }),
      z.object({
        op,
        personId: z.string(),
        areaId: z.string(),
        role: areaRoleSchema,
        changed: z.boolean(),
      }),
    ]),
  ),
})
export type Permissions = z.infer<typeof permissionsSchema>
/** A session as a sign-in answers with it: who is signed in, and the token their changes carry. */
export type SignedIn = z.infer<typeof sessionSchema>
export type Principal = z.infer<typeof meSchema>
export type SignInPerson = z.infer<typeof signInPersonSchema>
export type RoleInput = z.infer<typeof roleInputSchema>
export type AssignmentInput = z.infer<typeof assignmentInputSchema>
export type GrantChange = z.infer<typeof grantChangeSchema>
export type GrantsApplied = z.infer<typeof grantsAppliedSchema>
/**
 * How this workspace signs people in (FOOTNOTE_AUTH, FR-416): with the company's OpenID Connect
 * provider, or the picker (`dev` locally, `demo` for demos). For `oidc`, the provider's name for
 * the button and the address that starts a sign-in (add `returnTo` with a path of the web app).
 * The sign-in page reads it first, so it also says whether this install is the invented demo
 * (`demo` sign-in, or the demo loaded) and the label naming it (FOOTNOTE_PROFILE_LABEL), null when none
 * is set.
 */
export const signInMethodSchema = z.object({
  method: z.enum(['dev', 'demo', 'oidc']),
  name: z.nullable(z.string()),
  start: z.nullable(z.string()),
  demo: z.boolean(),
  /**
   * Whether agents and Ask are told drivers here (FOOTNOTE_LAB_DRIVERS, on for the demo, never in
   * production): what the pages say of drivers and agents follows it.
   */
  drivers: z.boolean(),
  profileLabel: z.nullable(z.string()),
  /**
   * Whether the picker has nobody to offer yet: a workspace on its own data, before anyone is in
   * it. The sign-in page then asks the first person who they are (`auth.setUp`). Never on the
   * demo, with a list of people the host gave, or with a company's provider.
   */
  first: z.boolean(),
})
export type SignInMethod = z.infer<typeof signInMethodSchema>

const oneLine = (max: number) =>
  z.string().check(
    z.minLength(1),
    z.maxLength(max),
    z.regex(/^\S(?:.*\S)?$/, 'One line with no space at either end'),
    // eslint-disable-next-line no-control-regex
    z.regex(/^[^\u0000-\u001f\u007f]*$/, 'Text only, with no line break'),
  )
/**
 * Who the first person of a workspace is, and what the workspace is called (FR-416): the picker
 * of an install on its own data asks once, and makes them its admin.
 */
export const firstPersonSchema = z.strictObject({
  name: oneLine(PERSON_NAME_MAX),
  email: z.email(),
  workspace: oneLine(WORKSPACE_NAME_MAX),
})
export type FirstPersonInput = z.infer<typeof firstPersonSchema>
/** Why the first screen is refused once somebody is in the workspace. */
export const alreadySetUp = 'Someone has set this workspace up already. Sign in instead.'
