import { generateKeyPairSync } from 'node:crypto'
import { mkdtemp, readdir, readFile, rm, stat } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import type pg from 'pg'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { footnoteVersion } from '../../src/server/version.ts'
import {
  CONNECT_TIMEOUT_MS,
  createVercelHandler,
  POOL_MAX,
  type VercelRuntime,
} from '../../src/server/vercel.ts'

/**
 * The Vercel function's handler (src/server/vercel.ts) on a local HTTP server, as Vercel's runtime
 * hands it each request. Needs no database: one that cannot be reached is enough to see what the
 * handler does around the app.
 */

const unreachable = 'postgres://127.0.0.1:1/context_layer_none'

const signingKey = () =>
  generateKeyPairSync('ed25519').privateKey.export({ format: 'pem', type: 'pkcs8' })

let servers: Server[] = []
afterEach(async () => {
  await Promise.all(servers.map((server) => new Promise((resolve) => server.close(resolve))))
  servers = []
  vi.restoreAllMocks()
  vi.unstubAllEnvs()
})

async function serve(environment: Record<string, string | undefined>) {
  const waited: Promise<unknown>[] = []
  const pools: pg.Pool[] = []
  const runtime: VercelRuntime = {
    waitUntil: (promise) => void waited.push(promise),
    attachDatabasePool: (pool) => void pools.push(pool),
  }
  // The handler reads the environment at each start, so a test can change it between requests.
  environment.LOG_LEVEL ??= 'silent'
  const handler = createVercelHandler(environment, runtime)
  const server = createServer((request, response) => void handler(request, response))
  servers.push(server)
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
  // The login server answers on its issuer's host only, which the MCP address names, and its
  // consent page is on the web app's address: one address, as on Vercel.
  environment.MCP_RESOURCE_URL ??= `${base}/mcp`
  environment.FOOTNOTE_WEB_ORIGINS ??= base
  return { base, waited, pools }
}

// Each handler composes the whole service at its first request, which takes seconds on a busy machine.
describe('the Vercel function', { timeout: 30_000 }, () => {
  it('answers health, with a small pool handed to Vercel once', async () => {
    const { base, pools } = await serve({ DATABASE_URL: unreachable })
    const response = await fetch(`${base}/health`)
    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({
      status: 'ok',
      service: 'footnote',
      version: footnoteVersion,
    })
    await fetch(`${base}/health`)
    expect(pools).toHaveLength(1)
    expect(pools[0]!.options.max).toBe(POOL_MAX)
  })

  it('serves no MCP server and no login server for agents without the signing key', async () => {
    const { base, pools } = await serve({ DATABASE_URL: unreachable })
    expect((await fetch(`${base}/mcp`, { method: 'POST' })).status).toBe(404)
    expect((await fetch(`${base}/.well-known/oauth-authorization-server`)).status).toBe(404)
    expect(pools).toHaveLength(1)
  })

  it('opens the agent doorway with the signing key, both pools small and patient', async () => {
    const key = signingKey()
    const scratch = await mkdtemp(join(tmpdir(), 'footnote-test-'))
    vi.stubEnv('TMPDIR', scratch)
    const { base, pools } = await serve({
      DATABASE_URL: unreachable,
      FOOTNOTE_OAUTH_SIGNING_KEY: key,
    })
    const metadata = await fetch(`${base}/.well-known/oauth-authorization-server`)
    expect(metadata.status).toBe(200)
    expect(await metadata.json()).toMatchObject({
      issuer: base,
      authorization_endpoint: `${base}/oauth/authorize`,
      token_endpoint: `${base}/oauth/token`,
    })
    const resource = await fetch(`${base}/.well-known/oauth-protected-resource/mcp`)
    expect(await resource.json()).toMatchObject({
      resource: `${base}/mcp`,
      authorization_servers: [base],
    })
    // An agent without a token is told where to sign in.
    const refused = await fetch(`${base}/mcp`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        accept: 'application/json, text/event-stream',
      },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize', params: {} }),
    })
    expect(refused.status).toBe(401)
    expect(refused.headers.get('www-authenticate')).toContain(
      `${base}/.well-known/oauth-protected-resource/mcp`,
    )
    // The application's pool and the MCP server's serving pool.
    expect(pools).toHaveLength(2)
    for (const pool of pools) {
      expect(pool.options.max).toBe(POOL_MAX)
      expect(pool.options.connectionTimeoutMillis).toBe(CONNECT_TIMEOUT_MS)
    }
    // The key is written where only this instance's owner can read it.
    const [directory] = await readdir(scratch)
    const file = join(scratch, directory!, 'key.pem')
    expect((await stat(file)).mode & 0o777).toBe(0o600)
    expect(await readFile(file, 'utf8')).toBe(key)
    await rm(scratch, { recursive: true, force: true })
  })

  it('signs with the one key on every instance', async () => {
    const key = signingKey()
    // One after the other: both write the same file under this process's temp directory, which
    // separate instances never share.
    const keys: { keys: { kid: string }[] }[] = []
    for (const _ of [1, 2]) {
      const { base } = await serve({ DATABASE_URL: unreachable, FOOTNOTE_OAUTH_SIGNING_KEY: key })
      keys.push((await (await fetch(`${base}/oauth/jwks`)).json()) as { keys: { kid: string }[] })
    }
    expect(keys[0]!.keys).toHaveLength(1)
    expect(keys[1]!.keys[0]!.kid).toBe(keys[0]!.keys[0]!.kid)
  })

  it('relays the outbox after a change through the API, and not after a read', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
    const { base, waited } = await serve({ DATABASE_URL: unreachable })
    await fetch(`${base}/health`)
    await fetch(`${base}/api/v1/auth/people`)
    expect(waited).toHaveLength(0)
    await fetch(`${base}/api/v1/auth/sign-in`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: '{}',
    })
    expect(waited).toHaveLength(1)
    // A relay that cannot reach the database is logged; the instance is not left waiting on it.
    await expect(waited[0]).resolves.toBeUndefined()
  })

  it('answers 503 while it cannot start, and starts once the settings are right', async () => {
    const errors = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    const environment: Record<string, string | undefined> = {
      DATABASE_URL: unreachable,
      FOOTNOTE_TRUSTED_PROXIES: 'vercel,10.0.0.0/8',
    }
    const { base } = await serve(environment)
    const refused = await fetch(`${base}/health`)
    expect(refused.status).toBe(503)
    expect(await refused.json()).toEqual({
      code: 'UNAVAILABLE',
      message: 'The service could not start. Its log says why.',
    })
    // The log names the setting, never a value of another.
    expect(String(errors.mock.calls[0]![0])).toContain(
      'FOOTNOTE_TRUSTED_PROXIES: Expected vercel alone',
    )
    environment.FOOTNOTE_TRUSTED_PROXIES = 'vercel'
    expect((await fetch(`${base}/health`)).status).toBe(200)
  })
})
