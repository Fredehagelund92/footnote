import * as React from 'react'
import { useVocabulary } from '@/api/queries'
import { CircleSlashIcon, FolderIcon, TagIcon, UserRoundIcon } from '@/components/icons'
import { useReadAhead } from '@/lib/read-ahead'
import { cn } from '@/lib/utils'
import { PersonAvatar } from '@/components/footnote/bits'
import { FamilyGlyph, TypeGlyph } from '@/components/footnote/type-glyph'
import { kindIcons } from '@/components/footnote/kind-icons'
import { NameCard, useNameScope } from '@/components/footnote/name-card'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { chipTone, domainHue } from '@/lib/tones'
import { openDock } from '@/lib/dock'
import { valueOfKey, type NameRef } from '@/lib/names'
import {
  mentionParts,
  parseMentionId,
  useMentionTarget,
  type Mentionable,
  type MentionRef,
} from '@/lib/mentions'

// A mention as a small chip with its type's icon, the same in the editors, the Ask composer, a
// question, comments and read-only text. A context item opens in the dock; every other name has
// the one name card (name-card.tsx) and opens as it does everywhere. Navigation only. A target that
// was deleted or archived keeps the author's words in a calm dashed chip that says it is no
// longer available.

/** The type icon for a mention, at the chip's size. */
export function MentionIcon({
  m,
  className,
  avatar,
}: {
  m: Pick<Mentionable, 'kind' | 'contextKind' | 'synonym' | 'family' | 'label'> & { id?: string }
  className?: string
  avatar?: boolean
}) {
  const cls = cn('size-3 shrink-0 text-muted-foreground', className)
  switch (m.kind) {
    case 'domain':
      return <FolderIcon aria-hidden className={cls} />
    case 'metric':
    case 'dimension':
    case 'term':
      // A family is marked by its stack, as search and Definitions mark it.
      if (m.family) return <FamilyGlyph className={cls} />
      return (
        <TypeGlyph d={{ type: m.kind, sameAs: m.synonym ? m.label : undefined }} className={cls} />
      )
    case 'context': {
      const Icon = kindIcons[m.contextKind ?? 'note']
      return <Icon aria-hidden className={cls} />
    }
    // A value of any dimension is a tag of it.
    case 'value':
      return <TagIcon aria-hidden className={cls} />
    case 'person':
      // In a list a face helps; in a line of text the initials would be too small to read.
      return avatar ? (
        <PersonAvatar name={m.label} size={20} />
      ) : (
        <UserRoundIcon aria-hidden className={cls} />
      )
  }
}

// Whole, never broken across lines: the chip sits on the text's baseline and the line wraps around
// it; a title longer than the line ends in an ellipsis inside the chip, the full title on hover.
const chip =
  'mention-chip inline-flex max-w-full items-baseline gap-1 rounded-sm px-1.5 py-px align-baseline text-sm font-medium whitespace-nowrap [&>svg]:self-center'

/** A mention's tint: the same as its tag chip (metrics, dimensions and their values, terms and domains tinted; the rest neutral). */
function mentionTone(kind: string, key: string) {
  if (kind === 'metric' || kind === 'dimension' || kind === 'term') return chipTone(kind)
  if (kind === 'value') return chipTone('dimension')
  if (kind === 'domain') return chipTone('domain', domainHue(key))
  return chipTone('neutral')
}

/** The chip's words: cut with an ellipsis when the line is too short for them. */
const Label = ({ children }: { children: React.ReactNode }) => (
  <span className="min-w-0 truncate">{children}</span>
)

/**
 * One mention. `interactive` is off inside a text box while typing (the box's own caret and
 * keys come first) and on everywhere it is read.
 */
export function MentionChip({
  mention,
  interactive = true,
  className,
}: {
  mention: MentionRef
  interactive?: boolean
  className?: string
}) {
  const target = useMentionTarget(mention.id)
  const ahead = useReadAhead()
  const vocabulary = useVocabulary()
  const scope = useNameScope()
  const label = mention.label || target?.label || ''

  if (!target)
    return (
      <Tooltip>
        <TooltipTrigger
          render={
            <span
              tabIndex={interactive ? 0 : undefined}
              className={cn(
                chip,
                'border border-dashed border-muted-foreground/60 bg-transparent font-normal text-muted-foreground',
                className,
              )}
            />
          }
        >
          <CircleSlashIcon aria-hidden className="size-3 shrink-0" />
          <Label>{label}</Label>
          <span className="sr-only">, no longer available</span>
        </TooltipTrigger>
        <TooltipContent>No longer available. These are the author's words.</TooltipContent>
      </Tooltip>
    )

  const body = (
    <>
      <MentionIcon m={target} />
      <Label>{label}</Label>
    </>
  )
  const { kind, key } = parseMentionId(target.id)
  const tone = mentionTone(kind, key)
  if (!interactive)
    return (
      <span title={label} style={tone.style} className={cn(chip, tone.className, className)}>
        {body}
      </span>
    )
  // In a dialog (History), the dialog closes first: the panel never opens behind it.
  const openItem = () => {
    scope.leave?.()
    openDock('context', key)
  }
  const button = (
    <span
      role="button"
      tabIndex={0}
      style={tone.style}
      className={cn(
        chip,
        tone.className,
        'cursor-pointer transition-[filter] outline-none hover:brightness-95 focus-visible:ring-3 focus-visible:ring-ring/50 dark:hover:brightness-125',
        className,
      )}
      {...(kind === 'context' ? ahead(key) : {})}
      onClick={(e) => {
        if (kind !== 'context') return
        e.stopPropagation()
        openItem()
      }}
      onKeyDown={(e) => {
        if (kind !== 'context' || (e.key !== 'Enter' && e.key !== ' ')) return
        e.preventDefault()
        openItem()
      }}
    >
      {body}
    </span>
  )
  // A context item opens in the side panel; every other name has its card (name-card.tsx).
  if (kind === 'context') return button
  const of: NameRef =
    kind === 'value'
      ? valueOfKey(key, label, vocabulary)
      : kind === 'domain'
        ? { kind: 'domain', id: key }
        : kind === 'person'
          ? { kind: 'person', name: key }
          : { kind, name: key }
  return <NameCard of={of} label={label} trigger={button} />
}

/** Stored text with its mentions as chips: for read-only paragraphs, list items and questions. */
export function MentionText({ text, interactive }: { text: string; interactive?: boolean }) {
  const parts = mentionParts(text)
  return (
    <>
      {parts.map((p, i) => {
        if (typeof p === 'string') {
          // Punctuation that follows a chip travels with it (below), so it never starts a line alone.
          const lead = typeof parts[i - 1] === 'object' ? (p.match(/^[.,;:!?)]+/)?.[0] ?? '') : ''
          return <React.Fragment key={i}>{p.slice(lead.length)}</React.Fragment>
        }
        const next = parts[i + 1]
        const punct = typeof next === 'string' ? (next.match(/^[.,;:!?)]+/)?.[0] ?? '') : ''
        const chip = (
          <MentionChip
            mention={p}
            interactive={interactive}
            className={punct ? 'min-w-0' : undefined}
          />
        )
        return punct ? (
          <span key={i} className="inline-flex max-w-full items-baseline whitespace-nowrap">
            {chip}
            {punct}
          </span>
        ) : (
          <React.Fragment key={i}>{chip}</React.Fragment>
        )
      })}
    </>
  )
}

/**
 * "Mentioned in": the context items and terms that link here, as a plain list (not a graph).
 * Nothing when nothing does. Links never change what agents get.
 */
