import * as React from 'react'
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { defaultFilter } from 'cmdk'
import {
  BookAIcon,
  BookPlusIcon,
  CalendarIcon,
  CircleHelpIcon,
  MapIcon,
  StickyNoteIcon,
  TriangleAlertIcon,
  InboxIcon,
  MessageSquareIcon,
  MoonIcon,
  NotebookTextIcon,
  PenLineIcon,
  PlugIcon,
  SettingsIcon,
  SunIcon,
  TagIcon,
  TrendingUpDownIcon,
  UserIcon,
} from '@/components/icons'
import { openDock } from '@/lib/dock'
import {
  Command,
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandFooter,
  CommandShortcut,
} from '@/components/ui/command'
import { Kbd } from '@/components/ui/kbd'
import type { Kind } from '@/model/items'
import { askExamplesQuery, scopeSearchQuery, searchQuery } from '@/api/queries'
import { onOpen, open as openOverlay } from '@/lib/events'
import { goKey, listenForGoTo, placeHref } from '@/lib/go-to'
import type { GoPlace } from '@/lib/keys'
import { openerOf } from '@/lib/names'
import { navigate } from '@/lib/router'
import { kindName, variantPart } from '@/lib/definitions'
import { useDomains, useMe } from '@/lib/workspace'
import { DomainDot } from '@/components/footnote/tag-chip'
import { FamilyGlyph, TypeGlyph } from '@/components/footnote/type-glyph'
import { useTheme } from '@/lib/theme-context'
import { logos } from '@/model/integrations'

/** A context item's kind as a glyph, labelled for screen readers by the words beside it. */
function KindGlyph({ kind }: { kind: Kind }) {
  const Icon = {
    event: CalendarIcon,
    issue: TriangleAlertIcon,
    note: StickyNoteIcon,
    guide: MapIcon,
    driver: TrendingUpDownIcon,
  }[kind]
  return <Icon className="text-muted-foreground" aria-hidden />
}

/** A place to go to, with the keys that go there from anywhere: G then its letter. */
function GoItem({
  place,
  icon,
  onGo,
}: {
  place: GoPlace
  icon: React.ReactNode
  onGo: (fn: () => void) => () => void
}) {
  const me = useMe()
  const letter = goKey(place)
  // Outlined, the keys stay drawn on the row the menu has selected.
  const key = 'border bg-transparent'
  return (
    <CommandItem value={place} onSelect={onGo(() => navigate(placeHref(place, me)))}>
      {icon}
      {place}
      {/* Its name is its words, so a screen reader hears the keys as part of them. */}
      <span className="sr-only">(G then {letter})</span>
      <CommandShortcut aria-hidden className="flex gap-1 tracking-normal max-sm:hidden">
        <Kbd className={key}>G</Kbd>
        <Kbd className={key}>{letter}</Kbd>
      </CommandShortcut>
    </CommandItem>
  )
}

/** Marks a row search everywhere found, so the palette's own filter keeps it. */
const FOUND = 'found by search everywhere'
/** Marks a found definition: it scores just above the other found rows, so its group lists first. */
const DEFINITION = 'found definition'
/** A value no row has, so nothing is selected; an empty value would make cmdk select the first row. */
const NONE = 'nothing selected'
/** How many values the palette lists for some words. */
const VALUES_SHOWN = 5
/** Marks an example answer: it sorts last and never takes the selection on its own. */
const EXAMPLE = 'example answer'
/** Marks a row whose words are a long list of names, matched whole: letters scattered over them are no match. */
const WHOLE = 'matched whole'
/** The tools the app has a logo for, by their connector's id in words, so a search for one finds Integrations. */
const toolWords = Object.keys(logos).join(' ').replaceAll('-', ' ')

/**
 * The palette's own filter for its places and actions; a row the service found stays, in the
 * service's order, below the places and actions that match, and the example answers below those.
 */
