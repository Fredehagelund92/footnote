import type { StarlightRouteData } from '@astrojs/starlight/route-data'
import type { IconNode } from 'lucide'
import { menuIcons } from './menu-icons.ts'
import { hubGroups, type SiteGroup } from './pages.ts'

/*
  The sidebar as the reader meets it (src/components/Sidebar.astro), from the one Starlight works
  out for the page being read. Starlight keeps every group as a label over its rows, and its order
  makes Previous and Next, so that stays as lib/pages.ts writes it. Here a hub group becomes one
  row, its hub, whose children show under it only while the hub or one of them is read, as Linear's
  do. The other groups stay labels that are not links: Get started, and Run and extend, closed until
  one of its pages is read.
*/

type Entry = StarlightRouteData['sidebar'][number]
export type MenuLink = Extract<Entry, { type: 'link' }>
export type MenuGroup = Extract<Entry, { type: 'group' }>

export type MenuRow =
  | { type: 'link'; link: MenuLink }
  | { type: 'hub'; hub: MenuLink; children: MenuLink[]; open: boolean; icon?: IconNode }
  | { type: 'group'; group: MenuGroup; icon?: IconNode }

const isHub = (entry: Entry): entry is MenuGroup & { entries: [MenuLink, ...MenuLink[]] } =>
  entry.type === 'group' &&
  hubGroups.includes(entry.label as SiteGroup) &&
  entry.entries.every((child) => child.type === 'link')

const iconOf = (label: string) => menuIcons[label as keyof typeof menuIcons]

/** The top-level rows of the sidebar, in the order Starlight has them. */
export function menuRows(sidebar: readonly Entry[]): MenuRow[] {
  return sidebar.map((entry): MenuRow => {
    if (isHub(entry)) {
      const [hub, ...children] = entry.entries
      const open = hub.isCurrent || children.some((child) => child.isCurrent)
      return { type: 'hub', hub, children, open, icon: iconOf(entry.label) }
    }
    if (entry.type === 'group') return { type: 'group', group: entry, icon: iconOf(entry.label) }
    return { type: 'link', link: entry }
  })
}

export type Crumb = { label: string; href?: string }

/**
  Where the page being read sits, one level up, for the breadcrumb over its title: a child's hub,
  which is a link, or the label of the group that holds it, which is not. A hub, a row at the top
  and a page the sidebar does not list have none, and neither has a page named as its group.
*/
export function parentOf(sidebar: readonly Entry[]): Crumb | undefined {
  const find = (entries: readonly Entry[], parent?: Crumb): Crumb | undefined => {
    for (const entry of entries) {
      if (entry.type === 'link') {
        if (entry.isCurrent) return parent?.label === entry.label ? undefined : parent
        continue
      }
      if (isHub(entry)) {
        const [hub, ...children] = entry.entries
        if (hub.isCurrent) return undefined
        if (children.some((child) => child.isCurrent)) return { label: hub.label, href: hub.href }
        continue
      }
      const found = find(entry.entries, { label: entry.label })
      if (found !== undefined || entry.entries.some(holdsCurrent)) return found
    }
    return undefined
  }
  return find(sidebar)
}

/** Whether the page being read is this row or under it, as Starlight opens a group that holds it. */
export const holdsCurrent = (entry: Entry): boolean =>
  entry.type === 'link' ? entry.isCurrent : entry.entries.some(holdsCurrent)
