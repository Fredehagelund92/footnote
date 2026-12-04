import * as React from 'react'
import type { Vocabulary } from '@/api/client'
import type { NameCardParts } from '@/components/footnote/name-card'
import type { Filters } from '@/lib/obs-chips'
import type { NameRef } from '@/lib/names'
import type { Fact } from '@/model/items'

// A name's card, its words (name-card.tsx draws the card): what the name is, what it means, its
// other names, how many context items apply to it with Show in Context, and Open. Loaded when a
// card first opens, and handed what it uses of the app as its parts.

/**
 * The context items that apply to a name, as Context's filter for it counts them: none archived,
 * since agents no longer get those. A metric by its name in what an item applies to, a value by
 * its dimension and name, a dimension by any of its values or by itself, a domain as its owner.
 */
export function itemsOf(ref: NameRef, facts: readonly Fact[]): Fact[] {
  const live = facts.filter((f) => f.status !== 'Archived')
  switch (ref.kind) {
    case 'metric':
      return live.filter((f) => f.where.includes(ref.name))
    case 'value':
      return live.filter((f) =>
        (f.values ?? []).some((v) => v.name === ref.name && (!ref.of || v.dimension === ref.of)),
      )
    case 'dimension':
      return live.filter(
        (f) => f.where.includes(ref.name) || (f.values ?? []).some((v) => v.dimension === ref.name),
      )
    case 'domain':
      return live.filter((f) => f.domain === ref.id)
    default:
      return []
  }
}

/**
 * The filter a name makes on Context: a metric, a value, a dimension with any value (`any`, the
 * filters' word for it), a domain. None for a name the vocabulary does not hold.
 */
export function filterOf(ref: NameRef, vocabulary: Vocabulary, any: string): Filters | null {
  switch (ref.kind) {
    case 'metric':
      return [{ key: 'metric', values: [ref.name] }]
    case 'dimension': {
      const d = vocabulary.dimensions.find((x) => x.name === ref.name)
      return d ? [{ key: `dim:${d.id}`, values: [any] }] : null
    }
    case 'value': {
      const d = ref.of
        ? vocabulary.dimensions.find((x) => x.name === ref.of)
        : vocabulary.dimensions.find((x) => x.valueNames.includes(ref.name))
      const i = d ? d.valueNames.indexOf(ref.name) : -1
      if (!d || i < 0) return null
      return [{ key: `dim:${d.id}`, values: [`val:${d.id}/${d.valueIds[i]}`] }]
    }
    case 'domain':
      return [{ key: 'domain', values: [ref.id] }]
    default:
      return null
  }
}

/** The first sentence of a meaning, for a card: "Gross sales after returns." */
export function firstSentence(text: string): string {
  const t = text.trim()
  const end = t.search(/[.!?](\s|$)/)
  return end < 0 ? t : t.slice(0, end + 1)
}

