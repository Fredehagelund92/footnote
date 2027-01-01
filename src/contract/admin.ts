/**
 * Administration (FR-407, FR-806 to FR-809), item import (FR-120), edition export (NFR-093) and
 * the published item schema (FR-124).
 */
import * as z from 'zod/mini'
import {
  ABOUT_BUSINESS_MAX,
  aboutBusinessLength,
  normalizeAboutBusiness,
} from '../domain/about-business.ts'
import { isTimeZone } from '../domain/calendar.ts'
import { EDITION_EXPORT_FORMAT } from '../domain/edition-export.ts'
import { ITEM_FILE_MAX_LENGTH } from '../domain/item-file.ts'
import { isHost, NEVER_READ_HOSTS_MAX, normalizeHost } from '../domain/never-read-hosts.ts'
import { itemVersionSchema } from '../domain/item-version.ts'
import { calendarDateSchema } from '../domain/validity.ts'
import { WRITING_HELP_MESSAGE_MAX } from '../domain/writing-help.ts'
import { findingSchema } from './proposals.ts'
import { WORKSPACE_NAME_MAX } from './limits.ts'

const reason = z.string().check(z.minLength(1), z.maxLength(500))
/** The most dimensions an admin may pin on Overview. */
export const PINNED_MAX = 8
const int = (min: number, max: number) => z.number().check(z.int(), z.minimum(min), z.maximum(max))
const days = int(1, 3650)
const micros = int(0, 1_000_000_000_000)
const perMinute = int(1, 10_000)
const toolName = z.string().check(z.regex(/^[a-z_]{1,40}$/))
/** A host Footnote never reads a link on, kept as domain/never-read-hosts.ts says. */
const neverReadHost = z
  .string()
  .check(
    z.overwrite(normalizeHost),
    z.refine(isHost, 'Expected a host such as intranet.example.com'),
  )
/** US dollars per million tokens; 0 is allowed, for a model that costs nothing, such as a local one. */
const dollarsPerMillion = z.number().check(z.minimum(0), z.maximum(10_000))
/**
 * A role's model: a provider from the service's provider registry and a model. A model the
 * provider does not list needs its `prices`, so the spend limits still count it; for a listed
 * model, `prices` replace the built-in ones. The service refuses one it cannot serve. What is
 * sent to the model leaves the company to that provider and the model's vendor.
 */
const modelRef = z.strictObject({
  provider: z.string().check(z.regex(/^[a-z][a-z0-9-]{0,39}$/)),
  model: z.string().check(z.regex(/^[A-Za-z0-9][A-Za-z0-9._:/-]{0,99}$/)),
  prices: z.optional(
    z.strictObject({
      input: dollarsPerMillion,
      output: dollarsPerMillion,
      cacheRead: z.optional(dollarsPerMillion),
      cacheWrite: z.optional(dollarsPerMillion),
    }),
  ),
})

/**
 * Every setting an administrator may change, with the values it accepts. A key outside this
 * list is not changed through the API; adding a setting means adding it here and to a migration.
 */
