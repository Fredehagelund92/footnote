import { ShieldCheckIcon, TrendingUpDownIcon } from '@/components/icons'
import { WayMark } from '@/components/footnote/driver-way'
import { WhereChip } from '@/components/footnote/tag-chip'
import type { NamedMoves } from '@contract/review-path'
import type { DriverHow } from '@domain/drivers'

/** How its owner knows a driver holds, in the words a driver's quick view uses. */
const howWords: Record<DriverHow, string> = {
  part: 'Part of how it is calculated',
  shown: 'Shown by its source',
  believed: 'Believed',
}

/**
 * What a driver says, as the lines of its review (FR-150): the metric that moves, which way, and
 * the metric it moves, then how its owner knows. Its title says the same as a sentence; here the
 * two metrics are named apart, so an owner reads which is which at a glance.
 */
export function DriverLines({ moves }: { moves: NamedMoves }) {
  return (
    <ul className="flex flex-col gap-2.5 text-sm">
      <li className="flex items-start gap-2.5 leading-6">
        <TrendingUpDownIcon aria-hidden className="mt-1 size-4 shrink-0 text-muted-foreground" />
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-1.5">
          <span className="text-muted-foreground">Moves</span>
          <WhereChip w={moves.from} named />
          <WayMark way={moves.way} />
          <WhereChip w={moves.to} named />
        </div>
      </li>
      <li className="flex items-start gap-2.5 leading-6">
        <ShieldCheckIcon aria-hidden className="mt-1 size-4 shrink-0 text-muted-foreground" />
        <div className="min-w-0 flex-1">
          <span className="mr-1.5 text-muted-foreground">How we know</span>
          {howWords[moves.how]}
        </div>
      </li>
    </ul>
  )
}
