import * as React from 'react'
import {
  CircleCheckIcon,
  CircleDashedIcon,
  CircleXIcon,
  ClockIcon,
  CopyIcon,
  PlugIcon,
} from '@/components/icons'
import { browserDemo, mockControls, onYourComputer } from '@/api'
import { cn } from '@/lib/utils'
import { toast } from '@/lib/toast'
import { ToolLogo } from '@/components/footnote/tool-logo'
import { FrameSection } from '@/components/footnote/frame'
import { PublicGuideLink } from '@/components/footnote/guide-link'
import { TextSwitch } from '@/components/footnote/switches'
import { Button, buttonVariants } from '@/components/ui/button'
import { Collapsible, CollapsibleContent } from '@/components/ui/collapsible'
import { FoldTrigger } from '@/components/footnote/fold'
import { CopiedIcon, useCopied } from '@/components/footnote/copied-icon'
import { WorkingMark } from '@/components/footnote/working-mark'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from '@/components/ui/input-group'
import { AgentPreviewLink } from '@/components/agent-preview'
import { CHECKS, TOOL_NAMES, cursorLink, guide, guidesFor, vscodeLink } from '@/lib/agents'
import { claudeCodeCommand, promptOf, promptParts } from '@/lib/agent-prompt'
import { DEMO_AGENT_NOTE, liveCopy, type AgentId, type Via } from '@/lib/connect'
import { CLIENTS, readClient, saveClient, type Client } from '@/lib/connect-clients'
import { useLive, type Live } from '@/lib/connect-live'
import { onOpen } from '@/lib/events'
import { useAgentConnections, useSettings } from '@/api/queries'
import { friendlyAgentName } from '@domain/app-family'

// Connect an agent: what it gives first, then one switch per agent. Claude's app and ChatGPT take
// the address as a connector, with their steps; a coding agent gets one prompt, shown in full and
// copied exactly as shown, with its steps by hand in a fold. Under every agent, a live line watches
// for the sign-in. The Settings page and the Connect an agent dialog (user menu, palette, setup
// checklist, the Connect your AI bar) show this same body, on the agent the person chose last.

const copy = (text: string) => navigator.clipboard?.writeText(text).catch(() => undefined)

/** The MCP server's address, which the prompt, the quick links and every agent's steps name. */
const Address = React.createContext('')

/** The prompt, its parts and every agent's steps, for the address this workspace serves. */
function useConnectWords() {
  const address = React.use(Address)
  return React.useMemo(() => {
    const parts = promptParts(address)
    return { address, parts, prompt: promptOf(parts), guides: guidesFor(address) }
  }, [address])
}

/**
 * What the page and the dialog say under their title: what connecting gives, then what to do. The
 * browser demo has nothing to choose or approve, so it says only the first.
 */
export const CONNECT_LINE = browserDemo
  ? "Your AI answers from your team's checked context."
  : "Your AI answers from your team's checked context. Choose yours, then approve the connection once, in the browser."

/* ---------- The prompt ---------- */

function PromptCard({ agent, onCopy }: { agent: string; onCopy: () => void }) {
  const { parts, prompt } = useConnectWords()
  const [copied, copyNow] = useCopied()
  return (
    <figure className="border bg-background" aria-labelledby="connect-prompt-label">
      <figcaption className="flex min-h-11 items-center justify-between gap-3 border-b bg-band py-1.5 pr-1.5 pl-3">
        <span id="connect-prompt-label" className="text-xs text-muted-foreground">
          Paste this into {agent}
        </span>
        <Button
          onClick={() => {
            copyNow(prompt)
            onCopy()
          }}
        >
          <CopiedIcon copied={copied} data-icon="inline-start" />
          {copied ? 'Copied' : 'Copy prompt'}
        </Button>
      </figcaption>
      <div className="flex flex-col gap-2.5 px-3 py-3 text-sm leading-relaxed md:px-4">
        {parts.map((p, i) =>
          p.code ? (
            <code
              key={i}
              className="block rounded-md bg-muted px-2.5 py-1.5 font-mono text-xs leading-relaxed wrap-anywhere"
            >
              {p.text}
            </code>
          ) : (
            <p key={i} className="text-pretty">
              {p.text}
            </p>
          ),
        )}
      </div>
    </figure>
  )
}

