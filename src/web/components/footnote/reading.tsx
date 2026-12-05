import type * as React from 'react'
import { SearchIcon } from '@/components/icons'
import { cn } from '@/lib/utils'
import { useStages } from '@/lib/stages'
import { WorkingMark } from '@/components/footnote/working-mark'

// The staged look-up, where an agent's kind of work really happens (Ask, Try it, the answer panel,
// Quality's check): one quiet line, Footnote's working mark and a shimmer on the words while it
// works, then what it found. Shimmer is only ever on these words. With reduced motion the mark
// rests as the logo, the shimmer stands still and the words still say what is happening.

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
