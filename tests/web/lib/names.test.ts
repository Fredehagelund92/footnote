import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Vocabulary } from '@/api/client'
import type { Fact } from '@/model/items'

// A name's chip (lib/names.ts, name-card-body.tsx): where a metric, a dimension, a value, a domain
// or a person opens, and what its card counts and links to on Context.

vi.mock('@/lib/dock', () => ({ openDock: vi.fn() }))
vi.mock('@/lib/router', () => ({
  navigate: vi.fn(),
  href: (path: string, query: Record<string, string | undefined> = {}) => {
    const q = new URLSearchParams()
    for (const [k, v] of Object.entries(query)) if (v) q.set(k, v)
    return `${path}${q.size ? `?${q}` : ''}`
  },
}))

const { openDock } = await import('@/lib/dock')
const { href, navigate } = await import('@/lib/router')
const { openerOf, valueOfKey, valuesFound, withDimension } = await import('@/lib/names')
const { ANY, chipsTo, CONTEXT_FIELD_KEYS } = await import('@/lib/obs-chips')
const { filterOf, firstSentence, itemsOf } = await import('@/components/footnote/name-card-body')

const vocabulary: Vocabulary = {
  metrics: [{ name: 'Orders' }, { name: 'Net revenue' }] as Vocabulary['metrics'],
  dimensions: [
    {
      id: 'market',
      name: 'Market',
      values: 'Norway, Spain',
      valueNames: ['Norway', 'Spain'],
      valueIds: ['norway', 'spain'],
      definition: '',
    },
  ],
}
const admin = { admin: true, owns: [] }
const member = { admin: false, owns: [] }
const owner = { admin: false, owns: ['sales'] }

const fact = (over: Partial<Fact>): Fact =>
  ({ id: 'itm', status: 'Live', domain: 'sales', where: [], values: [], ...over }) as Fact
const facts = [
  fact({ id: 'a', where: ['Orders', 'Norway'], values: [{ dimension: 'Market', name: 'Norway' }] }),
  fact({ id: 'b', where: ['Orders', 'Spain'], values: [{ dimension: 'Market', name: 'Spain' }] }),
  fact({ id: 'c', where: ['Net revenue', 'Market'], domain: 'marketing' }),
  // Archived: agents no longer get it, so no card counts it.
  fact({ id: 'd', where: ['Orders'], status: 'Archived' }),
]

beforeEach(() => vi.clearAllMocks())

describe('where a name opens', () => {
  it('opens a metric, a dimension and a term as their definition in the side panel', () => {
    openerOf({ kind: 'metric', name: 'Orders' }, member)!()
    expect(openDock).toHaveBeenLastCalledWith('def', 'Orders')
    openerOf({ kind: 'dimension', name: 'Market' }, member)!()
    expect(openDock).toHaveBeenLastCalledWith('def', 'Market')
  })

  it("opens a value at its row on its dimension's definition, and nowhere when its dimension is unknown", () => {
    openerOf({ kind: 'value', name: 'Norway', of: 'Market' }, member)!()
    expect(openDock).toHaveBeenLastCalledWith('def', 'Market', { value: 'Norway' })
    expect(openerOf({ kind: 'value', name: 'Norway' }, member)).toBeNull()
  })

  it("opens a domain's page and a person's sheet only for those Settings lets in", () => {
    openerOf({ kind: 'domain', id: 'sales' }, owner)!()
    expect(navigate).toHaveBeenLastCalledWith('/settings/domains/sales')
    expect(openerOf({ kind: 'domain', id: 'sales' }, member)).toBeNull()
    openerOf({ kind: 'person', name: 'Jon Abara' }, admin)!()
    expect(navigate).toHaveBeenLastCalledWith('/settings/people', { person: 'Jon Abara' })
    expect(openerOf({ kind: 'person', name: 'Jon Abara' }, owner)).toBeNull()
  })

  it("finds a value's dimension from the vocabulary, and a mention's value by its key", () => {
    expect(withDimension({ kind: 'value', name: 'Spain' }, vocabulary)).toEqual({
      kind: 'value',
      name: 'Spain',
      of: 'Market',
    })
    expect(valueOfKey('market/norway', '', vocabulary)).toEqual({
      kind: 'value',
      name: 'Norway',
      of: 'Market',
    })
    // The author's words for it win over the vocabulary's.
    expect(valueOfKey('market/norway', 'Norge', vocabulary)).toMatchObject({ name: 'Norge' })
  })
})

