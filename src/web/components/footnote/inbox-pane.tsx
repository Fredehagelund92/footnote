import * as React from 'react'
import {
  ArchiveIcon,
  AtSignIcon,
  BellIcon,
  CalendarClockIcon,
  CircleDashedIcon,
  CircleXIcon,
  ClockIcon,
  CornerUpLeftIcon,
  EllipsisIcon,
  FilePenLineIcon,
  FlagIcon,
  GitPullRequestArrowIcon,
  LinkIcon,
  TagIcon,
  TriangleAlertIcon,
} from '@/components/icons'
import { and, cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { Kbd } from '@/components/ui/kbd'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Collapsible, CollapsibleContent } from '@/components/ui/collapsible'
import { FoldTrigger } from '@/components/footnote/fold'
import { FreshDot, StatusIcon, TimeGlyph } from '@/components/footnote/columns'
import { kindIcons } from '@/components/footnote/kind-icons'
import { DetailsBody } from '@/components/footnote/details-body'
import { DomainDot, TagChip } from '@/components/footnote/tag-chip'
import { AgentAvatar, PersonAvatar, UnnamedAvatar } from '@/components/footnote/bits'
import { DifferingWords } from '@/components/footnote/differing-words'
import { StateEdge, StateLine } from '@/components/footnote/state-line'
import { useDomains } from '@/lib/workspace'
import { kindLabel, type DomainId, type Fact } from '@/model/items'
import { ownersOf } from '@/model/people'
import { reportedWords, reporterOf } from '@/model/review'
import { plainText } from '@/lib/mentions'
import { parseWhen, timeLong } from '@/lib/timeframe'
import { ANSWER_SIDES, askedHistoryWords, type Answers, type PaneState } from '@/model/inbox-pane'
import {
  ASK_SOMEONE,
  MORE_LINES,
  type AskedHistory as History,
  type InboxCard,
} from '@/model/inbox'

// The Inbox pane's own parts, shared with the review's quick view in the dock: a head that says
// what the card is (its state as a chip, the domain, a 24 px title, the point in one sentence, then
// where it came from); what agents answer today and after the decision, in Footnote's own answer
// states; folds for the evidence; and a foot with the one decision, named for what it does, and the
// words that say what follows. Secondary decisions sit beside the primary as labelled buttons.

/** The icon each kind of card, and each state a chip names, carries. */
export const cardIcon = {
  names: TagIcon,
  suggestion: GitPullRequestArrowIcon,
  gap: CircleDashedIcon,
  flag: FlagIcon,
  check: CalendarClockIcon,
  look: TriangleAlertIcon,
  alert: BellIcon,
  drafts: FilePenLineIcon,
  conflict: TriangleAlertIcon,
  mention: AtSignIcon,
  waiting: ClockIcon,
  returned: CornerUpLeftIcon,
  closed: CircleXIcon,
} satisfies Record<PaneState['icon'], unknown>

/** The card's state as Footnote's one chip: its icon and its word, tinted only when it needs care. */
export function StateChip({ state }: { state: PaneState }) {
  const Icon = cardIcon[state.icon]
  return (
    <TagChip tone={state.tone} icon={<Icon aria-hidden />}>
      {state.label}
    </TagChip>
  )
}

/** A domain as the contract draws it outside a chip: its dot and its name. */
export function Domain({ id }: { id: DomainId }) {
  const domains = useDomains()
  const name = domains[id]?.name
  if (!name) return null
  return (
    <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
      <DomainDot id={id} className="size-2" />
      {name}
    </span>
  )
}

/**
 * The head of a card: what it is, then the point, then where it came from. The title is the
 * review heading's size (24 px, 600), so the pane starts here and not in the list beside it.
 */
export function PaneHead({
  state,
  domain,
  title,
  summary,
  from,
  className,
}: {
  state: PaneState
  domain?: DomainId
  title: string
  summary?: React.ReactNode
  from?: React.ReactNode
  className?: string
}) {
  return (
    <header className={cn('flex flex-col gap-2.5 px-4 pt-5 pb-5 @md:px-7', className)}>
      <div className="flex flex-wrap items-center gap-2.5">
        <StateChip state={state} />
        {domain && <Domain id={domain} />}
      </div>
      <h2 className="text-xl leading-tight font-semibold tracking-tight text-balance @md:text-2xl">
        {title}
      </h2>
      {summary && <p className="text-base leading-relaxed text-pretty">{summary}</p>}
      {from && <div className="text-sm text-muted-foreground">{from}</div>}
    </header>
  )
}

/**
 * Who sent a report, from where and when, then the words they sent, as theirs: their face and their
 * name in full ink, as a suggestion's sender is, and their words quoted under the name. An agent's
 * report names the kind of agent, never a person, whom it does not keep.
 */
