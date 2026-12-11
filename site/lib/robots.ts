import type { Settings } from './settings.ts'

/*
  The site's robots.txt, at its root (landing/pages/robots.txt.ts): every page may be crawled, and
  the root sitemap index (lib/sitemap.ts) names the landing page and the newest release's docs. A
  build without an address has no sitemap.
*/

export function robotsTxt({ site, root }: Pick<Settings, 'site' | 'root'>) {
  return `User-agent: *\nAllow: /\n${site ? `\nSitemap: ${site}${root}/sitemap-index.xml\n` : ''}`
}
