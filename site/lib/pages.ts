import { readdirSync, readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { parse } from 'yaml'

/*
  Which of the repository's Markdown files are pages of the site, and where they sit in its
  sidebar. Nothing moves on disk: a page stays in docs/, and its front matter says its place.

  The site publishes only what is written for its readers. A page outside this list stays in the
  repository: it is out of the sidebar, the search, llms.txt and the sitemap, and a published page
  that links to it opens it on GitHub. A page joins the list once it passes the reader check
  (lib/reader-ready.ts).
*/

/** The folder `npm run build` runs in is site, whichever way it is started. */
export const repoRoot = resolve(process.cwd(), '..')

/**
  The sidebar's groups, in order. The first half mirrors the app's own places (Get started, then
  Ask, Context, Inbox, Definitions, Agents and Settings; docs/help's groups, src/domain/docs.ts),
  with the reference pages last; the second half is for people who run and extend the service.
*/
export const siteGroups = [
  'Get started',
  'Ask',
  'Context',
  'Inbox',
  'Definitions',
  'Agents',
  'Settings',
  'Run the service',
  'Configure',
  'Connectors',
  'Reference',
] as const
export type SiteGroup = (typeof siteGroups)[number]

/**
  The app's places that are hubs: the first page of each, by order, is the place's own page, named
  as the place, and the group's other pages are its children. The sidebar draws the hub as one row
  that leads to it, with its children under it while one of them is read (src/components/
  Sidebar.astro), so the place's name is a page and never a label over a row of the same name.
*/
export const hubGroups: readonly SiteGroup[] = [
  'Ask',
  'Context',
  'Inbox',
  'Definitions',
  'Agents',
  'Settings',
]

/** The second half of the sidebar: one labelled group that holds these, closed until one is open. */
export const runAndExtend = 'Run and extend'
export const runAndExtendGroups: readonly SiteGroup[] = [
  'Run the service',
  'Configure',
  'Connectors',
  'Reference',
]

/** The published pages, by their path under docs/. */
export const publishedPages = [
  'help/what-it-is',
  'try-the-demo',
  'run-locally',
  'help/set-up-your-workspace',
  'connect-claude-code-to-dbt-metricflow',
  'connect-an-agent-to-cube',
  'help/ask-a-question',
  'help/answer-lines',
  'help/privacy',
  'help/context',
  'help/write-context',
  'help/write-with-your-agent',
  'help/writing-help',
  'help/domains-and-owners',
  'help/inbox',
  'help/review-a-suggestion',
  'help/publish-without-review',
  'help/when-nothing-is-written-yet',
  'help/keep-context-up-to-date',
  'help/decide-a-conflict',
  'help/definitions',
  'help/synonyms',
  'help/metric-variants',
  'help/agents',
  'help/connect-an-agent',
  'help/tools',
  'help/settings',
  'help/integrations',
  'help/see-what-agents-asked',
  'help/general',
  'reference/cli',
  'prove',
  'reference/connect-by-hand',
  'reference/http-api',
  'where-to-run',
  'use-your-own-data',
  'run-in-production',
  'company-sign-in',
  'agent-sign-in-settings',
  'model-providers',
  'back-up-restore-and-upgrade',
  'watch-the-service',
  'configuration',
  'administration',
  'security',
  'connectors',
  'connectors/cube',
  'connectors/cube-cloud',
  'connectors/databricks',
  'connectors/dbt-metricflow',
  'connectors/snowflake',
  'connectors/static-list',
  'connectors/documents',
  'connectors/security',
  'connectors/authoring',
  'help/changelog',
]

/** The files of the site for the content loader, as paths under docs/. */
export const pagePatterns = publishedPages.map((page) => `${page}.md`)

/** A file under docs/ to its address under the site: help/privacy.md is privacy. */
export const slugOf = (entry: string) => entry.replace(/^help\//, '').replace(/\.md$/, '')

export type SitePage = {
  slug: string
  /** Its path in the repository, `docs/help/privacy.md`. */
  file: string
  title: string
  /** The row in the sidebar and the breadcrumb: the page's `sidebar.label`, else its title. */
  label: string
  line: string
  group?: SiteGroup
  order: number
  /** The day someone last checked the page against the app, `2026-10-27`. */
  reviewed?: string
}

function readPage(root: string, entry: string): SitePage {
  const file = join('docs', entry)
  const front = /^---\n([\s\S]*?)\n---\n/.exec(readFileSync(join(root, file), 'utf8'))
  if (!front) throw new Error(`${file} has no front matter`)
  const { title, sidebar, line, group, order, reviewed } = parse(front[1]!) as Omit<
    SitePage,
    'slug' | 'file' | 'label'
  > & { sidebar?: { label?: string } }
  const label = sidebar?.label ?? title
  return { slug: slugOf(entry), file, title, label, line, group, order: order ?? 0, reviewed }
}

/** Every help page that is not on the list, so that a new one is never left out by accident. */
export function unlistedHelpPages(root = repoRoot): string[] {
  return readdirSync(join(root, 'docs/help'))
    .filter((name) => name.endsWith('.md') && name !== 'README.md')
    .map((name) => `help/${name.replace(/\.md$/, '')}`)
    .filter((page) => !publishedPages.includes(page))
}

/** Every page of the site: by group and order, and What's new, which has no group, last. */
export function sitePages(root = repoRoot): SitePage[] {
  const place = (page: SitePage) => {
    const at = page.group ? siteGroups.indexOf(page.group) : siteGroups.length
    if (at === -1) throw new Error(`${page.file}: no group "${page.group}"`)
    return at
  }
  return pagePatterns
    .map((entry) => readPage(root, entry))
    .sort((a, b) => place(a) - place(b) || a.order - b.order)
}

/** The groups that have a published page, in order. */
export const shownGroups = (pages: readonly SitePage[]) =>
  siteGroups.filter((group) => pages.some((page) => page.group === group))

/**
  Starlight's sidebar, from each page's front matter: the groups of the app's places open, then
  Run and extend, whose groups sit inside it. Starlight opens a collapsed group that holds the
  page being read, so the second half is closed until the reader is on one of its pages.
*/
export function sidebar(pages: readonly SitePage[]) {
  const group = (label: SiteGroup, collapsed?: boolean) => ({
    label,
    ...(collapsed ? { collapsed } : {}),
    items: pages.filter((page) => page.group === label).map(({ slug }) => ({ slug })),
  })
  const shown = shownGroups(pages)
  const half = shown.filter((label) => runAndExtendGroups.includes(label))
  return [
    ...shown.filter((label) => !half.includes(label)).map((label) => group(label)),
    ...(half.length
      ? [{ label: runAndExtend, collapsed: true, items: half.map((label) => group(label, true)) }]
      : []),
    ...pages.filter((page) => !page.group).map(({ slug }) => ({ slug })),
  ]
}
