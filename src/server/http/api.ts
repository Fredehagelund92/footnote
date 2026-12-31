import { createHash } from 'node:crypto'
import compress from '@fastify/compress'
import { fallbackORPCErrorMessage, onError, ORPCError } from '@orpc/client'
import { SmartCoercionPlugin } from '@orpc/json-schema'
import { OpenAPIGenerator } from '@orpc/openapi'
import { OpenAPIHandler } from '@orpc/openapi/fastify'
import { implement, ValidationError } from '@orpc/server'
import { ZodToJsonSchemaConverter } from '@orpc/zod/zod4'
import type { FastifyInstance, FastifyRequest, FastifyReply } from 'fastify'
import { API_PREFIX, contract } from '../../contract/index.ts'
import { missing, notAllowed, refusalOfCode, refusals } from '../../contract/refusals.ts'
import { forRequest, type Database, type Queryable } from '../db/database.ts'
import { todayIn, type Clock } from '../clock.ts'
import type { Calendar } from '../../domain/dates.ts'
import {
  createProposalsService,
  retryWrite,
  type ProposalsService,
} from '../modules/proposals/index.ts'
import {
  archivedAreas,
  createArea,
  createAreasService,
  deleteEmptyArea,
  describeArea,
} from '../modules/areas/index.ts'
import {
  activeStops,
  listEditions,
  rollbackPreview,
  rollbackTo,
  setStop,
} from '../modules/editions/index.ts'
import { createEvalsService } from '../modules/evals/index.ts'
import {
  clearLeftDrafts,
  draftAbout,
  exportAudit,
  exportEdition,
  importItems,
  leftDrafts,
  knownTools,
  listClients,
  listSettings,
  plainReason,
  readAboutFacts,
  readCalendar,
  readWorkspace,
  saveClient,
  scriptedAboutModel,
  searchAudit,
  setSetting,
  setTool,
  verifyAudit,
} from '../modules/admin/index.ts'
import { operationsView, type JobRunner } from '../modules/jobs/index.ts'
import { ITEM_FILE_MAX_LENGTH } from '../../domain/item-file.ts'
import { TERM_BATCH_BODY_MAX } from '../../contract/review.ts'
import { itemJsonSchema } from '../../domain/item-version.ts'
import {
  checkModelSetting,
  checkWords,
  keyRefused,
  readModelSettings,
  readSpendLimits,
  roleModels,
  type ModelChecks,
  type ModelChoice,
  type ModelPort,
} from '../modules/models/index.ts'
import { errorCode } from '../observability/logger.ts'
import { labelOperation } from '../observability/metrics.ts'
import { createLimiter } from './rate-limit.ts'
import {
  agentFor,
  connectInfo,
  autoPublishState,
  domainPolicies,
  endPolicy,
  listAgents,
  readTryItQuestion,
  setAgentTool,
  setPolicy,
  switchAutoPublish,
} from '../modules/agents/index.ts'
import {
  createAccessKey,
  listAccessKeys,
  renameAccessKey,
  revokeAccessKey,
} from '../modules/access-keys/index.ts'
import {
  askedThisWeek,
  askLoop,
  createAskTools,
  createBundleCache,
  createKeptReads,
  liveEditionKey,
  liveServingBundle,
  readAboutBusiness,
  readLoopLimits,
  readAssistantModel,
  scriptedLoopModel,
  replayTopic,
  toolReadsIn,
  type TurnReads,
  type BundleCache,
  type AskTrace,
} from '../modules/answer/index.ts'
import {
  createNamesService,
  createValueChanges,
  createValuesService,
  createReviewPath,
  createReviewService,
  type ReviewService,
} from '../modules/review/index.ts'
import { createConflictsService } from '../modules/conflicts/index.ts'
import { createContextService } from '../modules/context/index.ts'
import { createTermsService } from '../modules/terms/index.ts'
import { createInboxFeedService } from '../modules/inbox/index.ts'
import { createCommentsService } from '../modules/comments/index.ts'
import { createQuestionsService } from '../modules/questions/index.ts'
import {
  createReportsService,
  rateAnswer,
  ratingsPerMinute,
  takeBackRating,
} from '../modules/reports/index.ts'
import { createSharedChatsService } from '../modules/shared-chats/index.ts'
import {
  can,
  checkMutation,
  createInvites,
  listInvites,
  listMembers,
  memberActivity,
  lookupInvite,
  type OidcSignIn,
  removeMember,
  resendInvite,
  restoreMember,
  revokeInvite,
  setMemberRole,
  setOwners,
  changeGrant,
  cookieAge,
  holdsDemo,
  sessionCookie,
  createPeopleService,
  type SignIn,
} from '../modules/auth/index.ts'
import { alreadySetUp } from '../../contract/auth.ts'
import type { HostingValue } from '../../contract/admin.ts'
import { createAlertsService } from '../modules/alerts/index.ts'
import {
  createCatalogueService,
  createFamilyMeaningService,
  createFamilySplitService,
} from '../modules/catalogue/index.ts'
import {
  createWorkspaceSources,
  noSecretStore,
  ConnectorRegistry,
  readNow,
  withdrawDisconnected,
  type TransactionHooks,
  type WorkspaceSources,
} from '../modules/connectors/index.ts'
import { createGapsService, gapReportsPerMinute, reportGap } from '../modules/gaps/index.ts'
import { createLibraryService } from '../modules/library/index.ts'
import { createObservabilityService, readerScope } from '../modules/observability/index.ts'
import {
  adoptPublished,
  createSavedQuestionsService,
  runCheck,
} from '../modules/saved-questions/index.ts'
import { createVocabularyService } from '../modules/vocabulary/index.ts'
import type { LoginServer } from '../modules/oauth/index.ts'
import {
  createPageReader,
  linkReaderFor,
  pastedLink,
  type PageReader,
} from '../modules/web/index.ts'
import {
  readWritingHelp,
  requireShortEnough,
  requireWritingHelp,
  takeTurn,
  writingHelpTurn,
} from '../modules/writing-help/index.ts'
import { ownDraft } from '../mcp/draft-session.ts'
import { productName } from '../brand.ts'
import { personTools } from '../../domain/agents.ts'
import { footnoteVersion } from '../version.ts'

export interface ApiServices {
  signIn: SignIn
  database: Database
  clock: Clock
  origins: readonly string[]
  /** The language model port for evaluations and Ask's words (the mock unless MODELS=live). */
  models: ModelPort
  /** What a run of Ask's cases hears or replaces. Never set by the service. */
  askTrace?: AskTrace
  /**
   * The model writing help's loop asks in place of Ask's, such as a scripted one in a test. Never
   * set by the service: without it, writing help is there only with a real model (MODELS=live).
   */
  writingHelpModel?: ModelChoice
  /** The model check, with real models: made again by an Ask turn, or after a role's setting changes. */
  modelChecks?: ModelChecks
  /** The MCP server's public address (`MCP_RESOURCE_URL`); null when this app serves no MCP. */
  mcpAddress?: string | null
  /** The built-in login server for agents; without it there is nothing to approve or list. */
  login?: LoginServer
  /** The scheduled jobs, for the operations view and manual runs (FR-810). */
  jobs: Pick<JobRunner, 'overview' | 'runNow'>
  /** The definition sources this server reads, for how each is configured (Sources). */
  sources?: Pick<ConnectorRegistry, 'list'>
  /** The sources administrators add, with the secret store that keeps their tokens. */
  workspaceSources?: WorkspaceSources
  /** Opens a web page a person links, to draft from it; the public web only by default. */
  readPage?: PageReader
  /** FOOTNOTE_PROFILE_LABEL: the name the header and the sign-in page show; none by default. */
  profileLabel?: string | null
  /** What Settings, Hosting shows an Admin (config/hosting.ts); none by default. */
  hosting?: readonly HostingValue[]
}
type RequestContext = { request: FastifyRequest; reply: FastifyReply }
/** For work in a transaction of its own, which keeps nothing outside the database. */
const noHooks: TransactionHooks = { onCommit: () => {}, onRollback: () => {} }
/** A retry key of 128 random bits: 32 hex digits or a version 4 UUID (the web binding's). */
const randomRetryKey =
  /^(?:[0-9a-f]{32}|[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12})$/i
const idempotencyKey = (context: RequestContext) =>
  context.request.headers['idempotency-key'] as string | undefined

/**
 * The services one request reads and writes through, inside its transaction, as its person: what
 * every handler gets beside the transaction and the session. Ask's tools read through the same ones
 * (src/server/modules/answer/tools.ts), so they read what the person's own pages read.
 */
export function requestServices(
  tx: Queryable,
  personId: string,
  {
    clock,
    answerBundles,
    models,
    hooks,
  }: {
    clock: Clock
    answerBundles: BundleCache
    models: ModelPort
    hooks: TransactionHooks
  },
) {
  const proposals = createProposalsService(tx, clock, personId)
  const review = createReviewService(tx, clock)
  const names = createNamesService(tx)
  const gaps = createGapsService(tx)
  const comments = createCommentsService(tx)
  const reviewPath = createReviewPath(
    tx,
    clock,
    answerBundles,
    review,
    (id) => proposals.get(id),
    comments,
  )
  const library = createLibraryService(tx, clock)
  const context = createContextService(tx, clock, answerBundles, {
    library,
    proposals,
    review,
    path: reviewPath,
  })
  return {
    library,
    context,
    conflicts: createConflictsService(tx, clock, answerBundles, {
      library,
      proposals,
      review,
      path: reviewPath,
      comments,
    }),
    catalogue: createCatalogueService(tx, clock),
    familyMeaning: createFamilyMeaningService(tx),
    familySplit: createFamilySplitService(tx),
    terms: createTermsService(tx),
    areas: createAreasService(tx),
    people: createPeopleService(tx),
    vocabulary: createVocabularyService(tx),
    values: createValuesService(tx),
    valueChanges: createValueChanges(tx, clock),
    proposals,
    review,
    path: reviewPath,
    cards: createInboxFeedService(tx, clock, answerBundles, {
      review,
      path: reviewPath,
      gaps,
      comments,
      names,
      context,
    }),
    names,
    comments,
    reports: createReportsService(tx),
    questions: createQuestionsService(tx, clock, answerBundles, { proposals, review }),
    sharedChats: createSharedChatsService(tx),
    gaps,
    evals: createEvalsService(tx, { port: models, clock }),
    observability: createObservabilityService(tx, clock),
    saved: createSavedQuestionsService(tx, clock, answerBundles),
    alerts: createAlertsService(tx),
    hooks,
  }
}

