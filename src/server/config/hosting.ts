import type { HostingValue } from '../../contract/admin.ts'
import { DEFAULT_PRODUCT_NAME } from '../../domain/brand.ts'
import { hostingGroups } from '../../domain/hosting.ts'
import { WORKER_MEMORY_MB, WORKER_TIMEOUT_MS } from '../modules/connectors/index.ts'
import type { Config as Whole, Env } from './env.ts'

/** What the service read, before this list is added to it. */
type Config = Omit<Whole, 'hosting'>

/**
 * What Settings, Hosting shows an Admin (domain/hosting.ts): each variable's value in use, as
 * text, and whether it was set where the app runs or is the default. Only the variables with a
 * reader below are ever read: a secret has none, so its value cannot reach the page, and a new
 * variable shows nothing until it is listed there and given one here.
 */

type Variable = (typeof hostingGroups)[number]['variables'][number]
/** The variables whose value is shown: not a secret, and not one only the web app's build reads. */
type Shown = Exclude<Variable, { secret: true } | { effect: 'build' }>['key']
type Reader = (env: Env, config: Config) => string | null

const list = (values: readonly string[] | undefined) =>
  values && values.length ? values.join(', ') : null

/** An address without its user, password, query or fragment, where a key could sit. */
function address(value: string | undefined): string | null {
  if (value === undefined) return null
  const url = URL.parse(value)
  if (!url) return null
  url.username = ''
  url.password = ''
  url.search = ''
  url.hash = ''
  const bare = url.pathname === '/' && !value.split(/[?#]/)[0]!.endsWith('/')
  return bare ? url.href.slice(0, -1) : url.href
}

const builtin = (config: Config) =>
  config.loginServer.kind === 'builtin' ? config.loginServer : null
const external = (config: Config) =>
  config.loginServer.kind === 'external' ? config.loginServer : null

const readers: Record<Shown, Reader> = {
  NODE_ENV: (e) => e.NODE_ENV,
  HOST: (e) => e.HOST,
  PORT: (e) => String(e.PORT),
  LOG_LEVEL: (e) => e.LOG_LEVEL,
  FOOTNOTE_JOBS: (e) => e.FOOTNOTE_JOBS,
  FOOTNOTE_AUTH: (_, c) => c.auth,
  FOOTNOTE_DEV_PEOPLE_FILE: (e) => e.FOOTNOTE_DEV_PEOPLE_FILE ?? null,
  FOOTNOTE_OIDC_ISSUER: (e) => address(e.FOOTNOTE_OIDC_ISSUER),
  FOOTNOTE_OIDC_CLIENT_ID: (e) => e.FOOTNOTE_OIDC_CLIENT_ID ?? null,
  FOOTNOTE_OIDC_CLIENT_SECRET_FILE: (e) => e.FOOTNOTE_OIDC_CLIENT_SECRET_FILE ?? null,
  FOOTNOTE_OIDC_REDIRECT_URL: (e, c) =>
    address(e.FOOTNOTE_OIDC_REDIRECT_URL ?? c.oidc?.redirectUrl),
  FOOTNOTE_OIDC_SCOPES: (e) => e.FOOTNOTE_OIDC_SCOPES,
  FOOTNOTE_OIDC_GROUPS_CLAIM: (e) => e.FOOTNOTE_OIDC_GROUPS_CLAIM,
  FOOTNOTE_OIDC_ADMIN_GROUPS: (e) => e.FOOTNOTE_OIDC_ADMIN_GROUPS ?? null,
  FOOTNOTE_OIDC_MEMBER_GROUPS: (e) => e.FOOTNOTE_OIDC_MEMBER_GROUPS ?? null,
  FOOTNOTE_OIDC_NAME: (e) => e.FOOTNOTE_OIDC_NAME ?? null,
  FOOTNOTE_SESSION_IDLE_HOURS: (e) => String(e.FOOTNOTE_SESSION_IDLE_HOURS),
  FOOTNOTE_SESSION_MAX_DAYS: (e) => String(e.FOOTNOTE_SESSION_MAX_DAYS),
  FOOTNOTE_WEB_ORIGINS: (e) => list(e.FOOTNOTE_WEB_ORIGINS),
  FOOTNOTE_TRUSTED_PROXIES: (e) => list(e.FOOTNOTE_TRUSTED_PROXIES),
  MCP_RESOURCE_URL: (e) => address(e.MCP_RESOURCE_URL),
  FOOTNOTE_LOGIN_SERVER: (e) => e.FOOTNOTE_LOGIN_SERVER,
  FOOTNOTE_OAUTH_ISSUER: (e, c) => address(e.FOOTNOTE_OAUTH_ISSUER ?? builtin(c)?.issuer),
  FOOTNOTE_OAUTH_CONSENT_URL: (e, c) =>
    address(e.FOOTNOTE_OAUTH_CONSENT_URL ?? builtin(c)?.consentUrl),
  FOOTNOTE_OAUTH_SIGNING_KEY_FILE: (e) => e.FOOTNOTE_OAUTH_SIGNING_KEY_FILE,
  FOOTNOTE_OAUTH_PREVIOUS_KEY_FILES: (e) => e.FOOTNOTE_OAUTH_PREVIOUS_KEY_FILES ?? null,
  FOOTNOTE_OAUTH_DYNAMIC_REGISTRATION: (e, c) =>
    e.FOOTNOTE_OAUTH_DYNAMIC_REGISTRATION ??
    (builtin(c) ? (builtin(c)!.dynamicRegistration ? 'on' : 'off') : null),
  FOOTNOTE_OAUTH_REFRESH_IDLE_HOURS: (e) => String(e.FOOTNOTE_OAUTH_REFRESH_IDLE_HOURS),
  FOOTNOTE_OAUTH_CONNECTION_DAYS: (e) => String(e.FOOTNOTE_OAUTH_CONNECTION_DAYS),
  MCP_DEV_KEY_FILE: (e) => e.MCP_DEV_KEY_FILE,
  MCP_AUTH_ISSUER: (e, c) => address(e.MCP_AUTH_ISSUER ?? external(c)?.issuer),
  MCP_AUTH_JWKS_URL: (e, c) => address(e.MCP_AUTH_JWKS_URL ?? external(c)?.jwksUrl),
  FOOTNOTE_MCP_APPS: (e) => e.FOOTNOTE_MCP_APPS,
  MODELS: (e) => e.MODELS,
  ANTHROPIC_BASE_URL: (_, c) => address(c.modelEnv.ANTHROPIC_BASE_URL),
  VERCEL_AI_GATEWAY_BASE_URL: (_, c) => address(c.modelEnv.VERCEL_AI_GATEWAY_BASE_URL),
  OPENAI_BASE_URL: (_, c) => address(c.modelEnv.OPENAI_BASE_URL),
  FOOTNOTE_MODEL: (e) =>
    e.FOOTNOTE_MODEL ? `${e.FOOTNOTE_MODEL.provider}:${e.FOOTNOTE_MODEL.model}` : null,
  FOOTNOTE_MODEL_PRICES: (e) =>
    e.FOOTNOTE_MODEL_PRICES
      ? `${e.FOOTNOTE_MODEL_PRICES.input},${e.FOOTNOTE_MODEL_PRICES.output}`
      : null,
  FOOTNOTE_JUDGE_MODEL: (e) =>
    e.FOOTNOTE_JUDGE_MODEL
      ? `${e.FOOTNOTE_JUDGE_MODEL.provider}:${e.FOOTNOTE_JUDGE_MODEL.model}`
      : null,
  FOOTNOTE_JUDGE_MODEL_PRICES: (e) =>
    e.FOOTNOTE_JUDGE_MODEL_PRICES
      ? `${e.FOOTNOTE_JUDGE_MODEL_PRICES.input},${e.FOOTNOTE_JUDGE_MODEL_PRICES.output}`
      : null,
  CUBE_MODEL_DIR: (e) => e.CUBE_MODEL_DIR ?? null,
  FOOTNOTE_SERVER_FOLDERS: (e) =>
    list(Object.entries(e.FOOTNOTE_SERVER_FOLDERS ?? {}).map(([id, folder]) => `${id}: ${folder}`)),
  FOOTNOTE_DOMAIN_OVERRIDES: (e) => e.FOOTNOTE_DOMAIN_OVERRIDES ?? null,
  CUBE_RENAMES_FILE: (e) => e.CUBE_RENAMES_FILE ?? null,
  CUBE_VIEWS_FILE: (e) => e.CUBE_VIEWS_FILE ?? null,
  CUBE_COMPILE_TIMEOUT_SECONDS: (e) =>
    String(e.CUBE_COMPILE_TIMEOUT_SECONDS ?? WORKER_TIMEOUT_MS / 1000),
  CUBE_COMPILE_MEMORY_MB: (e) => String(e.CUBE_COMPILE_MEMORY_MB ?? WORKER_MEMORY_MB),
  FOOTNOTE_EGRESS_PRIVATE_HOSTS: (e) => e.FOOTNOTE_EGRESS_PRIVATE_HOSTS ?? null,
  FOOTNOTE_SECRETS_DIR: (e) => e.FOOTNOTE_SECRETS_DIR ?? null,
  FOOTNOTE_PRODUCT_NAME: (e) => e.FOOTNOTE_PRODUCT_NAME?.trim() ?? DEFAULT_PRODUCT_NAME,
  FOOTNOTE_PROFILE_LABEL: (e) => e.FOOTNOTE_PROFILE_LABEL ?? null,
  FOOTNOTE_FIXED_TODAY: (e) => e.FOOTNOTE_FIXED_TODAY ?? null,
  FOOTNOTE_WEB_READ_LOOPBACK: (e) => e.FOOTNOTE_WEB_READ_LOOPBACK,
  FOOTNOTE_LAB_DRIVERS: (_e, config) => (config.labDrivers ? 'on' : 'off'),
}

/**
 * Every variable the service knows a value of, in the page's order, from the environment it
 * started with (`present`, its empty values left out) and what it read from it.
 */
export function hostingValues(
  present: Readonly<Record<string, string | undefined>>,
  env: Env,
  config: Config,
): HostingValue[] {
  return hostingGroups.flatMap((group) =>
    group.variables.flatMap((variable): HostingValue[] => {
      const source = present[variable.key] === undefined ? 'default' : 'environment'
      if ('secret' in variable) return [{ key: variable.key, value: null, secret: true, source }]
      if ('effect' in variable && variable.effect === 'build') return []
      const read = readers[variable.key]
      return [{ key: variable.key, value: read(env, config), secret: false, source }]
    }),
  )
}
