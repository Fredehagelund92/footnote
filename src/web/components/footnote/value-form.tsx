import * as React from 'react'
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { normalizeName } from '@domain/normalize-name'
import { clashWords, valueClash, type HeldValue } from '@domain/values'
import { toApiError } from '@/api/errors'
import { heldValuesQuery } from '@/api/queries'
import { TriangleAlertIcon } from '@/components/icons'
import { FoldTrigger } from '@/components/footnote/fold'
import { NameChips, withNames } from '@/components/footnote/name-chips'
import { Button } from '@/components/ui/button'
import { Collapsible, CollapsibleContent } from '@/components/ui/collapsible'
import { Field, FieldDescription, FieldError, FieldLabel } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { useDebounced } from '@/lib/mentions'

// The form a value is written in: its name, its other names as chips, and the code in your data
// folded, with a word or a code another value has said at the word before anything is sent. The
// dimension's page adds values with it, one after another, and changes one in place; the Names
// card changes a waiting value with it before it is published. A dimension can hold 100,000
// values, so the service says which of them hold the words, once typing rests.

/** Words after commas, each once: "Norge, NO" is two. */
export const words = (text: string) => [
  ...new Set(
    text
      .split(',')
      .map((word) => word.trim())
      .filter(Boolean),
  ),
]

/** A value as the form sends it. */
export type Written = { name: string; aliases: string[]; writtenAs: string[] }

export function ValueForm({
  label,
  dimension,
  dimensionKey,
  changing,
  start,
  keyOf,
  held,
  value,
  submit,
  onSubmit,
  onCancel,
  cancel = 'Cancel',
  line,
  again,
}: {
  /** The form's name, as a screen reader says it: "Add a value", "Change Email". */
  label: string
  dimension: string
  /** The dimension, by key (`dim:market`): the service holds its values. */
  dimensionKey: string
  /** The key of the value being changed: it may repeat its own words. */
  changing?: string | null
  /** A new value's name to start from: the words a search found nothing for. */
  start?: string
  /** The key a name makes: a new value's from its name, a changed value's its own. */
  keyOf: (name: string) => string | null
  /** Values only this place knows of yet, besides the service's: what the value may not repeat. */
  held: readonly HeldValue[]
  /** The value as it is, when it is changed. */
  value?: { name: string; aliases: readonly string[]; codes: readonly string[] }
  /** The send button's words. */
  submit: string
  /** Sends the value; a refusal it throws is said under the form. */
  onSubmit: (written: Written) => Promise<void>
  onCancel: () => void
  cancel?: string
  /** Who publishes it, said beside the buttons. */
  line: React.ReactNode
  /** Sent, the form empties and waits for the next one (adding a list by hand). */
  again?: boolean
}) {
  const id = React.useId()
  const nameBox = React.useRef<HTMLInputElement>(null)
  const [name, setName] = React.useState(value?.name ?? start ?? '')
  const [aliases, setAliases] = React.useState<string[]>([...(value?.aliases ?? [])])
  const [alias, setAlias] = React.useState('')
  const [code, setCode] = React.useState(value?.codes.join(', ') ?? '')
  const [problem, setProblem] = React.useState<string | null>(null)
  const [busy, setBusy] = React.useState(false)
  // Each value starts its code folded again: most need none.
  const [round, setRound] = React.useState(0)
  const named = withNames(aliases, alias)
  const written = { name: name.trim(), aliases: named, writtenAs: words(code) }
  const key = written.name ? keyOf(written.name) : null
  // The values that hold these words, as the service holds them, asked for once typing rests.
  const asking = useDebounced(JSON.stringify(written))
  const asked = React.useMemo(() => JSON.parse(asking) as Written, [asking])
  const holding = useQuery({
    ...heldValuesQuery({ dimension: dimensionKey, values: [asked] }),
    enabled: asked.name !== '',
    placeholderData: keepPreviousData,
  }).data
  const others = [
    ...held,
    ...(holding ?? []).filter((h) => h.key !== changing && !held.some((x) => x.key === h.key)),
  ]
  const clash = key ? valueClash({ key, ...written }, others) : null
  const same =
    !!value &&
    written.name === value.name &&
    written.aliases.join('\n') === value.aliases.join('\n') &&
    written.writtenAs.join('\n') === value.codes.join('\n')

  const send = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!written.name) return setProblem('Write the value’s name.')
    if (clash) return nameBox.current?.focus()
    if (same) return
    setBusy(true)
    setProblem(null)
    try {
      await onSubmit(written)
      if (!again) return
      setName('')
      setAliases([])
      setAlias('')
      setCode('')
      setRound((r) => r + 1)
      nameBox.current?.focus()
    } catch (error) {
      setProblem(toApiError(error).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <form
      onSubmit={(e) => void send(e)}
      onKeyDown={(e) => {
        if (e.key === 'Escape' && !again) {
          e.stopPropagation()
          onCancel()
        }
      }}
      aria-label={label}
      className="flex flex-col gap-3"
    >
      <div className="grid gap-3 @lg:grid-cols-2">
        <Field>
          <FieldLabel htmlFor={`${id}-name`}>Name</FieldLabel>
          <Input
            ref={nameBox}
            id={`${id}-name`}
            autoFocus
            autoComplete="off"
            value={name}
            aria-invalid={clash?.field === 'name' || undefined}
            aria-describedby={clash ? `${id}-clash` : undefined}
            onChange={(e) => setName(e.target.value)}
          />
        </Field>
        <Field>
          <FieldLabel htmlFor={`${id}-aliases`}>
            Also called <span className="font-normal text-muted-foreground">optional</span>
          </FieldLabel>
          <NameChips
            id={`${id}-aliases`}
            names={aliases}
            text={alias}
            onNames={setAliases}
            onText={setAlias}
            describedBy={clash?.field === 'alias' ? `${id}-clash` : `${id}-aliases-help`}
            invalid={clash?.field === 'alias'}
          />
          <FieldDescription id={`${id}-aliases-help`}>
            Words people say for it. A comma or Enter adds one.
          </FieldDescription>
        </Field>
      </div>
      {clash && (
        <p id={`${id}-clash`} className="flex items-start gap-2 text-sm text-destructive">
          <TriangleAlertIcon aria-hidden className="mt-0.5 size-3.5 shrink-0" />
          <span>
            {clashWords(clash, dimension)}
            {clash.field === 'alias' && ' Remove it here.'}
          </span>
        </p>
      )}
      <CodeInYourData
        key={round}
        id={`${id}-written`}
        dimension={dimension}
        name={written.name}
        part={key && key.slice(key.indexOf('/') + 1)}
        code={code}
        onCode={setCode}
        invalid={clash?.field === 'code'}
      />
      {problem && <FieldError>{problem}</FieldError>}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="flex items-center gap-2 text-sm text-muted-foreground">{line}</p>
        <span className="ml-auto flex gap-2">
          <Button type="button" variant="ghost" onClick={onCancel}>
            {cancel}
          </Button>
          <Button type="submit" disabled={busy || !written.name || !!clash || same}>
            {submit}
          </Button>
        </span>
      </div>
      {again && (
        <p className="text-xs text-muted-foreground">
          Enter adds it and opens the next one, so a short list goes in without the mouse.
        </p>
      )}
    </form>
  )
}