/**
 * Ask's tools for one request, as its person (FR-718.1): they read through the request's own
 * services, inside its transaction, and write nothing.
 */
export function askToolsOf(
  tx: Queryable,
  clock: Clock,
  answerBundles: BundleCache,
  services: ReturnType<typeof requestServices>,
  calendar: Calendar,
  kept?: TurnReads,
) {
  return createAskTools(
    toolReadsIn(
      tx,
      clock,
      answerBundles,
      { ...services, people: () => listMembers(tx) },
      calendar,
      kept,
    ),
  )
}

export function createRouter({
  database,
  signIn,
  clock,
  origins,
  models,
  mcpAddress = null,
  login,
  jobs,
  sources,
  workspaceSources = createWorkspaceSources({
    secrets: noSecretStore,
    registry: new ConnectorRegistry([...(sources?.list() ?? [])]),
  }),
  readPage = createPageReader(),
  askTrace,
  writingHelpModel,
  modelChecks,
  profileLabel = null,
  hosting = [],
}: ApiServices) {
  const limitGapReports = createLimiter(() => clock.now())
  // The editions the answer engine reads, kept until they change: one for every person.
  const answerBundles = createBundleCache()
  // Each person's reads of their workspace, kept between their turns of Ask.
  const keptReads = createKeptReads()
  // Whether Ask answers with an AI model, or with the scripted reader (MODELS=mock), for the page.
  const modelConnected = models.mode === 'live'
  const os = implement(contract).$context<RequestContext>()
  /**
   * Who is asking, and whether they may: their session, the operation's permission and, for a
   * change, its origin and CSRF token. Names the person in the transaction (`cl.person_id`).
   */
  const admit = async (tx: Queryable, context: RequestContext, path: readonly string[]) => {
    const session = await signIn.currentSession(tx, context.request.headers.cookie)
    const operation = path.join('.')
    labelOperation(context.request, operation)
    if (!can(session?.person ?? null, operation))
      throw new ORPCError(session ? 'FORBIDDEN' : 'UNAUTHORIZED', {
        message: session ? refusals.forbidden : refusals.signedOut,
      })
    if (!['GET', 'HEAD', 'OPTIONS'].includes(context.request.method)) {
      checkMutation(
        context.request,
        session,
        origins,
        operation === 'auth.signIn' || operation === 'auth.setUp',
      )
    }
    await tx.query("select set_config('cl.person_id',$1,true)", [session?.person.id ?? ''])
    return session
  }
  /**
   * A signed-in operation that waits on the network, outside any transaction: it is admitted in a
   * short one, and opens its own, so no connection is held while it waits and it never asks the
   * pool for a second connection while holding one.
   */
  const signedIn = os.use(async ({ context, next, path }) => {
    const session = await database.transaction(null, (tx) => admit(tx, context, path), {
      requestId: context.request.id,
    })
    if (!session) throw new ORPCError('UNAUTHORIZED', { message: refusals.signedOut })
    return next({ context: { person: session.person.id } })
  })
  const authorized = os.use(async ({ context, next, path }) => {
    // Work outside the database that must follow the transaction's outcome, such as a secret
    // file written for a source: kept on commit, removed on rollback.
    const committed: (() => Promise<void>)[] = []
    const rolledBack: (() => Promise<void>)[] = []
    const hooks: TransactionHooks = {
      onCommit: (work) => void committed.push(work),
      onRollback: (work) => void rolledBack.push(work),
    }
    const settle = async (works: (() => Promise<void>)[]) => {
      for (const work of works)
        await work().catch((error: unknown) =>
          // Names the failure only: the hooks handle secrets, so no detail is logged.
          context.request.log.error(
            { error: error instanceof Error ? error.name : 'unknown' },
            'work after the transaction failed',
          ),
        )
    }
    let result
    try {
      result = await database.transaction(
        null,
        async (tx) => {
          const session = await admit(tx, context, path)
          return next({
            context: {
              tx,
              session,
              ...requestServices(tx, session?.person.id ?? '', {
                clock,
                answerBundles,
                models,
                hooks,
              }),
            },
          })
        },
        { requestId: context.request.id },
      )
    } catch (error) {
      await settle(rolledBack)
      throw error
    }
    await settle(committed)
    return result
  })
  /** Submit runs the review engine's level 2 and 3 checks at once, on every channel. */
  const submitForReview =
    (context: { proposals: ProposalsService; review: ReviewService }) =>
    async (id: string, revision: number) => {
      const submitted = await context.proposals.submit(id, revision)
      await context.review.checkSubmitted(submitted.id)
      return submitted
    }
  /**
   * After a publish from the review commits, the saved questions it moved take what they say now
   * as their saved answer (FR-526), apart from the publish: a failure is logged, never the
   * publish's.
   */
  const adoptAfterCommit = (
    context: RequestContext & {
      hooks: TransactionHooks
      session: { person: { id: string } } | null
    },
    itemIds: string[],
  ) => {
    const person = context.session?.person.id
    if (!person || !itemIds.length) return
    context.hooks.onCommit(async () => {
      await adoptPublished(
        forRequest(database, context.request.id),
        clock,
        answerBundles,
        person,
        itemIds,
      )
    })
  }
  const webOrigin = (request: FastifyRequest) =>
    origins[0] ?? new URL(`${request.protocol}://${request.headers.host}`).origin
  /**
   * A source added or changed is due at once: its first read starts after the change commits,
   * unless the job runner is not running, when the runner's next turn reads it.
   */
  const readSoon = (hooks: TransactionHooks) =>
    hooks.onCommit(async () => {
      await jobs.runNow('connectors.sync')
    })
  /** Runs a scheduled job now, and says whether the job runner took it. */
  const runJob = async (name: string) => {
    const result = await jobs.runNow(name)
    return { result, ran: result.outcome !== 'unknown_job' && result.outcome !== 'not_running' }
  }
  const found = <T>(value: T | null): T => {
    if (value === null) throw new ORPCError('NOT_FOUND', { message: missing('what you asked for') })
    return value
  }
  /**
   * Ask's loop for one turn (FR-718 to FR-720): what it needs is read inside the request, which
   * then ends; the loop runs after it, and each of its reads, spending checks and meter lines is a
   * transaction of its own as the person, so no turn holds a connection while its model works.
   */
  const loopTurn = async (
    context: RequestContext &
      ReturnType<typeof requestServices> & {
        tx: Queryable
        session: { person: { id: string } } | null
      },
    input: Parameters<typeof askLoop>[1],
    signal: AbortSignal | undefined,
  ) => {
    const person = context.session!.person.id
    // Nothing shared with agents yet: refused, as the look-up refuses it.
    await liveServingBundle(context.tx, answerBundles)
    const edition = (await liveEditionKey(context.tx))!
    const live = models.mode === 'live'
    // The assistant's model is checked meanwhile when it is not checked yet, or its check could not
    // tell and is due again (models/capability.ts).
    if (live && modelChecks)
      void modelChecks.of(await readAssistantModel(context.tx, models), 'assistant')
    const { steps, seconds } = await readLoopLimits(context.tx)
    const about = await readAboutBusiness(context.tx)
    const model =
      askTrace?.loopModel ??
      (live ? await readAssistantModel(context.tx, models) : scriptedLoopModel())
    const limits = live ? await readSpendLimits(context.tx, 'assistant') : null
    const scope = await readerScope(context.tx)
    const areas = await context.areas.list()
    // The workspace's calendar, read once a turn: every read of the turn counts on the same today.
    const calendar = await readCalendar(context.tx)
    const log = context.request.log
    // What the turn reads of the person's workspace, read once for all its transactions, and
    // what their last turn read of it while it has not changed.
    const kept = keptReads.turn(person, edition)
    return askLoop(
      {
        database: forRequest(database, context.request.id),
        person,
        toolsIn: (tx) =>
          askToolsOf(
            tx,
            clock,
            answerBundles,
            requestServices(tx, person, { clock, answerBundles, models, hooks: noHooks }),
            calendar,
            kept,
          ),
        model,
        limits,
        asker: {
          admin: scope.admin,
          owns: areas.filter((a) => scope.areas.includes(a.id)).map((a) => a.name),
        },
        about,
        today: todayIn(clock, calendar.timeZone),
        timeZone: calendar.timeZone,
        calendar,
        steps,
        timeoutMs: seconds * 1000,
        ...(signal ? { signal } : {}),
        // Names the failure and its status only, never the question, the chat or what was read.
        onError: (error) =>
          keyRefused(error)
            ? log.error({ error: errorCode(error) }, 'ask loop: the model provider refused the key')
            : log.warn({ error: errorCode(error) }, 'ask loop'),
        ...(askTrace?.onLoopTurn ? { onTurn: askTrace.onLoopTurn } : {}),
        domains: areas.map((a) => a.name),
        // What the answer catalogue did, by the kind proposed and the entry or why the loop
        // answered, so the next entries are built for what people ask: never the words.
        onPlan: (planned) => {
          log.info(planned, 'ask catalogue')
          askTrace?.onPlan?.(planned)
        },
      },
      input,
    )
  }
  // Writing help asks a real model, or the one a test gave it: with neither it is not there.
  const helpModelThere = models.mode === 'live' || !!writingHelpModel
  /**
   * One turn of writing help: what it needs is read inside the request, which then ends; the loop
   * runs after it, and each of its reads, writes, spending checks and meter lines is a transaction
   * of its own as the person, so no turn holds a connection while its model works. Everything
   * that refuses a turn refuses it here, before it is counted and before anything is sent.
   */
  const helpTurn = async (
    context: RequestContext &
      ReturnType<typeof requestServices> & {
        tx: Queryable
        session: { person: { id: string } } | null
      },
    input: { draftId: string; message: string; turns?: { said: string; reply: string }[] },
    signal: AbortSignal | undefined,
  ) => {
    const person = context.session!.person.id
    const settings = await readWritingHelp(context.tx)
    requireWritingHelp(settings, helpModelThere)
    requireShortEnough(input.message, settings)
    // Row security lets an owner read a suggestion sent to them: only the writer's own draft is
    // written in, and one that was sent is no draft any more.
    const draft = await context.proposals.read(input.draftId).catch(() => null)
    if (!ownDraft(draft, person) || draft.state !== 'draft')
      throw new ORPCError('NOT_FOUND', { message: "This draft isn't here any more." })
    await takeTurn(context.tx)
    const live = models.mode === 'live'
    const model = writingHelpModel ?? (await readAssistantModel(context.tx, models))
    const limits = live ? await readSpendLimits(context.tx, 'writing_help') : null
    const about = await readAboutBusiness(context.tx)
    const calendar = await readCalendar(context.tx)
    const db = forRequest(database, context.request.id)
    const log = context.request.log
    return writingHelpTurn(
      {
        database: db,
        clock,
        person,
        // Ask's reads, as the person, without their drafts: writing help reads published context.
        toolsIn: (tx) =>
          createAskTools({
            ...toolReadsIn(
              tx,
              clock,
              answerBundles,
              {
                ...requestServices(tx, person, { clock, answerBundles, models, hooks: noHooks }),
                people: () => listMembers(tx),
              },
              calendar,
            ),
            pending: () => Promise.resolve([]),
          }),
        readLink: linkReaderFor(db, readPage, person),
        model,
        limits,
        about,
        today: todayIn(clock, calendar.timeZone),
        timeZone: calendar.timeZone,
        ...(signal ? { signal } : {}),
        // Names the failure and its status only, never the message, the draft or what was read.
        onError: (error) =>
          keyRefused(error)
            ? log.error(
                { error: errorCode(error) },
                'writing help: the model provider refused the key',
              )
            : log.warn({ error: errorCode(error) }, 'writing help'),
      },
      { draft, message: input.message, ...(input.turns ? { turns: input.turns } : {}) },
    )
  }
  /** Checks each role's model again after a change of its setting, without waiting for it. */
  const checkAfterChange = (context: { tx: Queryable; hooks: TransactionHooks }, key: string) => {
    if (!modelChecks || models.mode !== 'live' || !key.startsWith('models.')) return
    context.hooks.onCommit(async () => {
      const settings = await readModelSettings(database)
      for (const { role, choice } of roleModels(models, settings))
        void modelChecks.of(choice, role).catch(() => {})
    })
  }
  // Each procedure names its own middleware: almost all run in one transaction as the person
  // (authorized), and the few that wait on the network open their own (signedIn).
  return os.router({
    proposals: {
      create: authorized.proposals.create.handler(({ context, input }) =>
        retryWrite(
          context.tx,
          context.request.headers['idempotency-key'] as string | undefined,
          'proposals.create',
          input,
          () => context.proposals.create(input),
        ),
      ),
      list: authorized.proposals.list.handler(({ context, input }) =>
        context.proposals.list(input),
      ),
      get: authorized.proposals.get.handler(({ context, input }) =>
        context.proposals.read(input.id),
      ),
      submit: authorized.proposals.submit.handler(({ context, input }) =>
        retryWrite(
          context.tx,
          context.request.headers['idempotency-key'] as string | undefined,
          'proposals.submit',
          input,
          () => submitForReview(context)(input.id, input.revision),
        ),
      ),
      withdraw: authorized.proposals.withdraw.handler(({ context, input }) =>
        context.proposals.withdraw(input.id, input.revision, input.reason),
      ),
    },
    review: {
      sheet: authorized.review.sheet.handler(({ context, input }) => context.path.sheet(input.id)),
      sheets: authorized.review.sheets.handler(async ({ context, input }) => ({
        sheets: await context.path.sheets(input.ids),
      })),
      markRead: authorized.review.markRead.handler(({ context, input }) =>
        context.path.markRead(input),
      ),
      publish: authorized.review.publish.handler(async ({ context, input }) => {
        const published = await retryWrite(
          context.tx,
          idempotencyKey(context),
          'review.publish',
          input,
          () => context.path.publish(input),
        )
        if (published.proposal.action !== 'retire' && published.proposal.itemId)
          adoptAfterCommit(context, [published.proposal.itemId])
        return published
      }),
      return: authorized.review.return.handler(({ context, input }) =>
        retryWrite(context.tx, idempotencyKey(context), 'review.return', input, () =>
          context.path.returnWithNote(input),
        ),
      ),
      close: authorized.review.close.handler(({ context, input }) =>
        retryWrite(context.tx, idempotencyKey(context), 'review.close', input, () =>
          context.path.close(input),
        ),
      ),
      publishRead: authorized.review.publishRead.handler(async ({ context, input }) => {
        const done = await retryWrite(
          context.tx,
          idempotencyKey(context),
          'review.publishRead',
          input,
          () => context.path.publishRead(input.ids),
        )
        const items = await context.tx.query<{ id: string }>(
          `select item_id as id from proposals
            where id = any($1::uuid[]) and action <> 'retire' and item_id is not null`,
          [done.published.map((p) => p.id)],
        )
        adoptAfterCommit(
          context,
          items.map((i) => i.id),
        )
        return done
      }),
      proposeRetirement: authorized.review.proposeRetirement.handler(({ context, input }) =>
        retryWrite(context.tx, idempotencyKey(context), 'review.proposeRetirement', input, () =>
          context.review.proposeRetirement(input.id, input.reason),
        ),
      ),
    },
    editions: {
      list: authorized.editions.list.handler(({ context, input }) =>
        listEditions(context.tx, input.limit, input.offset),
      ),
      export: authorized.editions.export.handler(({ context, input }) =>
        exportEdition(context.tx, input.label),
      ),
      rollback: authorized.editions.rollback.handler(({ context, input }) =>
        retryWrite(context.tx, idempotencyKey(context), 'editions.rollback', input, () =>
          rollbackTo(context.tx, input.label, input.note),
        ),
      ),
      rollbackPreview: authorized.editions.rollbackPreview.handler(({ context, input }) =>
        rollbackPreview(context.tx, input.label),
      ),
    },
    serving: {
      stops: authorized.serving.stops.handler(async ({ context }) => {
        const stops = await activeStops(context.tx)
        if (context.session!.person.permissions.roles.includes('administrator')) return stops
        // Everyone else gets only what the banner says: what is stopped, since when and why.
        return stops.map(({ at, scope, areaId, itemId, reason }) => ({
          at,
          scope,
          areaId,
          itemId,
          reason,
        }))
      }),
      setStop: authorized.serving.setStop.handler(({ context, input }) =>
        setStop(context.tx, input),
      ),
    },
    auth: {
      methods: authorized.auth.methods.handler(async ({ context }) => {
        // The demo: its own sign-in, or the demo loaded, whose sandbox domain only the demo's
        // seed makes (db/seed). An install with its own data on the dev picker is not the demo.
        const install = {
          demo: signIn.method === 'demo' || (await holdsDemo(context.tx)),
          profileLabel,
          first: await signIn.first(context.tx),
        }
        return signIn.method === 'oidc'
          ? {
              method: 'oidc' as const,
              name: (signIn as OidcSignIn).label,
              start: `${API_PREFIX}/auth/oidc/start`,
              ...install,
            }
          : { method: signIn.method, name: null, start: null, ...install }
      }),
      people: authorized.auth.people.handler(({ context }) => signIn.choices(context.tx)),
      signIn: authorized.auth.signIn.handler(async ({ context, input }) => {
        const login = await signIn.signIn(
          context.tx,
          input.email.toLowerCase(),
          context.request.headers.cookie,
        )
        if (!login)
          throw new ORPCError('UNAUTHORIZED', {
            message:
              "We couldn't sign you in. Nothing was changed. Check the email address, then try again.",
          })
        context.reply.header(
          'set-cookie',
          sessionCookie(
            login.token,
            context.request.protocol === 'https',
            cookieAge(signIn.lifetime),
          ),
        )
        return { ...login.session, profileLabel, modelConnected }
      }),
      // The first person says who they are and names the workspace, as its admin from then on.
      setUp: authorized.auth.setUp.handler(async ({ context, input }) => {
        const login = await signIn.setUp(
          context.tx,
          { email: input.email.toLowerCase(), name: input.name },
          context.request.headers.cookie,
        )
        if (!login) throw new ORPCError('CONFLICT', { message: alreadySetUp })
        // The name is a setting like any other: saved as the new admin, with them in its history.
        await context.tx.query("select set_config('cl.person_id',$1,true)", [
          login.session.person.id,
        ])
        const [named] = await context.tx.query<{ version: number }>(
          "select max(version)::int as version from settings_versions where key = 'workspace.name'",
        )
        await setSetting(
          context.tx,
          {
            key: 'workspace.name',
            version: named!.version,
            value: input.workspace,
            reason: 'Named when the workspace was set up.',
          },
          () => knownTools(context.tx),
        )
        context.reply.header(
          'set-cookie',
          sessionCookie(
            login.token,
            context.request.protocol === 'https',
            cookieAge(signIn.lifetime),
          ),
        )
        return { ...login.session, profileLabel, modelConnected }
      }),
      signOut: authorized.auth.signOut.handler(async ({ context }) => {
        await signIn.signOut(context.tx, context.request.headers.cookie)
        context.reply.header(
          'set-cookie',
          sessionCookie('', context.request.protocol === 'https', 0),
        )
        return { signedOut: true }
      }),
      session: authorized.auth.session.handler(({ context }) => ({
        ...context.session!,
        profileLabel,
        modelConnected,
      })),
    },
    connections: {
      // A sign-in another browser started, or one that ended, answers like one that never was.
      request: authorized.connections.request.handler(async ({ context, input }) =>
        found(
          (await login?.describeRequest(context.tx, context.request.headers.cookie, input.id)) ??
            null,
        ),
      ),
      decide: authorized.connections.decide.handler(async ({ context, input }) =>
        found(
          (await login?.decide(
            context.tx,
            context.request.headers.cookie,
            context.session!.person.id,
            input.id,
            input.allow,
            context.request.log,
          )) ?? null,
        ),
      ),
      list: authorized.connections.list.handler(
        async ({ context }) =>
          (await login?.connections(context.tx, context.session!.person.id)) ?? [],
      ),
      disconnect: authorized.connections.disconnect.handler(async ({ context, input }) => {
        const done = await login?.disconnect(
          context.tx,
          context.session!.person.id,
          input.id,
          context.request.log,
        )
        if (!done)
          throw new ORPCError('NOT_FOUND', {
            message: "We couldn't find this connection. It may be disconnected already.",
          })
        return { disconnected: true }
      }),
    },
    agentConnections: {
      // The access keys are listed with or without a login server: they need none.
      list: authorized.agentConnections.list.handler(async ({ context }) => [
        ...((await login?.everyConnection(context.tx)) ?? []).map((c) => ({
          kind: 'agent' as const,
          ...c,
        })),
        ...(await listAccessKeys(context.tx)).map((k) => ({ kind: 'access_key' as const, ...k })),
      ]),
      disconnect: authorized.agentConnections.disconnect.handler(async ({ context, input }) => {
        plainReason(input.reason)
        const ended = await login?.disconnectAsAdmin(
          context.tx,
          { id: input.id },
          input.reason,
          context.request.log,
        )
        if (ended === null)
          throw new ORPCError('FORBIDDEN', {
            message: notAllowed('disconnect an agent', 'an admin'),
          })
        if (ended) return { disconnected: ended }
        // Not a person's connection: an access key with that id ends the same way, at once.
        const revoked = await revokeAccessKey(context.tx, input.id, input.reason)
        if (revoked === null)
          throw new ORPCError('FORBIDDEN', { message: notAllowed('end an access key', 'an admin') })
        // One that ended already, or never was, answers alike.
        if (!revoked)
          throw new ORPCError('NOT_FOUND', {
            message: "We couldn't find this connection. It may be disconnected already.",
          })
        return { disconnected: 1 }
      }),
    },
    accessKeys: {
      // Never a retry write: an answer kept for a retry would keep the key.
      create: authorized.accessKeys.create.handler(async ({ context, input }) => {
        const created = await createAccessKey(context.tx, input.name)
        if (!created)
          throw new ORPCError('FORBIDDEN', {
            message: notAllowed('create an access key', 'an admin'),
          })
        return created
      }),
    },
    agents: {
      list: authorized.agents.list.handler(({ context }) => listAgents(context.tx, clock.now())),
      rename: authorized.agents.rename.handler(async ({ context, input }) => {
        const renamed = await renameAccessKey(context.tx, input.id, input.name)
        if (renamed === null)
          throw new ORPCError('FORBIDDEN', { message: notAllowed('rename an agent', 'an admin') })
        if (!renamed)
          throw new ORPCError('NOT_FOUND', {
            message: "We couldn't find this access key. It may be revoked already.",
          })
        return { changed: true }
      }),
      setTool: authorized.agents.setTool.handler(async ({ context, input }) => {
        plainReason(input.reason)
        const changed = await setAgentTool(context.tx, input.id, input.tool, input.on, input.reason)
        if (changed === null)
          throw new ORPCError('FORBIDDEN', {
            message: notAllowed('change what an agent may do', 'an admin'),
          })
        if (changed === undefined)
          throw new ORPCError('NOT_FOUND', {
            message: personTools.includes(input.tool)
              ? `We couldn't find this agent, or it is an access key, which can't have ${input.tool}: it names no person.`
              : "We couldn't find this agent.",
          })
        return { changed }
      }),
      // An app ends with every connection it has; an access key is revoked. An administrator
      // gives a reason the history log keeps.
      revoke: authorized.agents.revoke.handler(async ({ context, input }) => {
        if (input.reason !== undefined) plainReason(input.reason)
        const agent = await agentFor(context.tx, input.id)
        const gone = () =>
          new ORPCError('NOT_FOUND', {
            message: "We couldn't find this agent. It may be revoked already.",
          })
        if (!agent) throw gone()
        if (agent.kind === 'key') {
          if (input.reason === undefined)
            throw new ORPCError('FORBIDDEN', {
              message:
                'An access key needs a reason to end. Nothing was changed. Write why you are ending it, then try again.',
            })
          const revoked = await revokeAccessKey(context.tx, agent.keyId!, input.reason)
          if (revoked === null)
            throw new ORPCError('FORBIDDEN', {
              message: notAllowed('end an access key', 'an admin'),
            })
          if (!revoked) throw gone()
          return { revoked: true }
        }
        const ended = await login?.disconnectAgent(
          context.tx,
          input.id,
          input.reason ?? null,
          context.request.log,
        )
        if (ended === null)
          throw new ORPCError('FORBIDDEN', {
            message: notAllowed('disconnect an agent', 'an admin'),
          })
        if (!ended) throw gone()
        return { revoked: true }
      }),
    },
    agentPolicies: {
      forDomain: authorized.agentPolicies.forDomain.handler(({ context, input }) =>
        domainPolicies(context.tx, input.areaId),
      ),
      set: authorized.agentPolicies.set.handler(({ context, input }) =>
        setPolicy(context.tx, input),
      ),
      end: authorized.agentPolicies.end.handler(async ({ context, input }) => ({
        changed: await endPolicy(context.tx, input.id, input.reason),
      })),
      state: authorized.agentPolicies.state.handler(({ context }) => autoPublishState(context.tx)),
      switch: authorized.agentPolicies.switch.handler(({ context, input }) =>
        switchAutoPublish(context.tx, input.on, input.reason),
      ),
    },
    roles: {
      grant: authorized.roles.grant.handler(({ context, input }) =>
        changeGrant(context.tx, input, true),
      ),
      revoke: authorized.roles.revoke.handler(({ context, input }) =>
        changeGrant(context.tx, input, false),
      ),
    },
    assignments: {
      grant: authorized.assignments.grant.handler(({ context, input }) =>
        changeGrant(context.tx, input, true),
      ),
      revoke: authorized.assignments.revoke.handler(({ context, input }) =>
        changeGrant(context.tx, input, false),
      ),
    },
    conflicts: {
      list: authorized.conflicts.list.handler(({ input, context }) =>
        context.conflicts.list(input),
      ),
      read: authorized.conflicts.read.handler(({ input, context }) =>
        context.conflicts.read(input),
      ),
      settle: authorized.conflicts.settle.handler(({ input, context }) =>
        retryWrite(context.tx, idempotencyKey(context), 'conflicts.settle', input, () =>
          context.conflicts.settle(input),
        ),
      ),
    },
    items: {
      page: authorized.items.page.handler(async ({ input, context }) =>
        found(await context.context.page(input.id)),
      ),
      markRead: authorized.items.markRead.handler(({ input, context }) =>
        context.context.markRead(input.id),
      ),
      related: authorized.items.related.handler(async ({ input, context }) =>
        found(await context.context.related(input.id)),
      ),
      compare: authorized.items.compare.handler(({ input, context }) =>
        context.context.compare(input),
      ),
      restoreAsDraft: authorized.items.restoreAsDraft.handler(({ input, context }) =>
        retryWrite(context.tx, idempotencyKey(context), 'items.restoreAsDraft', input, () =>
          context.context.restoreAsDraft(input),
        ),
      ),
      publish: authorized.items.publish.handler(({ input, context }) =>
        retryWrite(context.tx, idempotencyKey(context), 'items.publish', input, () =>
          context.context.publish(input),
        ),
      ),
      bulkApply: authorized.items.bulkApply.handler(({ input, context }) =>
        retryWrite(context.tx, idempotencyKey(context), 'items.bulkApply', input, () =>
          context.context.bulkApply(input),
        ),
      ),
      changes: authorized.items.changes.handler(({ context }) => context.context.changes()),
      deleted: authorized.items.deleted.handler(({ context }) => context.context.deleted()),
    },
    drafts: {
      // A pasted link is read first, with no transaction open: the page can take 15 seconds.
      fromText: signedIn.drafts.fromText.handler(async ({ input, context }) => {
        const db = forRequest(database, context.request.id)
        const link = pastedLink(input.text)
        const page = link ? await linkReaderFor(db, readPage, context.person)(link) : undefined
        return db.transaction(context.person, (tx) =>
          requestServices(tx, context.person, {
            clock,
            answerBundles,
            models,
            hooks: noHooks,
          }).context.draftFromText(input.text, page),
        )
      }),
      save: authorized.drafts.save.handler(({ input, context }) =>
        retryWrite(context.tx, idempotencyKey(context), 'drafts.save', input, () =>
          context.context.saveDraft(input),
        ),
      ),
      tryIt: authorized.drafts.tryIt.handler(async ({ input, context }) =>
        context.path.tryDraft({
          ...input,
          draft: await context.proposals.completed(input.draft, input.itemId),
        }),
      ),
      left: authorized.drafts.left.handler(({ context }) => leftDrafts(context.tx)),
      clearLeft: authorized.drafts.clearLeft.handler(({ input, context }) =>
        retryWrite(context.tx, idempotencyKey(context), 'drafts.clearLeft', input, () =>
          clearLeftDrafts(context.tx, input.personId),
        ),
      ),
    },
    library: {
      index: authorized.library.index.handler(({ context }) => context.library.getIndex()),
    },
    search: {
      all: authorized.search.all.handler(({ context, input }) => context.library.search(input.q)),
    },
    catalogue: {
      list: authorized.catalogue.list.handler(({ context }) => context.catalogue.list()),
    },
    terms: {
      list: authorized.terms.list.handler(({ context }) => context.terms.list()),
      create: authorized.terms.create.handler(({ context, input }) =>
        retryWrite(context.tx, idempotencyKey(context), 'terms.create', input, () =>
          context.terms.create(input),
        ),
      ),
      update: authorized.terms.update.handler(({ context, input }) =>
        retryWrite(context.tx, idempotencyKey(context), 'terms.update', input, () =>
          context.terms.update(input),
        ),
      ),
      delete: authorized.terms.delete.handler(({ context, input }) =>
        retryWrite(context.tx, idempotencyKey(context), 'terms.delete', input, () =>
          context.terms.remove(input),
        ),
      ),
      move: authorized.terms.move.handler(({ context, input }) =>
        retryWrite(context.tx, idempotencyKey(context), 'terms.move', input, () =>
          context.terms.move(input),
        ),
      ),
      restore: authorized.terms.restore.handler(({ context, input }) =>
        retryWrite(context.tx, idempotencyKey(context), 'terms.restore', input, () =>
          context.terms.restore(input),
        ),
      ),
      deleted: authorized.terms.deleted.handler(({ context }) => context.terms.deleted()),
      history: authorized.terms.history.handler(({ context, input }) =>
        context.terms.history(input.id),
      ),
    },
    definitions: {
      related: authorized.definitions.related.handler(async ({ input, context }) =>
        found(await context.context.related(input.key)),
      ),
      setFamilyMeaning: authorized.definitions.setFamilyMeaning.handler(({ input, context }) =>
        retryWrite(context.tx, idempotencyKey(context), 'definitions.setFamilyMeaning', input, () =>
          context.familyMeaning.set(input),
        ),
      ),
      setFamilyUsual: authorized.definitions.setFamilyUsual.handler(({ input, context }) =>
        retryWrite(context.tx, idempotencyKey(context), 'definitions.setFamilyUsual', input, () =>
          context.familyMeaning.setUsual(input),
        ),
      ),
      splitFamily: authorized.definitions.splitFamily.handler(({ input, context }) =>
        retryWrite(context.tx, idempotencyKey(context), 'definitions.splitFamily', input, () =>
          context.familySplit.split(input.key),
        ),
      ),
      joinFamily: authorized.definitions.joinFamily.handler(({ input, context }) =>
        retryWrite(context.tx, idempotencyKey(context), 'definitions.joinFamily', input, () =>
          context.familySplit.join(input.key),
        ),
      ),
      familyMeaningHistory: authorized.definitions.familyMeaningHistory.handler(
        ({ input, context }) => context.familyMeaning.history(input.key),
      ),
      familyChanges: authorized.definitions.familyChanges.handler(({ input, context }) =>
        context.familySplit.changes(input.key),
      ),
    },
    areas: {
      list: authorized.areas.list.handler(({ context }) => context.areas.list()),
      setOwners: authorized.areas.setOwners.handler(({ context, input }) =>
        setOwners(context.tx, input),
      ),
      create: authorized.areas.create.handler(({ context, input }) =>
        retryWrite(context.tx, idempotencyKey(context), 'areas.create', input, () =>
          createArea(context.tx, input),
        ),
      ),
      describe: authorized.areas.describe.handler(({ context, input }) =>
        retryWrite(context.tx, idempotencyKey(context), 'areas.describe', input, () =>
          describeArea(context.tx, input),
        ),
      ),
      deleteEmpty: authorized.areas.deleteEmpty.handler(({ context, input }) =>
        retryWrite(context.tx, idempotencyKey(context), 'areas.deleteEmpty', input, () =>
          deleteEmptyArea(context.tx, input),
        ),
      ),
      archived: authorized.areas.archived.handler(({ context }) => archivedAreas(context.tx)),
    },
    gaps: {
      asked: authorized.gaps.asked.handler(async ({ context }) =>
        context.gaps.asked(
          (await liveEditionKey(context.tx))
            ? await liveServingBundle(context.tx, answerBundles)
            : null,
        ),
      ),
      get: authorized.gaps.get.handler(({ context, input }) => context.gaps.get(input.id)),
      report: authorized.gaps.report.handler(async ({ context, input }) => {
        const key = idempotencyKey(context)
        // 128 random bits, as the web binding sends: the stored digest mixes in the caller, so a
        // key that could be guessed would let anyone with the table test who reported what.
        if (!key || !randomRetryKey.test(key))
          throw new ORPCError('BAD_REQUEST', {
            message: 'Send an Idempotency-Key header of 32 random hex digits or a random UUID.',
          })
        // FR-408: a person's reports have a tighter limit of their own. The key lives in memory
        // only, for its minute, and the report records no person.
        const retry = limitGapReports([
          {
            key: `gap-report:${context.session!.person.id}`,
            limit: await gapReportsPerMinute(context.tx),
          },
        ])
        if (retry) {
          context.reply.header('retry-after', String(retry))
          throw new ORPCError('TOO_MANY_REQUESTS', {
            message: `You've sent a lot of reports. Try again in ${retry} seconds.`,
            data: { retryAfterSeconds: retry },
          })
        }
        return reportGap(context.tx, clock.today(), context.session!.person.id, input, key)
      }),
    },
    sources: {
      list: authorized.sources.list.handler(({ context }) => workspaceSources.list(context.tx)),
      activity: authorized.sources.activity.handler(async ({ context, input }) => {
        const activity = await workspaceSources.activity(context.tx, input.id)
        if (!activity)
          throw new ORPCError('NOT_FOUND', { message: "We couldn't find this source." })
        return activity
      }),
      pause: authorized.sources.pause.handler(({ context, input }) =>
        workspaceSources.pause(context.tx, input),
      ),
      types: authorized.sources.types.handler(() => workspaceSources.types()),
      get: authorized.sources.get.handler(async ({ context, input }) =>
        found(await workspaceSources.get(context.tx, input.id)),
      ),
      // A retry is keyed on the input without its secrets, so no secret is kept, not even hashed.
      add: authorized.sources.add.handler(({ context, input }) => {
        readSoon(context.hooks)
        return retryWrite(
          context.tx,
          idempotencyKey(context),
          'sources.add',
          { ...input, secrets: Object.keys(input.secrets).sort() },
          () => workspaceSources.add(context.tx, input, context.hooks),
        )
      }),
      update: authorized.sources.update.handler(({ context, input }) => {
        readSoon(context.hooks)
        return workspaceSources.update(context.tx, input, context.hooks)
      }),
      groups: authorized.sources.groups.handler(({ context, input }) => {
        readSoon(context.hooks)
        return workspaceSources.chooseGroups(context.tx, input)
      }),
      test: authorized.sources.test.handler(({ context, input }) =>
        workspaceSources.test(context.tx, input),
      ),
      check: authorized.sources.check.handler(({ context, input }) =>
        workspaceSources.check(context.tx, input.id),
      ),
      leftOut: authorized.sources.leftOut.handler(({ context, input }) =>
        workspaceSources.leftOut(context.tx, input),
      ),
      read: authorized.sources.read.handler(async ({ context, input }) => {
        const [row] = await context.tx.query<{ enabled: boolean }>(
          'select enabled from connectors where id = $1 and removed_at is null',
          [input.id],
        )
        if (!row) throw new ORPCError('NOT_FOUND', { message: "We couldn't find this source." })
        if (!row.enabled)
          throw new ORPCError('CONFLICT', {
            message: 'This source is switched off. Switch it on to read it.',
          })
        // Queued only if the job runner answers: otherwise the source stays as it was.
        const result = await readNow(database, [input.id], () => runJob('connectors.sync'))
        if (result.outcome === 'unknown_job' || result.outcome === 'not_running')
          throw new ORPCError('SERVICE_UNAVAILABLE', {
            message: "The job runner isn't running. Ask the person who hosts this app to start it.",
          })
        // Already waiting or running: the job's next turn reads it.
        return { id: input.id, status: 'queued' as const }
      }),
      // A content source's open suggestions are withdrawn once it is disconnected, as the source.
      remove: authorized.sources.remove.handler(async ({ context, input }) => {
        const removed = await workspaceSources.remove(context.tx, input, context.hooks)
        if (removed.kind === 'content')
          context.hooks.onCommit(async () => {
            await withdrawDisconnected(database, clock, removed.id)
          })
        return { id: removed.id }
      }),
    },
    members: {
      list: authorized.members.list.handler(({ context }) => listMembers(context.tx)),
      activity: authorized.members.activity.handler(({ context, input }) =>
        memberActivity(context.tx, input),
      ),
      setRole: authorized.members.setRole.handler(({ context, input }) =>
        setMemberRole(context.tx, input),
      ),
      remove: authorized.members.remove.handler(({ context, input }) =>
        retryWrite(context.tx, idempotencyKey(context), 'members.remove', input, async () => {
          const removed = await removeMember(context.tx, input)
          await login?.endPerson(context.tx, input.personId.toLowerCase())
          return removed
        }),
      ),
      restore: authorized.members.restore.handler(({ context, input }) =>
        restoreMember(context.tx, input),
      ),
    },
    // An invite's link is on the web app's public address: the first allowed origin, or the
    // address this request came to when none is set.
    invites: {
      lookup: authorized.invites.lookup.handler(({ context, input }) =>
        lookupInvite(context.tx, input.token),
      ),
      list: authorized.invites.list.handler(({ context }) => listInvites(context.tx)),
      create: authorized.invites.create.handler(({ context, input }) =>
        createInvites(context.tx, input, webOrigin(context.request)),
      ),
      resend: authorized.invites.resend.handler(({ context, input }) =>
        resendInvite(context.tx, input.id, webOrigin(context.request)),
      ),
      revoke: authorized.invites.revoke.handler(({ context, input }) =>
        revokeInvite(context.tx, input.id),
      ),
    },
    people: {
      list: authorized.people.list.handler(({ context }) => context.people.list()),
    },
    vocabulary: {
      get: authorized.vocabulary.get.handler(({ context }) => context.vocabulary.get()),
      search: authorized.vocabulary.search.handler(({ context, input }) =>
        context.vocabulary.search({
          query: input.q,
          ...(input.dimension === undefined ? {} : { dimension: input.dimension }),
          ...(input.cursor === undefined ? {} : { cursor: input.cursor }),
          ...(input.limit === undefined ? {} : { limit: input.limit }),
        }),
      ),
      valuePage: authorized.vocabulary.valuePage.handler(async ({ context, input }) => {
        const page = await context.vocabulary.valuePage({
          dimension: input.dimension,
          query: input.q,
          list: input.list,
          ...(input.cursor === undefined ? {} : { cursor: input.cursor }),
          ...(input.limit === undefined ? {} : { limit: input.limit }),
        })
        if (!page) throw new ORPCError('NOT_FOUND', { message: missing('this dimension') })
        return page
      }),
      heldValues: authorized.vocabulary.heldValues.handler(async ({ context, input }) => ({
        values: await context.vocabulary.heldValues(input.dimension, input.values),
      })),
      addValues: authorized.vocabulary.addValues.handler(({ context, input }) =>
        retryWrite(context.tx, idempotencyKey(context), 'vocabulary.addValues', input, () =>
          context.values.add(input),
        ),
      ),
      waitingValues: authorized.vocabulary.waitingValues.handler(async ({ context, input }) => ({
        values: await context.values.waitingFor(input.dimension),
      })),
      decideValues: authorized.vocabulary.decideValues.handler(({ context, input }) =>
        retryWrite(context.tx, idempotencyKey(context), 'vocabulary.decideValues', input, () =>
          context.values.decideHere(input),
        ),
      ),
      changeValue: authorized.vocabulary.changeValue.handler(({ context, input }) =>
        retryWrite(context.tx, idempotencyKey(context), 'vocabulary.changeValue', input, () =>
          context.valueChanges.change(input),
        ),
      ),
      mergeValues: authorized.vocabulary.mergeValues.handler(({ context, input }) =>
        retryWrite(context.tx, idempotencyKey(context), 'vocabulary.mergeValues', input, () =>
          context.valueChanges.merge(input),
        ),
      ),
    },
    inbox: {
      feed: authorized.inbox.feed.handler(({ context, input }) => context.cards.feed(input.tab)),
      names: authorized.inbox.names.handler(async ({ context }) => {
        const { revision, names, values, place } = await context.names.read()
        return { revision, names, values, place }
      }),
      decideNames: authorized.inbox.decideNames.handler(({ context, input }) =>
        retryWrite(context.tx, idempotencyKey(context), 'inbox.decideNames', input, () =>
          // Names put under a domain map their views to it, as Integrations maps them (F08).
          context.names.decide(input, async (source, views, domain, reason) => {
            const settings = await workspaceSources.get(context.tx, source)
            if (!settings) return
            const scopes = new Map(settings.scopes.map((scope) => [scope.id, scope]))
            for (const view of views)
              scopes.set(view, { ...(scopes.get(view) ?? { id: view, title: view }), domain })
            await workspaceSources.chooseGroups(context.tx, {
              id: source,
              revision: settings.revision,
              scopes: [...scopes.values()],
              allGroups: settings.allGroups,
              reason,
            })
            readSoon(context.hooks)
          }),
        ),
      ),
    },
    cards: {
      markRead: authorized.cards.markRead.handler(({ context, input }) =>
        context.cards.markRead(input.cards),
      ),
      decide: authorized.cards.decide.handler(({ context, input }) =>
        retryWrite(context.tx, idempotencyKey(context), 'cards.decide', input, () =>
          context.cards.decide(input),
        ),
      ),
      later: authorized.cards.later.handler(({ context, input }) =>
        retryWrite(context.tx, idempotencyKey(context), 'cards.later', input, () =>
          context.cards.later(input),
        ),
      ),
      bringBack: authorized.cards.bringBack.handler(({ context, input }) =>
        retryWrite(context.tx, idempotencyKey(context), 'cards.bringBack', input, () =>
          context.cards.bringBack(input.cards),
        ),
      ),
    },
    questions: {
      copy: authorized.questions.copy.handler(({ context, input }) =>
        context.questions.copy(input.card),
      ),
      read: authorized.questions.read.handler(({ context, input }) =>
        context.questions.read(input.id),
      ),
      answer: authorized.questions.answer.handler(({ context, input }) =>
        retryWrite(context.tx, idempotencyKey(context), 'questions.answer', input, () =>
          context.questions.answer(input),
        ),
      ),
    },
    comments: {
      list: authorized.comments.list.handler(({ context, input }) => context.comments.list(input)),
      create: authorized.comments.create.handler(({ context, input }) =>
        retryWrite(context.tx, idempotencyKey(context), 'comments.create', input, () =>
          context.comments.create(input),
        ),
      ),
      edit: authorized.comments.edit.handler(({ context, input }) =>
        retryWrite(context.tx, idempotencyKey(context), 'comments.edit', input, () =>
          context.comments.edit(input),
        ),
      ),
      remove: authorized.comments.remove.handler(({ context, input }) =>
        retryWrite(context.tx, idempotencyKey(context), 'comments.remove', input, () =>
          context.comments.remove(input),
        ),
      ),
      withdraw: authorized.comments.withdraw.handler(({ context, input }) =>
        retryWrite(context.tx, idempotencyKey(context), 'comments.withdraw', input, () =>
          context.comments.withdraw(input),
        ),
      ),
      resolve: authorized.comments.resolve.handler(({ context, input }) =>
        retryWrite(context.tx, idempotencyKey(context), 'comments.resolve', input, () =>
          context.comments.resolve(input),
        ),
      ),
      markMentionsRead: authorized.comments.markMentionsRead.handler(({ context, input }) =>
        context.comments.markMentionsRead(input),
      ),
    },
    reactions: {
      toggle: authorized.reactions.toggle.handler(({ context, input }) =>
        retryWrite(context.tx, idempotencyKey(context), 'reactions.toggle', input, () =>
          context.comments.toggleReaction(input),
        ),
      ),
    },
    threads: {
      markRead: authorized.threads.markRead.handler(({ context, input }) =>
        context.comments.markThreadRead(input),
      ),
    },
    decisions: {
      undo: authorized.decisions.undo.handler(({ context, input }) =>
        retryWrite(context.tx, idempotencyKey(context), 'decisions.undo', input, () => {
          const [kind, ids] = [
            input.token.split(':')[0],
            input.token.slice(input.token.indexOf(':') + 1),
          ]
          if (kind === 'decision' || kind === 'decisions')
            return context.path.undoDecisions(ids.split(','))
          if (kind === 'change') return context.context.undoChange(ids)
          if (kind === 'conflict') return context.conflicts.undo({ id: ids })
          if (kind === 'terms') return context.terms.undoChange(ids)
          if (kind === 'saved') return context.saved.undoSaved(ids)
          if (kind === 'kept') return context.saved.undoKept(ids)
          return context.cards.undoCard(input.token)
        }),
      ),
    },
    setup: {
      state: authorized.setup.state.handler(({ context }) =>
        // The demo's invented definitions are no folder the person started the server on.
        context.cards.setup(
          sources
            ?.list()
            .filter((source) => source.type !== 'demo')
            .map((source) => source.id),
        ),
      ),
    },
    evals: {
      questions: {
        import: authorized.evals.questions.import.handler(({ context, input }) =>
          context.evals.questions.import(input),
        ),
      },
      automatic: authorized.evals.automatic.handler(({ context }) =>
        context.evals.runs.automatic(),
      ),
      runs: {
        list: authorized.evals.runs.list.handler(({ context, input }) =>
          context.evals.runs.list(input),
        ),
        get: authorized.evals.runs.get.handler(({ context, input }) =>
          context.evals.runs.get(input.id),
        ),
        approve: authorized.evals.runs.approve.handler(({ context, input }) =>
          context.evals.runs.approve(input.id),
        ),
        cancel: authorized.evals.runs.cancel.handler(({ context, input }) =>
          context.evals.runs.cancel(input.id),
        ),
        resume: authorized.evals.runs.resume.handler(({ context, input }) =>
          context.evals.runs.resume(input.id),
        ),
      },
    },
    me: { get: authorized.me.get.handler(({ context }) => context.session!.person) },
    workspace: {
      get: authorized.workspace.get.handler(async ({ context }) => ({
        ...(await readWorkspace(context.tx)),
        writingHelp: helpModelThere && (await readWritingHelp(context.tx)).on,
      })),
    },
    writingHelp: {
      start: authorized.writingHelp.start.handler(async ({ context, input }) => {
        requireWritingHelp(await readWritingHelp(context.tx), helpModelThere)
        return retryWrite(context.tx, idempotencyKey(context), 'writingHelp.start', input, () =>
          context.context.saveDraft(input, { writingHelp: true }),
        )
      }),
      turn: authorized.writingHelp.turn.handler(({ context, input, signal }) =>
        helpTurn(context, input, signal),
      ),
    },
    settings: {
      list: authorized.settings.list.handler(({ context }) => listSettings(context.tx)),
      set: authorized.settings.set.handler(async ({ context, input }) => {
        const saved = await setSetting(
          context.tx,
          input,
          () => knownTools(context.tx),
          (key, value) => checkModelSetting(models, key, value),
        )
        checkAfterChange(context, input.key)
        return saved
      }),
    },
    about: {
      // The facts and the limits are read in a short transaction; the model is asked with none open.
      draft: signedIn.about.draft.handler(async ({ context }) => {
        const db = forRequest(database, context.request.id)
        const live = models.mode === 'live'
        const { facts, model, limits } = await db.transaction(context.person, async (tx) => ({
          facts: await readAboutFacts(tx),
          model: live ? await readAssistantModel(tx, models) : scriptedAboutModel(),
          limits: live ? await readSpendLimits(tx, 'assistant') : null,
        }))
        const log = context.request.log
        const text = await draftAbout({
          database: db,
          person: context.person,
          facts,
          model,
          limits,
          // Names the failure only, never what was sent or written.
          onError: (error) => log.warn({ error: errorCode(error) }, 'about draft'),
        })
        return { text }
      }),
    },
    models: {
      // What each role's model check found, as this service keeps it; nothing with the mock.
      checks: authorized.models.checks.handler(async ({ context }) => {
        if (!modelChecks || models.mode !== 'live') return []
        return roleModels(models, await readModelSettings(context.tx)).map(({ role, choice }) => {
          const check = modelChecks.known(choice.id)
          return {
            role,
            model: choice.id,
            check: check ?? null,
            words: check ? checkWords(role, check) : null,
          }
        })
      }),
    },
    hosting: {
      // Read once at start, from the variables domain/hosting.ts lists: a secret only as set or not.
      list: authorized.hosting.list.handler(() => [...hosting]),
    },
    tools: {
      set: authorized.tools.set.handler(({ context, input }) => setTool(context.tx, input)),
    },
    clients: {
      list: authorized.clients.list.handler(({ context }) => listClients(context.tx)),
      save: authorized.clients.save.handler(({ context, input }) => saveClient(context.tx, input)),
    },
    operations: {
      // The view reads with the job runner's own connections, outside the request's transaction.
      overview: authorized.operations.overview.handler(async ({ context }) => {
        try {
          return operationsView(await jobs.overview(), sources)
        } catch (error) {
          context.request.log.error({ err: error }, 'operations view: database unreachable')
          throw new ORPCError('SERVICE_UNAVAILABLE', {
            message: "We couldn't reach the database. Try again in a minute.",
          })
        }
      }),
      run: authorized.operations.run.handler(async ({ input }) => {
        // Running the sources' job by hand reads every source now, whatever its schedule.
        const result =
          input.job === 'connectors.sync'
            ? await readNow(database, null, () => runJob(input.job))
            : (await runJob(input.job)).result
        switch (result.outcome) {
          case 'queued':
            return { job: input.job, status: 'queued' as const, id: result.id }
          case 'already_queued':
            throw new ORPCError('CONFLICT', {
              message: `${input.job} is already waiting or running. Try again once it's done.`,
            })
          case 'unknown_job':
            throw new ORPCError('NOT_FOUND', {
              message: `There's no scheduled job called ${input.job}.`,
            })
          case 'not_running':
            throw new ORPCError('SERVICE_UNAVAILABLE', {
              message:
                "The job runner isn't running. Ask the person who hosts this app to start it.",
            })
        }
      }),
    },
    audit: {
      search: authorized.audit.search.handler(({ context, input }) =>
        searchAudit(context.tx, input),
      ),
      export: authorized.audit.export.handler(({ context, input }) =>
        exportAudit(context.tx, input),
      ),
      verify: authorized.audit.verify.handler(({ context }) => verifyAudit(context.tx)),
    },
    imports: {
      // A dry run changes nothing, so only an apply needs a retry key.
      items: authorized.imports.items.handler(({ context, input }) => {
        const run = () =>
          importItems(
            context.tx,
            {
              proposals: context.proposals,
              submit: submitForReview(context),
            },
            input,
          )
        return input.dryRun
          ? run()
          : retryWrite(context.tx, idempotencyKey(context), 'imports.items', input, run)
      }),
    },
    connect: {
      get: authorized.connect.get.handler(({ context }) =>
        connectInfo(context.tx, mcpAddress, Boolean(login)),
      ),
      // Without a login server here no agent signs in as a person, so the wait goes on.
      pending: authorized.connect.pending.handler(
        async ({ context, input }) =>
          (await login?.pending(context.tx, context.session!.person.id, new Date(input.since))) ?? {
            state: 'waiting' as const,
            agent: null,
            at: null,
          },
      ),
    },
    tryIt: {
      read: authorized.tryIt.read.handler(({ context, input }) =>
        readTryItQuestion(context.tx, clock, input),
      ),
    },
    reports: {
      create: authorized.reports.create.handler(async ({ context, input }) => {
        // FR-408: a person's reports share the tighter limit of their own; the key lives in memory
        // only, for its minute.
        const retry = limitGapReports([
          {
            key: `named-report:${context.session!.person.id}`,
            limit: await gapReportsPerMinute(context.tx),
          },
        ])
        if (retry) {
          context.reply.header('retry-after', String(retry))
          throw new ORPCError('TOO_MANY_REQUESTS', {
            message: `You've sent a lot of reports. Try again in ${retry} seconds.`,
            data: { retryAfterSeconds: retry },
          })
        }
        // The right words for an item are a suggestion on it too, made first: a report never changes.
        return retryWrite(context.tx, idempotencyKey(context), 'reports.create', input, async () =>
          context.reports.create(
            input,
            input.part === 'item' && input.correction
              ? await context.context.suggestWords({
                  itemId: input.itemId,
                  summary: input.correction,
                  reason: input.what,
                })
              : null,
          ),
        )
      }),
      mine: authorized.reports.mine.handler(({ context }) => context.reports.mine()),
    },
    sharedChats: {
      // No retry record: it would keep the chat's title beside the person after its link stops. A
      // retried share makes a second link, which its sender stops like the first.
      create: authorized.sharedChats.create.handler(({ context, input }) =>
        context.sharedChats.create(input),
      ),
      mine: authorized.sharedChats.mine.handler(({ context }) => context.sharedChats.mine()),
      read: authorized.sharedChats.read.handler(({ context, input }) =>
        context.sharedChats.read(input.id),
      ),
      stop: authorized.sharedChats.stop.handler(({ context, input }) =>
        context.sharedChats.stop(input.id),
      ),
    },
    ask: {
      // FR-712: a rating names no one, so it has no retry record either (it would keep the person
      // beside the rating's id); the limit's key lives in memory only, for its minute (FR-408).
      rate: authorized.ask.rate.handler(async ({ context, input }) => {
        const retry = limitGapReports([
          {
            key: `rating:${context.session!.person.id}`,
            limit: await ratingsPerMinute(context.tx),
          },
        ])
        if (retry) {
          context.reply.header('retry-after', String(retry))
          throw new ORPCError('TOO_MANY_REQUESTS', {
            message: `You've sent a lot of ratings. Try again in ${retry} seconds.`,
            data: { retryAfterSeconds: retry },
          })
        }
        return rateAnswer(context.tx, input)
      }),
      takeBack: authorized.ask.takeBack.handler(({ context, input }) =>
        takeBackRating(context.tx, input),
      ),
      lookup: authorized.ask.lookup.handler(async ({ context, input, signal }) => {
        // The setup checklist's Ask steps (FR-816): only that Ask was used and when, never what or by whom.
        await context.cards.asked()
        return loopTurn(context, input, signal)
      }),
      asked: authorized.ask.asked.handler(({ context }) =>
        askedThisWeek(context.tx, clock, answerBundles),
      ),
    },
    obs: {
      agents: authorized.obs.agents.handler(({ context, input }) =>
        context.observability.agents(input),
      ),
      dimensions: authorized.obs.dimensions.handler(({ context, input }) =>
        context.observability.dimensions(input),
      ),
      values: authorized.obs.values.handler(({ context, input }) =>
        context.observability.values(input),
      ),
      feedback: authorized.obs.feedback.handler(({ context, input }) =>
        context.observability.feedback(input),
      ),
      summary: authorized.obs.summary.handler(({ context, input }) =>
        context.observability.summary(input),
      ),
      snapshots: {
        list: authorized.obs.snapshots.list.handler(({ context, input }) =>
          context.observability.snapshots(input),
        ),
        get: authorized.obs.snapshots.get.handler(({ context, input }) =>
          context.observability.snapshot(input),
        ),
        take: authorized.obs.snapshots.take.handler(({ context }) =>
          context.observability.takeSnapshots(),
        ),
      },
      usage: authorized.obs.usage.handler(({ context, input }) =>
        context.observability.usage(input),
      ),
      views: {
        list: authorized.obs.views.list.handler(({ context }) => context.observability.views()),
        save: authorized.obs.views.save.handler(({ context, input }) =>
          context.observability.saveView(input),
        ),
        remove: authorized.obs.views.remove.handler(({ context, input }) =>
          context.observability.removeView(input),
        ),
      },
      replay: authorized.obs.replay.handler(({ context, input }) =>
        replayTopic(context.tx, clock, answerBundles, input),
      ),
    },
    savedQuestions: {
      list: authorized.savedQuestions.list.handler(({ context, input }) =>
        context.saved.list(input),
      ),
      create: authorized.savedQuestions.create.handler(({ context, input }) =>
        retryWrite(context.tx, idempotencyKey(context), 'savedQuestions.create', input, () =>
          context.saved.create(input),
        ),
      ),
      remove: authorized.savedQuestions.remove.handler(({ context, input }) =>
        context.saved.remove(input),
      ),
      keep: authorized.savedQuestions.keep.handler(({ context, input }) =>
        retryWrite(context.tx, idempotencyKey(context), 'savedQuestions.keep', input, () =>
          context.saved.keep(input),
        ),
      ),
      // Check now outlives the request's transaction: it checks in short transactions of its
      // own, counting as it goes, so the page reads how far it got while it runs.
      check: authorized.savedQuestions.check.handler(async ({ context, input }) => {
        if (input.areaId) {
          const [row] = await context.tx.query<{ manages: boolean }>(
            'select cl_is_admin_now() or cl_is_owner_now($1) as manages',
            [input.areaId],
          )
          if (!row?.manages)
            throw new ORPCError('FORBIDDEN', { message: notAllowed('check these questions') })
        }
        return runCheck(
          forRequest(database, context.request.id),
          clock,
          answerBundles,
          context.session!.person.id,
          { trigger: 'manual', areaId: input.areaId ?? null },
        )
      }),
      status: authorized.savedQuestions.status.handler(({ context, input }) =>
        context.saved.status(input),
      ),
    },
    alerts: {
      rules: authorized.alerts.rules.handler(({ context }) => context.alerts.rules()),
      setRule: authorized.alerts.setRule.handler(({ context, input }) =>
        context.alerts.setRule(input),
      ),
      mute: authorized.alerts.mute.handler(({ context, input }) => context.alerts.mute(input)),
      raised: authorized.alerts.raised.handler(({ context, input }) =>
        context.alerts.raised(input),
      ),
    },
    schema: {
      item: authorized.schema.item.handler(() => ({
        title: `${productName} item`,
        description:
          'One version of a context item. Mentions are @[words](target) tokens in summaryMarkup and bodyMarkup; mentions lists them in field order.',
        ...itemJsonSchema(),
      })),
    },
  })
}

