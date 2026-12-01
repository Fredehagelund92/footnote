// @vitest-environment jsdom
import * as React from 'react'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeAll, describe, expect, it } from 'vitest'
import { ReportedBy } from '@/components/footnote/inbox-pane'
import type { InboxCard } from '@/model/inbox'

// Who sent a report, from where and when, at a glance above their words: a person by their face
// and name, an agent by the kind of agent, and Someone where the name is gone. The name is said
// once, and the words they sent are quoted under it.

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

type Flag = NonNullable<InboxCard['flag']>
const maria: Flag = {
  reason: 'wrong',
  note: 'It should say that parcels already on their way still arrived in the first days.',
  when: '28 Nov 2026',
  by: 'Maria Lindqvist',
  via: 'Ask',
}

function render(flag: Flag) {
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  act(() => root!.render(React.createElement(ReportedBy, { flag, when: '28 Nov' })))
  const caption = host.querySelector('figcaption')!
  return {
    caption,
    // What a screen reader hears of the line: the face is hidden beside the name.
    heard: [...caption.childNodes]
      .filter((n) => !(n instanceof HTMLElement && n.getAttribute('aria-hidden') === 'true'))
      .map((n) => n.textContent)
      .join(''),
    name: caption.querySelector('.font-medium')!,
    face: caption.querySelector('[aria-hidden="true"]')!,
    quote: host.querySelector('blockquote'),
  }
}

describe('who reported it', () => {
  it('names a person once, in full ink, with where and when, above their words', () => {
    const r = render(maria)
    expect(r.heard).toBe('Maria Lindqvist reported it as wrong, from Ask, 28 Nov')
    expect(r.name.textContent).toBe('Maria Lindqvist')
    expect(r.name.className).toContain('text-foreground')
    // Their face, from their name.
    expect(r.face.querySelector('[title="Maria Lindqvist"]')).not.toBeNull()
    expect(r.quote?.textContent).toBe(maria.note)
    expect(host!.textContent.match(/Maria Lindqvist/g)).toHaveLength(1)
  })

  it('names an agent by the kind people know, never a person', () => {
    const r = render({ ...maria, by: '', via: 'an agent', agent: 'Claude Code', reason: 'unclear' })
    expect(r.heard).toBe('Claude Code reported it as unclear, 28 Nov')
    expect(r.face.querySelector('[title]')).toBeNull()
    expect(render({ ...maria, by: '', via: 'an agent' }).heard).toBe(
      'An agent reported it as wrong, 28 Nov',
    )
  })

  it('says Someone when the name is not known, with no face drawn from it', () => {
    const r = render({ ...maria, by: '' })
    expect(r.heard).toBe('Someone reported it as wrong, from Ask, 28 Nov')
    expect(r.face.querySelector('[title]')).toBeNull()
  })

  it('lets a long name wrap, and keeps the day on one line', () => {
    const long = 'Maria Alexandra Lindqvist-Oyelaran de la Fuente Whitfield'
    const r = render({ ...maria, by: long })
    expect(r.name.textContent).toBe(long)
    expect(r.name.parentElement!.className).toContain('break-words')
    expect(r.caption.querySelector('.whitespace-nowrap')?.textContent).toBe('28 Nov')
  })

  it('quotes nothing when no words were sent', () => {
    expect(render({ ...maria, note: '  ' }).quote).toBeNull()
  })
})
