import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { robotsTxt } from '../lib/robots.ts'
import { rootSitemaps } from '../lib/sitemap.ts'

/*
  The browser demo is kept out of search results by a noindex header, not by robots.txt: a crawler
  kept out by a Disallow never sees the header, so it could still list the bare address.
*/

const vercel = JSON.parse(readFileSync(new URL('../vercel.json', import.meta.url), 'utf8')) as {
  headers: { source: string; headers: { key: string; value: string }[] }[]
}

describe("the browser demo's pages", () => {
  it('are sent with a noindex header', () => {
    const demo = vercel.headers.find((rule) => rule.source === '/demo/(.*)')
    expect(demo?.headers).toContainEqual({ key: 'X-Robots-Tag', value: 'noindex' })
  })

  it('are not in the root sitemap, and robots.txt does not keep crawlers out of them', () => {
    const settings = { site: 'https://footnote.example', root: '' }
    for (const sitemap of Object.values(rootSitemaps(settings)))
      expect(sitemap).not.toContain('/demo')
    expect(robotsTxt(settings)).not.toMatch(/Disallow/)
  })
})
