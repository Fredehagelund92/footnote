import { kindOf } from './links.ts'
import { repository } from './repository.ts'
import { publishedPages, slugOf } from './pages.ts'
import { newestDocs, type Settings } from './settings.ts'

/*
  The addresses the landing page and the header and footer link to. A page of the docs is named by
  its address in the newest release's docs, /docs/0.1/try-the-demo/, not by the address without a
  version, whose page only forwards there and is left out of search (scripts/collect.ts). A page or
  a file that does not exist stops the build, so a renamed page never leaves the landing page
  pointing nowhere, and so does a page that main has and the newest release lacks
  (scripts/vercel-build.ts). The browser demo is named only by a build that holds it
  (scripts/build-demo.ts).
*/

export function siteLinks({
  root,
  ref,
  version,
  releases,
  demo = false,
}: Pick<Settings, 'root' | 'ref' | 'version' | 'releases'> & { demo?: boolean }) {
  const pages = new Set(publishedPages.map((page) => slugOf(`${page}.md`)))
  const folder = newestDocs({ version, releases })
  const docs = `${root}/docs/${folder ? `${folder}/` : ''}`
  return {
    repository,
    home: `${root}/`,
    /** The browser demo, or null in a build without it. */
    demo: demo ? `${root}/demo/` : null,
    docs(page = '') {
      const [slug = '', hash] = page.split('#')
      if (slug && !pages.has(slug)) throw new Error(`The docs have no page "${slug}".`)
      return `${docs}${slug ? `${slug}/` : ''}${hash ? `#${hash}` : ''}`
    },
    repo(path: string) {
      const kind = kindOf(path)
      if (!kind) throw new Error(`A link to ${path}, which the repository does not have.`)
      return `${repository}/${kind}/${ref}/${path}`
    },
  }
}
