import * as React from 'react'
import type { ComponentProps, CSSProperties, ReactElement, ReactNode } from 'react'
import { EqualIcon, FolderIcon, SigmaIcon, SplitIcon, TagIcon, XIcon } from '@/components/icons'
import { cn } from '@/lib/utils'
import { useVocabulary } from '@/api/queries'
import { chipTone, domainHue, domainIdByName, kindOfWhere, type Tone } from '@/lib/tones'
import { useDomains } from '@/lib/workspace'
import type { DomainId } from '@/model/items'

import type { NameRef } from '@/lib/names'
import type { NameCard } from '@/components/footnote/name-card'

// The one chip: 24px, a 6px radius, tinted by what it names, with its type's icon. Tags in the
// editor, Details, the list's Scope column and filters all use it. A metric's name is the one that
// gives way when a row is tight; a value, a domain or a dimension keeps its words (WhereChip).

/**
 * A chip that opens its name, with its card (name-card.tsx): a pointer, a focus ring, and the
 * mention chip's hover.
 */
export const OPENS =
  'cursor-pointer transition-[filter] outline-none hover:brightness-95 focus-visible:ring-3 focus-visible:ring-ring/50 dark:hover:brightness-125'

export function TagChip({
  tone = 'neutral',
  hue,
  icon,
  children,
  onRemove,
  removeLabel,
  title,
  className,
  ...rest
}: Omit<ComponentProps<'span'>, 'children' | 'title' | 'className'> & {
  tone?: Tone
  /** A domain's own hue. */
  hue?: number | null
  icon?: ReactNode
  children: ReactNode
  onRemove?: () => void
  removeLabel?: string
  title?: string
  className?: string
}) {
  const t = chipTone(tone, hue)
  return (
    <span
      {...rest}
      title={title}
      style={t.style}
      className={cn(
        'inline-flex h-6 max-w-full min-w-0 items-center gap-1 rounded-sm pl-1.5 text-xs font-medium whitespace-nowrap [&>svg]:size-3 [&>svg]:shrink-0 [&>svg]:opacity-80',
        onRemove ? 'pr-0.5' : 'pr-1.5',
        t.className,
        className,
      )}
    >
      {icon}
      <span className="min-w-0 truncate">{children}</span>
      {onRemove && (
        <button
          type="button"
          aria-label={removeLabel}
          onClick={onRemove}
          className="relative grid size-5 shrink-0 place-items-center rounded-xs outline-none after:absolute after:-inset-2 hover:bg-chip-hover focus-visible:ring-3 focus-visible:ring-ring/50"
        >
          <XIcon aria-hidden className="size-3" />
        </button>
      )}
    </span>
  )
}

const whereIcon = {
  metric: SigmaIcon,
  dimension: SplitIcon,
  value: TagIcon,
  domain: FolderIcon,
  term: EqualIcon,
}

/** A plain "applies to" word as its chip: a metric, a dimension or its value, a domain or the author's own word. */
export function WhereChip({
  w,
  label,
  onRemove,
  named,
  icon,
  className,
}: {
  w: string
  label?: ReactNode
  onRemove?: () => void
  /** In place of its kind's icon: a filter chip's funnel while it is pointed at. */
  icon?: ReactNode
  className?: string
  /** Read, not edited or filtered by: the name has its card and opens. An author's own word does not. */
  named?: boolean
}) {
  const vocabulary = useVocabulary()
  const domains = useDomains()
  const kind = kindOfWhere(w, vocabulary, domains)
  const Icon = whereIcon[kind]
  const domain = kind === 'domain' ? domainIdByName(w, domains) : undefined
  const hue = domain ? domainHue(domain) : undefined
  const of: NameRef | null = !named
    ? null
    : kind === 'domain'
      ? domain
        ? { kind: 'domain', id: domain }
        : null
      : kind === 'term'
        ? null
        : { kind, name: w }
  const chip = (
    <TagChip
      tone={kind === 'value' ? 'dimension' : kind}
      hue={hue}
      icon={icon ?? <Icon aria-hidden />}
      onRemove={onRemove}
      removeLabel={onRemove ? `Remove ${w}` : undefined}
      title={of ? undefined : w}
      className={cn(kind === 'metric' ? undefined : 'shrink-0', of && OPENS, className)}
    >
      {label ?? w}
    </TagChip>
  )
  return of ? <Named of={of} label={w} chip={chip} /> : chip
}

/**
 * The name card (name-card.tsx), handed down by the app's shell rather than imported here: this
 * module and the mention chip both draw names, and a module both of them import would be split off
 * the first load into a chunk of its own, with the parts it uses. Outside the shell (a test, a page
 * of its own) a chip is drawn without a card.
 */
export const NameCardSlot = React.createContext<{ NameCard: typeof NameCard } | null>(null)

/** A chip with its name's card. */
export function Named({ of, label, chip }: { of: NameRef; label: string; chip: ReactElement }) {
  const slot = React.useContext(NameCardSlot)
  return slot ? (
    <slot.NameCard of={of} label={label} trigger={chip as ReactElement<Record<string, unknown>>} />
  ) : (
    chip
  )
}

/** A domain's dot: its hue, or a neutral ring for the sandbox. */
export function DomainDot({ id, className }: { id: DomainId; className?: string }) {
  const h = domainHue(id)
  return (
    <span
      aria-hidden
      className={cn(
        'inline-block size-2.5 shrink-0 rounded-full',
        h === null ? 'border border-muted-foreground' : 'bg-chip-dot',
        className,
      )}
      style={h === null ? undefined : ({ '--chip-h': h } as CSSProperties)}
    />
  )
}
