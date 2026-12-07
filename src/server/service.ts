import { fileURLToPath } from 'node:url'
import type { FastifyInstance } from 'fastify'
import type { Logger } from 'pino'
import {
  createDevSignIn,
  createOidcSignIn,
  readClientSecret,
  readDevPeople,
  type DevPerson,
  type SignIn,
} from './modules/auth/index.ts'
import { createMcpDependencies } from './mcp/runtime.ts'
import { buildApp } from './app.ts'
import { systemClock, type Clock } from './clock.ts'
import { describeDatabase, type Config } from './config/env.ts'
import { createDatabase, type Database, type PoolOptions } from './db/database.ts'
import {
  ConnectorRegistry,
  configuredSources,
  connectorSyncJob,
  createWorkspaceSources,
  noSecretStore,
  openLocalSecretStore,
  type SecretStore,
} from './modules/connectors/index.ts'
import { readyHelp } from './modules/answer/index.ts'
import { evalJobs } from './modules/evals/index.ts'
import { alertsJob } from './modules/alerts/index.ts'
import { gapDetectionJob } from './modules/gaps/index.ts'
import { savedCheckJob } from './modules/saved-questions/index.ts'
import { createJobRunner, maintenanceJobs, type JobRunner } from './modules/jobs/index.ts'
import {
  checkModelKeys,
  checkModelSettings,
  checkWords,
  createModelChecks,
  createModelPort,
  fillModelSettings,
  keyCheckLine,
  ModelConfigError,
  readModelSettings,
  roleFails,
  roleModels,
  settingPrices,
  type ModelChecks,
  type ModelPort,
  type ModelSettings,
} from './modules/models/index.ts'
import { createRelay, outboxRelayJob, type Relay } from './modules/notifications/index.ts'
import { createLoginServer, loadKeyRing } from './modules/oauth/index.ts'
import { snapshotJob, weeklyRollupJob } from './modules/observability/index.ts'
import { createPageReader, type PageReader } from './modules/web/index.ts'

/**
 * The service, composed from its configuration: the database, sign-in, the models, the job
 * runner, the outbox relay and the HTTP app. Nothing listens yet, and the runner and the relay wait
 * to be started. The long-running process (main.ts) listens and starts both; the Vercel function
 * (vercel.ts) starts neither and answers one request at a time.
 */

/** The demo's sample people, whom the picker offers on the demo and nowhere else. */
const samplePeopleFile = fileURLToPath(new URL('../../db/seed/people.local.yml', import.meta.url))

export interface Service {
  app: FastifyInstance
  database: Database
  jobs: JobRunner
  relay: Relay
  /**
   * The model check of each role, with real models (models/capability.ts): logged, and kept for
   * Ask, test runs and Settings. The long-running process makes it once it listens.
   */
  checkModels(): Promise<void>
}

export interface ServiceOptions {
  /** The MCP server and its serving pool. Off where /mcp is not served. Default on. */
  mcp?: boolean
  /** The picker's own list of people, when it is not read from FOOTNOTE_DEV_PEOPLE_FILE. */
  devPeople?: readonly DevPerson[]
  /** The options of both pools, the application's and the MCP server's serving pool. */
  pool?: PoolOptions
}

/** Why the service could not be composed. The message names the setting, never a secret. */
export class ServiceError extends Error {
  override name = 'ServiceError'
}

/** The start-up log lines: what is configured, and a warning when anyone can sign in as anyone. */
export function logConfiguration(config: Config, logger: Logger): void {
  logger.info(
    {
      nodeEnv: config.nodeEnv,
      jobs: config.jobs ? 'on' : 'off',
      database: describeDatabase(config.databaseUrl),
      auth: config.auth,
      oidcIssuer: config.oidc?.issuer ?? null,
      fixedToday: config.fixedToday ?? null,
      models: config.models,
      cubeModelDir: config.cubeModelDir ?? null,
      serverFolders: Object.keys(config.serverFolders),
      secretStore: config.secretsDir === undefined ? 'off' : 'local',
      metrics: config.metricsToken === undefined ? 'off' : 'on',
      webReadLoopback: config.webReadLoopback ? 'on' : 'off',
      labDrivers: config.labDrivers ? 'on' : 'off',
      loginServer: config.loginServer.kind,
      mcpApps: config.mcpApps ? 'on' : 'off',
      trustedProxies: config.trustedProxies,
    },
    'configuration loaded',
  )
  // The pickers let anyone who reaches the service in as anyone, administrators included.
  if (config.auth !== 'oidc')
    logger.warn(
      `Sign-in is the people picker (FOOTNOTE_AUTH=${config.auth}): anyone who can reach this service can sign in as any person, an administrator included. Only for trying it out on this computer; for real people, set NODE_ENV=production and sign people in with your OpenID Connect provider (docs/run-in-production.md).`,
    )
}

