import { describe, expect, it } from 'vitest'
import { rootSitemaps, sitemapIndex, sitemapsIn } from '../lib/sitemap.ts'

describe("the site's root sitemap", () => {
  it('lists the landing page, and an index that names that sitemap', () => {
    const sitemaps = rootSitemaps({ site: 'https://example.com', root: '/footnote' })
    expect(sitemaps['sitemap-0']).toContain('<url><loc>https://example.com/footnote/</loc></url>')
    expect(sitemapsIn(sitemaps['sitemap-index']!)).toEqual([
      'https://example.com/footnote/sitemap-0.xml',
    ])
  })

  it('is not written without an address', () => {
    expect(rootSitemaps({ site: '', root: '' })).toEqual({})
  })

  it('reads back the sitemaps an index names', () => {
    const named = [
      'https://example.com/sitemap-0.xml',
      'https://example.com/docs/0.1/sitemap-0.xml',
    ]
    expect(sitemapsIn(sitemapIndex(named))).toEqual(named)
    expect(
      sitemapsIn(
        '<?xml version="1.0" encoding="UTF-8"?><sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"><sitemap><loc>https://example.com/docs/0.1/sitemap-0.xml</loc></sitemap></sitemapindex>',
      ),
    ).toEqual(['https://example.com/docs/0.1/sitemap-0.xml'])
  })
})
