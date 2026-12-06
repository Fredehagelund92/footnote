/**
 * The context item model, following docs/requirements.md section 4.1 ("Item" and "Item version").
 * Pure definitions: no input or output, no React. The server will import this same file later,
 * so the web app, the API and the published JSON Schema (FR-124) share one definition.
 *
 * `zod/mini` keeps the browser bundle small. The web app validates URL search params with it,
 * and fixtures are validated against it in tests.
 */
import * as z from 'zod/mini'
import { limits } from './proposal-rules.ts'

/**
 * The kinds of item (requirements, section 2.1 "Kind"). An `event` is a standing fact: it starts
 * on a date and usually has no end. An `issue` is temporary: while it lasts it is a live warning,
 * and once it ends it is history, delivered only for questions about its own period. A `driver`
 * says what moves a metric, as its owner's dated claim (FR-150): it is never matched as context,
 * and no agent is told one until a test shows it gives better answers.
 */
export const itemKinds = ['note', 'event', 'guide', 'issue', 'driver'] as const
export type ItemKind = (typeof itemKinds)[number]
/** The kinds an agent gets and a question matches: every kind but a driver (FR-150). */
export const contextKinds = [
  'note',
  'event',
  'guide',
  'issue',
] as const satisfies readonly ItemKind[]
export type ContextKind = (typeof contextKinds)[number]
export const isContextKind = (kind: ItemKind): kind is ContextKind => kind !== 'driver'

/**
 * Which way a driver moves its metric (FR-150): `same`, higher and higher; `opposite`, higher
 * and lower; `either`, it moves it either way.
 */
export const driverWays = ['same', 'opposite', 'either'] as const
export type DriverWay = (typeof driverWays)[number]

/**
 * What a driver says (FR-150): the metric that moves (`from`) and the metric it moves (`to`), by
 * vocabulary key, which way, and whether it is part of how `to` is calculated. Neither is a
 * figure or a strength: a driver says which way, never how much.
 */
export const movesSchema = z.strictObject({
  from: z.string().check(z.regex(/^(metric|group):[a-z0-9_]+$/)),
  to: z.string().check(z.regex(/^(metric|group):[a-z0-9_]+$/)),
  way: z.enum(driverWays),
  part: z.boolean(),
})
export type Moves = z.infer<typeof movesSchema>

/**
 * The first day a driver may hold from: a driver starts as Always, since a belief written today is
 * meant for last March too (FR-150). Its writer narrows it when it holds from a date.
 */
export const DRIVER_ALWAYS_START = '1900-01-01'
/** A driver's check date, in days after it is written: it cannot be switched off (FR-127). */
export const DRIVER_CHECK_DAYS = 90

/**
 * What an owner is asked when an item's review date passes (FR-127, FR-135). An issue with no
 * end date asks whether it is still going on; every other item asks whether it is still correct.
 */
export const reviewQuestions = ['still_correct', 'still_going_on'] as const
export type ReviewQuestion = (typeof reviewQuestions)[number]

/** The words of each review question, for a page that shows it. */
export const reviewQuestionWords: Record<ReviewQuestion, string> = {
  still_correct: 'Is this still correct?',
  still_going_on: 'Is this still going on?',
}

export function reviewQuestion(item: {
  kind: ItemKind
  validity: { end: string | null }
}): ReviewQuestion {
  return item.kind === 'issue' && item.validity.end === null ? 'still_going_on' : 'still_correct'
}

export const riskLevels = ['low', 'normal', 'high'] as const
export type RiskLevel = (typeof riskLevels)[number]
/** A new item's risk level until an owner changes it: low for a rule, normal for every other kind. */
export const defaultRiskFor = (kind: ItemKind | undefined): RiskLevel =>
  kind && kind !== 'note' ? 'normal' : 'low'

/** `fact_only`: a fact is documented, no cause is proven. `effect_stated`: a named authority states the effect. */
export const claimLevels = ['fact_only', 'effect_stated'] as const
export type ClaimLevel = (typeof claimLevels)[number]

/**
 * How an item version was created (FR-103). `source`: a content source's read, not a person
 * (CON-603). `question`: a person's answer on the page a question link opens, which may come
 * without a source (item-version.ts). `writing_help`: a draft the person started in writing help,
 * the editor's dock.
 */
