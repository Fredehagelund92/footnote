import type { DriverWay } from '@domain/item'
import { cn } from '@/lib/utils'
import { wayWords } from '@/model/drivers'

// Which way a driver moves its metric (FR-150), as two small arrows: the first is the metric that
// moves going up, the second what the metric it moves does then. Up and up is the same way, up
// and down (in the caution colour) the opposite way, and an arrow both ways is either way. Drawn
// as an SVG, so it adds nothing to the stylesheet.

const UP = 'M4 12V4M4 4L1.5 6.5M4 4l2.5 2.5'
const SECOND: Record<DriverWay, string> = {
  same: 'M12 12V4M12 4L9.5 6.5M12 4l2.5 2.5',
  opposite: 'M12 4v8M12 12l-2.5-2.5M12 12l2.5-2.5',
  either: 'M12 3.5v9M12 3.5L10 5.5M12 3.5l2 2M12 12.5l-2-2M12 12.5l2-2',
}

/** The way as a 16px glyph, named for a screen reader: "Higher, lower". */
export function DriverWayGlyph({ way, className }: { way: DriverWay; className?: string }) {
  return (
    <svg
      role="img"
      aria-label={wayWords[way]}
      viewBox="0 0 16 16"
      className={cn('size-4 shrink-0', className)}
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <title>{wayWords[way]}</title>
      <path d={UP} />
      <path d={SECOND[way]} className={way === 'opposite' ? 'text-caution' : undefined} />
    </svg>
  )
}
