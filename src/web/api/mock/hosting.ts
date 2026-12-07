import type { HostingValue } from '../client'
import { APP_URL, MCP_URL, PRODUCT, SLUG } from '@/lib/brand'
import { hostingVariables } from '@domain/hosting'
import type { Address } from './scenario'

// Settings, Hosting in the demo: Larchwood Outdoor's install on a server of its own, signed in with
// the company account, with a real model connected. Only the values set where it runs are listed
// here; the rest are the defaults the service would report. The review flags play the rest:
// ?model=none an install with no model, ?origin=server a model folder on the server, ?label= the
// install's name in the header.

const set = (value: string | null): Omit<HostingValue, 'key'> => ({
  value,
  secret: false,
  source: 'environment',
})
const secret: Omit<HostingValue, 'key'> = { value: null, secret: true, source: 'environment' }

/** What the service would say when nothing is set: its defaults, a secret only as not set. */
const DEFAULTS: Record<string, string | null> = {
  PORT: '3000',
  LOG_LEVEL: 'info',
  FOOTNOTE_JOBS: 'on',
  FOOTNOTE_OIDC_REDIRECT_URL: `${APP_URL}/api/v1/auth/oidc/callback`,
  FOOTNOTE_OIDC_SCOPES: 'openid email profile',
  FOOTNOTE_OIDC_GROUPS_CLAIM: 'groups',
  FOOTNOTE_SESSION_IDLE_HOURS: '12',
  FOOTNOTE_SESSION_MAX_DAYS: '7',
  FOOTNOTE_LOGIN_SERVER: 'builtin',
  FOOTNOTE_OAUTH_ISSUER: APP_URL,
  FOOTNOTE_OAUTH_CONSENT_URL: `${APP_URL}/connect/approve`,
  FOOTNOTE_OAUTH_SIGNING_KEY_FILE: `.${SLUG}-oauth-key.pem`,
  FOOTNOTE_OAUTH_DYNAMIC_REGISTRATION: 'off',
  FOOTNOTE_OAUTH_REFRESH_IDLE_HOURS: '168',
  FOOTNOTE_OAUTH_CONNECTION_DAYS: '30',
  MCP_DEV_KEY_FILE: `.${SLUG}-dev-key.pem`,
  FOOTNOTE_MCP_APPS: 'off',
  MODELS: 'mock',
  CUBE_COMPILE_TIMEOUT_SECONDS: '120',
  CUBE_COMPILE_MEMORY_MB: '1024',
  FOOTNOTE_PRODUCT_NAME: PRODUCT,
  FOOTNOTE_WEB_READ_LOOPBACK: 'off',
  FOOTNOTE_LAB_DRIVERS: 'off',
}

/** Every value Hosting shows in the demo, in the page's order. */
export function hostingOf({ query }: Address, noModel: boolean): HostingValue[] {
  const label = query.label?.trim()
  const chosen: Record<string, Omit<HostingValue, 'key'>> = {
    NODE_ENV: set('production'),
    HOST: set('0.0.0.0'),
    DATABASE_URL: secret,
    DATABASE_URL_SERVE: secret,
    FOOTNOTE_AUTH: set('oidc'),
    FOOTNOTE_OIDC_ISSUER: set('https://login.larchwood.example'),
    FOOTNOTE_OIDC_CLIENT_ID: set(`${SLUG}-web`),
    FOOTNOTE_OIDC_CLIENT_SECRET_FILE: set(`/etc/${SLUG}/oidc-client-secret`),
    FOOTNOTE_OIDC_ADMIN_GROUPS: set('data-team'),
    FOOTNOTE_OIDC_MEMBER_GROUPS: set('staff, store-managers'),
    FOOTNOTE_OIDC_NAME: set('Larchwood account'),
    FOOTNOTE_WEB_ORIGINS: set(APP_URL),
    FOOTNOTE_TRUSTED_PROXIES: set('10.0.0.0/8'),
    MCP_RESOURCE_URL: set(MCP_URL),
    FOOTNOTE_OAUTH_SIGNING_KEY_FILE: set(`/var/lib/${SLUG}/oauth-key.pem`),
    ...(noModel
      ? {}
      : {
          MODELS: set('live'),
          ANTHROPIC_API_KEY: secret,
          FOOTNOTE_MODEL: set('anthropic:claude-sonnet-5-5'),
        }),
    ...(query.origin === 'server' ? { CUBE_MODEL_DIR: set(`/srv/${SLUG}/cube`) } : {}),
    FOOTNOTE_EGRESS_PRIVATE_HOSTS: set('artifacts.larchwood.example'),
    FOOTNOTE_SECRETS_DIR: set(`/var/lib/${SLUG}/secrets`),
    ...(label ? { FOOTNOTE_PROFILE_LABEL: set(label) } : {}),
    FOOTNOTE_SUPPORT_EMAIL: set('data-help@larchwood.example'),
    FOOTNOTE_METRICS_TOKEN: secret,
  }
  return hostingVariables.map((v): HostingValue => {
    const value = chosen[v.key]
    if (value) return { key: v.key, ...value }
    return {
      key: v.key,
      value: v.secret ? null : (DEFAULTS[v.key] ?? null),
      secret: !!v.secret,
      source: 'default',
    }
  })
}
