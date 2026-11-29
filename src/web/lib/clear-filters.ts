import * as React from 'react'
import { isTyping } from '@/lib/keys'

// Shift and Esc clear what narrows a page's list: its filters and its search words, as the page's
// own Clear button does. A bare Esc keeps its meaning (close the smallest thing) and never clears
// them. The key works from the page and from the page's own search or filter field, and does
// nothing while someone types elsewhere, a menu, a dialog or the side panel is open, or nothing
// narrows the list.

/** The key, as `aria-keyshortcuts` says it. */
export const CLEAR_KEYS = 'Shift+Escape'

/** Marks the page's own search or filter field, where the key clears too. */
export const FILTER_FIELD = { 'data-filter-field': '' } as const

// Open over the page or beside it: a menu, a popover, a list to pick from, a dialog or sheet, the
// side panel.
const OPEN = [
  '[data-slot=dropdown-menu-content][data-open]',
  '[data-slot=popover-content][data-open]',
  '[data-slot=select-content][data-open]',
  '[data-slot=dialog-overlay][data-open]',
  '[data-slot=sheet-overlay][data-open]',
  '[data-slot=dock]',
].join(', ')

/** Whether this key press asks the page to clear its filters. */
export function clearsFilters(e: KeyboardEvent) {
  if (e.key !== 'Escape' || !e.shiftKey || e.metaKey || e.ctrlKey || e.altKey) return false
  if (e.defaultPrevented || e.repeat) return false
  const t = e.target
  if (isTyping(t) && !(t instanceof Element && t.closest('[data-filter-field]'))) return false
  // The side panel's still picture as it leaves (components/dock-leaving.tsx) is inert: it is not open.
  return ![...document.querySelectorAll(OPEN)].some((el) => !el.closest('[inert]'))
}

/** Gives the page Shift and Esc to clear its filters while `on`, that is while something narrows it. */
export function useClearFilters(on: boolean, clear: () => void) {
  const onKey = React.useEffectEvent((e: KeyboardEvent) => {
    if (!on || !clearsFilters(e)) return
    e.preventDefault()
    clear()
  })
  React.useEffect(() => {
    const key = (e: KeyboardEvent) => onKey(e)
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [])
}
