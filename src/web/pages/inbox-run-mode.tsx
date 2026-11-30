import type { Panel } from '@/components/footnote/panel'
import type { ArrowLeftIcon } from '@/components/icons'
import type { Button } from '@/components/ui/button'
import type { Kbd } from '@/components/ui/kbd'
import type { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { rowId, rowTitle, type InboxRow } from '@/lib/inbox-rows'
import {
  keepRun,
  readRun,
  RUN_END,
  runAfter,
  runCard,
  runOrder,
  runTally,
  type Run,
} from '@/lib/inbox-run'
import type { useListKeys } from '@/lib/list'
import type { backToList, changeQuery } from '@/lib/router'
import * as React from 'react'

/*
  Going through the Inbox one card at a time (lib/inbox-run.ts), as one lazy module: everything that
  only runs while the address carries ?run=. The page (pages/inbox.tsx) keeps what the list needs
  before a run starts, and hands in what the card's pane needs.
*/

/** What the card's pane gets from a run: the way on, the fade, and the run's place for its bar. */
export type RunNav = {
  onStep: (d: 1 | -1) => void
  fade: boolean
  run?: { title: React.ReactNode; leading: React.ReactNode }
}

/** What the run draws with, handed in by the page so loading this module splits nothing further. */
export type RunParts = {
  Panel: typeof Panel
  ArrowLeftIcon: typeof ArrowLeftIcon
  Button: typeof Button
  Kbd: typeof Kbd
  Tooltip: typeof Tooltip
  TooltipContent: typeof TooltipContent
  TooltipTrigger: typeof TooltipTrigger
  changeQuery: typeof changeQuery
  backToList: typeof backToList
  useListKeys: typeof useListKeys
}

export type RunModeProps = {
  parts: RunParts
  /** The address's query, a phone or not, and whether the dock is open. */
  query: URLSearchParams
  isMobile: boolean
  dock: boolean
  token: string
  rows: InboxRow[]
  /** The cards that need the person now. */
  needing: InboxRow[]
  /** The card's pane, with its decisions, for the card on show. */
  renderCard: (selected: InboxRow | undefined, nav: RunNav, next: () => void) => React.ReactNode
  /** A hook: the icon each row of the list has, as the list draws it. */
  useRowIcon: () => (row: InboxRow) => React.ElementType
  /** The run was left on this card: the list takes it back. */
  onLeave: (card: string | undefined) => void
  /** Another run, over these cards. */
  onAgain: (cards: string[], label: string) => void
}

/** The run's place in the pane's bar: "5 of 26", a meter, and what the list showed. */
function RunBar({ at, total, label }: { at: number; total: number; label: string }) {
  return (
    <span className="flex min-w-0 items-center gap-3">
      <span className="shrink-0 text-foreground tabular-nums">
        <span className="font-medium">{at}</span> of {total}
      </span>
      <span aria-hidden className="h-1 w-full max-w-56 bg-muted">
        <span
          className="block h-full bg-foreground transition-[width] duration-(--dur-2)"
          style={{ width: `${(at / Math.max(total, 1)) * 100}%` }}
        />
      </span>
      <span className="min-w-0 truncate @max-md:hidden">{label}</span>
    </span>
  )
}

/** The way out of a run: back to the list, on the card the run was on. */
function RunLeave({ parts, onLeave }: { parts: RunParts; onLeave: () => void }) {
  const { ArrowLeftIcon, Button, Kbd, Tooltip, TooltipContent, TooltipTrigger } = parts
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <Button
            variant="outline"
            aria-label="Back to the list"
            className="mr-2"
            onClick={onLeave}
          />
        }
      >
        <ArrowLeftIcon />
        <span className="@max-md:hidden">List</span>
      </TooltipTrigger>
      <TooltipContent>
        Back to the list
        <Kbd className="ml-1">Esc</Kbd>
      </TooltipContent>
    </Tooltip>
  )
}

/** The run's keys, along the foot on a screen with keys. */
function RunKeys({ Kbd }: { Kbd: RunParts['Kbd'] }) {
  return (
    <p className="flex h-9 shrink-0 items-center gap-4 border-t px-4 text-xs text-muted-foreground @md:px-7 pointer-coarse:hidden">
      <span className="flex items-center gap-1.5">
        <Kbd>J</Kbd>Next
      </span>
      <span className="flex items-center gap-1.5">
        <Kbd>K</Kbd>Previous
      </span>
      <span className="flex items-center gap-1.5">
        <Kbd>Esc</Kbd>Back to the list
      </span>
    </p>
  )
}

