import * as React from 'react'
import claude from '@/assets/logos/claude.svg?no-inline'
import cursor from '@/assets/logos/cursor.svg?no-inline'
import openai from '@/assets/logos/openai.svg?no-inline'
import { ChevronDownIcon, CircleCheckIcon, CircleXIcon, ClockIcon, XIcon } from '@/components/icons'
import { CopiedIcon, useCopied } from '@/components/footnote/copied-icon'
import { WorkingMark } from '@/components/footnote/working-mark'
import { ToolLogo } from '@/components/footnote/tool-logo'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { useAgentConnections, useSettings } from '@/api/queries'
import { promptOf, promptParts } from '@/lib/agent-prompt'
import { CLIENTS, readClient, saveClient, type Client } from '@/lib/connect-clients'
import { DEMO_AGENT_NOTE, liveCopy } from '@/lib/connect'
import { mockControls } from '@/api'
import { useLive } from '@/lib/connect-live'
import { open } from '@/lib/events'
import { useNudge } from '@/lib/notices'
import { useMe } from '@/lib/workspace'
import { cn } from '@/lib/utils'

// Connect your AI: one quiet line on Ask and Definitions for someone who has not connected an
// agent yet. The logos of the agents Connect an agent has steps for, which agent is theirs, and one
// copy: the prompt a coding agent runs, or the address Claude's app and ChatGPT take as a
// connector. Then it says, as the live line does, whether the agent signed in. A workspace with no
// address for agents (the hosted trial) shows nothing, nor does it once the person has an agent.
// It is a nudge (lib/notices.ts): closed, it stays closed for the person in this browser, and
// Connect an agent stays in their menu.

const LOGOS: Record<Client, string | undefined> = {
  'claude-app': claude,
  'claude-code': claude,
  cursor,
  chatgpt: openai,
  other: undefined,
}

/** The bar, where the person has no agent of their own yet and the workspace has an address for one. */
export function ConnectBar({ className }: { className?: string }) {
  const address = useSettings().mcpAddress
  const me = useMe()
  const mine = useAgentConnections().some((r) => r.kind === 'app' && r.who === me.name)
  // Once shown it stays for this visit, so the agent that just signed in is said to have.
  const [shown] = React.useState(!mine)
  const nudge = useNudge(me.name, 'connect-your-ai')
  if (!address || !shown || !nudge.shown) return null
  return <Bar address={address} className={className} onClose={nudge.close} />
}

function Bar({
  address,
  className,
  onClose,
}: {
  address: string
  className?: string
  onClose: () => void
}) {
  const [client, setClient] = React.useState(readClient)
  const { live, start, me } = useLive()
  const [copied, copyNow] = useCopied()
  const chosen = CLIENTS.find((c) => c.id === client)!
  const pick = (c: Client) => {
    setClient(c)
    saveClient(c)
  }
  const copy = () => {
    copyNow(chosen.copies === 'prompt' ? promptOf(promptParts(address)) : address)
    if (chosen.copies === 'prompt') start('prompt', chosen.agent)
    else start(chosen.id)
  }
  const said =
    live.phase === 'idle'
      ? undefined
      : liveCopy(live.phase, live.via, live.agent ?? 'your agent', me)
  // Where waiting stalls, the live line lists what usually helps: here, the steps hold it.
  const stalled = live.phase === 'hint' || live.phase === 'timeout' || live.phase === 'declined'
  // Waiting on the agent is an agent's kind of wait: the working mark, in ink. Its first call,
  // seen here, draws the tick.
  const mark = <WorkingMark running className="text-muted-foreground" />
  const icon = {
    idle: null,
    waiting: mark,
    hint: mark,
    connected: (
      <CircleCheckIcon
        aria-hidden
        data-arrive={live.asks || undefined}
        className="shrink-0 text-primary tick-draw"
      />
    ),
    timeout: <ClockIcon aria-hidden className="shrink-0 text-muted-foreground" />,
    declined: <CircleXIcon aria-hidden className="shrink-0 text-destructive" />,
  }[live.phase]
  return (
    <section
      aria-label="Connect your AI"
      className={cn('flex flex-wrap items-center gap-x-3 gap-y-2 text-sm', className)}
    >
      {/* Its words keep a width of their own, so on a phone the buttons go onto a row under them. */}
      <div className="flex min-w-0 flex-1 basis-64 items-center gap-3">
        <span aria-hidden className="flex shrink-0 gap-1">
          {[claude, cursor, openai].map((logo) => (
            <ToolLogo key={logo} c={{ logo }} size="sm" fade />
          ))}
        </span>
        <p role="status" className="flex min-w-0 items-center gap-1.5 text-pretty [&>svg]:size-4">
          {icon}
          <span>
            <span className="font-medium">{said?.title ?? 'Connect your AI'}</span>{' '}
            <span className="text-muted-foreground">
              {!said
                ? "to your team's checked context."
                : live.phase === 'waiting'
                  ? said.body
                  : live.phase === 'connected' && mockControls && DEMO_AGENT_NOTE}
            </span>
          </span>
        </p>
      </div>
      {live.phase !== 'connected' && (
        <div className="flex shrink-0 items-center gap-1">
          <DropdownMenu>
            <DropdownMenuTrigger
              render={
                <Button variant="ghost" aria-label={`Your AI: ${chosen.name}`} className="px-2" />
              }
            >
              {/* Every agent shares the button's place, so the bar keeps one height whichever is chosen. */}
              <span className="grid">
                {CLIENTS.map((c) => (
                  <span
                    key={c.id}
                    aria-hidden={c.id !== client || undefined}
                    className={cn(
                      'col-start-1 row-start-1 flex items-center gap-1.5',
                      c.id !== client && 'invisible',
                    )}
                  >
                    {LOGOS[c.id] && <ToolLogo c={{ logo: LOGOS[c.id] }} size="sm" fade />}
                    {c.name}
                  </span>
                ))}
              </span>
              <ChevronDownIcon aria-hidden className="size-3.5 opacity-60" />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-60">
              <DropdownMenuRadioGroup
                aria-label="Your AI"
                value={client}
                onValueChange={(v) => pick(v as Client)}
              >
                {CLIENTS.map((c) => (
                  <DropdownMenuRadioItem key={c.id} value={c.id} closeOnClick>
                    {c.name}
                  </DropdownMenuRadioItem>
                ))}
              </DropdownMenuRadioGroup>
              <DropdownMenuSeparator />
              <DropdownMenuItem onClick={() => open('connect')}>See every step</DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
          <Button variant="outline" onClick={copy}>
            <CopiedIcon copied={copied} data-icon="inline-start" />
            <span className="grid">
              {['Copy prompt', 'Copy address', 'Copied'].map((label) => {
                const shown =
                  label ===
                  (copied ? 'Copied' : chosen.copies === 'prompt' ? 'Copy prompt' : 'Copy address')
                return (
                  <span
                    key={label}
                    aria-hidden={!shown || undefined}
                    className={cn('col-start-1 row-start-1', !shown && 'invisible')}
                  >
                    {label}
                  </span>
                )
              })}
            </span>
          </Button>
          {stalled && (
            <Button variant="ghost" onClick={() => open('connect')}>
              Steps
            </Button>
          )}
        </div>
      )}
      <Button
        variant="ghost"
        size="icon"
        className="shrink-0 text-muted-foreground"
        aria-label="Close. Connect an agent stays in your menu"
        title="Close. Connect an agent stays in your menu"
        onClick={onClose}
      >
        <XIcon />
      </Button>
    </section>
  )
}
