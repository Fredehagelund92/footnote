import * as React from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import {
  ArchiveIcon,
  ArrowLeftIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  CircleCheckIcon,
  CornerUpLeftIcon,
  ExternalLinkIcon,
  UserRoundIcon,
  XIcon,
} from '@/components/icons'
import { toast } from '@/lib/toast'
import { PersonAvatar } from '@/components/footnote/bits'
import { MentionText } from '@/components/footnote/mention-chip'
import { NameScopeProvider, NameWord, PeopleWords } from '@/components/footnote/name-card'
import { ContextText } from '@/components/footnote/context-text'
import { MarkedWords, SourcePassages } from '@/components/footnote/source-text'
import { Marked } from '@/components/footnote/source-review'
import { PeekFact, PeekFacts } from '@/components/footnote/peek'
import { prose } from '@/components/footnote/doc'
import { Loadable } from '@/components/footnote/load-state'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog'
import { Skeleton } from '@/components/ui/skeleton'
import { Switch } from '@/components/ui/switch'
import { versionPairQuery } from '@/api/queries'
import { useIsMobile } from '@/hooks/use-mobile'
import { dayMonth, dayMonthYear } from '@/lib/dates'
import { cn } from '@/lib/utils'
import { useDomains } from '@/lib/workspace'
import { sequenceDiff } from '@domain/sequence-diff'
import {
  changedWords,
  isVersion,
  lastCheckOf,
  liveVersion,
  monthOf,
  numbered,
  originOf,
  periodOf,
  restorable,
  rowWords,
  sentFor,
  type Version,
} from '@/model/history'
import type { FieldSide } from '@/model/review'
import { whenLabel } from '@/model/validity'
import '@/components/footnote/history-window.css'

// A version of an item as agents read it, the way Notion shows a page's history: a window over the
// page with the whole item drawn by the page's own parts on the left and the versions on the right,
// newest first, the checks and conflict marks between them as quiet lines. The arrow keys move
// through the versions. A line on top says when agents read it. Show changes, on unless it is the
// first version, marks what that version changed: words gone struck through, words come
// underlined, a changed line barred. On a phone the window is the whole screen, with Earlier and
// Later at the bottom in place of the list.
// It reads nothing new: a version and the one before it are the pair History always read
// (versionPairQuery). Its own module, so the item page loads it only once a version is opened.

/** Mentions whole, then words, spaces and single marks, as the review's word difference splits them. */
const tokens = (s: string) => s.match(/\[@ [^\]]*\]|[\p{L}\p{N}]+|\s+|[^\p{L}\p{N}\s]/gu) ?? []

type Run = { text: string; mark?: 'before' | 'after' }

/** One text with the words that went and the words that came, in reading order, in runs. */
function merged(before: string, after: string): Run[] {
  const [a, b] = [tokens(before), tokens(after)]
  const runs: Run[] = []
  const push = (text: string, mark?: Run['mark']) => {
    const last = runs.at(-1)
    if (last && last.mark === mark) last.text += text
    else runs.push({ text, ...(mark ? { mark } : {}) })
  }
  for (const op of sequenceDiff(a, b, (x, y) => x === y))
    if (op.op === 'same') push(b[op.b]!)
    else if (op.op === 'del') push(a[op.a]!, 'before')
    else push(b[op.b]!, 'after')
  // A space between two changed runs of one kind joins them, as the review's marks do.
  return runs.flatMap((r, i) =>
    !r.mark && !r.text.trim() && runs[i - 1]?.mark && runs[i - 1]?.mark === runs[i + 1]?.mark
      ? [{ text: r.text, mark: runs[i - 1]!.mark }]
      : [r],
  )
}

/** Words with what changed marked, or the words alone; mentions as chips. */
function Changed({ before, after }: { before?: string; after: string }) {
  if (before === undefined || before === after) return <MentionText text={after} />
  return merged(before, after).map((r, i) =>
    r.mark && r.text.trim() ? (
      <Marked key={i} side={r.mark}>
        <MentionText text={r.text} />
      </Marked>
    ) : (
      <MentionText key={i} text={r.text} />
    ),
  )
}

/** A line of the item a version changed: barred at its left edge, beside the words. */
const barred = (changed: boolean) => cn(changed && 'history-changed')

