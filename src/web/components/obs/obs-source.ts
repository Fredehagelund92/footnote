import { keepPreviousData, useInfiniteQuery, useQuery, useQueryClient } from '@tanstack/react-query'
import { api } from '@/api'
import type { ObsDimension, ObsFilterView } from '@/api/client'
import { dimensionValuesQuery, obsDimensionsQuery, obsValuesQuery } from '@/api/queries'
import {
  countOf,
  type Sort,
  type SourceWords,
  type ValueSource,
} from '@/components/obs/filter-picker'
import { facetSaid, facetWords, type DimKey } from '@/lib/obs-views'

// Overview's dimensions and values for the filter picker: the service's, what agents asked about
// in the range (/observability/dimensions and /observability/values), shown counts added up, never
// every value at once: 50 a page.

const howMany = (n: number, one: string, many: string) =>
  `${n.toLocaleString('en-GB')} ${n === 1 ? one : many}`

/** What Overview's counts count: what agents asked about in the range's days. */
function obsWords(days: number): SourceWords {
  const them = (n: number) => (n === 1 ? 'it' : 'them')
  const match = (n: number) => (n === 1 ? 'matches' : 'match')
  return {
    most: 'Most asked',
    said: facetSaid,
    dimension: (d: ObsDimension) => {
      const n = d.asked?.topics ? facetWords(countOf(d.asked)) : null
      return n
        ? {
            hint: `${n} · ${howMany(d.values, 'value', 'values')}`,
            said: `asked ${n} times, ${howMany(d.values, 'value', 'values')}`,
          }
        : { hint: `not asked in ${days} days`, said: `not asked in ${days} days` }
    },
    allCounted: (n) => `${n} asked about in ${days} days`,
    anyValue: (dimension) => `asked about ${dimension} at all`,
    noneCounted: `Agents named no dimension in ${days} days.${days < 90 ? ' Try 90 days.' : ''}`,
    uncounted: (n, more) =>
      `${more ? howMany(n, 'more value', 'more values') : howMany(n, 'value', 'values')} ${match(n)}, but no agent asked about ${them(n)} in ${days} days.`,
    uncountedHere: (n) =>
      `${howMany(n, 'value', 'values')} ${match(n)}, but no agent asked about ${them(n)}.`,
    nothing: (typed, short) =>
      `Nothing matches “${typed}” in the last ${days} days.${short ? ' Type two letters to search the values.' : ''}`,
    counted: (n, of) =>
      `${n.toLocaleString('en-GB')} asked about in ${days} days${of ? ` of ${of.toLocaleString('en-GB')}` : ''}`,
    showMore: (n) => `Show ${howMany(n, 'more value', 'more values')}, fewer asks each`,
    noMatch: (dimension, q) =>
      `No value of ${dimension} matches “${q}” and was asked about in ${days} days.`,
    noValue: (dimension) => `No agent asked about a value of ${dimension} in ${days} days.`,
  }
}

/** The picker's source on Overview: the view the counts follow, over its range in days. */
export function obsSource(view: ObsFilterView, days: number): ValueSource {
  return {
    useDimensions: () =>
      useQuery({ ...obsDimensionsQuery(view), placeholderData: keepPreviousData }),
    useValues: (dimension, q, sort) => useObsValues(view, dimension, q, sort),
    useSearch: (q, on) =>
      useQuery({
        ...obsValuesQuery({ ...view, q, sort: 'asked' }),
        enabled: on,
        placeholderData: keepPreviousData,
      }),
    words: obsWords(days),
  }
}

/**
 * One dimension's values: the service's, a page at a time. The first page is the read its facet
 * makes, so a dimension the facets (or an earlier step) read opens with its values in the same
 * frame, never an empty step first.
 */
function useObsValues(view: ObsFilterView, dimension: DimKey | undefined, q: string, sort: Sort) {
  const client = useQueryClient()
  const firstPage = dimensionValuesQuery(view, dimension ?? '', q, sort)
  const valueInput = firstPage.queryKey[1]
  return useInfiniteQuery({
    queryKey: [...firstPage.queryKey, 'pages'],
    queryFn: ({ pageParam }) =>
      pageParam
        ? api.obsValues({ ...valueInput, cursor: pageParam })
        : client.fetchQuery(firstPage),
    initialData: () => {
      const read = client.getQueryData(firstPage.queryKey)
      return read && { pages: [read], pageParams: [''] }
    },
    initialDataUpdatedAt: () => client.getQueryState(firstPage.queryKey)?.dataUpdatedAt,
    initialPageParam: '',
    getNextPageParam: (last) => last.groups[0]?.nextCursor ?? undefined,
    enabled: !!dimension,
    // Another search or order of the same dimension keeps its rows until the next has loaded.
    placeholderData: (last, was) =>
      (was?.queryKey[1] as { dimension?: string } | undefined)?.dimension === dimension
        ? last
        : undefined,
  })
}
