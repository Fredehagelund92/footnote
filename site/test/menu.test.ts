import { describe, expect, it } from 'vitest'
import { menuRows, parentOf, type MenuGroup, type MenuLink } from '../lib/menu.ts'
import { menuIcons } from '../lib/menu-icons.ts'

const link = (label: string, current = false): MenuLink => ({
  type: 'link',
  label,
  href: `/docs/${label.toLowerCase().replaceAll(' ', '-')}/`,
  isCurrent: current,
  badge: undefined,
  attrs: {},
})
const group = (label: string, entries: MenuGroup['entries'], collapsed = false): MenuGroup => ({
  type: 'group',
  label,
  entries,
  collapsed,
  badge: undefined,
})

/** The sidebar as Starlight works it out, with the page named `current` being read. */
const sidebar = (current?: string) => {
  const at = (label: string) => link(label, label === current)
  return [
    group('Get started', [at('What it is'), at('Try the demo')]),
    group('Ask', [at('Ask'), at('Answer lines'), at('Chats and privacy')]),
    group('Context', [at('Context'), at('Write context')]),
    group(
      'Run and extend',
      [
        group('Run the service', [at('Where to run')], true),
        group('Connectors', [at('Connectors')], true),
      ],
      true,
    ),
    at("What's new"),
  ]
}

describe('the sidebar', () => {
  it("draws each of the app's places as one row, its hub, wearing the place's icon", () => {
    const rows = menuRows(sidebar('What it is'))
    expect(rows.map((row) => row.type)).toEqual(['group', 'hub', 'hub', 'group', 'link'])
    expect(rows[1]).toMatchObject({ type: 'hub', hub: { label: 'Ask' }, open: false })
    expect(rows[1]?.type === 'hub' && rows[1].icon).toBe(menuIcons.Ask)
    expect(rows[0]?.type === 'group' && rows[0].icon).toBe(menuIcons['Get started'])
  })

  it('shows a hub’s pages under it only while the hub or one of them is read', () => {
    const hub = (current: string) => menuRows(sidebar(current))[1]
    expect(hub('Ask')).toMatchObject({ open: true, hub: { isCurrent: true } })
    expect(hub('Answer lines')).toMatchObject({
      open: true,
      hub: { isCurrent: false },
      children: [{ label: 'Answer lines', isCurrent: true }, { label: 'Chats and privacy' }],
    })
    expect(hub('Write context')).toMatchObject({ open: false })
  })
})

describe('the breadcrumb', () => {
  it("leads a hub's page to its hub, which is a link", () => {
    expect(parentOf(sidebar('Answer lines'))).toEqual({ label: 'Ask', href: '/docs/ask/' })
  })

  it('names the group of a page in a group, which is no link', () => {
    expect(parentOf(sidebar('Try the demo'))).toEqual({ label: 'Get started' })
    expect(parentOf(sidebar('Where to run'))).toEqual({ label: 'Run the service' })
  })

  it('is left out for a hub, a row at the top, a page named as its group, and a page not listed', () => {
    expect(parentOf(sidebar('Ask'))).toBeUndefined()
    expect(parentOf(sidebar("What's new"))).toBeUndefined()
    expect(parentOf(sidebar('Connectors'))).toBeUndefined()
    expect(parentOf(sidebar())).toBeUndefined()
  })
})
