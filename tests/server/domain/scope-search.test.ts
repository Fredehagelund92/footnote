import { describe, expect, it } from 'vitest'
import {
  listValues,
  namesFit,
  searchScope,
  type ScopeUsage,
} from '../../../src/domain/scope-search.ts'
import type { Term } from '../../../src/domain/vocabulary.ts'
import { terms as base } from './fixtures.ts'

const term = (key: string, kind: Term['kind'], name: string, parentKey: string | null = null) => ({
  key,
  kind,
  name,
  aliases: [],
  parentKey,
  areaId: null,
  definitionRefs: [],
})
/** The fixture vocabulary and a campaign dimension with 3,000 values, as an organisation has. */
const campaigns = Array.from({ length: 3000 }, (_, i) =>
  term(
    `val:campaign/c${String(i).padStart(4, '0')}`,
    'dimension_value',
    `${i % 2 ? 'Spring' : 'Autumn'} push ${String(i).padStart(4, '0')}`,
    'dim:campaign',
  ),
)
const terms: Term[] = [...base, term('dim:campaign', 'dimension', 'Campaign'), ...campaigns]
const none: ScopeUsage = { recent: [], uses: {} }

describe('the scope picker search (FR-107)', () => {
  it('offers metrics and dimensions for no words, never their values', () => {
    const page = searchScope(terms, none, { query: '  ' })
    expect(page.recent).toEqual([])
    expect(page.nextCursor).toBeNull()
    expect(page.metrics.map((hit) => hit.kind)).toEqual(page.metrics.map(() => 'metric'))
    expect(page.metrics.length).toBeGreaterThan(0)
    expect(page.metrics.length).toBeLessThanOrEqual(8)
    expect(page.groups.map((g) => g.dimension.key).sort()).toEqual(
      terms
        .filter((t) => t.kind === 'dimension')
        .map((t) => t.key)
        .sort(),
    )
    // Each dimension says how many values it has, and lists none of them.
    expect(page.groups.every((g) => g.named && g.values.length === 0)).toBe(true)
    expect(page.groups.find((g) => g.dimension.key === 'dim:campaign')?.count).toBe(3000)
  })

  it('puts the metrics people use most first when it opens', () => {
    const metrics = base.filter((t) => t.kind === 'metric')
    const busiest = metrics.at(-1)!
    const page = searchScope(terms, { recent: [], uses: { [busiest.key]: 9 } }, { query: '' })
    expect(page.metrics[0]?.key).toBe(busiest.key)
  })

  it('pages the values of one dimension for no words', () => {
    const inside = searchScope(terms, none, { query: '', dimension: 'dim:campaign' })
    expect(inside.groups[0]).toMatchObject({ named: true, count: 3000 })
    expect(inside.groups[0]!.values).toHaveLength(20)
    expect(inside.nextCursor).toBe('20')
  })

  it('groups values by dimension with how many match, never listing them all', () => {
    const page = searchScope(terms, none, { query: 'spring' })
    expect(page.metrics).toEqual([])
    expect(page.groups).toHaveLength(1)
    expect(page.groups[0]).toMatchObject({
      dimension: { key: 'dim:campaign', kind: 'dimension', name: 'Campaign' },
      named: false,
      count: 1500,
    })
    expect(page.groups[0]!.values.length).toBeLessThanOrEqual(5)
    expect(page.groups[0]!.values.every((hit) => hit.name.startsWith('Spring'))).toBe(true)
  })

  it('offers the dimension itself when the words name it, with all of its values counted', () => {
    const page = searchScope(terms, none, { query: 'market' })
    expect(page.groups[0]).toMatchObject({
      dimension: { key: 'dim:market', name: 'Market' },
      named: true,
      count: 2,
    })
    expect(page.groups[0]!.values.map((hit) => hit.key)).toEqual([
      'val:market/norway',
      'val:market/spain',
    ])
  })

  it('finds a value by another name and says which', () => {
    const page = searchScope(terms, none, { query: 'norge' })
    expect(page.groups[0]!.values[0]).toMatchObject({
      key: 'val:market/norway',
      name: 'Norway',
      alias: 'Norge',
      dimension: { key: 'dim:market', name: 'Market' },
    })
  })

  it('puts an exact name first, then recent, then often used', () => {
    const usage: ScopeUsage = {
      recent: ['val:campaign/c0003'],
      uses: { 'val:campaign/c0005': 9, 'val:campaign/c0007': 4 },
    }
    const values = searchScope(terms, usage, { query: 'spring push', dimension: 'dim:campaign' })
      .groups[0]!.values
    expect(values.slice(0, 3).map((hit) => [hit.key, hit.recent, hit.uses])).toEqual([
      ['val:campaign/c0003', true, 0],
      ['val:campaign/c0005', false, 9],
      ['val:campaign/c0007', false, 4],
    ])
    const exact = searchScope(terms, usage, {
      query: 'spring push 0009',
      dimension: 'dim:campaign',
    }).groups[0]!.values
    expect(exact[0]!.key).toBe('val:campaign/c0009')
  })

  it('pages through the values of one dimension in a fixed order', () => {
    const first = searchScope(terms, none, { query: 'autumn', dimension: 'dim:campaign' })
    const second = searchScope(terms, none, {
      query: 'autumn',
      dimension: 'dim:campaign',
      cursor: first.nextCursor!,
    })
    expect(first.groups[0]!.count).toBe(1500)
    expect(second.groups[0]!.values[0]!.key).not.toBe(first.groups[0]!.values[0]!.key)
    const last = searchScope(terms, none, {
      query: 'autumn',
      dimension: 'dim:campaign',
      cursor: '1480',
    })
    expect(last.groups[0]!.values).toHaveLength(20)
    expect(last.nextCursor).toBeNull()
    expect(searchScope(terms, none, { query: 'x', dimension: 'dim:unknown' }).groups).toEqual([])
  })

  it('keeps a page near twenty rows across metrics and dimensions', () => {
    const page = searchScope(terms, none, { query: 'p' })
    const rows =
      page.metrics.length + page.groups.reduce((sum, group) => sum + 1 + group.values.length, 0)
    expect(rows).toBeLessThanOrEqual(25)
  })
})

