import type { Settings } from './settings.ts'

/*
  The site's root sitemap (landing/pages/[sitemap].xml.ts), so a search engine finds the landing
  page as well as the docs. /sitemap-index.xml names /sitemap-0.xml, which lists the landing page,
  and scripts/collect.ts adds the sitemaps of the newest release's docs to it. An index names
  sitemaps, never another index, as search engines read no index inside an index: so it names the
  docs' own sitemap-0.xml, not their sitemap-index.xml. A build without an address has no sitemap.
*/

const header = '<?xml version="1.0" encoding="UTF-8"?>\n'
const namespace = 'http://www.sitemaps.org/schemas/sitemap/0.9'

/** The sitemaps the landing build writes at the root, by file name. None without an address. */
export function rootSitemaps({ site, root }: Pick<Settings, 'site' | 'root'>) {
  if (!site) return {}
  return {
    'sitemap-index': sitemapIndex([`${site}${root}/sitemap-0.xml`]),
    'sitemap-0': `${header}<urlset xmlns="${namespace}">\n  <url><loc>${site}${root}/</loc></url>\n</urlset>\n`,
  }
}

/** A sitemap index naming each sitemap, by its whole address. */
export const sitemapIndex = (sitemaps: readonly string[]) =>
  `${header}<sitemapindex xmlns="${namespace}">\n${sitemaps
    .map((loc) => `  <sitemap><loc>${loc}</loc></sitemap>\n`)
    .join('')}</sitemapindex>\n`

/** The addresses a sitemap index names. */
export const sitemapsIn = (index: string) =>
  [...index.matchAll(/<loc>\s*([^<\s]+)\s*<\/loc>/g)].map((match) => match[1]!)
