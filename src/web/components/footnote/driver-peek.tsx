import * as React from 'react'
import {
  ArchiveIcon,
  CircleCheckIcon,
  CircleDashedIcon,
  ClockIcon,
  PencilIcon,
  TriangleAlertIcon,
} from '@/components/icons'
import { DockFrame, PeekBar } from '@/components/dock'
import { NameWord, PeopleWords } from '@/components/footnote/name-card'
import {
  PeekAttention,
  PeekBand,
  PeekBands,
  PeekFact,
  PeekFacts,
  PeekMeaning,
  PeekTitle,
} from '@/components/footnote/peek'
import { DriverForm } from '@/components/footnote/driver-form'
import { StatusDot } from '@/components/footnote/list'
import { DriverMoves } from '@/components/footnote/driver-way'
import { Button } from '@/components/ui/button'
import { Kbd } from '@/components/ui/kbd'
import { toApiError } from '@/api/errors'
import { useWrite } from '@/api/queries'
import { canChange } from '@/lib/bulk'
import { useGlossary } from '@/lib/definitions'
import { useSaveDriver, withFields } from '@/lib/driver-save'
import { openDock } from '@/lib/dock'
import { changeQuery, href, navigate, useRoute } from '@/lib/router'
import { toast } from '@/lib/toast'
import { useDomains, useMe } from '@/lib/workspace'
import { kindIcons } from '@/components/footnote/kind-icons'
import { ownersOf } from '@/model/people'
import type { Fact } from '@/model/items'

/*
  A driver's quick view (FR-150), as compact as what is written in it: the sentence its fields
  make, its two metrics and which way, whether it is part of how the moved one is calculated, why
  people believe it, and whose claim it is. A place or dates show only when it was narrowed. Edit
  turns the panel into the same compact form Add uses (?tab=edit), and a draft of the person's own
  is published, or sent to the owner, from here as itself.
*/

