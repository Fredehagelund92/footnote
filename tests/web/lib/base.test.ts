import { describe, expect, it } from 'vitest'
import { withoutTrailingSlash } from '@/lib/base'

// A host that adds a trailing slash (Vercel's trailingSlash) must not change which screen opens:
// the app's paths have none, so the address is made again without it, under the base only.

const at = (pathname: string, search = '', hash = '') => ({ pathname, search, hash })

describe('the address under a base', () => {
  it('loses a trailing slash and keeps its search and hash', () => {
    expect(withoutTrailingSlash(at('/demo/inbox/x/review/', '?step=2', '#a'), '/demo')).toBe(
      '/demo/inbox/x/review?step=2#a',
    )
    expect(withoutTrailingSlash(at('/demo/context/new/'), '/demo')).toBe('/demo/context/new')
  })

  it('leaves the base itself, a path without a slash and any other address as they are', () => {
    expect(withoutTrailingSlash(at('/demo/'), '/demo')).toBeNull()
    expect(withoutTrailingSlash(at('/demo/inbox'), '/demo')).toBeNull()
    expect(withoutTrailingSlash(at('/docs/'), '/demo')).toBeNull()
  })

  it('does nothing for an app served at the root of its host', () => {
    expect(withoutTrailingSlash(at('/inbox/'), '')).toBeNull()
  })
})