describe('the recent terms before anything is typed', () => {
  it('offers the person their recent terms, newest first, ahead of the metrics and dimensions', () => {
    const usage: ScopeUsage = {
      recent: ['val:campaign/c0002', 'metric:gone', 'dim:market'],
      uses: { 'dim:market': 3 },
    }
    const page = searchScope(terms, usage, { query: '' })
    expect(
      page.recent.map((hit) => [
        hit.key,
        hit.kind,
        hit.name,
        hit.dimension?.name ?? null,
        hit.uses,
      ]),
    ).toEqual([
      ['val:campaign/c0002', 'dimension_value', 'Autumn push 0002', 'Campaign', 0],
      ['dim:market', 'dimension', 'Market', null, 3],
    ])
    expect(searchScope(terms, usage, { query: 'spring' }).recent).toEqual([])
  })

  it('offers at most six', () => {
    const recent = campaigns.slice(0, 10).map((c) => c.key)
    expect(searchScope(terms, { recent, uses: {} }, { query: '' }).recent).toHaveLength(6)
  })
})

describe("a dimension's values a page at a time (the dimension's page)", () => {
  const market = [
    term('dim:market', 'dimension', 'Market'),
    { ...term('val:market/norway', 'dimension_value', 'Norway', 'dim:market'), aliases: ['Norge'] },
    {
      ...term('val:market/united_kingdom', 'dimension_value', 'United Kingdom', 'dim:market'),
      writtenAs: ['GB'],
    },
    term('val:market/spain', 'dimension_value', 'Spain', 'dim:market'),
    term('val:market/sweden', 'dimension_value', 'Sweden', 'dim:market'),
  ]
  const uses: ScopeUsage = { recent: [], uses: { 'val:market/spain': 4, 'val:market/norway': 9 } }
  const page = (input: Partial<Parameters<typeof listValues>[2]>) =>
    listValues(market, uses, { dimension: 'dim:market', query: '', list: 'named', ...input })!
  const names = (input: Partial<Parameters<typeof listValues>[2]>) =>
    page(input).values.map((v) => v.term.name)

  it('lists the values context names, most named first, then the rest A to Z', () => {
    expect(names({})).toEqual(['Norway', 'Spain'])
    expect(page({})).toMatchObject({ count: 2, total: 4, nextCursor: null, didYouMean: null })
    expect(page({}).values.map((v) => v.hit.uses)).toEqual([9, 4])
    expect(names({ list: 'rest' })).toEqual(['Sweden', 'United Kingdom'])
  })

  it('finds a value by its name, another name or its code in your data, and says which', () => {
    expect(names({ query: 'swe' })).toEqual(['Sweden'])
    // Words search every value, whichever list was asked for.
    expect(names({ query: 'swe', list: 'rest' })).toEqual(['Sweden'])
    expect(page({ query: 'norge' }).values[0]!.hit.alias).toBe('Norge')
    expect(page({ query: 'gb' }).values[0]).toMatchObject({
      term: { name: 'United Kingdom' },
      code: 'GB',
    })
    // An exact name first, then the most named.
    expect(names({ query: 's' })).toEqual(['Spain', 'Sweden'])
  })

  it('pages 50 at a time, whatever the dimension holds', () => {
    const big = listValues(terms, none, {
      dimension: 'dim:campaign',
      query: '',
      list: 'rest',
    })!
    expect(big.values).toHaveLength(50)
    expect(big).toMatchObject({ count: 3000, total: 3000, nextCursor: '50' })
    const next = listValues(terms, none, {
      dimension: 'dim:campaign',
      query: '',
      list: 'rest',
      cursor: big.nextCursor!,
    })!
    expect(next.values[0]!.term.name > big.values.at(-1)!.term.name).toBe(true)
    expect(
      listValues(terms, none, { dimension: 'dim:campaign', query: 'spring', list: 'named' })!,
    ).toMatchObject({ count: 1500, nextCursor: '50' })
  })

  it('offers the words a near miss probably meant, written as the names write them', () => {
    expect(page({ query: 'norwy' })).toMatchObject({
      count: 0,
      didYouMean: { query: 'Norway', count: 1 },
    })
    expect(page({ query: 'atlantis' }).didYouMean).toBeNull()
  })

  it('is no list for a dimension the vocabulary does not have', () => {
    expect(listValues(market, uses, { dimension: 'dim:gone', query: '', list: 'named' })).toBeNull()
  })

  it('matches names as the search does, for the values that wait', () => {
    expect(namesFit(['Norway', 'Norge'], 'nor')).toBe(true)
    expect(namesFit(['United Kingdom'], 'king unit')).toBe(true)
    expect(namesFit(['Norway'], 'way')).toBe(false)
    expect(namesFit(['Norway'], ' ')).toBe(true)
  })
})
