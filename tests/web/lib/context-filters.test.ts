import { describe, expect, it } from 'vitest'
import type { Vocabulary } from '@/api/client'
import {
  chipOfName,
  chosenFirst,
  dimensionsOf,
  facetOf,
  filterRowsOf,
  groupByMetric,
  lexiconOf,
  passes,
  valuePages,
  valueSearch,
  valueWords,
  type Narrowing,
} from '@/lib/context-filters'
import { chipsFrom, chipsTo, CONTEXT_FIELD_KEYS, type Chip, type Filters } from '@/lib/obs-chips'
import { nameOf } from '@/lib/obs-names'
import type { Fact } from '@/model/items'

// Context's chips over the library in the browser: what each chip lets through, what each value
// counts without its own chip, the address they keep, and the ways in from a row's Applies to.

const vocabulary: Vocabulary = {
  metrics: ['Orders', 'Returns', 'Gross sales'].map((name) => ({
    name,
    group: 'Sales',
    facts: 0,
    definition: '',
  })),
  dimensions: [
    {
      id: 'market',
      name: 'Market',
      count: 3,
      values: [
        { id: 'norway', name: 'Norway' },
        { id: 'sweden', name: 'Sweden' },
        { id: 'spain', name: 'Spain' },
      ],
      definition: '',
    },
    {
      id: 'channel',
      name: 'Channel',
      count: 2,
      values: [
        { id: 'marketplace', name: 'Marketplace' },
        { id: 'email', name: 'Email' },
      ],
      definition: '',
    },
  ],
}

const fact = (
  id: string,
  where: string[],
  values: [string, string][] = [],
  over: Partial<Fact> = {},
): Fact =>
  ({
    id,
    title: `Item ${id}`,
    summary: '',
    domain: 'sales',
    kind: 'event',
    status: 'Live',
    where,
    values: values.map(([dimension, name]) => ({ dimension, name })),
    ...over,
  }) as Fact

const facts = [
  fact('a', ['Orders', 'Norway'], [['Market', 'Norway']]),
  fact('b', ['Orders', 'Gross sales', 'Sweden'], [['Market', 'Sweden']]),
  fact(
    'c',
    ['Returns', 'Norway', 'Marketplace'],
    [
      ['Market', 'Norway'],
      ['Channel', 'Marketplace'],
    ],
  ),
  // Orders for every market: it names Market with any value.
  fact('d', ['Orders', 'Market'], [], { kind: 'issue' }),
  fact('e', ['Returns'], [], { status: 'Archived' }),
  fact('f', ['Orders', 'Norway'], [['Market', 'Norway']], { status: 'Draft', domain: 'marketing' }),
]

const lexicon = lexiconOf(vocabulary)
const rows = filterRowsOf(facts, lexicon)
const narrow = (chips: Filters, over: Partial<Narrowing> = {}): Narrowing => ({
  chips,
  text: '',
  haystack: (f) => f.title,
  conflicted: (id) => id === 'b',
  showArchived: false,
  ...over,
})
const shown = (chips: Filters, over: Partial<Narrowing> = {}) =>
  rows.filter((r) => passes(r, narrow(chips, over))).map((r) => r.fact.id)

describe('the chips', () => {
  it('keep a metric and a value: OR inside a chip, AND across chips', () => {
    const orders: Chip = { key: 'metric', values: ['Orders'] }
    const norway: Chip = { key: 'dim:market', values: ['val:market/norway'] }
    expect(shown([orders])).toEqual(['a', 'b', 'd', 'f'])
    expect(shown([orders, norway])).toEqual(['a', 'f'])
    expect(
      shown([orders, { key: 'dim:market', values: ['val:market/norway', 'val:market/sweden'] }]),
    ).toEqual(['a', 'b', 'f'])
    expect(shown([{ key: 'metric', values: ['Orders', 'Returns'] }])).toEqual([
      'a',
      'b',
      'c',
      'd',
      'f',
    ])
  })

  it('leave values out with is not, and read any value as naming the dimension at all', () => {
    expect(shown([{ key: 'metric', not: true, values: ['Orders'] }])).toEqual(['c'])
    expect(shown([{ key: 'dim:market', values: ['*'] }])).toEqual(['a', 'b', 'c', 'd', 'f'])
    expect(shown([{ key: 'dim:channel', not: true, values: ['*'] }])).toEqual(['a', 'b', 'd', 'f'])
  })

  it('keep the fields the Filter menu had: domain, status, kind and conflict', () => {
    expect(shown([{ key: 'domain', values: ['marketing'] }])).toEqual(['f'])
    expect(shown([{ key: 'status', values: ['draft'] }])).toEqual(['f'])
    expect(shown([{ key: 'kind', values: ['issue'] }])).toEqual(['d'])
    expect(shown([{ key: 'conflict', values: ['conflicts'] }])).toEqual(['b'])
  })

  it('show an archived item only when asked: by Show, or by Status', () => {
    expect(shown([{ key: 'metric', values: ['Returns'] }])).toEqual(['c'])
    expect(shown([{ key: 'metric', values: ['Returns'] }], { showArchived: true })).toEqual([
      'c',
      'e',
    ])
    expect(shown([{ key: 'status', values: ['archived'] }])).toEqual(['e'])
    expect(shown([{ key: 'status', not: true, values: ['live'] }])).toEqual(['f'])
  })

  it('narrow with the search words too', () => {
    expect(shown([{ key: 'metric', values: ['Orders'] }], { text: 'item b' })).toEqual(['b'])
  })
})