/* ---------- The live line ---------- */

function LiveLine({
  live,
  me,
  onAgain,
  onCopyAgain,
}: {
  live: Live
  me: string
  onAgain: () => void
  onCopyAgain: () => void
}) {
  const { phase } = live
  // The agents people signed in with, as Connected agents counts them: an access key is no sign-in.
  const connected = useAgentConnections().filter((r) => r.kind !== 'key').length
  const icon = {
    idle: connected ? (
      <CircleCheckIcon className="text-muted-foreground" />
    ) : (
      <CircleDashedIcon className="text-muted-foreground" />
    ),
    // The agent's wait has the working mark, in ink; its first call, seen here, draws the tick.
    waiting: <WorkingMark running className="text-muted-foreground" />,
    hint: <WorkingMark running className="text-muted-foreground" />,
    connected: (
      <CircleCheckIcon data-arrive={live.asks || undefined} className="text-primary tick-draw" />
    ),
    timeout: <ClockIcon className="text-muted-foreground" />,
    declined: <CircleXIcon className="text-destructive" />,
  }[phase]
  const { title, body } = liveCopy(live.phase, live.via, live.agent ?? 'your agent', me, connected)
  return (
    <div
      role="status"
      aria-live="polite"
      className="grid grid-cols-(--cols-lead-4) gap-x-3 gap-y-1 [&>svg]:mt-0.5 [&>svg]:size-4"
    >
      {React.cloneElement(icon, { 'aria-hidden': true })}
      <p className="text-sm font-medium">{title}</p>
      <div className="col-start-2 flex flex-col items-start gap-2 text-sm text-muted-foreground">
        {body && <p className="text-pretty">{body}</p>}
        {phase === 'connected' && (
          <>
            {mockControls && <p className="text-pretty">{DEMO_AGENT_NOTE}</p>}
            <p className="text-pretty">
              It can call{' '}
              {TOOL_NAMES.map((t, i) => (
                <React.Fragment key={t}>
                  {i > 0 && (i === TOOL_NAMES.length - 1 ? ' and ' : ', ')}
                  <code className="font-mono text-xs text-foreground">{t}</code>
                </React.Fragment>
              ))}
              .
            </p>
            <AgentPreviewLink agent={friendlyAgentName(live.agent) ?? 'Your agent'} />
          </>
        )}
        {(phase === 'hint' || phase === 'timeout') && (
          <ul className="flex list-disc flex-col gap-1 pl-4 marker:text-muted-foreground">
            {CHECKS.map((c) => (
              <li key={c}>{c}</li>
            ))}
          </ul>
        )}
        {(phase === 'hint' || phase === 'timeout' || phase === 'declined') && (
          <div className="flex flex-wrap gap-2 pt-1">
            {phase === 'timeout' && <Button onClick={onAgain}>Keep waiting</Button>}
            <Button variant="outline" onClick={onCopyAgain}>
              <CopyIcon data-icon="inline-start" />
              {live.via === 'claude-app' || live.via === 'chatgpt'
                ? 'Copy address again'
                : 'Copy prompt again'}
            </Button>
          </div>
        )}
      </div>
    </div>
  )
}

/* ---------- Steps ---------- */

export function SetupLine({ line, onCopy }: { line: string; onCopy?: () => void }) {
  const [copied, copyNow] = useCopied()
  return (
    <InputGroup>
      <InputGroupInput
        readOnly
        value={line}
        aria-label="The line to copy"
        className="font-mono text-xs"
      />
      <InputGroupAddon align="inline-end">
        <InputGroupButton
          aria-label="Copy the line"
          size="icon-xs"
          onClick={() => {
            copyNow(line)
            toast('Copied', { description: 'Paste it where the step says.' })
            onCopy?.()
          }}
        >
          <CopiedIcon copied={copied} />
        </InputGroupButton>
      </InputGroupAddon>
    </InputGroup>
  )
}