/**
 * The code your data stores for a value, folded: most values need none. It opens by itself when
 * it holds one, and the line under it says what the code does with this value's own words. The
 * name as snake_case needs none written: the value's key is read as a code.
 */
function CodeInYourData({
  id,
  dimension,
  name,
  part,
  code,
  onCode,
  invalid,
}: {
  id: string
  dimension: string
  name: string
  /** The value's key's own part, read as a code: paid_social. */
  part: string | null
  code: string
  onCode: (code: string) => void
  /** Another value has the code: the field is marked, and opens. */
  invalid?: boolean
}) {
  const codes = words(code)
  const [open, setOpen] = React.useState(codes.length > 0)
  // The key's own part as a code in the data, such as paid_social for Paid social: it reads as one,
  // so an agent's filter finds the value with nothing written. A changed value keeps its key.
  const plain = part && normalizeName(part) !== normalizeName(name) ? part : null
  const read = plain && !codes.some((c) => normalizeName(c) === plain) ? [...codes, plain] : codes
  return (
    <Collapsible open={open || invalid} onOpenChange={setOpen} className="flex flex-col gap-2">
      <p>
        <FoldTrigger
          variant="inline"
          // Folded again, it still says the code it holds, which is sent with the value.
          label={`Your data stores a code for it${!open && codes.length ? `: ${codes.join(', ')}` : ''}`}
          className="-ml-1 px-1 text-sm text-muted-foreground"
        />
      </p>
      <CollapsibleContent>
        <Field>
          <FieldLabel htmlFor={id}>Code in your data</FieldLabel>
          <Input
            id={id}
            autoComplete="off"
            spellCheck={false}
            value={code}
            placeholder={plain ? undefined : 'NO'}
            aria-invalid={invalid || undefined}
            aria-describedby={`${id}-line`}
            onChange={(e) => onCode(e.target.value)}
          />
          <p
            id={`${id}-line`}
            aria-live="polite"
            className="rounded-md bg-muted/50 px-2.5 py-2 text-xs leading-relaxed text-muted-foreground"
          >
            {codes.length ? (
              <>
                An agent that filters {dimension} by{' '}
                <span className="font-mono text-foreground">{read.join(' or ')}</span> finds{' '}
                <span className="font-medium text-foreground">{name || 'this value'}</span>. Words
                in a question never use it, so “{codes[0]}” in a sentence stays a plain word.
              </>
            ) : plain ? (
              <>
                An agent that filters {dimension} by{' '}
                <span className="font-mono text-foreground">{plain}</span> finds {name} already,
                with no code written. Fill this in only when your data stores something else, such
                as <span className="font-mono text-foreground">NO</span> for Norway.
              </>
            ) : (
              <>
                Fill it in only when your data stores something other than the name, such as{' '}
                <span className="font-mono text-foreground">NO</span> for Norway. Leave it empty
                when your data says “{name || 'the name'}”.
              </>
            )}
          </p>
        </Field>
      </CollapsibleContent>
    </Collapsible>
  )
}