describe('the counts', () => {
  it('count each value without its own chip, so the others stay in sight', () => {
    const chips: Filters = [
      { key: 'metric', values: ['Orders'] },
      { key: 'dim:market', values: ['val:market/norway'] },
    ]
    const metric = facetOf(rows, narrow(chips), 'metric', [])
    expect(metric.map((f) => [f.value, f.topics])).toEqual([
      ['Orders', 2],
      ['Returns', 1],
    ])
    const status = facetOf(rows, narrow(chips), 'status', [])
    expect(status.map((f) => [f.value, f.topics])).toEqual([
      ['draft', 1],
      ['waiting', 0],
      ['live', 1],
      ['due', 0],
      ['archived', 0],
    ])
  })

  it('lists a chosen metric that no item names, at nought', () => {
    const metric = facetOf(rows, narrow([{ key: 'metric', values: ['Churn'] }]), 'metric', [])
    expect(metric.find((f) => f.value === 'Churn')?.topics).toBe(0)
  })

  it('count the items that name each dimension, and its values', () => {
    const dims = dimensionsOf(rows, narrow([{ key: 'metric', values: ['Orders'] }]), lexicon)
    expect(dims.map((d) => [d.key, d.values, d.valuesAsked, d.asked?.topics])).toEqual([
      ['dim:market', 3, 2, 4],
      ['dim:channel', 2, 0, 0],
    ])
    const [page] = valuePages(rows, narrow([]), lexicon, 'dim:market', '', 'asked', 1)
    expect(page!.values.map((v) => [nameOf(v.key), v.asked.topics])).toEqual([
      ['Norway', 3],
      ['Sweden', 1],
    ])
    // Spain matches nothing written yet.
    expect(page!.notAsked).toBe(1)
  })

  it('find a value in every dimension by its first letters', () => {
    const found = valueSearch(rows, narrow([]), lexicon, 'nor')
    expect(found.groups.map((g) => [g.dimension.name, g.values.map((v) => v.name)])).toEqual([
      ['Market', ['Norway']],
    ])
    expect(valueSearch(rows, narrow([]), lexicon, 'sp').notAsked).toBe(1)
  })
})

describe('the address', () => {
  it("is Observability's grammar, with Context's own fields", () => {
    const q = new URLSearchParams(
      'metric=Orders&d.market=norway,sweden&status=due,draft&kind=!issue&show=conflicts',
    )
    const chips = chipsFrom(q, CONTEXT_FIELD_KEYS)
    expect(chips).toEqual([
      { key: 'metric', values: ['Orders'] },
      { key: 'status', values: ['due', 'draft'] },
      { key: 'kind', not: true, values: ['issue'] },
      { key: 'conflict', values: ['conflicts'] },
      { key: 'dim:market', values: ['val:market/norway', 'val:market/sweden'] },
    ])
    expect(chipsTo(chips, q, CONTEXT_FIELD_KEYS)).toMatchObject({
      metric: 'Orders',
      status: 'due,draft',
      kind: '!issue',
      show: 'conflicts',
      'd.market': 'norway,sweden',
      chips: undefined,
    })
  })

  it('drops what Context does not hold', () => {
    const q = new URLSearchParams('status=sideways&kind=memo&show=everything&answer=missing')
    expect(chipsFrom(q, CONTEXT_FIELD_KEYS)).toEqual([])
  })
})

