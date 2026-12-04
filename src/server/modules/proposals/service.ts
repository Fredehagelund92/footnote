import { ORPCError } from '@orpc/client'
import type * as z from 'zod/mini'
import type {
  createProposalSchema,
  overlapSchema,
  proposalListSchema,
  ProposalRecord,
  ProposalListResult,
} from '../../../contract/proposals.ts'
import { type Draft, formatOutcome, textFindings } from '../../../domain/draft.ts'
import { driverTitle } from '../../../domain/drivers.ts'
import {
  defaultRiskFor,
  DRIVER_ALWAYS_START,
  DRIVER_CHECK_DAYS,
  type ItemKind,
} from '../../../domain/item.ts'
import { parseMentions } from '../../../domain/mentions.ts'
import { stampsAfter, type DraftWriter } from '../../../domain/draft-stamps.ts'
import {
  keepMarks,
  type FieldMark,
  type MarkedField,
  type Provenance,
} from '../../../domain/provenance.ts'
import { addWorkingDays } from '../../../domain/review.ts'
import { isCalendarDate, shiftDate } from '../../../domain/validity.ts'
import { addedValues, type NewValues } from '../../../domain/values.ts'
import { relevantRefs } from '../../../domain/vocabulary.ts'
import type { Clock } from '../../clock.ts'
import type { Queryable } from '../../db/database.ts'
import { forReader } from '../library/index.ts'
import { checkDraft } from './checks.ts'
import { insertVersion } from './versions.ts'
import { missing, notAllowed } from '../../../contract/refusals.ts'

const fields = `id::text,number::float8,subject,action,state,area_id as "areaId",item_id as "itemId",
 vocab_version_id::text as "vocabularyVersionId",reason,
 coalesce(draft->>'title', (select title from item_versions where id=proposals.item_version_id),
   (select name from vocab_term_versions where id=proposals.vocab_version_id),'Untitled proposal') as title,
 case when subject='vocabulary' then draft - 'base' else null end as vocabulary,
 item_version_id::text as "itemVersionId",proposer_id::text as "proposerId",channel,revision,
 case when subject='item' then coalesce(draft,'{}'::jsonb) else '{}'::jsonb end as draft,new_values as "newValues",
 provenance,field_stamps as "fieldStamps",draft_findings as findings,claimed_by::text as "claimedBy",due_at::text as "dueAt",
 submitted_at::text as "submittedAt",created_at::text as "createdAt",updated_at::text as "updatedAt",
 case when agent_id is null then null else jsonb_build_object('id',agent_id::text,'name',agent_name) end as agent`
/**
 * The states in which an owner of its domain or an admin may finish someone else's words: a
 * suggestion waiting for their review. A draft is its writer's alone (FR-139).
 */
const ownersFinish = (state: ProposalRecord['state']) =>
  state === 'submitted' || state === 'in_review'

/**
 * Whether its words may change now: a draft, or a suggestion sent back for changes, by its writer;
 * a suggestion waiting for review only by an owner or an admin who edits it to publish it, which
 * writerOr checked (Edit then publish). Its writer withdraws a waiting suggestion instead.
 */
const editableBy = (p: ProposalRecord, personId: string | null) =>
  p.state === 'draft' ||
  p.state === 'changes_requested' ||
  (p.proposerId !== personId && ownersFinish(p.state))

/**
 * Proposals as the API returns them to the reader: a draft that names an item the audience rule
 * hides from them reads without it (`forReader`). Row security leaves out the proposals they may
 * not read at all.
 */
async function forReaders(tx: Queryable, rows: readonly ProposalRecord[]) {
  const drafts = await forReader(
    tx,
    rows.map((row) => row.draft),
  )
  return rows.map((row, index) => ({ ...row, draft: drafts[index]! }))
}
/** An accepted item of `serving_items` as a draft's scope and validity, for cl_scopes_overlap. */
const servedScope = `jsonb_build_object('validity',jsonb_build_object('start',valid_from,'end',valid_until),'scope',jsonb_build_object('metrics',metrics,'dimensions',to_jsonb(dimension_keys),'dimensionValues',coalesce((select jsonb_agg(jsonb_build_object('dimension','dim:'||split_part(substr(value,5),'/',1),'value',value)) from unnest(value_keys) value),'[]')))`
type Overlapping = z.infer<typeof overlapSchema>['otherProposals'][number]

/**
 * Accepted items in service, that the person may read, whose scope and dates overlap a draft's:
 * possible duplicates and conflicts (FR-209). The item the draft changes is left out.
 */
export function acceptedOverlaps(tx: Queryable, draft: Draft, itemId: string | null) {
  return tx.query<{ id: string; title: string; kind: ItemKind }>(
    `select item_id as id,title,kind::text as kind from serving_items((select seq from live_edition)) v where cl_audience_allows(audience_groups) and item_id is distinct from $2 and cl_scopes_overlap($1::jsonb,${servedScope}) order by item_id`,
    [JSON.stringify(draft), itemId],
  )
}
export function rejectSensitive(value: unknown) {
  const findings = textFindings(value)
  if (findings.length)
    throw new ORPCError('UNPROCESSABLE_CONTENT', {
      message: 'Remove the email address, phone number or secret from the text.',
      data: { findings },
    })
}
export function rejectMentions(text: string) {
  if (!text.trim() || parseMentions(text).mentions.length || parseMentions(text).errors.length)
    throw new ORPCError('UNPROCESSABLE_CONTENT', {
      message: 'Write it in plain text, without mentions.',
    })
}