/** One agent's steps, numbered; a copy in the first step starts the wait for it. */
function Steps({
  id,
  start,
  className,
}: {
  id: AgentId
  start: (via: Via) => void
  className?: string
}) {
  const { guides } = useConnectWords()
  const g = guides.find((x) => x.id === id)!
  return (
    <ol className={cn('flex max-w-208 flex-col gap-3', className)}>
      {g.steps.map((s, i) => (
        <li key={i} className="grid grid-cols-(--cols-lead-6) gap-x-3 gap-y-2">
          <span
            aria-hidden
            className="grid size-6 place-items-center border text-xs font-medium tabular-nums"
          >
            {i + 1}
          </span>
          <span className="self-center text-sm text-pretty">{s.what}</span>
          {s.copy && (
            <div className="col-start-2 min-w-0">
              <SetupLine line={s.copy} onCopy={i === 0 ? () => start(g.id) : undefined} />
            </div>
          )}
        </li>
      ))}
    </ol>
  )
}

/** A quiet line under an agent's steps: who may add it, and what its maker's help page does not say. */
function Note({ children }: { children: React.ReactNode }) {
  return <p className="text-xs text-pretty text-muted-foreground">{children}</p>
}

/** What the browser asks when the agent signs in: the consent page (pages/connect-approve.tsx). */
function Approving({ agent }: { agent: string }) {
  return (
    <p className="text-sm text-pretty text-muted-foreground">
      To approve, a browser window asks whether to let {agent} use your workspace as you. It lists
      what {agent} may do, such as read context and report what is missing or wrong. Choose Allow.
    </p>
  )
}

/** Several agents' steps, each in its own fold: the Other agents switch. */
function Folds({ ids, start, pad }: { ids: AgentId[]; start: (via: Via) => void; pad: string }) {
  const { address } = useConnectWords()
  const [shown, setShown] = React.useState<AgentId>()
  return (
    <ul aria-label="Each agent's steps" className="border-t">
      {ids.map((id) => {
        const g = guide(id)
        return (
          <Collapsible
            key={id}
            open={shown === id}
            onOpenChange={(o) => setShown(o ? id : undefined)}
            render={<li className="border-t first:border-t-0" />}
          >
            <h4>
              <FoldTrigger
                lead={<ToolLogo c={g} size="sm" />}
                label={id === 'other' ? 'Any other agent' : g.name}
                // The chevron lines up with the section header's above it.
                className={cn('min-h-12 gap-3', pad, 'pr-5.5 md:pr-6.5')}
              />
            </h4>
            <CollapsibleContent id={`by-hand-${id}`} keepMounted>
              <div className={cn('flex flex-col items-start gap-3 pt-1 pb-4', pad)}>
                {id === 'vscode' && (
                  <LinkButton
                    label="Install in VS Code"
                    href={vscodeLink(undefined, address)}
                    onOpen={() => start('vscode')}
                  />
                )}
                <Steps id={id} start={start} className="self-stretch" />
              </div>
            </CollapsibleContent>
          </Collapsible>
        )
      })}
    </ul>
  )
}

function LinkButton({ label, href, onOpen }: { label: string; href: string; onOpen: () => void }) {
  return (
    <a href={href} onClick={onOpen} className={cn(buttonVariants({ variant: 'outline' }))}>
      <PlugIcon data-icon="inline-start" />
      {label}
    </a>
  )
}

function CopyButton({ label, text, onCopy }: { label: string; text: string; onCopy: () => void }) {
  const [copied, copyNow] = useCopied()
  return (
    <Button
      variant="outline"
      onClick={() => {
        copyNow(text)
        onCopy()
      }}
    >
      <CopiedIcon copied={copied} data-icon="inline-start" />
      {copied ? 'Copied' : label}
    </Button>
  )
}

/* ---------- One agent ---------- */

