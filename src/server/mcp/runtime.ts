import { createRemoteJWKSet } from 'jose'
import pg from 'pg'
import type { Logger } from 'pino'
import type { Config } from '../config/env.ts'
import { calendarDateTypes, connectTimeoutMs, type PoolOptions } from '../db/database.ts'
import { createEditionSource } from '../modules/editions/index.ts'
import {
  createAccessKeyVerifier,
  servingAgentCheck,
  servingKeyCheck,
  withAccessKeys,
} from '../modules/access-keys/index.ts'
import type { LoginServer } from '../modules/oauth/index.ts'
import {
  createDevVerifier,
  createIssuerVerifier,
  createPersonVerifier,
  devIssuer,
  devKey,
  withAgents,
  type TokenVerifier,
} from './auth.ts'
import { createAnonymousStore } from './store.ts'

/**
 * The MCP server's dependencies. It verifies every token itself (FR-402), choosing by issuer: dev
 * tokens from `npm run token:dev`, and a person's tokens from the login server the settings name
 * (FR-404): the built-in one, whose keys it holds, or another one, whose key set it reads. An
 * access key an administrator made is checked with the database at every request, and so is what
 * an administrator lets each agent do (FR-420).
 */
export async function createMcpDependencies(
  config: Config,
  logger: Logger,
  login?: LoginServer,
  options: PoolOptions = {},
) {
  const pool = new pg.Pool({
    connectionString: config.databaseServeUrl,
    application_name: 'footnote-serve',
    connectionTimeoutMillis: options.connectTimeoutMs ?? connectTimeoutMs,
    statement_timeout: 5000,
    types: calendarDateTypes,
    ...(options.max === undefined ? {} : { max: options.max }),
  })
  pool.on('error', () =>
    logger.error({ reason: 'connection_failed' }, 'serving database connection failed'),
  )
  options.attach?.(pool)
  const verifiers = new Map<string, TokenVerifier>()
  // Production has no dev key: a dev token there names an issuer nobody configured.
  if (config.nodeEnv !== 'production') {
    const key = await devKey(config.mcpDevKeyFile, config.nodeEnv)
    verifiers.set(devIssuer, createDevVerifier(key, config.mcpResourceUrl, config.nodeEnv))
  }
  const servers: string[] = []
  if (config.loginServer.kind === 'builtin' && login) {
    verifiers.set(login.issuer, login.verifier)
    servers.push(login.issuer)
  }
  if (config.loginServer.kind === 'external') {
    const { issuer, jwksUrl } = config.loginServer
    verifiers.set(
      issuer,
      createPersonVerifier({
        issuer,
        resource: config.mcpResourceUrl,
        keys: createRemoteJWKSet(new URL(jwksUrl), { timeoutDuration: 5000 }),
        algorithms: ['EdDSA', 'ES256', 'RS256', 'PS256'],
        requireAccessTokenType: false,
      }),
    )
    servers.push(issuer)
  }
  const serving = {
    query: async <Row extends pg.QueryResultRow>(sql: string, values?: unknown[]) =>
      (await pool.query<Row>(sql, values)).rows,
  }
  return {
    // Drivers are read only in the lab (FOOTNOTE_LAB_DRIVERS), which production refuses.
    source: createEditionSource(pool, undefined, { drivers: config.labDrivers }),
    store: createAnonymousStore(pool),
    verifier: withAccessKeys(
      withAgents(createIssuerVerifier(verifiers), servingAgentCheck(serving)),
      createAccessKeyVerifier(servingKeyCheck(serving)),
    ),
    resource: config.mcpResourceUrl,
    authorizationServers: servers,
    apps: config.mcpApps,
    close: () => pool.end(),
  }
}
