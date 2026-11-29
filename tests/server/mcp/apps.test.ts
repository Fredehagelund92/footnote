import { generateKeyPairSync } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { afterEach, describe, expect, it } from 'vitest'
import Fastify from 'fastify'
import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client'
import {
  draftCardHtml as generated,
  draftCardPath,
  FONT_SLOT,
  tokensFor,
} from '../../../scripts/generate-mcp-apps.ts'
import { DRAFT_CARD_URI, MCP_APP_MIME, UI_EXTENSION } from '../../../src/server/mcp/apps.ts'
import { createDevVerifier, mintDevToken } from '../../../src/server/mcp/auth.ts'
import { registerMcpRoutes } from '../../../src/server/mcp/gateway.ts'
import { toolNames } from '../../../src/server/mcp/tools.ts'
import { UTC_CALENDAR } from '../../../src/domain/dates.ts'
import { bundle, memoryStore } from './fixtures.ts'

/*
  The draft card (Route 2 spike, src/server/mcp/apps.ts): read_draft names a read-only view of the
  person's draft to a host that renders MCP Apps, only when FOOTNOTE_MCP_APPS=on, and the view is
  one file that loads nothing.
*/

const cleanups: (() => Promise<unknown>)[] = []
afterEach(async () => {
  for (const close of cleanups.splice(0).reverse()) await close()
})

async function server({ apps, person = true }: { apps?: boolean; person?: boolean }) {
  const { privateKey } = generateKeyPairSync('ed25519')
  const resource = 'http://localhost:3000/mcp'
  const policy = {
    client: {
      client_label: 'claude-code',
      tools_allowed: null,
      rate_per_minute: 1000,
      max_response_bytes: 100000,
      enabled: true,
    },
    tools: [...toolNames] as string[],
    limits: {},
    rates: { person: 1000, client: 1000 },
    about: '',
    calendar: UTC_CALENDAR,
  }
  const data = bundle()
  const dev = createDevVerifier(privateKey, resource, 'test')
  const app = Fastify({ logger: false })
  const refused = () => Promise.reject(new Error('Not called'))
  registerMcpRoutes(app, {
    source: { bundle: () => Promise.resolve(data), policy: () => Promise.resolve(policy) },
    store: memoryStore().store,
    verifier: person
      ? {
          verify: async (token) => ({
            ...(await dev.verify(token)),
            subject: 'person-1',
            scopes: ['read', 'feedback', 'propose'],
          }),
        }
      : dev,
    sessions: { write: refused, read: refused, send: refused },
    resource,
    ...(apps === undefined ? {} : { apps }),
  })
  const base = await app.listen({ host: '127.0.0.1', port: 0 })
  cleanups.push(() => app.close())
  const token = await mintDevToken(privateKey, resource)
  return async (mode: 'legacy' | 'auto', capabilities = {}) => {
    const client = new Client(
      { name: 'apps', version: '1.0.0' },
      { capabilities, versionNegotiation: { mode } },
    )
    await client.connect(
      new StreamableHTTPClientTransport(new URL(base + '/mcp'), {
        requestInit: { headers: { Authorization: `Bearer ${token}` } },
      }),
    )
    cleanups.push(() => client.close())
    return client
  }
}

const rendersApps = { extensions: { [UI_EXTENSION]: { mimeTypes: [MCP_APP_MIME] } } }
const readDraftMeta = async (client: Client) =>
  (await client.listTools()).tools.find((tool) => tool.name === 'read_draft')?._meta

describe('the draft card', () => {
  it('is off unless the setting is on: read_draft names no view, and none is listed', async () => {
    const connect = await server({})
    const client = await connect('legacy')
    expect(await readDraftMeta(client)).toBeUndefined()
    expect(client.getServerCapabilities()?.resources).toBeUndefined()
  })

  it('is named by read_draft, and by no other tool, when it is on', async () => {
    const client = await (await server({ apps: true }))('legacy')
    const { tools } = await client.listTools()
    expect(tools.find((tool) => tool.name === 'read_draft')?._meta).toEqual({
      ui: { resourceUri: DRAFT_CARD_URI, visibility: ['model', 'app'] },
      'ui/resourceUri': DRAFT_CARD_URI,
    })
    for (const tool of tools.filter((listed) => listed.name !== 'read_draft'))
      expect(JSON.stringify(tool._meta ?? {}), tool.name).not.toContain('ui')
    expect((await client.listResources()).resources).toEqual([
      expect.objectContaining({ uri: DRAFT_CARD_URI, mimeType: MCP_APP_MIME }),
    ])
  })

  it('is named only to a client that renders MCP Apps, when its capabilities say', async () => {
    const connect = await server({ apps: true })
    expect(await readDraftMeta(await connect('auto'))).toBeUndefined()
    expect(await readDraftMeta(await connect('auto', rendersApps))).toMatchObject({
      ui: { resourceUri: DRAFT_CARD_URI },
    })
  })

  it('needs read_draft: a token that names no person gets no card', async () => {
    const client = await (await server({ apps: true, person: false }))('legacy')
    expect((await client.listTools()).tools.map((tool) => tool.name)).not.toContain('read_draft')
    expect(client.getServerCapabilities()?.resources).toBeUndefined()
  })

  it('is one file that loads nothing, in the product font, with an empty policy for the host', async () => {
    const client = await (await server({ apps: true }))('legacy', rendersApps)
    const read = await client.readResource({ uri: DRAFT_CARD_URI })
    const [content] = read.contents as [
      { uri: string; mimeType: string; text: string; _meta: unknown },
    ]
    expect(content.mimeType).toBe(MCP_APP_MIME)
    expect(content._meta).toEqual({
      ui: { csp: { connectDomains: [], resourceDomains: [] }, prefersBorder: true },
    })
    expect(content.text).toContain("default-src 'none'")
    expect(content.text).toContain("connect-src 'none'")
    expect(content.text).toContain('data:font/woff2;base64,')
    expect(content.text).not.toContain(FONT_SLOT)
    // Nothing is fetched from anywhere: no address but the policy's own words.
    expect(content.text).not.toMatch(/\b(src|href)=["']?https?:/)
    expect(content.text).not.toMatch(/url\(["']?https?:/)
  })

  it('is generated from src/web/mcp-apps (run `npm run apps:generate` after changing it)', async () => {
    const written = await readFile(new URL(`../../../${draftCardPath}`, import.meta.url), 'utf8')
    expect(written).toBe(await generated())
  })

  it('takes the tokens it uses from tokens.css, light and dark, and refuses one that is not there', () => {
    const tokens = `:root { --a: red; --b: var(--a); }\n@media not print {\n  .dark {\n    --a: blue;\n  }\n}`
    expect(tokensFor('x { color: var(--b) }', tokens)).toBe(
      ':root{--a:red;--b:var(--a)}\n:root.dark{--a:blue}',
    )
    expect(() => tokensFor('x { color: var(--c) }', tokens)).toThrow('--c is not a token')
  })
})
