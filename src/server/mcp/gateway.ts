import { createHash, randomUUID } from 'node:crypto'
import { Readable } from 'node:stream'
import type { ReadableStream as NodeReadableStream } from 'node:stream/web'
import { CLIENT_INFO_META_KEY, createMcpHandler, McpServer } from '@modelcontextprotocol/server'
import type { FastifyInstance } from 'fastify'
import { appFamilyOf, type AppFamily } from '../../domain/app-family.ts'
import { productName } from '../brand.ts'
import { footnoteVersion } from '../version.ts'
import type { EditionSource } from '../modules/editions/index.ts'
import { personScopes, TokenError, type TokenVerifier } from './auth.ts'
import {
  createAnonymousQueue,
  resultStatuses,
  type AnonymousRecord,
  type AnonymousStore,
  type RequestRecord,
  type ResultStatus,
} from './records.ts'
import {
  contextExample,
  invalidInputOf,
  invalidInputResult,
  lenientInputSchema,
} from './invalid-input.ts'
import { createLimiter } from '../http/rate-limit.ts'
import type { Metrics } from '../observability/metrics.ts'
import { draftCardToolMeta, mayRenderApps, registerDraftCard } from './apps.ts'
import type { DraftSession } from './draft-session.ts'
import { byteSize, createToolService, failure } from './service.ts'
import type { ServingReads } from './reads.ts'
import { resolverStatusOf } from '../../domain/answer-state.ts'
import type { PublishPermission } from '../../domain/mcp-text.ts'
import {
  dataToolOf,
  isToolName,
  personOnly,
  promptArgsSchema,
  serverInstructions,
  toolNames,
  tools,
  toolSchemaDigest,
  toolOutputSchema,
  writeContext,
  type ToolName,
} from './tools.ts'

export interface McpDependencies {
  source: EditionSource
  store: AnonymousStore
  verifier: TokenVerifier
  resource: string
  /**
   * The login servers whose tokens the verifier accepts, as issuers (RFC 9728). An AI client
   * reads them from the protected resource metadata to find where a person signs in.
   */
  authorizationServers?: readonly string[]
  /** The instant answers are as of: what is current, and the hour on each record. */
  now?: () => Date
  /**
   * The instant request limits count their minutes by, which must move on: `now` when not given.
   * The eval runner answers as of a fixed day, so it gives the wall clock here.
   */
  wallClock?: () => Date
  /**
   * `write_draft`, `read_draft` and `send_draft`, which write, read and send the signed-in
   * person's own drafts, as the person, through the application's database (FR-121). Without it
   * they are not offered.
   */
  sessions?: DraftSession
  /**
   * Where the agent behind a person's token may publish without review now (FR-421), read on the
   * application's database as that person, for a line each in the instructions at connect.
   * Without it the instructions name none, and the reply to a send still says what came of it.
   */
  permissions?: (agent: { personId: string; agentId: string }) => Promise<PublishPermission[]>
  /**
   * What a domain's definition source has beyond the vocabulary, which find_context names when the
   * words name a domain. Without it find_context leaves that out.
   */
  reads?: ServingReads
  /**
   * The web app's address (the first of FOOTNOTE_WEB_ORIGINS, as for the draft link), for each delivered
   * item's page in Footnote (FR-347). Without it the pages are paths on the web app.
   */
  web?: string | null
  /**
   * FOOTNOTE_MCP_APPS: the draft card (Route 2 spike, ./apps.ts), a read-only view of the
   * person's draft that read_draft names for a host that renders MCP Apps. Off when not given.
   */
  apps?: boolean
}

/**
 * The family of the app that sent a request (FR-410): from the client's name, which protocol
 * 2026-07-28 sends with every request and earlier protocols when a session starts. Only the
 * family leaves this function; the name, its version and the rest of clientInfo are dropped.
 */
function appFamilyOfBody(body: unknown): AppFamily {
  type Info = { name?: unknown } | null | undefined
  const params = (
    body as { params?: { _meta?: Record<string, Info>; clientInfo?: Info } | null } | undefined
  )?.params
  return appFamilyOf((params?._meta?.[CLIENT_INFO_META_KEY] ?? params?.clientInfo)?.name)
}

/**
 * What a read tool's result said, from the closed set the request log keeps: the resolver's
 * outcome, so Partial and Outdated answers are matches there; the delivery keeps the answer
 * state (FR-349).
 */
