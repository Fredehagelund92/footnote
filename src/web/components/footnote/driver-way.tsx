import { ArrowDownIcon, ArrowUpDownIcon, ArrowUpIcon } from '@/components/icons'
import { cn } from '@/lib/utils'
import type { DriverWay } from '@domain/item'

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