/**
 * What is wrong with the current version, as a change to an item stores it (UX review B5): trimmed,
 * null when empty, plain text without mentions or sensitive text. A new item has no current version.
 */
export function changeReason(text: string | null | undefined, action: ProposalRecord['action']) {
  const reason = text?.trim() || null
  if (reason === null) return null
  if (action !== 'change')
    throw new ORPCError('UNPROCESSABLE_CONTENT', {
      message: 'Only a suggestion says what is wrong with a context item.',
    })
  rejectSensitive(reason)
  rejectMentions(reason)
  return reason
}

/**
 * The Bin record of a rescue (FR-814): an administrator restored an item of a deleted domain into
 * another domain, and this proposal opened there. Null for any other proposal. A restored record
 * is history that everyone who reads the item reads.
 */
async function rescueOf(tx: Queryable, proposalId: string) {
  const [row] = await tx.query<{
    versionId: string
    deletedDomain: string
    restoredBy: string
    restoredAt: string
  }>(
    `select b.version_id::text as "versionId",a.name as "deletedDomain",b.restored_by::text as "restoredBy",
            to_char(b.restored_at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS"Z"') as "restoredAt"
       from item_bin b join areas a on a.id=b.area_id where b.rescue_proposal=$1`,
    [proposalId],
  )
  return row ?? null
}

/** The review period of an issue with no end date, in days (FR-135). */
export async function openIssueDays(tx: Queryable): Promise<number> {
  const [setting] = await tx.query<{ days: number }>(
    "select (value #>> '{}')::int as days from settings_current where key='review.open_issue_days'",
  )
  return setting?.days ?? 14
}

/**
 * A content source's read (CON-603): the source, the read and the document a suggestion is made
 * from. It writes as nobody, in the read's own transaction (`cl.source_id`).
 */
export interface SourceAuthor {
  source: string
  read: string
  document: string
}

/** A channel only the service names: the page a question link opens, or writing help's start. */
type ServiceChannel = 'question' | 'writing_help'

export function createProposalsService(tx: Queryable, clock: Clock, personId: string) {
  return proposalsService(tx, clock, personId, null)
}

/**
 * The proposals a content source's read writes (CON-603): created by nobody, through the same
 * defaults and checks as any proposal, with the channel `source`, submitted to the domain's
 * owners, and withdrawn when the document changes or goes. It never decides one (CON-604): it
 * has no decision to make. Its owners are told once per read, so its events go to no Inbox.
 */
export function createSourceProposals(tx: Queryable, clock: Clock, author: SourceAuthor) {
  const service = proposalsService(tx, clock, null, author)
  return {
    get: (id: string) => service.get(id),
    create: (...input: Parameters<typeof service.create>) => service.create(...input),
    submit: (id: string, revision: number) => service.submit(id, revision),
    withdraw: (id: string, revision: number, reason: string) =>
      service.withdraw(id, revision, reason),
  }
}

