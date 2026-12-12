import * as React from 'react'
import { toast } from '@/lib/toast'
import { KeyRoundIcon, TriangleAlertIcon } from '@/components/icons'
import { CONNECT_LINE, ConnectAgent } from '@/components/connect-agent'
import { ToolLogo } from '@/components/footnote/tool-logo'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Collapsible, CollapsibleContent } from '@/components/ui/collapsible'
import { FoldTrigger } from '@/components/footnote/fold'
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Switch } from '@/components/ui/switch'
import { Frame, FrameRows, FrameSection } from '@/components/footnote/frame'
import { ShowMoreButton } from '@/components/footnote/show-more'
import { useShowMore } from '@/hooks/use-show-more'
import { useQuery } from '@tanstack/react-query'
import type { Settings } from '@/api/client'
import { toApiError } from '@/api/errors'
import { autoPublishQuery, useAgentConnections, useSettings, useWrite } from '@/api/queries'
import { PolicyCard } from '@/pages/agent-policies'
import { AGENT_TOOLS, agentInSentence, agentName, logoFor, toolGroups } from '@/lib/agents'
import {
  connectedLine,
  keysHint,
  ownLine,
  toolsCount,
  toolsLine,
  toolsOn,
  usedLine,
  type Connected,
} from '@/lib/connect'
import { arriveRef, leaveThen, useLeavingRows, useShown } from '@/lib/presence'
import { useReported } from '@/lib/reported'
import { cn } from '@/lib/utils'
import { useDomainList, useDomains, useMe } from '@/lib/workspace'
import { agentNameProblem, type AgentToolName } from '@domain/agents'

/*
  Settings, Agents and access: connect an agent, every agent by its name with what it may do
  (FR-420) and where it publishes without review (FR-421), Pause sharing, publishing without review
  for the workspace, and the tools agents call. An admin sees every agent and sets what each may
  do; anyone else sees the apps they signed in with, and may disconnect them or turn off a permission to publish without review.
*/

/** What a suggestion's state reads as on an agent's list of what it sent. */
const SENT_STATES: Record<string, string> = {
  draft: 'kept as a draft',
  submitted: 'waiting for review',
  in_review: 'waiting for review',
  changes_requested: 'sent back',
  accepted: 'published',
  // Closed by an owner, with a reason: never "not published", which a draft is too.
  rejected: 'closed by the owner',
  withdrawn: 'withdrawn',
}

