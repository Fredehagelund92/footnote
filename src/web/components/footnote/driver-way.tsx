import { ArrowDownIcon, ArrowUpDownIcon, ArrowUpIcon } from '@/components/icons'
import { TypeTile } from '@/components/footnote/definition'
import { useGlossary } from '@/lib/definitions'
import { openDock } from '@/lib/dock'
import { href } from '@/lib/router'
import { cn } from '@/lib/utils'
import type { DriverWay, Moves } from '@domain/item'

/** The way a driver moves its metric, as two small arrows: the one that moves, then the moved one. */
export function WayMark({ way, className }: { way: DriverWay; className?: string }) {
  const Second = way === 'same' ? ArrowUpIcon : way === 'opposite' ? ArrowDownIcon : ArrowUpDownIcon
  return (
    <span
      role="img"
      aria-label={wayWords[way]}
      className={cn('inline-flex shrink-0 items-center text-muted-foreground', className)}
    >
      <ArrowUpIcon aria-hidden className="-mr-1 size-3.5" />
      <Second
        aria-hidden
        className={cn('size-3.5', way === 'opposite' && 'text-caution dark:text-caution')}
      />
    </span>
  )
}

/** Which way, in words: what the arrows say to a screen reader. */
const wayWords: Record<DriverWay, string> = {
  same: 'Higher, higher',
  opposite: 'Higher, lower',
  either: 'Higher, either way',
}

/**
 * What a driver says, as one piece that never breaks between its parts: the metric that moves,
 * which way, and the metric it moves, each opening in the panel when Definitions lists it.
 */
export function DriverMoves({ moves }: { moves: Pick<Moves, 'from' | 'to' | 'way'> }) {
  const glossary = useGlossary()
  return (
    <span className="inline-flex max-w-full min-w-0 items-center gap-1.5">
      <MetricChip name={moves.from} d={glossary.find(moves.from)} />
      <WayMark way={moves.way} />
      <MetricChip name={moves.to} d={glossary.find(moves.to)} />
    </span>
  )
}

/** A metric a driver names, which opens it in the panel when Definitions lists it. */
function MetricChip({
  name,
  d,
}: {
  name: string
  d: ReturnType<ReturnType<typeof useGlossary>['find']>
}) {
  const chip =
    'inline-flex h-6 max-w-full min-w-0 items-center gap-1 rounded-md border px-1.5 text-xs'
  if (!d)
    return (
      <span className={cn(chip, 'border-dashed text-muted-foreground')}>
        <span className="truncate">{name}</span>
      </span>
    )
  return (
    <a
      href={href(`/definitions/${encodeURIComponent(d.name)}`)}
      onClick={(e) => {
        if (e.metaKey || e.ctrlKey || e.shiftKey) return
        e.preventDefault()
        openDock('def', d.name, undefined, { trail: true })
      }}
      className={cn(
        chip,
        'font-medium outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50',
      )}
    >
      <TypeTile d={d} className="size-4" />
      <span className="truncate">{d.name}</span>
    </a>
  )
}