function proposalsService(
  tx: Queryable,
  clock: Clock,
  personId: string | null,
  author: SourceAuthor | null,
) {
  async function get(id: string, lock = false): Promise<ProposalRecord> {
    const [row] = await tx.query<ProposalRecord>(
      `select ${fields} from proposals where id=$1 and discarded_at is null${lock ? ' for update' : ''}`,
      [id],
    )
    if (!row) throw new ORPCError('NOT_FOUND', { message: missing('this suggestion') })
    return row
  }
  async function getItem(id: string, lock = false) {
    const p = await get(id, lock)
    if (p.subject !== 'item' || !['create', 'change'].includes(p.action) || !p.areaId)
      throw new ORPCError('NOT_FOUND', { message: missing('this suggestion') })
    return { ...p, areaId: p.areaId }
  }
  function conflict(proposal: ProposalRecord): never {
    throw new ORPCError('CONFLICT', {
      message:
        'Someone changed this suggestion after you opened it. Look at the latest version, then try again.',
      data: { current: proposal },
    })
  }
  async function current(id: string, revision: number) {
    const proposal = await getItem(id, true)
    if (proposal.revision !== revision) conflict(proposal)
    return proposal
  }
  function proposerOnly(p: ProposalRecord) {
    if (p.proposerId !== personId)
      throw new ORPCError('FORBIDDEN', {
        message: notAllowed('change a suggestion someone else wrote', 'the person who wrote it'),
      })
  }
  /**
   * Its writer changes it, or else, with `byDomainOwners`, an owner of its domain or an admin
   * edits a suggestion waiting for their review, to publish it as itself: it stays its writer's.
   */
  async function writerOr(p: ProposalRecord, byDomainOwners: boolean) {
    if (p.proposerId === personId || !byDomainOwners || !ownersFinish(p.state))
      return proposerOnly(p)
    const [may] = await tx.query<{ ok: boolean }>(
      'select cl_is_admin_now() or cl_is_owner_now($1) as ok',
      [p.areaId],
    )
    if (!may?.ok) proposerOnly(p)
    // An edit before publishing is the reviewer's: never past another owner's claim on it.
    if (p.claimedBy && p.claimedBy !== personId)
      throw new ORPCError('CONFLICT', {
        message: 'Another owner is already reviewing this suggestion.',
      })
  }
  /** An agent's name, as its stamps and the history say it. */
  async function agentName(id: string | undefined) {
    if (!id) return undefined
    const [agent] = await tx.query<{ name: string }>('select name from auth.agents where id=$1', [
      id,
    ])
    return agent?.name
  }
  /** `writer` names writing help on a change it made, in the draft's own history and the log. */
  async function event(
    p: ProposalRecord,
    kind: string,
    data: Record<string, unknown> = {},
    writer?: DraftWriter,
  ) {
    if (writer === 'writing_help') data = { ...data, writer }
    await tx.query(
      'insert into proposal_events(proposal_id,actor_id,kind,data) values($1,cl_person(),$2,$3)',
      [p.id, kind, JSON.stringify(data)],
    )
    // A read tells its owners once, for all it did (source.suggested), not once per suggestion.
    if (author === null)
      await tx.query(
        `insert into outbox_events(topic,area_id,aggregate_type,aggregate_id,payload)
      values($1,$2,'proposal',$3,$4)`,
        [
          `proposal.${kind}`,
          p.areaId,
          p.id,
          // Ids and states only. A hand-over names its new reviewer, who gets the inbox item.
          JSON.stringify({
            id: p.id,
            state: p.state,
            revision: p.revision,
            ...(typeof data.personId === 'string' ? { personId: data.personId } : {}),
          }),
        ],
      )
    await tx.query(
      `insert into audit_log(actor_id,actor_kind,action,area_id,subject_type,subject_id,details)
      values(cl_person(),$5,$1,$2,'proposal',$3,$4)`,
      [
        `proposal.${kind}`,
        p.areaId,
        p.id,
        // A suggestion an agent sent names the agent on every step of its history (FR-420), and a
        // change writing help made names it as the writer: the actor is the person either way.
        JSON.stringify({
          revision: p.revision,
          ...(author ? { source: author.source } : {}),
          ...(p.agent ? { agent: p.agent } : {}),
          ...(writer === 'writing_help' ? { writer } : {}),
        }),
        author ? 'service' : 'person',
      ],
    )
  }
  /**
   * The definitions behind the scope's terms in the live vocabulary. A dimension in several views
   * brings only its members in the views of the scope's metrics, or all of them when the scope
   * names no metric (CON-209), so a change elsewhere does not flag the item. A driver's two metrics
   * count as its scope's metrics here (FR-150), so a change to either flags it.
   */
  async function scopeDefinitions(scope: Draft['scope'], moves?: Draft['moves']) {
    const metricKeys = [...(scope?.metrics ?? []), ...(moves ? [moves.from, moves.to] : [])]
    const terms = [
      ...metricKeys,
      ...(scope?.dimensions ?? []),
      ...(scope?.dimensionValues.map((v) => v.dimension) ?? []),
    ]
    const rows = await tx.query<{ key: string; refs: string[] }>(
      `select key,definition_refs as refs from serving_vocabulary((select seq from live_edition))
        where key=any($1::text[])`,
      [terms],
    )
    const metrics = new Set(metricKeys)
    const metricRefs = rows.filter((row) => metrics.has(row.key)).flatMap((row) => row.refs)
    const refs = [...new Set(rows.flatMap((row) => relevantRefs(row.refs, metricRefs)))]
    return tx.query<{ ref: string; change_mark: string }>(
      'select ref,change_mark from definitions where ref=any($1::text[]) order by ref',
      [refs],
    )
  }
  /**
   * A driver's title, the sentence its fields make (FR-150), by the live names of its two metrics;
   * none while either name is unknown, which the checks then refuse.
   */
  async function titleOfDriver(moves: NonNullable<Draft['moves']>) {
    const rows = await tx.query<{ key: string; name: string }>(
      `select key,name from serving_vocabulary((select seq from live_edition)) where key=any($1::text[])`,
      [[moves.from, moves.to]],
    )
    const name = (key: string) => rows.find((row) => row.key === key)?.name
    const from = name(moves.from)
    const to = name(moves.to)
    return from && to ? driverTitle(from, to, moves.way) : undefined
  }
  /** `before` is the draft it was, whose definitions leave with the terms taken out of it. */
  async function defaults(
    input: Draft,
    areaFallback?: string,
    before?: Pick<Draft, 'scope' | 'moves'>,
  ): Promise<Draft> {
    input = { ...input }
    for (const field of ['summary', 'body'] as const) {
      const markupField = field === 'summary' ? 'summaryMarkup' : 'bodyMarkup'
      const markup = input[markupField] ?? input[field]
      if (markup === undefined) continue
      const parsed = parseMentions(markup)
      if (input[markupField] !== undefined || parsed.mentions.length || parsed.errors.length) {
        input[markupField] = markup
        input[field] = parsed.text
      }
    }
    const definitionRows = await scopeDefinitions(input.scope, input.moves)
    // A reference the scope brought in goes when its term is taken out of the scope; one given
    // on its own stays.
    const kept = new Set(definitionRows.map((d) => d.ref))
    const dropped = new Set(
      before
        ? (await scopeDefinitions(before.scope, before.moves)).flatMap((d) =>
            kept.has(d.ref) ? [] : [d.ref],
          )
        : [],
    )
    const references = [
      ...new Set([
        ...(input.references ?? []).filter((ref) => !dropped.has(ref)),
        ...definitionRows.map((d) => d.ref),
      ]),
    ]
    const changeMarks = Object.fromEntries(
      Object.entries({
        ...Object.fromEntries(definitionRows.map((d) => [d.ref, d.change_mark])),
        ...input.changeMarks,
      }).filter(([ref]) => !dropped.has(ref)),
    )
    let area = input.areaId ?? areaFallback
    if (!area) {
      const rows = await tx.query<{ area_id: string }>(
        `select distinct area_id from serving_vocabulary((select seq from live_edition))
        where area_id is not null and (key=any($1::text[]) or definition_refs && $2::text[])`,
        [
          [...(input.scope?.metrics ?? []), ...(input.moves ? [input.moves.to] : [])],
          input.references ?? [],
        ],
      )
      if (rows.length === 1) area = rows[0]!.area_id
    }
    if (
      !area ||
      !(await tx.query('select 1 from areas where id=$1 and archived_at is null', [area])).length
    )
      throw new ORPCError('UNPROCESSABLE_CONTENT', { message: 'Choose an active domain.' })
    const [assigned] = await tx.query<{ person_id: string }>(
      `select a.person_id from area_assignments a join people p on p.id=a.person_id
      where a.area_id=$1 and a.role='owner' and a.valid_at @> now() and p.deactivated_at is null and p.erased_at is null
      order by a.person_id limit 1`,
      [area],
    )
    const issue = input.kind === 'issue'
    const driver = input.kind === 'driver'
    const draft: Draft = {
      kind: 'note',
      summary: '',
      scope: { metrics: [], dimensions: [], dimensionValues: [] },
      evidence: [],
      claimLevel: 'fact_only',
      riskLevel: defaultRiskFor(input.kind),
      audience: { kind: 'everyone' },
      notToConclude: 'cause not proven',
      replaces: [],
      conflicts: [],
      // An issue with an end date stops by itself; an open one gets its own default below.
      reviewDate: issue ? null : shiftDate(clock.today(), 90),
      // A driver starts as Always: a belief written today is meant for last March too (FR-150).
      ...(driver ? { validity: { start: DRIVER_ALWAYS_START, end: null } } : {}),
      ...(assigned ? { ownerId: assigned.person_id } : {}),
      ...input,
      title: input.title ?? [...(input.summary ?? '')].slice(0, 200).join(''),
      references,
      changeMarks,
      areaId: area,
    }
    // An open-ended item needs a review date (FR-127). A change to an item that ended starts with
    // none, so taking its end date away gives it the default a new draft has.
    if (!issue && draft.validity?.end === null && !draft.reviewDate)
      draft.reviewDate = shiftDate(clock.today(), 90)
    // A driver always has a check date, even with an end date (FR-127, FR-150), and its title is
    // the sentence its fields make, never typed.
    if (driver && !draft.reviewDate) draft.reviewDate = shiftDate(clock.today(), DRIVER_CHECK_DAYS)
    if (driver && draft.moves) draft.title = (await titleOfDriver(draft.moves)) ?? draft.title
    // FR-135: an issue with no end date is asked "Is this still going on?" a set number of days
    // after it starts, unless the author gave a review date. An issue written after it started
    // counts from today, so it is not past its review date the day it is published.
    const start = draft.validity?.start
    if (
      issue &&
      draft.validity?.end === null &&
      !draft.reviewDate &&
      start &&
      isCalendarDate(start)
    )
      draft.reviewDate = shiftDate(
        start > clock.today() ? start : clock.today(),
        await openIssueDays(tx),
      )
    return draft
  }
  async function seedItem(id: string): Promise<Draft> {
    const [row] = await tx.query<{ draft: Draft }>(
      `select jsonb_build_object(
      'kind',v.kind,'areaId',v.area_id,'title',v.title,'summary',v.summary,'scope',jsonb_build_object(
        'metrics',coalesce((select jsonb_agg(metric_key order by metric_key) from item_version_metrics where version_id=v.id),'[]'),
        'dimensions',coalesce((select jsonb_agg(dimension_key order by dimension_key) from item_version_dimensions where version_id=v.id),'[]'),
        'dimensionValues',coalesce((select jsonb_agg(jsonb_build_object('dimension',dimension_key,'value',value_key) order by value_key) from item_version_dimension_values where version_id=v.id),'[]')),
      'validity',jsonb_build_object('start',v.valid_from,'end',v.valid_until),'reviewDate',v.review_date,
      'evidence',coalesce((select jsonb_agg(jsonb_build_object('url',url,'quote',quote,'date',read_on) order by position) from item_version_evidence where version_id=v.id),'[]'),
      'references',coalesce((select jsonb_agg(definition_ref order by definition_ref) from item_version_refs where version_id=v.id),'[]'),
      'changeMarks',coalesce((select jsonb_object_agg(definition_ref,change_mark) from item_version_refs where version_id=v.id),'{}'),
      'claimLevel',v.claim,'riskLevel',v.risk,'audience',jsonb_build_object('kind','everyone'),
      'notToConclude',v.not_to_conclude,'replaces','[]'::jsonb,'conflicts',coalesce((select jsonb_agg(other_item_id order by other_item_id) from item_version_conflicts where version_id=v.id),'[]')) ||
      jsonb_strip_nulls(jsonb_build_object('ownerId',v.owner_id,'body',v.body,'summaryMarkup',v.summary_markup,'bodyMarkup',v.body_markup,'claimAuthority',v.claim_authority,'claimQuote',v.claim_quote,
        'moves',case when v.moves_from is not null then jsonb_build_object('from',v.moves_from,'to',v.moves_to,'way',v.moves_way,'part',v.moves_part) end)) as draft
      from item_version_service s join item_versions v on v.id=s.version_id
      where s.item_id=$1 and s.editions @> (select seq from live_edition) and cl_audience_allows(v.audience_groups)`,
      [id],
    )
    if (!row) throw new ORPCError('NOT_FOUND', { message: missing('this context item') })
    // The new draft starts from what the person may read of the item: not a link to a hidden one.
    const [draft] = await forReader(tx, [row.draft])
    return draft!
  }
  /**
   * A read's suggestion comes through `source`; a person's through the channel they used, or the
   * one only the service names (`via`): the question page, or writing help.
   */
  const channelOf = (
    input: z.infer<typeof createProposalSchema>,
    via?: ServiceChannel,
  ): ProposalRecord['channel'] => (author ? 'source' : (via ?? input.channel ?? 'form'))
  async function prepare(input: z.infer<typeof createProposalSchema>, via?: ServiceChannel) {
    let source: Draft = {}
    let itemId = input.itemId
    if (input.itemId) source = await seedItem(input.itemId)
    if (input.derivedFrom) {
      const prior = await getItem(input.derivedFrom)
      proposerOnly(prior)
      if (prior.state !== 'rejected')
        throw new ORPCError('CONFLICT', {
          message: 'You can start a new draft only from a rejected suggestion.',
        })
      if (input.itemId && (prior.action !== 'change' || input.itemId !== prior.itemId))
        throw new ORPCError('CONFLICT', {
          message: 'That suggestion is about a different context item.',
        })
      itemId = prior.action === 'change' ? (prior.itemId ?? undefined) : undefined
      source = prior.draft
    }
    const draft = await defaults({ ...source, ...input.draft }, undefined, source)
    const checks = await checkDraft(
      tx,
      draft,
      personId,
      channelOf(input, via),
      itemId ?? null,
      input.newValues ?? [],
    )
    return { draft, itemId: itemId ?? null, checks }
  }
  return {
    get,
    getItem,
    /**
     * A draft as saving it would keep it, though nothing is kept: over the item it changes, with
     * every default a new draft gets. The editor's Try it reads what Save would keep.
     */
    async completed(draft: Draft, itemId?: string): Promise<Draft> {
      const source = itemId ? await seedItem(itemId) : {}
      return defaults({ ...source, ...draft }, undefined, source.scope)
    },
    /** One proposal as the API returns it to the reader. */
    async read(id: string) {
      const [p] = await forReaders(tx, [await get(id)])
      return p!
    },
    async list(input: z.infer<typeof proposalListSchema>) {
      const limit = input.limit ?? 50
      const offset = input.offset ?? 0
      const [result] = await tx.query<Pick<ProposalListResult, 'rows' | 'total'>>(
        `with matches as materialized (
          select id,created_at from proposals where discarded_at is null
          and ($1::text is null or area_id=$1) and ($2::proposal_state is null or state=$2)
          and (not $3::boolean or proposer_id=cl_person()) and ($6::text is null or item_id=$6)),
        page as (select id,created_at from matches order by created_at desc,id limit $4 offset $5),
        records as (select ${fields} from proposals where id in (select id from page))
        select (select count(*)::int from matches) as total,
          coalesce((select jsonb_agg(records order by page.created_at desc,page.id)
            from records join page on records.id=page.id::text),'[]'::jsonb) as rows`,
        [
          input.areaId ?? null,
          input.state ?? null,
          input.own ?? false,
          limit,
          offset,
          input.itemId ?? null,
        ],
      )
      return {
        rows: await forReaders(tx, result?.rows ?? []),
        total: result?.total ?? 0,
        limit,
        offset,
      }
    },
    /**
     * The draft and level 1 findings a create would store, without storing anything: the import
     * dry run (FR-120) checks each entry exactly as the form's create does.
     */
    prepare,
    async create(
      input: z.infer<typeof createProposalSchema>,
      /**
       * `provenance` marks each field of a draft an agent wrote (FR-121); only `saveAgentDraft`
       * passes it, never a client.
       */
      options: {
        importBatchId?: string
        provenance?: (draft: Draft) => Provenance
        /**
         * The agent that sent it (FR-420), named on the proposal with its name now; only
         * `saveAgentDraft` passes it, for an agent's suggestion.
         */
        agentId?: string
        /**
         * Sent from a question link's page, which only the questions service passes, or started
         * in writing help, which only its own start does.
         */
        via?: ServiceChannel
      } = {},
    ) {
      const { draft, itemId, checks } = await prepare(input, options.via)
      rejectSensitive(draft)
      const channel = channelOf(input, options.via)
      const action = itemId ? 'change' : 'create'
      const reason = changeReason(input.reason, action)
      // The words of a change are written from the version the writer read: the one named, or else
      // the one agents get now. It stays that version until the change is decided.
      const [written] = itemId
        ? await tx.query<{ id: string }>(
            input.version === undefined
              ? `select s.version_id::text as id from item_version_service s join item_versions v on v.id=s.version_id
                  where s.item_id=$1 and s.editions @> (select seq from live_edition) and cl_audience_allows(v.audience_groups)`
              : 'select id::text as id from item_versions where item_id=$1 and version_no=$2 and cl_audience_allows(audience_groups)',
            input.version === undefined ? [itemId] : [itemId, input.version],
          )
        : []
      if (itemId && input.version !== undefined && !written)
        throw new ORPCError('CONFLICT', {
          message: 'That version of this context item does not exist, so nothing was saved.',
        })
      const provenance = options.provenance?.(draft) ?? null
      // Every field it holds is its writer's: the person's, or their agent's. A read's is nobody's.
      const agent = provenance?.by === 'agent' ? await agentName(options.agentId) : undefined
      const stamps = author
        ? {}
        : stampsAfter({}, {}, draft, {
            by: provenance?.by === 'agent' ? 'agent' : 'person',
            ...(agent ? { agent } : {}),
            revision: 1,
            at: clock.now().toISOString(),
          })
      const [p] = await tx.query<ProposalRecord>(
        `insert into proposals(action,area_id,item_id,proposer_id,channel,draft,draft_saved_at,draft_findings,derived_from,import_batch_id,provenance,reason,source_id,source_read_id,source_document_id,agent_id,agent_name,base_version_id,new_values,field_stamps)
        values($1,$2,$3,cl_person(),$4,$5,now(),$6,$7,$8,$9,$10,$11,$12,$13,$14,(select name from auth.agents where id=$14),$15,$16,$17)
        returning ${fields}`,
        [
          action,
          draft.areaId,
          itemId ?? null,
          channel,
          JSON.stringify(draft),
          JSON.stringify(checks.findings),
          input.derivedFrom ?? null,
          options.importBatchId ?? null,
          provenance ? JSON.stringify(provenance) : null,
          reason,
          author?.source ?? null,
          author?.read ?? null,
          author?.document ?? null,
          options.agentId ?? null,
          written?.id ?? null,
          JSON.stringify(input.newValues ?? []),
          JSON.stringify(stamps),
        ],
      )
      await event(p!, 'created', {})
      return p!
    },
    /**
     * `reason` left out keeps the stored one; null or empty clears it. `newValues` left out keeps
     * the values its writer added in "Applies to". `writer` is set when the person's agent
     * (write_draft) or writing help wrote it, with the mark of each field it wrote; only
     * `patchAgentDraft` passes it.
     */
    async save(
      id: string,
      revision: number,
      input: Draft,
      reasonInput?: string | null,
      {
        byDomainOwners = false,
        newValues: newValuesInput,
        writer,
      }: {
        byDomainOwners?: boolean
        newValues?: NewValues | undefined
        writer?: {
          by: DraftWriter
          marks: Partial<Record<MarkedField, FieldMark>>
          datesUncertain?: boolean
          /** The agent that wrote it, named in the history of this change. */
          agentId?: string
        }
      } = {},
    ) {
      const p = await current(id, revision)
      await writerOr(p, byDomainOwners)
      if (!editableBy(p, personId))
        throw new ORPCError('CONFLICT', {
          message: 'You can only edit a draft, or a suggestion sent back for changes.',
        })
      // No field of the editor says what a driver says yet (FR-150): a save without it keeps it.
      const kept =
        input.moves === undefined && p.draft.moves && (input.kind ?? p.draft.kind) === 'driver'
          ? { ...input, moves: p.draft.moves }
          : input
      const draft = await defaults(kept, p.areaId, p.draft)
      rejectSensitive(draft)
      const reason = reasonInput === undefined ? p.reason : changeReason(reasonInput, p.action)
      const newValues = newValuesInput ?? p.newValues
      const checks = await checkDraft(tx, draft, p.proposerId, p.channel, p.itemId, newValues)
      // A field the person changed is theirs from now on: it is marked confirmed (FR-121). One
      // their agent or writing help changed takes that writer's mark.
      const provenance =
        p.provenance || writer
          ? keepMarks(
              p.provenance ?? { by: writer!.by, fields: {}, flags: [] },
              p.draft,
              draft,
              writer,
            )
          : null
      // The update below is the next revision (proposals_guard): each changed field is stamped with it.
      const agent = await agentName(writer?.agentId)
      const stamps = stampsAfter(p.fieldStamps, p.draft, draft, {
        by: writer?.by ?? 'person',
        ...(agent ? { agent } : {}),
        revision: p.revision + 1,
        at: clock.now().toISOString(),
      })
      await tx.query(
        'update proposals set draft=$2,area_id=$3,draft_saved_at=now(),draft_findings=$4,provenance=$5,reason=$6,new_values=$7,field_stamps=$8 where id=$1',
        [
          id,
          JSON.stringify(draft),
          draft.areaId,
          JSON.stringify(checks.findings),
          provenance ? JSON.stringify(provenance) : null,
          reason,
          JSON.stringify(newValues),
          JSON.stringify(stamps),
        ],
      )
      const saved = await get(id)
      // The history names the agent on each of its writes, with the person as the actor (FR-420),
      // also on a draft the person started themselves; and writing help on each of its own.
      await event(
        agent ? { ...saved, agent: { id: writer!.agentId!, name: agent } } : saved,
        writer ? 'updated' : 'saved',
        {},
        writer?.by,
      )
      return saved
    },
    async submit(
      id: string,
      revision: number,
      { byDomainOwners = false }: { byDomainOwners?: boolean } = {},
    ) {
      const p = await current(id, revision)
      await writerOr(p, byDomainOwners)
      if (!editableBy(p, personId))
        throw new ORPCError('CONFLICT', {
          message: 'Only a draft, or a suggestion sent back for changes, can be sent for review.',
        })
      // Match edition_lock's key without granting write privileges on the live pointer.
      await tx.query(
        "select pg_advisory_xact_lock_shared(hashtextextended('context_layer.edition',0))",
      )
      const checks = await checkDraft(tx, p.draft, p.proposerId, p.channel, p.itemId, p.newValues)
      if (!checks.version || checks.findings.some((f) => f.severity === 'error'))
        throw new ORPCError('UNPROCESSABLE_CONTENT', {
          message: 'Fix the problems shown before you send it for review.',
          data: { findings: checks.findings },
        })
      const v = checks.version
      let item = p.itemId
      let previous = p.itemVersionId
      // A rescue changes a retired item (FR-814): it has no live version, and its first version
      // follows the one the Bin kept.
      const rescue = p.action === 'change' ? await rescueOf(tx, p.id) : null
      if (!item) {
        const [created] = await tx.query<{ id: string }>(
          'insert into items(kind) values($1) returning id',
          [v.kind],
        )
        item = created!.id
      } else {
        const [base] = await tx.query<{ id: string }>(
          `select v.id from item_version_service s join item_versions v on v.id=s.version_id
          where s.item_id=$1 and s.editions @> (select seq from live_edition) and cl_audience_allows(v.audience_groups)`,
          [item],
        )
        // A resubmitted create has no live version yet. A change may change the kind (FR-139).
        if (p.action === 'change' && !rescue && !base)
          throw new ORPCError('CONFLICT', { message: 'The published context item is gone.' })
        if (rescue && base)
          throw new ORPCError('CONFLICT', {
            message:
              'Agents get this context item again since it was restored, so this suggestion is out of date.',
          })
        // A change hangs on the version its writer read, however often it is sent, so another
        // publish since then shows as stale instead of being taken away. A check since then changes
        // no words: it hangs on the version agents get now.
        const [read] = await tx.query<{ id: string | null }>(
          'select base_version_id::text as id from proposals where id=$1',
          [p.id],
        )
        let written = read?.id ?? null
        if (written && base && written !== base.id) {
          const [moved] = await tx.query<{ versionNo: number; same: boolean; by: string | null }>(
            `select v.version_no as "versionNo", v.core_digest = b.core_digest as same,
                (select pe.display_name from decisions d join people pe on pe.id = d.decided_by
                  where d.item_version_id = v.id and d.outcome = 'accept'
                  order by d.decided_at desc limit 1) as by
               from item_versions v, item_versions b where v.id = $1 and b.id = $2`,
            [base.id, written],
          )
          if (!moved?.same)
            throw new ORPCError('CONFLICT', {
              message: `${moved?.by ?? 'Someone'} published a change to this context item after you opened it, so nothing was saved. Reload it to see their words; yours stay here.`,
              data: { stale: { version: moved?.versionNo ?? 0 } },
            })
          written = base.id
        }
        previous = written ?? base?.id ?? previous ?? rescue?.versionId ?? null
      }
      // A value the writer added in "Applies to" takes its key now, so the version can name it: it
      // goes live only when an owner publishes the item (values without figures).
      const added = addedValues(
        { ...(p.draft.scope ? { scope: p.draft.scope } : {}), newValues: p.newValues },
        new Set(),
      ).map((value) => value.key)
      if (added.length)
        await tx.query(
          `insert into vocab_terms(key,kind) select k,'dimension_value' from unnest($1::text[]) k
           on conflict (key) do nothing`,
          [added],
        )
      // An owner's or an admin's words in a suggestion that waits for them (Edit then publish)
      // supersede the version its writer sent, and name who edited it.
      const edit = p.state === 'submitted' || p.state === 'in_review'
      const version = edit
        ? await insertVersion(tx, item, v, p.itemVersionId, { editedBy: personId! })
        : await insertVersion(tx, item, v, previous)
      const [area] = await tx.query<{ review_days: number }>(
        'select review_days from areas where id=$1',
        [p.areaId],
      )
      const due = addWorkingDays(clock.now().toISOString(), area!.review_days)
      await tx.query(
        `update proposals set state=case when $6::boolean then state else 'submitted' end,
        item_id=$2,item_version_id=$3,submitted_at=now(),due_at=$4,
        claimed_by=case when $6::boolean then claimed_by end,claimed_at=case when $6::boolean then claimed_at end,
        draft_findings=$5 where id=$1`,
        [id, item, version.id, due, JSON.stringify(checks.findings), edit],
      )
      await tx.query(
        `insert into check_results(item_version_id,level,outcome,inputs_digest,details) values($1,'format',$2,decode($3,'hex'),$4)`,
        [
          version.id,
          formatOutcome(checks.findings),
          version.digest,
          JSON.stringify({ findings: checks.findings }),
        ],
      )
      const submitted = await get(id)
      await event(submitted, 'submitted', { versionId: version.id })
      await event(submitted, 'checked', { level: 'format', findings: checks.findings })
      return submitted
    },
    async withdraw(id: string, revision: number, reason: string) {
      // A proposed term is withdrawn the same way: it never had an item draft to edit.
      const term = await get(id, true).catch(() => null)
      const p =
        term?.subject === 'vocabulary'
          ? term.revision === revision
            ? term
            : conflict(term)
          : await current(id, revision)
      proposerOnly(p)
      if (!['submitted', 'in_review', 'changes_requested'].includes(p.state))
        throw new ORPCError('CONFLICT', {
          message:
            'This suggestion was decided already. Nothing was changed. Open it to see what happened.',
        })
      rejectSensitive(reason)
      rejectMentions(reason)
      await tx.query(
        "update proposals set state='withdrawn',closed_at=now(),reason=$2 where id=$1",
        [id, reason],
      )
      const withdrawn = await get(id)
      await event(withdrawn, 'withdrawn', { reason })
      return withdrawn
    },
    /**
     * Its writer discards a draft that was never sent (withdraw is for a sent proposal): a draft is
     * theirs alone (FR-139). The row stays for its timeline and audit entries, and reads as not
     * found.
     */
    async discard(id: string, revision: number) {
      const p = await current(id, revision)
      proposerOnly(p)
      if (p.state !== 'draft')
        throw new ORPCError('CONFLICT', {
          message:
            'Only a draft can be discarded. To take back a suggestion you sent, withdraw it.',
        })
      const [discarded] = await tx.query<{ revision: number; discardedAt: string }>(
        'update proposals set discarded_at=now() where id=$1 returning revision,discarded_at::text as "discardedAt"',
        [id],
      )
      await event({ ...p, revision: discarded!.revision }, 'discarded')
      return { id, discardedAt: discarded!.discardedAt }
    },
    /**
     * Before an agent's draft is saved (FR-121): the accepted items whose scope and dates overlap
     * it (FR-109) or whose title or summary reads like it (a trigram score from 0 to 1), and the
     * person's own open proposals that overlap it. Nothing about other people's proposals.
     */
    async matches(draft: Draft, itemId: string | null) {
      const accepted = await tx.query<{
        id: string
        title: string
        kind: ItemKind
        overlaps: boolean
        score: number | null
      }>(
        `with alike as (select item_id,score from cl_similar_items($3,$4))
         select v.item_id as id,v.title,v.kind::text as kind,
           coalesce(cl_scopes_overlap($1::jsonb,${servedScope}),false) as overlaps,s.score::float8 as score
         from serving_items((select seq from live_edition)) v left join alike s on s.item_id=v.item_id
         where cl_audience_allows(v.audience_groups) and v.item_id is distinct from $2
           and (s.item_id is not null or coalesce(cl_scopes_overlap($1::jsonb,${servedScope}),false))
         order by s.score desc nulls last,v.item_id limit 20`,
        [JSON.stringify(draft), itemId, draft.title ?? null, draft.summary ?? null],
      )
      const own = await tx.query<Overlapping>(
        `select p.id::text,p.number::float8 as number,coalesce(v.title,p.draft->>'title','Untitled proposal') as title,
           coalesce(v.kind::text,p.draft->>'kind','note') as kind,p.state::text as state
         from proposals p left join item_versions v on v.id=p.item_version_id
         where p.proposer_id=cl_person() and p.subject='item' and p.action in ('create','change') and p.discarded_at is null
           and p.state in ('draft','submitted','in_review','changes_requested') and coalesce(cl_scopes_overlap($1::jsonb,p.draft),false)
         order by p.number limit 20`,
        [JSON.stringify(draft)],
      )
      return { accepted, ownProposals: own }
    },
  }
}

export type ProposalsService = ReturnType<typeof createProposalsService>
