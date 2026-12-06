import * as React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { FromToolChip } from '@/components/footnote/from-tool-chip'

const html = (children?: string) =>
  renderToStaticMarkup(
    React.createElement(FromToolChip, { tool: 'dbt', connector: 'dbt', children }),
  )

describe('FromToolChip', () => {
  it('names the tool, says read-only to a screen reader and ends with the plain note', () => {
    const out = html()
    expect(out).toContain('From dbt')
    expect(out).toMatch(/<span class="sr-only">, read-only\.<\/span>/)
    expect(out.endsWith('Change it there.')).toBe(true)
  })

  it('carries a family note after the chip, without the tool repeated in it', () => {
    const out = html('Written for the family. Change it there.')
    expect(out).toContain('From dbt')
    expect(out.endsWith('Written for the family. Change it there.')).toBe(true)
    expect(out).not.toContain('Written for the family in dbt')
  })

  it('is no button and has no remove control, so it is not read as an editable name', () => {
    expect(html()).not.toContain('<button')
  })
})