const schemaConverters = [new ZodToJsonSchemaConverter()]

/**
 * PostgreSQL text cannot hold U+0000, so a NUL anywhere in a request would fail in SQL as a 500.
 * The API refuses it at the door instead, for every operation.
 */
function holdsNul(value: unknown): boolean {
  if (typeof value === 'string') return value.includes('\u0000')
  if (Array.isArray(value)) return value.some(holdsNul)
  if (value && typeof value === 'object')
    return Object.entries(value).some(([key, inner]) => key.includes('\u0000') || holdsNul(inner))
  return false
}

/** The OpenAPI 3.1 document of the contract, as served at /api/v1/openapi.json. */
export function openApiDocument() {
  return new OpenAPIGenerator({ schemaConverters }).generate(contract, {
    info: {
      title: `${productName} API`,
      version: footnoteVersion,
      description:
        'Accepted business context, proposals, gaps and domain dashboards, dev sessions and role administration. Only dev sign-in and its people list are public.',
    },
    servers: [{ url: API_PREFIX }],
  })
}

/** The header on every API answer that names the contract the service speaks (`apiVersion`). */
export const API_VERSION_HEADER = 'x-footnote-api'

let version: Promise<string> | undefined
/**
 * The contract the service speaks: a short digest of its OpenAPI document, as
 * `npm run api:generate` writes it to docs/api/openapi.json, so a client can tell when the
 * service runs other code than it was built from.
 */
