import { describe, expect, it } from 'vitest'
import { siteLinks } from '../lib/site.ts'

const links = siteLinks({ root: '/footnote', ref: 'v0.1.2', version: 'next', releases: ['0.1'] })

describe("the landing page's links", () => {
  it("name a page of the newest release's docs, not the address that only forwards there", () => {
    expect(links.home).toBe('/footnote/')
    expect(links.docs()).toBe('/footnote/docs/0.1/')
    expect(links.docs('try-the-demo')).toBe('/footnote/docs/0.1/try-the-demo/')
    expect(links.docs('reference/connect-by-hand#the-address')).toBe(
      '/footnote/docs/0.1/reference/connect-by-hand/#the-address',
    )
  })

  it("name this build's docs while there is no release, and /docs/ when the docs are alone", () => {
    const next = siteLinks({ root: '', ref: 'main', version: 'next', releases: [] })
    expect(next.docs('try-the-demo')).toBe('/docs/next/try-the-demo/')
    const alone = siteLinks({ root: '', ref: 'main', version: '', releases: [] })
    expect(alone.docs()).toBe('/docs/')
    expect(alone.docs('try-the-demo')).toBe('/docs/try-the-demo/')
  })

  it('name the browser demo only in a build that holds it', () => {
    expect(links.demo).toBeNull()
    expect(
      siteLinks({ root: '/footnote', ref: 'main', version: '', releases: [], demo: true }).demo,
    ).toBe('/footnote/demo/')
  })

  it('stop the build on a page the docs do not have', () => {
    expect(() => links.docs('contributing/internals')).toThrow('no page "contributing/internals"')
  })

  it("open a file of the repository at the build's reference, and stop on one it does not have", () => {
    expect(links.repo('tests/integration/mcp.test.ts')).toBe(
      'https://github.com/Fredehagelund92/footnote/blob/v0.1.2/tests/integration/mcp.test.ts',
    )
    expect(links.repo('docs/templates')).toBe(
      'https://github.com/Fredehagelund92/footnote/tree/v0.1.2/docs/templates',
    )
    expect(() => links.repo('tests/gone.test.ts')).toThrow('tests/gone.test.ts')
  })
})
