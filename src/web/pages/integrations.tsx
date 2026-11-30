import * as React from 'react'
import {
  ArrowLeftIcon,
  ArrowRightIcon,
  ArrowUpRightIcon,
  CheckIcon,
  ChevronDownIcon,
  CircleAlertIcon,
  CircleCheckIcon,
  ClockIcon,
  EllipsisIcon,
  EyeIcon,
  EyeOffIcon,
  GitPullRequestArrowIcon,
  InfoIcon,
  KeyRoundIcon,
  LoaderCircleIcon,
  LockIcon,
  PauseIcon,
  PlayIcon,
  PlugIcon,
  PlusIcon,
  PowerIcon,
  PowerOffIcon,
  RefreshCwIcon,
  SearchIcon,
  TriangleAlertIcon,
  XIcon,
} from '@/components/icons'
import { toast } from '@/lib/toast'
import { clockTime } from '@/lib/dates'
import { cn } from '@/lib/utils'
import { FILTER_FIELD, useClearFilters } from '@/lib/clear-filters'
import { PersonAvatar, WithAction } from '@/components/footnote/bits'
import { listOf } from '@/model/people'
import { Mark } from '@/components/footnote/mark'
import { marksExceptions } from '@/lib/marks'
import { ToolLogo } from '@/components/footnote/tool-logo'
import { Page } from '@/components/site-header'
import { CONNECTOR_REQUEST_URL } from '@domain/brand'
import { fieldVisible, noSecretStoreHost, noSecretStorePlain } from '@domain/connector-config'
import { Badge } from '@/components/ui/badge'
import { Collapsible, CollapsibleContent } from '@/components/ui/collapsible'
import { FoldTrigger } from '@/components/footnote/fold'
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group'
import { Button, buttonVariants } from '@/components/ui/button'
import { CopiedIcon, useCopied } from '@/components/footnote/copied-icon'
import { Checkbox } from '@/components/ui/checkbox'
import { GuideLink } from '@/components/footnote/guide-link'
import { FamiliesFound, type FoundCounts } from '@/components/footnote/families-found'
import { familyFoundKinds, foundKindWords, type FamilyFound } from '@domain/family-found'
import { FamilyGlyph } from '@/components/footnote/type-glyph'
import { useSelection, type RowSelection } from '@/hooks/use-selection'
import { useShowMore } from '@/hooks/use-show-more'
import { ShowMoreButton } from '@/components/footnote/show-more'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Field, FieldDescription, FieldGroup, FieldLabel } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from '@/components/ui/input-group'
import { Textarea } from '@/components/ui/textarea'
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { connectorById, connectors, definitionsOn } from '@/model/catalogue'
import {
  kindName,
  lacksSecretStore,
  type Activity,
  type ConnectField,
  type ConnectOption,
  type ConnectRead,
  type ConnectForm,
  type Connector,
  type ConnectScope,
  type ConnectStep,
  type ConnectTest,
  type ConnectValues,
  firstReadWords,
  type DocState,
  type Health,
  type IntegrationsView,
  type LeftOutView,
  type Source,
  type SourcePage,
  type When,
} from '@/model/integrations'
import { readEndedWords, sourceView, type SourceBanner } from '@/model/source-view'
import {
  canSave,
  flow,
  opening,
  rowsOf,
  startChoices,
  type Choices,
  type FlowEvent,
  type FlowState,
  type Testing,
} from '@/model/connect-flow'
import { sourceHealth } from '@domain/source-state'
import type { DomainId } from '@/model/items'
import { useConnectActions } from '@/lib/integrations'
import { readFailureLines } from '@/lib/read-failure'
import { href, navigate, setQuery, useRoute } from '@/lib/router'
import { useQuery } from '@tanstack/react-query'
import { api, toApiError } from '@/api'
import {
  connectFormQuery,
  integrationLeftOutQuery,
  integrationPageQuery,
  integrationsPageQuery,
  keptApartQuery,
  namesQuery,
  useWrite,
} from '@/api/queries'
import { Loadable, RowsSkeleton } from '@/components/footnote/load-state'
import { useDomainList, useDomains } from '@/lib/workspace'
import { useDefinitions } from '@/lib/definitions'
import { SettingsCrumbs } from '@/pages/settings'
import {
  Frame,
  FrameBody,
  FrameNumbers,
  FramePage,
  FrameFit,
  FrameStacked,
  FrameSection,
} from '@/components/footnote/frame'

// Settings > Integrations: the tools Footnote reads. Connected tools as rows (is it healthy, when did
// it last read, what is waiting), available tools as Efferd hairline cells below in two groups,
// Definitions and Context, and a link to request a connector. Each connected tool has one page with sections
// and no tabs; connecting is five steps on a full page. A sync never publishes.

// Numbers in the browser's own way of writing them (docs/design/copy.md): 1,136 in English.
const plural = (n: number, one: string) =>
  `${n.toLocaleString('en-GB')} ${one}${n === 1 ? '' : 's'}`

/** What a definitions tool calls a group of its metrics: a view, unless it says otherwise. */
const groupOf = (c: Connector | undefined) => c?.group ?? { one: 'view', many: 'views' }
const capitalized = (words: string) => words.charAt(0).toUpperCase() + words.slice(1)
/** So many groups, with the word written whole for one and for more: 1 view, 7 semantic models. */
const groupCount = (n: number, group: { one: string; many: string }) =>
  n === 1 ? `1 ${group.one}` : `${n.toLocaleString('en-GB')} ${group.many}`

const crumbs = (...rest: { label: string; href?: string }[]) => (
  <SettingsCrumbs
    trail={[
      { label: 'Settings', href: '/settings/general' },
      { label: 'Integrations', href: '/settings/integrations' },
      ...rest,
    ]}
  />
)

const healthLook: Record<Health, { label: string; icon: React.ReactNode; cls: string }> = {
  healthy: { label: 'Healthy', icon: <CircleCheckIcon />, cls: 'border-good/35 text-good' },
  failed: {
    label: 'Failed',
    icon: <CircleAlertIcon />,
    cls: 'border-destructive/40 text-destructive',
  },
  reauth: {
    label: 'Needs a new key',
    icon: <KeyRoundIcon />,
    cls: 'border-caution/45 text-caution',
  },
  paused: { label: 'Paused', icon: <PauseIcon />, cls: 'text-muted-foreground' },
}

/** A definitions integration paused is off (CON-120), and its badge says so. */
function HealthBadge({ health, off = false }: { health: Health; off?: boolean }) {
  const h = healthLook[health]
  return (
    <Badge variant="outline" className={cn('gap-1 font-normal [&>svg]:size-3', h.cls)}>
      {off && health === 'paused' ? <PowerOffIcon /> : h.icon}
      {off && health === 'paused' ? 'Off' : h.label}
    </Badge>
  )
}

/** A read that is pending: waiting for the job's next turn, or running now. */
const readLook = {
  queued: { label: 'Queued', icon: <ClockIcon />, cls: 'text-muted-foreground' },
  reading: {
    label: 'Reading',
    icon: <LoaderCircleIcon className="animate-spin" />,
    cls: 'border-primary/35 text-primary',
  },
}

/** A source's read that is queued or running, the two a page waits on; null for none. */
const pendingOf = (source: Source) =>
  source.state.intent === 'active' && source.state.read !== 'scheduled' ? source.state.read : null
/** Whether an admin paused reading a source. */
const isPaused = (source: Source) => source.state.intent === 'paused'

function ReadBadge({ read }: { read: 'queued' | 'reading' }) {
  const look = readLook[read]
  return (
    <Badge variant="outline" className={cn('gap-1 font-normal [&>svg]:size-3', look.cls)}>
      {look.icon}
      {look.label}
    </Badge>
  )
}

const dotCls = { ok: 'bg-good', changed: 'bg-caution', failed: 'bg-destructive' }

// The connector pages are built from the shared square frames (components/footnote/frame.tsx).
const Panel = Frame
function PanelSection(props: React.ComponentProps<typeof FrameSection>) {
  return <FrameSection level={3} {...props} />
}

const Numbers = FrameNumbers

/** How a family stands on a source's page: published, waiting in the Inbox, or a look alike. */
const familyState = {
  published: { words: 'Published', dot: 'bg-good', text: '' },
  waiting: {
    words: 'Waits in the Inbox',
    dot: 'bg-muted-foreground',
    text: 'text-muted-foreground',
  },
  alike: { words: 'Look alike: waits for a yes', dot: 'bg-caution', text: 'text-caution' },
  split: { words: 'Split into metrics', dot: 'bg-muted-foreground', text: 'text-muted-foreground' },
  apart: { words: 'Kept separate', dot: 'bg-muted-foreground', text: 'text-muted-foreground' },
} as const

/**
 * How a family is made in the tool, as its model writes it: open while the source holds none, so
 * the page answers where a family is set. Nothing for a tool whose model cannot say.
 */
function MakeFamily({ c, open }: { c: Connector; open: boolean }) {
  if (!c.familyExample) return null
  return (
    <Collapsible defaultOpen={open} className="border-t">
      <FoldTrigger label={`Make a family in ${c.name}`} className="px-4 md:px-5" />
      <CollapsibleContent className="flex flex-col gap-3 px-4 pb-4 text-sm md:px-5">
        <Recipe
          recipe={{
            lead: "Under each variant's meta, name the family and the value that tells it apart. Two metrics are enough. The next read finds it, and an owner publishes it in the Inbox.",
            code: c.familyExample,
          }}
        />
        <GuideLink slug="metric-variants" />
      </CollapsibleContent>
    </Collapsible>
  )
}

/**
 * The families of metrics a definitions source holds (FR-142, D1), always shown (A): those its
 * reads found that wait for an owner on the Names card, those published, and those kept apart,
 * each with how it was found, and where they are decided. With none, what a family is, and how to
 * make one in the tool.
 */
function SourceFamilies({ source, c, metrics }: { source: string; c: Connector; metrics: number }) {
  const names = useQuery(namesQuery())
  const keptApart = useQuery(keptApartQuery()).data
  const definitions = useDefinitions()
  const domains = useDomains()
  const n = (x: number) => x.toLocaleString('en-GB')
  const tool = c.name
  const waiting = (names.data?.names ?? []).filter(
    (name) =>
      name.family && name.source === source && name.state !== 'left_out' && !name.linked.length,
  )
  const published = definitions.filter((d) => d.family && d.source === source)
  // Kept apart: a family split since, or metrics kept separate when published, read from here.
  const apart = (keptApart ?? []).filter((kept) =>
    kept.metrics.some((m) => definitions.some((d) => d.name === m && d.source === source)),
  )
  const all = [
    ...waiting.map((name) => ({ found: name.family!.found, variants: name.family!.variants })),
    ...published.map((d) => ({ found: d.family!.found, variants: d.family!.variants.length })),
  ]
  const title = (
    <span className="flex items-center gap-2">
      <FamilyGlyph className="size-4" />
      Families
    </span>
  )
  if (!all.length && !apart.length)
    return (
      <PanelSection
        title={title}
        description={`Metrics that are one metric with variants, such as Revenue in each currency. ${tool} has none: ${metrics === 1 ? 'its 1 metric is' : `each of its ${n(metrics)} metrics is`} its own.`}
      >
        <FrameBody className="flex flex-col gap-4">
          <div className="flex flex-col gap-1.5 text-sm text-muted-foreground">
            <p>
              A family is found in four ways: declared in {tool}, from the calculation, from a rate,
              or by names that look alike. The last waits for an owner&apos;s yes.
            </p>
            <p>A currency or a channel kept as a dimension needs no family at all.</p>
          </div>
        </FrameBody>
        <MakeFamily c={c} open />
      </PanelSection>
    )
  const found = Object.fromEntries(
    familyFoundKinds.map((kind) => [kind, all.filter((f) => f.found === kind).length]),
  ) as FoundCounts
  const inFamilies = all.reduce((sum, f) => sum + f.variants, 0)
  const alike = waiting.filter(
    (name) => name.state === 'flagged' && name.family!.found === 'names',
  ).length
  const ready = waiting.filter((name) => name.state === 'ready').length
  const look = waiting.length - alike - ready
  const owners = [...new Set(waiting.flatMap((name) => (name.areaId ? [name.areaId] : [])))]
  const ownerOf = `an owner of ${listOf(owners.map((id) => domains[id]?.name ?? id))}`
  const whose = !owners.length
    ? 'an admin'
    : waiting.every((name) => name.areaId)
      ? ownerOf
      : `${ownerOf} or an admin`
  const familyCount = (x: number) => (x === 1 ? '1 family' : `${n(x)} families`)
  const parts = [
    alike && `${n(alike)} ${alike === 1 ? 'looks' : 'look'} alike`,
    look && `${n(look)} ${look === 1 ? 'needs' : 'need'} a look first`,
  ].filter(Boolean)
  const rest = parts.length
    ? ` ${parts.join(' and ')}; ${ready ? `${n(ready)} ${ready === 1 ? 'is' : 'are'} ready.` : 'none is ready yet.'}`
    : ready === waiting.length
      ? waiting.length === 1
        ? ' It is ready to publish.'
        : ' All are ready to publish.'
      : ''
  const variantsBy = (count: number, by: readonly string[]) =>
    `${n(count)}${by.length ? ` by ${listOf([...by])}` : ''}`
  const foundWords = (kind: FamilyFound | undefined) =>
    kind ? capitalized(foundKindWords(kind, tool)) : 'Not said'
  const rows = [
    ...published.map((d) => ({
      key: `d:${d.name}`,
      name: d.name,
      page: href(`/definitions/${encodeURIComponent(d.name)}`),
      found: foundWords(d.family!.found),
      variants: variantsBy(d.family!.variants.length, d.family!.by),
      state: familyState.published,
    })),
    ...waiting.map((name) => ({
      key: `n:${name.name}`,
      name: name.name,
      page: null,
      found: foundWords(name.family!.found),
      variants: variantsBy(name.family!.variants, name.family!.by),
      state:
        name.state === 'flagged' && name.family!.found === 'names'
          ? familyState.alike
          : familyState.waiting,
    })),
    ...apart.map((kept) => ({
      key: `a:${kept.how}:${kept.name}`,
      name: kept.name,
      page: href('/definitions', { show: 'families' }),
      // Kept apart, it is no family: how one would be found is not kept.
      found: '–',
      // No family holds them: they are metrics, each on its own.
      variants: `${n(kept.metrics.length)} metrics`,
      state: kept.how === 'split' ? familyState.split : familyState.apart,
    })),
  ]
  return (
    <PanelSection
      title={title}
      description={
        all.length
          ? `${familyCount(all.length)} in ${n(inFamilies)} of ${n(metrics)} metrics. Each is one metric in Definitions and for agents, with its variants.`
          : `None of ${tool}'s metrics is in a family now. Each kept apart below stands on its own.`
      }
      action={
        published.length > 0 || apart.length > 0 ? (
          <Button variant="outline" onClick={() => navigate('/definitions', { show: 'families' })}>
            See them in Definitions
          </Button>
        ) : undefined
      }
    >
      {all.length > 0 && (
        <FrameBody className="flex flex-col gap-4">
          <FamiliesFound found={found} tool={tool} />
          {waiting.length > 0 && (
            <div className="flex flex-wrap items-center gap-x-4 gap-y-3 rounded-frame bg-primary/8 px-4 py-3 text-sm">
              <p className="min-w-0 flex-1 basis-64">
                {waiting.length === all.length
                  ? `${waiting.length === 1 ? 'It waits' : `All ${n(waiting.length)} wait`}`
                  : `${familyCount(waiting.length)} ${waiting.length === 1 ? 'waits' : 'wait'}`}{' '}
                in the Inbox for {whose}. Nothing is published before.{rest}
              </p>
              <Button
                onClick={() => navigate('/inbox', { card: 'names:waiting', show: 'families' })}
              >
                Review families
              </Button>
            </div>
          )}
        </FrameBody>
      )}
      <DataTable
        head={['Family', 'How it was found', 'Variants', 'State']}
        rows={rows.map((row) => [
          <span key="n" className="flex items-center gap-2 font-medium">
            <FamilyGlyph className="size-4 shrink-0 text-muted-foreground" />
            {row.page ? (
              <a
                href={row.page}
                className="rounded-sm underline decoration-foreground/25 underline-offset-4 outline-none hover:decoration-foreground focus-visible:ring-3 focus-visible:ring-ring/50"
              >
                {row.name}
              </a>
            ) : (
              row.name
            )}
          </span>,
          <span key="f" className="text-muted-foreground">
            {row.found}
          </span>,
          row.variants,
          <span key="s" className={cn('inline-flex items-center gap-1.5', row.state.text)}>
            <span aria-hidden className={cn('size-1.5 rounded-full', row.state.dot)} />
            {row.state.words}
          </span>,
        ])}
      />
      <MakeFamily c={c} open={false} />
    </PanelSection>
  )
}