export function ReportedBy({
  flag,
  when,
}: {
  flag: NonNullable<InboxCard['flag']>
  /** When it came in, mid-sentence: "yesterday, 11:05". */
  when: string
}) {
  const who = reporterOf(flag)
  const words = flag.note.trim()
  return (
    <figure className="flex flex-col gap-2">
      <figcaption className="flex items-center gap-2 text-sm text-muted-foreground">
        {/* The name is beside it, so a screen reader hears the name once, not the initials too. */}
        <span aria-hidden className="shrink-0">
          {who.kind === 'person' ? (
            <PersonAvatar name={who.name} />
          ) : who.kind === 'agent' ? (
            <AgentAvatar />
          ) : (
            <UnnamedAvatar />
          )}
        </span>
        <span className="min-w-0 break-words">
          <span className="font-medium text-foreground">{who.name}</span> {reportedWords(flag)},{' '}
          {/* "28 Nov" stays on one line where the sentence wraps. */}
          <span className="whitespace-nowrap">{when}</span>
        </span>
      </figcaption>
      {words && (
        // Under the name, past the face, so the words read as said by the person above them.
        <blockquote className="ml-9 border-l-2 pl-3 text-base leading-relaxed text-pretty text-foreground">
          {words}
        </blockquote>
      )}
    </figure>
  )
}

/**
 * The foot of a card: the words that say what follows, then the secondary decisions, then the
 * primary. It stays a 48 px bar while it fits; in a narrow pane the words take their own line and
 * the buttons share the next. Three decisions and more leave the line no room beside them, so the
 * words take a row of their own, unless the bar says (`fit`) that it holds three controls at most:
 * the words then stay beside them while the row has room for both, and take their own line when it
 * has not.
 */
export function PaneFoot({
  follows,
  fit,
  children,
}: {
  follows?: React.ReactNode
  fit?: boolean
  children: React.ReactNode
}) {
  const crowded = !fit && React.Children.toArray(children).length > 2
  return (
    <div
      data-slot="pane-foot"
      className={cn(
        'flex min-h-bar flex-wrap items-center gap-x-3 gap-y-2 px-4 py-1.5 @max-md:py-3 @md:pl-7 @max-md:[&>button]:min-w-fit @max-md:[&>button]:flex-1',
        (crowded || fit) && 'justify-end',
        crowded && 'py-3',
      )}
    >
      {follows ? (
        <p
          title={typeof follows === 'string' ? follows : undefined}
          className={cn(
            'min-w-0 truncate text-sm text-muted-foreground @max-md:basis-full @max-md:whitespace-normal',
            fit ? 'grow' : 'flex-1',
            crowded && 'basis-full whitespace-normal',
          )}
        >
          {follows}
        </p>
      ) : (
        <span className="flex-1 @max-md:hidden" />
      )}
      {fit ? (
        // One group, so the wrap is between the words and all the controls, never inside them.
        <div className="flex flex-wrap items-center justify-end gap-x-3 gap-y-2 @max-md:basis-full @max-md:[&>button]:min-w-fit @max-md:[&>button]:flex-1">
          {children}
        </div>
      ) : (
        children
      )}
    </div>
  )
}

/** The icon each decision in a More menu carries. */
const moreIcons: Record<string, typeof LinkIcon> = { [ASK_SOMEONE]: LinkIcon, Archive: ArchiveIcon }

/**
 * The decisions a foot has no room for, behind one button. Each says in a line under its name what
 * it does; a decision that takes the item out of use is last, below a line. It is the foot's
 * third control at most, so a bar never shows more than three.
 */
export function MoreActions({
  labels,
  onPick,
  disabled,
}: {
  labels: string[]
  onPick: (label: string) => void
  /** The decisions that need the connection, while it is gone. */
  disabled?: (label: string) => boolean
}) {
  return (
    // Not a direct child of the foot, so a phone's rule that stretches its buttons leaves it alone.
    <span className="contents">
      <DropdownMenu>
        <DropdownMenuTrigger render={<Button variant="outline" size="icon-lg" aria-label="More" />}>
          <EllipsisIcon aria-hidden />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" side="top" className="w-72">
          {labels.map((label) => {
            const Icon = moreIcons[label]
            return (
              <React.Fragment key={label}>
                {label === 'Archive' && labels.length > 1 && <DropdownMenuSeparator />}
                <DropdownMenuItem
                  disabled={disabled?.(label)}
                  onClick={() => onPick(label)}
                  className="items-start gap-2 py-1.5"
                >
                  {Icon && <Icon aria-hidden className="mt-0.5 text-muted-foreground" />}
                  <span className="flex min-w-0 flex-col">
                    <span>{label}</span>
                    {MORE_LINES[label] && (
                      <span className="text-xs text-muted-foreground">{MORE_LINES[label]}</span>
                    )}
                  </span>
                </DropdownMenuItem>
              </React.Fragment>
            )
          })}
        </DropdownMenuContent>
      </DropdownMenu>
    </span>
  )
}

