import { describe, expect, it } from 'vitest'
import { builtVariables, hostingGroups, hostingVariables } from '../../src/domain/hosting.ts'
import { configVariables, loadConfig } from '../../src/server/config/env.ts'
import { providerEnvNames } from '../../src/server/modules/models/index.ts'

/*
  Settings, Hosting (domain/hosting.ts, config/hosting.ts): every variable the service reads, and
  the one the web build reads, listed once in a group, and shown to an Admin read only. A secret
  never leaves the service: only whether it is set. The list is an allow-list, so a variable added
  to env.ts fails here until it is listed and, if it is not a secret, given a reader.
*/

const databaseUrl = 'postgres://localhost:5432/context_layer_dev'
const keys = hostingVariables.map((v) => v.key)

describe('the variables Hosting lists', () => {
  it('are every variable the service and the web build read, each once', () => {
    expect(new Set(keys).size).toBe(keys.length)
    expect([...keys].sort()).toEqual(
      [...configVariables, ...providerEnvNames(), ...builtVariables].sort(),
    )
  })

  it('are each in a group with a name, and with a short hint where there is one', () => {
    for (const group of hostingGroups) {
      expect(group.variables.length, group.id).toBeGreaterThan(0)
      for (const v of group.variables) {
        expect(v.name, v.key).not.toBe('')
        if ('hint' in v) expect(v.hint.split(' ').length, v.key).toBeLessThanOrEqual(14)
      }
    }
  })
})

describe('what the service sends of them', () => {
  // A word only a secret holds: it must never be in what Hosting is sent.
  const SECRET = 'S3CRETW0RD'
  const environment = {
    DATABASE_URL: `postgres://context_layer_api:${SECRET}@db.example:5432/context`,
    DATABASE_URL_SERVE: `postgres://context_layer_serve:${SECRET}@db.example:5432/context`,
    ANTHROPIC_API_KEY: `sk-${SECRET}`,
    ANTHROPIC_AUTH_TOKEN: `token-${SECRET}`,
    VERCEL_AI_GATEWAY_API_KEY: `gw-${SECRET}`,
    OPENAI_API_KEY: `sk-${SECRET}`,
    FOOTNOTE_METRICS_TOKEN: `${SECRET}${SECRET}${SECRET}${SECRET}`,
    // An address can carry a key too: in its user, its password or its query.
    ANTHROPIC_BASE_URL: `https://team:${SECRET}@gateway.example/v1?key=${SECRET}#${SECRET}`,
    OPENAI_BASE_URL: `http://${SECRET}@127.0.0.1:11434/v1`,
    FOOTNOTE_OIDC_ISSUER: 'https://idp.example/realm',
    MCP_AUTH_JWKS_URL: 'https://auth.example/jwks.json',
    MCP_RESOURCE_URL: `http://${SECRET}:${SECRET}@localhost:3000/mcp?key=${SECRET}#${SECRET}`,
    MODELS: 'live',
    FOOTNOTE_MODEL: 'anthropic:claude-sonnet-5-5',
    PORT: '8080',
  }
  const hosting = loadConfig(environment).hosting
  const row = (key: string) => hosting.find((h) => h.key === key)

  it('never holds a secret, or a key inside an address', () => {
    expect(JSON.stringify(hosting)).not.toContain(SECRET)
    for (const v of hostingVariables.filter((v) => v.secret))
      expect(row(v.key), v.key).toEqual({
        key: v.key,
        value: null,
        secret: true,
        source: v.key in environment ? 'environment' : 'default',
      })
    expect(row('ANTHROPIC_BASE_URL')?.value).toBe('https://gateway.example/v1')
    expect(row('OPENAI_BASE_URL')?.value).toBe('http://127.0.0.1:11434/v1')
    expect(row('MCP_RESOURCE_URL')?.value).toBe('http://localhost:3000/mcp')
    expect(row('FOOTNOTE_OIDC_ISSUER')?.value).toBe('https://idp.example/realm')
    expect(row('MCP_AUTH_JWKS_URL')?.value).toBe('https://auth.example/jwks.json')
  })

  it('refuses to start with a key inside an address it would show', () => {
    for (const key of [
      'FOOTNOTE_OIDC_ISSUER',
      'FOOTNOTE_OIDC_REDIRECT_URL',
      'FOOTNOTE_OAUTH_ISSUER',
      'FOOTNOTE_OAUTH_CONSENT_URL',
      'MCP_AUTH_ISSUER',
      'MCP_AUTH_JWKS_URL',
    ])
      expect(() =>
        loadConfig({
          DATABASE_URL: databaseUrl,
          [key]: `https://u:${SECRET}@idp.example/x?k=${SECRET}`,
        }),
      ).toThrow(/without a query, a fragment or credentials/)
  })

  it('says each value in use, and whether it was set or is the default', () => {
    expect(row('PORT')).toEqual({
      key: 'PORT',
      value: '8080',
      secret: false,
      source: 'environment',
    })
    expect(row('HOST')).toEqual({
      key: 'HOST',
      value: '127.0.0.1',
      secret: false,
      source: 'default',
    })
    // A default worked out from another variable shows as what it came to.
    expect(row('FOOTNOTE_OAUTH_ISSUER')).toMatchObject({
      value: 'http://localhost:3000',
      source: 'default',
    })
    expect(row('FOOTNOTE_MODEL')).toMatchObject({
      value: 'anthropic:claude-sonnet-5-5',
      source: 'environment',
    })
    // Unset, with no default: nothing to show.
    expect(row('FOOTNOTE_OIDC_NAME')).toMatchObject({ value: null, source: 'default' })
    expect(row('CUBE_COMPILE_TIMEOUT_SECONDS')).toMatchObject({ value: '120', source: 'default' })
  })

  it('leaves out what only the web build reads, and keeps the page order', () => {
    expect(row('FOOTNOTE_SUPPORT_EMAIL')).toBeUndefined()
    expect(hosting.map((h) => h.key)).toEqual(
      keys.filter((k) => !builtVariables.includes(k as never)),
    )
  })

  it('counts an empty value as unset, as the rest of the configuration does', () => {
    const empty = loadConfig({
      DATABASE_URL: databaseUrl,
      FOOTNOTE_OIDC_NAME: '',
      PORT: '',
    }).hosting
    expect(empty.find((h) => h.key === 'PORT')).toMatchObject({ value: '3000', source: 'default' })
    expect(empty.find((h) => h.key === 'FOOTNOTE_OIDC_NAME')).toMatchObject({ source: 'default' })
  })
})
