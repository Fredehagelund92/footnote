import { createHash, randomUUID } from 'node:crypto'
import { rename, writeFile } from 'node:fs/promises'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { finished } from 'node:stream/promises'
import { waitUntil } from '@vercel/functions'
import { attachDatabasePool } from '@vercel/functions/db-connections'
import type pg from 'pg'
import type { Logger } from 'pino'
import { bundled } from './bundled.ts'
import { ConfigError, loadConfig } from './config/env.ts'
import { mayChange, relayOutbox } from './modules/notifications/index.ts'
import { createLogger } from './observability/logger.ts'
import { createService, logConfiguration, ServiceError, type Service } from './service.ts'

/**
 * The service as a Vercel function (deploy/vercel/README.md): the same service as main.ts, answering one
 * request at a time. It never listens on a port and never starts the job runner or the outbox
 * relay's listener, because an instance is frozen between requests. Instead, after each change
 * through the API it relays the outbox once (waitUntil keeps the instance up until that is done),
 * so the inbox items a change makes still arrive. /api/v1, /health and the agent doorway (/mcp, the
 * login server's /oauth and /.well-known) reach it (vercel.json). The doorway opens only with
 * FOOTNOTE_OAUTH_SIGNING_KEY set (agentSettings).
 */

/** What this entry sets when the environment does not. */
export const vercelDefaults = {
  // Vercel's edge writes X-Forwarded-For itself, so each caller counts against a limit of its own.
  FOOTNOTE_TRUSTED_PROXIES: 'vercel',
  // Only /tmp can be written. Each instance makes its own dev key, which no caller has.
  MCP_DEV_KEY_FILE: join(tmpdir(), 'footnote-dev-key.pem'),
}

/**
 * Connections per instance, in each of its two pools. Several instances run at once, each with its
 * pools, so small ones keep the total under what the database's connection pooler takes (Neon's
 * pooled address).
 */
export const POOL_MAX = 5

/** How long a new connection may take: Neon's compute sleeps when idle and wakes on the first. */
export const CONNECT_TIMEOUT_MS = 15_000

/**
 * The settings that open the agent doorway, or keep it shut. Instances share no disk, so a key each
 * made for itself would sign tokens the others refuse. The login server's key comes from
 * FOOTNOTE_OAUTH_SIGNING_KEY instead, and each instance writes it to a file only it reads. Without
 * the key, neither the login server nor the MCP server runs.
 */
export async function agentSettings(
  environment: Record<string, string | undefined>,
): Promise<{ open: boolean; settings: Record<string, string> }> {
  const key = environment.FOOTNOTE_OAUTH_SIGNING_KEY
  if (!key) return { open: false, settings: { FOOTNOTE_LOGIN_SERVER: 'off' } }
  // Named by the key, written whole and then renamed into place: instances that start together
  // never read a half-written file, and a different key never lands on this one's file.
  const file = join(
    tmpdir(),
    `footnote-oauth-key-${createHash('sha256').update(key).digest('hex').slice(0, 16)}.pem`,
  )
  const draft = `${file}.${randomUUID()}`
  await writeFile(draft, key, { mode: 0o600 })
  await rename(draft, file)
  return { open: true, settings: { FOOTNOTE_OAUTH_SIGNING_KEY_FILE: file } }
}

/** What the function needs from Vercel's runtime (@vercel/functions), so tests can stand in for it. */
export interface VercelRuntime {
  /** Keeps the instance up after the response until the promise settles. */
  waitUntil(promise: Promise<unknown>): void
  /** Releases the pool's idle connections before the instance is frozen. */
  attachDatabasePool(pool: pg.Pool): void
}

type Handler = (request: IncomingMessage, response: ServerResponse) => Promise<void>

export function createVercelHandler(
  environment: Record<string, string | undefined>,
  runtime: VercelRuntime,
): Handler {
  let starting: Promise<{ service: Service; logger: Logger }> | undefined
  async function start() {
    const agents = await agentSettings(environment)
    const config = loadConfig({ ...vercelDefaults, ...environment, ...agents.settings })
    const logger = createLogger({ level: config.logLevel })
    logConfiguration(config, logger)
    const service = await createService(config, logger, {
      mcp: agents.open,
      ...(bundled ? { devPeople: bundled.people } : {}),
      pool: {
        max: POOL_MAX,
        connectTimeoutMs: CONNECT_TIMEOUT_MS,
        attach: (pool) => runtime.attachDatabasePool(pool),
      },
    })
    await service.app.ready()
    return { service, logger }
  }

  return async (request, response) => {
    let started
    try {
      started = await (starting ??= start())
    } catch (error) {
      // The next request tries again. A configuration error names each bad setting, never a value.
      starting = undefined
      if (error instanceof ConfigError || error instanceof ServiceError)
        console.error(error.message)
      else console.error(error)
      response.writeHead(503, { 'content-type': 'application/json; charset=utf-8' })
      response.end(
        JSON.stringify({
          code: 'UNAVAILABLE',
          message: 'The service could not start. Its log says why.',
        }),
      )
      return
    }
    const { service, logger } = started
    if (mayChange(request.method, request.url))
      runtime.waitUntil(
        finished(response)
          .catch(() => undefined)
          .then(() => relayOutbox(service.database))
          .catch((error: unknown) => logger.error({ err: error }, 'outbox relay failed')),
      )
    service.app.server.emit('request', request, response)
  }
}

export default createVercelHandler(process.env, { waitUntil, attachDatabasePool })
