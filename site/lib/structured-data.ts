import type { Crumb } from './menu.ts'
import { repository } from './repository.ts'

/*
  What the site tells search engines about itself, as schema.org JSON-LD. Six other products are
  called Footnote, and Google gives two sites of one name different names only when one says what
  else it may be called: the landing page names the site, with that alternative, and the source
  code it is about. A docs page gives the breadcrumb over its title. There is no SoftwareApplication:
  Google shows one only with ratings or reviews, and Footnote has none to give.
*/

type Thing = Record<string, unknown>

/** The landing page's: the site, and the repository it is the site of. */
export function landingData({
  home,
  product,
  description,
}: {
  home: string
  product: string
  description: string
}): Thing[] {
  const owner = new URL(repository).pathname.split('/')[1]!
  return [
    {
      '@context': 'https://schema.org',
      '@type': 'WebSite',
      name: product,
      alternateName: [`${product} for AI agents`, new URL(repository).pathname.slice(1)],
      url: home,
    },
    {
      '@context': 'https://schema.org',
      '@type': 'SoftwareSourceCode',
      name: product,
      description,
      url: home,
      codeRepository: repository,
      license: 'https://www.apache.org/licenses/LICENSE-2.0',
      programmingLanguage: 'TypeScript',
      author: { '@type': 'Person', name: owner, url: `https://github.com/${owner}` },
    },
  ]
}

/**
 * A docs page's breadcrumb, its place and then the page, with absolute addresses. None when the
 * place is a label that is not a page: every step but the last needs an address.
 */
export function breadcrumbData(
  parent: Crumb | undefined,
  page: Crumb & { href: string },
  site: URL,
) {
  if (!parent?.href) return undefined
  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [parent, page].map((crumb, index) => ({
      '@type': 'ListItem',
      position: index + 1,
      name: crumb.label,
      item: new URL(crumb.href!, site).href,
    })),
  }
}

/** JSON for a script tag: `<` escaped, so no text in it can close the tag. */
export const jsonLd = (data: unknown) => JSON.stringify(data).replaceAll('<', '\\u003c')