type Block = { shape: 'p' | 'li' | 'quote'; text: string }

/** Stored text as the page reads it: paragraphs, list items and quotes. */
const blocksOf = (text: string): Block[] =>
  text
    .split('\n\n')
    .flatMap((para): Block[] =>
      /^(- |\d\. )/.test(para)
        ? para.split('\n').map((li) => ({ shape: 'li', text: li.replace(/^(- |\d\. )/, '') }))
        : para.startsWith('> ')
          ? [{ shape: 'quote', text: para.replace(/^> ?/gm, '') }]
          : [{ shape: 'p', text: para }],
    )

/**
 * The text of a version marked against the one before it: a passage that stays reads as the page
 * draws it, one reworded marks its changed words, one gone is struck through whole and one new
 * underlined whole.
 */
function MarkedText({ before, after }: { before: string; after: string }) {
  const [a, b] = [blocksOf(before), blocksOf(after)]
  const shown: { shape: Block['shape']; node: React.ReactNode }[] = []
  let gone: Block[] = []
  const flush = () => {
    for (const x of gone)
      shown.push({
        shape: x.shape,
        node: (
          <Marked side="before">
            <MentionText text={x.text} />
          </Marked>
        ),
      })
    gone = []
  }
  for (const op of sequenceDiff(a, b, (x, y) => x.shape === y.shape && x.text === y.text)) {
    if (op.op === 'del') {
      gone.push(a[op.a]!)
      continue
    }
    const block = b[op.b]!
    if (op.op === 'same') {
      flush()
      shown.push({
        shape: block.shape,
        node: (
          <MarkedWords text={block.text} code="text-sm" words={(t) => <MentionText text={t} />} />
        ),
      })
      continue
    }
    // A passage that came: the one that went just before it, reworded, else new whole.
    const was = gone.shift()
    flush()
    shown.push({
      shape: block.shape,
      node: was ? (
        <Changed before={was.text} after={block.text} />
      ) : (
        <Marked side="after">
          <MentionText text={block.text} />
        </Marked>
      ),
    })
  }
  flush()
  // Items of a list in a row are one list.
  const groups = shown.reduce<(typeof shown)[]>((acc, x) => {
    const last = acc.at(-1)
    if (x.shape === 'li' && last?.[0]?.shape === 'li') last.push(x)
    else acc.push([x])
    return acc
  }, [])
  return groups.map((g, i) =>
    g[0]!.shape === 'li' ? (
      <ul key={i} className="ml-6 list-disc space-y-1.5 marker:text-muted-foreground">
        {g.map((x, j) => (
          <li key={j}>{x.node}</li>
        ))}
      </ul>
    ) : g[0]!.shape === 'quote' ? (
      <blockquote key={i} className="border-l-2 pl-4 text-muted-foreground">
        {g[0]!.node}
      </blockquote>
    ) : (
      <p key={i}>{g[0]!.node}</p>
    ),
  )
}

/** "Event - Orders, Norway - From 4 Aug 2026, still going on", as the page's Details row says it. */
const detailsOf = (f: FieldSide) =>
  [f.kind, f.scope.join(', ') || 'Read from the text', whenLabel(f.validity)].join(' - ')

/**
 * A version of an item as the page draws it, read-only: the title, the text with its mentions, the
 * quote, who owns it and when it was checked, the link, Details and Don't conclude. Given the
 * version before it, what changed is marked.
 */
