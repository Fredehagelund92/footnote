import * as React from 'react'
import { EqualIcon } from '@/components/icons'
import { TagChip } from '@/components/footnote/tag-chip'
import { parseTags } from '@/lib/definitions'

// A value's other names, typed as chips: on a dimension's page and in the picker's form for a new
// value (values without figures).

/** The names so far with the words typed after them, each once whatever its case. */
export const withNames = (names: readonly string[], typed: string) =>
  parseTags([...names, typed].join(','))

/**
 * A value's other names as chips, as the dimension's own are: a comma or Enter makes the words
 * typed a chip, Backspace in the empty box takes the last one back into it, x removes one.
 */
export function NameChips({
  id,
  names,
  text,
  onNames,
  onText,
  describedBy,
  placeholder = 'Such as Norge for Norway',
  invalid,
}: {
  id: string
  names: string[]
  text: string
  onNames: (names: string[]) => void
  onText: (text: string) => void
  describedBy: string
  placeholder?: string
  /** A name here is refused: the box is marked, as an input is. */
  invalid?: boolean
}) {
  const input = React.useRef<HTMLInputElement>(null)
  const add = (typed: string) => {
    onNames(withNames(names, typed))
    onText('')
  }
  return (
    // A press beside the chips puts the caret in the box, as in any text field.
    <div
      onMouseDown={(e) => {
        if (e.target !== e.currentTarget) return
        e.preventDefault()
        input.current?.focus()
      }}
      // Marked as the input is when a name here is refused, with the input's own classes.
      aria-invalid={invalid || undefined}
      className="flex min-h-8 w-full flex-wrap items-center gap-1 rounded-md border border-input px-1 py-0.5 focus-within:border-ring focus-within:ring-3 focus-within:ring-ring/50 aria-invalid:border-destructive aria-invalid:ring-3 aria-invalid:ring-destructive/20 dark:bg-input/10 dark:aria-invalid:border-destructive/50 dark:aria-invalid:ring-destructive/40"
    >
      {names.map((word) => (
        <TagChip
          key={word}
          tone="term"
          icon={<EqualIcon aria-hidden />}
          onRemove={() => {
            onNames(names.filter((x) => x !== word))
            input.current?.focus()
          }}
          removeLabel={`Remove the other name ${word}`}
          className="max-w-48"
        >
          {word}
        </TagChip>
      ))}
      <input
        ref={input}
        id={id}
        autoComplete="off"
        value={text}
        aria-describedby={describedBy}
        aria-invalid={invalid || undefined}
        placeholder={names.length ? undefined : placeholder}
        onChange={(e) => {
          const v = e.target.value
          // A comma typed or pasted: every finished word becomes a chip, the rest stays. A space
          // before a name, as after a comma, is no part of it.
          if (!v.includes(',')) return onText(v.trimStart())
          const parts = v.split(',')
          onNames(withNames(names, parts.slice(0, -1).join(',')))
          onText(parts[parts.length - 1]!.trimStart())
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && text.trim()) {
            e.preventDefault()
            add(text)
          } else if (e.key === 'Backspace' && !text && names.length) {
            e.preventDefault()
            onText(names[names.length - 1]!)
            onNames(names.slice(0, -1))
          }
        }}
        onBlur={() => text.trim() && add(text)}
        className="h-6 min-w-28 flex-1 bg-transparent px-1 text-base outline-none placeholder:text-muted-foreground md:text-sm pointer-coarse:h-8"
      />
    </div>
  )
}
