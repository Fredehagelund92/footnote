import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { sitemapIndex, sitemapsIn } from '../lib/sitemap.ts'
import { collect, unopenedDocsLinks } from '../scripts/collect.ts'

let scratch: string
let site: string

function write(path: string, text: string) {
  mkdirSync(dirname(path), { recursive: true })
  writeFileSync(path, text)
}

/** One build: the landing page at its root and one version of the docs under docs/. */
function build(words: string, folder: string) {
  const built = join(scratch, `built-${words}`)
  write(join(built, 'index.html'), `landing ${words}`)
  write(join(built, '404.html'), `404 ${words}`)
  write(join(built, '_astro/landing.css'), words)
  const docs = join(built, 'docs', folder)
  write(join(docs, 'index.html'), words)
  write(join(docs, 'privacy/index.html'), `privacy ${words}`)
  write(join(docs, 'reference/agent-tools/index.html'), `tools ${words}`)
  write(join(docs, '_astro/page.js'), words)
  write(join(docs, 'pagefind/pagefind.js'), words)
  write(join(docs, 'llms.txt'), `llms ${words}`)
  return built
}

const versions = () => JSON.parse(read('docs/versions.json')) as unknown
const read = (path: string) => readFileSync(join(site, path), 'utf8')

beforeEach(() => {
  scratch = mkdtempSync(join(tmpdir(), 'footnote-site-collect-'))
  site = join(scratch, 'site')
  mkdirSync(site)
})
afterEach(() => rmSync(scratch, { recursive: true }))

describe('collecting the versions', () => {
  it('points the docs at the newest release, by number', () => {
    collect(site, build('nine', '0.9'), '0.9')
    collect(site, build('ten', '0.10'), '0.10')
    collect(site, build('main', 'next'), 'next')
    expect(versions()).toEqual({ latest: '0.10', versions: ['0.10', '0.9', 'next'] })
    expect(read('docs/index.html')).toContain('url=0.10/')
    expect(read('docs/llms.txt')).toBe('llms ten')
  })

  it('points the docs at next until there is a release', () => {
    collect(site, build('main', 'next'), 'next')
    expect(versions()).toEqual({ latest: 'next', versions: ['next'] })
    expect(read('docs/index.html')).toContain('url=next/')
  })

  it("forwards every page without a version to the newest release's", () => {
    collect(site, build('main', 'next'), 'next')
    collect(site, build('one', '0.1'), '0.1')
    expect(read('docs/privacy/index.html')).toContain("location.replace('../0.1/privacy/'")
    expect(read('docs/reference/agent-tools/index.html')).toContain(
      'url=../../0.1/reference/agent-tools/',
    )
    expect(existsSync(join(site, 'docs/_astro'))).toBe(false)
    expect(existsSync(join(site, 'docs/pagefind'))).toBe(false)
  })

  it('forwards a page only main has to next, and the newest release wins when both have it', () => {
    const main = build('main', 'next')
    write(join(main, 'docs/next/new-page/index.html'), 'new page')
    collect(site, build('one', '0.1'), '0.1')
    collect(site, main, 'next')
    expect(read('docs/new-page/index.html')).toContain('url=../next/new-page/')
    expect(read('docs/privacy/index.html')).toContain('url=../0.1/privacy/')
  })

  it('takes the landing page from main, and from a release only while there is none', () => {
    collect(site, build('one', '0.1'), '0.1')
    expect(read('index.html')).toBe('landing one')
    collect(site, build('main', 'next'), 'next')
    collect(site, build('two', '0.2'), '0.2')
    expect(read('index.html')).toBe('landing main')
    expect(read('404.html')).toBe('404 main')
    expect(read('_astro/landing.css')).toBe('main')
  })

  it('lets a patch overwrite its minor, and leaves every other folder alone', () => {
    collect(site, build('first', '0.1'), '0.1')
    writeFileSync(join(site, 'docs/0.1/old-file.html'), 'old')
    collect(site, build('other', '0.2'), '0.2')
    writeFileSync(join(site, 'docs/0.2/kept.html'), 'kept')
    collect(site, build('patch', '0.1'), '0.1')
    expect(read('docs/0.1/index.html')).toBe('patch')
    expect(existsSync(join(site, 'docs/0.1/old-file.html'))).toBe(false)
    expect(read('docs/0.2/kept.html')).toBe('kept')
    expect(versions()).toEqual({ latest: '0.2', versions: ['0.2', '0.1'] })
  })

  it("replaces the root with main's build, and leaves nothing of an earlier one", () => {
    collect(site, build('main', 'next'), 'next')
    writeFileSync(join(site, 'stale.html'), 'stale')
    collect(site, build('later', 'next'), 'next')
    expect(read('index.html')).toBe('landing later')
    expect(existsSync(join(site, 'stale.html'))).toBe(false)
    expect(read('docs/next/_astro/page.js')).toBe('later')
  })

  it("names the landing page's sitemap and the newest release's docs in the root sitemap index", () => {
    const at = 'https://footnote.example'
    const withSitemaps = (built: string, folder: string) => {
      if (folder === 'next')
        write(join(built, 'sitemap-index.xml'), sitemapIndex([`${at}/sitemap-0.xml`]))
      else
        write(
          join(built, 'docs', folder, 'sitemap-index.xml'),
          sitemapIndex([`${at}/docs/${folder}/sitemap-0.xml`]),
        )
      return built
    }
    collect(site, withSitemaps(build('main', 'next'), 'next'), 'next')
    expect(sitemapsIn(read('sitemap-index.xml'))).toEqual([`${at}/sitemap-0.xml`])
    collect(site, withSitemaps(build('two', '0.2'), '0.2'), '0.2')
    collect(site, withSitemaps(build('one', '0.1'), '0.1'), '0.1')
    expect(sitemapsIn(read('sitemap-index.xml'))).toEqual([
      `${at}/sitemap-0.xml`,
      `${at}/docs/0.2/sitemap-0.xml`,
    ])
    // main's build again, after the releases: its root comes back, with the newest docs still named.
    collect(site, withSitemaps(build('later', 'next'), 'next'), 'next')
    expect(sitemapsIn(read('sitemap-index.xml'))).toEqual([
      `${at}/sitemap-0.xml`,
      `${at}/docs/0.2/sitemap-0.xml`,
    ])
  })

  it('writes no root sitemap index when the root has none, as a build without an address', () => {
    collect(site, build('main', 'next'), 'next')
    collect(site, build('one', '0.1'), '0.1')
    expect(existsSync(join(site, 'sitemap-index.xml'))).toBe(false)
  })

  it('refuses any other folder', () => {
    expect(() => collect(site, build('first', '0.1'), '../0.1')).toThrow('no version folder')
    expect(() => collect(site, build('first', 'v0.1'), 'v0.1')).toThrow('no version folder')
  })
})

describe("the landing page's links into the docs, once the site is put together", () => {
  it('pass when the newest release has each page, and name each one it lacks', () => {
    const main = build('main', 'next')
    write(
      join(main, 'index.html'),
      '<a href="/footnote/docs/0.1/">Docs</a> <a href="/footnote/docs/0.1/privacy/#kept">Privacy</a> <a href="/footnote/">Home</a>',
    )
    write(join(main, '404.html'), '<a href="/footnote/docs/0.1/new-page/">New</a>')
    collect(site, main, 'next')
    collect(site, build('one', '0.1'), '0.1')
    expect(unopenedDocsLinks(site, '/footnote')).toEqual([
      '404.html: "/footnote/docs/0.1/new-page/" opens nothing in the docs as published',
    ])
  })
})