function VersionDocument({
  now,
  was,
  checked,
}: {
  now: { fields: FieldSide; text: string }
  was?: { fields: FieldSide; text: string }
  checked: string
}) {
  const domains = useDomains()
  const f = now.fields
  const b = was?.fields
  const source = f.sources[0]
  const sourceWas = b?.sources[0]
  const quote = source?.url !== null ? (source?.quote ?? '') : ''
  const quoteWas = sourceWas?.url !== null ? (sourceWas?.quote ?? '') : ''
  const said = source?.url === null ? (source.quote ?? '') : ''
  const url = source?.url ?? ''
  // The page names the domain's owners unless the item has its own.
  const domain = Object.values(domains).find((d) => d.name === f.domain)
  const owners =
    domain && (f.owner === 'Not set' || domain.owners.includes(f.owner)) ? domain.owners : [f.owner]
  const [first, ...rest] = now.text.split('\n\n')
  return (
    <div data-slot="item-document">
      <div className="mb-5 sm:mb-6">
        <h3
          className={cn(
            'text-2xl leading-tight font-bold tracking-tight text-balance sm:text-3xl',
            barred(!!b && b.title !== f.title),
          )}
        >
          <Changed before={b?.title} after={f.title} />
        </h3>
      </div>
      <div className={cn('flex flex-col gap-3 text-base leading-7 text-pretty', prose)}>
        {was && was.text !== now.text ? (
          <MarkedText before={was.text} after={now.text} />
        ) : (
          <>
            <p>
              <MentionText text={first ?? ''} />
            </p>
            {rest.length > 0 && <ContextText text={rest.join('\n\n')} />}
          </>
        )}
        {(quote || (b && quoteWas)) && (
          <blockquote
            className={cn(
              'mt-2 border-l-2 pl-4 text-muted-foreground',
              barred(!!b && quoteWas !== quote),
            )}
          >
            {b && quoteWas !== quote ? (
              <Changed before={quoteWas} after={quote} />
            ) : (
              <SourcePassages text={quote} code="text-sm" />
            )}
          </blockquote>
        )}
      </div>
      <div className="mt-6 flex flex-col gap-3 border-t pt-4 text-sm">
        <PeekFacts>
          <PeekFact icon={CircleCheckIcon}>
            {domain ? (
              <NameWord of={{ kind: 'domain', id: domain.id }}>{f.domain}</NameWord>
            ) : (
              <b>{f.domain}</b>
            )}{' '}
            - owned by <PeopleWords names={owners} /> - checked {checked}
          </PeekFact>
          {said && (
            <PeekFact icon={UserRoundIcon}>
              <b>{said}</b> - no link
            </PeekFact>
          )}
          {url && (
            <div className={barred(!!b && (sourceWas?.url ?? '') !== url)}>
              <PeekFact icon={ExternalLinkIcon}>
                <span className="font-medium break-all text-primary">
                  <Changed
                    before={b ? (sourceWas?.url ?? '').replace('https://', '') : undefined}
                    after={url.replace('https://', '')}
                  />
                </span>
              </PeekFact>
            </div>
          )}
        </PeekFacts>
        <p className={cn('mt-1 leading-6', barred(!!b && detailsOf(b) !== detailsOf(f)))}>
          <span className="font-medium">Details</span>{' '}
          <span className="text-muted-foreground">
            <Changed before={b && detailsOf(b)} after={detailsOf(f)} />
          </span>
        </p>
        {(f.dontConclude || b?.dontConclude) && (
          <p className={cn('leading-6', barred(!!b && b.dontConclude !== f.dontConclude))}>
            <span className="font-medium">Don't conclude</span>{' '}
            <span className="text-muted-foreground">
              <Changed before={b?.dontConclude} after={f.dontConclude} />
            </span>
          </p>
        )}
      </div>
    </div>
  )
}

/** Who a version is by, as its header names them: the agent, for a publish under a policy. */
const authorOf = (v: Version) => (v.policy && v.sentBy ? v.sentBy : v.who)

/** The face for a version: the person, or the person an agent sent it for. */
const faceOf = (v: Version) => (v.policy && v.sentBy ? sentFor(v.sentBy) : v.who)

/** A line between the versions in the list: what happened that made no version of its own. */
function quietLine(rows: Version[]): { text: string; caution?: boolean } {
  const v = rows[0]!
  if (v.kind === 'checked')
    return {
      text:
        rows.length === 1
          ? `Checked by ${v.who.split(' ')[0]}, ${dayMonth(v.on)}`
          : `Checked ${rows.length} times, last ${dayMonth(v.on)}`,
    }
  if (v.kind === 'conflict') {
    const what = rowWords(v, false).what
    return {
      text: `${what.charAt(0).toUpperCase()}${what.slice(1)}, ${dayMonth(v.on)}`,
      caution: true,
    }
  }
  const what = rowWords(v, false).what
  return { text: `${v.who.split(' ')[0]} ${what}, ${dayMonth(v.on)}` }
}