export const creationChannels = [
  'form',
  'chat',
  'command_line',
  'mcp',
  'import',
  'source',
  'question',
  'writing_help',
] as const
export type CreationChannel = (typeof creationChannels)[number]
/**
 * The channels a person names when they write: every one but a content source's read, the
 * question page and writing help, which the service sets itself.
 */
export const personChannels = [
  'form',
  'chat',
  'command_line',
  'mcp',
  'import',
] as const satisfies readonly CreationChannel[]

/** An accepted item is served. A retired item stays in history and is never served. */
export const itemStatuses = ['accepted', 'retired'] as const
export type ItemStatus = (typeof itemStatuses)[number]

/**
 * A mark a connector sets on an item when a definition it refers to changes (`needs_check`,
 * CON-209) or disappears (`source_missing`, CON-210). An owner clears it by recording
 * "checked, still correct" (CON-211).
 */
export const checkFlags = ['needs_check', 'source_missing'] as const
export type CheckFlag = (typeof checkFlags)[number]

/** The most characters of a domain's summary line, shown in lists and pickers. */
export const AREA_SUMMARY_MAX = 160
/** The most characters of a domain's description: plain text with light markdown. */
export const AREA_DESCRIPTION_MAX = 1500

/**
 * The ring of domain hues an area is labelled with (contract 6.1, 6.13): eight names, one
 * lightness and chroma recipe, no red and no amber, because those two mean danger and warning.
 * `--hue-<name>-*` in the web app's tokens.css holds the four colours of each.
 */
export const domainHues = [
  'teal',
  'sky',
  'indigo',
  'violet',
  'pink',
  'lime',
  'stone',
  'gray',
] as const
export type DomainHue = (typeof domainHues)[number]

/** Maximum length of an item summary (FR-118), from src/domain/proposal-attributes.ts. */
export const SUMMARY_MAX_LENGTH = limits.summary

const isoDate = z.string().check(z.regex(/^\d{4}-\d{2}-\d{2}$/, 'Expected a date like 2026-08-04'))

/**
 * What an item is about: metrics, dimension values and dimensions with any value (section 2.1
 * "Scope"). A dimension in `dimensions` reads "market: any value" (FR-126).
 */
export const scopeSchema = z.object({
  metrics: z.array(z.string()),
  dimensions: z._default(z.array(z.string()), []),
  dimensionValues: z.array(z.object({ dimension: z.string(), value: z.string() })),
})
export type Scope = z.infer<typeof scopeSchema>

/** The dates when an item applies. The end date is not included (requirements, Appendix A, C08). */
export const validitySchema = z.object({
  start: isoDate,
  end: z.nullable(isoDate),
})
export type Validity = z.infer<typeof validitySchema>

/**
 * A link and a short quote. Never a copy of the source (FR-116). With no link to open, `url` is
 * null and `quote` is one line that says who or what says so.
 */
export const evidenceSchema = z.object({
  url: z.nullable(z.string()),
  quote: z.string(),
  date: isoDate,
})
export type Evidence = z.infer<typeof evidenceSchema>

/** Who can receive an item (section 2.1 "Audience"). */
export const audienceSchema = z.union([
  z.object({ kind: z.literal('everyone') }),
  z.object({ kind: z.literal('groups'), groups: z.array(z.string()) }),
])
export type Audience = z.infer<typeof audienceSchema>

/**
 * The groups a reader belongs to while groups are parked: none. No identity carries a group yet,
 * so every read path passes this, and an item for a group is for nobody (NFR-029: closed).
 */
export const noGroups: readonly string[] = []

/**
 * The one audience rule (FR-128, NFR-029) every read path applies: an item is for everyone, or
 * for a reader in one of its groups. An item a reader may not receive counts as absent, and so do
 * its title, its words, its id and the proposals about it. The database applies the same rule
 * (`cl_audience_allows`, 0083) in its row security and its read models.
 */
export function audienceAllows(audience: Audience, groups: readonly string[]): boolean {
  return audience.kind === 'everyone' || audience.groups.some((group) => groups.includes(group))
}

/**
 * One item as the library shows it: the stable id, its area, and the current accepted version.
 * Older versions live in history and are not part of this view.
 */
