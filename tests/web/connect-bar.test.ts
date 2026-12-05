// @vitest-environment jsdom
import * as React from 'react'
import { act } from 'react'
import { QueryClientProvider } from '@tanstack/react-query'
import { createRoot } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createQueryClient } from '@/api/query-client'
import { DEMO_AGENT_NOTE } from '@/lib/connect'
import { ConnectBar } from '@/components/footnote/connect-bar'

// Connect your AI, the bar on Ask and Definitions: shown to someone with no agent of their own on a
// workspace with an address for agents, and nowhere else. The hosted online trial has no address,
// the same signal Connect an agent uses to say agents can't connect to it.

const bindings = vi.hoisted(() => ({
  getSettings: vi.fn(),
  listAgentConnections: vi.fn(),
  getConnectReview: vi.fn(),
}))
const build = vi.hoisted(() => ({ mock: null as object | null }))
vi.mock('@/api', () => ({
  api: bindings,
  get mockControls() {
    return build.mock
  },
}))
vi.mock('@/lib/workspace', () => ({ useMe: () => ({ name: 'Tomas Eriksen' }) }))

globalThis.IS_REACT_ACT_ENVIRONMENT = true
// The working mark asks whether the person wants less motion.
window.matchMedia = ((query: string) => ({
  matches: false,
  media: query,
  addEventListener() {},
  removeEventListener() {},
})) as unknown as typeof window.matchMedia

const host = document.createElement('div')
document.body.append(host)
let root: ReturnType<typeof createRoot> | undefined
afterEach(() => {
  act(() => root?.unmount())
  for (const binding of Object.values(bindings)) binding.mockReset()
  build.mock = null
})

const ADDRESS = 'https://footnote.example.com/mcp'
const agent = (kind: 'app' | 'key', who: string) => ({
  id: `${kind}-${who}`,
  kind,
  agent: 'Cursor',
  who,
})

/** The bar, once the reads are in: its text, or null where it shows nothing. */
async function show(
  mcpAddress: string | null,
  rows: ReturnType<typeof agent>[],
  review: string | null = null,
) {
  bindings.getSettings.mockResolvedValue({ mcpAddress, tools: {}, connected: [] })
  bindings.listAgentConnections.mockResolvedValue(rows)
  bindings.getConnectReview.mockResolvedValue(review)
  root = createRoot(host)
  act(() => {
    root!.render(
      React.createElement(
        QueryClientProvider,
        { client: createQueryClient() },
        React.createElement(
          React.Suspense,
          { fallback: React.createElement('i', { id: 'waiting' }) },
          React.createElement(ConnectBar),
        ),
      ),
    )
  })
  await vi.waitFor(() => expect(host.querySelector('#waiting')).toBeNull(), { timeout: 10_000 })
  if (review)
    await vi.waitFor(() => expect(host.querySelector('[role=status] svg')).not.toBeNull(), {
      timeout: 10_000,
    })
  return host.querySelector('section')?.textContent ?? null
}

describe('Connect your AI', () => {
  it('shows to someone with no agent of their own, with one copy for their AI', async () => {
    const text = await show(ADDRESS, [])
    expect(text).toContain("Connect your AI to your team's checked context.")
    expect(text).toContain('Copy address')
  })

  it('stays when only someone else has an agent, or an admin made an access key', async () => {
    const text = await show(ADDRESS, [agent('app', 'Jon Abara'), agent('key', 'Tomas Eriksen')])
    expect(text).toContain('Connect your AI')
  })

  it('is gone once the person has an agent of their own', async () => {
    expect(await show(ADDRESS, [agent('app', 'Tomas Eriksen')])).toBeNull()
  })

  it('is gone where agents cannot connect, as on the online trial', async () => {
    expect(await show(null, [])).toBeNull()
  })

  it("waits for the agent's first call with the working mark, in ink, not a spinner", async () => {
    await show(ADDRESS, [], 'waiting')
    const icon = host.querySelector('[role=status] svg')!
    expect(icon.hasAttribute('data-working')).toBe(true)
    expect(icon.getAttribute('class')).toContain('text-muted-foreground')
    expect(host.querySelector('.animate-spin')).toBeNull()
  })

  describe('once an agent has signed in', () => {
    it('has its tick simply there when the bar shows it signed in already', async () => {
      const icon = (await show(ADDRESS, [], 'connected'), host.querySelector('[role=status] svg')!)
      expect(icon.getAttribute('class')).toContain('tick-draw')
      expect(icon.hasAttribute('data-arrive')).toBe(false)
    })

    it('says the agent is a pretend one in the demo build', async () => {
      build.mock = {}
      expect(await show(ADDRESS, [], 'connected')).toContain(DEMO_AGENT_NOTE)
    })

    it('never says so in a real build, which has no mock controls', async () => {
      const text = await show(ADDRESS, [], 'connected')
      expect(text).toContain('Connected')
      expect(text).not.toContain(DEMO_AGENT_NOTE)
    })
  })
})