const paletteFilter = (value: string, search: string, keywords?: string[]) => {
  if (keywords?.includes(FOUND)) return keywords.includes(DEFINITION) ? 0.011 : 0.01
  if (keywords?.includes(WHOLE) && !value.toLowerCase().includes(search.trim().toLowerCase()))
    return 0
  const score = defaultFilter(value, search, keywords)
  return keywords?.includes(EXAMPLE) && search ? Math.min(score, 0.005) : score
}

/** The row Enter takes: the first one, or none when the first is only an example answer. */
const firstRow = (list: HTMLElement | null) => {
  const row = list?.querySelector('[cmdk-item]:not([aria-disabled="true"])')
  return row && !row.hasAttribute('data-example') ? (row.getAttribute('data-value') ?? NONE) : NONE
}

// Search: shadcn's Command in a dialog, opened with Cmd K or the sidebar's Search. Sized as the
// Footnote app's search: 640 wide in the upper part of the screen, a 48px input row, 40px result rows
// with a type glyph, quiet group headers, and a row of key hints.
export function CommandPalette() {
  const domains = useDomains()
  // The example answers are only offered: a read that failed leaves them out, never the search.
  const examples = useQuery({ ...askExamplesQuery(), retryOnMount: false }).data ?? []
  const [open, setOpen] = React.useState(false)
  const [q, setQ] = React.useState('')
  // What the words find, from search everywhere; the last answer stays while the next one loads,
  // so the list doesn't jump as people type.
  const found = useQuery({ ...searchQuery(q), placeholderData: keepPreviousData }).data
  const hits = q.trim() ? found : undefined
  // A value has no page to search: the service finds it as "Applies to" does, a few of every
  // dimension's values, since a dimension can hold 100,000. Two letters at least.
  const words = q.trim()
  const scope = useQuery({
    ...scopeSearchQuery({ q: words }),
    enabled: words.length >= 2,
    placeholderData: keepPreviousData,
  }).data
  const values =
    words.length < 2
      ? []
      : (scope?.groups ?? [])
          .flatMap((g) => g.values.map((v) => ({ name: v.name, of: g.dimension.name })))
          .slice(0, VALUES_SHOWN)
  // The row Enter takes. cmdk picks the first row when the words change, but keeps the row it had
  // when the service's rows arrive, so it is set again whenever the results change, after cmdk
  // has sorted them.
  const [selected, setSelected] = React.useState(NONE)
  const list = React.useRef<HTMLDivElement>(null)
  // Set once the person moves the selection themselves, and kept until the words change: the
  // service's rows can arrive after the move, and the row moved to stays while it is shown.
  const moved = React.useRef(false)
  const results = hits
    ? [
        hits.definitions.map((d) => d.name),
        hits.items.map((f) => f.id),
        hits.domains.map((d) => d.id),
        hits.people.map((p) => p.name),
      ].join('|')
    : ''
  const valueRows = values.map((v) => `${v.of}/${v.name}`).join('|')
  const me = useMe()
  const { theme, setTheme } = useTheme()

  // Opened on words, such as those of a turn of Ask that stopped, it searches them at once.
  React.useEffect(
    () =>
      onOpen('palette', (words) => {
        if (words) setQ(words)
        setOpen(true)
      }),
    [],
  )
  React.useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (e.key === 'k' && (e.metaKey || e.ctrlKey)) {
        e.preventDefault()
        setOpen((o) => !o)
      }
    }
    document.addEventListener('keydown', down)
    return () => document.removeEventListener('keydown', down)
  }, [])

  const run = (fn: () => void) => () => {
    setOpen(false)
    fn()
  }
  // G then a letter goes to a place from anywhere (lib/go-to.ts); the Go to rows show the keys.
  const who = React.useEffectEvent(() => me)
  React.useEffect(() => listenForGoTo(who), [])
  React.useLayoutEffect(() => {
    moved.current = false
  }, [open, q])
  React.useEffect(() => {
    const frame = requestAnimationFrame(() => {
      const shown = list.current?.querySelector('[cmdk-item][aria-selected="true"]')
      if (!moved.current || !shown) setSelected(firstRow(list.current))
    })
    return () => cancelAnimationFrame(frame)
  }, [open, q, results, valueRows])
  const [wasOpen, setWasOpen] = React.useState(open)
  if (wasOpen !== open) {
    setWasOpen(open)
    if (!open) setQ('')
  }

  return (
    <CommandDialog
      open={open}
      onOpenChange={setOpen}
      title="Search"
      description="Search context and go anywhere"
    >
      <Command
        filter={paletteFilter}
        value={selected}
        onValueChange={setSelected}
        onKeyDown={(e) => {
          if (['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(e.key)) moved.current = true
        }}
      >
        <CommandInput
          placeholder="Search context, or type a place…"
          value={q}
          onValueChange={setQ}
        />
        <CommandList ref={list} onPointerMove={() => (moved.current = true)}>
          <CommandEmpty>Nothing found.</CommandEmpty>
          <CommandGroup heading="Go to">
            <GoItem place="Inbox" icon={<InboxIcon />} onGo={run} />
            <GoItem place="Ask" icon={<MessageSquareIcon />} onGo={run} />
            <GoItem place="Context" icon={<NotebookTextIcon />} onGo={run} />
            <GoItem place="Definitions" icon={<BookAIcon />} onGo={run} />
            <GoItem place="Settings" icon={<SettingsIcon />} onGo={run} />
            {me.admin && (
              <CommandItem
                value={`Settings Integrations ${toolWords}`}
                keywords={[WHOLE]}
                onSelect={run(() => navigate('/settings/integrations'))}
              >
                <PlugIcon />
                Integrations
              </CommandItem>
            )}
            {/* Anyone reads the domains, and sees and disconnects the agents they connected. */}
            <CommandItem
              value="Settings Domains and owners"
              onSelect={run(() => navigate('/settings/domains'))}
            >
              <SettingsIcon />
              Domains and owners
            </CommandItem>
            <CommandItem
              value="Settings Agents and access"
              onSelect={run(() => navigate('/settings/agents'))}
            >
              <SettingsIcon />
              Agents and access
            </CommandItem>
            <CommandItem onSelect={run(() => navigate('/help'))}>
              <CircleHelpIcon />
              Help
            </CommandItem>
          </CommandGroup>
          <CommandGroup className="border-t" heading="Do">
            <CommandItem onSelect={run(() => navigate('/context/new'))}>
              <PenLineIcon />
              Write context
            </CommandItem>
            {(me.admin || me.owns.length > 0) && (
              <CommandItem onSelect={run(() => navigate('/definitions/new'))}>
                <BookPlusIcon />
                New term
              </CommandItem>
            )}
            <CommandItem onSelect={run(() => openDock('ask'))}>
              <MessageSquareIcon />
              Ask in the side panel
            </CommandItem>
            <CommandItem onSelect={run(() => openOverlay('connect'))}>
              <PlugIcon />
              Connect an agent
            </CommandItem>
            <CommandItem onSelect={run(() => setTheme(theme === 'dark' ? 'light' : 'dark'))}>
              {theme === 'dark' ? <SunIcon /> : <MoonIcon />}
              {theme === 'dark' ? 'Light appearance' : 'Dark appearance'}
            </CommandItem>
          </CommandGroup>
          {!!hits?.definitions.length && (
            <CommandGroup className="border-t" heading="Definitions">
              {hits.definitions.map((d) => (
                <CommandItem
                  key={d.name}
                  value={`definition ${d.name}`}
                  keywords={[FOUND, DEFINITION]}
                  onSelect={run(() =>
                    // A family found by a variant's name opens naming it (S3).
                    openDock('def', d.name, { variant: d.variants?.matched ?? undefined }),
                  )}
                >
                  {/* A family is marked by its stack, on a phone too, where the words beside go. */}
                  {d.variants ? (
                    <FamilyGlyph className="text-current" />
                  ) : (
                    <TypeGlyph d={d} className="text-current" />
                  )}
                  <span className="min-w-0 flex-1 truncate">
                    {d.name}
                    {/* Found by one variant's name, a family says which, by what tells it apart. */}
                    {d.variants?.matched && (
                      <span className="text-muted-foreground">
                        {' '}
                        {variantPart(d.name, d.variants.matched)}
                      </span>
                    )}
                  </span>
                  <CommandShortcut className="tracking-normal max-sm:hidden">
                    {d.sameAs
                      ? `Other name for ${d.sameAs}`
                      : d.variants
                        ? `Family · ${d.variants.count.toLocaleString('en-GB')} ${d.variants.count === 1 ? 'variant' : 'variants'}`
                        : kindName(d)}
                  </CommandShortcut>
                </CommandItem>
              ))}
            </CommandGroup>
          )}
          {values.length > 0 && (
            <CommandGroup className="border-t" heading="Values">
              {values.map((v) => (
                <CommandItem
                  key={`${v.of}/${v.name}`}
                  value={`value ${v.of} ${v.name}`}
                  keywords={[FOUND]}
                  // The way a click on the value opens it: its dimension at its row, lit.
                  onSelect={run(() => openerOf({ kind: 'value', name: v.name, of: v.of }, me)?.())}
                >
                  <TagIcon />
                  <span className="min-w-0 flex-1 truncate">{v.name}</span>
                  <CommandShortcut className="tracking-normal max-sm:hidden">
                    Value of {v.of}
                  </CommandShortcut>
                </CommandItem>
              ))}
            </CommandGroup>
          )}
          {!!hits?.items.length && (
            <CommandGroup className="border-t" heading="Context">
              {hits.items.map((f) => (
                <CommandItem
                  key={f.id}
                  value={`context ${f.id} ${f.title}`}
                  keywords={[FOUND]}
                  onSelect={run(() => openDock('context', f.id))}
                >
                  <KindGlyph kind={f.kind} />
                  <span className="min-w-0 flex-1 truncate">{f.title}</span>
                  <CommandShortcut className="tracking-normal max-sm:hidden">
                    {domains[f.domain]?.name}
                  </CommandShortcut>
                </CommandItem>
              ))}
            </CommandGroup>
          )}
          {me.admin && !!hits?.domains.length && (
            <CommandGroup className="border-t" heading="Domains">
              {hits.domains.map((d) => (
                <CommandItem
                  key={d.id}
                  value={`domain ${d.id} ${d.name}`}
                  keywords={[FOUND]}
                  onSelect={run(() => navigate(`/settings/domains/${d.id}`))}
                >
                  <DomainDot id={d.id} />
                  <span className="min-w-0 flex-1 truncate">{d.name}</span>
                </CommandItem>
              ))}
            </CommandGroup>
          )}
          {me.admin && !!hits?.people.length && (
            <CommandGroup className="border-t" heading="People">
              {hits.people.map((p) => (
                <CommandItem
                  key={p.name}
                  value={`person ${p.name}`}
                  keywords={[FOUND]}
                  onSelect={run(() => navigate('/settings/people', { person: p.name }))}
                >
                  <UserIcon />
                  <span className="min-w-0 flex-1 truncate">{p.name}</span>
                </CommandItem>
              ))}
            </CommandGroup>
          )}
          <CommandGroup className="border-t" heading="Example answers">
            {examples.map((e) => (
              <CommandItem
                key={e.id}
                value={`example ${e.label}`}
                keywords={[EXAMPLE]}
                data-example=""
                onSelect={run(() => navigate('/ask', { example: e.id }))}
              >
                <MessageSquareIcon />
                {e.label}
              </CommandItem>
            ))}
          </CommandGroup>
        </CommandList>
        <CommandFooter>
          <span className="flex items-center gap-1.5">
            <Kbd>↑</Kbd>
            <Kbd>↓</Kbd>
            to move
          </span>
          <span className="flex items-center gap-1.5">
            <Kbd>↵</Kbd>
            to open
          </span>
          <span className="ml-auto flex items-center gap-1.5">
            <Kbd>Esc</Kbd>
            to close
          </span>
        </CommandFooter>
      </Command>
    </CommandDialog>
  )
}
