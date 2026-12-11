import { describe, expect, it } from 'vitest'
import { docsPath, followsMain, newestDocs, readSettings } from '../lib/settings.ts'

describe('the build settings', () => {
  it('serve a build with none at the root of its host', () => {
    const settings = readSettings({})
    expect(settings).toMatchObject({ site: '', root: '', ref: 'main', product: 'Footnote' })
    expect(docsPath(settings)).toBe('/docs')
  })

  it('take the host and the path from one address', () => {
    expect(readSettings({ SITE_URL: 'https://example.com/footnote/' })).toMatchObject({
      site: 'https://example.com',
      root: '/footnote',
    })
    expect(readSettings({ SITE_URL: 'https://footnote.example' })).toMatchObject({
      site: 'https://footnote.example',
      root: '',
    })
  })

  it('put a version of the docs in its folder under /docs', () => {
    const settings = readSettings({ SITE_URL: 'https://example.com/footnote', DOCS_VERSION: '0.1' })
    expect(docsPath(settings)).toBe('/footnote/docs/0.1')
    expect(docsPath(readSettings({ DOCS_VERSION: 'next' }))).toBe('/docs/next')
  })

  it("name the newest release's docs by number, or this build's own while there is none", () => {
    expect(newestDocs({ version: 'next', releases: ['0.9', '0.10', '0.2'] })).toBe('0.10')
    expect(newestDocs({ version: 'next', releases: [] })).toBe('next')
    expect(newestDocs({ version: '', releases: [] })).toBe('')
  })

  it('refuse an address that is not one, and a version that is neither a minor nor next', () => {
    expect(() => readSettings({ SITE_URL: 'footnote.example' })).toThrow('SITE_URL')
    expect(() => readSettings({ SITE_URL: 'https://example.com/?q=1' })).toThrow('SITE_URL')
    expect(() => readSettings({ DOCS_VERSION: '0.1.2' })).toThrow('MAJOR.MINOR or next')
    expect(() => readSettings({ DOCS_VERSION: 'v0.1' })).toThrow('MAJOR.MINOR or next')
  })

  it('say the docs follow main only once a release has docs beside them', () => {
    expect(followsMain(readSettings({ DOCS_VERSION: 'next' }))).toBe(false)
    expect(followsMain(readSettings({ DOCS_VERSION: 'next', DOCS_RELEASES: '' }))).toBe(false)
    expect(followsMain(readSettings({ DOCS_VERSION: 'next', DOCS_RELEASES: '0.1' }))).toBe(true)
    expect(followsMain(readSettings({ DOCS_VERSION: '0.1', DOCS_RELEASES: '0.1' }))).toBe(false)
    expect(followsMain(readSettings({}))).toBe(false)
    expect(() => readSettings({ DOCS_RELEASES: 'v0.1' })).toThrow('MAJOR.MINOR folders')
  })

  it('hold the browser demo unless SITE_DEMO is off', () => {
    expect(readSettings({}).demo).toBe(true)
    expect(readSettings({ SITE_DEMO: 'on' }).demo).toBe(true)
    expect(readSettings({ SITE_DEMO: 'off' }).demo).toBe(false)
    expect(() => readSettings({ SITE_DEMO: 'no' })).toThrow('write on or off')
  })
})
