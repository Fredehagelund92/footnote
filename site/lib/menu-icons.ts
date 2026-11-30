import {
  BookA,
  Bot,
  Inbox,
  MessageSquare,
  NotebookText,
  Rocket,
  Settings,
  Terminal,
  type IconNode,
} from 'lucide'
import { runAndExtend, type SiteGroup } from './pages.ts'

/*
  The icons on the sidebar's section labels. The five places of the app (Inbox, Ask, Context,
  Definitions, Settings) wear the icon the app's own sidebar gives them (src/web/components/
  app-sidebar.tsx), and Agents the one of its Settings section for agents (settings-nav.tsx); Get
  started and Run and extend have none in the app, so they take two of the same library's. The site
  holds the library at the app's version (test/menu-icons.test.ts).
*/
export const menuIcons: Partial<Record<SiteGroup | typeof runAndExtend, IconNode>> = {
  'Get started': Rocket,
  Ask: MessageSquare,
  Context: NotebookText,
  Inbox,
  Definitions: BookA,
  Agents: Bot,
  Settings,
  // Its own groups, Run the service among them, wear none: its label stands for them.
  [runAndExtend]: Terminal,
}

/** One icon as an SVG file at the app's size and stroke: 24 units, a stroke of 2, round ends. */
export function iconSvg(node: IconNode): string {
  const shapes = node
    .map(([tag, attrs]) => {
      const keys = Object.entries(attrs).map(([key, value]) => `${key}="${value}"`)
      return `<${tag} ${keys.join(' ')}/>`
    })
    .join('')
  return (
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="#000" ' +
    `stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${shapes}</svg>`
  )
}

type Entry = { type: string; label: string }

/**
  The rule for each top-level group that has an icon, from the sidebar as it is drawn: the icon is
  the mask of the label's `::before` (src/styles/theme.css draws the rest), so there is nothing in the
  page for a screen reader to meet, and a group is found by its place among the top-level rows,
  which the same sidebar has just fixed.
*/
export function menuIconRules(sidebar: readonly Entry[]): string {
  return sidebar
    .flatMap((entry, at) => {
      const node = entry.type === 'group' ? menuIcons[entry.label as keyof typeof menuIcons] : null
      if (!node) return []
      const url = `url("data:image/svg+xml,${encodeURIComponent(iconSvg(node))}")`
      return `.sidebar-content .top-level > li:nth-child(${at + 1}) > details > summary .group-label::before { content: ''; mask-image: ${url}; }`
    })
    .join('\n')
}