export const settingSchemas = {
  'privacy.min_count': int(2, 100),
  'retention.delivery_days': days,
  'retention.note_days': days,
  'retention.request_log_days': days,
  'retention.outbox_days': days,
  'gaps.no_item_threshold': z.strictObject({ calls: int(1, 10_000), days: int(1, 365) }),
  'limits.mcp_rate_per_minute': z.record(toolName, perMinute),
  // MCP calls per minute: per person (one token) and per client label, unless the client's own
  // policy sets its rate (FR-408).
  'limits.mcp_requests_per_minute': z.strictObject({ person: perMinute, client: perMinute }),
  // Web API requests per minute: per signed-in person, and per address before sign-in (FR-408).
  'limits.api_rate_per_minute': z.strictObject({ person: perMinute, ip: perMinute }),
  // Gaps a signed-in person reports from Try it or the assistant, per minute (FR-408): tighter
  // than every other request, like report's own limit.
  'limits.gap_reports_per_minute': z.strictObject({ person: perMinute }),
  // Ratings a signed-in person gives the assistant's answers, per minute (FR-408, FR-712), like
  // report's own limit.
  'limits.assistant_ratings_per_minute': z.strictObject({ person: perMinute }),
  // Drafts that the AI agents of one person may save in a day, and their agent drafts still
  // open, with the draft tool (FR-121).
  'limits.agent_drafts': z.strictObject({ per_day: int(1, 1000), open: int(1, 1000) }),
  // Whether owners may let an agent publish without review (FR-421); off ends every policy, in the
  // database, whichever way it is switched.
  'agents.auto_publish': z.boolean(),
  // Whether Footnote reads a public page a person links, to draft from it (FR-144). Off, a
  // pasted link is never opened and the person pastes the page's text instead.
  'links.read_pages': z.boolean(),
  // Hosts Footnote never reads a link on, each with its subdomains (FR-144): such as internal
  // systems on public addresses that trust the network's own address.
  'links.never_read_hosts': z.array(neverReadHost).check(
    z.maxLength(NEVER_READ_HOSTS_MAX),
    z.refine((hosts) => new Set(hosts).size === hosts.length, 'Each host is listed once'),
  ),
  // Links one person may read in an hour and in 24 hours, and the workspace in 24 hours; a read
  // that fails counts too (FR-144).
  'limits.link_reads': z.strictObject({
    person_per_hour: int(1, 10_000),
    person_per_day: int(1, 100_000),
    workspace_per_day: int(1, 1_000_000),
  }),
  'limits.llm_daily_micros_per_person': micros,
  'limits.llm_monthly_cap_micros': micros,
  'limits.llm_feature_monthly_micros': z.partialRecord(
    z.enum(['eval', 'assistant', 'writing_help']),
    micros,
  ),
  'limits.mentions_per_version': int(0, 50),
  // How long after a decision its maker may undo it (FR-227). The screens offer Undo for exactly
  // this long, so the window is never shorter than time to press it.
  'limits.undo_seconds': int(6, 300),
  'review.default_days': days,
  // An issue with no end date is asked "Is this still going on?" this many days after it starts.
  'review.open_issue_days': days,
  // Stop switches must reach new requests within 60 seconds (FR-805).
  'serving.max_overlay_age_seconds': int(1, 60),
  // Ask's loop (FR-719.7): the most model steps one turn may take, the last of them with no tools,
  // and the longest it may take. A turn that reaches either says so in a fixed sentence.
  'ask.max_steps': int(2, 12),
  'ask.time_limit_seconds': int(5, 120),
  // Whether people may share an Ask chat as a link (FR-721). Off, no link is made and none opens.
  'ask.share_chats': z.boolean(),
  // Whether people may write a draft with writing help, the editor's dock. On, the words of the
  // draft and of what the person pastes go to the model provider set for Ask; off, as installed,
  // nothing of a draft leaves the service.
  'writing_help.on': z.boolean(),
  // The turns of writing help one person may take in 24 hours, and the most characters of one
  // message they send it.
  'limits.writing_help': z.strictObject({
    turns_per_day: int(1, 1000),
    paste_characters: int(500, WRITING_HELP_MESSAGE_MAX),
  }),
  'evals.tries': int(1, 20),
  // The majority of the repeats decides a flip, so the count is odd.
  'evals.flip_repeats': int(1, 15).check(z.refine((n) => n % 2 === 1, 'Expected an odd number')),
  'evals.run_budget_micros': micros,
  // Whether test runs start by themselves (decision 6): the weekly run, the runs a change outside
  // the review gate queues, and the resumes of a run the service started. Off, a run starts only
  // when an administrator starts it, so a real model's key is charged for nothing else.
  'evals.automatic_runs': z.boolean(),
  'models.eval_answer': modelRef,
  // A model, or `different_family`: a judge of another model line than the answering model, from
  // the same provider and vendor. A judge of another vendor is named here.
  'models.judge': z.union([modelRef, z.literal('different_family')]),
  'models.assistant': modelRef,
  // Drafting test questions; no feature uses it yet.
  'models.test_authoring': modelRef,
  // How hard test runs may call a model provider (output test plan, R4 and R5): answers made at
  // once per provider, and requests and tokens a minute per provider and model. A free gateway key
  // takes concurrency 1 and 5 requests a minute. A person's assistant turn is not held back.
  'models.call_limits': z.strictObject({
    concurrency: int(1, 32),
    requests_per_minute: z.optional(int(1, 100_000)),
    tokens_per_minute: z.optional(int(1, 100_000_000)),
  }),
  // The address of the Cube model folder in the Git host's web view, for example
  // `https://github.com/acme/analytics/blob/main/model`. Null (the default) shows no link to a
  // model file. The service never fetches it: the catalogue only builds addresses under it.
  'sources.cube_model_url': z.nullable(
    z.url({ protocol: /^https$/ }).check(
      z.maxLength(500),
      z.refine((value) => {
        // Runs even when the address check failed, so it parses safely.
        const url = URL.parse(value)
        return url !== null && !url.username && !url.password && !url.search && !url.hash
      }, 'Expected an https address without credentials, query or fragment'),
    ),
  ),
  // About our business (domain/about-business.ts): what the company does, in one or two
  // sentences, as background the assistant and connected agents get, never as evidence. Kept as
  // plain text in Footnote's form of it; empty gives them none.
  'business.about': z.string().check(
    z.overwrite(normalizeAboutBusiness),
    z.refine(
      (text) => aboutBusinessLength(text) <= ABOUT_BUSINESS_MAX,
      `Expected at most ${ABOUT_BUSINESS_MAX} characters`,
    ),
  ),
  // The dimensions Overview keeps as facets of their own and lists first in its filter, for the
  // whole workspace (FR-620): their keys, in order. The service skips one the definitions no
  // longer have; none pinned leaves the facets to the fixed fields and one By facet.
  'observability.pinned_dimensions': z
    .array(z.string().check(z.regex(/^dim:[a-z0-9_]{1,80}$/)))
    .check(
      z.maxLength(PINNED_MAX),
      z.refine((keys) => new Set(keys).size === keys.length, 'Each dimension is pinned once'),
    ),
  // The workspace's calendar, which Ask and agents read dates on (R8). When its fiscal year
  // starts, a month and a day to the 28th; a fiscal year is named by the calendar year it ends in,
  // so with 1 April FY26 is 1 Apr 2025 to 31 Mar 2026. Null (the default) reads a fiscal year as
  // the calendar year and says so.
  'calendar.fiscal_year_start': z.nullable(z.strictObject({ month: int(1, 12), day: int(1, 28) })),
  // The time zone today is counted in, an IANA name such as Europe/Oslo; UTC by default. Days
  // stay calendar days: only which day is today changes.
  'calendar.time_zone': z
    .string()
    .check(
      z.maxLength(64),
      z.refine(isTimeZone, 'Expected a time zone such as Europe/Oslo or UTC'),
    ),
  // The workspace's name, as the share card and the people of the workspace read it (FR-818).
  // Empty until an admin names it; one line, with no space at either end.
  'workspace.name': z.string().check(
    z.maxLength(WORKSPACE_NAME_MAX),
    z.regex(/^(?:\S(?:.*\S)?)?$/, 'One line with no space at either end'),
    // eslint-disable-next-line no-control-regex
    z.regex(/^[^\u0000-\u001f\u007f]*$/, 'Text only, with no line break'),
  ),
} as const
export type SettingKey = keyof typeof settingSchemas
export const settingKeys = Object.keys(settingSchemas) as SettingKey[]

