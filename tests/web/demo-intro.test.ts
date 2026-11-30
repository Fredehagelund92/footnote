// @vitest-environment jsdom
import * as React from 'react'
import { act } from 'react'
import { QueryClientProvider } from '@tanstack/react-query'
import { createRoot } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createQueryClient } from '@/api/query-client'
import { DemoNote, DemoTry } from '@/components/footnote/demo-intro'

// What the hosted demo's first screen shows: a note that closes and stays closed, and two
// questions to try. An install with its own data shows neither, and a browser that blocks its
// storage still closes the note for the page.

const bindings = vi.hoisted(() => ({ getSignInMethod: vi.fn() }))
vi.mock('@/api', () => ({ api: bindings, mockControls: null }))

globalThis.IS_REACT_ACT_ENVIRONMENT = true

const host = document.createElement('div')
document.body.append(host)
let root: ReturnType<typeof createRoot> | undefined
afterEach(() => {
  act(() => root?.unmount())
  bindings.getSignInMethod.mockReset()
  localStorage.clear()
  vi.restoreAllMocks()
})

async function show(demo: boolean) {
  bindings.getSignInMethod.mockResolvedValue({
    kind: 'picker',
    first: false,
    demo,
    profileLabel: null,
  })
  root = createRoot(host)
  act(() => {
    root!.render(
      React.createElement(
        QueryClientProvider,
        { client: createQueryClient() },
        React.createElement(DemoNote),
        React.createElement(DemoTry, { onPick: () => {} }),
      ),
    )
  })
  await vi.waitFor(() => expect(bindings.getSignInMethod).toHaveBeenCalled())
}

const note = () => host.querySelector('[data-demo-note]')
const close = () => host.querySelector<HTMLButtonElement>('button[aria-label="Close this note"]')!

describe('the demo first screen', () => {
  it('shows the note and two questions on the demo', async () => {
    await show(true)
    await vi.waitFor(() => expect(note()).not.toBeNull())
    expect(note()!.textContent).toContain('Larchwood Outdoor is an invented company')
    expect(host.querySelectorAll('[aria-label="Questions to try"] button')).toHaveLength(2)
  })

  it('shows neither on an install with its own data', async () => {
    await show(false)
    await act(async () => {})
    expect(note()).toBeNull()
    expect(host.querySelector('[aria-label="Questions to try"]')).toBeNull()
  })

  it('closes for good once pressed', async () => {
    await show(true)
    await vi.waitFor(() => expect(note()).not.toBeNull())
    act(() => close().click())
    expect(note()).toBeNull()
    act(() => root?.unmount())
    await show(true)
    await act(async () => {})
    expect(note()).toBeNull()
  })

  it('still closes for the page when the browser blocks its storage', async () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked')
    })
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('blocked')
    })
    await show(true)
    await vi.waitFor(() => expect(note()).not.toBeNull())
    act(() => close().click())
    expect(note()).toBeNull()
  })
})