export const itemSchema = z.object({
  id: z.string(),
  kind: z.enum(itemKinds),
  areaId: z.string(),
  status: z.enum(itemStatuses),
  /** Version number of this saved state. Old versions never change. */
  version: z.number().check(z.int(), z.minimum(1)),
  title: z.string().check(z.minLength(1)),
  summary: z.string().check(z.maxLength(SUMMARY_MAX_LENGTH)),
  /** Optional plain-text body (Markdown). Guides use it; the web form offers a plain text field (FR-119). */
  body: z.optional(z.string()),
  /**
   * The summary and body as written, with typed mentions as `@[words](target)` tokens
   * (src/domain/mentions.ts). Present only when the text mentions something; the plain
   * `summary` and `body` are what people and agents read.
   */
  summaryMarkup: z.optional(z.string()),
  bodyMarkup: z.optional(z.string()),
  /** Stable names of metrics or dimensions in another tool, for example `semlayer:orders.total_orders`. */
  references: z.array(z.string()),
  scope: scopeSchema,
  validity: validitySchema,
  /** Required when the item has no end date, and always for a driver (FR-127). */
  reviewDate: z.nullable(isoDate),
  /** What the owner is asked when the review date passes (`reviewQuestion`). */
  reviewQuestion: z.enum(reviewQuestions),
  evidence: z.array(evidenceSchema),
  /** Set when a referenced definition changed or disappeared (CON-209, CON-210). */
  checkFlag: z.nullable(z.enum(checkFlags)),
  claimLevel: z.enum(claimLevels),
  riskLevel: z.enum(riskLevels),
  /**
   * What the contributor said not to conclude (FR-104), as stored: "cause not proven" when they
   * said nothing else. A suggested change starts from it.
   */
  notToConclude: z.string(),
  audience: audienceSchema,
  ownerId: z.string(),
  /** What a driver says (FR-150); only a driver has it. */
  moves: z.optional(movesSchema),
  /** Short codes computed from definitions. A changed definition changes the code (section 2.1 "Change mark"). */
  changeMarks: z.record(z.string(), z.string()),
  createdVia: z.enum(creationChannels),
  /** Who proposed it; null for an item a content source's read made (CON-603). */
  proposerId: z.nullable(z.string()),
  createdAt: z.string(),
  updatedAt: z.string(),
})
export type ContextItem = z.infer<typeof itemSchema>

export const areaSchema = z.object({
  id: z.string(),
  name: z.string(),
  /** One line on what the domain is, for lists and pickers; empty until someone writes it. */
  summary: z.string(),
  /** What the domain is and what kind of data it holds, in light markdown; may be empty. */
  description: z.string(),
  /** Its owners now, longest-serving first; empty until one is assigned. */
  ownerIds: z.array(z.string()),
  /** The area's hue on the ring of domain hues. */
  label: z.enum(domainHues),
  /** One more with every edit of the area; an edit of what it is names the one it read. */
  revision: z.number(),
  /** The sandbox, the built-in demo domain (FR-811): agents never get it, and it is never deleted. */
  demo: z.boolean(),
})
export type Area = z.infer<typeof areaSchema>

export const personSchema = z.object({
  id: z.string(),
  name: z.string(),
  initials: z.string(),
})
export type Person = z.infer<typeof personSchema>

/** The governed lists the pickers are limited to (FR-107). */
export const vocabularySchema = z.object({
  metrics: z.array(z.object({ id: z.string(), name: z.string(), group: z.string() })),
  /**
   * The families of metrics (FR-142), each one name for its variants, which `metrics` lists with
   * the family's name as their group: an item may apply to a family by its key, `group:revenue`.
   */
  families: z._default(
    z.array(z.object({ key: z.string(), name: z.string(), variants: z.number() })),
    [],
  ),
  dimensions: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      /** How many live values it has. */
      count: z.number(),
      /**
       * The values context names: those a context item or a suggestion the person may read applies
       * to. A dimension can hold 100,000 values, so the rest stay on the service, a page at a time
       * (`vocabulary.valuePage`).
       */
      values: z.array(z.object({ id: z.string(), name: z.string(), aliases: z.array(z.string()) })),
    }),
  ),
})
export type Vocabulary = z.infer<typeof vocabularySchema>
