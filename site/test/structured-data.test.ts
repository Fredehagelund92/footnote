import { describe, expect, it } from 'vitest'
import { breadcrumbData, jsonLd, landingData } from '../lib/structured-data.ts'

const site = new URL('https://getfootnote.io')

describe("the landing page's structured data", () => {
  const [website, code] = landingData({
    home: 'https://getfootnote.io/',
    product: 'Footnote',
    description: 'Why the number moved.',
  })

  it('names the site, with names that tell it from the other Footnotes', () => {
    expect(website).toEqual({
      '@context': 'https://schema.org',
      '@type': 'WebSite',
      name: 'Footnote',
      alternateName: ['Footnote for AI agents', 'Fredehagelund92/footnote'],
      url: 'https://getfootnote.io/',
    })
  })

  it('names the source code: its repository, licence, language and author', () => {
    expect(code).toMatchObject({
      '@type': 'SoftwareSourceCode',
      name: 'Footnote',
      description: 'Why the number moved.',
      codeRepository: 'https://github.com/Fredehagelund92/footnote',
      license: 'https://www.apache.org/licenses/LICENSE-2.0',
      programmingLanguage: 'TypeScript',
      author: {
        '@type': 'Person',
        name: 'Fredehagelund92',
        url: 'https://github.com/Fredehagelund92',
      },
    })
  })
})

describe("a docs page's breadcrumb", () => {
  const page = { label: 'Write an answer', href: '/docs/0.1/ask/write/' }

  it('is its place and then the page, at absolute addresses', () => {
    expect(breadcrumbData({ label: 'Ask', href: '/docs/0.1/ask/' }, page, site)).toEqual({
      '@context': 'https://schema.org',
      '@type': 'BreadcrumbList',
      itemListElement: [
        {
          '@type': 'ListItem',
          position: 1,
          name: 'Ask',
          item: 'https://getfootnote.io/docs/0.1/ask/',
        },
        {
          '@type': 'ListItem',
          position: 2,
          name: 'Write an answer',
          item: 'https://getfootnote.io/docs/0.1/ask/write/',
        },
      ],
    })
  })

  it('is left out when the place is a label and not a page, or there is none', () => {
    expect(breadcrumbData({ label: 'Get started' }, page, site)).toBeUndefined()
    expect(breadcrumbData(undefined, page, site)).toBeUndefined()
  })
})

it('writes JSON no text in it can close its script tag', () => {
  expect(jsonLd({ name: '</script><b>' })).toBe('{"name":"\\u003c/script>\\u003cb>"}')
})
