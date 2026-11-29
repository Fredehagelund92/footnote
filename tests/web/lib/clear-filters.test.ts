// @vitest-environment jsdom
import * as React from 'react'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { FILTER_FIELD, useClearFilters } from '@/lib/clear-filters'

// Shift and Esc clear a page's filters (lib/clear-filters.ts): from the page and from its own search
// field, never on a bare Esc, while someone types elsewhere, with a menu, a dialog or the side panel
// open, or when nothing narrows the list.

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean
}

beforeAll(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
})

let root: Root | undefined
afterEach(() => {
  act(() => root?.unmount())
  root = undefined
  document.body.innerHTML = ''
})

const h = React.createElement

function Page({ on, clear }: { on: boolean; clear: () => void }) {
  useClearFilters(on, clear)
  return h(
    'div',
    null,
    h('input', { 'aria-label': 'Search', ...FILTER_FIELD }),
    h('input', { 'aria-label': 'Name' }),
    h('button', { type: 'button' }, 'Row'),
  )
}

function draw(on = true) {
  const clear = vi.fn()
  const host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  act(() => root!.render(h(Page, { on, clear })))
  return clear
}

/** Presses a key on `at` (the page when none), as a person does; returns whether a handler took it. */
function press(init: KeyboardEventInit, at: Element = document.body) {
  const e = new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init })
  act(() => void at.dispatchEvent(e))
  return e.defaultPrevented
}
const shiftEsc = { key: 'Escape', shiftKey: true }
const field = (name: string) => document.querySelector(`[aria-label="${name}"]`)!

/** Something open beside or over the page. */
function open(attrs: Record<string, string>) {
  const el = document.createElement('div')
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v)
  document.body.append(el)
  return el
}

describe('Shift and Esc clear the filters', () => {
  it('clears from the page, and takes the key', () => {
    const clear = draw()
    expect(press(shiftEsc)).toBe(true)
    expect(clear).toHaveBeenCalledOnce()
  })

  it('clears from the page’s own search field, and from a button on the page', () => {
    const clear = draw()
    press(shiftEsc, field('Search'))
    press(shiftEsc, document.querySelector('button')!)
    expect(clear).toHaveBeenCalledTimes(2)
  })

  it('does nothing when nothing narrows the list', () => {
    const clear = draw(false)
    expect(press(shiftEsc)).toBe(false)
    expect(clear).not.toHaveBeenCalled()
  })

  it('never clears on a bare Esc, or with another modifier held', () => {
    const clear = draw()
    press({ key: 'Escape' })
    press({ key: 'Escape', shiftKey: true, metaKey: true })
    press({ key: 'Escape', shiftKey: true, ctrlKey: true })
    press({ key: 'Escape', shiftKey: true, altKey: true })
    press({ key: 'Escape', shiftKey: true, repeat: true })
    expect(clear).not.toHaveBeenCalled()
  })

  it('does nothing while someone types in a field that is not the filter', () => {
    const clear = draw()
    expect(press(shiftEsc, field('Name'))).toBe(false)
    const note = open({ contenteditable: 'true' })
    press(shiftEsc, note)
    expect(clear).not.toHaveBeenCalled()
  })

  it.each([
    ['a menu', { 'data-slot': 'dropdown-menu-content', 'data-open': '' }],
    ['a popover', { 'data-slot': 'popover-content', 'data-open': '' }],
    ['a list to pick from', { 'data-slot': 'select-content', 'data-open': '' }],
    ['a dialog', { 'data-slot': 'dialog-overlay', 'data-open': '' }],
    ['a sheet', { 'data-slot': 'sheet-overlay', 'data-open': '' }],
    ['the side panel', { 'data-slot': 'dock' }],
  ])('does nothing while %s is open, even from the search field', (_, attrs) => {
    const clear = draw()
    open(attrs)
    expect(press(shiftEsc)).toBe(false)
    press(shiftEsc, field('Search'))
    expect(clear).not.toHaveBeenCalled()
  })

  it('clears while the side panel’s still picture leaves, as it is no longer open', () => {
    const clear = draw()
    const picture = open({ inert: '', 'aria-hidden': 'true' })
    picture.append(open({ 'data-slot': 'dock' }))
    press(shiftEsc)
    expect(clear).toHaveBeenCalledOnce()
  })

  it('does nothing inside a menu or dialog that has the focus', () => {
    const clear = draw()
    const menu = open({ role: 'menu' })
    menu.append(document.createElement('button'))
    press(shiftEsc, menu.firstElementChild!)
    expect(clear).not.toHaveBeenCalled()
  })

  it('leaves a key another handler took first', () => {
    const clear = draw()
    const taken = (e: KeyboardEvent) => e.preventDefault()
    document.addEventListener('keydown', taken)
    press(shiftEsc)
    document.removeEventListener('keydown', taken)
    expect(clear).not.toHaveBeenCalled()
  })

  it('stops when the page goes', () => {
    const clear = draw()
    act(() => root!.unmount())
    root = undefined
    press(shiftEsc)
    expect(clear).not.toHaveBeenCalled()
  })
})