/** Names in a line: "Jon Abara and Sofia Brandt", "A, B and C". */
const inWords = (names: readonly string[]) =>
  names.length < 2 ? (names[0] ?? '') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`

/** What a card says of its name, as words: what it is, its name, its meaning and its other names. */
type Said = { kind: string; name: string; meaning?: string; also?: string; avatar?: boolean }

function useSaid(of: NameRef, P: NameCardParts): Said {
  const all = P.useDefinitions()
  const vocabulary = P.useVocabulary()
  const domains = P.useDomains()
  const people = P.usePeople()
  switch (of.kind) {
    case 'metric':
    case 'dimension':
    case 'term': {
      const d = all.find((x) => x.name === of.name)
      const means = d && P.meaningOf(all, d)
      const domain = means?.domain ? domains[means.domain]?.name : undefined
      const values = vocabulary.dimensions.find((x) => x.name === of.name)?.valueNames.length
      const kind =
        of.kind === 'metric'
          ? domain
            ? `A metric in ${domain}`
            : 'A metric'
          : of.kind === 'dimension'
            ? values
              ? `A dimension with ${values.toLocaleString('en-GB')} ${values === 1 ? 'value' : 'values'}`
              : 'A dimension'
            : d?.sameAs
              ? `Other name for ${d.sameAs}`
              : 'A term'
      const other = means
        ? [...means.sourceNames, ...P.alsoCalled(all, means).map((x) => x.name)].filter(
            (n) => n !== of.name,
          )
        : []
      return {
        kind,
        name: of.name,
        meaning: means?.definition ? firstSentence(means.definition) : undefined,
        also: other.length ? `Also called ${inWords(other)}` : undefined,
      }
    }
    case 'value': {
      const value = of.of
        ? all.find((x) => x.name === of.of)?.values?.find((v) => v.name === of.name)
        : undefined
      return {
        kind: of.of ? `A value of ${of.of}` : 'A value',
        name: of.name,
        meaning: value?.writtenAs.length
          ? `The data writes it as ${inWords(value.writtenAs)}.`
          : undefined,
        also: value?.aliases.length ? `Also called ${inWords(value.aliases)}` : undefined,
      }
    }
    case 'domain': {
      const domain = domains[of.id]
      return {
        kind: 'A domain',
        name: domain?.name ?? of.id,
        meaning: domain?.covers || undefined,
        also: domain?.owners.length ? `Owned by ${inWords(domain.owners)}` : undefined,
      }
    }
    case 'person': {
      // Their role says what they own: "Owner of Sales, admin".
      const person = people.find((p) => p.name === of.name)
      return { kind: person?.role || 'A person', name: of.name, also: person?.email, avatar: true }
    }
  }
}

/** The card's words and its two ways on: Show in Context, and Open. */
export default function NameCardBody({
  of: given,
  open,
  phone,
  leave,
  done,
  parts: P,
}: {
  of: NameRef
  open: (() => void) | null
  phone?: boolean
  /** In a dialog: closes it before the card goes anywhere. */
  leave?: () => void
  /** The card is put away: its way on was taken. */
  done: () => void
  parts: NameCardParts
}) {
  const vocabulary = P.useVocabulary()
  const facts = P.useFacts()
  const of = P.withDimension(given, vocabulary)
  const said = useSaid(of, P)
  const Icon = P.icons[of.kind]
  const counted = of.kind !== 'person' && of.kind !== 'term'
  // Counted once per name and library, not on every render while the card is open.
  const n = React.useMemo(() => (counted ? itemsOf(of, facts).length : 0), [counted, of, facts])
  const chips = counted && n > 0 ? filterOf(of, vocabulary, P.ANY) : null
  const context = chips && P.href('/context', P.chipsTo(chips, undefined, P.CONTEXT_FIELD_KEYS))
  const go = (to: () => void) => {
    done()
    leave?.()
    to()
  }
  return (
    <>
      <div className="flex items-start gap-2.5">
        {said.avatar && <P.PersonAvatar name={said.name} size={32} />}
        <div className="min-w-0">
          <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
            {!said.avatar && <Icon aria-hidden className="size-3 shrink-0" />}
            {said.kind}
          </p>
          <p className="text-base font-semibold text-pretty">{said.name}</p>
        </div>
      </div>
      {said.meaning && <p className="line-clamp-3 text-pretty">{said.meaning}</p>}
      {said.also && <p className="text-xs text-muted-foreground">{said.also}</p>}
      {counted && (
        <p className="flex items-center justify-between gap-3 border-t pt-2 text-xs text-muted-foreground">
          <span>
            {n ? (
              <>
                <b className="font-semibold text-foreground tabular-nums">
                  {n.toLocaleString('en-GB')}
                </b>{' '}
                {n === 1 ? 'context item applies' : 'context items apply'}
              </>
            ) : (
              'No context applies yet'
            )}
          </span>
          {context && (
            <a
              href={context}
              onClick={() => {
                done()
                leave?.()
              }}
              className="rounded-sm font-medium text-foreground underline-offset-4 outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/50"
            >
              Show in Context
            </a>
          )}
        </p>
      )}
      {open && (
        <P.Button
          variant="outline"
          className={P.cn(phone ? 'h-11 w-full text-base' : 'w-fit')}
          onClick={() => go(open)}
        >
          {of.kind === 'value' && of.of
            ? `Open ${said.name} in ${of.of}`
            : of.kind === 'person'
              ? 'Open in People'
              : `Open ${said.name}`}
        </P.Button>
      )}
    </>
  )
}