/**
 * Says in the start-up log whether each provider the model settings use takes its key: a refused
 * key as an error that names its variable, so a wrong key is not first met as Ask failing (T2).
 */
export async function reportModelKeys(
  models: ModelPort,
  settings: ModelSettings,
  logger: Pick<Logger, 'error' | 'warn' | 'info'>,
): Promise<void> {
  for (const key of await checkModelKeys(models, settings)) {
    const line = keyCheckLine(key)
    if (key.check.outcome === 'refused') logger.error(line!)
    else if (line) logger.warn(line)
    else logger.info({ provider: key.provider }, 'model key accepted')
  }
}

/**
 * The reader of the pages people link (FR-144): the public web only, or, for the end-to-end
 * tests, which serve their pages on this machine, this machine too. Every build has one: without
 * it a pasted link was never read (30 Oct to 24 Nov 2026).
 */
export function pageReaderOf(config: Pick<Config, 'webReadLoopback'>): PageReader {
  return createPageReader({ loopback: config.webReadLoopback })
}

/** Composes the service. When that fails, the database pool it opened is closed again. */
export async function createService(
  config: Config,
  logger: Logger,
  options: ServiceOptions = {},
): Promise<Service> {
  const clock = systemClock(config.fixedToday)
  const database = createDatabase(config.databaseUrl, logger, options.pool)
  try {
    return await compose(config, logger, options, clock, database)
  } catch (error) {
    await database.close()
    throw error
  }
}

