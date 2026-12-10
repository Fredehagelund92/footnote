import type { Settings } from './settings.ts'

/*
  The site's robots.txt, at its root (landing/pages/robots.txt.ts): every page may be crawled, and
  each release's docs name their sitemap. The docs of next say noindex on every page and have no
  sitemap of their own, and a build without an address has no sitemap at all.
*/

export function robotsTxt({ site, root, releases }: Pick<Settings, 'site' | 'root' | 'releases'>) {
  const sitemaps = site
    ? releases.map((folder) => `Sitemap: ${site}${root}/docs/${folder}/sitemap-index.xml\n`)
    : []
  return ['User-agent: *\nAllow: /\n', ...(sitemaps.length ? ['\n', ...sitemaps] : [])].join('')
}