const settingKey = z.string().check(z.regex(/^[a-z_]+(\.[a-z_]+)*$/), z.maxLength(100))
export const settingSchema = z.object({
  key: z.string(),
  version: z.number(),
  value: z.unknown(),
  changedAt: z.string(),
  changedBy: z.nullable(z.string()),
  reason: z.nullable(z.string()),
  /** False for a stored key that the API does not change (no schema in `settingSchemas`). */
  editable: z.boolean(),
})
export type Setting = z.infer<typeof settingSchema>

const checkOutcome = z.enum(['pass', 'fail', 'unknown'])
/**
 * What the model check found for a role's model (`npm run models:check`, and once at start-up):
 * a forced tool call, a call told to use no tool, and an answer against a JSON schema. `check` is
 * null until the service has made it; `words` say what it means for the role.
 */
export const modelCheckSchema = z.object({
  role: z.enum(['assistant', 'eval_answer', 'judge']),
  /** `provider/model`. */
  model: z.string(),
  check: z.nullable(
    z.object({
      model: z.string(),
      at: z.string(),
      tools: checkOutcome,
      noTools: checkOutcome,
      json: checkOutcome,
      notes: z.array(z.string()),
    }),
  ),
  words: z.nullable(z.string()),
})
export type ModelCheckRow = z.infer<typeof modelCheckSchema>

/**
 * One value the person who hosts the app set where it runs, for Settings, Hosting
 * (domain/hosting.ts): only the variables listed there, each as text. A secret's value is never
 * sent: `value` is null, and `source` says whether it is set.
 */
export const hostingValueSchema = z.object({
  key: z.string(),
  /** The value in use, as text; null for a secret, and for a variable that is unset with no default. */
  value: z.nullable(z.string()),
  secret: z.boolean(),
  /** `environment`: set in a file or variable where the app runs. `default`: not set there. */
  source: z.enum(['environment', 'default']),
})
export type HostingValue = z.infer<typeof hostingValueSchema>