type Entry =
  | { month?: string; kind: 'version'; version: Version; n: number }
  | { month?: string; kind: 'quiet'; rows: Version[] }

/** The list beside the item: the versions, newest first, with what came between them folded. */
function entriesOf(versions: readonly Version[]): Entry[] {
  const numbers = new Map(numbered(versions).map((x) => [x.version.v, x.n]))
  const out: Entry[] = []
  let month = ''
  for (const v of versions) {
    const last = out.at(-1)
    if (v.kind === 'checked' && last?.kind === 'quiet' && last.rows[0]!.kind === 'checked') {
      last.rows.push(v)
      continue
    }
    const m = monthOf(v.on)
    const head = m !== month ? { month: m } : {}
    month = m
    out.push(
      isVersion(v)
        ? { ...head, kind: 'version', version: v, n: numbers.get(v.v)! }
        : { ...head, kind: 'quiet', rows: [v] },
    )
  }
  return out
}

export default function HistoryWindow({
  open,
  onOpenChange,
  itemId,
  versions,
  start,
  returnTo,
  canRestore,
  served,
  onRestore,
  onUndo,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  itemId: string
  /** Whether agents get its live version: a driver's they don't yet (FR-150). */
  served: boolean
  versions: readonly Version[]
  /** The version it opens at. */
  start: Version
  /** The row pressed, which has the focus back once the window closes. */
  returnTo: React.RefObject<HTMLElement | null>
  canRestore: boolean
  onRestore?: (version: Version) => Promise<unknown>
  onUndo?: (token: string) => Promise<unknown>
}) {
  const phone = useIsMobile()
  const client = useQueryClient()
  const list = numbered(versions)
  const [at, setAt] = React.useState(start.v)
  const [marks, setMarks] = React.useState(true)
  const index = Math.max(
    0,
    list.findIndex((x) => x.version.v === at),
  )
  const { version, n } = list[index]!
  const earlier = list[index + 1]
  const later = list[index - 1]
  const live = liveVersion(versions)
  const isLive = version.v === live?.v
  const first = !earlier
  // The version and the one before it, in one read: the version is its later side.
  const pair = useQuery(versionPairQuery(itemId, earlier?.version.v ?? version.v, version.v))
  // The next ones a key press opens are read ahead, so stepping through does not wait.
  React.useEffect(() => {
    for (const x of [list[index - 1], list[index + 1]])
      if (x)
        void client.prefetchQuery(
          versionPairQuery(
            itemId,
            list[list.indexOf(x) + 1]?.version.v ?? x.version.v,
            x.version.v,
          ),
        )
  }, [client, itemId, index, list])
  const rows = React.useRef(new Map<number, HTMLButtonElement>())
  const selected = React.useRef<HTMLButtonElement | null>(null)
  const back = React.useRef<HTMLButtonElement | null>(null)

  const go = (to: { version: Version } | undefined, focus = false) => {
    if (!to) return
    setAt(to.version.v)
    if (focus) rows.current.get(to.version.v)?.focus()
  }
  const onListKey = (e: React.KeyboardEvent) => {
    const to =
      e.key === 'ArrowDown'
        ? earlier
        : e.key === 'ArrowUp'
          ? later
          : e.key === 'Home'
            ? list[0]
            : e.key === 'End'
              ? list.at(-1)
              : undefined
    if (!to) return
    e.preventDefault()
    go(to, true)
  }

  const marking = marks && !first
  const checkedOn = dayMonthYear((lastCheckOf(versions, version) ?? version).on)
  const { what } = rowWords(version, first)
  const origin = originOf(version)

  const restore = canRestore && !isLive && restorable(version) && onRestore && (
    <Button
      variant="outline"
      className="w-fit"
      onClick={() => {
        onOpenChange(false)
        void onRestore(version).then(
          () =>
            toast(`Version ${n} restored as a draft`, {
              description: 'Publish it to make it what agents get.',
            }),
          () =>
            toast(`Couldn't restore version ${n}`, {
              description: 'Nothing changed. Try again in a moment.',
            }),
        )
      }}
    >
      <ArchiveIcon data-icon="inline-start" />
      Restore as a draft
    </Button>
  )
  const undo = version.policy?.undo && onUndo && (
    <Button
      variant="outline"
      className="w-fit"
      onClick={() => {
        const token = version.policy!.undo!
        onOpenChange(false)
        void onUndo(token).then(
          () =>
            toast('Publish undone', {
              description: 'Agents stop getting it. The suggestion waits for review.',
            }),
          (e: unknown) =>
            toast("Couldn't undo it", {
              description: e instanceof Error ? e.message : 'Nothing changed. Try again.',
            }),
        )
      }}
    >
      <CornerUpLeftIcon data-icon="inline-start" />
      Undo this publish
    </Button>
  )
  const showChanges = !first && (
    <label className="flex shrink-0 items-center gap-2 text-sm whitespace-nowrap">
      <Switch checked={marks} onCheckedChange={setMarks} />
      Show changes
    </label>
  )
  const title = (
    <DialogTitle
      className={cn('font-semibold', phone ? 'text-base leading-6' : 'text-xl leading-7')}
    >
      Version {n} <span className="font-normal text-muted-foreground">of {list.length}</span>
      {isLive && (
        <Badge variant="secondary" className="ml-2 bg-good/8 align-middle text-good">
          {served ? 'What agents get now' : 'Published now'}
        </Badge>
      )}
    </DialogTitle>
  )
  const who = (
    <DialogDescription className="flex items-start gap-2 text-sm">
      <PersonAvatar name={faceOf(version)} size={20} className="shrink-0" />
      <span>
        <b className="font-semibold text-foreground">{authorOf(version)}</b> {what},{' '}
        {dayMonthYear(version.on)}.{origin && ` ${origin}`}
      </span>
    </DialogDescription>
  )
  const body = (
    <>
      <p className="mb-5 rounded-md border bg-band px-3 py-2 text-sm text-muted-foreground">
        {periodOf(versions, version)}
        {first
          ? ' The first version: everything here was new.'
          : marking && ' Marked: what this version changed.'}
      </p>
      <Loadable
        what="this version"
        query={pair}
        skeleton={
          <div className="flex flex-col gap-4">
            <Skeleton className="h-10 w-3/4" />
            <Skeleton className="h-40 w-full" />
          </div>
        }
      >
        {pair.data ? (
          <VersionDocument
            now={{ fields: pair.data.fields.after, text: pair.data.source.after }}
            {...(marking && earlier
              ? { was: { fields: pair.data.fields.before, text: pair.data.source.before } }
              : {})}
            checked={checkedOn}
          />
        ) : (
          <p className="text-sm text-muted-foreground">
            This version made no words of its own, so there is nothing to show.
          </p>
        )}
      </Loadable>
    </>
  )

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        showCloseButton={false}
        initialFocus={phone ? back : selected}
        finalFocus={returnTo}
        className={cn(
          'flex flex-col gap-0 overflow-hidden p-0',
          phone ? 'history-window-phone' : 'history-window',
        )}
      >
        {/* A name here shows its card; its Open closes the window first, never opening a panel
            behind it. */}
        <NameScopeProvider cardOnly leave={() => onOpenChange(false)}>
          {phone ? (
            <>
              <div className="flex h-bar shrink-0 items-center gap-2 border-b px-2">
                <Button
                  ref={back}
                  variant="ghost"
                  size="icon"
                  aria-label="Back to the item"
                  onClick={() => onOpenChange(false)}
                >
                  <ArrowLeftIcon />
                </Button>
                {title}
              </div>
              <div className="flex shrink-0 flex-wrap items-center gap-x-3 gap-y-2 border-b px-4 py-2.5">
                {who}
                {showChanges && <div className="ml-auto">{showChanges}</div>}
              </div>
              <div className="min-h-0 flex-1 overflow-y-auto px-4 pt-3 pb-6">
                {body}
                {(restore || undo) && (
                  <div className="mt-4 flex flex-col gap-2">
                    {restore}
                    {undo}
                  </div>
                )}
              </div>
              <div className="flex shrink-0 gap-2 border-t bg-background px-4 pt-2.5 pb-safe-sm">
                <Button
                  variant="outline"
                  className="flex-1"
                  disabled={!earlier}
                  onClick={() => go(earlier)}
                >
                  <ChevronLeftIcon data-icon="inline-start" />
                  Earlier
                </Button>
                <Button
                  variant="outline"
                  className="flex-1"
                  disabled={!later}
                  onClick={() => go(later)}
                >
                  Later
                  <ChevronRightIcon data-icon="inline-end" />
                </Button>
              </div>
            </>
          ) : (
            <>
              <div className="flex shrink-0 items-start justify-between gap-4 border-b py-3.5 pr-3 pl-6">
                <div className="flex min-w-0 flex-col gap-0.5">
                  {title}
                  {who}
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  {showChanges && <div className="mr-1">{showChanges}</div>}
                  {restore}
                  {undo}
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label="Close"
                    onClick={() => onOpenChange(false)}
                  >
                    <XIcon />
                  </Button>
                </div>
              </div>
              <div className="flex min-h-0 flex-1">
                <div className="min-w-0 flex-1 overflow-y-auto px-6 pt-6 pb-8">{body}</div>
                <nav
                  aria-label="Versions"
                  className="history-versions shrink-0 overflow-y-auto border-l bg-band px-2.5 pt-3.5 pb-4"
                >
                  <h3 className="px-2 pb-1 text-sm font-semibold">Versions</h3>
                  {/* Up and Down move through the versions, Home and End to the newest and the first. */}
                  <ol onKeyDown={onListKey} className="flex flex-col">
                    {entriesOf(versions).map((e) => (
                      <React.Fragment key={e.kind === 'version' ? e.version.v : `q${e.rows[0]!.v}`}>
                        {e.month && (
                          <li
                            aria-hidden
                            className="mx-2 mt-2.5 mb-1 text-xs text-muted-foreground"
                          >
                            {e.month}
                          </li>
                        )}
                        {e.kind === 'quiet' ? (
                          <li
                            className={cn(
                              'mx-2 py-1 text-xs text-muted-foreground',
                              quietLine(e.rows).caution && 'text-caution',
                            )}
                          >
                            {quietLine(e.rows).text}
                          </li>
                        ) : (
                          <li>
                            <VersionRow
                              entry={e}
                              live={e.version.v === live?.v}
                              current={e.version.v === version.v}
                              first={e.n === 1}
                              onSelect={() => go(e)}
                              ref={(el) => {
                                if (el) rows.current.set(e.version.v, el)
                                else rows.current.delete(e.version.v)
                                if (e.version.v === version.v) selected.current = el
                              }}
                            />
                          </li>
                        )}
                      </React.Fragment>
                    ))}
                  </ol>
                </nav>
              </div>
            </>
          )}
        </NameScopeProvider>
      </DialogContent>
    </Dialog>
  )
}