/** Next up: the next few cards of the run that still need you, beside the card on show. */
function RunNext({
  rows,
  left,
  useRowIcon,
  onOpen,
}: {
  rows: InboxRow[]
  left: number
  useRowIcon: RunModeProps['useRowIcon']
  onOpen: (id: string) => void
}) {
  const rowIcon = useRowIcon()
  return (
    <aside
      aria-label="Next up"
      className="hidden w-70 shrink-0 border-l bg-band @3xl/main:table-cell"
    >
      <div className="flex h-full flex-col">
        <h2 className="flex h-bar shrink-0 items-center border-b px-4 text-sm text-muted-foreground">
          Next up
        </h2>
        {rows.length ? (
          <ul className="flex flex-col divide-y border-b">
            {rows.map((row) => {
              const Icon = rowIcon(row)
              return (
                <li key={rowId(row)}>
                  <button
                    type="button"
                    onClick={() => onOpen(rowId(row))}
                    className="flex w-full items-start gap-3 px-4 py-3 text-left text-sm outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:ring-inset"
                  >
                    <Icon aria-hidden className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
                    <span className="line-clamp-2 min-w-0">{rowTitle(row)}</span>
                  </button>
                </li>
              )
            })}
          </ul>
        ) : (
          <p className="px-4 py-3 text-sm text-muted-foreground">This is the last card.</p>
        )}
        <p className="mt-auto border-t px-4 py-3 text-sm text-muted-foreground tabular-nums">
          {left} left to go through
        </p>
      </div>
    </aside>
  )
}

/**
 * The end of a run: how many cards are done and how many still need you, and the way on. A card
 * passed stays in Needs me, so the end offers to go through those again.
 */
function RunEnd({
  parts,
  run,
  needing,
  onAgain,
  onLeave,
}: {
  parts: RunParts
  run: Run
  needing: ReadonlySet<string>
  onAgain: (left: string[]) => void
  onLeave: () => void
}) {
  const { Panel, Button } = parts
  const { done, left } = runTally(run, needing)
  const total = run.ids.length
  const heading =
    total === 0
      ? 'Nothing needs you'
      : total === 1
        ? 'You went through 1 card'
        : `You went through ${total} cards`
  return (
    <Panel
      label={heading}
      title={<RunBar at={total} total={total} label={run.label} />}
      quietTitle
      leading={<RunLeave parts={parts} onLeave={onLeave} />}
      bodyClassName="dock-swap"
    >
      <div className="mx-auto flex w-full max-w-xl flex-col gap-6 px-4 py-10 @md:px-7">
        <h3 className="text-2xl font-semibold text-balance">{heading}</h3>
        {/* Counts of cards, never a zero. */}
        {total > 0 && (
          <dl className="flex gap-8">
            {done > 0 && (
              <div className="flex flex-col-reverse gap-1">
                <dt className="text-sm text-muted-foreground">done</dt>
                <dd className="text-2xl font-semibold tabular-nums">{done}</dd>
              </div>
            )}
            {left.length > 0 && (
              <div className="flex flex-col-reverse gap-1">
                <dt className="text-sm text-muted-foreground">
                  {left.length === 1 ? 'still needs you' : 'still need you'}
                </dt>
                <dd className="text-2xl font-semibold tabular-nums">{left.length}</dd>
              </div>
            )}
          </dl>
        )}
        {left.length > 0 && (
          <p className="text-sm text-muted-foreground">
            The cards you passed stay in Needs me, as they were.
          </p>
        )}
        <div className="flex flex-wrap gap-2">
          {left.length > 0 && (
            <Button size="lg" data-primary onClick={() => onAgain(left)}>
              Go through the {left.length} left
            </Button>
          )}
          <Button
            size="lg"
            variant={left.length ? 'outline' : 'default'}
            data-primary={left.length ? undefined : true}
            onClick={onLeave}
          >
            Back to the list
          </Button>
        </div>
      </div>
    </Panel>
  )
}

/**
 * A run: the card on show where the list was, with what comes next beside it, or the run's end.
 * The cards are kept in this browser under the token; a token it does not know starts the run
 * again on all of Needs me.
 */
