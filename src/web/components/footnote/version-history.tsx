import * as React from 'react'
import { ArchiveIcon, CornerUpLeftIcon } from '@/components/icons'
import { toast } from '@/lib/toast'
import { FieldDiff, PersonAvatar } from '@/components/footnote/bits'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Collapsible, CollapsibleContent } from '@/components/ui/collapsible'
import { FoldTrigger } from '@/components/footnote/fold'
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { dayMonthYearLong, weekdayDayMonthYearLong } from '@/lib/dates'
import { cn } from '@/lib/utils'
import { liveVersion, monthOf, relativeDate, restorable, VERB, type Version } from '@/model/history'
import { useShowMore } from '@/hooks/use-show-more'
import { publishedUnderLine } from '@/lib/policies'

// A history that stays small however long it gets. Up to five changes are the rail itself, under
// the heading. A longer one is a closed row (the faces of who changed it, how many changes, the
// last one) that opens to the newest five and "Show earlier" for more, so the page grows and
// nothing scrolls inside it. A row is two lines on a rail: who and what, with the day at the end,
// then the sentence of what changed; the version agents get now says so. A row's tooltip gives its
// version number and exact day; a click opens that version in a sheet, with Restore for owners.
// Given the item, the sheet compares a version agents got with any other, as the review compares
// a suggestion. A version published under an owner's policy, without a review round (FR-421),
// says so on its row and in its sheet, which has Undo for an owner of the domain or an admin.

/** How many rows the rail shows before "Show earlier": a history this short has no closed row. */
const FIRST = 5

/** What a row says of who did it: "Jon published a suggestion", or under a policy, who sent it. */
const rowWords = (v: Version) =>
  v.policy && v.sentBy
    ? { who: '', what: publishedUnderLine(v.sentBy, v.who) }
    : { who: v.who.split(' ')[0], what: VERB[v.kind] }

/** The sentence under a row: what the version changed, and what its first line leaves out. */
const rowSentence = (v: Version) =>
  [v.summary, !v.policy && v.sentBy && `Sent by ${v.sentBy}.`, v.policy?.undone && 'Undone since.']
    .filter(Boolean)
    .join(' ')

function Row({
  version,
  live,
  last,
  onOpen,
}: {
  version: Version
  live: boolean
  last: boolean
  onOpen: () => void
}) {
  const { who, what } = rowWords(version)
  return (
    <li className="relative">
      {!last && <span aria-hidden className="absolute top-8 bottom-0 ml-4 w-px bg-border" />}
      <Tooltip>
        <TooltipTrigger
          delay={300}
          render={
            <button
              type="button"
              onClick={onOpen}
              className="flex w-full items-start gap-3 rounded-md px-1.5 py-2 text-left text-sm outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50"
            />
          }
        >
          <PersonAvatar name={version.who} size={20} className="shrink-0" />
          <span className="flex min-w-0 flex-1 flex-col">
            <span className="flex items-baseline justify-between gap-2">
              <span className="min-w-0">
                {who && <span className="font-medium">{who} </span>}
                <span className="text-muted-foreground">{what}</span>
              </span>
              {/* The eye reads "12 Sept"; a screen reader gets the day in full. */}
              <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
                <span aria-hidden>{relativeDate(version.on)}</span>
                <span className="sr-only">{weekdayDayMonthYearLong(version.on)}</span>
              </span>
            </span>
            <span className="text-muted-foreground">
              {rowSentence(version)}{' '}
              {live && (
                <Badge variant="secondary" className="bg-good/8 align-middle text-good">
                  What agents get now
                </Badge>
              )}
            </span>
          </span>
        </TooltipTrigger>
        <TooltipContent side="left">
          Version {version.v}, {dayMonthYearLong(version.on)}
        </TooltipContent>
      </Tooltip>
    </li>
  )
}

/** Who changed it last and when: "edited by Jon Abara, 3 Oct". */
const lastWords = (latest: Version) =>
  `${latest.kind === 'checked' ? 'checked' : 'edited'} by ${latest.who}, ${relativeDate(latest.on)}`

