import { describe, expect, it } from 'vitest'
import { CONTEXT_VIEW } from '@/lib/context-filters'
import { displayTo, INBOX_VIEW, usualDisplay, viewAddress, viewFrom } from '@/lib/list-view'

// One model of a list's view for Context and the Inbox: the chips and how the list is shown, in
// the address, the usual choices left out, and the view on its own for a saved view to keep.

const q = (s: string) => new URLSearchParams(s)

describe('a view in the address', () => {
  it('reads each choice, and the usual one for a value it does not know', () => {
    const { display } = viewFrom(INBOX_VIEW, q('group=domain&sort=sideways&rows=one'))
    expect(display).toEqual({ group: 'domain', sort: 'need', rows: 'one', time: 'came' })
    expect(usualDisplay(INBOX_VIEW, display)).toBe(false)
    expect(usualDisplay(INBOX_VIEW, viewFrom(INBOX_VIEW, q('')).display)).toBe(true)
  })

  it('leaves a usual choice out of the address', () => {
    expect(displayTo(INBOX_VIEW, { group: 'kind', sort: 'oldest' })).toEqual({
      group: undefined,
      sort: 'oldest',
    })
  })

  it('reads Context’s grouping and the Inbox’s chips with the same grammar', () => {
    expect(viewFrom(CONTEXT_VIEW, q('group=metric&domain=sales')).display.group).toBe('metric')
    expect(viewFrom(INBOX_VIEW, q('domain=!sales&kind=gap')).chips).toEqual([
      { key: 'domain', not: true, values: ['sales'] },
      { key: 'card', values: ['gap'] },
    ])
  })

  it('is kept on its own: its params alone, in one order, never an open card or a search', () => {
    expect(viewAddress(INBOX_VIEW, q('card=s1&q=refunds&sort=oldest&kind=gap&group=kind'))).toBe(
      'kind=gap&sort=oldest',
    )
    expect(viewAddress(CONTEXT_VIEW, q('d.market=norway&group=domain&view=time'))).toBe(
      'd.market=norway&group=domain',
    )
  })
})