function resultStatusOf(result: { structuredContent?: Record<string, unknown> }) {
  const said = result.structuredContent?.status
  const status = typeof said === 'string' ? resolverStatusOf(said) : said
  return (resultStatuses as readonly unknown[]).includes(status) ? (status as ResultStatus) : null
}

/**
 * The messages that are not tool calls (starting a session, listing the tools, a ping) that one
 * caller may send a minute (H22): enough for twenty sessions, apart from the call limits.
 */
const SESSION_MESSAGES_PER_MINUTE = 120

/**
 * The requests one caller address may have refused a minute before a token is accepted (S3): a
 * missing or invalid token, a wrong host or origin, a wrong method. Past them, a refusal is answered
 * the same, challenge included, but writes no record and no log line, so a flood without a token
 * reaches no database while an agent behind the same address can still find where to sign in.
 */
const REFUSALS_PER_MINUTE = 60

export function registerMcpRoutes(app: FastifyInstance, deps: McpDependencies, metrics?: Metrics) {
  const now = deps.now ?? (() => new Date())
  const execute = createToolService(deps.source, deps.store, now, deps.reads, deps.web ?? null)
  let droppedRecords = 0
  const queue = createAnonymousQueue(deps.store, (count) => {
    droppedRecords += count
    metrics?.recordsDropped(count)
    app.log.warn({ droppedRecords }, 'anonymous MCP records dropped')
  })
  // Local-process limits use ephemeral token digests and caller addresses, discarded after each
  // minute. They never enter records.
  const limit = createLimiter(deps.wallClock ?? now)
  const resource = new URL(deps.resource)
  const metadata = new URL('/.well-known/oauth-protected-resource/mcp', resource).href
  // Against DNS rebinding, a request names this computer or the MCP address's own host, as its
  // host and as its origin when it has one.
  const hosts = ['localhost', '127.0.0.1', '[::1]', resource.hostname]
  const servers = deps.authorizationServers ?? []
  app.get('/.well-known/oauth-protected-resource/mcp', { logLevel: 'silent' }, (request, reply) => {
    reply.header('cache-control', 'no-store')
    // Discovery is public, so it has a rate per caller address, like the login server's own.
    const retry = limit([{ key: `discovery:${request.ip}`, limit: 120 }])
    if (retry) {
      reply.header('Retry-After', retry)
      return reply.code(429).send({ error: 'Request limit reached' })
    }
    return Promise.resolve({
      resource: resource.href,
      ...(servers.length ? { authorization_servers: [...servers] } : {}),
      bearer_methods_supported: ['header'],
      scopes_supported: [...personScopes],
      resource_name: productName,
    })
  })
  // The scopes a client asks for when it signs in for the first time: all three, so the person
  // grants the draft tools at consent (FR-121 as changed).
  const challengeScope = 'read feedback propose'
  app.all('/mcp', { bodyLimit: 32768, logLevel: 'silent' }, async (request, reply) => {
    const started = performance.now()
    const body = request.body as
      { id?: unknown; method?: unknown; params?: { name?: unknown } } | undefined
    const called = body?.method === 'tools/call' ? body.params?.name : null
    const name = isToolName(called) ? called : null
    const pending: AnonymousRecord[] = []
    const family = appFamilyOfBody(body)
    let client = 'unknown',
      edition: string | null = null
    let status: RequestRecord['status'] = 'error'
    let resultStatus: ResultStatus | null = null
    let responseBytes = 0
    // Set for a refusal past the caller address's budget, which is counted in the metrics only.
    let unrecorded = false
    reply.raw.once('finish', () => {
      // A delivery is counted by the kind of agent that asked (FR-410), as its request is.
      for (const record of pending)
        queue.enqueue(
          record.kind === 'delivery' ? { ...record, value: { ...record.value, family } } : record,
        )
      const duration = performance.now() - started
      metrics?.mcpRequest({ tool: name ?? 'protocol', status, appFamily: family }, duration / 1000)
      if (unrecorded) return
      queue.enqueue({
        kind: 'request',
        value: {
          id: randomUUID(),
          hour: now().toISOString().slice(0, 13) + ':00:00.000Z',
          client,
          family,
          tool: name ?? 'protocol',
          status,
          result: resultStatus,
          duration: Math.round(duration),
          edition,
          bytes: responseBytes,
        },
      })
    })
    const deny = (code: number, message: string, recordStatus: RequestRecord['status']) => {
      status = recordStatus
      return reply.code(code).send({ error: message })
    }
    // A refusal before a token is accepted spends the caller address's budget, and past it is
    // neither recorded nor logged (S3).
    const refuse = (code: number, message: string, recordStatus: RequestRecord['status']) => {
      unrecorded = limit([{ key: `refused:${request.ip}`, limit: REFUSALS_PER_MINUTE }]) > 0
      return deny(code, message, recordStatus)
    }
    if (!['POST', 'GET', 'DELETE'].includes(request.method))
      return refuse(405, 'Method not allowed', 'error')
    try {
      if (!hosts.includes(new URL(`http://${request.headers.host}`).hostname))
        return refuse(403, 'Invalid host', 'forbidden')
      if (request.headers.origin && !hosts.includes(new URL(request.headers.origin).hostname))
        return refuse(403, 'Invalid origin', 'forbidden')
    } catch {
      return refuse(403, 'Invalid origin or host', 'forbidden')
    }
    const authorization = request.headers.authorization
    const token = authorization?.match(/^Bearer ([^\s]+)$/i)?.[1]
    if (!token) {
      reply.header(
        'WWW-Authenticate',
        `Bearer resource_metadata="${metadata}", scope="${challengeScope}"`,
      )
      return refuse(401, 'Bearer token required', 'unauthorized')
    }
    let principal
    try {
      principal = await deps.verifier.verify(token)
      client = principal.client
    } catch (error) {
      reply.header(
        'WWW-Authenticate',
        `Bearer error="invalid_token", resource_metadata="${metadata}", scope="${challengeScope}"`,
      )
      const refused = refuse(401, 'Invalid token', 'unauthorized')
      // A reason code and the client label only (FR-411): never the token or anything in it.
      const refusal = error instanceof TokenError ? error : new TokenError('malformed')
      if (!unrecorded)
        app.log.warn({ reason: refusal.reason, client: refusal.client }, 'MCP token rejected')
      return refused
    }
    // A JSON-RPC batch carries many calls in one request, and every check below reads one call:
    // let through, it would be charged as one request and logged as one `protocol` call (FR-408,
    // FR-410). The protocols served (2026-07-28 and 2025-11-25) have no batches since 2025-06-18.
    if (Array.isArray(request.body)) {
      app.log.warn({ client }, 'MCP batch request refused')
      status = 'error'
      return reply.code(400).send({
        jsonrpc: '2.0',
        id: null,
        error: {
          code: -32600,
          message:
            'Invalid Request: batch requests are not supported. Send one JSON-RPC message per request.',
        },
      })
    }
    // An agent with every tool switched off gets nothing (FR-420). Said plainly, without a scope
    // challenge, so its app does not ask the person to sign in again for what an admin took away.
    if (principal.agent && !principal.agent.tools.length)
      return deny(
        403,
        `An admin switched off every tool for this agent in ${productName}. It gets nothing until an admin switches one on.`,
        'forbidden',
      )
    const required = name ? tools[name].scope : 'read feedback'
    if (!required.split(' ').some((scope) => principal.scopes.includes(scope))) {
      reply.header(
        'WWW-Authenticate',
        `Bearer error="insufficient_scope", scope="${required}", resource_metadata="${metadata}"`,
      )
      return deny(403, 'Insufficient scope', 'forbidden')
    }
    // A token that names no person (a dev token or an access key) has nobody to write a draft for.
    if (name && personOnly(name) && !principal.subject)
      return deny(
        403,
        `${name} needs a person signed in to ${productName} through an AI agent. A dev token or an access key names no person.`,
        'forbidden',
      )
    // A tool an admin switched off for this agent is refused as plainly (FR-420).
    if (name && principal.agent && !principal.agent.tools.includes(name))
      return deny(
        403,
        `An admin switched ${name} off for this agent in ${productName}.${name === 'send_draft' ? ` The person can send it for review in ${productName} instead.` : ''}`,
        'forbidden',
      )
    if (request.method !== 'POST') {
      reply.header('Allow', 'POST')
      return deny(405, 'Method not allowed', 'error')
    }
    if (typeof body?.id === 'string' && body.id.length > 128)
      return deny(400, 'Request id is too long', 'error')
    let policy
    try {
      policy = await deps.source.policy(client)
    } catch {
      return deny(503, 'Serving policy unavailable', 'error')
    }
    if (!policy.client?.enabled) return deny(403, 'Client is not enabled', 'forbidden')
    // A tool that writes or reads as a person is offered where this service runs it.
    const allowed = toolNames.filter(
      (n) =>
        principal.scopes.includes(tools[n].scope) &&
        (!principal.agent || principal.agent.tools.includes(n)) &&
        (!personOnly(n) || (principal.subject !== undefined && deps.sessions !== undefined)) &&
        policy.tools.includes(n) &&
        (policy.client!.tools_allowed === null || policy.client!.tools_allowed.includes(n)),
    )
    if (name && !allowed.includes(name))
      return deny(403, 'Tool is not enabled for this client', 'forbidden')
    const perMinute = (value: number) => Math.max(1, Math.min(value, 10000))
    // A person a login server signed in counts by who they are, across their apps and refreshed
    // tokens; a dev token, which names no person, counts as one.
    const caller = principal.subject
      ? `person:${createHash('sha256').update(principal.subject).digest('hex')}`
      : `token:${createHash('sha256').update(token).digest('hex')}`
    // Only a tool call spends the call limits. Starting a session and listing the tools has a
    // budget of its own, so an agent that opens a session for each of its helpers still gets the
    // tools in every one of them after its calls are spent (H22).
    const isCall = body?.method === 'tools/call'
    // A client's own rate wins over the default; each person has a smaller budget of their own, so
    // one person cannot spend everyone's share of the client label (FR-408). The eval runner's
    // token is no person: a run counts against the eval client only.
    const clientLimit = perMinute(policy.client.rate_per_minute ?? policy.rates.client)
    const personLimit = principal.caller === 'agent' ? perMinute(policy.rates.person) : undefined
    // A tool's own limit applies per client; feedback tools are tighter even without one (FR-408).
    const toolLimit =
      name === null
        ? undefined
        : (policy.limits[name] ?? (tools[name].scope === 'feedback' ? 10 : undefined))
    const retry = limit(
      isCall
        ? [
            { key: `client:${client}`, limit: clientLimit },
            ...(personLimit === undefined ? [] : [{ key: caller, limit: personLimit }]),
            ...(toolLimit === undefined
              ? []
              : [{ key: `tool:${client}:${name}`, limit: Math.min(toolLimit, clientLimit) }]),
          ]
        : [{ key: `session:${caller}`, limit: SESSION_MESSAGES_PER_MINUTE }],
    )
    if (retry) {
      reply.header('Retry-After', retry)
      // In words, since an agent shows the person, or reads itself, only the answer's text.
      return deny(
        429,
        `Too many calls to ${productName} this minute. Wait ${retry} seconds, then try again.`,
        'rate_limited',
      )
    }
    const maxBytes = Math.max(1000, Math.min(policy.client.max_response_bytes ?? 100000, 100000))
    // What the server tells a client that connects (FR-343), with the data tool its definition
    // sources name, where this agent may publish without review, and About our business last. Only
    // a request that reads the instructions loads the served edition and the permissions for it.
    const describes = body?.method === 'initialize' || body?.method === 'server/discover'
    // A lookup that fails names none: the reply to a send still says what came of it.
    const permits =
      describes &&
      deps.permissions &&
      principal.agent &&
      principal.subject &&
      allowed.includes('send_draft')
        ? await deps
            .permissions({ personId: principal.subject, agentId: principal.agent.id })
            .catch((error: unknown) => {
              app.log.warn({ client, err: error }, 'MCP permissions to publish unavailable')
              return []
            })
        : []
    const instructions = serverInstructions(
      describes ? await deps.source.bundle().then(dataToolOf, () => null) : null,
      policy.about,
      policy.calendar,
      permits,
      allowed.includes('write_draft'),
    )
    // The draft card comes with read_draft; read_draft names it to a client that may draw it.
    const card = deps.apps === true && allowed.includes('read_draft')
    const namesCard = card && mayRenderApps(body)
    const handler = createMcpHandler(
      () => {
        const server = new McpServer(
          // The id is fixed, not the product's name, since AI agents may register the server by it;
          // the title follows the name (docs/product-name.md).
          { name: 'footnote', title: productName, version: footnoteVersion },
          {
            instructions,
            cacheHints: {
              'tools/list': { ttlMs: 0, cacheScope: 'private' },
              'server/discover': { ttlMs: 0, cacheScope: 'private' },
            },
          },
        )
        const list = (tool: ToolName) => {
          const definition = tools[tool]
          const outputSchema = toolOutputSchema(tool)
          server.registerTool(
            tool,
            {
              // The title is what people see when their agent calls the tool.
              title: definition.title,
              description: definition.description,
              // Arguments that do not fit reach the tool marked, so it answers them itself.
              inputSchema: lenientInputSchema(tool),
              ...(outputSchema ? { outputSchema } : {}),
              annotations: definition.annotations,
              // get_context loads in Claude Code before any search for it (anthropic/alwaysLoad).
              ...('_meta' in definition ? { _meta: definition._meta } : {}),
              ...(tool === 'read_draft' && namesCard ? { _meta: draftCardToolMeta } : {}),
            },
            async (args: unknown) => {
              const issues = invalidInputOf(args)
              if (issues) {
                status = 'invalid_input'
                // get_context's example names this install's own metric, never the demo's.
                const example =
                  tool === 'get_context'
                    ? await deps.source.bundle().then(
                        (bundle) => contextExample(bundle.terms),
                        () => undefined,
                      )
                    : undefined
                return {
                  ...invalidInputResult(tool, issues, example),
                  _meta: { tool_schema_digest: toolSchemaDigest },
                }
              }
              if (tool === 'write_draft' || tool === 'read_draft' || tool === 'send_draft') {
                const step = {
                  write_draft: 'write',
                  read_draft: 'read',
                  send_draft: 'send',
                } as const
                const outcome = await deps.sessions![step[tool]](args, principal)
                const result =
                  byteSize(outcome) > maxBytes
                    ? failure('The result cannot fit the client response limit.')
                    : outcome
                status = result.isError ? 'error' : 'ok'
                return { ...result, _meta: { tool_schema_digest: toolSchemaDigest } }
              }
              let result = await execute(
                tool,
                args,
                principal,
                maxBytes,
                (record) => {
                  pending.push(record)
                },
                (seq) => {
                  edition = seq
                },
                policy.calendar,
                allowed.includes('write_draft') && allowed.includes('send_draft'),
              )
              if (byteSize(result) > maxBytes)
                result = failure('The result cannot fit the client response limit.')
              status = result.isError ? 'error' : 'ok'
              resultStatus = resultStatusOf(result)
              // The overlay and cache hints the service put in _meta stay there (FR-346).
              return { ...result, _meta: { ...result._meta, tool_schema_digest: toolSchemaDigest } }
            },
          )
        }
        for (const tool of allowed) list(tool)
        if (card) registerDraftCard(server)
        // The prompt that starts a draft with the person comes with the tool that writes it.
        if (allowed.includes('write_draft'))
          server.registerPrompt(
            writeContext.name,
            {
              title: writeContext.title,
              description: writeContext.description,
              argsSchema: promptArgsSchema(),
            },
            ({ topic }: { topic?: string }) => ({ messages: writeContext.messages(topic) }),
          )
        return server
      },
      {
        maxSubscriptions: 0,
        onerror: () => {
          status = 'error'
        },
      },
    )
    try {
      const headers = new Headers()
      for (const [key, value] of Object.entries(request.headers))
        if (typeof value === 'string' && !['authorization', 'cookie'].includes(key))
          headers.set(key, value)
      const response = await handler.fetch(new Request(resource, { method: 'POST', headers }), {
        parsedBody: request.body,
      })
      reply.code(response.status)
      response.headers.forEach((value, key) => {
        reply.header(key, value)
      })
      reply.header('Cache-Control', 'no-store')
      // eslint-disable-next-line brand/no-product-name -- an HTTP header name, a technical name (docs/product-name.md)
      reply.header('X-Footnote-Tool-Digest', toolSchemaDigest)
      if (!name) status = response.ok ? 'ok' : 'error'
      // The SDK's legacy stateless transport uses SSE. Forward its stream without buffering subscriptions.
      if (response.body) {
        // The DOM library (tsconfig.node.json, through scripts/generate-api.ts) types the body as
        // the web stream; Node's own type is the one Readable.fromWeb takes.
        // eslint-disable-next-line @typescript-eslint/no-unnecessary-type-assertion
        const stream = Readable.fromWeb(response.body as NodeReadableStream)
        stream.on('data', (chunk: Buffer) => {
          responseBytes += chunk.length
        })
        stream.once('close', () => {
          void handler.close()
        })
        return reply.send(stream)
      }
      await handler.close()
      return reply.send()
    } catch {
      await handler.close()
      return deny(500, 'MCP request failed', 'error')
    }
  })
  app.addHook('onClose', async () => {
    await queue.flush()
  })
  return {
    flush: queue.flush,
    get droppedRecords() {
      return droppedRecords
    },
  }
}