/** A version in the list: its day, Now or its number, and who changed what. */
function VersionRow({
  entry,
  live,
  current,
  first,
  onSelect,
  ref,
}: {
  entry: { version: Version; n: number }
  live: boolean
  current: boolean
  first: boolean
  onSelect: () => void
  ref: React.Ref<HTMLButtonElement>
}) {
  const v = entry.version
  const name =
    v.policy && v.sentBy ? `${sentFor(v.sentBy).split(' ')[0]}'s agent` : v.who.split(' ')[0]
  return (
    <button
      ref={ref}
      type="button"
      aria-current={current || undefined}
      data-current={current || undefined}
      onClick={onSelect}
      className="history-version flex w-full flex-col rounded-md border border-transparent px-2 py-1.5 text-left text-sm outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50"
    >
      <span className="flex items-center justify-between gap-2 font-semibold">
        {/* Read out as "Version 4, 20 Sept": the eye has the number at the end. */}
        <span>
          <span className="sr-only">Version {entry.n}, </span>
          {dayMonth(v.on)}
        </span>
        {live ? (
          <Badge variant="secondary" className="bg-good/8 text-good">
            Now
          </Badge>
        ) : (
          <span aria-hidden className="text-xs font-normal text-muted-foreground tabular-nums">
            v{entry.n}
          </span>
        )}
      </span>
      <span className="mt-0.5 flex min-w-0 items-center gap-1.5 overflow-hidden text-xs whitespace-nowrap">
        <PersonAvatar name={faceOf(v)} size={16} className="shrink-0" />
        <span>{name}</span>
        <span className="truncate text-muted-foreground">- {changedWords(v, first)}</span>
      </span>
    </button>
  )
}
