import * as React from 'react'
import { SearchIcon } from '@/components/icons'
import { useReducedMotion } from '@/hooks/use-reduced-motion'
import { cn } from '@/lib/utils'
import { useStages } from '@/lib/stages'

// The staged look-up, where an agent's kind of work really happens (Ask, Try it, the answer panel,
// Quality's check): one quiet line, Footnote's working mark and a shimmer on the words while it
// works, then what it found. Shimmer is only ever on these words. With reduced motion the mark
// rests as the logo, the shimmer stands still and the words still say what is happening.

/**
 * The logo's five arm places on its 48 grid (docs/design/logo.md), clockwise from the one that has
 * come loose: where each arm ends, and where its dot sits when it is the loose one.
 */
const ARMS = [
  { x: 32.2, y: 35.3, dotX: 32.8, dotY: 36.1 },
  { x: 15.8, y: 35.3, dotX: 15.2, dotY: 36.1 },
  { x: 10.7, y: 19.7, dotX: 9.7, dotY: 19.4 },
  { x: 24, y: 10, dotX: 24, dotY: 9 },
  { x: 37.3, y: 19.7, dotX: 38.3, dotY: 19.4 },
]

/**
 * Footnote's working mark: the logo, its loose dot going round the five arm places clockwise, 300
 * ms on each (1.5 s, linear), starting from the logo's own loose arm. Done, or with reduced
 * motion, it rests as the logo. The SVG moves itself, so the mark adds nothing to the stylesheet.
 */
export function WorkingMark({ running, className }: { running: boolean; className?: string }) {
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

/**
 * The one line: the working mark and shimmering words while running, a search glyph once done. As
 * Ask's working line (`line`), the words are 14 px and the icon sits in a 16 px slot on a 20 px
 * line, as the line keeps from the first read to the answer (loop-answer.tsx).
 */
export function ReadingLine({
  running,
  line,
  children,
  className,
}: {
  running: boolean
  line?: boolean
  children: React.ReactNode
  className?: string
}) {
  const icon = running ? (
    <WorkingMark running className={line ? undefined : 'size-3.5'} />
  ) : (
    <SearchIcon className="size-3.5 shrink-0" aria-hidden />
  )
  return (
    <span
      data-working-line={line || undefined}
      className={cn(
        'inline-flex items-center text-muted-foreground',
        line ? 'min-h-5 gap-2 text-sm leading-5' : 'gap-1.5 text-xs',
        className,
      )}
    >
      {line ? (
        <span aria-hidden className="flex h-5 w-4 shrink-0 items-center justify-center">
          {icon}
        </span>
      ) : (
        icon
      )}
      <span data-words={line || undefined} className={cn(running && 'shimmer')}>
        {children}
      </span>
    </span>
  )
}

/**
 * Stages, then the content: "Looking up…", "Reading 2 context items…", then `children` settling in.
 * `seen` skips the stages for something shown before (the fast path).
 */
export function ReadingCard({
  seen,
  looking,
  reading,
  className,
  children,
}: {
  /** A key for what is read: shown before, it opens at once. */
  seen: string
  looking: string
  reading: string
  /** Where the line sits while it reads. */
  className?: string
  children: React.ReactNode
}) {
  const { stage, staged } = useStages(seen)
  if (stage !== 'done')
    return (
      <div role="status" className={cn('py-1', className)}>
        <ReadingLine running>{stage === 'looking' ? looking : reading}</ReadingLine>
      </div>
    )
  // After the stages it settles in; on the fast path it is simply there.
  return (
    <div
      className={cn(
        'contents',
        staged && '[&>*]:animate-in [&>*]:duration-(--dur-4) [&>*]:fade-in-0',
      )}
    >
      {children}
    </div>
  )
}
