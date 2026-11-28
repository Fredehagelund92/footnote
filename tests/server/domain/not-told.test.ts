import { describe, expect, it } from 'vitest'
import { answer, type AnswerBundle, type AnswerSource } from '../../../src/domain/answer.ts'
import { NOT_TOLD_SHOWN, notToldOf } from '../../../src/domain/not-told.ts'
import type { ResolverItem } from '../../../src/domain/resolver.ts'
import { bundle as editionBundle, event, terms } from './fixtures.ts'

const today = '2026-10-23'
const orders = (
  id: string,
  title: string,
  overrides: Partial<ResolverItem> = {},
  market = 'val:market/norway',
): AnswerSource => ({
  ...event({
    id,
    scope: {
      metrics: ['metric:orders'],
      dimensions: [],
      dimensionValues: [{ dimension: 'dim:market', value: market }],
    },
    validity: { start: '2026-01-01', end: null },
    ...overrides,
  }),
  kind: 'event',
  title,
})
const bundleOf = (items: AnswerSource[], overrides: Partial<AnswerBundle> = {}): AnswerBundle => ({
  ...editionBundle(items),
  terms,
  ...overrides,
  items,
})
const ask = { question: 'What happened to orders in Norway in October 2026?' }
const told = (b: AnswerBundle, readable?: (id: string) => boolean) =>
  notToldOf(b, answer(b, ask, { today }), today, readable)

describe('what an answer did not tell, and why', () => {
  it('names each item about the same metric that did not apply, with its days and its reason', () => {
    const b = bundleOf([
      orders('itm_00000001', 'Customs rule', { validity: { start: '2026-08-04', end: null } }),
      orders('itm_00000002', 'New VAT rate', {
        validity: { start: '2026-01-01', end: '2026-06-06' },
      }),
      orders('itm_00000003', 'Winter campaign', { validity: { start: '2026-12-01', end: null } }),
      orders('itm_00000004', 'Payment provider', {}, 'val:market/spain'),
    ])
    const result = told(b)
    expect(result).toEqual({
      heading: 'Not told for these dates and this market',
      count: 3,
      rows: [
        {
          id: 'itm_00000003',
          title: 'Winter campaign',
          kind: 'event',
          from: '2026-12-01',
          to: null,
          why: 'starts 1 Dec 2026',
        },
        {
          id: 'itm_00000002',
          title: 'New VAT rate',
          kind: 'event',
          from: '2026-01-01',
          to: '2026-06-05',
          why: 'ended 5 Jun 2026',
        },
        {
          id: 'itm_00000004',
          title: 'Payment provider',
          kind: 'event',
          from: '2026-01-01',
          to: null,
          why: 'about Spain, you asked Norway',
        },
      ],
      span: { from: '2026-01-01', to: '2026-12-01' },
      asked: { from: '2026-10-01', to: '2026-10-31' },
    })
    expect(JSON.stringify(result)).not.toMatch(/out of date/)
  })

  it('keeps the held-back words for an item that is paused, and never names one it may not read', () => {
    const b = bundleOf(
      [
        orders('itm_00000001', 'Customs rule'),
        orders('itm_00000002', 'Paused note'),
        orders('itm_00000003', 'Old rule', {
          validity: { start: '2026-01-01', end: '2026-02-01' },
        }),
      ],
      { stopped: { all: false, areas: [], items: ['itm_00000002'] } },
    )
    expect(told(b)?.rows.map((r) => [r.title, r.why])).toEqual([
      ['Paused note', 'paused for now'],
      ['Old rule', 'ended 31 Jan 2026'],
    ])
    const hidden = told(b, (id) => id !== 'itm_00000003')
    expect(hidden?.count).toBe(1)
    expect(hidden?.rows.map((r) => r.title)).toEqual(['Paused note'])
  })

  it('never lists an item for another group, nor one that applies', () => {
    const b = bundleOf([
      orders('itm_00000001', 'Customs rule'),
      orders('itm_00000002', 'For finance only', {
        audience: { kind: 'groups', groups: ['finance'] },
        validity: { start: '2026-01-01', end: '2026-02-01' },
      }),
    ])
    expect(told(b)).toBeNull()
  })

  it('gives an item that applies from any date no first day, so the strip starts at its own', () => {
    const b = bundleOf([
      orders('itm_00000001', 'Customs rule'),
      orders('itm_00000002', 'Old data', { validity: { start: '1900-01-01', end: '2026-01-19' } }),
    ])
    const result = told(b)
    expect(result?.rows[0]).toMatchObject({
      from: null,
      to: '2026-01-18',
      why: 'ended 18 Jan 2026',
    })
    expect(result?.span).toEqual({ from: '2026-01-18', to: '2026-10-31' })
  })

  it('shows at most five rows and counts the rest', () => {
    const b = bundleOf(
      Array.from({ length: 8 }, (_, i) =>
        orders(`itm_0000001${i}`, `Old rule ${i}`, {
          validity: { start: `2026-0${i + 1}-01`, end: `2026-0${i + 1}-15` },
        }),
      ),
    )
    const result = told(b)
    expect(result?.count).toBe(8)
    expect(result?.rows).toHaveLength(NOT_TOLD_SHOWN)
  })

  it('says a dimension as an ordinary one: its own name, never a fixed word', () => {
    const channel = [
      ...terms,
      {
        key: 'dim:channel',
        kind: 'dimension' as const,
        name: 'Sales channel',
        aliases: [],
        parentKey: null,
        areaId: null,
        definitionRefs: [],
      },
    ]
    const b = bundleOf(
      [
        orders('itm_00000001', 'Customs rule'),
        {
          ...orders('itm_00000002', 'By channel'),
          scope: {
            metrics: ['metric:orders'],
            dimensions: ['dim:channel'],
            dimensionValues: [{ dimension: 'dim:market', value: 'val:market/norway' }],
          },
        },
      ],
      { terms: channel },
    )
    expect(told(b)?.rows.map((r) => r.why)).toEqual(['only when you name the sales channel'])
  })
})