/** The faces of the people who changed it, newest first, overlapping; three, then how many more. */
function Faces({ versions }: { versions: Version[] }) {
  const people = [...new Set(versions.map((v) => v.who))]
  return (
    <span aria-hidden className="flex shrink-0 items-center">
      {people.slice(0, 3).map((name, i) => (
        <PersonAvatar
          key={name}
          name={name}
          size={20}
          className={cn('ring-2 ring-background', i > 0 && '-ml-0.5')}
        />
      ))}
      {people.length > 3 && (
        <span className="ml-1.5 text-xs text-muted-foreground tabular-nums">
          +{people.length - 3}
        </span>
      )}
    </span>
  )
}

/** The comparison of two versions, loaded once a version is opened. */
const HistoryComparison = React.lazy(() => import('@/components/footnote/history-comparison'))

/**
 * The versions of an item, newest first. `current` says which one agents get. `onRestore` brings
 * a version's words back as a draft; without it, Restore only says so. With `itemId`, a version
 * agents got is compared with another; otherwise the sheet shows the one field it changed.
 */
export function VersionHistory({
  versions,
  itemId,
  canRestore,
  onRestore,
  onUndo,
  label,
}: {
  versions: Version[]
  itemId?: string
  canRestore: boolean
  onRestore?: (version: Version) => Promise<unknown>
  /** Takes back a publish made under an owner's policy, by its token (FR-421, FR-227). */
  onUndo?: (token: string) => Promise<unknown>
  /**
   * A row of its own, as on a definition's page: the label, and the line in its place as the
   * summary while it is closed.
   */
  label?: string
}) {
  const [open, setOpen] = React.useState(false)
  const [viewing, setViewing] = React.useState<Version | null>(null)
  const { shown, more, next, showMore, showFewer } = useShowMore(versions, FIRST, 10)
  const latest = versions[0]
  if (!latest) return null
  const live = liveVersion(versions)
  // A short history is the rail itself; a longer one, and a definition's History row, folds.
  const folds = !!label || versions.length > FIRST
  const count = `${versions.length} ${versions.length === 1 ? 'change' : 'changes'}`

  // Shown rows by month, in order: "October 2026", then the rows of that month.
  const months = shown.reduce<{ month: string; rows: Version[] }[]>((acc, v) => {
    const month = monthOf(v.on)
    const last = acc[acc.length - 1]
    if (last?.month === month) last.rows.push(v)
    else acc.push({ month, rows: [v] })
    return acc
  }, [])

  return (
    <Collapsible
      open={open || !folds}
      onOpenChange={setOpen}
      render={<div className="flex flex-col" />}
    >
      {label ? (
        <FoldTrigger
          label={label}
          summary={`${count} - last ${lastWords(latest)}`}
          className="-mx-2 w-auto rounded-md px-2"
        />
      ) : (
        folds && (
          // The closed row says who, how many and the last one, in two lines that wrap rather than
          // cut the date; opened, only the count stays.
          <FoldTrigger
            lead={<Faces versions={versions} />}
            label={
              <span className="flex flex-col">
                <span className="tabular-nums">{count}</span>
                {!open && (
                  <span className="font-normal text-pretty text-muted-foreground">
                    Last {lastWords(latest)}
                  </span>
                )}
              </span>
            }
            className="-mx-2 w-auto gap-3 rounded-md px-2"
          />
        )
      )}
      <CollapsibleContent>
        <div className={cn('flex flex-col', folds && 'mt-1')}>
          {months.map((m) => (
            <section key={m.month} aria-label={m.month}>
              {/* A month is named only where the rows span more than one. */}
              {months.length > 1 && (
                <h3 className="px-1.5 pt-2 pb-1 text-xs text-muted-foreground">{m.month}</h3>
              )}
              <ol className="-mx-1.5 flex flex-col">
                {m.rows.map((v, i) => (
                  <Row
                    key={v.v}
                    version={v}
                    live={v.v === live?.v}
                    last={i === m.rows.length - 1}
                    onOpen={() => setViewing(v)}
                  />
                ))}
              </ol>
            </section>
          ))}
          {(more > 0 || showFewer) && (
            <div className="mt-1 flex items-center gap-2">
              {more > 0 && (
                <Button variant="ghost" className="-ml-3" onClick={showMore}>
                  Show {next} earlier
                  <span className="text-muted-foreground tabular-nums">({more} more)</span>
                </Button>
              )}
              {showFewer && (
                <Button variant="ghost" className="text-muted-foreground" onClick={showFewer}>
                  Show fewer
                </Button>
              )}
            </div>
          )}
        </div>
      </CollapsibleContent>
      <Sheet open={!!viewing} onOpenChange={(o) => !o && setViewing(null)}>
        <SheetContent side="right" className="w-history-panel gap-0 overflow-y-auto p-0">
          {viewing && (
            <>
              <SheetHeader className="border-b">
                <SheetTitle>
                  Version {viewing.v}
                  {viewing.v === live?.v && (
                    <span className="font-normal text-muted-foreground">
                      {' '}
                      (what agents get now)
                    </span>
                  )}
                </SheetTitle>
                <SheetDescription>
                  {viewing.policy && viewing.sentBy ? (
                    <>
                      {publishedUnderLine(viewing.sentBy, viewing.who)}, {relativeDate(viewing.on)}.
                      Nobody reviewed it first: it was {viewing.who}'s decision, made in advance.
                      {viewing.policy.undone && ' It was undone since.'}
                    </>
                  ) : (
                    <>
                      {viewing.who} {VERB[viewing.kind]}, {relativeDate(viewing.on)}.
                      {viewing.sentBy && ` Sent by ${viewing.sentBy}.`} {viewing.summary}
                    </>
                  )}
                </SheetDescription>
              </SheetHeader>
              <div className="@container flex flex-col gap-4 p-4">
                {itemId && viewing.comparable ? (
                  <React.Suspense fallback={<div className="h-40" />}>
                    <HistoryComparison itemId={itemId} versions={versions} viewing={viewing} />
                  </React.Suspense>
                ) : (
                  <FieldDiff label={viewing.field} before={viewing.before} after={viewing.after} />
                )}
                {viewing.policy?.undo && onUndo && (
                  <div className="flex flex-col gap-1.5">
                    <Button
                      variant="outline"
                      className="w-fit"
                      onClick={() => {
                        const token = viewing.policy!.undo!
                        setViewing(null)
                        void onUndo(token).then(
                          () =>
                            toast('Publish undone', {
                              description:
                                'Agents stop getting it. The suggestion waits for review.',
                            }),
                          (e: unknown) =>
                            toast("Couldn't undo it", {
                              description:
                                e instanceof Error ? e.message : 'Nothing changed. Try again.',
                            }),
                        )
                      }}
                    >
                      <CornerUpLeftIcon data-icon="inline-start" />
                      Undo this publish
                    </Button>
                    <span className="text-xs text-muted-foreground">
                      Agents stop getting it, and the suggestion waits for an owner.
                    </span>
                  </div>
                )}
                {canRestore && viewing.v !== latest.v && restorable(viewing) && (
                  <Button
                    variant="outline"
                    className="w-fit"
                    onClick={() => {
                      const restored = viewing
                      setViewing(null)
                      void Promise.resolve(onRestore?.(restored)).then(
                        () =>
                          toast(`Version ${restored.v} restored as a draft`, {
                            description: 'Publish it to make it what agents get.',
                          }),
                        () =>
                          toast(`Couldn't restore version ${restored.v}`, {
                            description: 'Nothing changed. Try again in a moment.',
                          }),
                      )
                    }}
                  >
                    <ArchiveIcon data-icon="inline-start" />
                    Restore as a draft
                  </Button>
                )}
              </div>
            </>
          )}
        </SheetContent>
      </Sheet>
      <span className="sr-only" aria-live="polite">
        {folds && open ? `${shown.length} of ${versions.length} versions shown` : ''}
      </span>
    </Collapsible>
  )
}
