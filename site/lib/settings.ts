/*
  Where one build of the site is served and what it links to, read from the environment
  (site/README.md). With nothing set it is served at the root of its own host, as `npm run dev`
  and a team without internet access serve it.
*/

import { DEFAULT_PRODUCT_NAME } from '../../src/domain/brand.ts'

export type Settings = {
  /** The host, `https://getfootnote.io`. Empty: no canonical addresses and no sitemap. */
  site: string
  /** The path the whole site sits under, `/footnote`. Empty at the root of a host. */
  root: string
  /** The docs' folder in this build, `0.1` or `next`. Empty when the docs are alone at /docs/. */
  version: string
  /** The Git reference that links to repository files open at: the release tag, or main. */
  ref: string
  /** The folders of the releases whose docs the site carries beside this build, `0.1`. */
  releases: string[]
  product: string
  /** Whether the build holds the browser demo at /demo/ (scripts/build-demo.ts). */
  demo: boolean
}

const withoutTrailingSlash = (path: string) => path.replace(/\/+$/, '')

/** SITE_URL is where the site's landing page is served: a custom domain or a path under a host. */
function readSiteUrl(value: string): Pick<Settings, 'site' | 'root'> {
  if (!value) return { site: '', root: '' }
  const url = URL.parse(value)
  if (!url || !/^https?:$/.test(url.protocol) || url.search || url.hash)
    throw new Error(
      `SITE_URL is "${value}": write the address of the site, such as https://example.com/footnote.`,
    )
  return { site: url.origin, root: withoutTrailingSlash(url.pathname) }
}

export function readSettings(env: Record<string, string | undefined>): Settings {
  const version = env.DOCS_VERSION ?? ''
  if (version && !/^(?:\d+\.\d+|next)$/.test(version))
    throw new Error(`DOCS_VERSION is "${version}": write MAJOR.MINOR or next.`)
  const releases = (env.DOCS_RELEASES ?? '').split(',').filter(Boolean)
  for (const folder of releases)
    if (!/^\d+\.\d+$/.test(folder))
      throw new Error(
        `DOCS_RELEASES names "${folder}": write MAJOR.MINOR folders, such as 0.1,0.2.`,
      )
  const demo = env.SITE_DEMO ?? ''
  if (demo && demo !== 'on' && demo !== 'off')
    throw new Error(`SITE_DEMO is "${demo}": write on or off.`)
  return {
    ...readSiteUrl(env.SITE_URL ?? ''),
    version,
    ref: env.DOCS_REF || 'main',
    releases,
    product: env.FOOTNOTE_PRODUCT_NAME || DEFAULT_PRODUCT_NAME,
    demo: demo !== 'off',
  }
}

/**
 * Whether this build's pages say they follow main, ahead of any release: only the docs of next, and
 * only once a release's docs sit beside them. While next is all there is, nothing is ahead of it.
 */
export const followsMain = ({ version, releases }: Pick<Settings, 'version' | 'releases'>) =>
  version === 'next' && releases.length > 0

/**
 * The docs' folder that links from the landing page open: the newest release's, by number, or this
 * build's own while there is no release. Empty when the docs are alone at /docs/.
 */
export function newestDocs({ version, releases }: Pick<Settings, 'version' | 'releases'>) {
  const byNumber = (folder: string) => folder.split('.').map(Number) as [number, number]
  const [newest] = [...releases].sort((a, b) => {
    const [aMajor, aMinor] = byNumber(a)
    const [bMajor, bMinor] = byNumber(b)
    return bMajor - aMajor || bMinor - aMinor
  })
  return newest ?? version
}

/** The docs' path in this build, without a trailing slash: `/footnote/docs/0.1`, or `/docs`. */
export const docsPath = ({ root, version }: Pick<Settings, 'root' | 'version'>) =>
  `${root}/docs${version ? `/${version}` : ''}`