/**
 * The one primary decision, at the default control height, with its key beside the words for
 * people who use the keyboard (never under a finger). The key is said to a screen reader as the
 * button's shortcut, not as part of its name.
 */
export function PrimaryAction({
  children,
  onClick,
  disabled,
  keyHint = true,
}: {
  children: React.ReactNode
  onClick: () => void
  disabled?: boolean
  keyHint?: boolean
}) {
  return (
    <Button
      size="lg"
      data-primary
      aria-keyshortcuts={keyHint ? 'Enter' : undefined}
      disabled={disabled}
      onClick={onClick}
    >
      {children}
      {keyHint && (
        <Kbd
          aria-hidden
          className="border border-primary-foreground/40 bg-transparent text-primary-foreground pointer-coarse:hidden"
        >
          Enter
        </Kbd>
      )}
    </Button>
  )
}

/** One side of the answers: its label, Footnote's answer line, and the words agents give. */
function AnswerSide({
  label,
  answer,
  today,
}: {
  label: string
  answer: Answers['today']
  /** Set on the side after the decision: the answer of today, so the words that change are marked. */
  today?: Answers['today']
}) {
  const after = !!today
  return (
    <div
      className={cn(
        'relative flex min-w-0 flex-col gap-2 px-4 py-4',
        after && 'border-t @pane-split:border-t-0 @pane-split:border-l',
        after && answer.state === 'conflict' && 'bg-caution/8',
      )}
    >
      <StateEdge state={answer.state} />
      <span className="text-xs font-semibold text-muted-foreground">{label}</span>
      <StateLine state={answer.state} sentence />
      <p
        className={cn(
          'text-base leading-relaxed text-pretty',
          answer.state === 'missing' && !after && 'text-muted-foreground',
        )}
      >
        {!today ? (
          answer.text
        ) : today.text === answer.text ? (
          <span className="text-muted-foreground">The same as today.</span>
        ) : (
          <DifferingWords text={answer.text} other={today.text} />
        )}
      </p>
    </div>
  )
}

/**
 * What agents answer today and what they will answer after the decision, from the review's Try
 * it: a band with the question, then the two answers side by side from 560 px of pane, one above
 * the other below that. The band says what agents asked about instead, for a Nothing written yet card.
 */
export function AgentAnswers({ answers, asked }: { answers: Answers; asked?: React.ReactNode }) {
  return (
    <section aria-label="What agents will say" className="border">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b bg-band px-4 py-3.5">
        {asked ?? (
          <p className="rounded-surface border bg-background px-3.5 py-2 text-base leading-snug">
            {answers.question}
          </p>
        )}
      </div>
      <div className="grid @pane-split:grid-cols-2">
        <AnswerSide label={ANSWER_SIDES.today} answer={answers.today} />
        <AnswerSide label={answers.afterLabel} answer={answers.after} today={answers.today} />
      </div>
    </section>
  )
}

/**
 * What agents asked about, for a Nothing written yet card: the scope and how often, never their words, which
 * are not kept. No count shows when there is none, and a count under the minimum is a floor.
 */
export function AskedAbout({ scope, times }: { scope: string[]; times: number | null }) {
  return (
    <>
      <span className="text-xs font-semibold text-muted-foreground">Agents asked about</span>
      <span className="flex flex-wrap gap-1.5">
        {scope.map((s) => (
          <TagChip key={s}>{s}</TagChip>
        ))}
      </span>
      {times !== 0 && (
        <span className="text-xs text-muted-foreground tabular-nums @pane-split:ml-auto">
          {times ?? 'fewer than 5'} {times === 1 ? 'time' : 'times'} this week
        </span>
      )}
    </>
  )
}

/** The height of the most asked week's bar, in px: the strip is 64 px with the numbers above. */
const BAR_MOST = 44

/**
 * How often agents found nothing for a Nothing written yet card with no draft, in the band a
 * draft's card has: the total since the first day and the last day, then a bar for each of the
 * last weeks with its count, dashed where the count is hidden and none where there was none. Never
 * their words, which are not kept. Nothing in it is pressed: the strip is a picture, read out as
 * its weeks in words.
 */
