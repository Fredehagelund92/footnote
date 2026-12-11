import { describe, expect, it } from 'vitest'
import { robotsTxt } from '../lib/robots.ts'

describe("the site's robots.txt", () => {
  it('lets every page be crawled and names the root sitemap index', () => {
    expect(robotsTxt({ site: 'https://footnote.example', root: '' })).toBe(
      'User-agent: *\nAllow: /\n\nSitemap: https://footnote.example/sitemap-index.xml\n',
    )
  })

  it('follows the path the site sits under', () => {
    expect(robotsTxt({ site: 'https://example.com', root: '/footnote' })).toContain(
      'Sitemap: https://example.com/footnote/sitemap-index.xml\n',
    )
  })

  it('names no sitemap without an address', () => {
    expect(robotsTxt({ site: '', root: '' })).toBe('User-agent: *\nAllow: /\n')
  })
})
