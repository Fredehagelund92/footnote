import * as React from 'react'
import { useReducedMotion } from '@/hooks/use-reduced-motion'
import { cn } from '@/lib/utils'
import { ARMS, holdTabMark } from '@/lib/tab-mark'

// Footnote's working mark, wherever Footnote waits on an agent (docs/design/motion.md): its own
// module, so a place that shows only the mark does not take the reading line with it.

/**
 * Footnote's working mark: the logo, its loose dot going round the five arm places clockwise, 300
 * ms on each (1.5 s, linear), starting from the logo's own loose arm. Done, or with reduced
 * motion, it rests as the logo. The SVG moves itself, so the mark adds nothing to the stylesheet.
 * While it runs, the browser tab's tile runs it too (lib/tab-mark.ts).
 */
export function WorkingMark({ running, className }: { running: boolean; className?: string }) {
  React.useEffect(() => (running ? holdTabMark() : undefined), [running])
  const still = useReducedMotion() || !running
  /** Each place is loose for the first fifth of its own turn, which starts 300 ms after the last. */
  const turn = (i: number, values: string) =>
    still ? null : (
      <animate
        attributeName="opacity"
        values={values}
        keyTimes="0;0.19;0.21;1"
        dur="1.5s"
        begin={`${-((ARMS.length - i) % ARMS.length) * 300}ms`}
        repeatCount="indefinite"
      />
    )
  return (
    <svg
      viewBox="0 0 48 48"
      aria-hidden="true"
      data-working={running || undefined}
      className={cn('size-4 shrink-0', className)}
    >
      {ARMS.map((a, i) => (
        <React.Fragment key={i}>
          <line
            x1={24}
            y1={24}
            x2={a.x}
            y2={a.y}
            stroke="currentColor"
            strokeWidth={10}
            strokeLinecap="round"
            opacity={i === 0 ? 0 : 1}
          >
            {turn(i, '0;0;1;1')}
          </line>
          <circle cx={a.dotX} cy={a.dotY} r={4.5} fill="currentColor" opacity={i === 0 ? 1 : 0}>
            {turn(i, '1;1;0;0')}
          </circle>
        </React.Fragment>
      ))}
    </svg>
  )
}
