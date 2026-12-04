import { CircleAlertIcon, CircleCheckIcon, InfoIcon } from '@/components/icons'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { toLookAt, type CheckId, type CheckState, type WritingCheck } from '@/lib/writing-checks'

// Before agents read it (FR-151): the writing checks beside the editor, each one a line that says
// what it read. Pressing one lights the words it means in the text; one about a missing value adds
// it to Applies to, and one about time goes to When. They advise and never hold back Publish, so
// none of them is red, and none says the item is true.

const icons: Record<CheckState, typeof CircleAlertIcon> = {
  look: CircleAlertIcon,
  note: InfoIcon,
  fine: CircleCheckIcon,
}
const tones: Record<CheckState, string> = {
  look: 'text-caution',
  note: 'text-primary',
  fine: 'text-good',
}
/** What the icon says to a screen reader, before the check's title. */
const states: Record<CheckState, string> = {
  look: 'Worth a look:',
  note: 'Worth knowing:',
  fine: 'Fine:',
}

const list = (items: string[]) =>
  new Intl.ListFormat('en-GB', { style: 'long', type: 'conjunction' }).format(items)

export function WritingChecks({
  checks,
  lit,
  onLight,
  onAdd,
  onWhen,
}: {
  checks: WritingCheck[]
  /** The check whose words are lit in the text. */
  lit: CheckId | null
  onLight: (id: CheckId | null) => void
  /** Adds values the text names to Applies to. */
  onAdd: (names: string[]) => void
  /** Goes to When, for a check that a date settles. */
  onWhen: () => void
}) {
  if (!checks.length)
    return (
      <p className="text-sm text-muted-foreground">
        Write what agents should know, and the checks read it as you go.
      </p>
    )
  return (
    <ul className="-mx-4 -mb-4 divide-y border-t">
      {checks.map((c) => {
        const Icon = icons[c.state]
        const lights = !!c.lights.sentence || c.lights.words.length > 0
        const body = (
          <>
            <Icon aria-hidden className={cn('mt-0.5 size-4 shrink-0', tones[c.state])} />
            <span className="min-w-0 flex-1">
              <span className="sr-only">{states[c.state]} </span>
              <span className="font-medium">{c.title}</span>
              {c.advice && (
                <span className="block text-xs text-pretty text-muted-foreground">{c.advice}</span>
              )}
            </span>
          </>
        )
        const row = 'flex w-full items-start gap-2 px-4 py-2.5 text-left text-sm md:pr-6'
        const actions = c.state !== 'fine' && (c.add?.length || c.field)
        return (
          <li key={c.id} data-check={c.id} className={cn(lit === c.id && 'bg-muted')}>
            {lights ? (
              <button
                type="button"
                aria-pressed={lit === c.id}
                aria-description="Lights the words it means in the text."
                onClick={() => onLight(lit === c.id ? null : c.id)}
                className={cn(
                  row,
                  'transition-colors outline-none hover:bg-muted/50 focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:ring-inset',
                )}
              >
                {body}
              </button>
            ) : (
              <div className={row}>{body}</div>
            )}
            {actions && (
              <div className="flex flex-wrap gap-2 px-4 pb-3 pl-10">
                {c.add?.length ? (
                  <Button variant="outline" onClick={() => onAdd(c.add!)}>
                    Add {list(c.add)} to Applies to
                  </Button>
                ) : null}
                {c.field === 'when' && (
                  <Button variant="outline" onClick={onWhen}>
                    Set When
                  </Button>
                )}
              </div>
            )}
          </li>
        )
      })}
    </ul>
  )
}

/** The editor's foot: how many checks are worth a look, which opens them. Nothing when none are. */
export function ChecksCount({ checks, onOpen }: { checks: WritingCheck[]; onOpen: () => void }) {
  const count = toLookAt(checks)
  if (!count) return null
  return (
    <button
      type="button"
      onClick={onOpen}
      aria-label={`Before agents read it: ${count} to look at`}
      className="mr-3 flex items-center gap-1.5 rounded-md underline-offset-4 outline-none hover:text-foreground hover:underline focus-visible:ring-3 focus-visible:ring-ring/50"
    >
      <InfoIcon className="size-3.5 shrink-0" aria-hidden />
      {count}
      <span className="max-sm:hidden"> to look at</span>
    </button>
  )
}
