import * as React from 'react'
import { ArchiveIcon } from '@/components/icons'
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
import { useShown } from '@/lib/presence'
import {
  isVersion,
  liveVersion,
  monthOf,
  numbered,
  relativeDate,
  restorable,
  rowNote,
  rowWords,
  sentFor,
  VERB,
  versionAtRow,
  type Version,
} from '@/model/history'
import { useShowMore } from '@/hooks/use-show-more'
import { publishedUnderLine } from '@/lib/policies'
import '@/components/footnote/version-history.css'

// A history that stays small however long it gets. Up to five changes are the rail itself, under
// the heading. A longer one is a closed row (the faces of who changed it, how many changes, the
// last one) that opens to the newest five and "Show earlier" for more, so the page grows and
// nothing scrolls inside it. One line runs down the rows, past the month headings. A row says who
// and what in one line that names the field ("Jon changed the text"), with the day at the end; a
// second line only for what the first leaves out, who suggested or sent it, an owner's permission
// to publish without review, that it was undone. The newest version that changed something says
// it is what agents get now; a check never does, it confirmed the version before it.
// Given the item, a row opens the window (history-window.tsx): the item as agents read it at that
// version, a check at the version it confirmed, with Restore for owners and, for a version
// published under an owner's policy (FR-421), Undo for an owner of the domain or an admin.
// A definition's History keeps its rows' sentences and a sheet with the one field a version changed.

/** How many rows the rail shows before "Show earlier": a history this short has no closed row. */
const FIRST = 5

/** A definition's row: who and the kind's verb, or under a policy, who sent it. */
const termWords = (v: Version) =>
  v.policy && v.sentBy
    ? { who: '', what: publishedUnderLine(v.sentBy, v.who) }
    : { who: v.who.split(' ')[0]!, what: VERB[v.kind] }

/** The sentence under a definition's row: what the version changed, and what its first line leaves out. */
const termSentence = (v: Version) =>
  [v.summary, !v.policy && v.sentBy && `Sent by ${v.sentBy}.`, v.policy?.undone && 'Undone since.']
    .filter(Boolean)
    .join(' ')