export function DriverPeek({
  fact,
  session,
}: {
  fact: Fact & { moves: NonNullable<Fact['moves']> }
  /** The person's own draft as its read has it: the revision a change is saved over. */
  session?: Fact['session']
}) {
  const me = useMe()
  const domains = useDomains()
  const glossary = useGlossary()
  const write = useWrite()
  const saveDriver = useSaveDriver()
  const { query } = useRoute()
  const { moves } = fact
  const owner = canChange(fact, me, domains)
  const owners = ownersOf(fact, domains)
  const domain = domains[fact.domain]?.name ?? fact.domain
  const page = `/context/${fact.id}`
  const mine = fact.status === 'Draft' && (fact.by === me.name || !fact.by)
  const from = glossary.find(moves.from)
  const to = glossary.find(moves.to)
  const KindIcon = kindIcons.driver
  const editable = fact.status !== 'Waiting' && fact.status !== 'Archived' && (!!to || mine)
  const editing = editable && !!to && query.get('tab') === 'edit'
  const verb = owner ? 'Publish' : `Send to ${domain}`
  const [busy, setBusy] = React.useState(false)
  const edit = (on: boolean) =>
    void changeQuery({ tab: on ? 'edit' : undefined }, { replace: true })

  // A draft of the person's own is published, or sent to its domain's owners, as itself. Published,
  // it is an item with an id of its own, and the panel moves to it.
  const send = async () => {
    if (busy) return
    setBusy(true)
    try {
      const id = await saveDriver(fact, { isNew: false })
      if (id !== fact.id) openDock('context', id, undefined, { replace: true })
    } catch (error) {
      toast.error(owner ? "Couldn't publish it" : "Couldn't send it", {
        description: toApiError(error).message,
      })
    } finally {
      setBusy(false)
    }
  }

  const change = async (next: Fact) => {
    setBusy(true)
    try {
      // A draft keeps itself, over the revision it was read at; a published one gets a new version.
      if (mine) {
        if (!session) throw new Error('The draft is still loading. Try again in a moment.')
        await write('autosaveDraft', { fact: next, before: fact, revision: session.revision })
      } else {
        // A suggestion waits for the owners beside the driver as it is, which stays in the panel.
        const id = await saveDriver(next, { isNew: false })
        if (owner && id !== fact.id) {
          openDock('context', id, undefined, { replace: true })
          return
        }
      }
      edit(false)
    } catch (error) {
      toast.error(owner || mine ? "Couldn't save it" : "Couldn't send it", {
        description: toApiError(error).message,
      })
    } finally {
      setBusy(false)
    }
  }

  const place = fact.where.length ? `${fact.where.join(', ')} only` : null
  const dates = fact.valid.from || fact.valid.until ? fact.when : null
  const tag =
    'inline-flex h-5 max-w-40 shrink-0 items-center truncate rounded-md border px-1.5 text-xs text-muted-foreground'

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
        editing ? undefined : mine ? (
          <span
            className="flex items-center gap-2"
            onKeyDown={(e) => {
              if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) void send()
            }}
          >
            <Button variant="outline" disabled={!to} onClick={() => edit(true)}>
              <PencilIcon data-icon="inline-start" />
              Edit
            </Button>
            <Button onClick={() => void send()} loading={busy}>
              {verb}
              <Kbd aria-hidden className="max-sm:hidden">
                ⌘ Enter
              </Kbd>
            </Button>
          </span>
        ) : fact.status === 'Waiting' ? (
          <Button nativeButton={false} render={<a href={href(page)} />}>
            {owner && fact.by !== me.name ? 'Open to decide' : 'Open'}
          </Button>
        ) : editable ? (
          <Button onClick={() => edit(true)}>
            <PencilIcon data-icon="inline-start" />
            {owner ? 'Edit' : 'Suggest a change'}
          </Button>
        ) : undefined
      }
    >
      <PeekBands>
        <PeekBand first>
          <PeekTitle
            lead={<KindIcon aria-hidden className="size-5 shrink-0 text-muted-foreground" />}
          >
            {fact.title}
          </PeekTitle>
          {editing && to ? (
            <div className="mt-4">
              <DriverForm
                label={mine || owner ? 'Change what it says' : 'Suggest a change'}
                to={to}
                initial={{
                  ...(from ? { from } : {}),
                  way: moves.way,
                  why: fact.summary,
                  part: moves.part,
                }}
                except={fact.id}
                verb={mine || owner ? 'Save' : `Send to ${domain}`}
                busy={busy}
                onSave={(fields) => void change(withFields(fact, to.name, fields))}
                onCancel={() => edit(false)}
              />
            </div>
          ) : (
            <>
              <div className="mt-3 flex flex-wrap items-center gap-1.5">
                <DriverMoves moves={moves} />
                {moves.part && <span className={tag}>Part of how it is calculated</span>}
                {place && <span className={tag}>{place}</span>}
                {dates && <span className={tag}>{dates}</span>}
              </div>
              <PeekMeaning>
                <p>{fact.summary}</p>
              </PeekMeaning>
              {fact.status === 'Waiting' ? (
                <PeekAttention icon={ClockIcon}>
                  {fact.by ? `${fact.by} sent it.` : 'It was sent.'} An owner of {domain} decides
                  whether to publish it.
                </PeekAttention>
              ) : fact.outOfDate ? (
                <PeekAttention icon={TriangleAlertIcon}>{fact.outOfDate}</PeekAttention>
              ) : null}
            </>
          )}
        </PeekBand>
        {!editing && (
          <PeekBand label="Whose claim it is">
            <PeekFacts>
              <PeekFact
                icon={
                  fact.status === 'Draft'
                    ? CircleDashedIcon
                    : fact.status === 'Waiting'
                      ? ClockIcon
                      : fact.status === 'Archived'
                        ? ArchiveIcon
                        : CircleCheckIcon
                }
              >
                <NameWord of={{ kind: 'domain', id: fact.domain }}>{domain}</NameWord>
                {fact.status === 'Draft' ? (
                  <>
                    {' '}
                    - a draft
                    {fact.by && (
                      <>
                        {' '}
                        by <NameWord of={{ kind: 'person', name: fact.by }}>{fact.by}</NameWord>
                      </>
                    )}
                    {mine && `, only you see it until you ${owner ? 'publish' : 'send'} it`}
                  </>
                ) : fact.status === 'Archived' ? (
                  ' - archived'
                ) : (
                  <>
                    {owners.length > 0 && (
                      <>
                        {' '}
                        - owned by <PeopleWords names={owners} />
                      </>
                    )}
                    {fact.status !== 'Waiting' && fact.checkedOn && ` - checked ${fact.checkedOn}`}
                    {fact.status === 'Needs a recheck' && ', needs a recheck'}
                  </>
                )}
              </PeekFact>
            </PeekFacts>
          </PeekBand>
        )}
      </PeekBands>
    </DockFrame>
  )
}
