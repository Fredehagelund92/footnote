// @vitest-environment jsdom
import * as React from 'react'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { storageKey } from '@/lib/brand'
import { useCountNotice, useNudge } from '@/lib/notices'

// Notice strips by kind, kept in this browser for each person: a nudge closes for good, a live
// count closes until something new joins it, and a browser that blocks its storage still closes
// the strip for the page.

globalThis.IS_REACT_ACT_ENVIRONMENT = true

const host = document.createElement('div')
document.body.append(host)
let root: ReturnType<typeof createRoot> | undefined
afterEach(() => {
  act(() => root?.unmount())
  root = undefined
  localStorage.clear()
  vi.restoreAllMocks()
})

type Strip = { shown: boolean; close: () => void }
let strip: Strip

function Nudge({ person }: { person: string }) {
  strip = useNudge(person, 'connect-your-ai')
  return null
}
function Count({ person, counted }: { person: string; counted: string[] }) {
  strip = useCountNotice(person, 'definitions-no-context', counted)
  return null
}
const show = (el: React.ReactElement) => {
  act(() => root?.unmount())
  root = createRoot(host)
  act(() => root!.render(el))
}

describe('a nudge', () => {
  it('closes for good, for the person who closed it', () => {
    show(React.createElement(Nudge, { person: 'Jon Abara' }))
    expect(strip.shown).toBe(true)
    act(() => strip.close())
    expect(strip.shown).toBe(false)
    show(React.createElement(Nudge, { person: 'Jon Abara' }))
    expect(strip.shown).toBe(false)
    show(React.createElement(Nudge, { person: 'Ravi Kapoor' }))
    expect(strip.shown).toBe(true)
  })

  it('still closes for the page when the browser blocks its storage', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('blocked')
    })
    show(React.createElement(Nudge, { person: 'Jon Abara' }))
    act(() => strip.close())
    expect(strip.shown).toBe(false)
  })
})

describe('a live count', () => {
  it('stays closed while what it counts shrinks, and comes back when one joins', () => {
    show(React.createElement(Count, { person: 'Jon Abara', counted: ['Orders', 'Returns'] }))
    expect(strip.shown).toBe(true)
    act(() => strip.close())
    expect(strip.shown).toBe(false)
    show(React.createElement(Count, { person: 'Jon Abara', counted: ['Orders'] }))
    expect(strip.shown).toBe(false)
    show(React.createElement(Count, { person: 'Jon Abara', counted: ['Orders', 'Units sold'] }))
    expect(strip.shown).toBe(true)
  })

  it('shows again when what was kept cannot be read', () => {
    localStorage.setItem(storageKey('notice:definitions-no-context:Jon Abara'), '{not a list')
    show(React.createElement(Count, { person: 'Jon Abara', counted: ['Orders'] }))
    expect(strip.shown).toBe(true)
  })
})
