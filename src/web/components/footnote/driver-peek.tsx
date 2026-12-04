import * as React from 'react'
import { CircleDashedIcon, ClockIcon, PencilIcon, TriangleAlertIcon } from '@/components/icons'
import { DockFrame, PeekBar } from '@/components/dock'
import { NameWord, PeopleWords } from '@/components/footnote/name-card'
import {
  PeekAttention,
  PeekBand,
  PeekBands,
  PeekMeaning,
  PeekTitle,
} from '@/components/footnote/peek'
import { TypeTile } from '@/components/footnote/definition'
import { StatusDot } from '@/components/footnote/list'
import { WayMark } from '@/components/footnote/driver-way'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Kbd } from '@/components/ui/kbd'
import { toApiError } from '@/api/errors'
import { useWrite } from '@/api/queries'
import { planFacts, publishParts, missingSource } from '@/lib/bulk'
import { listIndex, useGlossary } from '@/lib/definitions'
import { openDock } from '@/lib/dock'
import { movedBy, shownDriver } from '@/lib/driver-tree'
import { sourceProblem } from '@/lib/editor-problems'
import { href, navigate } from '@/lib/router'
import { toast } from '@/lib/toast'
import { today } from '@/lib/today'
import { useUndo } from '@/lib/undo'
import { cn } from '@/lib/utils'
import { useDomains, useFacts, useMe } from '@/lib/workspace'
import { kindIcons } from '@/components/footnote/kind-icons'
import { ownersOf } from '@/model/people'
import { dateLabel } from '@/model/validity'
import type { Fact } from '@/model/items'

/*
  A driver's quick view (FR-150): the sentence its fields make, why people believe it, and its
  fields in a short table: which metric moves which and which way, what else that metric moves, how
  it is known, where and when it holds, its source, who owns it and its check date. A draft of the
  person's own takes its source here and is published, or sent to the owner, with Undo. Then what is
  written about the metric that moves it. No agent gets a driver yet, and the panel says so.
*/

