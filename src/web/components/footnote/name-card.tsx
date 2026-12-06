import * as React from 'react'
import { useFacts, useDomains, useMe, usePeople } from '@/lib/workspace'
import { useVocabulary } from '@/api/queries'
import {
  EqualIcon,
  FolderIcon,
  SigmaIcon,
  SplitIcon,
  TagIcon,
  UserRoundIcon,
} from '@/components/icons'
import { PersonAvatar } from '@/components/footnote/bits'
import { Button } from '@/components/ui/button'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { alsoCalled, meaningOf, useDefinitions } from '@/lib/definitions'
import { openerOf, withDimension, type NameRef } from '@/lib/names'
import { ANY, chipsTo, CONTEXT_FIELD_KEYS } from '@/lib/obs-chips'
import { valueLookup } from '@/lib/value-lookup'
import { href } from '@/lib/router'
import { cn } from '@/lib/utils'

/*
  One card for every name, the same wherever its chip is: in an item's "Agents use it for", in
  mentions, in Ask's answers, in the Inbox and in History. It says what the name is in plain words,
  what it means, its other names, how many context items apply to it with a way to see them in
  Context, and one way to open it. It opens on a 300 ms hover, at once on keyboard focus, and on a
  tap on a phone, where its Open is full width and 44 px tall: a tap shows before it goes
  anywhere. A click or Enter opens the name, inside a side panel in the same panel,
  with Back. Escape closes the card and focus comes back to the chip.
*/

/**
 * What the card's words (name-card-body.tsx) use of the app, handed to them: they load when a card
 * first opens, and were they to import these themselves, the bundler would split the first load's
 * code they share into more chunks (as loop-parts.ts does for Ask's answer).
 */
const parts = {
  useDefinitions,
  useVocabulary,
  useFacts,
  useDomains,
  usePeople,
  alsoCalled,
  meaningOf,
  withDimension,
  valueLookup,
  chipsTo,
  CONTEXT_FIELD_KEYS,
  ANY,
  href,
  PersonAvatar,
  Button,
  cn,
  icons: {
    metric: SigmaIcon,
    dimension: SplitIcon,
    term: EqualIcon,
    value: TagIcon,
    domain: FolderIcon,
    person: UserRoundIcon,
  },
}
export type NameCardParts = typeof parts

const NameCardBody = React.lazy(() => import('@/components/footnote/name-card-body'))

/**
 * Where the names are drawn: a dialog (History) shows a name's card on a click too, never opening
 * the name over the dialog, and `leave` closes the dialog before the card's Open or Show in Context
 * goes anywhere.
 */
type NameScope = { cardOnly?: boolean; leave?: () => void }
const NameScopeContext = React.createContext<NameScope>({})

export function NameScopeProvider({
  cardOnly,
  leave,
  children,
}: NameScope & { children: React.ReactNode }) {
  const scope = React.useMemo(() => ({ cardOnly, leave }), [cardOnly, leave])
  return <NameScopeContext.Provider value={scope}>{children}</NameScopeContext.Provider>
}

/** Where the names are drawn: in a dialog, `leave` closes it before anything opens. */
export const useNameScope = () => React.useContext(NameScopeContext)

/** A name's way to open: null where it goes nowhere. */
function useNameOpener(of: NameRef): (() => void) | null {
  const me = useMe()
  const vocabulary = useVocabulary()
  return openerOf(withDimension(of, vocabulary), me)
}

/** Whether a press came from a finger: a tap shows the card first. */
const tapped = (e: React.MouseEvent) => {
  const type = (e.nativeEvent as Partial<PointerEvent>).pointerType
  return type ? type === 'touch' : window.matchMedia('(hover: none)').matches
}

/**
 * A chip with its card. `trigger` is the chip as its place draws it; the card adds the role, the
 * focus stop and the presses. `here`: the card is on the name's own place, so it has no Open.
 */
export function NameCard({
  of,
  trigger,
  label,
  here,
}: {
  of: NameRef
  trigger: React.ReactElement<Record<string, unknown>>
  /** The card's name for a screen reader: the chip's words. */
  label: string
  here?: boolean
}) {
  const opener = useNameOpener(of)
  const scope = useNameScope()
  const open = here ? null : opener
  // A press opens the name, unless it is drawn in a dialog: there it shows the card, whose Open
  // closes the dialog first.
  const opens = scope.cardOnly ? null : open
  const [card, setCard] = React.useState(false)
  // Opened by a tap: the card keeps its Open full width and 44 px tall, for a finger.
  const [tap, setTap] = React.useState(false)
  const byTap = React.useRef(false)
  const returning = React.useRef(false)
  const popup = React.useRef<HTMLDivElement>(null)
  return (
    <Popover
      open={card}
      onOpenChange={(next, { reason }) => {
        if (reason === 'trigger-press') return
        // A finger leaves no pointer resting on the chip: the card a tap opened stays until a tap
        // outside it, Escape or its own ways on.
        if (!next && reason === 'trigger-hover' && byTap.current) return
        if (!next && popup.current?.contains(document.activeElement)) returning.current = true
        byTap.current = false
        if (next) setTap(false)
        setCard(next)
      }}
    >
      <PopoverTrigger
        openOnHover
        delay={300}
        closeDelay={150}
        nativeButton={false}
        render={trigger}
        role="button"
        tabIndex={0}
        onFocus={(e) => {
          if (returning.current) returning.current = false
          else if (e.currentTarget.matches(':focus-visible')) setCard(true)
        }}
        onClick={(e) => {
          // The press is the chip's own: kept from the popover, its hover still works.
          e.preventBaseUIHandler()
          e.stopPropagation()
          if (tapped(e)) {
            byTap.current = !card
            setTap(true)
            setCard(!card)
          } else if (opens) {
            setCard(false)
            opens()
          } else setCard((c) => !c)
        }}
        onKeyDown={(e) => {
          if (e.key !== 'Enter' && e.key !== ' ') return
          e.preventDefault()
          e.stopPropagation()
          if (opens) {
            setCard(false)
            opens()
          } else setCard(true)
        }}
      />
      <PopoverContent
        side="bottom"
        align="start"
        initialFocus={false}
        ref={popup}
        aria-label={label}
        className="w-80 gap-2 p-3"
      >
        <React.Suspense fallback={null}>
          <NameCardBody
            of={of}
            open={open}
            phone={tap}
            leave={scope.leave}
            done={() => setCard(false)}
            parts={parts}
          />
        </React.Suspense>
      </PopoverContent>
    </Popover>
  )
}

/**
 * A name in a line of words, bold, with its card: the domain an item is in, who owns it, who sent
 * it. The dotted underline says it has a card, as a day in Ask's answers does.
 */
export function NameWord({ of, children }: { of: NameRef; children: string }) {
  return (
    <NameCard
      of={of}
      label={children}
      trigger={
        <b className="cursor-pointer rounded-sm underline decoration-muted-foreground/50 decoration-dotted underline-offset-4 outline-none hover:decoration-foreground focus-visible:ring-3 focus-visible:ring-ring/50">
          {children}
        </b>
      }
    />
  )
}

/** People in a line, each with their card: "Jon Abara and Sofia Brandt". */
export function PeopleWords({ names }: { names: readonly string[] }) {
  return names.map((name, i) => (
    <React.Fragment key={name}>
      {i > 0 && (i === names.length - 1 ? ' and ' : ', ')}
      <NameWord of={{ kind: 'person', name }}>{name}</NameWord>
    </React.Fragment>
  ))
}