/** What the switch shows for an app that takes the address: its steps, who may add it, the approval. */
function AppAgent({
  client,
  start,
}: {
  client: 'claude-app' | 'chatgpt'
  start: (via: Via) => void
}) {
  return client === 'claude-app' ? (
    <>
      <p className="text-sm text-pretty">
        Add the address to Claude as a custom connector. It works on the web and in the desktop app.
      </p>
      <Steps id="claude-app" start={start} />
      <Approving agent="Claude" />
      <Note>
        Every Claude plan can add one, and the Free plan takes one custom connector. On a Team or
        Enterprise plan, an owner adds it under Organization settings, Connectors. Each person then
        presses Connect beside it under Customize, Connectors.
      </Note>
    </>
  ) : (
    <>
      <p className="text-sm text-pretty">
        Add the address to ChatGPT on the web as a custom MCP server, which ChatGPT calls a plugin.
      </p>
      <Steps id="chatgpt" start={start} />
      <Approving agent="ChatGPT" />
      <Note>
        On a Business, Enterprise or Edu plan, an admin or owner adds it. Each person then connects
        it under Settings, Plugins. On Pro, ChatGPT can only read. OpenAI&apos;s help doesn&apos;t
        say whether Plus or Free can add one.
      </Note>
    </>
  )
}

/** What the switch shows for a coding agent: the prompt and its quick link; its steps by hand are in ByHand. */
function CodingAgent({
  client,
  start,
}: {
  client: 'claude-code' | 'cursor' | 'other'
  start: (via: Via, agent?: string) => void
}) {
  const { address } = useConnectWords()
  const info = CLIENTS.find((c) => c.id === client)!
  return (
    <>
      <PromptCard
        agent={client === 'other' ? 'your agent' : info.name}
        onCopy={() => start('prompt', info.agent)}
      />
      <p className="-mt-1.5 text-xs text-muted-foreground">
        It adds the connection, writes one line into the agent&apos;s instructions, and tells you
        how to sign in. It never asks for a key.
      </p>
      {client === 'claude-code' && (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-sm text-muted-foreground">
          Or run the one command yourself:
          <CopyButton
            label="Copy command"
            text={claudeCodeCommand(address)}
            onCopy={() => start('claude-code')}
          />
        </div>
      )}
      {client === 'cursor' && (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-sm text-muted-foreground">
          Or add it in one click:
          <LinkButton
            label="Add to Cursor"
            href={cursorLink(undefined, address)}
            onOpen={() => start('cursor')}
          />
        </div>
      )}
    </>
  )
}

/** A coding agent's steps by hand, in a fold under the live line. */
function ByHand({
  client,
  start,
  pad,
}: {
  client: Client
  start: (via: Via) => void
  pad: string
}) {
  if (client === 'claude-app' || client === 'chatgpt') return null
  return (
    <FrameSection
      title="Prefer to do it by hand"
      description={
        client === 'other'
          ? 'VS Code, Codex and any other agent, if you would rather type the steps yourself.'
          : 'Its own steps, if you would rather type them yourself.'
      }
      level={3}
      collapsible
      defaultOpen={false}
      className="border-t"
    >
      {client === 'other' ? (
        <Folds ids={['vscode', 'codex', 'other']} start={start} pad={pad} />
      ) : (
        <Steps id={client} start={start} className={cn('border-t pt-4 pb-5', pad)} />
      )}
    </FrameSection>
  )
}

/* ---------- The whole body ---------- */

/**
 * Why a workspace has no address for agents, and what to do. The hosted online trial (deploy/vercel/README.md)
 * runs without the agent connection, and no setting changes that; on an install of your own, an
 * admin sets the address. One wording holds on both.
 */
function NoAddress({ inDialog }: { inDialog?: boolean }) {
  if (browserDemo) return <OnYourComputer inDialog={inDialog} />
  return (
    <div
      className={cn(
        'flex flex-col items-start gap-1 text-sm text-muted-foreground',
        inDialog ? 'p-4' : 'px-4 pb-5 md:px-5',
      )}
    >
      <p className="text-pretty">
        This workspace has no address for agents. The online trial does not run the agent
        connection, so agents can&apos;t connect to it. On your own install, an admin sets the
        address as MCP_RESOURCE_URL.
      </p>
      <PublicGuideLink slug="try-the-demo">How to run it on your computer</PublicGuideLink>
      <PublicGuideLink slug="run-in-production">How to set the address</PublicGuideLink>
    </div>
  )
}