async function compose(
  config: Config,
  logger: Logger,
  options: ServiceOptions,
  clock: Clock,
  database: Database,
): Promise<Service> {
  let models
  try {
    models = createModelPort({ mode: config.models, env: config.modelEnv })
    // The one-line start sets the roles no one has changed yet, before they are checked.
    const { startModels } = config
    if (startModels.model || startModels.judge) {
      const filled = await fillModelSettings(database, models, startModels).catch(
        (error: unknown) => {
          if (error instanceof ModelConfigError) throw error
          logger.warn({ err: error }, 'model settings not filled: the database is not reachable')
          return []
        },
      )
      for (const setting of filled) logger.info({ setting }, 'model setting filled at start-up')
    }
    // With real models, every role's provider and model must be one this service can serve
    // before it answers. Without the database the check waits for each use and each change.
    if (models.mode === 'live') {
      const settings = await readModelSettings(database).catch((error: unknown) => {
        if (error instanceof ModelConfigError) throw error
        logger.warn({ err: error }, 'model settings not checked: the database is not reachable')
        return null
      })
      if (settings) {
        checkModelSettings(models, settings)
        // Spend is counted at these prices; one at 0 counts nothing against the limits.
        for (const priced of settingPrices(settings))
          logger.info(priced, 'model priced by its setting, in US dollars per million tokens')
        // Whether each provider takes its key, said in the log while the service starts.
        void reportModelKeys(models, settings, logger)
      }
    }
  } catch (error) {
    if (!(error instanceof ModelConfigError)) throw error
    throw new ServiceError(error.message)
  }
  let login
  if (config.loginServer.kind === 'builtin') {
    try {
      login = createLoginServer({
        config: config.loginServer,
        resource: config.mcpResourceUrl,
        keys: await loadKeyRing({
          file: config.loginServer.signingKeyFile,
          previousFiles: config.loginServer.previousKeyFiles,
          nodeEnv: config.nodeEnv,
        }),
        nodeEnv: config.nodeEnv,
        now: () => clock.now(),
      })
    } catch (error) {
      // The message names the setting and the file, never key material.
      throw new ServiceError(
        error instanceof Error ? error.message : 'the login server could not start',
      )
    }
  }
  // How people sign in (FOOTNOTE_AUTH): the picker from a local file, or the company's OIDC provider.
  let signIn: SignIn
  if (config.oidc) {
    let clientSecret: string | null = null
    if (config.oidc.clientSecretFile !== null) {
      try {
        clientSecret = await readClientSecret(config.oidc.clientSecretFile)
      } catch (error) {
        // The message names the setting and the file, never the secret.
        throw new ServiceError(
          error instanceof Error ? error.message : 'the client secret could not be read',
        )
      }
    }
    signIn = createOidcSignIn({
      settings: { ...config.oidc, clientSecret },
      database,
      webOrigin: config.webOrigins[0]!,
      lifetime: config.sessions,
    })
  } else {
    // A list the host gave is offered as it is. With none, the demo offers its sample people, and
    // a workspace on its own data its own: the first person there says who they are.
    const listed =
      options.devPeople ??
      (config.devPeopleFile === undefined ? [] : await readDevPeople(config.devPeopleFile))
    signIn = createDevSignIn(listed, config.nodeEnv, {
      method: config.auth === 'demo' ? 'demo' : 'dev',
      lifetime: config.sessions,
      sample: listed.length ? [] : await readDevPeople(samplePeopleFile),
    })
  }
  let secrets: SecretStore = noSecretStore
  if (config.secretsDir !== undefined) {
    try {
      secrets = await openLocalSecretStore(config.secretsDir)
    } catch (error) {
      // The message names the folder and what is wrong with it, never a secret.
      throw new ServiceError(
        error instanceof Error ? error.message : 'the secret store could not open',
      )
    }
  }
  const mcp =
    options.mcp === false
      ? undefined
      : await createMcpDependencies(config, logger, login, options.pool)
  const sources = new ConnectorRegistry(configuredSources(config), {
    secrets,
    worker: config.cubeCompile,
  })
  const workspaceSources = createWorkspaceSources({ secrets, registry: sources })
  // With real models, each model is checked once for what its roles need (models:check).
  const checks = models.mode === 'live' ? createModelChecks({ database }) : undefined
  const jobs = createJobRunner({
    connectionString: config.databaseUrl,
    database,
    logger,
    jobs: [
      ...maintenanceJobs,
      outboxRelayJob,
      gapDetectionJob,
      alertsJob({ clock }),
      weeklyRollupJob({ clock }),
      snapshotJob({ clock }),
      connectorSyncJob(sources, { clock }),
      savedCheckJob({ clock }),
      ...evalJobs({ port: models, clock, ...(checks ? { checks } : {}) }),
    ],
  })
  const relay = createRelay({ connectionString: config.databaseUrl, database, logger })
  // Ask's help is searched in memory: built now, the first question about Footnote never waits.
  const started = performance.now()
  logger.info({ parts: readyHelp(), ms: Math.round(performance.now() - started) }, 'help ready')
  const app = buildApp({
    database,
    jobs,
    sources,
    workspaceSources,
    logger,
    ...(mcp ? { mcp } : {}),
    clock,
    models,
    signIn,
    origins: config.webOrigins,
    trustedProxies: config.trustedProxies,
    nodeEnv: config.nodeEnv,
    metricsToken: config.metricsToken,
    ...(checks ? { modelChecks: checks } : {}),
    profileLabel: config.profileLabel,
    hosting: config.hosting,
    labDrivers: config.labDrivers,
    readPage: pageReaderOf(config),
    login,
  })
  app.addHook('preClose', () => relay.stop())
  return {
    app,
    database,
    jobs,
    relay,
    checkModels: () => (checks ? checkModels(models, checks, database, logger) : Promise.resolve()),
  }
}

/**
 * Checks each role's model and logs what it means: a warning where a role cannot do what it
 * needs. Never throws: a model that fails changes what Ask and test runs do, not whether the
 * service runs.
 */
async function checkModels(
  port: ModelPort,
  checks: ModelChecks,
  database: Database,
  logger: Logger,
): Promise<void> {
  try {
    for (const { role, choice } of roleModels(port, await readModelSettings(database))) {
      const check = await checks.of(choice, role)
      const fields = { setting: `models.${role}`, ...check }
      if (roleFails(role, check)) logger.warn(fields, `model check: ${checkWords(role, check)}`)
      else logger.info(fields, `model check: ${checkWords(role, check)}`)
    }
  } catch (error) {
    logger.warn({ err: error }, 'model check not made')
  }
}
