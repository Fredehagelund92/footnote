// @vitest-environment jsdom
import * as React from 'react'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { SettingRow, SettingRows, type SettingWhere } from '@/components/footnote/setting-row'

// The one settings row (components/footnote/setting-row.tsx) says where its value is set, in four
// states: set here, set in a file, started from a file and changed here, and needs the host.

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean
}

beforeAll(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
})

let root: Root | undefined
let host: HTMLElement | undefined
afterEach(() => {
  act(() => root?.unmount())
  host?.remove()
})

function row(where: SettingWhere, variable?: string) {
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  act(() =>
    root!.render(
      React.createElement(SettingRows, {
        label: 'Models',
        children: React.createElement(SettingRow, {
          label: 'Model for Ask',
          variable,
          value: 'anthropic:claude-sonnet-5-5',
          where,
        }),
      }),
    ),
  )
  return host.querySelector<HTMLElement>('[data-slot=setting-row]')!
}

const jon = { who: 'Jon Abara', when: '12 Nov 2026', why: 'A faster model for the pilot' }

describe('a settings row', () => {
  it('set here: who changed it last and why, or the install default', () => {
    const changed = row({ state: 'here', changed: jon })
    expect(changed.dataset.where).toBe('here')
    expect(changed.textContent).toContain('Changed by Jon Abara, 12 Nov 2026.')
    expect(changed.textContent).toContain('A faster model for the pilot')
    act(() => root?.unmount())
    expect(row({ state: 'here', changed: null }).textContent).toContain(
      'Default, from the install.',
    )
  })

  it('set in a file: the variable in mono, where it came from and when a change applies', () => {
    const file = row({ state: 'file', from: 'environment', effect: 'restart' }, 'FOOTNOTE_MODEL')
    expect(file.querySelector('code')?.textContent).toBe('FOOTNOTE_MODEL')
    expect(file.textContent).toContain('Set in a file or variable. Changes after a restart.')
    // A lock says it is read only, unless the whole page is.
    expect(file.querySelector('svg')).not.toBeNull()
    act(() => root?.unmount())
    const built = row({ state: 'file', from: 'default', effect: 'build', lock: false })
    expect(built.textContent).toContain('Default. Changes when the app is built again.')
    expect(built.querySelector('svg')).toBeNull()
    act(() => root?.unmount())
    expect(row({ state: 'file', from: 'none', effect: 'both' }).textContent).toContain(
      'Changes after a restart and a new build.',
    )
  })

  it("started from a file: an Admin's change wins, and the file's value can come back", () => {
    expect(row({ state: 'started', started: null, changed: null }).textContent).toContain(
      "Started from a file or variable. An Admin's change wins over it.",
    )
    act(() => root?.unmount())
    const useFile = vi.fn()
    const changed = row({
      state: 'started',
      started: 'anthropic:claude-haiku-5-5',
      changed: jon,
      onUseFile: useFile,
    })
    expect(changed.textContent).toContain(
      'Started from a file or variable as anthropic:claude-haiku-5-5. Changed by Jon Abara, 12 Nov 2026.',
    )
    const button = changed.querySelector('button')!
    expect(button.textContent).toBe("Use the file's value")
    act(() => button.click())
    expect(useFile).toHaveBeenCalledOnce()
  })

  it('needs the host: what is missing, who to ask, and where to see what is set', () => {
    const needs = row({ state: 'host', need: 'No model key is set.', href: '/settings/hosting' })
    expect(needs.textContent).toContain(
      'No model key is set. Ask the person who hosts this app. See what is set',
    )
    expect(needs.querySelector('a')?.getAttribute('href')).toBe('/settings/hosting')
  })
})