export function apiVersion(): Promise<string> {
  return (version ??= openApiDocument().then((document) =>
    createHash('sha256')
      .update(`${JSON.stringify(document, null, 2)}\n`)
      .digest('hex')
      .slice(0, 16),
  ))
}

/** A field an answer got wrong: where, what kind of fault, and in how many places. */
export type OutputFault = { path: string; code: string; count: number }

/**
 * Where an answer broke the contract's output check, by path and kind of fault and never by
 * value. Each list index reads `*`, so a fault in a hundred rows is one entry with its count.
 * Undefined for any other error.
 */
export function outputFaults(error: unknown): OutputFault[] | undefined {
  const cause = error instanceof ORPCError ? error.cause : undefined
  if (!(cause instanceof ValidationError) || cause.message !== 'Output validation failed')
    return undefined
  const faults = new Map<string, OutputFault>()
  for (const issue of cause.issues) {
    const path = (issue.path ?? [])
      .map((step) => {
        const key = typeof step === 'object' ? step.key : step
        return typeof key === 'number' ? '*' : String(key)
      })
      .join('.')
    const { code } = issue as { code?: unknown }
    const fault = { path, code: typeof code === 'string' ? code : 'invalid', count: 0 }
    const id = `${fault.path} ${fault.code}`
    const seen = faults.get(id) ?? fault
    seen.count++
    faults.set(id, seen)
  }
  return [...faults.values()]
}

