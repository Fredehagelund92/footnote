import * as React from 'react'
import { toast } from '@/lib/toast'
import { ChevronsUpDownIcon, LoaderCircleIcon } from '@/components/icons'
import { PersonAvatar } from '@/components/footnote/bits'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { mockControls } from '@/api'
import { useApiWrite, useWorkspace } from '@/api/queries'
import { profilesIn } from '@/lib/demo-profiles'
import { useAfter, useDelayedBusy } from '@/lib/loading'
import { navigate } from '@/lib/router'
import { useMe } from '@/lib/workspace'

/** The demo's people and who the visitor is now, or nothing where there is no demo to switch in. */
export function useViewAs() {
  const workspace = useWorkspace()
  const me = useMe()
  // The mock has a sandbox too, but it is not the demo install: its journeys sign in by the picker.
  const profiles = mockControls ? [] : profilesIn(workspace)
  return profiles.length ? { name: me.name, profiles } : null
}

// The person the demo is switching to, kept outside the menu that asked: it closes on the press,
// and the switch outlasts it. The sign-in and the reads for the new person can take seconds on
// the hosted demo, so the header and the page both say so for as long as it lasts.
let switchingTo: string | null = null
const watchers = new Set<() => void>()

function switchTo(name: string | null) {
  switchingTo = name
  watchers.forEach((watch) => watch())
}

/** Who the demo is switching to now, or null when no switch is under way. */
export function useSwitchingTo() {
  return React.useSyncExternalStore(
    (watch) => {
      watchers.add(watch)
      return () => void watchers.delete(watch)
    },
    () => switchingTo,
  )
}

/** The people to view the demo as, as radio items for a menu that already exists. */
export function ViewAsChoices() {
  const signIn = useApiWrite('signIn')
  const viewAs = useViewAs()
  if (!viewAs) return null
  const was = viewAs.name
  const switchAs = (name: string) => {
    // One switch at a time: a second press while it is under way does nothing.
    if (name === was || switchingTo) return
    switchTo(name)
    // The page may be one the next person can't open, so they start where the app
    // opens for them.
    signIn
      .mutateAsync({ name })
      .then(() => navigate('/'))
      .catch(() =>
        toast.error("Couldn't switch", {
          description: `You are still viewing as ${was}.`,
          action: { label: 'Try again', onClick: () => switchAs(name) },
        }),
      )
      .finally(() => switchTo(null))
  }
  return (
    <DropdownMenuGroup>
      <DropdownMenuLabel>View the demo as</DropdownMenuLabel>
      <DropdownMenuRadioGroup value={was} onValueChange={switchAs}>
        {viewAs.profiles.map((p) => (
          <DropdownMenuRadioItem
            key={p.name}
            value={p.name}
            closeOnClick
            className="items-start gap-2 py-2"
          >
            <PersonAvatar name={p.name} size={28} />
            <span className="grid min-w-0 gap-0.5">
              <span className="truncate font-medium">
                {p.name}
                <span className="font-normal text-muted-foreground"> · {p.part}</span>
              </span>
              <span className="text-xs text-pretty text-muted-foreground">{p.line}</span>
            </span>
          </DropdownMenuRadioItem>
        ))}
      </DropdownMenuRadioGroup>
    </DropdownMenuGroup>
  )
}

/**
 * The demo's "View as" switch, in the corner of every page header: the admin, a domain owner and
 * a plain reader, each with a line saying what they can do, so a visitor sees the same company as
 * each of them without signing out. Only the demo shows it: the invented company, found by its
 * sandbox domain (nothing for an install with its own data).
 */
export function ViewAs() {
  const viewAs = useViewAs()
  const to = useSwitchingTo()
  // The spinner comes after 150ms, so a switch that answers at once never flashes it.
  const spin = useAfter(!!to)
  if (!viewAs) return null
  const name = to ?? viewAs.name
  return (
    <DropdownMenu>
      {/* In a narrow header it gives up its name, then the rest of its words, before a page's own action folds (data-narrow, styles/index.css). While a switch is under way it shows who is next, takes no press and says so (aria-busy); the page under it says it in words. */}
      <DropdownMenuTrigger
        disabled={!!to}
        render={
          <Button
            variant="outline"
            aria-label={`View as: ${name}`}
            aria-busy={!!to || undefined}
            data-narrow="as-icon"
          />
        }
      >
        {spin ? (
          <LoaderCircleIcon aria-hidden className="size-4 animate-spin" />
        ) : (
          <PersonAvatar name={name} size={16} />
        )}
        <span data-narrow="as">View as</span>{' '}
        {/* The space keeps the words seen as “View as Jon Abara”, which its label says too. */}
        <span data-narrow="name" className="max-w-32 truncate font-normal text-muted-foreground">
          {name}
        </span>
        <ChevronsUpDownIcon data-narrow="as" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-80">
        <ViewAsChoices />
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

/**
 * The page while the demo switches person, over everything under the header: the page dims behind
 * one quiet line with a spinner, so it does not look frozen, and it is not pressed (the shell
 * makes it inert). Nothing for 150ms and then at least 300ms, so a quick switch never flashes it.
 * A screen reader hears the line as soon as the switch starts.
 */
export function ViewAsSwitching() {
  const to = useSwitchingTo()
  const shown = useDelayedBusy(!!to)
  // The name stays on the line while it fades out after the switch is done.
  const [last, setLast] = React.useState('')
  if (to && to !== last) setLast(to)
  return (
    <>
      <div role="status" className="sr-only">
        {to ? `Switching to ${to}…` : ''}
      </div>
      {shown && (
        <div aria-hidden className="absolute inset-0 z-dock flex animate-in flex-col fade-in-0">
          <div className="h-bar shrink-0" />
          <div className="grid grow place-items-center bg-background/30 px-4">
            <p className="flex max-w-full items-center gap-2.5 rounded-frame border bg-background px-3 py-2 text-sm text-muted-foreground shadow-lift">
              <LoaderCircleIcon className="size-4 shrink-0 animate-spin" />
              <span className="min-w-0 text-pretty break-words">Switching to {last}…</span>
            </p>
          </div>
        </div>
      )}
    </>
  )
}