function Row({
  version,
  item,
  first,
  live,
  served,
  opens,
  onOpen,
}: {
  version: Version
  /** An item's row, which names the field; else a definition's. */
  item: boolean
  /** The item's first version. */
  first: boolean
  live: boolean
  /** Agents get the live version; a driver's they don't (FR-150). */
  served: boolean
  /** The version the row opens, and its number: itself, or the one a check confirmed. */
  opens?: { v: Version; n: number }
  onOpen: (row: HTMLButtonElement) => void
}) {
  const { who, what } = item ? rowWords(version, first) : termWords(version)
  const note = item ? rowNote(version) : termSentence(version)
  const face = item && version.policy && version.sentBy ? sentFor(version.sentBy) : version.who
  return (
    <li>
      <Tooltip>
        <TooltipTrigger
          delay={300}
          render={
            <button
              type="button"
              onClick={(e) => onOpen(e.currentTarget)}
              className="flex w-full items-start gap-3 rounded-md px-2 py-2 text-left text-sm outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50 pointer-coarse:min-h-11"
            />
          }
        >
          <PersonAvatar name={face} size={20} className="shrink-0 ring-2 ring-background" />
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
            {(note || live) && (
              <span className="text-muted-foreground">
                {note}
                {note && live && ' '}
                {live && (
                  <Badge variant="secondary" className="bg-good/8 align-middle text-good">
                    {served ? 'What agents get now' : 'Published now'}
                  </Badge>
                )}
              </span>
            )}
          </span>
        </TooltipTrigger>
        <TooltipContent side="left">
          {!opens
            ? `Version ${version.v}, ${dayMonthYearLong(version.on)}`
            : opens.v === version
              ? `Version ${opens.n}, ${dayMonthYearLong(version.on)}`
              : `Opens version ${opens.n}`}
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

/** The window of a version as agents read it, loaded once a version is opened. */
const HistoryWindow = React.lazy(() => import('@/components/footnote/history-window'))

/**
 * The versions of an item, newest first. `onRestore` brings a version's words back as a draft;
 * without it, Restore only says so. With `itemId`, a row opens the item as agents read it at that
 * version; otherwise a sheet shows the one field the version changed.
 */
export function VersionHistory({
  versions,
  itemId,
  canRestore,
  onRestore,
  onUndo,
  label,
  served = true,
}: {
  versions: Version[]
  itemId?: string
  /** Whether agents get its live version: a driver's they don't yet (FR-150). */
  served?: boolean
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
  const [asked, setViewing] = React.useState<Version | null>(null)
  // Held through the exit: the sheet keeps its words while it leaves.
  const viewing = useShown(asked)
  // The window stays drawn while it closes, and opens afresh at the row pressed each time.
  const [opened, setOpened] = React.useState<{ at: Version; key: number } | null>(null)
  const [windowOpen, setWindowOpen] = React.useState(false)
  const pressed = React.useRef<HTMLButtonElement | null>(null)
  const { shown, more, next, showMore, showFewer } = useShowMore(versions, FIRST, 10)
  const latest = versions[0]
  if (!latest) return null
  const live = liveVersion(versions)
  const item = !!itemId && versions.some(isVersion)
  const numbers = new Map(numbered(versions).map((x) => [x.version, x.n]))
  const firstVersion = versions.filter(isVersion).at(-1)
  const openRow = (v: Version, row: HTMLButtonElement) => {
    pressed.current = row
    const at = item ? versionAtRow(versions, v) : undefined
    if (at) {
      setOpened((o) => ({ at, key: (o?.key ?? 0) + 1 }))
      setWindowOpen(true)
    } else setViewing(v)
  }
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
          {/* One line down the faces of every row shown, past the month headings. */}
          <div className="relative -mx-1.5">
            {shown.length > 1 && (
              <span
                aria-hidden
                className="absolute top-3 bottom-0 left-3 w-px -translate-x-1/2 bg-border"
              />
            )}
            {months.map((m) => (
              <section key={m.month} aria-label={m.month} className="relative">
                {/* A month is named only where the rows span more than one. */}
                {months.length > 1 && (
                  <h3 className="pt-2 pb-1 pl-9 text-xs text-muted-foreground">{m.month}</h3>
                )}
                <ol className="flex flex-col">
                  {m.rows.map((v) => {
                    const opens = item ? versionAtRow(versions, v) : undefined
                    return (
                      <Row
                        key={v.v}
                        version={v}
                        item={item}
                        first={v === firstVersion}
                        live={v.v === live?.v}
                        served={served}
                        {...(opens ? { opens: { v: opens, n: numbers.get(opens)! } } : {})}
                        onOpen={(row) => openRow(v, row)}
                      />
                    )
                  })}
                </ol>
              </section>
            ))}
          </div>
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
      {item && opened && (
        <React.Suspense fallback={null}>
          <HistoryWindow
            key={opened.key}
            open={windowOpen}
            onOpenChange={setWindowOpen}
            itemId={itemId}
            versions={versions}
            start={opened.at}
            returnTo={pressed}
            canRestore={canRestore}
            served={served}
            {...(onRestore ? { onRestore } : {})}
            {...(onUndo ? { onUndo } : {})}
          />
        </React.Suspense>
      )}
      <Sheet open={!!asked} onOpenChange={(o) => !o && setViewing(null)}>
        <SheetContent side="right" className="history-panel gap-0 overflow-y-auto p-0">
          {viewing && (
            <>
              <SheetHeader className="border-b">
                <SheetTitle>
                  Version {viewing.v}
                  {viewing.v === live?.v && (
                    <span className="font-normal text-muted-foreground">
                      {' '}
                      {served ? '(what agents get now)' : '(published now)'}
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
              <div className="flex flex-col gap-4 p-4">
                <FieldDiff label={viewing.field} before={viewing.before} after={viewing.after} />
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