/**
 * A refusal thrown without words of its own, and the input check that refuses what the app sent,
 * say the plain default for their code (contract/refusals.ts), never the library's English
 * ("Forbidden", "Input validation failed"): a screen may show the message. Any other error passes
 * as it is.
 */
export function withPlainWords(error: unknown): unknown {
  if (!(error instanceof ORPCError)) return error
  const code = String(error.code)
  const plain = refusalOfCode[code]
  const bare =
    error.message === fallbackORPCErrorMessage(code, undefined) ||
    error.cause instanceof ValidationError
  if (!plain || !bare) return error
  return new ORPCError(code, {
    defined: error.defined,
    status: error.status,
    message: plain,
    data: error.data,
    cause: error.cause,
  })
}

/**
 * Serves the contract under /api/v1 and its OpenAPI document at /api/v1/openapi.json. Errors are
 * typed (UNAUTHORIZED, NOT_FOUND, BAD_REQUEST); an unexpected failure is logged and answered as
 * 500 without its details. An answer that breaks the contract's output check is logged with the
 * fields it got wrong, never their values. Every answer names the contract (`API_VERSION_HEADER`).
 */
export function registerApiRoutes(app: FastifyInstance, services: ApiServices): void {
  const handler = new OpenAPIHandler(createRouter(services), {
    plugins: [new SmartCoercionPlugin({ schemaConverters })],
    // A comment line every 15 s keeps idle live streams open through proxies.
    eventIteratorKeepAliveInterval: 15_000,
    clientInterceptors: [
      // Outside the log below, which keeps the failure as it was thrown: the person reads that
      // nothing was changed and what to do, never the library's "Internal server error".
      async (options) => {
        try {
          return await options.next()
        } catch (error) {
          if (error instanceof ORPCError) throw error
          throw new ORPCError('INTERNAL_SERVER_ERROR', { message: refusals.failed, cause: error })
        }
      },
      onError((error, { context }) => {
        const status = error instanceof ORPCError ? error.status : 500
        // The request's own logger, so the line carries the request id (NFR-071).
        if (status >= 500) context.request.log.error({ err: error }, 'API operation failed')
      }),
      async (options) => {
        try {
          return await options.next()
        } catch (error) {
          const faults = outputFaults(error)
          if (!faults) throw withPlainWords(error)
          options.context.request.log.error({ faults }, 'API answer broke the contract')
          throw new ORPCError('INTERNAL_SERVER_ERROR', { message: refusals.failed, cause: error })
        }
      },
    ],
  })

  let document: ReturnType<typeof openApiDocument> | undefined
  app.get(`${API_PREFIX}/openapi.json`, () => (document ??= openApiDocument()))

  // An event stream's connection closes when the stream ends. Otherwise a stream that a shutdown
  // ends would leave a keep-alive connection that holds the closing server open.
  app.addHook('onSend', async (_request, reply, payload) => {
    if (String(reply.getHeader('content-type')).startsWith('text/event-stream'))
      reply.header('connection', 'close')
    return payload
  })

  const serve = async (request: FastifyRequest, reply: FastifyReply) => {
    reply.header('cache-control', 'no-store')
    reply.header(API_VERSION_HEADER, await apiVersion())
    if (/%00/i.test(request.url) || holdsNul(request.body))
      return reply
        .code(400)
        .send({ code: 'BAD_REQUEST', message: 'Remove the hidden NUL character from the text.' })
    const { matched } = await handler.handle(request, reply, {
      prefix: API_PREFIX,
      context: { request, reply },
    })
    if (matched) return reply
    return reply.code(404).send({ code: 'NOT_FOUND', message: 'No such API operation' })
  }
  // An answer is compressed when the caller takes it so, as the web image's nginx does
  // (docker/web.conf.template): the library index is 1.5 MB of JSON, about a tenth of that
  // compressed. An event stream never is, and nothing a caller sends is decompressed. The routes
  // are added inside the plugin's scope, so it sees each of them.
  void app.register(async (api) => {
    await api.register(compress, { globalDecompression: false })
    // An item file can hold a whole exported edition, and a batch of terms a whole model's
    // members; every other body keeps Fastify's 1 MiB.
    api.post(`${API_PREFIX}/imports`, { bodyLimit: 2 * ITEM_FILE_MAX_LENGTH + 65_536 }, serve)
    api.post(`${API_PREFIX}/vocabulary/batches`, { bodyLimit: TERM_BATCH_BODY_MAX }, serve)
    api.all(`${API_PREFIX}/*`, serve)
  })
}