function DataTable({
  head,
  rows,
  align,
}: {
  head: string[]
  rows: React.ReactNode[][]
  align?: ('left' | 'right')[]
}) {
  const stacked = (
    <FrameStacked columns={head.map((label, i) => ({ label, align: align?.[i] }))} rows={rows} />
  )
  return (
    <FrameFit stacked={stacked}>
      <table className="w-full text-sm">
        <thead>
          <tr className="bg-band text-xs text-muted-foreground">
            {head.map((h, i) => (
              <th
                key={h}
                className={cn(
                  'h-9 px-4 font-medium whitespace-nowrap md:px-5',
                  align?.[i] === 'right' ? 'text-right' : 'text-left',
                )}
              >
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i} className="border-t">
              {r.map((c, j) => (
                <td
                  key={j}
                  className={cn(
                    'h-row-table px-4 align-middle md:px-5',
                    align?.[j] === 'right' && 'text-right tabular-nums',
                  )}
                >
                  {c}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </FrameFit>
  )
}

/** A domain's owners by name: a row of small discs alone said nothing, to eyes or a screen reader. */
function Owners({ domain }: { domain?: DomainId }) {
  const domains = useDomains()
  if (!domain) return <span className="text-muted-foreground">shared</span>
  const owners = domains[domain]?.owners ?? []
  return owners.length ? (
    <span className="line-clamp-2">{listOf(owners)}</span>
  ) : (
    <span className="text-muted-foreground">No owner yet</span>
  )
}

function NoDomain() {
  return (
    <Badge
      variant="outline"
      className="gap-1 border-caution/45 font-normal text-caution [&>svg]:size-3"
    >
      <TriangleAlertIcon />
      No domain
    </Badge>
  )
}

function ActivityList({ items }: { items: Activity[] }) {
  return (
    <ul className="border-t">
      {items.map((a) => (
        <li
          key={a.when}
          className="grid grid-cols-(--cols-lead-30) gap-x-4 gap-y-0.5 border-t px-4 py-3 text-sm first:border-t-0 sm:grid-cols-(--cols-sync-row) md:px-5"
        >
          <span className="text-muted-foreground tabular-nums">{a.when}</span>
          <span className="flex items-center gap-2">
            <span aria-hidden className={cn('size-2 rounded-full', dotCls[a.tone])} />
            {a.what}
          </span>
          <span className="col-span-2 text-muted-foreground sm:col-span-1">{a.detail}</span>
        </li>
      ))}
    </ul>
  )
}

function Connection({
  rows,
  actions,
  after,
}: {
  rows: [string, React.ReactNode][]
  actions: React.ReactNode
  /** What Test connection found, under the actions. */
  after?: React.ReactNode
}) {
  return (
    <>
      <dl className="border-t">
        {rows.map(([k, v]) => (
          <div
            key={k}
            className="grid gap-1 border-t px-4 py-3 text-sm first:border-t-0 sm:grid-cols-(--cols-lead-44) md:px-5"
          >
            <dt className="text-muted-foreground">{k}</dt>
            <dd className="min-w-0 break-words">{v}</dd>
          </div>
        ))}
      </dl>
      <div className="flex flex-wrap items-center gap-2 border-t px-4 py-3 md:px-5">{actions}</div>
      {after}
    </>
  )
}

/* ---------- the catalog ---------- */

/** When a tool reads next, on its row: "07:00" today, "tomorrow", or the day. */
const nextWords = (next: When) =>
  next.day === 'Today' ? next.time : next.day === 'Tomorrow' ? 'tomorrow' : next.day

/** A day as it reads inside a sentence: "today", "21 Oct". */
const inSentence = (day: string) => (/^[A-Z][a-z]+$/.test(day) ? day.toLowerCase() : day)

/**
 * When a source whose key was refused was last tried, in words: "Tried again at 11:00", or "Tried
 * on 21 Oct at 06:00" after one refusal. It is not paused: each read tries the key again.
 */
const triedWords = ({ day, time }: When, failures: number) => {
  const on = day === 'Today' ? '' : inSentence(day) === day ? `on ${day} ` : `${inSentence(day)} `
  return `${failures > 1 ? 'Tried again' : 'Tried'} ${on}at ${time}`
}

/** What a connected tool holds, in one line on its row. */
function RowDetail({ source }: { source: Source }) {
  const { definitions: d, documents: docs } = source
  const group = groupOf(connectorById(source.connector))
  if (d)
    return (
      <>
        {plural(d.metrics, 'metric')} and {plural(d.dimensions, 'dimension')}
        {d.noDomain > 0 && (
          <>
            . {groupCount(d.noDomain, group)} {d.noDomain === 1 ? 'has' : 'have'} no domain
          </>
        )}
      </>
    )
  if (!source.last)
    return (
      <>
        First read {firstReadWords(source.state)}. Suggestions go to the owners of each folder's
        domain
      </>
    )
  return (
    <>
      {plural(docs?.held ?? 0, 'document')}.{' '}
      {docs?.waiting && source.inbox ? (
        <>
          <a
            href={source.inbox}
            className="font-medium text-primary underline-offset-4 hover:underline"
          >
            {plural(docs.waiting, 'suggestion')}
          </a>{' '}
          waiting for owners
        </>
      ) : (
        'No suggestions waiting'
      )}
    </>
  )
}

/** The tools whose row is marked: a read that failed, and a key to replace. */
const markedHealth = (s: Source) => {
  const h = sourceHealth(s.state)
  return h === 'failed' || h === 'reauth'
}

/**
 * A row's state when it is not healthy. A failed read and a refused key are the exceptions, marked
 * (unless `plain`: every row has one); paused is a badge. A read that is queued or running is a
 * badge of its own, beside this.
 */
function RowHealth({ source, plain }: { source: Source; plain: boolean }) {
  const h = sourceHealth(source.state)
  if (!markedHealth(source))
    return <HealthBadge health={h} off={connectorById(source.connector)?.kind === 'definitions'} />
  const words = healthLook[h].label
  return (
    <span>
      {plain ? (
        <span className="font-medium">{words}</span>
      ) : (
        <Mark role={h === 'failed' ? 'wrong' : 'needs'}>{words}</Mark>
      )}
      {source.lastGood && (
        <span className="text-muted-foreground">
          , last good read {inSentence(source.lastGood.day)}, {source.lastGood.time}
        </span>
      )}
    </span>
  )
}

function ConnectedRow({
  source,
  state,
  plain,
}: {
  source: Source
  state: string | null
  plain: boolean
}) {
  const c = connectorById(source.connector)!
  const h = sourceHealth(source.state)
  const pending = pendingOf(source)
  const next = source.state.intent === 'active' ? source.state.next : null
  return (
    <li className="grid grid-cols-(--cols-around) items-center gap-x-3 gap-y-1 border-t px-4 py-3 first:border-t-0 md:px-5 @3xl/main:grid-cols-(--cols-source)">
      <ToolLogo c={c} />
      <div className="min-w-0">
        <p className="flex flex-wrap items-center gap-2 text-sm font-medium">
          {c.label}
          <Badge variant="secondary" className="font-normal">
            {kindName[c.kind]}
          </Badge>
        </p>
        <p className="truncate text-xs text-muted-foreground">
          <RowDetail source={source} />
        </p>
      </div>
      <div className="col-span-3 col-start-2 row-start-2 text-xs @3xl/main:col-span-1 @3xl/main:col-start-auto @3xl/main:row-start-auto">
        {pending ? (
          <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <ReadBadge read={pending} />
            {h === 'healthy' ? (
              <span className="text-muted-foreground">
                {source.last
                  ? `Last read ${inSentence(source.last.at.day)}, ${source.last.at.time}`
                  : 'Not read yet'}
              </span>
            ) : (
              <RowHealth source={source} plain={plain} />
            )}
          </span>
        ) : h === 'healthy' ? (
          <span className="flex items-center gap-1.5">
            <span aria-hidden className={cn('size-2 rounded-full', dotCls.ok)} />
            <span>
              {source.last ? (
                <>
                  Read {inSentence(source.last.at.day)}, {source.last.at.time}
                  {next && <span className="text-muted-foreground">, next {nextWords(next)}</span>}
                </>
              ) : (
                <>
                  Not read yet
                  {next && (
                    <span className="text-muted-foreground">, first read at {next.time}</span>
                  )}
                </>
              )}
            </span>
          </span>
        ) : (
          <RowHealth source={source} plain={plain} />
        )}
      </div>
      <Button
        variant="outline"
        className="col-start-3 row-start-1 @3xl/main:col-start-4"
        onClick={() =>
          navigate(`/settings/integrations/${source.id}`, state ? { state } : undefined)
        }
      >
        Manage
      </Button>
    </li>
  )
}

/**
 * A tool that can be connected. A definitions tool while another is on (`on`) says why it waits,
 * and where to turn that one off: one definitions integration is on at a time (CON-120).
 */
function AvailableCell({
  c,
  on,
}: {
  c: Connector
  on?: { source: Source; c: Connector } | undefined
}) {
  return (
    <div className="flex min-h-44 flex-col gap-2 border-r border-b bg-background p-4 md:p-5">
      <div className="flex items-start justify-between gap-2">
        <ToolLogo c={c} />
        <Badge variant="secondary" className="font-normal">
          {kindName[c.kind]}
        </Badge>
      </div>
      <h4 className="mt-1 text-sm font-medium">{c.label}</h4>
      <p className="text-sm text-muted-foreground">{c.blurb}</p>
      <div className="mt-auto pt-2">
        {on ? (
          <p className="text-sm text-muted-foreground">
            One definitions integration is on at a time. To connect {c.label}, turn{' '}
            <a
              href={`/settings/integrations/${on.source.id}`}
              className="font-medium text-primary underline-offset-4 hover:underline"
            >
              {on.c.label}
            </a>{' '}
            off first.
          </p>
        ) : (
          <a
            href={`/settings/integrations/${c.id}/connect`}
            className="inline-flex items-center gap-1 text-sm font-medium text-primary underline-offset-4 hover:underline"
          >
            Connect <ArrowRightIcon className="size-3.5" aria-hidden />
          </a>
        )}
      </div>
    </div>
  )
}

/** The catalog's order: the connected rows read in the order the cells do. */
const catalogOrder = (a: Source, b: Source) =>
  connectors.findIndex((c) => c.id === a.connector) -
  connectors.findIndex((c) => c.id === b.connector)

export function IntegrationsPage() {
  const load = useQuery(integrationsPageQuery())
  return (
    <Page
      title={
        <SettingsCrumbs
          trail={[{ label: 'Settings', href: '/settings/general' }, { label: 'Integrations' }]}
        />
      }
      actions={
        <a
          href={CONNECTOR_REQUEST_URL}
          target="_blank"
          rel="noreferrer"
          className={cn(buttonVariants({ variant: 'outline' }))}
        >
          <PlusIcon data-icon="inline-start" />
          <span className="max-sm:sr-only">Request an integration</span>
          <ArrowUpRightIcon data-icon="inline-end" className="max-sm:hidden" />
        </a>
      }
    >
      <FramePage>
        <Panel>
          <FrameSection
            title="Integrations"
            description="The tools definitions and context are read from. They are only read, and reading never publishes: definitions arrive as a read-only copy, and documents become suggestions for their owners."
          />
          <Loadable what="Integrations" skeleton={<RowsSkeleton rows={4} />} query={load}>
            {load.data && <IntegrationsBody view={load.data} />}
          </Loadable>
        </Panel>
        <p className="text-xs text-muted-foreground">
          Your workspace keeps no numbers: a tool is read for what it defines, never for its data.
        </p>
      </FramePage>
    </Page>
  )
}

function IntegrationsBody({ view }: { view: IntegrationsView }) {
  const { query } = useRoute()
  const state = query.get('state')
  const [text, setText] = React.useState('')
  useClearFilters(!!text, () => setText(''))
  const q = text.trim().toLowerCase()
  const matches = (c: Connector) => `${c.label} ${c.name} ${c.blurb}`.toLowerCase().includes(q)
  const sources = [...view.sources].sort(catalogOrder)
  const connected = new Set(sources.map((s) => s.connector))
  const rows = sources.filter((s) => matches(connectorById(s.connector)!))
  // Available holds only what this install can connect.
  const cells = connectors.filter(
    (c) => matches(c) && !connected.has(c.id) && view.connectable.includes(c.id),
  )
  const refused = sources.find((s) => sourceHealth(s.state) === 'reauth')
  const refusedTool = refused && connectorById(refused.connector)
  // One definitions integration is on at a time (CON-120): another is connected once it is off.
  const on = definitionsOn(sources)
  // Nothing connected starts with definitions: the first definitions tool that can be connected.
  const firstTool = connectors.find(
    (c) => c.kind === 'definitions' && view.connectable.includes(c.id),
  )

  return (
    <>
      {refused && refusedTool && (
        <div
          role="alert"
          className="flex items-start gap-3 border-t bg-caution/8 px-4 py-4 text-sm md:px-5"
        >
          <TriangleAlertIcon aria-hidden className="mt-0.5 size-4 shrink-0 text-caution" />
          <WithAction
            action={
              <Button
                onClick={() =>
                  navigate(`/settings/integrations/${refused.id}/connect`, { step: '2' })
                }
              >
                Replace key
              </Button>
            }
          >
            <p>
              <span className="font-medium">{refusedTool.name} needs a new key.</span>{' '}
              {sentence(refused.failure ?? 'the key was refused')}.
              {refused.last && ` ${triedWords(refused.last.at, refused.failures)}.`} Published
              context is not affected.
            </p>
          </WithAction>
        </div>
      )}
      <div className="flex flex-wrap items-center gap-2 border-t px-4 py-3 md:px-5">
        <div className="relative min-w-0 flex-1 basis-56">
          <SearchIcon
            className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground"
            aria-hidden
          />
          <Input
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="Search integrations"
            aria-label="Search integrations"
            {...FILTER_FIELD}
            className="pl-8 text-sm"
          />
        </div>
      </div>
      <PanelSection title="Connected">
        {sources.length === 0 ? (
          <div className="mx-4 mb-4 flex flex-col items-center gap-3 rounded-frame border border-dashed px-6 py-10 text-center md:mx-5">
            <span className="grid size-10 place-items-center rounded-md border bg-muted">
              <PlugIcon className="size-5" aria-hidden />
            </span>
            <p className="font-medium">Nothing connected yet</p>
            <p className="max-w-md text-sm text-muted-foreground">
              Connect your definitions so your workspace knows which metrics exist and can tell
              owners when one changes. Agents get your context either way.
            </p>
            <div className="flex flex-wrap justify-center gap-2">
              {firstTool && (
                <Button onClick={() => navigate(`/settings/integrations/${firstTool.id}/connect`)}>
                  Connect {firstTool.name}
                </Button>
              )}
              <Button
                variant="outline"
                onClick={() =>
                  document.getElementById('available')?.scrollIntoView({ behavior: 'smooth' })
                }
              >
                Browse integrations
              </Button>
            </div>
          </div>
        ) : rows.length === 0 ? (
          <p className="px-4 pb-4 text-sm text-muted-foreground md:px-5">
            None of the connected tools match.
          </p>
        ) : (
          <ul className="border-t">
            {rows.map((s) => (
              <ConnectedRow
                key={s.id}
                source={s}
                state={state}
                plain={!marksExceptions(rows, markedHealth)}
              />
            ))}
          </ul>
        )}
      </PanelSection>
      <PanelSection
        title="Available"
        description="Definitions say what exists. Context is what people know."
      >
        {/* Hairline cells: each cell draws its right and bottom line, and the panel clips the outer ones. */}
        <div
          id="available"
          className="-mr-px -mb-px grid border-t @xl/main:grid-cols-2 @4xl/main:grid-cols-3"
        >
          {cells.map((c) => (
            <AvailableCell key={c.id} c={c} on={c.kind === 'definitions' ? on : undefined} />
          ))}
          <div className="flex min-h-44 flex-col gap-2 border-r border-b bg-background p-4 md:p-5">
            <span className="grid size-8 place-items-center rounded-md border border-dashed text-muted-foreground">
              <PlusIcon className="size-4" aria-hidden />
            </span>
            <h4 className="mt-1 text-sm font-medium">Request an integration</h4>
            <p className="text-sm text-muted-foreground">
              Tell us which tool holds your definitions or context, in an issue on GitHub.
            </p>
            <a
              href={CONNECTOR_REQUEST_URL}
              target="_blank"
              rel="noreferrer"
              className="mt-auto inline-flex w-fit items-center gap-1 pt-2 text-sm font-medium text-primary underline-offset-4 hover:underline"
            >
              Open an issue <ArrowUpRightIcon className="size-3.5" aria-hidden />
            </a>
          </div>
        </div>
      </PanelSection>
    </>
  )
}

/** Words that start a sentence: their first letter a capital. */
const sentence = (words: string) => words.replace(/^./, (c) => c.toUpperCase())

/* ---------- a connector's page ---------- */

const docLook: Record<DocState, string> = {
  waiting: 'border-primary/35 text-primary',
  published: 'border-good/35 text-good',
  returned: 'text-muted-foreground',
  declined: 'text-muted-foreground',
  withdrawn: 'text-muted-foreground',
  held: 'text-muted-foreground',
  skipped: 'border-caution/45 text-caution',
  gone: 'text-muted-foreground',
}
const docLabel: Record<DocState, string> = {
  waiting: 'Suggestion waiting',
  published: 'Published',
  returned: 'Returned',
  declined: 'Declined',
  withdrawn: 'Withdrawn',
  held: 'Waiting for the next read',
  skipped: 'Skipped',
  gone: 'Gone from the tool',
}

/**
 * Test connection on a definitions tool's page (T2): the tool as it is saved, set up here or on
 * the server, checked and read once, for an admin to see it works or what to fix. Nothing is kept,
 * and an answer to an older test is dropped.
 */
function useSourceTest(id: string) {
  const [test, setTest] = React.useState<(Testing & { at: Date }) | null>(null)
  const runs = React.useRef(0)
  const run = async () => {
    const at = ++runs.current
    const started = { run: at, of: id, running: true, result: null, error: null, at: new Date() }
    setTest(started)
    try {
      const result = await api.checkIntegration({ id })
      if (runs.current === at) setTest({ ...started, running: false, result, at: new Date() })
    } catch (e: unknown) {
      if (runs.current === at)
        setTest({ ...started, running: false, error: toApiError(e).message, at: new Date() })
    }
  }
  return { test, run }
}

/** What Test connection found on a tool's page, under its Connection section. */
function SourceTested({
  test,
  c,
}: {
  test: NonNullable<ReturnType<typeof useSourceTest>['test']>
  c: Connector
}) {
  return (
    <div className="flex flex-col gap-2 border-t px-4 py-3 md:px-5">
      {!test.running && (
        <p className="text-xs text-muted-foreground">
          Tested at {clockTime(test.at)}. Nothing was kept, and nothing changed.
        </p>
      )}
      <Checks test={test} tool={c.name} saved group={groupOf(c)} />
    </div>
  )
}

/** Pauses reading a tool, or lets it go on, and says so. */
function usePauseReading(source: Source, c: Connector) {
  const write = useWrite()
  const definitions = c.kind === 'definitions'
  return (paused: boolean) =>
    void write('pauseIntegration', { id: source.id, paused }).then(
      () =>
        definitions
          ? toast(paused ? `${c.label} is off` : `${c.label} is on`, {
              description: paused
                ? "Its definitions are not listed and agents don't get them. Turn it on from this page."
                : 'It is queued to be read.',
            })
          : toast(paused ? `Reading paused for ${c.label}` : `Reading resumed for ${c.label}`, {
              description: paused
                ? 'Open suggestions stay in the Inbox. Resume from this menu.'
                : 'It is queued to be read.',
            }),
      (e: unknown) =>
        toast(
          definitions
            ? `Couldn't turn ${c.label} ${paused ? 'off' : 'on'}`
            : paused
              ? `Couldn't pause ${c.label}`
              : `Couldn't resume ${c.label}`,
          { description: toApiError(e).message },
        ),
    )
}

/**
 * Pause reading a context tool, or resume it. A definitions integration is turned off or on
 * instead (CON-120): off, its definitions are not listed and agents don't get them, so it asks
 * first; and it is turned on only while no other one is on (`other`).
 */
function useSwitch(source: Source, c: Connector, other: Connector | undefined) {
  const pause = usePauseReading(source, c)
  const paused = isPaused(source)
  const [asking, setAsking] = React.useState(false)
  if (c.kind !== 'definitions')
    return {
      label: paused ? 'Resume reading' : 'Pause reading',
      icon: paused ? <PlayIcon /> : <PauseIcon />,
      disabled: false,
      act: () => pause(!paused),
      dialog: null,
    }
  return {
    label: paused ? 'Turn on' : 'Turn off',
    icon: paused ? <PowerIcon /> : <PowerOffIcon />,
    disabled: paused && other !== undefined,
    act: () => (paused ? pause(false) : setAsking(true)),
    dialog: (
      <TurnOffDialog c={c} open={asking} onOpenChange={setAsking} onTurnOff={() => pause(true)} />
    ),
  }
}

function TurnOffDialog({
  c,
  open,
  onOpenChange,
  onTurnOff,
}: {
  c: Connector
  open: boolean
  onOpenChange: (o: boolean) => void
  onTurnOff: () => void
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Turn {c.label} off?</DialogTitle>
          <DialogDescription>
            Its definitions leave Definitions and agents stop getting them. Context that relies on
            one stays published, marked as relying on an integration that is off. One definitions
            integration is on at a time, so this makes room for another.
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Keep it on
          </Button>
          <Button
            onClick={() => {
              onOpenChange(false)
              onTurnOff()
            }}
          >
            Turn off
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

function ConnectorMenu({
  source,
  c,
  other,
  onDisconnect,
}: {
  source: Source
  c: Connector
  other: Connector | undefined
  onDisconnect: () => void
}) {
  const turn = useSwitch(source, c, other)
  // Whoever runs the server set its own tools up: their settings are theirs to change.
  const own = source.added === null
  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger
          render={<Button variant="outline" size="icon" aria-label={`More for ${c.label}`} />}
        >
          <EllipsisIcon />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-48">
          <DropdownMenuItem disabled={turn.disabled} onClick={turn.act}>
            {turn.icon}
            {turn.label}
          </DropdownMenuItem>
          {!own && (
            <>
              <DropdownMenuItem
                onClick={() =>
                  navigate(`/settings/integrations/${source.id}/connect`, { step: '2' })
                }
              >
                <KeyRoundIcon />
                Change settings
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem variant="destructive" onClick={onDisconnect}>
                <XIcon />
                Disconnect
              </DropdownMenuItem>
            </>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
      {turn.dialog}
    </>
  )
}

/** The switch of `useSwitch` as a button of the Connection section. */
function PauseButton({
  source,
  c,
  other,
}: {
  source: Source
  c: Connector
  other: Connector | undefined
}) {
  const turn = useSwitch(source, c, other)
  return (
    <>
      <Button variant="outline" disabled={turn.disabled} onClick={turn.act}>
        {React.cloneElement(turn.icon, { 'data-icon': 'inline-start' })}
        {turn.label}
      </Button>
      {turn.dialog}
    </>
  )
}

function DisconnectDialog({
  source,
  c,
  open,
  onOpenChange,
}: {
  source: Source
  c: Connector
  open: boolean
  onOpenChange: (o: boolean) => void
}) {
  const { disconnect } = useConnectActions()
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Disconnect {c.label}?</DialogTitle>
          <DialogDescription>
            {c.kind === 'definitions'
              ? 'Reading stops. Its definitions leave Definitions and agents stop getting them. Context that relies on one stays published, marked as relying on an integration that is off.'
              : 'Reading stops and its open suggestions are withdrawn. Context that owners already published stays as it is.'}
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Keep it
          </Button>
          <Button
            variant="destructive"
            onClick={() => {
              onOpenChange(false)
              disconnect(source.id).then(
                () => {
                  toast(`${c.label} disconnected`, {
                    description: 'Kept in the history log. Connect it again from Integrations.',
                  })
                  navigate('/settings/integrations')
                },
                (e: unknown) =>
                  toast(`Couldn't disconnect ${c.label}`, { description: toApiError(e).message }),
              )
            }}
          >
            Disconnect
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

function ReadAgain({ source, c }: { source: Source; c: Connector }) {
  const write = useWrite()
  const [asking, setAsking] = React.useState(false)
  return (
    <Button
      variant="outline"
      loading={asking || pendingOf(source) === 'reading'}
      loadingLabel="Reading…"
      disabled={isPaused(source)}
      onClick={() => {
        setAsking(true)
        write('readIntegration', { id: source.id })
          .catch((e: unknown) =>
            toast(`Couldn't read ${c.label}`, { description: toApiError(e).message }),
          )
          .finally(() => setAsking(false))
      }}
    >
      <RefreshCwIcon data-icon="inline-start" />
      Read again
    </Button>
  )
}

/** The read Read again asked for has ended: says what it found, once. */
function useReadDone(page: SourcePage | null | undefined, name: string) {
  const state = page?.source.state
  const read = state?.intent === 'active' ? state.read : null
  const was = React.useRef(read)
  React.useEffect(() => {
    if ((was.current === 'reading' || was.current === 'queued') && read === 'scheduled' && page) {
      const { title, description } = readEndedWords(
        name,
        page.source.state.last,
        page.activity[0]?.detail,
      )
      toast(title, description ? { description } : undefined)
    }
    was.current = read
  }, [read, page, name])
}

/**
 * A tool whose key was refused: it is not paused, and each read tries the key again, so the page
 * says when, and offers to replace it.
 */
function RefusedBanner({
  banner,
  source,
  c,
  own,
}: {
  banner: Extract<SourceBanner, { kind: 'refused' }>
  source: Source
  c: Connector
  own: boolean
}) {
  return (
    <div role="alert" className="border-t bg-caution/8 px-4 py-4 text-sm md:px-5">
      <p className="flex items-start gap-2">
        <KeyRoundIcon aria-hidden className="mt-0.5 size-4 shrink-0 text-caution" />
        <span>
          <span className="font-medium">It needs a new key.</span>{' '}
          {sentence(source.failure ?? `${c.label} refused the key`)}. {banner.retry} Published
          context is not affected.
        </span>
      </p>
      {!own && (
        <div className="mt-3 flex gap-2 pl-6">
          <Button
            onClick={() => navigate(`/settings/integrations/${source.id}/connect`, { step: '2' })}
          >
            Replace key
          </Button>
        </div>
      )}
    </div>
  )
}

function NotConnected({ id }: { id: string }) {
  const c = connectorById(id)
  return (
    <div className="mx-auto max-w-3xl px-4 py-10 text-center md:px-6">
      <p className="font-medium">
        {c ? `${c.label} isn't connected` : 'There is no such integration'}
      </p>
      <p className="mt-1 text-sm text-muted-foreground">
        {c ? 'Connect it to see what it reads.' : 'See what can be connected in Integrations.'}
      </p>
      <div className="mt-4 flex justify-center gap-2">
        {c && (
          <Button onClick={() => navigate(`/settings/integrations/${c.id}/connect`)}>
            Connect {c.label}
          </Button>
        )}
        <Button variant="outline" onClick={() => navigate('/settings/integrations')}>
          Integrations
        </Button>
      </div>
    </div>
  )
}

export function ConnectorPage({ id }: { id: string }) {
  const load = useQuery(integrationPageQuery(id))
  const page = load.data
  const c = connectorById(page?.source.connector ?? id)
  useReadDone(page, c?.label ?? '')
  return (
    <Page title={crumbs({ label: page === null ? (c?.label ?? 'Not found') : (c?.label ?? '') })}>
      <Loadable
        what={c?.label ?? 'This integration'}
        skeleton={<RowsSkeleton rows={6} />}
        query={load}
      >
        {page === null ? (
          <NotConnected id={id} />
        ) : (
          page && c && <ConnectorSections page={page} c={c} />
        )}
      </Loadable>
    </Page>
  )
}

function ConnectorSections({ page, c }: { page: SourcePage; c: Connector }) {
  const domains = useDomains()
  const [leaving, setLeaving] = React.useState(false)
  const { source, views, folders, documents, activity, connection } = page
  const check = useSourceTest(source.id)
  const view = sourceView(c.kind, source, page.changedOn)
  const failure = readFailureLines(source)
  const h = view.health
  const isDefinitions = c.kind === 'definitions'
  // The definitions integration on in its place, if one is: this one is turned on once it is off.
  const all = useQuery({ ...integrationsPageQuery(), enabled: isDefinitions })
  const other = all.data && definitionsOn(all.data.sources, source.id)
  // A tool read with a key file someone uploads shares folders with an account of its own: its
  // page says who connected it, and changes its folders and its key apart.
  const keyed = c.keyFile !== undefined
  const isContent = c.kind === 'context'
  const d = source.definitions
  const docs = source.documents
  const created = source.created
  const connectionRows: [string, React.ReactNode][] = [
    ...connection.map((row): [string, React.ReactNode] => [
      row.label,
      row.code ? (
        <code key={row.label} className="font-mono text-xs break-all">
          {row.value}
        </code>
      ) : (
        row.value
      ),
    ]),
    ...(source.added?.by
      ? [
          [
            'Connected by',
            <span key="by" className="flex items-center gap-2">
              <PersonAvatar name={source.added.by} size={20} />
              {source.added.by}, {source.added.when}
            </span>,
          ] as [string, React.ReactNode],
        ]
      : []),
  ]
  // A keyed tool names who connected it; the others are connected by whoever runs where they read.
  const shownRows = keyed ? connectionRows : connectionRows.filter(([k]) => k !== 'Connected by')
  // Whoever runs the server set its own tools up: their settings are theirs to change.
  const own = source.added === null
  const disconnect = own ? null : (
    <Button
      variant="outline"
      className="ml-auto border-destructive/40 text-destructive hover:bg-destructive/10 hover:text-destructive"
      onClick={() => setLeaving(true)}
    >
      Disconnect
    </Button>
  )

  return (
    <FramePage>
      <Panel>
        <header className="flex flex-wrap items-start gap-4 px-4 py-5 md:px-5">
          <ToolLogo c={c} size="lg" />
          <div className="min-w-0 flex-1 basis-64">
            <h2 className="flex flex-wrap items-center gap-2 text-xl font-semibold tracking-tight">
              {c.label}
              <Badge variant="secondary" className="font-normal">
                {kindName[c.kind]}
              </Badge>
              <HealthBadge health={h} off={isDefinitions} />
              {view.pending && <ReadBadge read={view.pending} />}
            </h2>
            <p className="mt-1 max-w-2xl text-sm text-muted-foreground">
              {c.lead ??
                (isDefinitions
                  ? 'Reads its definitions as a read-only copy, and keeps no calculation.'
                  : 'Each new or changed document becomes one suggestion for the owners of its domain.')}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <ReadAgain source={source} c={c} />
            <ConnectorMenu
              source={source}
              c={c}
              other={other?.c}
              onDisconnect={() => setLeaving(true)}
            />
          </div>
        </header>

        {view.pending === 'queued' && (
          <div className="border-t px-4 py-4 md:px-5" role="status">
            <p className="flex items-center gap-2 text-sm font-medium">
              <ClockIcon aria-hidden className="size-4 text-muted-foreground" />
              Queued to be read
            </p>
            <p className="mt-1 text-xs text-muted-foreground">
              The job reads it at its next turn, within five minutes. Agents keep getting the same
              context until then.
            </p>
          </div>
        )}
        {view.pending === 'reading' && (
          <div className="border-t px-4 py-4 md:px-5" role="status">
            <div className="flex items-center justify-between text-sm">
              <span className="font-medium">
                {isDefinitions && d
                  ? `Reading ${groupCount(d.views, groupOf(c))}`
                  : `Reading ${c.label}`}
              </span>
              {source.progress && (
                <span className="text-muted-foreground tabular-nums">
                  {source.progress.done} of {plural(source.progress.total, 'definition')}
                </span>
              )}
            </div>
            {source.progress && (
              <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-muted">
                <div
                  className="h-full rounded-full bg-primary"
                  style={{ width: `${(100 * source.progress.done) / source.progress.total}%` }}
                />
              </div>
            )}
            <p className="mt-2 text-xs text-muted-foreground">
              Takes a few seconds. Agents keep getting the same context while it runs.
            </p>
          </div>
        )}
        {view.banner?.kind === 'failed' && (
          <div role="alert" className="border-t bg-destructive/8 px-4 py-4 text-sm md:px-5">
            <p className="flex items-start gap-2">
              <CircleAlertIcon aria-hidden className="mt-0.5 size-4 shrink-0 text-destructive" />
              <span>
                <span className="font-medium">{failure.what}</span> {failure.next}
              </span>
            </p>
            <div className="mt-3 flex gap-2 pl-6">
              <ReadAgain source={source} c={c} />
              {!own && (
                <Button
                  onClick={() =>
                    navigate(`/settings/integrations/${source.id}/connect`, { step: '2' })
                  }
                >
                  Change settings
                </Button>
              )}
            </div>
          </div>
        )}
        {view.banner?.kind === 'refused' && (
          <RefusedBanner banner={view.banner} source={source} c={c} own={own} />
        )}
        {view.banner?.kind === 'paused' && (
          <div role="status" className="border-t bg-muted/40 px-4 py-4 text-sm md:px-5">
            <p className="flex items-start gap-2">
              {isDefinitions ? (
                <PowerOffIcon
                  aria-hidden
                  className="mt-0.5 size-4 shrink-0 text-muted-foreground"
                />
              ) : (
                <PauseIcon aria-hidden className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
              )}
              {isDefinitions ? (
                <span>
                  <span className="font-medium">{view.banner.words}</span> Its definitions are not
                  listed and agents don&apos;t get them. Context that relies on one is marked until
                  it is on again.{' '}
                  {other ? (
                    <>
                      One definitions integration is on at a time: to turn this one on, turn{' '}
                      <a
                        href={`/settings/integrations/${other.source.id}`}
                        className="font-medium text-primary underline-offset-4 hover:underline"
                      >
                        {other.c.label}
                      </a>{' '}
                      off first.
                    </>
                  ) : (
                    'Turn it on to read it again.'
                  )}
                </span>
              ) : (
                <span>
                  <span className="font-medium">{view.banner.words}</span> Agents keep getting
                  what&apos;s published, and nothing is read until an admin resumes it.
                </span>
              )}
            </p>
          </div>
        )}
        {isContent && created && docs && (
          <div role="status" className="border-t bg-primary/5 px-4 py-4 text-sm md:px-5">
            <p className="font-medium">
              {source.last?.at.day === 'Today' ? "Today's read" : 'The last read'} created{' '}
              {plural(created.suggested, 'suggestion')} in the owners' Inbox.
            </p>
            <ul className="mt-2 flex flex-col gap-1 text-muted-foreground">
              {[
                `${plural(created.suggested, 'new suggestion')}${created.replaced ? `, ${created.replaced} replaced an open one` : ''}`,
                ...(created.skipped.length
                  ? [
                      `${plural(created.skipped.length, 'document')} skipped: ${[...new Set(created.skipped)].join(', ')}`,
                    ]
                  : []),
                `Nothing published. Daily limit ${docs.madeToday} of ${docs.perDay}`,
              ].map((t) => (
                <li key={t} className="flex items-start gap-2">
                  <CheckIcon aria-hidden className="mt-0.5 size-3.5 shrink-0" />
                  {t}
                </li>
              ))}
            </ul>
            {source.inbox && (
              <Button className="mt-3" onClick={() => navigate(source.inbox!)}>
                Open the Inbox
              </Button>
            )}
          </div>
        )}

        <Numbers items={view.numbers} />

        {isDefinitions && (
          <>
            <SourceFamilies source={source.id} c={c} metrics={d?.metrics ?? 0} />
            <PanelSection
              title="What it reads"
              action={
                <Button
                  variant="outline"
                  onClick={() =>
                    navigate(`/settings/integrations/${source.id}/connect`, { step: '3' })
                  }
                >
                  {`Choose ${groupOf(c).many}`}
                </Button>
              }
              description={
                <>
                  {/* One run of text: a name in a run of its own is set a hair differently. */}
                  {`Each ${c.name} ${groupOf(c).one} (a group of metrics), and the domain it belongs to.${c.domainField ? ' It reads' : ''}`}
                  {c.domainField && (
                    <>
                      {' '}
                      <code className="font-mono text-xs">{c.domainField}</code> on the{' '}
                      {groupOf(c).one}.
                    </>
                  )}
                </>
              }
            >
              <DataTable
                head={[capitalized(groupOf(c).one), 'Metrics', 'Dimensions', 'Domain', 'Owners']}
                align={['left', 'right', 'right', 'left', 'left']}
                rows={views.map((v) => [
                  v.view === c?.sharedGroup?.id ? (
                    <span key="v">{c.sharedGroup.label}</span>
                  ) : (
                    <code key="v" className="font-mono text-xs">
                      {v.view}
                    </code>
                  ),
                  v.metrics.toLocaleString('en-GB'),
                  v.dimensions.toLocaleString('en-GB'),
                  v.domain ? domains[v.domain]?.name : <NoDomain key="d" />,
                  <Owners key="o" domain={v.domain} />,
                ])}
              />
              {d && d.notSelected > 0 && (
                <p className="border-t px-4 py-3 text-sm text-muted-foreground md:px-5">
                  {`${groupCount(d.notSelected, groupOf(c))} not selected. The last read found ${d.notSelected === 1 ? 'it' : 'them'}, and the set leaves ${d.notSelected === 1 ? 'it' : 'them'} out.`}
                </p>
              )}
              {d && d.noDomain > 0 && (
                <div className="flex flex-wrap items-center gap-3 border-t bg-caution/8 px-4 py-3 text-sm md:px-5">
                  <TriangleAlertIcon aria-hidden className="size-4 shrink-0 text-caution" />
                  <p className="min-w-0 flex-1">
                    <span className="font-medium">
                      {`${groupCount(d.noDomain, groupOf(c))} ${d.noDomain === 1 ? 'has' : 'have'} no domain.`}
                    </span>{' '}
                    {`${d.noDomain === 1 ? 'Its' : 'Their'} definitions stay shared, and no owner is told when they change.`}
                  </p>
                  <Button
                    variant="outline"
                    onClick={() =>
                      navigate(`/settings/integrations/${source.id}/connect`, { step: '4' })
                    }
                  >
                    Map to a domain
                  </Button>
                </div>
              )}
              <p className="flex items-center gap-2 border-t px-4 py-3 text-xs text-muted-foreground md:px-5">
                <LockIcon aria-hidden className="size-3.5" />
                It keeps a read-only copy: name, title, a description up to 500 characters, type,
                domain and a change mark. Never a calculation, a query or a row of data.
              </p>
            </PanelSection>
            <PanelSection title="Activity" description="Every read, newest first.">
              <ActivityList items={activity} />
            </PanelSection>
            <PanelSection title="Connection">
              <Connection
                rows={shownRows}
                actions={
                  <>
                    <Button
                      variant="outline"
                      aria-disabled={check.test?.running || undefined}
                      onClick={() => {
                        if (!check.test?.running) void check.run()
                      }}
                    >
                      <PlugIcon data-icon="inline-start" />
                      Test connection
                    </Button>
                    {!own && (
                      <Button
                        variant="outline"
                        onClick={() =>
                          navigate(`/settings/integrations/${source.id}/connect`, { step: '2' })
                        }
                      >
                        Change settings
                      </Button>
                    )}
                    <PauseButton source={source} c={c} other={other?.c} />
                    {disconnect}
                  </>
                }
                after={check.test && <SourceTested test={check.test} c={c} />}
              />
            </PanelSection>
          </>
        )}

        {isContent && (
          <>
            <PanelSection
              title="What it reads"
              description={
                keyed
                  ? "Each shared folder goes to exactly one domain. Its suggestions go only to that domain's owners."
                  : 'Each folder goes to exactly one domain.'
              }
            >
              <DataTable
                head={['Folder', 'Domain', 'Owners', keyed ? 'Documents' : 'Files']}
                align={['left', 'left', 'left', 'right']}
                rows={folders.map((f) => [
                  <span key="f" className="whitespace-nowrap">
                    <span className={cn(keyed && 'font-medium')}>{f.folder}</span>
                    {f.path && <span className="text-muted-foreground"> / {f.path}</span>}
                  </span>,
                  domains[f.domain]?.name,
                  <Owners key="o" domain={f.domain} />,
                  f.documents,
                ])}
              />
            </PanelSection>
            {documents.length > 0 && (
              <>
                <PanelSection title="What happens to a document">
                  <ul className="flex flex-col gap-2.5 border-t px-4 py-4 text-sm md:px-5">
                    <li className="flex gap-2.5">
                      <GitPullRequestArrowIcon
                        aria-hidden
                        className="mt-0.5 size-4 shrink-0 text-muted-foreground"
                      />
                      <span>
                        A new or changed document becomes{' '}
                        <span className="font-medium">one suggestion</span>. A changed document
                        replaces its open suggestion. Reading publishes nothing.
                      </span>
                    </li>
                    <li className="flex gap-2.5">
                      <LockIcon
                        aria-hidden
                        className="mt-0.5 size-4 shrink-0 text-muted-foreground"
                      />
                      <span>
                        It keeps the link, the title, a quote of up to 500 characters and the date
                        read. Never the document.
                      </span>
                    </li>
                    <li className="flex gap-2.5">
                      <EyeOffIcon
                        aria-hidden
                        className="mt-0.5 size-4 shrink-0 text-muted-foreground"
                      />
                      <span>
                        Documents that name people are skipped. Who can read a page is not copied:
                        once published, anyone in the workspace can read the context.
                      </span>
                    </li>
                  </ul>
                </PanelSection>
                <PanelSection title="Recent documents">
                  <DataTable
                    head={['Document', 'Domain', 'State', 'Read']}
                    rows={documents.map((doc) => [
                      <span key="t" className="flex flex-col">
                        {doc.href ? (
                          <a
                            href={doc.href}
                            className="font-medium underline-offset-4 hover:underline"
                          >
                            {doc.title}
                          </a>
                        ) : (
                          <span className="font-medium">{doc.title}</span>
                        )}
                        <span className="text-xs text-muted-foreground">{doc.folder}</span>
                      </span>,
                      doc.domain ? domains[doc.domain]?.name : null,
                      <Badge
                        key="s"
                        variant="outline"
                        className={cn('font-normal whitespace-nowrap', docLook[doc.state])}
                      >
                        {doc.note ?? docLabel[doc.state]}
                      </Badge>,
                      <span key="r" className="whitespace-nowrap text-muted-foreground">
                        {doc.read}
                      </span>,
                    ])}
                  />
                </PanelSection>
              </>
            )}
            <PanelSection title="Activity" description="Every read, newest first.">
              <ActivityList items={activity} />
            </PanelSection>
            <PanelSection title="Connection">
              <Connection
                rows={shownRows}
                actions={
                  keyed ? (
                    <>
                      <Button
                        variant="outline"
                        onClick={() =>
                          navigate(`/settings/integrations/${source.id}/connect`, { step: '3' })
                        }
                      >
                        Change folders
                      </Button>
                      <Button
                        variant={h === 'reauth' ? 'default' : 'outline'}
                        onClick={() =>
                          navigate(`/settings/integrations/${source.id}/connect`, { step: '2' })
                        }
                      >
                        Replace key
                      </Button>
                      <PauseButton source={source} c={c} other={other?.c} />
                      {disconnect}
                    </>
                  ) : (
                    disconnect
                  )
                }
              />
            </PanelSection>
          </>
        )}
      </Panel>
      <DisconnectDialog source={source} c={c} open={leaving} onOpenChange={setLeaving} />
    </FramePage>
  )
}

/* ---------- the connect flow ---------- */

const STEPS = ['Pick', 'Connect', 'Choose', 'Map', 'Schedule'] as const

function Stepper({ at }: { at: number }) {
  return (
    <ol aria-label="Steps" className="flex flex-wrap items-center gap-x-2 gap-y-2 text-sm">
      {STEPS.map((s, i) => {
        const n = i + 1
        const done = n < at
        const on = n === at
        return (
          <li
            key={s}
            aria-current={on ? 'step' : undefined}
            className={cn('flex items-center gap-2', !on && 'max-sm:hidden')}
          >
            {i > 0 && <span aria-hidden className="h-px w-5 bg-border max-sm:hidden" />}
            <span
              className={cn(
                'grid size-5 place-items-center rounded-full border text-xs tabular-nums',
                done && 'border-foreground bg-foreground text-background',
                on && 'border-primary text-primary ring-2 ring-primary/20',
              )}
            >
              {done ? <CheckIcon className="size-3" aria-label="Done" /> : n}
            </span>
            <span className={cn(on ? 'font-medium' : 'text-muted-foreground')}>
              {s}
              {on && <span className="text-muted-foreground sm:hidden"> ({n} of 5)</span>}
            </span>
          </li>
        )
      })}
    </ol>
  )
}

/** A step of a tool's check: done, a warning, failed, or left out. */
const stepLook: Record<ConnectStep['status'], React.ReactNode> = {
  ok: <CircleCheckIcon aria-hidden className="size-4 shrink-0 text-good" />,
  warning: <TriangleAlertIcon aria-hidden className="size-4 shrink-0 text-caution" />,
  failed: <CircleAlertIcon aria-hidden className="size-4 shrink-0 text-destructive" />,
  skipped: <span aria-hidden className="size-4 shrink-0 rounded-full border" />,
}

/**
 * The families a test's read would find (D5): how many of its metrics are variants, by how each
 * family is found, and where an owner confirms them. The advice to keep a variant as a dimension
 * is one line under it.
 */
function FamiliesRead({
  families,
  tool,
  saved,
}: {
  families: NonNullable<ConnectRead['families']>
  tool: string
  /** A test of the tool as it is saved, on its page: the families are confirmed as they come. */
  saved: boolean
}) {
  const n = (x: number) => x.toLocaleString('en-GB')
  return (
    <section
      aria-labelledby="test-families"
      className="flex flex-col gap-3 rounded-frame border px-4 py-3.5"
    >
      <h3 id="test-families" className="flex items-center gap-2 font-medium">
        <FamilyGlyph />
        {n(families.metrics)} of them are variants:{' '}
        {families.families === 1 ? '1 family' : `${n(families.families)} families`}
      </h3>
      <p>
        Each family is one metric here, such as {families.example}, so what people write about it
        reaches agents through every variant.
      </p>
      <FamiliesFound found={families.found} tool={tool} untilSaid />
      <p className="text-muted-foreground">
        {saved
          ? 'An owner of its domain, or an admin, confirms each new one in the Inbox, under Families. Nothing is published before.'
          : 'After the first read, an owner of its domain, or an admin, confirms each one in the Inbox, under Families. Nothing is published before.'}
      </p>
      <p className="flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
        A currency or a channel kept as a dimension needs no family at all.
        <GuideLink slug="metric-variants" className="text-xs" />
      </p>
    </section>
  )
}

/** What a test's read found: what it would hold and what it warns of. Nothing of it is kept. */
function ReadFound({ read, tool, saved }: { read: ConnectRead; tool: string; saved: boolean }) {
  return (
    <li className="mt-1 flex flex-col gap-2 border-t pt-3">
      <p>
        <span className="font-medium">
          A read would hold {plural(read.metrics, 'metric')} and{' '}
          {plural(read.dimensions, 'dimension')}.
        </span>{' '}
        <span className="text-muted-foreground">
          {saved ? 'Nothing of it was kept.' : 'Nothing is saved until you finish.'}
        </span>
      </p>
      {read.families && <FamiliesRead families={read.families} tool={tool} saved={saved} />}
      {read.warnings.map((warning) => (
        <p key={warning.title} className="flex items-start gap-2">
          <span className="mt-0.5 flex">
            {warning.level === 'info' ? (
              <InfoIcon aria-hidden className="size-4 shrink-0 text-muted-foreground" />
            ) : (
              stepLook.warning
            )}
          </span>
          <span className="min-w-0">
            {warning.title}
            {warning.count > 1 && (
              <span className="text-muted-foreground tabular-nums"> ({warning.count})</span>
            )}
            {warning.files && (
              <span className="block font-mono text-xs break-all text-muted-foreground">
                {warning.files.join(', ')}
                {warning.count > warning.files.length &&
                  ` and ${(warning.count - warning.files.length).toLocaleString('en-GB')} more`}
              </span>
            )}
            {warning.named && (
              <span className="block font-mono text-xs break-all text-muted-foreground">
                {warning.named.join(', ')}
                {warning.count > warning.named.length &&
                  ` and ${(warning.count - warning.named.length).toLocaleString('en-GB')} more`}
              </span>
            )}
            {warning.detail && (
              <span className="block text-muted-foreground">{warning.detail}</span>
            )}
          </span>
        </p>
      ))}
      {/* A metric per currency or channel is said before its names are published, with the page on why. */}
      {read.variants && (
        <p className="flex items-start gap-2">
          <span className="mt-0.5 flex">{stepLook.warning}</span>
          <span className="flex min-w-0 flex-col gap-1">
            <span>
              {read.variants.title}
              <span className="block text-muted-foreground">{read.variants.detail}</span>
            </span>
            <GuideLink slug="metric-variants" />
          </span>
        </p>
      )}
    </li>
  )
}

/**
 * What a test of a tool as it is saved says of the groups it reads: every one, those chosen all in
 * the model, or those the model no longer has, each named.
 */
function ChosenFound({
  chosen,
  group,
}: {
  chosen: NonNullable<ConnectTest['chosen']>
  group: { one: string; many: string }
}) {
  const missing = chosen.missing.length
  const [look, title, detail, fix] = chosen.all
    ? ([
        'ok',
        `It reads every ${group.one} in the model`,
        groupCount(chosen.groups, group),
      ] as const)
    : missing === 0
      ? ([
          'ok',
          chosen.groups === 1
            ? `The ${group.one} chosen here is in the model`
            : `All ${groupCount(chosen.groups, group)} chosen here are in the model`,
        ] as const)
      : ([
          'warning',
          `${missing === 1 ? `1 chosen ${group.one} is` : `${groupCount(missing, group)} chosen are`} not in the model`,
          chosen.missing.join(', '),
          `Nothing is read for ${missing === 1 ? 'it' : 'them'}. Choose ${group.many} again, or add ${missing === 1 ? 'it' : 'them'} back to the model.`,
        ] as const)
  return (
    <li className="flex items-start gap-2">
      <span className="mt-0.5 flex">{stepLook[look]}</span>
      <span className="min-w-0">
        {title}
        {detail && <span className="text-muted-foreground">. {detail}</span>}
        {fix && <span className="block text-muted-foreground">{fix}</span>}
      </span>
    </li>
  )
}

/** What Test connection says: its checks while they run, then each step in the tool's words. */
function Checks({
  test,
  tool,
  saved = false,
  group = { one: 'view', many: 'views' },
}: {
  test: Testing
  tool: string
  /** A test of the tool as it is saved, on its page, rather than of the connect form. */
  saved?: boolean
  group?: { one: string; many: string }
}) {
  return (
    <ul className="flex flex-col gap-2 rounded-frame border p-4 text-sm" aria-live="polite">
      {test.running ? (
        <li className="flex items-center gap-2 text-muted-foreground">
          <LoaderCircleIcon aria-hidden className="size-4 animate-spin" />
          Testing the connection…
        </li>
      ) : test.error ? (
        <li className="flex items-start gap-2">
          {stepLook.failed}
          <span>{test.error}</span>
        </li>
      ) : (
        <>
          {test.result?.steps.map((step, i) => (
            <li key={i} className="flex items-start gap-2">
              <span className="mt-0.5 flex">{stepLook[step.status]}</span>
              <span className="min-w-0">
                {step.title}
                {step.detail && <span className="text-muted-foreground">. {step.detail}</span>}
                {step.fix && <span className="block text-muted-foreground">{step.fix}</span>}
              </span>
            </li>
          ))}
          {test.result?.failure && (
            <li className="flex items-start gap-2">
              <span className="mt-0.5 flex">{stepLook.failed}</span>
              <span className="min-w-0">
                {test.result.failure}
                {test.result.fix && (
                  <span className="block text-muted-foreground">{test.result.fix}</span>
                )}
              </span>
            </li>
          )}
          {test.result?.chosen && <ChosenFound chosen={test.result.chosen} group={group} />}
          {test.result?.read && <ReadFound read={test.result.read} tool={tool} saved={saved} />}
        </>
      )}
    </ul>
  )
}

/** A view's domain: one of the workspace's, or none, which leaves its definitions shared. */
function DomainPick({
  value,
  onChange,
}: {
  value: DomainId | null
  onChange: (d: DomainId | null) => void
}) {
  const domains = useDomains()
  const domainIds = useDomainList().map((d) => d.id)
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button
            variant="outline"
            className={cn('w-40 justify-between', !value && 'border-caution/60 text-caution')}
          />
        }
      >
        <span className="truncate">{value ? domains[value]?.name : 'Choose'}</span>
        <ChevronDownIcon />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-48">
        {/* A pick closes the menu, so the count of what is mapped below it shows at once. */}
        <DropdownMenuRadioGroup
          value={value ?? ''}
          onValueChange={(v) => onChange(v ? (v as DomainId) : null)}
        >
          {domainIds.map((d) => (
            <DropdownMenuRadioItem key={d} value={d} closeOnClick>
              {domains[d]?.name}
            </DropdownMenuRadioItem>
          ))}
          <DropdownMenuRadioItem value="" closeOnClick>
            No domain
          </DropdownMenuRadioItem>
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

/** How often a tool is read, as Connect says it: "once an hour", "once a day". */
const onceWords = (every: string) =>
  every === 'every hour' ? 'once an hour' : every === 'every day' ? 'once a day' : every

/** The form's settings, read to compare: a test is of exactly these. */
const settingsKey = (values: ConnectValues) => JSON.stringify([values.config, values.secrets])

/** The service account a key file signs in as: its `client_email`, never anything else of it. */
function accountOf(text: string): string | null {
  try {
    const key: unknown = JSON.parse(text)
    const email =
      typeof key === 'object' && key !== null
        ? (key as { client_email?: unknown }).client_email
        : null
    return typeof email === 'string' ? email : null
  } catch {
    return null
  }
}

/** What the form sends: only the settings and secrets that show with these settings. */
function inUse(form: ConnectForm, values: ConnectValues): ConnectValues {
  const shown = (item: { key: string; visibleIf?: ConnectField['visibleIf'] } | undefined) =>
    !item || fieldVisible(item, values.config, form.fields)
  const kept = (from: Record<string, string>, items: ConnectForm['fields' | 'secrets']) =>
    Object.fromEntries(
      Object.entries(from).filter(([key]) => shown(items.find((item) => item.key === key))),
    )
  return { config: kept(values.config, form.fields), secrets: kept(values.secrets, form.secrets) }
}

/** What to do outside the app for a choice: a line, and the commands to copy. */
function Recipe({ recipe }: { recipe: NonNullable<ConnectOption['recipe']> }) {
  const [copied, copy] = useCopied()
  return (
    <figure className="overflow-hidden rounded-frame border">
      <figcaption className="flex items-start justify-between gap-3 border-b bg-band px-4 py-2.5 text-sm">
        <span className="min-w-0">{recipe.lead}</span>
        <Button
          variant="ghost"
          size="icon"
          aria-label="Copy the commands"
          className="-my-1 -mr-1.5 shrink-0"
          onClick={() => {
            copy(recipe.code)
            toast('Commands copied')
          }}
        >
          <CopiedIcon copied={copied} />
        </Button>
      </figcaption>
      <pre className="px-4 py-3 font-mono text-xs leading-6 break-words whitespace-pre-wrap">
        {recipe.code}
      </pre>
    </figure>
  )
}

/**
 * A tool with no form to fill: not ready, unknown, or kept where the server runs. The last says
 * who can change it and which setting holds it, and goes back to the tool's page. A tool whose
 * server setting is unset has no folder to read, so there is nothing to choose either.
 */
function ServerSet({ c }: { c: Connector | undefined }) {
  return (
    <div className="flex max-w-prose flex-col items-start gap-4 p-6 text-sm text-muted-foreground">
      {!c ? (
        <p>There is no such integration.</p>
      ) : c.serverSetting ? (
        <>
          <p className="text-base font-medium text-foreground">
            {`The server is not reading any ${c.name} folder right now.`}
          </p>
          <p>
            A folder on the server is set by the person who hosts this app, so it has no form here.
            Ask them to set it, and the views it holds can then be chosen on this page.
          </p>
          <p className="text-xs">
            For the person who hosts this app: set{' '}
            <code className="font-mono">{c.serverSetting}</code> to the model folder, then restart
            the app.
          </p>
        </>
      ) : (
        <>
          <p className="text-base font-medium text-foreground">{`${c.name} has no form here.`}</p>
          <p>
            Its settings are set on the server by the person who hosts this app, so only they can
            change them. Go back to see what it reads.
          </p>
        </>
      )}
      <div className="flex gap-2">
        {c && (
          <a href={`/settings/integrations/${c.id}`} className={buttonVariants()}>
            Back to {c.name}
          </a>
        )}
        <a href="/settings/integrations" className={cn(buttonVariants({ variant: 'outline' }))}>
          Integrations
        </a>
      </div>
    </div>
  )
}

/** Settings › Integrations › a tool › Connect: five steps on a full page, and Change settings. */
export function ConnectFlow({ id }: { id: string }) {
  const load = useQuery(connectFormQuery(id))
  const form = load.data
  const c = connectorById(form?.connector ?? id)
  const label = form?.server
    ? `Choose ${groupOf(c).many}`
    : form?.source
      ? 'Change settings'
      : c
        ? `Add ${c.label}`
        : 'Connect'
  return (
    <Page
      title={
        form?.source && c
          ? crumbs({ label: c.label, href: `/settings/integrations/${form.source.id}` }, { label })
          : crumbs({ label })
      }
    >
      <Loadable what="The connect form" skeleton={<RowsSkeleton rows={6} />} query={load}>
        {form === null ? (
          <ServerSet c={c} />
        ) : (
          form &&
          c && (
            <ConnectSteps
              form={form}
              c={c}
              reload={async () => (await load.refetch({ throwOnError: true })).data}
            />
          )
        )}
      </Loadable>
    </Page>
  )
}

/**
 * A secret as it is typed: masked, with a button that shows it, so a mistake in a long key or a
 * pasted link can be seen before it is tested. Once kept it is never read back.
 */
function SecretInput({
  id,
  value,
  onChange,
  placeholder,
}: {
  id: string
  value: string
  onChange: (value: string) => void
  placeholder?: string
}) {
  const [shown, setShown] = React.useState(false)
  return (
    <InputGroup>
      <InputGroupInput
        id={id}
        type={shown ? 'text' : 'password'}
        autoComplete="off"
        spellCheck={false}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
      />
      <InputGroupAddon align="inline-end">
        <InputGroupButton
          size="icon-xs"
          aria-label={shown ? 'Hide what you typed' : 'Show what you typed'}
          onClick={() => setShown((s) => !s)}
        >
          {shown ? <EyeOffIcon /> : <EyeIcon />}
        </InputGroupButton>
      </InputGroupAddon>
    </InputGroup>
  )
}

function ConnectSteps({
  form,
  c,
  reload,
}: {
  form: ConnectForm
  c: Connector
  /** Reads the form again: the latest version, after someone else saved it. */
  reload: () => Promise<ConnectForm | null | undefined>
}) {
  const { query } = useRoute()
  // A server's own source has nothing to pick: it opens on where the server sets it.
  const at = Math.min(5, Math.max(1, Number(query.get('step')) || (form.server ? 2 : 1)))
  const keyed = c.keyFile !== undefined
  const isDefinitions = c.kind === 'definitions'
  const [copied, copy] = useCopied()
  // Every step's state in one place, so stepping Back or testing again keeps what was chosen.
  const [state, dispatch] = React.useReducer(flow, form, opening)
  const { values, files, test } = state
  const [more, setMore] = React.useState(false)
  const domainList = useDomainList()
  const domains = React.useMemo(() => new Set(domainList.map((d) => d.id)), [domainList])
  const sent = inUse(form, values)
  const sentKey = settingsKey(sent)
  const tested = !!test.result?.ok && test.of === sentKey
  const noStore = lacksSecretStore(form, values)
  // One definitions integration is on at a time (CON-120): a new one waits until the one on is off.
  const adding = isDefinitions && !form.source && !form.server
  const all = useQuery({ ...integrationsPageQuery(), enabled: adding })
  const blocker = adding && all.data ? definitionsOn(all.data.sources) : undefined

  const go = (n: number) => setQuery({ step: String(n) })
  const cancel = () =>
    navigate(form.source ? `/settings/integrations/${form.source.id}` : '/settings/integrations')
  const run = test.run + 1
  const runTest = React.useCallback(async () => {
    const settings = inUse(form, values)
    dispatch({ type: 'test', of: settingsKey(settings) })
    try {
      const result = await api.testIntegration({
        connector: c.id,
        ...(form.source ? { source: form.source.id } : {}),
        ...settings,
      })
      // A tool that keeps the definitions elsewhere is why they are added, most often.
      const why =
        isDefinitions && (c.git || c.places) && !form.source
          ? `Our metric definitions live in ${c.name}`
          : ''
      const start = startChoices(form, result.scopes, { definitions: isDefinitions, why, domains })
      dispatch({ type: 'tested', run, result, start })
    } catch (e: unknown) {
      dispatch({ type: 'testFailed', run, error: toApiError(e).message })
    }
  }, [values, c, form, run, isDefinitions, domains])
  // Choose, Map or Schedule opened by its address: the settings are tested first, as they are.
  const needsTest = at >= 3 && !test.running && test.run === 0
  React.useEffect(() => {
    if (needsTest) void runTest()
  }, [needsTest, runTest])

  const setField = (key: string, value: string) => dispatch({ type: 'field', key, value })
  const setSecret = (key: string, value: string) => dispatch({ type: 'secret', key, value })
  const upload = (key: string, file: File) =>
    void file
      .text()
      .then((text) =>
        dispatch({ type: 'file', key, text, file: { name: file.name, account: accountOf(text) } }),
      )

  // Choose, Map and Schedule draw what the flow keeps, once the settings as they are tested ok.
  if (at >= 3 && tested && test.result && state.choices)
    return (
      <ChoiceSteps
        form={form}
        c={c}
        at={at}
        values={sent}
        scopes={test.result.scopes}
        state={state}
        choices={state.choices}
        dispatch={dispatch}
        reload={reload}
        go={go}
        cancel={cancel}
      />
    )

  const showing = form.fields.filter((f) => fieldVisible(f, values.config, form.fields))
  const main = showing.filter((f) => !f.advanced)
  const advanced = showing.filter((f) => f.advanced)
  const typed = form.secrets.filter(
    (s) => s.key !== c.keyFile && fieldVisible(s, values.config, form.fields),
  )
  const chosenOf = (f: ConnectField) => f.options?.find((o) => o.value === values.config[f.key])
  // A choice only the server can make explains itself: there is nothing to fill in or test.
  const serverOnly = showing.some((f) => chosenOf(f)?.serverOnly)
  const keyFile = form.secrets.find((s) => s.key === c.keyFile)
  const account = keyFile ? (files[keyFile.key]?.account ?? null) : null
  const input = (f: ConnectField) => {
    const chosen = chosenOf(f)
    if (f.kind === 'radio')
      return (
        <React.Fragment key={f.key}>
          <Field>
            <FieldLabel id={`field-${f.key}`}>{f.label}</FieldLabel>
            <FieldDescription>{f.description}</FieldDescription>
            <RadioGroup
              aria-labelledby={`field-${f.key}`}
              value={values.config[f.key] ?? ''}
              onValueChange={(value) => setField(f.key, value as string)}
              className="sm:grid-cols-2"
            >
              {f.options?.map((option) => (
                <label
                  key={option.value}
                  className="flex cursor-pointer gap-3 rounded-frame border p-3 text-sm has-data-checked:border-primary has-data-checked:bg-primary/5"
                >
                  <RadioGroupItem value={option.value} className="mt-0.5" />
                  <span className="min-w-0">
                    <span className="block font-medium">{option.label}</span>
                    <span className="block text-muted-foreground">{option.description}</span>
                  </span>
                </label>
              ))}
            </RadioGroup>
          </Field>
          {chosen?.recipe && <Recipe recipe={chosen.recipe} />}
        </React.Fragment>
      )
    if (f.kind === 'select')
      return (
        <React.Fragment key={f.key}>
          <Field>
            <FieldLabel htmlFor={`field-${f.key}`}>{f.label}</FieldLabel>
            <Select
              items={f.options ?? []}
              value={values.config[f.key] ?? ''}
              onValueChange={(value) => setField(f.key, value as string)}
            >
              <SelectTrigger id={`field-${f.key}`} className="w-full sm:w-72">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectGroup>
                  {f.options?.map((option) => (
                    <SelectItem key={option.value} value={option.value}>
                      {option.label}
                    </SelectItem>
                  ))}
                </SelectGroup>
              </SelectContent>
            </Select>
            <FieldDescription>{chosen?.description ?? f.description}</FieldDescription>
          </Field>
          {chosen?.recipe && <Recipe recipe={chosen.recipe} />}
        </React.Fragment>
      )
    return (
      <Field key={f.key}>
        <FieldLabel htmlFor={`field-${f.key}`}>{f.label}</FieldLabel>
        {/* A list written as JSON takes lines of its own, in the letters code is read in. */}
        {f.kind === 'json' ? (
          <Textarea
            id={`field-${f.key}`}
            value={values.config[f.key] ?? ''}
            onChange={(e) => setField(f.key, e.target.value)}
            placeholder={f.placeholder}
            required={f.required}
            maxLength={f.maxLength}
            spellCheck={false}
            className="max-h-96 min-h-40 font-mono text-xs"
          />
        ) : (
          <Input
            id={`field-${f.key}`}
            value={values.config[f.key] ?? ''}
            onChange={(e) => setField(f.key, e.target.value)}
            placeholder={f.placeholder}
            required={f.required}
            maxLength={f.maxLength}
            className={cn(f.kind !== 'text' && 'font-mono text-xs')}
          />
        )}
        {/* What a field holds is plain for a repository, and needs saying for a tool's API. */}
        {(f.advanced || f.kind === 'json' || c.places || c.api) && (
          <FieldDescription>{f.description}</FieldDescription>
        )}
      </Field>
    )
  }
  // A branch and a folder sit side by side, as the repository's own two parts.
  const rows: ConnectField[][] = []
  for (const f of main) {
    const last = rows.at(-1)
    if (last?.length === 1 && last[0]!.kind === 'ref' && f.kind === 'path') last.push(f)
    else rows.push([f])
  }

  const settings = (
    <FlowFrame at={at}>
      <div className="flex flex-col gap-5 px-4 py-5 md:px-6 md:py-6">
        {/* Said before the form is filled in: a test would pass, and only the last step fail. */}
        {noStore && at <= 2 && (
          <p
            role="alert"
            className="flex items-start gap-2.5 rounded-frame border border-caution/40 bg-caution/8 px-3 py-2.5 text-sm"
          >
            <TriangleAlertIcon aria-hidden className="mt-0.5 size-4 shrink-0 text-caution" />
            <span>
              {noSecretStorePlain}
              <span className="block text-xs text-muted-foreground">{noSecretStoreHost}</span>
            </span>
          </p>
        )}
        {blocker && at <= 2 && (
          <p
            role="alert"
            className="flex items-start gap-2.5 rounded-frame border border-caution/40 bg-caution/8 px-3 py-2.5 text-sm"
          >
            <TriangleAlertIcon aria-hidden className="mt-0.5 size-4 shrink-0 text-caution" />
            <span>
              One definitions integration is on at a time, and {blocker.c.label} is on. To connect{' '}
              {c.label}, turn{' '}
              <a
                href={`/settings/integrations/${blocker.source.id}`}
                className="font-medium text-primary underline-offset-4 hover:underline"
              >
                {blocker.c.label}
              </a>{' '}
              off first.
            </span>
          </p>
        )}
        {at === 1 && <PickStep c={c} />}
        {/* Whoever runs the server set where it reads from: only what it reads is chosen here. */}
        {at === 2 && form.server && (
          <>
            <div>
              <h2 className="text-xl font-semibold tracking-tight">{`${c.label} is set up on the server`}</h2>
              <p className="mt-1 text-sm text-muted-foreground">
                {`It reads from a folder on the server, which only the person who hosts this app can change. Here you choose which ${groupOf(c).many} it reads, and the domain of each.`}
              </p>
              {c.serverSetting && (
                <p className="mt-1 text-xs text-muted-foreground">
                  For the person who hosts this app:{' '}
                  <code className="font-mono">{c.serverSetting}</code>
                </p>
              )}
            </div>
            <div className="flex flex-col gap-3">
              <div className="flex flex-wrap items-center gap-3">
                <Button
                  variant="outline"
                  className="w-fit"
                  onClick={() => void runTest()}
                  disabled={test.running}
                >
                  <PlugIcon data-icon="inline-start" />
                  Test connection
                </Button>
                {!tested && !test.running && (
                  <span className="text-sm text-muted-foreground">
                    Test it before you continue.
                  </span>
                )}
              </div>
              {test.run > 0 && <Checks test={test} tool={c.name} />}
            </div>
          </>
        )}
        {at === 2 && !form.server && (
          <>
            <div>
              <h2 className="text-xl font-semibold tracking-tight">
                {keyed
                  ? 'Share folders with the service account'
                  : c.git || c.places
                    ? `Connect to your ${c.kind === 'definitions' ? `${c.name} files` : 'repository'}`
                    : `Set up ${c.label}`}
              </h2>
              <p className="mt-1 text-sm text-muted-foreground">
                {keyed
                  ? 'Google Docs are read by a service account that can only view.'
                  : c.places
                    ? `It reads one file, ${onceWords(form.every)}, and never writes to it.`
                    : c.git
                      ? `It reads them from Git, ${onceWords(form.every)}.`
                      : c.api
                        ? `It reads ${c.label} through its API, ${onceWords(form.every)}, and never writes to it.`
                        : `It reads what you write here, ${onceWords(form.every)}.`}
              </p>
            </div>
            <FieldGroup>
              {keyFile && (
                <Field>
                  <FieldLabel htmlFor={`file-${keyFile.key}`}>{keyFile.label}</FieldLabel>
                  <div className="flex h-9 items-center gap-2 rounded-md border px-3 text-sm">
                    <KeyRoundIcon aria-hidden className="size-4 text-muted-foreground" />
                    <span className="flex-1 truncate">
                      {files[keyFile.key]?.name ??
                        (keyFile.set ? 'A key is set' : 'No key uploaded yet')}
                    </span>
                    {(files[keyFile.key] || keyFile.set) && (
                      <Badge variant="outline" className="border-good/35 font-normal text-good">
                        {files[keyFile.key] ? 'Uploaded' : 'Set'}
                      </Badge>
                    )}
                    <label className="cursor-pointer text-sm font-medium text-primary underline-offset-4 hover:underline">
                      {files[keyFile.key] || keyFile.set ? 'Replace' : 'Upload'}
                      <input
                        id={`file-${keyFile.key}`}
                        type="file"
                        accept=".json,application/json"
                        className="sr-only"
                        onChange={(e) => {
                          const file = e.target.files?.[0]
                          if (file) upload(keyFile.key, file)
                          e.target.value = ''
                        }}
                      />
                    </label>
                  </div>
                  <FieldDescription>
                    Created in your Google Cloud project. Stored where only this source can use it.
                  </FieldDescription>
                </Field>
              )}
              {account && (
                <Field>
                  <FieldLabel htmlFor="share-address">
                    Share each folder with this address, as Viewer
                  </FieldLabel>
                  <div className="flex gap-2">
                    <Input
                      id="share-address"
                      readOnly
                      value={account}
                      className="font-mono text-xs"
                    />
                    <Button
                      variant="outline"
                      size="icon"
                      aria-label="Copy the address"
                      onClick={() => {
                        copy(account)
                        toast('Address copied')
                      }}
                    >
                      <CopiedIcon copied={copied} />
                    </Button>
                  </div>
                  <FieldDescription>
                    It can only see folders shared with it. It can't see the rest of your Drive.
                  </FieldDescription>
                </Field>
              )}
              {rows.map((row) =>
                row.length === 2 ? (
                  <div key={row[0]!.key} className="grid gap-4 sm:grid-cols-2">
                    {row.map(input)}
                  </div>
                ) : (
                  input(row[0]!)
                ),
              )}
              {typed.map((secret) => (
                <Field key={secret.key}>
                  <FieldLabel htmlFor={`secret-${secret.key}`}>{secret.label}</FieldLabel>
                  <SecretInput
                    id={`secret-${secret.key}`}
                    value={values.secrets[secret.key] ?? ''}
                    onChange={(value) => setSecret(secret.key, value)}
                    placeholder={secret.set ? 'Set. Leave it empty to keep it' : undefined}
                  />
                  <FieldDescription>
                    {c.places ? secret.description : 'Stored where only this source can use it.'}
                  </FieldDescription>
                </Field>
              ))}
              {advanced.length > 0 && (
                <div className="flex flex-col gap-4">
                  <Button
                    variant="ghost"
                    className="w-fit"
                    aria-expanded={more}
                    onClick={() => setMore((m) => !m)}
                  >
                    <ChevronDownIcon
                      data-icon="inline-start"
                      className={cn('transition-transform', !more && '-rotate-90')}
                    />
                    More settings
                  </Button>
                  {more && advanced.map(input)}
                </div>
              )}
            </FieldGroup>
            {!serverOnly && (
              <div className="flex flex-col gap-3">
                <div className="flex flex-wrap items-center gap-3">
                  <Button
                    variant="outline"
                    className="w-fit"
                    onClick={() => void runTest()}
                    disabled={test.running || noStore}
                  >
                    <PlugIcon data-icon="inline-start" />
                    Test connection
                  </Button>
                  {!tested && !test.running && !noStore && (
                    <span className="text-sm text-muted-foreground">
                      Test it before you continue.
                    </span>
                  )}
                </div>
                {test.run > 0 && <Checks test={test} tool={c.name} />}
              </div>
            )}
          </>
        )}
        {at >= 3 && (
          <>
            <Checks test={test} tool={c.name} />
            {!test.running && (
              <p className="text-sm text-muted-foreground">
                Go back to Connect, check the settings and test again.
              </p>
            )}
          </>
        )}
      </div>
      <FlowFooter at={at} go={go} cancel={cancel}>
        <Button onClick={() => go(at + 1)} disabled={!!blocker || (at === 2 ? !tested : at > 2)}>
          Continue
          <ArrowRightIcon data-icon="inline-end" />
        </Button>
      </FlowFooter>
    </FlowFrame>
  )

  return settings
}

/** The connect flow's page: its five steps above one panel. */
function FlowFrame({ at, children }: { at: number; children: React.ReactNode }) {
  // Each step opens at its top: after a long Choose list, Map opened scrolled to its end.
  const frame = React.useRef<HTMLDivElement>(null)
  React.useLayoutEffect(() => {
    frame.current?.closest('[data-slot="page-scroll"]')?.scrollTo({ top: 0 })
  }, [at])
  return (
    <div
      ref={frame}
      className="mx-auto flex w-full max-w-3xl flex-col gap-6 px-4 py-6 md:px-6 md:py-8"
    >
      <Stepper at={at} />
      <Panel>{children}</Panel>
    </div>
  )
}

/** Back (or where the steps stand), Cancel, and the step's own button. */
function FlowFooter({
  at,
  go,
  cancel,
  children,
}: {
  at: number
  go: (n: number) => void
  cancel: () => void
  children: React.ReactNode
}) {
  return (
    <footer className="flex items-center gap-2 border-t px-4 py-3 md:px-6">
      {at === 1 ? (
        <span className="text-sm text-muted-foreground tabular-nums">1 of 5</span>
      ) : (
        <Button variant="ghost" onClick={() => go(at - 1)}>
          <ArrowLeftIcon data-icon="inline-start" />
          Back
        </Button>
      )}
      <Button variant="ghost" className="ml-auto" onClick={cancel}>
        Cancel
      </Button>
      {children}
    </footer>
  )
}

/** Pick: what the tool will hold and never hold, and what connecting it needs. */
function PickStep({ c }: { c: Connector }) {
  const isDefinitions = c.kind === 'definitions'
  const keyed = c.keyFile !== undefined
  return (
    <>
      <div className="flex items-center gap-3">
        <ToolLogo c={c} size="lg" />
        <div>
          <h2 className="text-xl font-semibold tracking-tight">{c.label}</h2>
          <p className="text-sm text-muted-foreground">
            {isDefinitions
              ? 'Definitions: which metrics and dimensions exist.'
              : 'Context: what people wrote down, as suggestions for owners.'}
          </p>
        </div>
      </div>
      <div className="overflow-hidden rounded-frame border">
        <div className="p-4">
          <h3 className="text-sm font-medium">What it will hold</h3>
          <ul className="mt-2 flex flex-col gap-1.5 text-sm">
            {(isDefinitions
              ? [
                  'The name, title and a short description of each definition',
                  'Its type, its domain and a change mark',
                  ...(c.git && !c.noFileLinks ? [`A link back to the ${c.name} file`] : []),
                ]
              : [
                  'The link and title of each document',
                  'A quote of up to 500 characters, and the date read',
                  'One suggestion per document, for the owners of its domain',
                ]
            ).map((t) => (
              // The mark keeps its size and its place on the first line when the words wrap.
              <li key={t} className="flex items-start gap-2">
                <CheckIcon aria-hidden className="mt-0.5 size-4 shrink-0 text-good" />
                {t}
              </li>
            ))}
          </ul>
        </div>
        <div className="border-t p-4">
          <h3 className="text-sm font-medium">What it will never hold</h3>
          <ul className="mt-2 flex flex-col gap-1.5 text-sm">
            {(isDefinitions
              ? ['A calculation, a query or a row of data']
              : ['The document itself, or who can read it', 'Anything published without an owner']
            ).map((t) => (
              <li key={t} className="flex items-start gap-2">
                <XIcon aria-hidden className="mt-0.5 size-4 shrink-0 text-destructive" />
                {t}
              </li>
            ))}
          </ul>
        </div>
      </div>
      <p className="flex gap-2 rounded-frame bg-primary/5 p-4 text-sm">
        <InfoIcon aria-hidden className="mt-0.5 size-4 shrink-0 text-primary" />
        {keyed
          ? 'You need a Google Cloud project to make a Google key file, and the folders to share with it. Only admins can connect a source.'
          : c.places
            ? `You need a place your ${c.name} pipeline puts its file, and a way to read it there. Only admins can connect a source.`
            : c.git
              ? `You need someone who can make a read-only key for your ${isDefinitions ? `Git repository that holds your ${c.name} files` : 'Git repository'}. Only admins can connect a source.`
              : `${c.access.join(' ')} Only admins can connect a source.`}
      </p>
      {/* Before the first read: a metric for each currency makes a name for each, which agents miss. */}
      {isDefinitions && (
        <div className="flex flex-col gap-1 text-sm">
          <p className="text-muted-foreground">
            Keep a currency, a channel or a region as a dimension, not as a metric for each one.
            Agents then find what is written about revenue when someone asks about revenue.
          </p>
          <GuideLink slug="metric-variants" />
        </div>
      )}
    </>
  )
}

/** How many rows of a long list of views or folders show before Show more. */
const CHOOSER_FIRST = 50

/**
 * The views or folders to read, as a list to tick: a search over them, the count chosen, each
 * row with what it holds, and Choose all or Leave out for the rows the search shows. A model of
 * hundreds of views shows its first 50 and grows with Show more, so the page scrolls, not a box.
 */
function ScopeChooser({
  rows,
  matching,
  find,
  setFind,
  pick,
  noun,
  mono,
  onLeaveOut,
}: {
  rows: ConnectScope[]
  matching: ConnectScope[]
  find: string
  setFind: (text: string) => void
  pick: RowSelection
  /** What it lists, for one and for more: folders, or what the tool calls a group of metrics. */
  noun: { one: string; many: string }
  mono: boolean
  /** A row unticked, or the rows shown left out. */
  onLeaveOut: () => void
}) {
  const { shown, more, next, showMore } = useShowMore(matching, CHOOSER_FIRST, 100)
  const all = matching.length === rows.length
  const shownIds = matching.map((s) => s.id)
  const ticked = shownIds.filter((id) => pick.isSelected(id)).length
  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-2">
        {rows.length > 8 && (
          <div className="relative min-w-0 flex-1 basis-56">
            <SearchIcon
              className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground"
              aria-hidden
            />
            <Input
              type="search"
              value={find}
              onChange={(e) => setFind(e.target.value)}
              placeholder={`Search ${groupCount(rows.length, noun)}`}
              aria-label={`Search ${noun.many}`}
              className="pl-8 text-sm"
            />
          </div>
        )}
        {/* Alone, or under the search on a phone, the buttons' words line up with the list's edge. */}
        <div
          className={cn(
            'flex flex-wrap items-center gap-1',
            rows.length > 8 ? 'max-sm:-ml-2.5' : '-ml-2.5',
          )}
        >
          <Button
            variant="ghost"
            disabled={!matching.length || ticked === matching.length}
            onClick={() => pick.select([...new Set([...pick.ids, ...shownIds])])}
          >
            {all ? 'Choose all' : `Choose ${matching.length.toLocaleString('en-GB')} shown`}
          </Button>
          <Button
            variant="ghost"
            disabled={!ticked}
            onClick={() => {
              onLeaveOut()
              pick.select(pick.ids.filter((id) => !shownIds.includes(id)))
            }}
          >
            {all ? 'Clear' : `Leave out ${matching.length.toLocaleString('en-GB')} shown`}
          </Button>
        </div>
      </div>
      <p aria-live="polite" className="text-sm text-muted-foreground tabular-nums">
        {`${pick.count.toLocaleString('en-GB')} of ${groupCount(rows.length, noun)} chosen`}
        {!all && `, ${matching.length.toLocaleString('en-GB')} shown`}
      </p>
      {matching.length ? (
        <ul
          aria-label={`${capitalized(noun.many)} to read`}
          className="overflow-hidden rounded-frame border"
        >
          {shown.map((s) => (
            <li key={s.id} className="border-t first:border-t-0">
              <label
                className="flex cursor-pointer items-center gap-3 px-4 py-2.5 text-sm hover:bg-muted/40"
                onMouseDown={pick.onMouseDown}
              >
                <Checkbox
                  {...pick.checkbox(s.id)}
                  onCheckedChange={(on, details) => {
                    if (!on) onLeaveOut()
                    pick.checkbox(s.id).onCheckedChange(on, details)
                  }}
                />
                <span className="flex min-w-0 flex-1 flex-col gap-x-3 sm:flex-row sm:items-baseline">
                  <span className={cn('min-w-0 flex-1 truncate', mono && 'font-mono text-xs')}>
                    {s.title}
                  </span>
                  {s.detail && (
                    <span
                      className={cn(
                        'shrink-0 text-muted-foreground tabular-nums',
                        s.detail === 'Not in the model' && 'text-caution',
                      )}
                    >
                      {s.detail}
                    </span>
                  )}
                </span>
              </label>
            </li>
          ))}
        </ul>
      ) : (
        <p className="rounded-frame border border-dashed px-4 py-6 text-center text-sm text-muted-foreground">
          {`No ${noun.one} matches “${find.trim()}”.`}
        </p>
      )}
      <ShowMoreButton more={more} next={next} onClick={showMore} />
    </div>
  )
}

/**
 * What a change stops reading of a definitions tool connected: the views left out, what they hold,
 * and the live items that rely on them, which its next read marks Needs a recheck for their owners.
 * Saving waits until whoever changes it says they have seen those items.
 */
function LeftOutNotice({
  left,
  tool,
  group,
  seen,
  setSeen,
}: {
  left: LeftOutView
  tool: string
  /** What the tool calls a group of metrics, for one and for more. */
  group: { one: string; many: string }
  seen: boolean
  setSeen: (seen: boolean) => void
}) {
  const domains = useDomains()
  const metrics = left.views.reduce((n, v) => n + v.metrics, 0)
  const dimensions = left.views.reduce((n, v) => n + v.dimensions, 0)
  const named = left.views.filter((v) => v.view !== null)
  const names = named.map((v) => v.view as string)
  const loose = left.views.some((v) => v.view === null)
  const holds = [
    metrics && plural(metrics, 'metric'),
    dimensions && plural(dimensions, 'dimension'),
  ]
    .filter(Boolean)
    .join(' and ')
  const items = left.items
  return (
    <section
      aria-labelledby="left-out"
      className="flex flex-col gap-3 rounded-frame border border-caution/45 bg-caution/8 p-4 text-sm"
    >
      <h3 id="left-out" className="flex items-start gap-2 font-medium">
        <TriangleAlertIcon aria-hidden className="mt-0.5 size-4 shrink-0 text-caution" />
        {named.length
          ? `It stops reading ${groupCount(named.length, group)} of ${tool}`
          : `It stops reading members of ${tool} that are in no ${group.one}`}
      </h3>
      <p>
        <span className="font-mono text-xs">{names.slice(0, 5).join(', ')}</span>
        {names.length > 5 && ` and ${names.length - 5} more`}
        {loose && named.length > 0 && `, and members in no ${group.one}`}
        {`. ${holds ? `Their ${holds} leave` : 'They leave'} Definitions from its next read. Nothing is unpublished or deleted.`}
      </p>
      {items.count > 0 && (
        <>
          <p>
            {items.count === 1 ? '1 published item relies' : `${items.count} published items rely`}{' '}
            on them. Its next read marks {items.count === 1 ? 'it' : 'each'}{' '}
            <span className="font-medium">Needs a recheck</span> and tells its owners.
          </p>
          <ul aria-label="Published items that rely on them" className="flex flex-col gap-1">
            {items.named.slice(0, 5).map((item) => (
              <li key={item.id} className="flex min-w-0 items-baseline gap-2">
                <a
                  href={`/context/${item.id}`}
                  target="_blank"
                  rel="noopener"
                  className="min-w-0 truncate underline-offset-2 hover:underline"
                >
                  {item.title}
                  <span className="sr-only"> (opens in a new tab)</span>
                </a>
                <span className="shrink-0 text-muted-foreground">
                  {domains[item.domain]?.name ?? item.domain}
                </span>
              </li>
            ))}
          </ul>
          {items.count > 5 && (
            <p className="text-muted-foreground">{`and ${items.count - 5} more`}</p>
          )}
          <label className="flex cursor-pointer items-start gap-2">
            <Checkbox checked={seen} onCheckedChange={(on) => setSeen(on)} className="mt-0.5" />
            <span>
              {items.count === 1
                ? 'I have seen the item, mark it for its owners to check'
                : `I have seen the ${items.count} items, mark them for their owners to check`}
            </span>
          </label>
        </>
      )}
    </section>
  )
}

/**
 * Choose, Map and Schedule, over what the test found: the views or folders ticked, the domain
 * each maps to, and why it is added. A new test starts them again.
 */
function ChoiceSteps({
  form,
  c,
  at,
  values,
  scopes,
  state,
  choices,
  dispatch,
  reload,
  go,
  cancel,
}: {
  form: ConnectForm
  c: Connector
  at: number
  values: ConnectValues
  scopes: ConnectScope[]
  state: FlowState
  choices: Choices
  dispatch: React.Dispatch<FlowEvent>
  reload: () => Promise<ConnectForm | null | undefined>
  go: (n: number) => void
  cancel: () => void
}) {
  const { query } = useRoute()
  const setup = !!query.get('setup')
  const { connect, change } = useConnectActions()
  const isDefinitions = c.kind === 'definitions'
  const keyed = c.keyFile !== undefined
  const { readsAll, map, why } = choices
  const rows = React.useMemo(
    () => rowsOf(form, scopes, isDefinitions),
    [form, scopes, isDefinitions],
  )
  const ids = rows.map((s) => s.id)
  // What the search shows, in the list's order: a range is drawn over these rows only.
  const [find, setFind] = React.useState('')
  const words = find.trim().toLowerCase()
  const matching = words
    ? rows.filter(
        (s) => s.title.toLowerCase().includes(words) || s.id.toLowerCase().includes(words),
      )
    : rows
  // The rows to read: Shift and a click ticks a run of them, as in every list.
  const pickScopes = useSelection(
    matching.map((s) => s.id),
    { keys: false, state: [choices.picked, (update) => dispatch({ type: 'pick', update })] },
  )
  // Every view while each one the model has is ticked; a view left out makes it a list.
  const every = readsAll && scopes.every((s) => pickScopes.isSelected(s.id))
  const chosen = every ? scopes : rows.filter((s) => pickScopes.ids.includes(s.id))
  const setReadsAll = (on: boolean) => dispatch({ type: 'readsAll', on })
  const { save } = state
  const [loading, setLoading] = React.useState(false)
  const mapped = chosen.filter((s) => map[s.id]).length
  const unmapped = scopes.filter((s) => !s.domain).length
  const leftOut = scopes.filter((s) => s.leftOut)
  const sum = (key: 'metrics' | 'dimensions' | 'documents') =>
    chosen.reduce((n, s) => n + (s[key] ?? 0), 0)
  const preview = isDefinitions
    ? `It would hold ${plural(sum('metrics'), 'metric')} and ${plural(sum('dimensions'), 'dimension')}.`
    : chosen.some((s) => s.documents !== undefined)
      ? `It would look at ${plural(sum('documents'), keyed ? 'document' : 'file')} in ${plural(chosen.length, 'folder')}.`
      : `It would look at ${plural(chosen.length, 'folder')}.`

  // What a change stops reading of a tool connected, before it is saved: the views it reads now
  // that are left out, and the live items that rely on them.
  const stops = useQuery({
    ...integrationLeftOutQuery(
      form.source?.id ?? '',
      every,
      chosen.map((s) => s.id),
    ),
    enabled: at === 5 && isDefinitions && !!form.source && !every,
  })
  const left = !every && stops.data ? stops.data : null
  const leftKey = left
    ? JSON.stringify([
        left.views.map((v) => v.view),
        left.items.count,
        left.items.named.map((i) => i.id),
      ])
    : null
  const [seenKey, setSeenKey] = React.useState<string | null>(null)
  const seen = leftKey !== null && seenKey === leftKey
  const setSeen = (on: boolean) => setSeenKey(on ? leftKey : null)
  const mustSee = !!left?.items.count
  const checking =
    at === 5 && isDefinitions && !!form.source && !every && !stops.data && !stops.isError

  const finish = async () => {
    const choices = chosen.map((s) => ({ id: s.id, title: s.title, domain: map[s.id] ?? null }))
    // A definitions tool that reads every view as the tool maps it keeps nothing chosen, so a view
    // added later is read with the domain the tool names.
    const asFound =
      every &&
      isDefinitions &&
      choices.every((ch) => ch.domain === (scopes.find((s) => s.id === ch.id)?.domain ?? null))
    const input = {
      ...values,
      chosen: asFound ? [] : choices,
      readsAll: isDefinitions && every,
      reason: why.trim(),
    }
    dispatch({ type: 'save' })
    try {
      if (form.source) {
        await change({
          id: form.source.id,
          revision: state.revision ?? form.source.revision,
          ...input,
          ...(mustSee ? { acceptLeftOut: seen } : {}),
        })
        dispatch({ type: 'saved' })
        toast(form.server ? `What ${c.label} reads is saved` : `${c.label} settings saved`, {
          description: `${form.server ? 'It applies' : 'They apply'} from its next read, which starts now. Kept in the history log.`,
        })
        navigate(`/settings/integrations/${form.source.id}`)
        return
      }
      const done = await connect({ connector: c.id, ...input })
      dispatch({ type: 'saved' })
      toast(`${c.label} connected`, {
        description: isDefinitions
          ? 'First read now. Its names wait for you in the Inbox.'
          : `First read ${done.firstRead ? `at ${done.firstRead}` : 'now'}. Documents become suggestions; reading publishes nothing.`,
      })
      if (setup) navigate('/inbox')
      else navigate(`/settings/integrations/${done.id}`)
    } catch (e: unknown) {
      const error = toApiError(e)
      if (form.source && !every) void stops.refetch()
      // Someone else saved first: the flow says so and holds Save until their version is loaded.
      if (form.source && error.kind === 'conflict') {
        dispatch({ type: 'refused', failure: error.message })
        return
      }
      dispatch({ type: 'failed' })
      toast(form.source ? `Couldn't save ${c.label}` : `Couldn't connect ${c.label}`, {
        description: error.message,
      })
    }
  }
  // The latest version, after a conflict: what was chosen here stays, and saves over it.
  const loadLatest = async () => {
    setLoading(true)
    try {
      const latest = await reload()
      if (!latest?.source) throw new Error('There is no such source now.')
      dispatch({ type: 'reloaded', revision: latest.source.revision })
      toast('Loaded the latest version', {
        description: 'What you chose here is kept. Save to put it in place of theirs.',
      })
    } catch (e: unknown) {
      toast("Couldn't load the latest version", { description: toApiError(e).message })
    } finally {
      setLoading(false)
    }
  }

  if (at < 3) return null

  return (
    <FlowFrame at={at}>
      <div className="flex flex-col gap-5 px-4 py-5 md:px-6 md:py-6">
        {at === 3 && (
          <>
            <div>
              <h2 className="text-xl font-semibold tracking-tight">Choose what to read</h2>
              <p className="mt-1 text-sm text-muted-foreground">{preview}</p>
            </div>
            {isDefinitions && (
              <RadioGroup
                aria-label={`${capitalized(groupOf(c).many)} to read`}
                value={every ? 'all' : 'chosen'}
                onValueChange={(value) => {
                  setReadsAll(value === 'all')
                  // Every view reads each one the model has: the list shows them all ticked.
                  if (value === 'all') pickScopes.select(ids)
                }}
                className="sm:grid-cols-2"
              >
                {(
                  [
                    ['all', `Every ${groupOf(c).one}`, 'One added to the model later is read too.'],
                    [
                      'chosen',
                      `Only the ${groupOf(c).many} you choose`,
                      'An allow list: one added later is read once you choose it.',
                    ],
                  ] as const
                ).map(([value, title, line]) => (
                  <label
                    key={value}
                    className="flex cursor-pointer gap-3 rounded-frame border p-3 text-sm has-data-checked:border-primary has-data-checked:bg-primary/5"
                  >
                    <RadioGroupItem value={value} className="mt-0.5" />
                    <span className="min-w-0">
                      <span className="block font-medium">{title}</span>
                      <span className="block text-muted-foreground">{line}</span>
                    </span>
                  </label>
                ))}
              </RadioGroup>
            )}
            <ScopeChooser
              rows={rows}
              matching={matching}
              find={find}
              setFind={setFind}
              pick={pickScopes}
              noun={isDefinitions ? groupOf(c) : { one: 'folder', many: 'folders' }}
              mono={isDefinitions}
              // A view left out of every view makes the list one of the views chosen.
              onLeaveOut={() => setReadsAll(false)}
            />
            {!chosen.length && (
              <p className="text-sm text-muted-foreground">
                {isDefinitions
                  ? `Choose at least one ${groupOf(c).one}. To read nothing for a while, pause it instead.`
                  : 'Choose at least one folder.'}
              </p>
            )}
            {isDefinitions && unmapped > 0 && (
              <p className="flex items-start gap-2 rounded-frame border border-caution/45 bg-caution/8 p-3 text-sm">
                <TriangleAlertIcon aria-hidden className="mt-0.5 size-4 shrink-0 text-caution" />
                <span>
                  {groupCount(unmapped, groupOf(c))} {unmapped === 1 ? 'has' : 'have'} no{' '}
                  {c.domainField ? (
                    <code className="font-mono text-xs">{c.domainField}</code>
                  ) : (
                    'domain'
                  )}
                  {'. You can map'} {unmapped === 1 ? 'it' : 'them'} in the next step.
                </span>
              </p>
            )}
            {leftOut.map((s) => (
              <p key={s.id} className="text-sm text-muted-foreground">
                <span className="font-medium text-foreground">{s.title}</span> is left out:{' '}
                {s.leftOut}.
              </p>
            ))}
          </>
        )}

        {at === 4 && (
          <>
            <div>
              <h2 className="text-xl font-semibold tracking-tight">Map to domains and owners</h2>
              <p className="mt-1 text-sm text-muted-foreground">
                {isDefinitions
                  ? 'Owners of a domain are told when a definition they rely on changes.'
                  : "Each folder goes to exactly one domain. Its suggestions go only to that domain's owners."}
              </p>
            </div>
            <div className="overflow-x-auto rounded-frame border">
              <table className="w-full text-sm">
                <thead>
                  <tr className="bg-band text-left text-xs text-muted-foreground">
                    <th className="h-9 px-4 font-medium">
                      {isDefinitions ? `${c.name} ${groupOf(c).one}` : 'Folder'}
                    </th>
                    <th className="h-9 px-4 font-medium">Domain</th>
                    <th className="h-9 px-4 font-medium">Owners</th>
                  </tr>
                </thead>
                <tbody>
                  {chosen.map((s) => (
                    <tr key={s.id} className="border-t">
                      <td className={cn('h-12 px-4', isDefinitions && 'font-mono text-xs')}>
                        {s.title}
                      </td>
                      <td className="px-4">
                        <DomainPick
                          value={map[s.id] ?? null}
                          onChange={(d) => dispatch({ type: 'domain', id: s.id, domain: d })}
                        />
                      </td>
                      <td className="px-4">
                        <Owners domain={map[s.id] ?? undefined} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="text-xs text-muted-foreground">
              {isDefinitions
                ? `${chosen.some((s) => s.domain) ? 'A hint never creates a domain. ' : ''}Definitions left unmapped stay shared. ${mapped} of ${chosen.length} mapped.`
                : `Every folder needs a domain before it is read. ${mapped} of ${chosen.length} mapped.`}
            </p>
          </>
        )}

        {at === 5 && (
          <>
            <div>
              <h2 className="text-xl font-semibold tracking-tight">Schedule and review</h2>
              <p className="mt-1 text-sm text-muted-foreground">What happens on each read.</p>
            </div>
            <dl className="grid gap-4 sm:grid-cols-2">
              <div className="rounded-frame border p-3">
                <dt className="text-xs text-muted-foreground">Read</dt>
                <dd className="mt-1 font-medium">{sentence(form.every)}</dd>
              </div>
              <div className="rounded-frame border p-3">
                <dt className="text-xs text-muted-foreground">
                  {isDefinitions ? 'Out of date after' : 'Suggestions per day'}
                </dt>
                <dd className="mt-1 font-medium">
                  {isDefinitions || form.perDay === null
                    ? form.staleAfter
                    : `At most ${form.perDay}`}
                </dd>
              </div>
            </dl>
            <ul className="flex flex-col gap-2 rounded-frame border p-4 text-sm">
              {(isDefinitions
                ? [
                    <>
                      A changed or missing definition marks the context that relies on it{' '}
                      <span className="font-medium">Needs a recheck</span> and tells its owner.
                    </>,
                    <>Reading publishes and changes nothing.</>,
                    <>{`If ${c.label} can't be reached, the last good read stays, and the source's page says the read failed.`}</>,
                  ]
                : [
                    <>
                      A new or changed document becomes{' '}
                      <span className="font-medium">one suggestion</span> in its owners' Inbox.
                    </>,
                    <>Reading publishes nothing. An owner publishes, or returns it with a note.</>,
                    <>If {c.label} can't be reached, what was read stays and nothing is created.</>,
                  ]
              ).map((t, i) => (
                <li key={i} className="flex gap-2">
                  <CircleCheckIcon aria-hidden className="mt-0.5 size-4 shrink-0 text-good" />
                  <span>{t}</span>
                </li>
              ))}
            </ul>
            {checking && (
              <p role="status" className="text-sm text-muted-foreground">
                Checking what it stops reading…
              </p>
            )}
            {stops.isError && !stops.data && (
              <p role="alert" className="flex items-center gap-2 text-sm text-destructive">
                Not checked: what it stops reading.
                <Button variant="outline" onClick={() => void stops.refetch()}>
                  Retry
                </Button>
              </p>
            )}
            {save.kind === 'conflict' && (
              <div
                role="alert"
                className="flex flex-col items-start gap-3 rounded-frame border border-caution/45 bg-caution/8 p-3 text-sm"
              >
                <span className="flex items-start gap-2">
                  <TriangleAlertIcon aria-hidden className="mt-0.5 size-4 shrink-0 text-caution" />
                  <span>{save.failure} What you chose here is kept.</span>
                </span>
                <Button variant="outline" disabled={loading} onClick={() => void loadLatest()}>
                  Load the latest version
                </Button>
              </div>
            )}
            {left && left.views.length > 0 && (
              <LeftOutNotice
                left={left}
                tool={c.name}
                group={groupOf(c)}
                seen={seen}
                setSeen={setSeen}
              />
            )}
            <Field>
              <FieldLabel htmlFor="why">
                {form.source ? 'Why are you changing it?' : 'Why are you adding this?'}
              </FieldLabel>
              <Input
                id="why"
                value={why}
                onChange={(e) => dispatch({ type: 'why', text: e.target.value })}
                placeholder={form.source ? 'The handbook moved' : 'Our handbook lives in Git'}
              />
              <FieldDescription>Kept in the history log.</FieldDescription>
            </Field>
          </>
        )}
      </div>
      <FlowFooter at={at} go={go} cancel={cancel}>
        {at < 5 ? (
          <Button
            onClick={() => go(at + 1)}
            disabled={
              (at === 3 && !chosen.length) || (at === 4 && !isDefinitions && mapped < chosen.length)
            }
          >
            Continue
            <ArrowRightIcon data-icon="inline-end" />
          </Button>
        ) : (
          <Button
            onClick={() => void finish()}
            disabled={
              !canSave(state, {
                tested: true,
                chosen: chosen.length,
                mapped,
                definitions: isDefinitions,
              }) ||
              checking ||
              (mustSee && !seen)
            }
          >
            {form.source ? 'Save changes' : isDefinitions ? `Add ${c.label}` : `Connect ${c.label}`}
          </Button>
        )}
      </FlowFooter>
    </FlowFrame>
  )
}

/** Settings > Integrations, its tool pages and the connect flow. */
export function IntegrationsRoute({ id, step }: { id?: string; step?: string }) {
  if (!id) return <IntegrationsPage />
  if (step === 'connect') return <ConnectFlow key={id} id={id} />
  return <ConnectorPage id={id} />
}