/**
 * The browser demo's word in its place (api/mock/browser-demo.ts): nothing runs behind the tab for
 * an agent to reach, so it gives the quick start that does, rather than steps that could not work.
 */
function OnYourComputer({ inDialog }: { inDialog?: boolean }) {
  return (
    <div
      className={cn(
        'flex flex-col items-start gap-2 text-sm text-muted-foreground',
        inDialog ? 'p-4' : 'px-4 pb-5 md:px-5',
      )}
    >
      <p className="text-pretty">{onYourComputer.line}</p>
      {onYourComputer.commands.map((line) => (
        <div key={line} className="w-full max-w-208">
          <SetupLine line={line} />
        </div>
      ))}
      <PublicGuideLink slug="try-the-demo">{onYourComputer.link}</PublicGuideLink>
    </div>
  )
}

/** The connect body, edge to edge: inside a Settings frame, or inside the dialog (`inDialog`, the dialog's own gutter). */
export function ConnectAgent({ inDialog }: { inDialog?: boolean }) {
  const address = useSettings().mcpAddress
  // A workspace that serves no agents has nothing to connect to: say so, and nothing to copy.
  if (!address) return <NoAddress inDialog={inDialog} />
  return (
    <Address value={address}>
      <ConnectBody inDialog={inDialog} />
    </Address>
  )
}

/** Each agent's logo in the switch, where it has one, on its white tile as everywhere. */
const switchLogo = (c: Client) => (c === 'other' ? undefined : <ToolLogo c={guide(c)} size="sm" />)

function ConnectBody({ inDialog }: { inDialog?: boolean }) {
  const { prompt, address } = useConnectWords()
  const { live, start, again, me } = useLive()
  const [client, setClient] = React.useState(readClient)
  const pick = (c: Client) => {
    setClient(c)
    saveClient(c)
  }
  const pad = inDialog ? 'px-4' : 'px-4 md:px-5'
  const app = client === 'claude-app' || client === 'chatgpt'
  return (
    <div className="flex flex-col">
      <div className={cn('flex max-w-208 flex-col gap-4 pb-5', pad, inDialog && 'pt-4')}>
        <TextSwitch
          label="Your AI"
          value={client}
          onChange={pick}
          wrap
          options={CLIENTS.map((c) => ({ value: c.id, label: c.name, icon: switchLogo(c.id) }))}
        />
        {app ? (
          <AppAgent client={client} start={start} />
        ) : (
          <CodingAgent client={client} start={start} />
        )}
        <LiveLine
          live={live}
          me={me}
          onAgain={again}
          onCopyAgain={() => {
            const viaApp = live.via === 'claude-app' || live.via === 'chatgpt'
            void copy(viaApp ? address : prompt)
            if (viaApp) start(live.via)
            else start('prompt', live.agent)
          }}
        />
        <p className="text-xs text-pretty text-muted-foreground">
          In technical terms, this is a remote MCP server at {address}, over HTTP, that signs agents
          in through the browser (OAuth).
        </p>
      </div>
      <ByHand client={client} start={start} pad={pad} />
    </div>
  )
}

// Connect an agent, from the user menu, the palette, the setup checklist or the Connect your AI bar:
// the same body. The app mounts it, open, the first time it is asked for (App.tsx).
export function ConnectAgentDialog() {
  const [open, setOpen] = React.useState(true)
  React.useEffect(() => onOpen('connect', () => setOpen(true)), [])
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent className="max-h-screen-inset grid-rows-(--rows-frame) sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Connect an agent</DialogTitle>
          <DialogDescription>{CONNECT_LINE}</DialogDescription>
        </DialogHeader>
        <div className="@container/main -mx-4 min-h-0 overflow-y-auto overscroll-contain border-t **:data-[slot=frame-section-header]:px-4">
          <ConnectAgent inDialog />
        </div>
        <DialogFooter className="-mt-4">
          <Button onClick={() => setOpen(false)}>Done</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
