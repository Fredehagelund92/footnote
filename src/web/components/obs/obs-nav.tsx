import { ArrowLeftIcon } from '@/components/icons'
import {
  SidebarContent,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuBadge,
  SidebarMenuButton,
  SidebarMenuItem,
} from '@/components/ui/sidebar'
import { savedCounts } from '@/model/saved-questions'
import { useQuery } from '@tanstack/react-query'
import { savedQuestionsQuery } from '@/api/queries'
import { BACK_TO_APP } from '@/lib/brand'
import { OBS_SECTIONS, obsHref, obsSectionOf } from '@/lib/obs'
import { useMe } from '@/lib/workspace'

// Inside Observability the app sidebar gives way to its own menu, as it does in Settings: the way
// back to the app on top, then five pages in three small groups. Usage is for admins.

export function ObservabilityNav({ section, close }: { section: string; close: () => void }) {
  const me = useMe()
  // A failed read stays failed here until Try again on the page reads it: the menu stays, without
  // its badge, never taking the app down.
  const saved = useQuery({ ...savedQuestionsQuery(), retryOnMount: false }).data
  // The badge counts what needs a look in the domains this person sees.
  const look = !saved
    ? 0
    : me.admin
      ? savedCounts(saved).look
      : saved.filter((q) => me.owns.includes(q.domain) && q.result === 'look').length
  const groups = OBS_SECTIONS.map((g) => ({
    ...g,
    items: g.items.filter((i) => i.id !== 'usage' || me.admin),
  }))
  return (
    <>
      <SidebarHeader className="h-bar justify-center px-2 shadow-hairline-bottom">
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton tooltip={BACK_TO_APP} render={<a href="/inbox" onClick={close} />}>
              <ArrowLeftIcon />
              <span>{BACK_TO_APP}</span>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarHeader>
      <SidebarContent label="Observability">
        {groups.map((g) => (
          <SidebarGroup key={g.group}>
            <SidebarGroupLabel>{g.group}</SidebarGroupLabel>
            <SidebarGroupContent>
              <SidebarMenu>
                {g.items.map((item) => (
                  <SidebarMenuItem key={item.id}>
                    <SidebarMenuButton
                      tooltip={item.title}
                      isActive={obsSectionOf(section) === item.id}
                      render={<a href={obsHref(item.id)} onClick={close} />}
                    >
                      <item.icon />
                      <span>{item.title}</span>
                    </SidebarMenuButton>
                    {item.id === 'quality' && look > 0 && (
                      <SidebarMenuBadge>
                        {look}
                        <span className="sr-only"> need a look</span>
                      </SidebarMenuBadge>
                    )}
                  </SidebarMenuItem>
                ))}
              </SidebarMenu>
            </SidebarGroupContent>
          </SidebarGroup>
        ))}
      </SidebarContent>
    </>
  )
}
