// @vitest-environment jsdom
import * as React from 'react'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, describe, expect, it } from 'vitest'
import { TriangleAlertIcon } from '@/components/icons'
import { PeekAttention } from '@/components/footnote/peek'

// The quick view's one thing that needs a decision, and its place while the item's own read checks
// whether another item disagrees: an agent's kind of wait, so it has the working mark, in ink.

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
afterEach(() => act(() => root?.unmount()))

function show(element: React.ReactElement) {
  root = createRoot(host)
  act(() => root!.render(element))
  return host.querySelector('[role=status], [role=note]')!
}

describe('PeekAttention', () => {
  it('waits on the check with the working mark in ink, never a spinner', () => {
    const line = show(
      React.createElement(PeekAttention, {
        checking: true,
        children: 'Checking whether another item disagrees…',
      }),
    )
    expect(line.getAttribute('role')).toBe('status')
    expect(line.getAttribute('class')).toContain('text-muted-foreground')
    expect(line.querySelector('svg[data-working]')).not.toBeNull()
    expect(line.querySelector('.animate-spin')).toBeNull()
  })

  it('says what needs a decision with its own icon in amber', () => {
    const line = show(
      React.createElement(PeekAttention, {
        icon: TriangleAlertIcon,
        children: 'Two items disagree.',
      }),
    )
    expect(line.getAttribute('role')).toBe('note')
    expect(line.querySelector('svg[data-working]')).toBeNull()
    expect(line.querySelector('svg')!.getAttribute('class')).toContain('text-caution')
  })
})