export function AskedHistory({ history }: { history: History }) {
  const words = askedHistoryWords(history)
  if (!words) return null
  const most = Math.max(1, ...history.weeks.map((w) => w.calls ?? 0))
  return (
    <div className="flex flex-col gap-1 border bg-band px-4 py-3">
      <p className="text-base leading-snug font-semibold text-balance">{words.lead}</p>
      <p className="text-sm text-muted-foreground">{words.last}</p>
      {/* One week is this week, which the line under the title already counts. */}
      {history.weeks.length > 1 && (
        <figure className="mt-3 flex flex-col gap-2">
          <div role="img" aria-label={words.weeks} className="flex flex-col gap-1">
            <div className="flex h-16 items-end gap-1.5 border-b">
              {history.weeks.map((w) => (
                <div
                  key={w.week}
                  className="flex h-full min-w-0 flex-1 flex-col items-center justify-end gap-1"
                >
                  <span className="h-4 text-xs text-foreground tabular-nums">
                    {w.calls ? w.calls : null}
                  </span>
                  {w.calls === null ? (
                    <span className="block h-3 w-6 border border-dashed border-muted-foreground" />
                  ) : w.calls > 0 ? (
                    <span
                      className="block w-6 bg-muted-foreground"
                      style={{ height: Math.max(2, Math.round((w.calls / most) * BAR_MOST)) }}
                    />
                  ) : null}
                </div>
              ))}
            </div>
            <div className="flex justify-between gap-3 text-xs text-muted-foreground">
              <span>{words.from}</span>
              <span>This week</span>
            </div>
          </div>
          <figcaption className="text-xs text-muted-foreground">{words.key}</figcaption>
        </figure>
      )}
    </div>
  )
}

/** A fold for the evidence under the answers: closed until it is wanted, with a hairline above. */
export function Fold({
  title,
  summary,
  defaultOpen = false,
  children,
}: {
  title: string
  /** What is inside in a few words, shown while it is closed. */
  summary?: string
  defaultOpen?: boolean
  children: React.ReactNode
}) {
  return (
    <Collapsible defaultOpen={defaultOpen} render={<section className="border-t" />}>
      {/* The row runs out to the pane's edges, its words in line with the text above. */}
      <h3 className="-mx-4 @md:-mx-7">
        <FoldTrigger label={title} summary={summary} className="px-4 @md:px-7" />
      </h3>
      <CollapsibleContent keepMounted>
        <div className="flex flex-col gap-3 pb-4 text-sm leading-relaxed">{children}</div>
      </CollapsibleContent>
    </Collapsible>
  )
}

/**
 * The context item a card is about, folded to the row the Context list draws: its kind, its title
 * and what it is in words, and from 560 px of pane its status, when and freshness. Opened, its
 * text, its Details, and the way to its page, unless the card's own decision already leads there.
 * A card that asks whether the item is still true opens it, since the text is what to judge.
 */
export function ItemFold({
  fact,
  link = true,
  defaultOpen = false,
}: {
  fact: Fact
  link?: boolean
  defaultOpen?: boolean
}) {
  const domains = useDomains()
  const id = React.useId()
  const Kind = kindIcons[fact.kind]
  const time = parseWhen(fact.when)
  return (
    <Collapsible defaultOpen={defaultOpen} render={<section className="border-t" />}>
      <h3 className="-mx-4 @md:-mx-7">
        {/* Its name is the type and the title, as a screen reader hears it; the line under the
            title and the marks are its description. */}
        <FoldTrigger
          aria-describedby={id}
          className="min-h-14 gap-3 px-4 @md:px-7"
          lead={<Kind aria-hidden className="size-4 shrink-0 text-muted-foreground" />}
          label={
            <span className="flex flex-col">
              <span className="truncate">
                <span className="sr-only">The context item: </span>
                {fact.title}
              </span>
              <span
                id={id}
                aria-hidden
                className="relative truncate text-xs font-normal text-muted-foreground"
              >
                Context item - {kindLabel[fact.kind]} - {domains[fact.domain]?.name} - owned by{' '}
                {and(ownersOf(fact, domains))}
                <span className="sr-only">
                  . {fact.status}, {timeLong(time)}
                </span>
              </span>
            </span>
          }
          trail={
            <span aria-hidden className="hidden items-center gap-3 @pane-split:flex">
              <StatusIcon status={fact.status} plain />
              <TimeGlyph time={time} plain />
              <FreshDot fact={fact} plain />
            </span>
          }
        />
      </h3>
      <CollapsibleContent keepMounted>
        <div className="flex flex-col gap-3 pb-4 pl-7 text-sm leading-relaxed">
          <p className="text-base">{plainText(fact.summary)}</p>
          {/* The row says the kind, and the item's page has the quote and Related. */}
          <DetailsBody fact={fact} leaveOut={['kind', 'source', 'related']} />
          {link && (
            <a
              href={`/context/${fact.id}`}
              className="w-fit text-primary underline-offset-4 hover:underline"
            >
              Open the context item
            </a>
          )}
        </div>
      </CollapsibleContent>
    </Collapsible>
  )
}