describe('the ways in', () => {
  it("make a chip from a name in a row's Applies to", () => {
    const c = facts[2]!
    expect(chipOfName(c, 'Returns', lexicon)).toEqual({ key: 'metric', value: 'Returns' })
    expect(chipOfName(c, 'Marketplace', lexicon)).toEqual({
      key: 'dim:channel',
      value: 'val:channel/marketplace',
    })
    expect(chipOfName(facts[3]!, 'Market', lexicon)).toEqual({ key: 'dim:market', value: '*' })
    expect(chipOfName(c, 'Somewhere', lexicon)).toBeUndefined()
  })

  it('put the names the chips chose first in a row', () => {
    const chips: Filters = [{ key: 'dim:market', values: ['val:market/sweden'] }]
    expect(chosenFirst(facts[1]!, chips, nameOf)).toEqual(['Sweden', 'Orders', 'Gross sales'])
  })

  it('say each value as people read it', () => {
    const domain = (id: string) => ({ sales: 'Sales' })[id]
    expect(valueWords('status', 'due', domain, nameOf)).toBe('Needs a recheck')
    expect(valueWords('status', 'waiting', domain, nameOf)).toBe('Waiting for review')
    expect(valueWords('kind', 'issue', domain, nameOf)).toBe('Warning')
    expect(valueWords('domain', 'sales', domain, nameOf)).toBe('Sales')
    expect(valueWords('conflict', 'conflicts', domain, nameOf)).toBe('Yes')
    expect(valueWords('dim:market', 'val:market/norway', domain, nameOf)).toBe('Norway')
    expect(valueWords('dim:market', '*', domain, nameOf)).toBe('Any value')
  })
})

describe('groupByMetric', () => {
  const metrics = new Set(['Orders', 'Returns', 'Gross sales'])
  const keys = (gs: ReturnType<typeof groupByMetric>) =>
    gs.map((g) => [g.key, g.rows.map((f) => f.id)])

  it('lists an item under every metric it is tagged to', () => {
    const two = fact('two', ['Returns', 'Norway', 'Orders'])
    const one = fact('one', ['Orders'])
    expect(keys(groupByMetric([one, two], metrics))).toEqual([
      ['Orders', ['one', 'two']],
      ['Returns', ['two']],
    ])
  })

  it('puts items with no metric last, and lists an item once in a group', () => {
    const none = fact('none', ['Norway'])
    const twice = fact('twice', ['Returns', 'Returns'])
    expect(keys(groupByMetric([none, twice], metrics))).toEqual([
      ['Returns', ['twice']],
      ['No metric', ['none']],
    ])
  })
})

describe('a driver in the filters (FR-150)', () => {
  // Its two metrics are never its scope: it holds in Norway, and moves Orders.
  const driver = fact('drv', ['Norway'], [['Market', 'Norway']], {
    kind: 'driver',
    moves: { from: 'Gross sales', to: 'Orders', way: 'same', part: false },
  })
  const all = filterRowsOf([...facts, driver], lexicon)
  const shown = (chips: Filters) =>
    all.filter((r) => passes(r, narrow(chips))).map((r) => r.fact.id)

  it('is found by either of its two metrics and by its place', () => {
    expect(shown([{ key: 'metric', values: ['Orders'] }])).toContain('drv')
    expect(shown([{ key: 'metric', values: ['Gross sales'] }])).toContain('drv')
    expect(shown([{ key: 'metric', values: ['Returns'] }])).not.toContain('drv')
    expect(shown([{ key: 'dim:market', values: ['val:market/norway'] }])).toContain('drv')
  })

  it('is a kind the Kind filter offers and the address keeps', () => {
    expect(facetOf(all, narrow([]), 'kind', []).map((v) => [v.value, v.topics])).toEqual([
      ['event', 4],
      ['issue', 1],
      ['note', 0],
      ['guide', 0],
      ['driver', 1],
    ])
    expect(shown([{ key: 'kind', values: ['driver'] }])).toEqual(['drv'])
    expect(chipsFrom(new URLSearchParams('kind=driver'), CONTEXT_FIELD_KEYS)).toEqual([
      { key: 'kind', values: ['driver'] },
    ])
  })

  it('sits under both its metrics when grouped by metric, the one it moves first', () => {
    const metrics = new Set(['Orders', 'Returns', 'Gross sales'])
    expect(groupByMetric([driver], metrics).map((g) => g.key)).toEqual(['Gross sales', 'Orders'])
  })
})