/** Revoking signs an agent out at once, so it asks first. Someone who isn't an admin ends their own. */
function RevokeDialog({
  row: asked,
  own,
  onClose,
  onRevoke,
}: {
  row?: Connected
  own: boolean
  onClose: () => void
  onRevoke: () => void
}) {
  // Held through the exit: the dialog keeps its words while it leaves.
  const row = useShown(asked)
  return (
    <Dialog open={!!asked} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-md">
        {row?.kind === 'key' ? (
          <DialogHeader>
            <DialogTitle>Delete the access key “{row.agent}”?</DialogTitle>
            <DialogDescription>
              It stops working at once, and whatever uses it stops reading context. A job that still
              needs one gets a new key.
            </DialogDescription>
          </DialogHeader>
        ) : own ? (
          <DialogHeader>
            <DialogTitle>Disconnect {row && agentInSentence(row)}?</DialogTitle>
            <DialogDescription>
              It signs out at once and stops reading context as you. You can connect it again.
            </DialogDescription>
          </DialogHeader>
        ) : (
          <DialogHeader>
            <DialogTitle>
              Disconnect {row && agentInSentence(row)} for {row?.who}?
            </DialogTitle>
            <DialogDescription>
              It signs out at once and stops reading context. {row?.who.split(' ')[0]} can connect
              it again.
            </DialogDescription>
          </DialogHeader>
        )}
        <DialogFooter>
          <DialogClose render={<Button variant="outline" />}>Cancel</DialogClose>
          <Button variant="destructive" onClick={onRevoke}>
            {row?.kind === 'key' ? 'Delete' : 'Disconnect'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

/**
 * Names an access key: a new one, or one an admin renames. The name is what Connected agents, the
 * history log and a suggestion's review call it. A new key is shown here, once, until the dialog
 * is closed. Each opening starts afresh (`seq`).
 */
function KeyNameDialog({
  naming,
  onClose,
  onSave,
}: {
  naming: Naming
  onClose: () => void
  /** Saves the name: a new key's secret, or nothing for a rename. */
  onSave: (name: string) => Promise<string | undefined>
}) {
  const [sending, setSending] = React.useState(false)
  return (
    <Dialog open={naming.open} onOpenChange={(o) => !o && !sending && onClose()}>
      <DialogContent className="sm:max-w-md">
        <KeyNameForm
          key={naming.seq}
          onSending={setSending}
          {...(naming.renaming ? { renaming: naming.renaming } : {})}
          onSave={onSave}
          onClose={onClose}
        />
      </DialogContent>
    </Dialog>
  )
}

/** Which key the name dialog is for, and whether it is open; `seq` counts the openings. */
type Naming = { seq: number; open: boolean; renaming?: Connected }

function KeyNameForm({
  renaming,
  onSave,
  onClose,
  onSending,
}: {
  renaming?: Connected
  onSending: (sending: boolean) => void
  onSave: (name: string) => Promise<string | undefined>
  onClose: () => void
}) {
  const [name, setName] = React.useState(renaming?.agent ?? '')
  const [problem, setProblem] = React.useState<string | null>(null)
  const saving = useReported<string | undefined>({
    wasnt: renaming ? "The access key wasn't renamed." : 'No access key was created.',
    done: (secret) => {
      if (secret !== undefined) return
      toast(`Renamed to ${name.trim()}`)
      onClose()
    },
  })
  const sending = saving.state === 'sending'
  React.useEffect(() => {
    onSending(sending)
    return () => onSending(false)
  }, [sending, onSending])
  const save = (event: React.FormEvent) => {
    event.preventDefault()
    const found = agentNameProblem(name)
    setProblem(found)
    if (found) return
    saving.act(() => onSave(name.trim()))
  }
  if (saving.state === 'done' && saving.result !== undefined)
    return <NewKey secret={saving.result} onClose={onClose} />
  return (
    <form onSubmit={save} noValidate>
      <DialogHeader>
        <DialogTitle>{renaming ? 'Rename the access key' : 'Create an access key'}</DialogTitle>
        <DialogDescription>
          {renaming
            ? 'The new name shows on Connected agents and in the history log, which keeps the old one too.'
            : 'Name it after what will use it, such as a weekly sales digest. It may read context and report what is missing, and never suggests. The key is shown once.'}
        </DialogDescription>
      </DialogHeader>
      <div className="mt-4 flex flex-col gap-1.5">
        <label htmlFor="key-name" className="text-sm font-medium">
          Name
        </label>
        <Input
          id="key-name"
          value={name}
          maxLength={100}
          autoComplete="off"
          aria-invalid={problem ? true : undefined}
          aria-describedby={problem ? 'key-name-problem' : undefined}
          onChange={(e) => {
            setName(e.target.value)
            if (problem) setProblem(null)
          }}
        />
        {problem && (
          <p id="key-name-problem" className="text-xs text-destructive">
            {problem}
          </p>
        )}
      </div>
      {saving.problem && (
        <p role="alert" className="mt-4 text-sm text-destructive">
          {saving.problem}
        </p>
      )}
      <DialogFooter className="mt-6">
        <DialogClose render={<Button type="button" variant="outline" disabled={sending} />}>
          Cancel
        </DialogClose>
        <Button type="submit" disabled={sending}>
          {renaming ? 'Rename' : 'Create'}
        </Button>
      </DialogFooter>
    </form>
  )
}

/** A new access key, shown once: it stays until the dialog is closed, so it can be copied. */
function NewKey({ secret, onClose }: { secret: string; onClose: () => void }) {
  const copy = () =>
    void navigator.clipboard?.writeText(secret).then(
      () => toast('Copied'),
      () => toast("Couldn't copy it. Select the key and copy it from the box."),
    )
  return (
    <>
      <DialogHeader>
        <DialogTitle>Your new access key</DialogTitle>
        <DialogDescription>Copy it now: it is shown once.</DialogDescription>
      </DialogHeader>
      <div className="mt-4 flex gap-2">
        <Input
          aria-label="Access key"
          readOnly
          value={secret}
          className="font-mono"
          onFocus={(e) => e.target.select()}
        />
        <Button type="button" variant="outline" onClick={copy}>
          Copy
        </Button>
      </div>
      <DialogFooter className="mt-6">
        <Button type="button" onClick={onClose}>
          Done
        </Button>
      </DialogFooter>
    </>
  )
}

/** Why an agent can't have a tool: an access key never suggests, and an app has what the person allowed. */
function notAllowedLine(r: Connected) {
  if (r.kind === 'key') return 'An access key names no person, so it never suggests.'
  return `${r.who.split(' ')[0]} didn't allow this when connecting it.`
}

const toolOf = (name: AgentToolName) => AGENT_TOOLS.find((t) => t.name === name)

/** A tool's state in a word beside its switch, which screen readers hear from the switch itself. */
function StateWord({ on }: { on: boolean }) {
  return (
    <span
      aria-hidden
      className={cn(
        'min-w-6 text-right text-xs',
        on ? 'font-medium text-foreground' : 'text-muted-foreground',
      )}
    >
      {on ? 'On' : 'Off'}
    </span>
  )
}

/**
 * One tool of one agent: its names, what it does or why it is off, and its state in a word with
 * the switch. An off row recedes into the fold's band; Send a draft, while on, says it sends for
 * the person, with the caution mark.
 */
function ToolRow({
  r,
  tool,
  on: switched,
  allowed,
  admin,
  workspace,
  onTool,
}: Connected['tools'][number] & {
  r: Connected
  admin: boolean
  workspace: Settings['tools']
  onTool: (tool: AgentToolName, on: boolean) => void
}) {
  const id = `agent-${r.id}-${tool}`
  const workspaceOff = workspace[tool] === false
  const on = switched && allowed && !workspaceOff
  const sends = on && tool === 'send_draft'
  const hint = !allowed
    ? notAllowedLine(r)
    : workspaceOff
      ? 'Off for every agent, in Tools and access keys.'
      : sends
        ? `Sends for ${r.who.split(' ')[0]}: the draft goes to an owner's Inbox${r.policies.length ? ', or publishes at once where it publishes without review' : ''}.`
        : toolOf(tool)?.what
  return (
    <li
      className={cn(
        'grid min-h-row-table grid-cols-(--cols-trail-auto) items-center gap-3 px-3 py-2',
        on && 'bg-background',
      )}
    >
      <span className="flex min-w-0 flex-col gap-0.5">
        <label htmlFor={id} className={cn('text-sm', !on && 'text-muted-foreground')}>
          {toolOf(tool)?.title ?? tool}{' '}
          <code className="font-mono text-xs text-muted-foreground">{tool}</code>
        </label>
        <span
          className={cn(
            'flex items-start gap-1 text-xs text-muted-foreground',
            sends && 'text-caution',
          )}
        >
          {sends && <TriangleAlertIcon aria-hidden className="mt-px size-3.5 shrink-0" />}
          {hint}
        </span>
      </span>
      {admin ? (
        <span className="flex items-center gap-2">
          <StateWord on={on} />
          <Switch
            id={id}
            checked={on}
            disabled={!allowed || workspaceOff}
            onCheckedChange={(next) => onTool(tool, next)}
            className="pointer-coarse:after:inset-y-(--touch-inset)"
          />
        </span>
      ) : (
        <span
          id={id}
          className={cn('shrink-0 text-xs', on ? 'font-medium' : 'text-muted-foreground')}
        >
          {on ? 'On' : 'Off'}
        </span>
      )}
    </li>
  )
}

/** The tools of one agent, each with its switch, who changed one, and what it sent lately: the fold under its row. */
function AgentDetails({
  r,
  admin,
  workspace,
  onTool,
  onRename,
}: {
  r: Connected
  admin: boolean
  /** Which tools are on for every agent (Tools and access keys); one switched off there is off here. */
  workspace: Settings['tools']
  onTool: (tool: AgentToolName, on: boolean) => void
  onRename: () => void
}) {
  return (
    <>
      {r.policies.length > 0 && (
        <div className="flex flex-col gap-2 border-t bg-muted/40 px-4 pt-4 text-sm md:px-5">
          <h4 className="text-xs font-medium text-muted-foreground">Publishes without review</h4>
          <ul
            className="flex flex-col gap-2"
            aria-label={`Where ${agentInSentence(r)} publishes without review`}
          >
            {r.policies.map((p) => (
              <PolicyCard key={p.id} policy={p} title={`In ${p.domainName}`} from="agents" />
            ))}
          </ul>
          <p className="text-muted-foreground">
            There, its suggestions for new, low-risk items publish at once, as the owner's decision.
            Everything else waits for an owner.
          </p>
        </div>
      )}
      <div
        className={cn(
          'grid gap-4 bg-muted/40 px-4 py-4 text-sm md:px-5 @2xl/main:grid-cols-2',
          !r.policies.length && 'border-t',
        )}
      >
        <div className="flex flex-col gap-2">
          <div className="flex items-baseline justify-between gap-3">
            <h4 className="text-xs font-medium text-muted-foreground">Tools it may call</h4>
            <span className="text-xs text-muted-foreground">{toolsCount(r, workspace)}</span>
          </div>
          <ul className="flex flex-col gap-3" aria-label={`Tools ${agentInSentence(r)} may call`}>
            {toolGroups.map((group) => {
              const tools = r.tools.filter((t) => toolOf(t.tool)?.group === group.id)
              const heading = `agent-${r.id}-${group.id}`
              return (
                tools.length > 0 && (
                  <li key={group.id} className="flex flex-col gap-1">
                    <h5 id={heading} className="text-xs text-muted-foreground">
                      {group.title}
                    </h5>
                    <ul aria-labelledby={heading} className="flex flex-col divide-y border">
                      {tools.map((t) => (
                        <ToolRow
                          key={t.tool}
                          r={r}
                          {...t}
                          admin={admin}
                          workspace={workspace}
                          onTool={onTool}
                        />
                      ))}
                    </ul>
                  </li>
                )
              )
            })}
          </ul>
          <p className="text-muted-foreground">
            {!toolsOn(r, workspace).length
              ? 'Every tool is off: it gets nothing until an admin switches one on. Disconnect ends it for good. Delete does the same for a key.'
              : r.policies.length
                ? 'It never reads comments and never sees who asked.'
                : 'It never publishes, never reads comments and never sees who asked.'}
          </p>
          {r.setBy && (
            <p className="text-xs text-muted-foreground">
              Changed by {r.setBy.name} on {r.setBy.on}.
            </p>
          )}
          {admin && r.kind === 'key' && (
            <div>
              <Button variant="outline" onClick={onRename}>
                Rename
              </Button>
            </div>
          )}
        </div>
        <div className="flex flex-col gap-2">
          <h4 className="text-xs font-medium text-muted-foreground">What it sent</h4>
          {r.kind === 'key' ? (
            <p className="text-muted-foreground">Nothing: an access key only reads and reports.</p>
          ) : r.recent.length ? (
            <>
              <p className="text-muted-foreground">
                {r.sent === 1 ? '1 suggestion' : `${r.sent} suggestions`} in the last 30 days, each
                with {r.who.split(' ')[0]}'s OK.
              </p>
              <ul className="flex flex-col gap-1.5">
                {r.recent.map((s) => (
                  <li key={s.id} className="flex min-w-0 flex-col">
                    <span className="truncate">{s.title}</span>
                    <span className="text-xs text-muted-foreground">
                      {s.on}, {SENT_STATES[s.state] ?? s.state}
                    </span>
                  </li>
                ))}
              </ul>
            </>
          ) : (
            <p className="text-muted-foreground">No suggestions yet.</p>
          )}
        </div>
      </div>
    </>
  )
}

/**
 * Publishing without review, for the workspace (FR-421): off until an admin switches it on; then
 * owners choose, per domain and per agent, which agent's low-risk new items publish without a
 * review round. Off again ends every policy at once, so it asks first while any is on.
 */
function AutoPublishSection() {
  const write = useWrite()
  const load = useQuery(autoPublishQuery())
  const [asking, setAsking] = React.useState(false)
  const state = load.data
  const setOn = (on: boolean) =>
    void write('setAutoPublish', { on }).then(
      ({ ended }) =>
        toast(
          on
            ? 'Owners can let an agent publish without review'
            : 'Publishing without review is off',
          ended
            ? {
                description: `${ended === 1 ? '1 permission' : `${ended} permissions`} turned off. Those suggestions wait for review again.`,
              }
            : undefined,
        ),
      (e: unknown) =>
        toast(on ? "Couldn't switch it on" : "Couldn't switch it off", {
          description: toApiError(e).message,
        }),
    )
  return (
    <FrameSection
      title="Publish without review"
      level={3}
      description={
        !state?.on
          ? 'Off. Every suggestion waits for an owner.'
          : state.open
            ? `On, with ${state.open === 1 ? '1 permission' : `${state.open} permissions`}. Each is in its agent's Details.`
            : 'On. No owner has let an agent publish without review yet.'
      }
      collapsible
      defaultOpen={false}
    >
      <FrameRows
        rows={[
          {
            id: 'auto-publish',
            label: (
              <label htmlFor="auto-publish">
                Let owners choose agents that publish without review
              </label>
            ),
            hint: "Low-risk new items only, as the owner's decision. Off ends every permission.",
            value: (
              <Switch
                id="auto-publish"
                checked={state?.on ?? false}
                disabled={!state}
                onCheckedChange={(on) => (!on && state?.open ? setAsking(true) : setOn(on))}
              />
            ),
          },
        ]}
      />
      <Dialog open={asking} onOpenChange={setAsking}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Turn off publishing without review?</DialogTitle>
            <DialogDescription>
              {state?.open === 1 ? 'The 1 permission' : `All ${state?.open ?? 0} permissions`} end
              at once. Their agents' suggestions wait for review again, and owners set them again
              once it is back on.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <DialogClose render={<Button variant="outline" />}>Cancel</DialogClose>
            <Button
              variant="destructive"
              onClick={() => {
                setAsking(false)
                setOn(false)
              }}
            >
              Turn off
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </FrameSection>
  )
}

/** One agent on Connected agents: its name, who it is for, what it may do, and its fold. */
function AgentRow({
  r,
  admin,
  leaving,
  onRevoke,
  workspace,
  onTool,
  onRename,
}: {
  r: Connected
  admin: boolean
  leaving: boolean
  workspace: Settings['tools']
  onRevoke: () => void
  onTool: (tool: AgentToolName, on: boolean) => void
  onRename: () => void
}) {
  const off = toolsOn(r, workspace).length === 0
  const who = r.kind === 'key' ? `Access key, made by ${r.who}` : r.who
  return (
    <li data-leaving={leaving || undefined} className="row-presence border-t first:border-t-0">
      <Collapsible>
        <div
          className={cn(
            'grid grid-cols-(--cols-around) items-center gap-x-3 px-4 py-3 md:px-5',
            r.fresh && 'bg-fresh',
          )}
        >
          {r.kind === 'key' ? (
            <span className="inline-flex size-8 shrink-0 items-center justify-center rounded-md border bg-logo-plate text-muted-foreground">
              <KeyRoundIcon className="size-4" aria-hidden />
            </span>
          ) : (
            <ToolLogo c={{ logo: logoFor(r.agent) }} />
          )}
          <div className="min-w-0">
            <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm font-medium">
              <span className="min-w-0 truncate">{agentName(r)}</span>

              {r.fresh && <span className="text-xs font-normal text-primary">New</span>}
              <Badge variant={off ? 'destructive' : 'outline'} className="font-normal">
                {toolsLine(r, workspace)}
              </Badge>
              {r.policies.length > 0 && (
                <Badge variant="secondary" className="font-normal">
                  Publishes without review
                </Badge>
              )}
            </p>
            <p className="truncate text-xs text-muted-foreground">
              {who}
              <span className="@max-xl/main:hidden">, since {r.since.replace(' 2026', '')}</span>
              <span className="@xl/main:hidden"> - {usedLine(r)}</span>
            </p>
          </div>
          <span className="flex items-center gap-1">
            <span className="mr-3 hidden text-xs text-muted-foreground first-letter:uppercase @xl/main:inline">
              {usedLine(r)}
            </span>
            {/* The fold's own toggle, drawn as the ghost button beside it. */}
            <FoldTrigger
              variant="inline"
              label="Details"
              aria-label={
                r.kind === 'key'
                  ? `Details of ${agentInSentence(r)}`
                  : `Details of ${agentInSentence(r)} for ${r.who}`
              }
              className="h-7 rounded-md px-2.5 text-sm font-medium text-muted-foreground hover:bg-muted aria-expanded:bg-muted aria-expanded:text-foreground dark:hover:bg-muted/50"
            />
            <Button
              variant="ghost"
              className="text-muted-foreground hover:text-foreground"
              onClick={onRevoke}
            >
              {r.kind === 'key' ? 'Delete' : 'Disconnect'}
            </Button>
          </span>
        </div>
        <CollapsibleContent>
          <AgentDetails
            r={r}
            admin={admin}
            workspace={workspace}
            onTool={onTool}
            onRename={onRename}
          />
        </CollapsibleContent>
      </Collapsible>
    </li>
  )
}

export function Agents() {
  const domains = useDomains()
  const domainIds = useDomainList().map((d) => d.id)
  const write = useWrite()
  const { admin } = useMe()
  const { pause, tools } = useSettings()
  const paused = pause.all
  const setPaused = (all: boolean) =>
    void write('setPause', { all }).catch((e: unknown) =>
      toast(all ? "Couldn't pause sharing" : "Couldn't let sharing go on", {
        description: toApiError(e).message,
      }),
    )
  const pauseDomain = (domain: string | null) =>
    void write('setPause', { domain }).catch((e: unknown) =>
      toast("Couldn't change what is paused", { description: toApiError(e).message }),
    )
  const setTool = (name: string, on: boolean) =>
    void write('setTool', { name, on }).catch((e: unknown) =>
      toast(`Couldn't switch ${name} ${on ? 'on' : 'off'}`, { description: toApiError(e).message }),
    )
  const [naming, setNaming] = React.useState<Naming>({ seq: 0, open: false })
  const openNaming = (renaming?: Connected) =>
    setNaming((n) => ({ seq: n.seq + 1, open: true, ...(renaming ? { renaming } : {}) }))
  const nameKey = (name: string) =>
    naming.renaming
      ? write('renameAccessKey', { id: naming.renaming.id, name }).then(() => undefined)
      : write('createAccessKey', { name }).then(({ key }) => key)
  const setAgentTool = (r: Connected, tool: AgentToolName, on: boolean) =>
    void write('setAgentTool', { id: r.id, tool, on })
      .then(() => toast(`${tool} ${on ? 'on' : 'off'} for ${agentInSentence(r)}`))
      .catch((e: unknown) =>
        toast(`Couldn't switch ${tool} ${on ? 'on' : 'off'} for ${agentInSentence(r)}`, {
          description: toApiError(e).message,
        }),
      )
  const rows = useAgentConnections()
  const [revoking, setRevoking] = React.useState<Connected>()
  const leaving = useLeavingRows()
  const { shown, more, next, showMore } = useShowMore(rows, 5, 20)
  return (
    <Frame>
      <FrameSection title="Connect an agent" description={CONNECT_LINE}>
        <ConnectAgent />
      </FrameSection>
      <FrameSection
        title="Connected agents"
        description={admin ? connectedLine(rows) : ownLine(rows)}
      >
        {rows.length > 0 && (
          <ul ref={arriveRef} className="border-t" aria-label="Connected agents">
            {shown.map((r) => (
              <AgentRow
                key={r.id}
                r={r}
                admin={admin}
                leaving={leaving.has(r.id)}
                onRevoke={() => setRevoking(r)}
                workspace={tools}
                onTool={(tool, on) => setAgentTool(r, tool, on)}
                onRename={() => openNaming(r)}
              />
            ))}
          </ul>
        )}
        {more > 0 && (
          <div className="border-t px-4 py-2 md:px-5">
            <ShowMoreButton more={more} next={next} onClick={showMore} />
          </div>
        )}
      </FrameSection>
      <RevokeDialog
        row={revoking}
        own={!admin}
        onClose={() => setRevoking(undefined)}
        onRevoke={() => {
          if (!revoking) return
          const { id, who, kind } = revoking
          const agent = agentInSentence(revoking)
          // The row goes first, then the access is ended.
          void leaveThen(id, () =>
            write('revokeAgent', { id })
              .then(() =>
                toast(
                  kind === 'key'
                    ? `Access key ${agent} deleted`
                    : admin
                      ? `${agent} for ${who} disconnected`
                      : `${agent} disconnected`,
                ),
              )
              .catch((e: unknown) =>
                toast(`Couldn't ${kind === 'key' ? 'delete' : 'disconnect'} ${agent}`, {
                  description: toApiError(e).message,
                }),
              ),
          )
          setRevoking(undefined)
        }}
      />
      <KeyNameDialog
        naming={naming}
        onClose={() => setNaming((n) => ({ ...n, open: false }))}
        onSave={nameKey}
      />
      {admin && (
        <FrameSection
          title="Pause sharing"
          level={3}
          description={
            paused
              ? 'Paused. Agents hear that context is paused, and get none.'
              : 'For an emergency: stop agents getting context.'
          }
          collapsible
          defaultOpen={false}
        >
          <FrameRows
            rows={[
              {
                id: 'all',
                label: <label htmlFor="pause-all">Pause everything</label>,
                hint: 'For an emergency. It acts at once and is logged.',
                value: <Switch id="pause-all" checked={paused} onCheckedChange={setPaused} />,
              },
              {
                id: 'domain',
                wide: true,
                label: <label htmlFor="pause-domain">Pause one domain</label>,
                hint: "Agents stop getting that domain's context; the rest goes on.",
                value: (
                  <Select
                    items={[
                      { label: 'No domain paused', value: 'none' },
                      ...domainIds.map((d) => ({ label: domains[d]?.name, value: d })),
                    ]}
                    value={pause.domain ?? 'none'}
                    onValueChange={(v) => pauseDomain(v === 'none' || !v ? null : String(v))}
                  >
                    <SelectTrigger id="pause-domain" className="w-full sm:w-52">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectGroup>
                        <SelectItem value="none">No domain paused</SelectItem>
                        {domainIds.map((d) => (
                          <SelectItem key={d} value={d}>
                            {domains[d]?.name}
                          </SelectItem>
                        ))}
                      </SelectGroup>
                    </SelectContent>
                  </Select>
                ),
              },
            ]}
          />
        </FrameSection>
      )}
      {admin && <AutoPublishSection />}
      {admin && (
        <FrameSection
          title="Tools and access keys"
          level={3}
          description={`The ${AGENT_TOOLS.length} tools agents can call, and keys for agents that can't sign in.`}
          collapsible
          defaultOpen={false}
        >
          <FrameRows
            rows={[
              ...AGENT_TOOLS.map(({ name, title, what }) => ({
                id: name,
                label: (
                  <label htmlFor={`tool-${name}`} className="text-sm">
                    {title} <code className="font-mono text-xs text-muted-foreground">{name}</code>
                  </label>
                ),
                hint: what,
                value: (
                  <span className="flex items-center gap-2">
                    <StateWord on={tools[name] ?? true} />
                    <Switch
                      id={`tool-${name}`}
                      checked={tools[name] ?? true}
                      onCheckedChange={(on) => setTool(name, on)}
                    />
                  </span>
                ),
              })),
              {
                id: 'keys',
                label: 'Access keys',
                hint: `A key is a long password for a program. Use one for a bot or a scheduled job that can't sign in. ${keysHint(rows)}`,
                value: (
                  <Button variant="outline" onClick={() => openNaming()}>
                    Create an access key
                  </Button>
                ),
              },
            ]}
          />
        </FrameSection>
      )}
    </Frame>
  )
}
