import { ToolLogo } from '@/components/footnote/tool-logo'
import { lookOf } from '@/model/integrations'

/**
 * Where a read-only meaning comes from: the tool's logo and name in a bordered chip, then what to
 * do about it. A chip beside "Also called" names would read as one, so this one has a border, a
 * plate and no remove button, and it says "read-only" for a screen reader. The logo is the tool's
 * own, as provided and never inverted; a neutral cube glyph in its place is a one-line swap here.
 */
export function FromToolChip({
  tool,
  connector,
  children = 'Change it there.',
}: {
  tool: string
  connector: string | undefined
  children?: string
}) {
  return (
    <>
      <span className="inline-flex h-6 items-center gap-1.5 rounded-sm border bg-background pr-2 pl-1 font-medium whitespace-nowrap text-foreground">
        <ToolLogo c={lookOf(connector)} size="sm" className="size-4 rounded-xs p-0.5" />
        From {tool}
        <span className="sr-only">, read-only.</span>
      </span>
      {children}
    </>
  )
}
