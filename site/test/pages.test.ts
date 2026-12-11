import { describe, expect, it } from 'vitest'
import { linkContext, resolveLink } from '../lib/links.ts'
import {
  hubGroups,
  publishedPages,
  shownGroups,
  sidebar,
  siteGroups,
  sitePages,
  slugOf,
  unlistedHelpPages,
} from '../lib/pages.ts'

describe('the pages of the site', () => {
  const pages = sitePages()

  it('are the published list and no other', () => {
    expect(pages.map((page) => page.file).sort()).toEqual(
      publishedPages.map((page) => `docs/${page}.md`).sort(),
    )
  })

  it('leave no help page off the list', () => {
    expect(unlistedHelpPages()).toEqual([])
  })

  it('leave out the README of the help pages', () => {
    expect(pages.map((page) => page.slug)).not.toContain('README')
  })

  it('sit in the sidebar by group and order, with What is new last', () => {
    const groups = sidebar(pages)
    expect(groups.slice(0, -1).map((group) => 'label' in group && group.label)).toEqual([
      'Get started',
      'Ask',
      'Context',
      'Inbox',
      'Definitions',
      'Agents',
      'Settings',
      'Run and extend',
    ])
    for (const group of groups) if ('items' in group) expect(group.items.length).toBeGreaterThan(0)
    expect(groups[0]).toMatchObject({
      items: [
        { slug: 'what-it-is' },
        { slug: 'try-the-demo' },
        { slug: 'run-locally' },
        { slug: 'set-up-your-workspace' },
        { slug: 'connect-claude-code-to-dbt-metricflow' },
        { slug: 'connect-an-agent-to-cube' },
      ],
    })
    expect(groups.at(-1)).toEqual({ slug: 'changelog' })
  })

  it('keep the pages for running and extending in a second half, closed until one is read', () => {
    const half = sidebar(pages).find(
      (group) => 'label' in group && group.label === 'Run and extend',
    )
    expect(half).toMatchObject({ collapsed: true })
    expect(
      (half as { items: { label: string; collapsed?: boolean }[] }).items.map(
        ({ label, collapsed }) => [label, collapsed],
      ),
    ).toEqual([
      ['Run the service', true],
      ['Configure', true],
      ['Connectors', true],
      ['Reference', true],
    ])
    // The first half is open: no group of it is collapsed.
    for (const group of sidebar(pages).slice(0, 7)) expect(group).not.toHaveProperty('collapsed')
  })

  it('give every row of the sidebar a short label that names no clash', () => {
    const labels = pages.filter((page) => page.group).map((page) => page.label)
    expect(new Set(labels).size).toBe(labels.length)
    // The shortened ones: the two at four words or more are exceptions that name the app's own words.
    const long = labels.filter((label) => label.split(' ').length > 3)
    expect(long).toEqual(['Set up your workspace', 'Write with your agent'])
  })

  it("give each of the app's places a hub, its first page, named as the place", () => {
    for (const group of hubGroups) {
      const [hub, ...children] = pages.filter((page) => page.group === group)
      expect(hub?.title).toBe(group)
      expect(children.length).toBeGreaterThan(0)
    }
    expect(hubGroups).toEqual(['Ask', 'Context', 'Inbox', 'Definitions', 'Agents', 'Settings'])
  })

  it('skip a group that has no published page', () => {
    expect(shownGroups(pages)).toEqual(siteGroups)
    const onlyHelp = pages.filter((page) => page.file.startsWith('docs/help/'))
    expect(shownGroups(onlyHelp)).toEqual([
      'Get started',
      'Ask',
      'Context',
      'Inbox',
      'Definitions',
      'Agents',
      'Settings',
    ])
    const labels = sidebar(onlyHelp).map((group) => 'label' in group && group.label)
    expect(labels).not.toContain('Run the service')
    expect(labels).not.toContain('Connectors')
  })

  it('open a page that is not published on GitHub, at the build reference', () => {
    const context = linkContext(pages, '/docs/0.1', 'v0.1.1')
    expect(resolveLink('../contributing/api.md#alerts', 'docs/help/tools.md', context)).toBe(
      'https://github.com/Fredehagelund92/footnote/blob/v0.1.1/docs/contributing/api.md#alerts',
    )
    expect(resolveLink('privacy.md', 'docs/help/tools.md', context)).toBe('/docs/0.1/privacy/')
  })

  it('keep their address from their file', () => {
    expect(slugOf('help/privacy.md')).toBe('privacy')
    expect(slugOf('connectors/cube.md')).toBe('connectors/cube')
  })
})