export function DriverPeek({
  fact,
  session,
}: {
  fact: Fact & { moves: NonNullable<Fact['moves']> }
  /** The person's own draft as its read has it: the revision a source is saved over. */
  session?: Fact['session']
}) {
  const me = useMe()
  const domains = useDomains()
  const facts = useFacts()
  const glossary = useGlossary()
  const write = useWrite()
  const undo = useUndo()
  const { moves } = fact
  const owner = me.owns.includes(fact.domain) || me.admin
  const owners = ownersOf(fact, domains)
  const domain = domains[fact.domain]?.name ?? fact.domain
  const page = `/context/${fact.id}`
  const mine = fact.status === 'Draft' && (fact.by === me.name || !fact.by)
  const from = glossary.find(moves.from)
  const to = glossary.find(moves.to)
  const index = React.useMemo(() => listIndex(glossary.all, facts), [glossary, facts])
  const written = from ? index.contextAbout(from) : []
  const also = movedBy(moves.from, facts.filter(shownDriver)).filter(
    (d) => d.id !== fact.id && d.moves.to.toLowerCase() !== moves.to.toLowerCase(),
  )
  const KindIcon = kindIcons.driver

  // A draft's source, typed here: a link and the sentence copied from it (FR-116).
  const [source, setSource] = React.useState(fact.source)
  const [quote, setQuote] = React.useState(fact.quote)
  const [busy, setBusy] = React.useState(false)
  const withSource = { ...fact, source: source.trim(), quote: quote.trim() }
  const problem = sourceProblem(withSource.source)
  const lacking = missingSource(withSource)
  const sends = !owner
  const verb = sends ? 'Send to the owner' : 'Publish'
  // The draft's own read brings the revision its source is saved over.
  const hold = lacking.length
    ? `Add ${lacking.join(' and ')} first.`
    : problem
      ? 'Fix the link first.'
      : !session
        ? 'Wait a moment: the draft is still loading.'
        : ''

  const go = async () => {
    if (hold || busy) return
    setBusy(true)
    try {
      // The source is kept on the draft first, over the revision it was read at; then the draft is
      // published as it is, or sent to its domain's owners, as one row of Context's Publish.
      if (!session) return
      await write('autosaveDraft', { fact: withSource, before: fact, revision: session.revision })
      const who = { name: me.name, admin: me.admin }
      const plan = planFacts('publish', [withSource], who, domains)
      if (!plan.act.length) throw new Error(plan.skipped[0]!.reason)
      const parts = publishParts(plan, who, domains, dateLabel(today()))
      const result = await write('applyBulk', {
        action: 'publish',
        patches: parts.patches,
        remove: [],
        ...(parts.suggest.length ? { suggest: parts.suggest } : {}),
        entry: {
          id: `log-driver-${fact.id}`,
          on: today(),
          who: me.name,
          what: 'published',
          summary: 'Published from what moves a metric.',
          items: [{ id: fact.id, title: fact.title, domain: fact.domain }],
        },
      })
      if (!result.done.includes(fact.id))
        throw new Error(result.skipped?.[0]?.reason ?? "It couldn't be published. Try again.")
      const sent = parts.suggest.length > 0
      undo.offer(sent ? `Sent to the owners of ${parts.to}` : 'Published', result.undo, {
        description: sent
          ? 'It is published once an owner decides.'
          : 'People read it on both metrics. Agents don’t get drivers yet.',
      })
    } catch (error) {
      toast.error(sends ? "Couldn't send it" : "Couldn't publish it", {
        description: toApiError(error).message,
      })
    } finally {
      setBusy(false)
    }
  }

  return (
    <DockFrame
      title="Driver"
      quietTitle
      actions={
        <PeekBar onExpand={() => navigate(page)}>
          <StatusDot status={fact.status} label className="mr-1 text-xs max-sm:hidden" />
        </PeekBar>
      }
      footer={
        mine ? (
          <Button
            onClick={() => void go()}
            disabled={!!hold}
            loading={busy}
            title={hold || undefined}
          >
            {verb}
            <Kbd aria-hidden className="max-sm:hidden">
              ⌘ Enter
            </Kbd>
          </Button>
        ) : fact.status === 'Waiting' ? (
          <Button nativeButton={false} render={<a href={href(page)} />}>
            {owner && fact.by !== me.name ? 'Open to decide' : 'Open'}
          </Button>
        ) : (
          <Button
            variant="outline"
            nativeButton={false}
            render={<a href={href(`${page}/${owner ? 'edit' : 'suggest'}`)} />}
          >
            <PencilIcon data-icon="inline-start" />
            {owner ? 'Edit' : 'Suggest a change'}
          </Button>
        )
      }
    >
      <PeekBands>
        <PeekBand first>
          <PeekTitle
            lead={<KindIcon aria-hidden className="size-5 shrink-0 text-muted-foreground" />}
          >
            {fact.title}
          </PeekTitle>
          <PeekMeaning>
            <p>{fact.summary}</p>
          </PeekMeaning>
          {fact.status === 'Waiting' ? (
            <PeekAttention icon={ClockIcon}>
              {fact.by ? `${fact.by} sent it.` : 'It was sent.'} An owner of {domain} decides
              whether to publish it.
            </PeekAttention>
          ) : fact.status === 'Draft' ? (
            // A draft asks for nothing but its source: a quiet line, never a warning.
            <p className="mt-4 flex items-start gap-2 text-sm text-muted-foreground">
              <CircleDashedIcon aria-hidden className="mt-0.5 size-4 shrink-0" />
              {mine
                ? `A draft of yours: only you see it. Add its source, then ${sends ? `send it to the owner of ${domain}` : 'publish it'}.`
                : `A draft by ${fact.by}: only they see it until it is sent.`}
            </p>
          ) : fact.outOfDate ? (
            <PeekAttention icon={TriangleAlertIcon}>{fact.outOfDate}</PeekAttention>
          ) : null}
        </PeekBand>
        <PeekBand label="What it says">
          <dl
            className="grid grid-cols-(--cols-lead-30) gap-x-3 gap-y-3 text-sm sm:grid-cols-(--cols-lead-36)"
            onKeyDown={(e) => {
              if (e.key === 'Enter' && (e.metaKey || e.ctrlKey) && mine) {
                e.preventDefault()
                void go()
              }
            }}
          >
            <Field label="Moves">
              <span className="flex min-w-0 flex-wrap items-center gap-1.5">
                <MetricChip name={moves.from} d={from} />
                <WayMark way={moves.way} />
                <MetricChip name={moves.to} d={to} />
              </span>
            </Field>
            {also.length > 0 && (
              <Field label="It also moves">
                <span className="flex min-w-0 flex-wrap items-center gap-1.5">
                  {also.map((d) => (
                    <MetricChip key={d.id} name={d.moves.to} d={glossary.find(d.moves.to)} />
                  ))}
                </span>
              </Field>
            )}
            <Field label="How we know">
              {moves.part ? 'Part of how it is calculated' : 'Believed'}
            </Field>
            <Field label="Where">
              {fact.where.length ? `${fact.where.join(', ')} only` : 'Every market'}
            </Field>
            <Field label="When">{fact.valid.from || fact.valid.until ? fact.when : 'Always'}</Field>
            <Field label="Source">
              {mine ? (
                <span className="flex flex-col gap-2">
                  <Input
                    // A draft just added opens here, ready for its source.
                    autoFocus={!fact.source}
                    value={source}
                    onChange={(e) => setSource(e.target.value)}
                    placeholder="https://"
                    aria-label="A link to the source"
                    aria-invalid={!!source.trim() && !!problem}
                  />
                  <Input
                    value={quote}
                    onChange={(e) => setQuote(e.target.value)}
                    placeholder="A sentence copied from it"
                    aria-label="A sentence copied from the source"
                  />
                  {source.trim() && problem && (
                    <span className="text-xs text-destructive">{problem}</span>
                  )}
                </span>
              ) : fact.said ? (
                fact.said
              ) : fact.source ? (
                <a
                  href={fact.source}
                  target="_blank"
                  rel="noreferrer"
                  className="font-medium break-all text-primary underline-offset-4 hover:underline"
                >
                  {fact.source.replace(/^https?:\/\//, '')}
                  <span className="sr-only"> (opens in a new tab)</span>
                </a>
              ) : (
                <span className="text-muted-foreground">None yet</span>
              )}
            </Field>
            <Field label="Owner">
              <span>
                <NameWord of={{ kind: 'domain', id: fact.domain }}>{domain}</NameWord>
                {owners.length > 0 && (
                  <>
                    , <PeopleWords names={owners} />
                  </>
                )}
                {fact.by && <span className="text-muted-foreground">. Written by {fact.by}</span>}
              </span>
            </Field>
            <Field label="Check by">
              {fact.checkBy ? dateLabel(fact.checkBy) : 'In 90 days'}
              <span className="text-muted-foreground">. A driver always has a check date</span>
            </Field>
            {fact.dontConclude && <Field label="Don't conclude">{fact.dontConclude}</Field>}
          </dl>
          <p className="mt-4 text-xs text-muted-foreground">
            Agents don&apos;t get drivers yet. People read it on both metrics and in Context.
          </p>
        </PeekBand>
        <PeekBand label={`Written about ${moves.from}`}>
          <h3 className="mb-2 text-sm font-medium">
            Written about {moves.from}{' '}
            <span className="text-muted-foreground tabular-nums">{written.length}</span>
          </h3>
          {written.length ? (
            <ul className="flex flex-col">
              {written.slice(0, 5).map((f) => {
                const Icon = kindIcons[f.kind]
                return (
                  <li key={f.id}>
                    <a
                      href={href(`/context/${f.id}`)}
                      onClick={(e) => {
                        if (e.metaKey || e.ctrlKey || e.shiftKey) return
                        e.preventDefault()
                        openDock('context', f.id, undefined, { trail: true })
                      }}
                      className="-mx-2 flex min-w-0 items-start gap-2 rounded-md px-2 py-1.5 text-sm outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50"
                    >
                      <Icon aria-hidden className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
                      <span className="min-w-0">
                        <span className="block truncate">{f.title}</span>
                        {f.where.length > 0 && (
                          <span className="block truncate text-xs text-muted-foreground">
                            {f.where.join(', ')}
                          </span>
                        )}
                      </span>
                    </a>
                  </li>
                )
              })}
            </ul>
          ) : (
            <p className="text-sm text-muted-foreground">Nothing is published about it yet.</p>
          )}
        </PeekBand>
      </PeekBands>
    </DockFrame>
  )
}

/** One row of the driver's fields: its label beside the first line of what wraps. */
function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <>
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="min-w-0">{children}</dd>
    </>
  )
}

/** A metric a driver names, which opens it in the panel when Definitions lists it. */
function MetricChip({
  name,
  d,
}: {
  name: string
  d: ReturnType<ReturnType<typeof useGlossary>['find']>
}) {
  const chip =
    'inline-flex h-6 max-w-full min-w-0 items-center gap-1 rounded-md border px-1.5 text-xs'
  if (!d)
    return (
      <span className={cn(chip, 'border-dashed text-muted-foreground')}>
        <span className="truncate">{name}</span>
      </span>
    )
  return (
    <a
      href={href(`/definitions/${encodeURIComponent(d.name)}`)}
      onClick={(e) => {
        if (e.metaKey || e.ctrlKey || e.shiftKey) return
        e.preventDefault()
        openDock('def', d.name, undefined, { trail: true })
      }}
      className={cn(
        chip,
        'font-medium outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50',
      )}
    >
      <TypeTile d={d} className="size-4" />
      <span className="truncate">{d.name}</span>
    </a>
  )
}
