// @vitest-environment jsdom
import * as React from 'react'
import { act } from 'react'
import { QueryClientProvider } from '@tanstack/react-query'
import { createRoot } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createQueryClient } from '@/api/query-client'
import { ConnectAgent } from '@/components/connect-agent'
import { DEMO_AGENT_NOTE } from '@/lib/connect'

// The Connect an agent dialog's live line, once an agent has signed in: the demo build says the
// agent is a pretend one, and a real build (no mock controls) never does.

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
  browserDemo: false,
}))
vi.mock('@/lib/workspace', () => ({ useMe: () => ({ name: 'Tomas Eriksen' }) }))

globalThis.IS_REACT_ACT_ENVIRONMENT = true
window.matchMedia = (query: string) =>
  ({
    matches: false,
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
  }) as unknown as MediaQueryList

const host = document.createElement('div')
document.body.append(host)
let root: ReturnType<typeof createRoot> | undefined
afterEach(() => {
  act(() => root?.unmount())
  for (const binding of Object.values(bindings)) binding.mockReset()
  build.mock = null
})

async function show() {
  bindings.getSettings.mockResolvedValue({
    mcpAddress: 'https://footnote.example.com/mcp',
    tools: {},
    connected: [],
  })
  bindings.listAgentConnections.mockResolvedValue([])
  bindings.getConnectReview.mockResolvedValue('connected')
  root = createRoot(host)
  act(() => {
    root!.render(
      React.createElement(
        QueryClientProvider,
        { client: createQueryClient() },
        React.createElement(
          React.Suspense,
          null,
          React.createElement(ConnectAgent, { inDialog: true }),
        ),
      ),
    )
  })
  await vi.waitFor(() => expect(host.textContent).toContain('It can call'), { timeout: 10_000 })
  return host.textContent ?? ''
}

describe('Connect an agent, once an agent has signed in', () => {
  it('says the agent is a pretend one in the demo build', async () => {
    build.mock = {}
    expect(await show()).toContain(DEMO_AGENT_NOTE)
  })

  it('never says so in a real build, which has no mock controls', async () => {
    expect(await show()).not.toContain(DEMO_AGENT_NOTE)
  })
})
