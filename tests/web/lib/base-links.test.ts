// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest'
import { keepLinksUnder, underBase } from '@/lib/base-links'

// An app built under a base, as the browser demo is under /demo/: its links name pages from the
// host's root, and every link on the page is kept under the base, so it shows and opens where it goes.

describe('a link under the base', () => {
  it("puts the app's own paths under it, and leaves every other address as it is", () => {
    expect(underBase('/demo', '/inbox')).toBe('/demo/inbox')
    expect(underBase('/demo', '/context/itm_1?dock=fact.itm_1')).toBe(
      '/demo/context/itm_1?dock=fact.itm_1',
    )
    expect(underBase('/demo', '/')).toBe('/demo/')
    expect(underBase('/demo', '/demo/ask')).toBe('/demo/ask')
    expect(underBase('/demo', '/demo')).toBe('/demo')
    expect(underBase('/demo', 'https://example.com/docs/')).toBe('https://example.com/docs/')
    expect(underBase('/demo', '//example.com/x')).toBe('//example.com/x')
    expect(underBase('/demo', '#kept')).toBe('#kept')
    expect(underBase('/demo', 'mailto:help@example.com')).toBe('mailto:help@example.com')
  })

  it('keeps the links there, those drawn later and those changed', async () => {
    const root = document.createElement('div')
    root.innerHTML = '<a href="/inbox">Inbox</a><a href="https://example.com/">Out</a>'
    document.body.append(root)
    keepLinksUnder('/demo', root)
    const hrefs = () => [...root.querySelectorAll('a')].map((a) => a.getAttribute('href'))
    expect(hrefs()).toEqual(['/demo/inbox', 'https://example.com/'])

    root.insertAdjacentHTML('beforeend', '<p><a href="/ask">Ask</a></p>')
    root.querySelector('a')!.setAttribute('href', '/context')
    await new Promise((settled) => setTimeout(settled))
    expect(hrefs()).toEqual(['/demo/context', 'https://example.com/', '/demo/ask'])
  })
})

describe("the app's paths under a base", () => {
  it('reads an address as the app path it is, and makes a whole address to copy', async () => {
    vi.stubEnv('BASE_URL', '/demo/')
    vi.resetModules()
    const { appPath, appUrl } = await import('@/lib/base')
    vi.unstubAllEnvs()
    expect(appPath('/demo/inbox')).toBe('/inbox')
    expect(appPath('/demo')).toBe('/')
    expect(appPath('/demo/')).toBe('/')
    expect(appPath('/docs/try-the-demo/')).toBeNull()
    expect(appPath('/demonstration')).toBeNull()
    expect(appUrl('/question/q1', 'https://example.com')).toBe(
      'https://example.com/demo/question/q1',
    )
  })

  it('at the root of the host, leaves both as they are', async () => {
    vi.resetModules()
    const { appPath, appUrl } = await import('@/lib/base')
    expect(appPath('/inbox')).toBe('/inbox')
    expect(appUrl('/question/q1', 'https://example.com')).toBe('https://example.com/question/q1')
  })
})