/**
 * What everyone in the workspace reads of it (FR-818): its name, empty until an admin names it,
 * and whether writing help is there to ask: an admin turned it on and an AI model is connected.
 */
export const workspaceSchema = z.object({
  name: z.string(),
  writingHelp: z.boolean(),
  /** The day its fiscal year starts on, once an admin set it: what Q3 or FY26 means here. */
  fiscalYearStart: z.optional(z.object({ month: z.number(), day: z.number() })),
})
export type WorkspaceInfo = z.infer<typeof workspaceSchema>
export const setSettingSchema = z.strictObject({
  key: settingKey,
  /** The version you read; a newer one is a conflict. */
  version: int(1, 1_000_000),
  value: z.unknown(),
  reason,
})

export const toolSwitchSchema = z.object({
  tool: z.string(),
  enabled: z.boolean(),
  updatedAt: z.string(),
})
export const setToolSchema = z.strictObject({ tool: toolName, enabled: z.boolean(), reason })

/** Why tool names that a setting or an agent's tools name are refused: we have no such tools. */
export const unknownToolsMessage = (tools: readonly string[]) =>
  `There's no tool called ${new Intl.ListFormat('en-GB', { type: 'disjunction' }).format(tools)}. Check the name, then try again.`

const clientLabel = z.string().check(z.regex(/^[a-z0-9_.-]{1,40}$/))
export const clientPolicySchema = z.object({
  label: z.string(),
  displayName: z.string(),
  /** Null: every switched-on tool. */
  toolsAllowed: z.nullable(z.array(z.string())),
  ratePerMinute: z.nullable(z.number()),
  maxResponseBytes: z.nullable(z.number()),
  enabled: z.boolean(),
})
export type ClientPolicy = z.infer<typeof clientPolicySchema>
export const saveClientSchema = z.strictObject({
  label: clientLabel,
  displayName: z.string().check(z.minLength(1), z.maxLength(100)),
  toolsAllowed: z.nullable(z.array(toolName).check(z.maxLength(50))),
  ratePerMinute: z.nullable(perMinute),
  // The gateway answers at most 100,000 bytes to any client.
  maxResponseBytes: z.nullable(int(1_000, 100_000)),
  enabled: z.boolean(),
  reason,
})

const auditFilters = {
  action: z.optional(z.string().check(z.regex(/^[a-z_]+(\.[a-z_]+)?$/), z.maxLength(80))),
  actorId: z.optional(z.string().check(z.uuid())),
  areaId: z.optional(z.string().check(z.maxLength(40))),
  subjectType: z.optional(z.string().check(z.maxLength(40))),
  subjectId: z.optional(z.string().check(z.maxLength(200))),
  /** The id of the request that wrote the entry, as its log lines and `x-request-id` carry it. */
  requestId: z.optional(z.string().check(z.uuid())),
  /** The batch id the role changes of one step share (FR-804). */
  batchId: z.optional(z.string().check(z.uuid())),
  /** First UTC day, inclusive. */
  from: z.optional(calendarDateSchema),
  /** Last UTC day, inclusive. */
  to: z.optional(calendarDateSchema),
}
export const auditSearchSchema = z.strictObject({
  ...auditFilters,
  /** Entries older than this sequence number: the `next` of the page before. */
  before: z.optional(int(1, Number.MAX_SAFE_INTEGER)),
  limit: z.optional(int(1, 200)),
})
export const auditEntrySchema = z.object({
  seq: z.number(),
  at: z.string(),
  actorId: z.nullable(z.string()),
  actorName: z.nullable(z.string()),
  actorKind: z.enum(['person', 'system', 'service']),
  action: z.string(),
  areaId: z.nullable(z.string()),
  subjectType: z.nullable(z.string()),
  subjectId: z.nullable(z.string()),
  /** The request that wrote the entry; null for a scheduled job or other work outside a request. */
  requestId: z.nullable(z.string()),
  details: z.record(z.string(), z.unknown()),
  hash: z.string(),
  /**
   * For the log's own screen, not part of the entry: a proposal's number, and a proposal's or an
   * item's title, while the reader may see the subject (row security decides). Exports leave
   * them out.
   */
  subjectNumber: z.optional(z.nullable(z.number())),
  subjectTitle: z.optional(z.nullable(z.string())),
  /** The step a role change was part of; the entries of one step share it. Null otherwise. */
  batchId: z.nullable(z.string()),
  /** Why, as the person gave it for a role change; null when they gave none. */
  reason: z.nullable(z.string()),
  /** Where a role change came from: `named` is a person naming another in Footnote. */
  source: z.nullable(z.enum(['named'])),
})
export type AuditEntry = z.infer<typeof auditEntrySchema>
export const auditPageSchema = z.object({
  entries: z.array(auditEntrySchema),
  next: z.nullable(z.number()),
})
export const auditExportInputSchema = z.strictObject({
  ...auditFilters,
  format: z._default(z.enum(['jsonl', 'csv']), 'jsonl'),
  /** Entries newer than this sequence number: the `next` of the export before. */
  after: z.optional(int(0, Number.MAX_SAFE_INTEGER)),
  limit: z.optional(int(1, 10_000)),
})
export const auditChainSchema = z.object({
  /** True when every entry's hash follows from its content and the entry before (FR-806). */
  verified: z.boolean(),
  firstBadSeq: z.nullable(z.number()),
})
export const auditExportSchema = z.object({
  format: z.enum(['jsonl', 'csv']),
  content: z.string(),
  count: z.number(),
  /** Pass as `after` for the rest; null when this export reached the end. */
  next: z.nullable(z.number()),
  chain: auditChainSchema,
})