describe("what a name's card counts and links to", () => {
  it('counts the items a name applies to, none archived', () => {
    expect(itemsOf({ kind: 'metric', name: 'Orders' }, facts).map((f) => f.id)).toEqual(['a', 'b'])
    expect(
      itemsOf({ kind: 'value', name: 'Norway', of: 'Market' }, facts).map((f) => f.id),
    ).toEqual(['a'])
    // A dimension by any of its values, or by itself with any value.
    expect(itemsOf({ kind: 'dimension', name: 'Market' }, facts).map((f) => f.id)).toEqual([
      'a',
      'b',
      'c',
    ])
    expect(itemsOf({ kind: 'domain', id: 'marketing' }, facts).map((f) => f.id)).toEqual(['c'])
    expect(itemsOf({ kind: 'person', name: 'Jon Abara' }, facts)).toEqual([])
  })

  it("links to Context with the name's filter, in Context's own address", () => {
    const linkOf = (ref: Parameters<typeof filterOf>[0]) => {
      const chips = filterOf(ref, vocabulary, ANY)
      return chips && href('/context', chipsTo(chips, undefined, CONTEXT_FIELD_KEYS))
    }
    expect(linkOf({ kind: 'metric', name: 'Net revenue' })).toBe('/context?metric=Net+revenue')
    expect(linkOf({ kind: 'value', name: 'Norway', of: 'Market' })).toBe('/context?d.market=norway')
    expect(linkOf({ kind: 'dimension', name: 'Market' })).toBe('/context?d.market=*')
    expect(linkOf({ kind: 'domain', id: 'sales' })).toBe('/context?domain=sales')
    expect(linkOf({ kind: 'value', name: 'Atlantis', of: 'Market' })).toBeNull()
  })

  it("says a definition's meaning in its first sentence", () => {
    expect(firstSentence('Gross sales after returns. In euros.')).toBe('Gross sales after returns.')
    expect(firstSentence('No full stop')).toBe('No full stop')
    expect(firstSentence('Version 2.1 of the rule. More.')).toBe('Version 2.1 of the rule.')
  })

  it('finds values for the palette in every dimension, a start of the name first', () => {
    const many: Vocabulary = {
      ...vocabulary,
      dimensions: [
        ...vocabulary.dimensions,
        {
          id: 'region',
          name: 'Region',
          values: '',
          valueNames: ['North Norway', 'Norway', 'Nordics'],
          valueIds: ['north-norway', 'norway', 'nordics'],
          definition: '',
        },
      ],
    }
    expect(valuesFound(many, 'norw')).toEqual([
      { name: 'Norway', of: 'Market' },
      { name: 'Norway', of: 'Region' },
      { name: 'North Norway', of: 'Region' },
    ])
    // The case of the words does not matter, and one letter finds nothing.
    expect(valuesFound(many, ' NORWAY ').map((v) => v.name)).toEqual([
      'Norway',
      'Norway',
      'North Norway',
    ])
    expect(valuesFound(many, 'n')).toEqual([])
    expect(valuesFound(many, 'atlantis')).toEqual([])
  })

  it('lists a few values of a dimension that holds thousands', () => {
    const names = Array.from({ length: 3000 }, (_, i) => `Store ${i}`)
    const big: Vocabulary = {
      ...vocabulary,
      dimensions: [
        {
          id: 'store',
          name: 'Store',
          values: '',
          valueNames: names,
          valueIds: names,
          definition: '',
        },
      ],
    }
    expect(valuesFound(big, 'store')).toHaveLength(5)
  })
})
