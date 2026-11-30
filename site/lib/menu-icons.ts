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
  The icons of the sidebar's top rows (src/components/Sidebar.astro): the hub of each of the app's
  places, and the labels of Get started and Run and extend. The five places of the app (Inbox, Ask,
  Context, Definitions, Settings) wear the icon the app's own sidebar gives them (src/web/
  components/app-sidebar.tsx), and Agents the one of its Settings section for agents
  (settings-nav.tsx); Get started and Run and extend have none in the app, so they take two of the
  same library's. The site holds the library at the app's version (test/menu-icons.test.ts).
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

/**
  One icon as SVG at the app's size and stroke: 24 units, a stroke of 2, round ends, in the colour
  of the text around it. The sidebar draws it hidden from a screen reader, which meets the name alone.
*/
export function iconSvg(node: IconNode): string {
  const shapes = node
    .map(([tag, attrs]) => {
      const keys = Object.entries(attrs).map(([key, value]) => `${key}="${value}"`)
      return `<${tag} ${keys.join(' ')}/>`
    })
    .join('')
  return (
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" ' +
    `stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${shapes}</svg>`
  )
}
