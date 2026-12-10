import { describe, expect, it } from 'vitest'
import { robotsTxt } from '../lib/robots.ts'

describe("the site's robots.txt", () => {
  it("lets every page be crawled and names each release's docs sitemap", () => {
    expect(
      robotsTxt({ site: 'https://footnote.example', root: '', releases: ['0.2', '0.1'] }),
    ).toBe(
      'User-agent: *\nAllow: /\n\n' +
        'Sitemap: https://footnote.example/docs/0.2/sitemap-index.xml\n' +
        'Sitemap: https://footnote.example/docs/0.1/sitemap-index.xml\n',
    )
  })

  it('follows the path the site sits under', () => {
    expect(
      robotsTxt({ site: 'https://example.com', root: '/footnote', releases: ['0.1'] }),
    ).toContain('Sitemap: https://example.com/footnote/docs/0.1/sitemap-index.xml\n')
  })

  it('names no sitemap before a release, or without an address', () => {
    expect(robotsTxt({ site: 'https://footnote.example', root: '', releases: [] })).toBe(
      'User-agent: *\nAllow: /\n',
    )
    expect(robotsTxt({ site: '', root: '', releases: ['0.1'] })).toBe('User-agent: *\nAllow: /\n')
  })
})
