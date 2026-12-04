import * as React from 'react'
import { normalizeName } from '@domain/normalize-name'
import { pastedValues, valuePart } from '@domain/values'
import { toApiError } from '@/api/errors'
import { useWrite } from '@/api/queries'
import { PlusIcon } from '@/components/icons'
import { FoldTrigger } from '@/components/footnote/fold'
import { NameChips, withNames } from '@/components/footnote/name-chips'
import { Button } from '@/components/ui/button'
import { Collapsible, CollapsibleContent } from '@/components/ui/collapsible'
import { Field, FieldDescription, FieldError, FieldLabel } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import type { Definition, DefinitionValue } from '@/lib/definitions'
import { toast } from '@/lib/toast'
import { useDomains, useMe } from '@/lib/workspace'
import { NameCard } from '@/components/footnote/name-card'
import { OPENS } from '@/components/footnote/tag-chip'
import { useRoute } from '@/lib/router'
import { chipTone } from '@/lib/tones'
import { cn } from '@/lib/utils'

// A dimension's values on its page (values without figures, V1): the ones people and owners
// published, and two ways to add more, one at a time or as a pasted list. An owner of the
// dimension's domain or an admin publishes them at once; anyone else's wait for one on the Names
// card. Footnote reads no value from the data: these are the values context is written about. A
// value has no page of its own yet: a click on one anywhere else opens its dimension here, at its
// row, lit.
// A value's other names are chips, as the dimension's own are. The code in your data (`NO` for
// Norway) waits under a fold: most values never need one, and the line under it says, in the
// value's own words, what it does: an agent's filter finds the value by it, a question never does.
// The name as snake_case (`paid_social` for Paid social) is the value's key, read as a code already.

/** How many values show before Show all: a dimension can have thousands. */
const FIRST_VALUES = 12

const n = (x: number) => x.toLocaleString('en-GB')
const count = (x: number) => `${n(x)} ${x === 1 ? 'value' : 'values'}`
/** Words after commas, each once: "Norge, NO" is two. */
const words = (text: string) => [
  ...new Set(
    text
      .split(',')
      .map((word) => word.trim())
      .filter(Boolean),
  ),
]

/**
 * One value: its name with its card (how many items apply, and Show in Context), and its other
 * names. `lit`: a click on the value elsewhere opened its dimension here, at this row.
 */
function ValueLine({ value, of, lit }: { value: DefinitionValue; of: string; lit: boolean }) {
  const row = React.useRef<HTMLLIElement>(null)
  React.useEffect(() => {
    if (lit) row.current?.scrollIntoView({ block: 'center' })
  }, [lit])
  const said = [
    value.aliases.length > 0 && `also ${value.aliases.join(', ')}`,
    value.writtenAs.length > 0 && `code in your data ${value.writtenAs.join(', ')}`,
  ].filter(Boolean)
  const tone = chipTone('dimension')
  return (
    <li
      ref={row}
      data-value={value.name}
      aria-current={lit ? 'true' : undefined}
      // Its left edge in the dimension chips' outline hue, as Ask outlines a value.
      style={lit ? { ...tone.style, borderColor: 'oklch(0.62 0.14 var(--chip-h))' } : undefined}
      className={cn(
        'flex min-w-0 flex-wrap items-baseline gap-x-2 py-1.5',
        lit && cn('-mx-1.5 scroll-mt-4 rounded-sm border-l-2 px-1.5', tone.className),
      )}
    >
      <NameCard
        of={{ kind: 'value', name: value.name, of }}
        label={value.name}
        here
        trigger={<span className={cn('rounded-sm font-medium', OPENS)}>{value.name}</span>}
      />
      {said.length > 0 && <span className="text-xs text-muted-foreground">{said.join(' · ')}</span>}
    </li>
  )
}