export const itemImportSchema = z.strictObject({
  /** A YAML or JSON item file (src/domain/item-file.ts). */
  content: z.string().check(z.minLength(1), z.maxLength(ITEM_FILE_MAX_LENGTH)),
  /** A dry run checks every entry and changes nothing. */
  dryRun: z._default(z.boolean(), true),
  /** Submit the proposals for review; false keeps them as drafts. */
  submit: z._default(z.boolean(), true),
  /** The file name, kept with the import batch. */
  sourceName: z.optional(z.string().check(z.minLength(1), z.maxLength(200))),
})
export const importEntryReportSchema = z.object({
  index: z.number(),
  itemId: z.nullable(z.string()),
  title: z.nullable(z.string()),
  /** `unchanged`: the entry equals the live version, so no proposal is made. */
  action: z.enum(['create', 'change', 'unchanged']),
  proposalId: z.nullable(z.string()),
  findings: z.array(findingSchema),
})
export const itemImportReportSchema = z.object({
  /** True when the proposals were made; nothing is made while any entry has an error. */
  applied: z.boolean(),
  batchId: z.nullable(z.string()),
  /** A problem with the file itself, before any entry. */
  error: z.nullable(z.string()),
  entries: z.array(importEntryReportSchema),
  counts: z.object({
    create: z.number(),
    change: z.number(),
    unchanged: z.number(),
    errors: z.number(),
  }),
})
export type ItemImportReport = z.infer<typeof itemImportReportSchema>

const editionLabel = z.string().check(z.regex(/^\d{4}-\d{2}-\d{2}\.\d+$/))
export const editionExportInputSchema = z.strictObject({ label: editionLabel })
const digest = z.string().check(z.regex(/^[0-9a-f]{64}$/))
export const editionExportSchema = z.object({
  format: z.literal(EDITION_EXPORT_FORMAT),
  edition: z.object({
    seq: z.number(),
    label: z.string(),
    reason: z.string(),
    note: z.nullable(z.string()),
    restores: z.nullable(z.string()),
    createdAt: z.string(),
    sealedAt: z.string(),
  }),
  digest,
  items: z.array(
    z.object({ id: z.string(), version: z.number(), digest, ...itemVersionSchema.shape }),
  ),
  withheld: z.array(z.object({ id: z.string(), digest })),
  vocabulary: z.array(
    z.object({
      key: z.string(),
      kind: z.enum(['metric', 'metric_group', 'dimension', 'dimension_value']),
      parentKey: z.nullable(z.string()),
      name: z.string(),
      aliases: z.array(z.string()),
      areaId: z.nullable(z.string()),
      definitionRefs: z.array(z.string()),
      digest,
    }),
  ),
  /** The domains the definition source gave terms in the edition; with the vocabulary's areas, its area map. */
  domains: z.array(z.object({ key: z.string(), areaId: z.string() })),
})

/**
 * Write a first version for me (domain/about-business.ts): a first text of About our business,
 * written from the install's domains, metrics and definitions. Nothing is saved.
 */
export const aboutDraftSchema = z.object({ text: z.string() })
export type AboutDraft = z.infer<typeof aboutDraftSchema>

export const jsonSchemaDocument = z.record(z.string(), z.unknown())