export default function RunMode({
  parts,
  query,
  isMobile,
  dock,
  token,
  rows,
  needing,
  renderCard,
  useRowIcon,
  onLeave,
  onAgain,
}: RunModeProps) {
  const { changeQuery, backToList, useListKeys } = parts
  const needingIds = new Set(needing.map(rowId))
  const run = React.useMemo(
    () => readRun(token) ?? keepRun(token, { ids: needing.map(rowId), label: 'Needs me' }),
    // A run keeps the cards it started with: only a new run reads them again.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [token],
  )
  const runAt = runCard(run, needingIds, query.get('card') ?? undefined)
  // The address follows the card the run shows (the next one, when the card it named was decided
  // elsewhere), so a reload and a link keep the place.
  React.useEffect(() => {
    if (runAt !== query.get('card')) void changeQuery({ card: runAt }, { replace: true })
  }, [runAt, query, changeQuery])
  const selectedId = runAt === RUN_END ? undefined : runAt
  const selected = rows.find((r) => rowId(r) === selectedId)
  // How the card on show was picked: a pointer pick or a decision fades its body in, a key does not.
  const [picked, setPicked] = React.useState<{ id?: string; fade: boolean; key?: boolean }>(() => ({
    id: query.get('card') ?? undefined,
    fade: true,
  }))
  const rootRef = React.useRef<HTMLDivElement>(null)
  const paneRef = React.useRef<HTMLDivElement>(null)
  const primary = () => rootRef.current?.querySelector<HTMLButtonElement>('button[data-primary]')
  // A run moves in place on every screen: Back leaves it for the list.
  const select = (id: string, pointer = false, key = false) => {
    setPicked({ id, fade: pointer && !isMobile, key })
    void changeQuery({ card: id, draft: undefined }, { replace: true })
  }
  React.useEffect(() => {
    if (picked.key && picked.id && picked.id === selectedId) primary()?.focus()
  }, [picked, selectedId])
  // What J and K step through: the cards still to decide, then the end.
  const order = [...runOrder(run, needingIds, selectedId), RUN_END]
  const step = (d: 1 | -1) => {
    const i = order.indexOf(runAt)
    const nextId = order[Math.min(order.length - 1, Math.max(0, i + d))]
    if (nextId) select(nextId)
  }
  // After a decision: the run's next card, or its end.
  const next = () => {
    const to = runAfter(run, needingIds, selectedId)
    setPicked({ id: to, fade: true })
    void changeQuery({ card: to, draft: undefined, dock: undefined }, { replace: true })
  }
  // Back to the list, on the card the run was on (on a phone, the list itself).
  const leave = () => {
    onLeave(selectedId)
    backToList(
      '/inbox',
      { run: undefined, card: isMobile ? undefined : selectedId },
      { replace: true },
    )
  }
  useListKeys({
    order,
    current: runAt,
    panel: paneRef,
    // The arrows step the run as J and K do: it is one card on show, with ‹ › on the pane's bar.
    across: true,
    // Stepped from inside the pane, the next card's one decision takes the focus.
    onMove: (id, from) => select(id, false, from.panel),
    onOpen: () => primary()?.click(),
    onEscape: () => {
      leave()
      return true
    },
  })

  const ahead = selectedId
    ? order
        .slice(order.indexOf(selectedId) + 1, -1)
        .slice(0, 4)
        .flatMap((id) => rows.filter((r) => rowId(r) === id))
    : []
  const nav: RunNav = {
    onStep: step,
    fade: !!selectedId && picked.id === selectedId && picked.fade,
    run: selectedId
      ? {
          title: (
            <RunBar at={run.ids.indexOf(selectedId) + 1} total={run.ids.length} label={run.label} />
          ),
          leading: <RunLeave parts={parts} onLeave={leave} />,
        }
      : undefined,
  }
  return (
    <div ref={rootRef} className="flex h-full min-h-0">
      <div className="flex min-w-0 flex-1 flex-col">
        <div className="min-h-0 flex-1">
          {runAt === RUN_END ? (
            <RunEnd
              parts={parts}
              run={run}
              needing={needingIds}
              onAgain={(left) => onAgain(left, run.label)}
              onLeave={leave}
            />
          ) : (
            <div ref={paneRef} className="h-full min-h-0">
              {renderCard(selected, nav, next)}
            </div>
          )}
        </div>
        {!isMobile && runAt !== RUN_END && <RunKeys Kbd={parts.Kbd} />}
      </div>
      {!isMobile && !dock && runAt !== RUN_END && (
        <RunNext
          rows={ahead}
          left={order.length - 1}
          useRowIcon={useRowIcon}
          onOpen={(id) => select(id, true)}
        />
      )}
    </div>
  )
}