export default function DimensionValues({ d }: { d: Definition }) {
  const me = useMe()
  const domains = useDomains()
  const write = useWrite()
  const id = React.useId()
  const values = d.values ?? []
  // The value a click elsewhere opened this dimension at (`?value=Norway`): lit, and in sight.
  const at = useRoute().query.get('value')
  const atIndex = at ? values.findIndex((v) => v.name === at) : -1
  const [all, setAll] = React.useState(false)
  const [adding, setAdding] = React.useState<'one' | 'list' | null>(null)
  const [name, setName] = React.useState('')
  const [aliases, setAliases] = React.useState<string[]>([])
  const [alias, setAlias] = React.useState('')
  const [writtenAs, setWrittenAs] = React.useState('')
  const [list, setList] = React.useState('')
  const [problem, setProblem] = React.useState<string | null>(null)
  const [busy, setBusy] = React.useState(false)
  // Who publishes what is added here: the person, or the owners of the dimension's domain.
  const publishes = me.admin || (!!d.domain && me.owns.includes(d.domain))
  const owner = d.domain
    ? `an owner of ${domains[d.domain]?.name ?? 'its domain'}`
    : 'an admin, since it has no domain'
  // Only the names are sent: the keys the list is read with tell its repeats apart.
  const pasted = pastedValues('dim:pasted', list)
  const shown = all || atIndex >= FIRST_VALUES ? values : values.slice(0, FIRST_VALUES)

  const close = () => {
    setAdding(null)
    setName('')
    setAliases([])
    setAlias('')
    setWrittenAs('')
    setList('')
    setProblem(null)
  }
  const send = async (written: { name: string; aliases: string[]; writtenAs: string[] }[]) => {
    setBusy(true)
    setProblem(null)
    try {
      const done = await write('addValues', { dimension: d.name, values: written })
      const what =
        done.values.length === 1 ? (done.values[0]?.name ?? 'The value') : count(done.values.length)
      toast(
        done.outcome === 'published'
          ? `${what} ${done.values.length === 1 ? 'is' : 'are'} published`
          : `${what} ${done.values.length === 1 ? 'waits' : 'wait'} for ${owner}`,
      )
      close()
    } catch (error) {
      setProblem(toApiError(error).message)
    } finally {
      setBusy(false)
    }
  }
  const submitOne = (e: React.FormEvent) => {
    e.preventDefault()
    if (!name.trim()) return setProblem('Write the value’s name.')
    // A name still in the box when the form is sent is one of them too.
    void send([
      { name: name.trim(), aliases: withNames(aliases, alias), writtenAs: words(writtenAs) },
    ])
  }
  const submitList = (e: React.FormEvent) => {
    e.preventDefault()
    if (pasted.unreadable.length)
      return setProblem(`“${pasted.unreadable[0]}” has no letter or digit to name a value with.`)
    if (!pasted.values.length) return setProblem('Paste at least one value, one per line.')
    void send(pasted.values.map(({ name, aliases }) => ({ name, aliases, writtenAs: [] })))
  }
  const verb = publishes ? 'Publish' : 'Suggest'

  return (
    <section aria-labelledby={`${id}-label`} className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
        <h3 id={`${id}-label`} className="text-sm font-medium">
          Values{' '}
          {values.length > 0 && (
            <span className="text-xs font-normal text-muted-foreground tabular-nums">
              {n(values.length)}
            </span>
          )}
        </h3>
        {!adding && (
          <span className="flex items-center gap-1">
            <Button variant="ghost" onClick={() => setAdding('one')}>
              <PlusIcon data-icon="inline-start" />
              Add a value
            </Button>
            <Button variant="ghost" onClick={() => setAdding('list')}>
              Paste a list
            </Button>
          </span>
        )}
      </div>
      {values.length ? (
        <>
          <ul className="flex flex-col text-sm">
            {shown.map((value) => (
              <ValueLine key={value.name} value={value} of={d.name} lit={value.name === at} />
            ))}
          </ul>
          {shown.length < values.length && (
            <Button variant="ghost" className="w-fit" onClick={() => setAll(true)}>
              Show all {n(values.length)}
            </Button>
          )}
        </>
      ) : (
        <p className="text-sm text-muted-foreground">
          No values yet. Add the ones context is written about, so an item can say it applies to one
          of them. Your data tool has the full list.
        </p>
      )}
      {adding === 'one' && (
        <form onSubmit={submitOne} className="flex flex-col gap-3 rounded-md border p-3">
          <Field>
            <FieldLabel htmlFor={`${id}-name`}>Name</FieldLabel>
            <Input
              id={`${id}-name`}
              autoFocus
              autoComplete="off"
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </Field>
          <Field>
            <FieldLabel htmlFor={`${id}-aliases`}>Other names</FieldLabel>
            <NameChips
              id={`${id}-aliases`}
              names={aliases}
              text={alias}
              onNames={setAliases}
              onText={setAlias}
              describedBy={`${id}-aliases-help`}
            />
            <FieldDescription id={`${id}-aliases-help`}>
              Words people say for it. A comma or Enter adds one.
            </FieldDescription>
          </Field>
          <CodeInYourData
            id={`${id}-written`}
            dimension={d.name}
            name={name.trim()}
            code={writtenAs}
            onCode={setWrittenAs}
          />
          {problem && <FieldError>{problem}</FieldError>}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm text-muted-foreground">
              {publishes ? 'It is published at once.' : `It waits for ${owner}.`}
            </p>
            <span className="ml-auto flex gap-2">
              <Button type="button" variant="ghost" onClick={close}>
                Cancel
              </Button>
              <Button type="submit" disabled={busy}>
                {verb}
              </Button>
            </span>
          </div>
        </form>
      )}
      {adding === 'list' && (
        <form onSubmit={submitList} className="flex flex-col gap-3 rounded-md border p-3">
          <Field>
            <FieldLabel htmlFor={`${id}-list`}>Values, one per line</FieldLabel>
            <Textarea
              id={`${id}-list`}
              autoFocus
              rows={6}
              value={list}
              onChange={(e) => setList(e.target.value)}
            />
            <FieldDescription>Other names after commas, as in “North, Northern”.</FieldDescription>
          </Field>
          {problem && <FieldError>{problem}</FieldError>}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm text-muted-foreground">
              {publishes ? 'They are published at once.' : `They wait for ${owner}.`}
            </p>
            <span className="ml-auto flex gap-2">
              <Button type="button" variant="ghost" onClick={close}>
                Cancel
              </Button>
              <Button type="submit" disabled={busy || !pasted.values.length}>
                {verb} {pasted.values.length ? count(pasted.values.length) : 'values'}
              </Button>
            </span>
          </div>
        </form>
      )}
    </section>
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
  code,
  onCode,
}: {
  id: string
  dimension: string
  name: string
  code: string
  onCode: (code: string) => void
}) {
  const codes = words(code)
  const [open, setOpen] = React.useState(codes.length > 0)
  // The name as a code in the data, such as paid_social for Paid social: the value's key reads as
  // one, so an agent's filter finds it with nothing written.
  const example = name && valuePart(name)
  const plain = example && normalizeName(example) !== normalizeName(name) ? example : null
  const read = plain && !codes.some((c) => normalizeName(c) === plain) ? [...codes, plain] : codes
  return (
    <Collapsible open={open} onOpenChange={setOpen} className="flex flex-col gap-2">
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
